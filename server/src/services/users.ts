import { conflict, notFound } from "../domain/errors.js";
import { ACTIVE_STATUSES } from "../domain/orderStatus.js";
import { createUserSchema, parse, requireId, searchTerm, updateUserSchema } from "../domain/validation.js";
import type { Viewer } from "../domain/viewer.js";
import type { CreateUserInput, UpdateUserInput, UserFilter } from "../generated/graphql.js";
import type { Prisma, User } from "../generated/prisma/client.js";
import { type Db, isUniqueViolation } from "../infra/prisma.js";
import { defined } from "./customers.js";
import { decodeCursor, escapeLike, type Page, paginate } from "./pagination.js";

const SORT = "FULL_NAME";

export class UserService {
  constructor(
    private readonly db: Db,
    private readonly hashPassword: (password: string) => Promise<string>,
    /** Cuentas que nadie puede dar de baja. La demo pública protege las suyas, que comparten todos los visitantes. */
    private readonly isProtected: (email: string) => boolean = () => false,
  ) {}

  me = (viewer: Viewer) => this.db.user.findUniqueOrThrow({ where: { id: viewer.id } });

  isActive = async (id: string) => (await this.db.user.count({ where: { id, isActive: true } })) === 1;

  async list(
    viewer: Viewer,
    args: { first: number; after?: string | null; filter?: UserFilter | null },
  ): Promise<Page<User>> {
    const { role, isActive } = args.filter ?? {};
    const search = parse(searchTerm, args.filter?.search);
    const contains = search ? { contains: escapeLike(search), mode: "insensitive" as const } : null;
    const where: Prisma.UserWhereInput = {
      organizationId: viewer.organizationId,
      ...(role && { role }),
      ...(isActive != null && { isActive }),
      ...(contains && { OR: [{ fullName: contains }, { email: contains }] }),
    };
    const cursor = decodeCursor(args.after, SORT);
    const after: Prisma.UserWhereInput = cursor
      ? { OR: [{ fullName: { gt: cursor.value ?? "" } }, { fullName: cursor.value ?? "", id: { gt: cursor.id } }] }
      : {};
    return paginate(
      args.first,
      (take) =>
        this.db.user.findMany({ where: { AND: [where, after] }, orderBy: [{ fullName: "asc" }, { id: "asc" }], take }),
      () => this.db.user.count({ where }),
      (u) => ({ sort: SORT, value: u.fullName, id: u.id }),
    );
  }

  async create(viewer: Viewer, raw: CreateUserInput): Promise<User> {
    const input = parse(createUserSchema, raw);
    if (input.customerId) {
      const customer = await this.db.customer.findFirst({
        where: { id: requireId(input.customerId, "el cliente"), organizationId: viewer.organizationId },
      });
      if (!customer) throw notFound("el cliente");
    }
    try {
      return await this.db.user.create({
        data: {
          organizationId: viewer.organizationId,
          customerId: input.customerId ?? null,
          role: input.role,
          fullName: input.fullName,
          email: input.email,
          phone: input.phone ?? null,
          passwordHash: await this.hashPassword(input.initialPassword),
        },
      });
    } catch (error) {
      if (isUniqueViolation(error)) throw conflict("Ese correo ya está registrado.");
      throw error;
    }
  }

  async update(viewer: Viewer, raw: UpdateUserInput): Promise<User> {
    const { userId, ...fields } = parse(updateUserSchema, raw);
    const id = requireId(userId, "el usuario");
    return this.db.$transaction(async (tx) => {
      // Primero la empresa (dos admins no se dan de baja a la vez) y luego el usuario (no se le asignan órdenes).
      if (fields.isActive === false) {
        await tx.$queryRaw`SELECT 1 FROM "Organization" WHERE id = ${viewer.organizationId}::uuid FOR UPDATE`;
      }
      await tx.$queryRaw`SELECT 1 FROM "User" WHERE id = ${id}::uuid FOR UPDATE`;
      const user = await tx.user.findFirst({ where: { id, organizationId: viewer.organizationId } });
      if (!user) throw notFound("el usuario");

      if (fields.isActive === false && user.isActive) {
        if (this.isProtected(user.email)) throw conflict("Las cuentas de la demo no se pueden dar de baja.");
        if (user.role === "ADMIN") {
          const admins = await tx.user.count({
            where: { organizationId: viewer.organizationId, role: "ADMIN", isActive: true },
          });
          if (admins <= 1) throw conflict("Es el último admin activo de la empresa.");
        }
        const activeOrders = await tx.serviceOrder.count({
          where: { technicianId: id, status: { in: [...ACTIVE_STATUSES] } },
        });
        if (activeOrders > 0) throw conflict("El técnico tiene órdenes activas. Reasígnalas primero.");
        await tx.refreshToken.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date() } });
      }
      return tx.user.update({ where: { id }, data: defined(fields) });
    });
  }
}
