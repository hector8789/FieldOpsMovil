import { badInput, conflict, forbidden, invalidTransition, notFound, versionConflict } from "../domain/errors.js";
import { ASSIGNABLE_STATUSES, assertTransition } from "../domain/orderStatus.js";
import {
  createOrderSchema,
  isUuid,
  parse,
  requireId,
  searchTerm,
  statusNoteSchema,
  updateOrderSchema,
} from "../domain/validation.js";
import type { Viewer } from "../domain/viewer.js";
import type {
  AssignTechnicianInput,
  ChangeOrderStatusInput,
  CreateServiceOrderInput,
  OrderPriority,
  OrderSort,
  ServiceOrderFilter,
  UpdateServiceOrderInput,
} from "../generated/graphql.js";
import type { Prisma, ServiceOrder, ServiceOrderEvent } from "../generated/prisma/client.js";
import type { OrderFeed } from "../infra/orderFeed.js";
import { type Db, isUniqueViolation, type Tx } from "../infra/prisma.js";
import { findVisibleOrder, orderScope } from "./orderScope.js";
import { type CursorKey, decodeCursor, escapeLike, type Page, paginate } from "./pagination.js";

const PRIORITIES: readonly OrderPriority[] = ["LOW", "MEDIUM", "HIGH", "URGENT"];

interface Change {
  order: ServiceOrder;
  previousTechnicianId: string | null;
  events: ServiceOrderEvent[];
}

export class OrderService {
  constructor(
    private readonly db: Db,
    private readonly feed: OrderFeed,
  ) {}

  get = (viewer: Viewer, id: string) => findVisibleOrder(this.db, viewer, id);

  async list(
    viewer: Viewer,
    args: { first: number; after?: string | null; filter?: ServiceOrderFilter | null; sort: OrderSort },
  ): Promise<Page<ServiceOrder>> {
    const { sort } = args;
    const where: Prisma.ServiceOrderWhereInput = { AND: [orderScope(viewer), this.filter(viewer, args.filter ?? {})] };
    const cursor = decodeCursor(args.after, sort);
    return paginate(
      args.first,
      (take) =>
        this.db.serviceOrder.findMany({
          where: cursor ? { AND: [where, afterCursor(sort, cursor)] } : where,
          orderBy: ORDER_BY[sort],
          take,
        }),
      () => this.db.serviceOrder.count({ where }),
      (order) => ({ sort, value: sortValue(sort, order), id: order.id }),
    );
  }

  async create(viewer: Viewer, raw: CreateServiceOrderInput): Promise<ServiceOrder> {
    const input = parse(createOrderSchema, raw);
    if (viewer.role === "CLIENT") {
      if (input.priority || input.technicianId) throw forbidden("Solo un admin define la prioridad y el técnico.");
      if (input.customerId && input.customerId !== viewer.customerId) throw forbidden();
    }
    const customerId = viewer.role === "CLIENT" ? viewer.customerId : input.customerId;
    if (!customerId) throw badInput("customerId", "Elige un cliente.");

    const findExisting = () =>
      this.db.serviceOrder.findUnique({
        where: { createdById_idempotencyKey: { createdById: viewer.id, idempotencyKey: input.idempotencyKey } },
      });
    const existing = await findExisting();
    if (existing) return existing;

    try {
      const change = await this.db.$transaction(async (tx): Promise<Change> => {
        const customer = await tx.customer.findFirst({
          where: { id: requireId(customerId, "el cliente"), organizationId: viewer.organizationId },
        });
        if (!customer) throw notFound("el cliente");
        if (!customer.isActive) throw conflict("El cliente está inactivo.");
        if (input.technicianId) await lockActiveTechnician(tx, viewer, input.technicianId);

        const { lastOrderNumber } = await tx.organization.update({
          where: { id: viewer.organizationId },
          data: { lastOrderNumber: { increment: 1 } },
        });
        const order = await tx.serviceOrder.create({
          data: {
            organizationId: viewer.organizationId,
            number: lastOrderNumber,
            customerId,
            createdById: viewer.id,
            idempotencyKey: input.idempotencyKey,
            title: input.title,
            description: input.description ?? null,
            priority: input.priority ?? "MEDIUM",
            scheduledAt: input.scheduledAt ?? null,
            address: input.location.address,
            latitude: input.location.latitude ?? null,
            longitude: input.location.longitude ?? null,
            technicianId: input.technicianId ?? null,
            status: input.technicianId ? "ASSIGNED" : "NEW",
          },
        });
        const events = [await addEvent(tx, viewer, order, { type: "CREATED" })];
        if (input.technicianId) {
          events.push(
            await addEvent(tx, viewer, order, {
              type: "ASSIGNED",
              fromStatus: "NEW",
              toStatus: "ASSIGNED",
              // Un milisegundo después, para que el historial conserve el orden.
              createdAt: new Date(events[0]!.createdAt.getTime() + 1),
            }),
          );
        }
        return { order, previousTechnicianId: null, events };
      });
      return await this.announce(change);
    } catch (error) {
      // Dos reintentos a la vez: el segundo choca con la clave y devuelve la orden del primero.
      const winner = isUniqueViolation(error) ? await findExisting() : null;
      if (winner) return winner;
      throw error;
    }
  }

  async update(viewer: Viewer, raw: UpdateServiceOrderInput): Promise<ServiceOrder> {
    const input = parse(updateOrderSchema, raw);
    const change = await this.db.$transaction(async (tx): Promise<Change> => {
      const order = await findVisibleOrder(tx, viewer, input.orderId);
      if (order.version !== input.expectedVersion) throw versionConflict();
      if (order.status === "COMPLETED" || order.status === "CANCELLED") {
        throw conflict("Una orden terminada o cancelada no se puede editar.");
      }
      const data: Prisma.ServiceOrderUpdateManyMutationInput = {
        ...(input.title !== undefined && { title: input.title }),
        ...(input.description !== undefined && { description: input.description }),
        ...(input.priority !== undefined && { priority: input.priority }),
        ...(input.scheduledAt !== undefined && { scheduledAt: input.scheduledAt }),
        ...(input.location && {
          address: input.location.address,
          latitude: input.location.latitude ?? null,
          longitude: input.location.longitude ?? null,
        }),
      };
      if (Object.keys(data).length === 0) return { order, previousTechnicianId: order.technicianId, events: [] };
      return this.write(tx, viewer, order, data, { type: "UPDATED" });
    });
    return this.announce(change);
  }

  async assign(viewer: Viewer, input: AssignTechnicianInput): Promise<ServiceOrder> {
    const technicianId = input.technicianId ?? null;
    const change = await this.db.$transaction(async (tx): Promise<Change> => {
      const order = await findVisibleOrder(tx, viewer, input.orderId);
      const target = technicianId ? "ASSIGNED" : "NEW";
      if (order.status === target && order.technicianId === technicianId) {
        return { order, previousTechnicianId: technicianId, events: [] };
      }
      if (order.version !== input.expectedVersion) throw versionConflict();
      if (!ASSIGNABLE_STATUSES.includes(order.status)) {
        throw invalidTransition(`No se puede cambiar el técnico de una orden en ${order.status}.`);
      }
      if (technicianId) await lockActiveTechnician(tx, viewer, technicianId);
      return this.write(tx, viewer, order, { technicianId, status: target }, {
        type: technicianId ? "ASSIGNED" : "UNASSIGNED",
        ...(order.status !== target && { fromStatus: order.status, toStatus: target }),
      });
    });
    return this.announce(change);
  }

  /** Sigue el orden de comprobaciones de docs/transiciones.md. */
  async changeStatus(viewer: Viewer, input: ChangeOrderStatusInput): Promise<ServiceOrder> {
    const { status } = input;
    const change = await this.db.$transaction(async (tx): Promise<Change> => {
      const order = await findVisibleOrder(tx, viewer, input.orderId);
      if (status === "NEW" || status === "ASSIGNED") {
        throw badInput("status", "A este estatus se llega al asignar o quitar al técnico.");
      }
      if (order.status === status) return { order, previousTechnicianId: order.technicianId, events: [] };
      if (order.version !== input.expectedVersion) throw versionConflict();
      const note = parse(statusNoteSchema, { note: input.note }).note ?? null;
      assertTransition(order.status, status, viewer.role, note);

      const reopening = order.status === "COMPLETED";
      if (reopening && order.technicianId) await lockActiveTechnician(tx, viewer, order.technicianId);
      const now = new Date();
      return this.write(
        tx,
        viewer,
        order,
        {
          status,
          ...(status === "IN_PROGRESS" && !order.startedAt && { startedAt: now }),
          ...(status === "COMPLETED" && { completedAt: now }),
          ...(reopening && { completedAt: null }),
        },
        { type: "STATUS_CHANGED", fromStatus: order.status, toStatus: status, note },
      );
    });
    return this.announce(change);
  }

  /** Escribe solo si la versión sigue igual: así dos cambios simultáneos no se pisan. */
  private async write(
    tx: Tx,
    viewer: Viewer,
    before: ServiceOrder,
    data: Prisma.ServiceOrderUncheckedUpdateManyInput,
    event: EventData,
  ): Promise<Change> {
    const { count } = await tx.serviceOrder.updateMany({
      where: { id: before.id, version: before.version },
      data: { ...data, version: { increment: 1 } },
    });
    if (count === 0) throw versionConflict();
    const order = await tx.serviceOrder.findUniqueOrThrow({ where: { id: before.id } });
    return { order, previousTechnicianId: before.technicianId, events: [await addEvent(tx, viewer, order, event)] };
  }

  private async announce({ order, previousTechnicianId, events }: Change): Promise<ServiceOrder> {
    for (const event of events) {
      await this.feed.publish({
        organizationId: order.organizationId,
        orderId: order.id,
        customerId: order.customerId,
        technicianId: order.technicianId,
        previousTechnicianId,
        type: event.type,
        event,
        visibleToClient: true,
      });
    }
    return order;
  }

  private filter(viewer: Viewer, filter: ServiceOrderFilter): Prisma.ServiceOrderWhereInput {
    if (viewer.role !== "ADMIN" && (filter.technicianId || filter.customerId)) {
      throw forbidden("Solo un admin filtra por técnico o cliente.");
    }
    const and: Prisma.ServiceOrderWhereInput[] = [];
    if (filter.statuses?.length) and.push({ status: { in: filter.statuses } });
    if (filter.priorities?.length) and.push({ priority: { in: filter.priorities } });
    for (const key of ["technicianId", "customerId"] as const) {
      const id = filter[key];
      if (id) and.push(isUuid(id) ? { [key]: id } : { id: { in: [] } });
    }
    if (filter.scheduledFrom) and.push({ scheduledAt: { gte: filter.scheduledFrom } });
    if (filter.scheduledTo) and.push({ scheduledAt: { lt: filter.scheduledTo } });
    const search = parse(searchTerm, filter.search);
    if (search) {
      const contains = { contains: escapeLike(search), mode: "insensitive" as const };
      const number = /^(?:os-?)?(\d{1,9})$/i.exec(search)?.[1];
      and.push({
        OR: [
          { title: contains },
          { address: contains },
          { customer: { name: contains } },
          ...(number ? [{ number: Number(number) }] : []),
        ],
      });
    }
    return { AND: and };
  }
}

type EventData = Pick<Prisma.ServiceOrderEventUncheckedCreateInput, "type" | "fromStatus" | "toStatus" | "note" | "createdAt">;

export const addEvent = (tx: Tx, viewer: Viewer, order: { id: string }, data: EventData) =>
  tx.serviceOrderEvent.create({ data: { ...data, orderId: order.id, actorId: viewer.id } });

/** Bloquea la fila del técnico para que no lo den de baja mientras se le asigna una orden. */
async function lockActiveTechnician(tx: Tx, viewer: Viewer, id: string): Promise<void> {
  requireId(id, "el técnico");
  await tx.$queryRaw`SELECT 1 FROM "User" WHERE id = ${id}::uuid FOR UPDATE`;
  const technician = await tx.user.findFirst({
    where: { id, organizationId: viewer.organizationId, role: "TECHNICIAN" },
  });
  if (!technician) throw notFound("el técnico");
  if (!technician.isActive) throw conflict("El técnico está inactivo.");
}

const ORDER_BY: Record<OrderSort, Prisma.ServiceOrderOrderByWithRelationInput[]> = {
  CREATED_AT_DESC: [{ createdAt: "desc" }, { id: "desc" }],
  SCHEDULED_AT_ASC: [{ scheduledAt: { sort: "asc", nulls: "last" } }, { id: "asc" }],
  PRIORITY_DESC: [{ priority: "desc" }, { createdAt: "desc" }, { id: "desc" }],
};

function sortValue(sort: OrderSort, order: ServiceOrder): string | null {
  switch (sort) {
    case "CREATED_AT_DESC":
      return order.createdAt.toISOString();
    case "SCHEDULED_AT_ASC":
      return order.scheduledAt?.toISOString() ?? null;
    case "PRIORITY_DESC":
      return `${order.priority}|${order.createdAt.toISOString()}`;
  }
}

/** Filas posteriores al cursor. Compara valores, así que insertar órdenes no duplica ni salta filas. */
function afterCursor(sort: OrderSort, { value, id }: CursorKey): Prisma.ServiceOrderWhereInput {
  const olderThan = (iso: string): Prisma.ServiceOrderWhereInput => {
    const date = cursorDate(iso);
    return { OR: [{ createdAt: { lt: date } }, { createdAt: date, id: { lt: id } }] };
  };
  switch (sort) {
    case "CREATED_AT_DESC":
      return olderThan(value ?? "");
    case "SCHEDULED_AT_ASC": {
      if (value === null) return { scheduledAt: null, id: { gt: id } };
      const date = cursorDate(value);
      return { OR: [{ scheduledAt: { gt: date } }, { scheduledAt: date, id: { gt: id } }, { scheduledAt: null }] };
    }
    case "PRIORITY_DESC": {
      const [name = "", iso = ""] = (value ?? "").split("|");
      const rank = PRIORITIES.indexOf(name as OrderPriority);
      if (rank < 0) throw badInput("after", "El cursor no es válido para este orden.");
      return {
        OR: [{ priority: { in: PRIORITIES.slice(0, rank) } }, { priority: PRIORITIES[rank]!, ...olderThan(iso) }],
      };
    }
  }
}

function cursorDate(iso: string): Date {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) throw badInput("after", "El cursor no es válido para este orden.");
  return date;
}
