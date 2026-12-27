import { createHash, randomBytes } from "node:crypto";
import jwt from "jsonwebtoken";
import { unauthenticated } from "../domain/errors.js";

const ISSUER = "fieldops";

export class TokenService {
  constructor(
    private readonly secret: string,
    private readonly ttlMinutes: number,
  ) {}

  signAccess(user: { id: string; organizationId: string; role: string }): { token: string; expiresAt: Date } {
    const exp = Math.floor(Date.now() / 1000 + this.ttlMinutes * 60);
    const token = jwt.sign({ org: user.organizationId, role: user.role, exp }, this.secret, {
      algorithm: "HS256",
      issuer: ISSUER,
      subject: user.id,
    });
    return { token, expiresAt: new Date(exp * 1000) };
  }

  verifyAccess(token: string): { userId: string; expiresAt: Date } {
    try {
      const payload = jwt.verify(token, this.secret, { algorithms: ["HS256"], issuer: ISSUER });
      if (typeof payload === "object" && payload.sub && payload.exp) {
        return { userId: payload.sub, expiresAt: new Date(payload.exp * 1000) };
      }
    } catch {
      // Vencido, alterado o mal formado: la respuesta es la misma.
    }
    throw unauthenticated("Tu sesión venció o no es válida.");
  }
}

export const newRefreshToken = () => randomBytes(32).toString("base64url");
export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");
