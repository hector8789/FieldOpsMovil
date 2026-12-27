import { notFound } from "../domain/errors.js";
import { createCustomerSchema, parse, requireId, searchTerm, updateCustomerSchema } from "../domain/validation.js";
import type { Viewer } from "../domain/viewer.js";
import type { CreateCustomerInput, UpdateCustomerInput } from "../generated/graphql.js";
import type { Customer, Prisma } from "../generated/prisma/client.js";
import type { Db } from "../infra/prisma.js";
import { decodeCursor, escapeLike, type Page, paginate } from "./pagination.js";

const SORT = "NAME";

export class CustomerService {
  constructor(private readonly db: Db) {}

  async get(viewer: Viewer, id: string): Promise<Customer> {
    const customer = await this.db.customer.findFirst({
      where: { id: requireId(id, "el cliente"), organizationId: viewer.organizationId },
    });
    if (!customer) throw notFound("el cliente");
    return customer;
  }

  async list(
    viewer: Viewer,
    args: { first: number; after?: string | null; search?: string | null; isActive?: boolean | null },
  ): Promise<Page<Customer>> {
    const search = parse(searchTerm, args.search);
    const where: Prisma.CustomerWhereInput = {
      organizationId: viewer.organizationId,
      ...(args.isActive != null && { isActive: args.isActive }),
      ...(search && { name: { contains: escapeLike(search), mode: "insensitive" } }),
    };
    const cursor = decodeCursor(args.after, SORT);
    const after: Prisma.CustomerWhereInput = cursor
      ? { OR: [{ name: { gt: cursor.value ?? "" } }, { name: cursor.value ?? "", id: { gt: cursor.id } }] }
      : {};
    return paginate(
      args.first,
      (take) =>
        this.db.customer.findMany({ where: { AND: [where, after] }, orderBy: [{ name: "asc" }, { id: "asc" }], take }),
      () => this.db.customer.count({ where }),
      (c) => ({ sort: SORT, value: c.name, id: c.id }),
    );
  }

  async create(viewer: Viewer, raw: CreateCustomerInput): Promise<Customer> {
    const input = parse(createCustomerSchema, raw);
    return this.db.customer.create({
      data: {
        organizationId: viewer.organizationId,
        name: input.name,
        contactName: input.contactName ?? null,
        email: input.email ?? null,
        phone: input.phone ?? null,
        ...locationColumns(input.defaultLocation),
      },
    });
  }

  async update(viewer: Viewer, raw: UpdateCustomerInput): Promise<Customer> {
    const { customerId, defaultLocation, ...fields } = parse(updateCustomerSchema, raw);
    const { id } = await this.get(viewer, customerId);
    return this.db.customer.update({
      where: { id },
      data: { ...defined(fields), ...(defaultLocation !== undefined && locationColumns(defaultLocation)) },
    });
  }
}

const locationColumns = (
  location: { address: string; latitude?: number | null | undefined; longitude?: number | null | undefined } | null | undefined,
) => ({
  defaultAddress: location?.address ?? null,
  defaultLat: location?.latitude ?? null,
  defaultLng: location?.longitude ?? null,
});

type Defined<T> = { [K in keyof T]?: Exclude<T[K], undefined> };
/** Quita las claves ausentes: en un update, ausente significa «no cambia». */
export const defined = <T extends object>(fields: T) =>
  Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== undefined)) as Defined<T>;
