import { randomUUID } from "node:crypto";
import bcrypt from "bcrypt";
import { conflict, unauthenticated } from "../domain/errors.js";
import { loginSchema, parse, registerSchema } from "../domain/validation.js";
import type { Viewer } from "../domain/viewer.js";
import type { LoginInput, RegisterOrganizationInput } from "../generated/graphql.js";
import type { User } from "../generated/prisma/client.js";
import { type Db, isUniqueViolation, type Tx } from "../infra/prisma.js";
import type { RateLimiter } from "../infra/rateLimiter.js";
import { hashToken, newRefreshToken, type TokenService } from "./tokens.js";

export interface AuthResult {
  accessToken: string;
  accessTokenExpiresAt: Date;
  refreshToken: string;
  user: User;
}

export class AuthService {
  /** Se compara contra este hash cuando el correo no existe, para que ambas respuestas tarden lo mismo. */
  private readonly dummyHash: Promise<string>;

  constructor(
    private readonly db: Db,
    private readonly tokens: TokenService,
    private readonly limiter: RateLimiter,
    private readonly options: { bcryptRounds: number; refreshTtlDays: number },
  ) {
    this.dummyHash = bcrypt.hash(randomUUID(), options.bcryptRounds);
  }

  hashPassword = (password: string) => bcrypt.hash(password, this.options.bcryptRounds);

  async register(raw: RegisterOrganizationInput, ip: string): Promise<AuthResult> {
    this.limiter.hit(`register:${ip}`);
    const input = parse(registerSchema, raw);
    const passwordHash = await this.hashPassword(input.password);
    try {
      return await this.db.$transaction(async (tx) => {
        const organization = await tx.organization.create({
          data: { name: input.organizationName, timezone: input.timezone },
        });
        const user = await tx.user.create({
          data: {
            organizationId: organization.id,
            role: "ADMIN",
            fullName: input.fullName,
            email: input.email,
            passwordHash,
          },
        });
        return this.issue(tx, user, randomUUID());
      });
    } catch (error) {
      if (isUniqueViolation(error)) throw conflict("Ese correo ya está registrado.");
      throw error;
    }
  }

  async login(raw: LoginInput, ip: string): Promise<AuthResult> {
    const input = parse(loginSchema, raw);
    const key = `login:${ip}:${input.email}`;
    this.limiter.hit(key);
    const user = await this.db.user.findUnique({ where: { email: input.email } });
    const matches = await bcrypt.compare(input.password, user?.passwordHash ?? (await this.dummyHash));
    if (!user || !matches || !user.isActive) throw unauthenticated("Correo o contraseña incorrectos.");
    this.limiter.reset(key);
    return this.issue(this.db, user, randomUUID());
  }

  async refresh(token: string): Promise<AuthResult> {
    const expired = () => unauthenticated("Tu sesión venció. Inicia sesión de nuevo.");
    const stored = await this.db.refreshToken.findUnique({
      where: { tokenHash: hashToken(token) },
      include: { user: true },
    });
    if (!stored || stored.revokedAt || stored.expiresAt <= new Date() || !stored.user.isActive) throw expired();

    // El UPDATE condicionado decide quién gana si el mismo token llega dos veces a la vez.
    const result = await this.db.$transaction(async (tx) => {
      const claimed = await tx.refreshToken.updateMany({
        where: { id: stored.id, usedAt: null, revokedAt: null },
        data: { usedAt: new Date() },
      });
      return claimed.count === 1 ? this.issue(tx, stored.user, stored.familyId) : null;
    });
    if (result) return result;

    // Un token ya usado pudo ser robado: se cierra la familia, fuera de la transacción para que persista.
    await this.revokeFamily(stored.familyId);
    throw expired();
  }

  async logout(token: string): Promise<true> {
    const stored = await this.db.refreshToken.findUnique({ where: { tokenHash: hashToken(token) } });
    if (stored) await this.revokeFamily(stored.familyId);
    return true;
  }

  /** Lee al usuario en cada petición: un cambio de rol o una baja surten efecto al momento. */
  async authenticate(accessToken: string): Promise<{ viewer: Viewer; expiresAt: Date }> {
    const { userId, expiresAt } = this.tokens.verifyAccess(accessToken);
    const user = await this.db.user.findUnique({ where: { id: userId } });
    if (!user?.isActive) throw unauthenticated("Tu sesión venció o no es válida.");
    const { id, organizationId, role, customerId } = user;
    return { viewer: { id, organizationId, role, customerId }, expiresAt };
  }

  private revokeFamily = (familyId: string) =>
    this.db.refreshToken.updateMany({ where: { familyId, revokedAt: null }, data: { revokedAt: new Date() } });

  private async issue(db: Tx, user: User, familyId: string): Promise<AuthResult> {
    const refreshToken = newRefreshToken();
    await db.refreshToken.create({
      data: {
        userId: user.id,
        familyId,
        tokenHash: hashToken(refreshToken),
        expiresAt: new Date(Date.now() + this.options.refreshTtlDays * 86_400_000),
      },
    });
    const access = this.tokens.signAccess(user);
    return { accessToken: access.token, accessTokenExpiresAt: access.expiresAt, refreshToken, user };
  }
}
