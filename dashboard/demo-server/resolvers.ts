import { randomUUID } from 'node:crypto';
import { GraphQLError, type GraphQLResolveInfo } from 'graphql';
import { PubSub, withFilter } from 'graphql-subscriptions';
import {
  customers, makeEvent, orders, users,
  type Location, type Order, type OrderEvent, type Priority, type Status, type User,
} from './data.js';

export interface Context { user: User | null }

const TOPIC = 'ORDER_CHANGED';
const pubsub = new PubSub();
const accessTokens = new Map<string, User>();
const refreshTokens = new Map<string, User>();

export const userFromToken = (token: unknown): User | null =>
  typeof token === 'string' ? (accessTokens.get(token) ?? null) : null;
export const userFromHeader = (header: string | undefined): User | null =>
  userFromToken(header?.replace(/^Bearer /, ''));

const fail = (code: string, message: string): never => {
  throw new GraphQLError(message, { extensions: { code } });
};
const requireUser = (ctx: Context): User => ctx.user ?? fail('UNAUTHENTICATED', 'Inicia sesión.');
const requireAdmin = (ctx: Context): User => {
  const user = requireUser(ctx);
  return user.role === 'ADMIN' ? user : fail('FORBIDDEN', 'Solo un administrador puede hacer esto.');
};
const canSee = (user: User, order: Order): boolean =>
  user.role === 'ADMIN' || order.assignedTechnician?.id === user.id;

const TRANSITIONS: Record<Status, Status[]> = {
  NEW: ['CANCELLED'],
  ASSIGNED: ['EN_ROUTE', 'IN_PROGRESS', 'CANCELLED'],
  EN_ROUTE: ['IN_PROGRESS', 'CANCELLED'],
  IN_PROGRESS: ['ON_HOLD', 'COMPLETED', 'CANCELLED'],
  ON_HOLD: ['IN_PROGRESS', 'CANCELLED'],
  COMPLETED: ['IN_PROGRESS'],
  CANCELLED: [],
};
const NOTE_REQUIRED: Status[] = ['ON_HOLD', 'COMPLETED', 'CANCELLED'];
const isActive = (o: Order): boolean => o.status !== 'COMPLETED' && o.status !== 'CANCELLED';
const transitionsFor = (user: User | null, o: Order): Status[] =>
  TRANSITIONS[o.status].filter((s) => user?.role === 'ADMIN' || (s !== 'CANCELLED' && o.status !== 'COMPLETED'));

const issueSession = (user: User) => {
  const accessToken = randomUUID();
  const refreshToken = randomUUID();
  accessTokens.set(accessToken, user);
  refreshTokens.set(refreshToken, user);
  return {
    accessToken, refreshToken, user,
    accessTokenExpiresAt: new Date(Date.now() + 15 * 60_000).toISOString(),
  };
};

const findOrder = (user: User, id: string): Order => {
  const order = orders.find((o) => o.id === id);
  return order && canSee(user, order) ? order : fail('NOT_FOUND', 'No existe esa orden.');
};
const checkVersion = (order: Order, expected: number): void => {
  if (order.version !== expected) fail('VERSION_CONFLICT', 'La orden cambió mientras la editabas.');
};
const commit = (order: Order, event: OrderEvent): Order => {
  order.version += 1;
  order.updatedAt = event.createdAt;
  order.events.unshift(event);
  void pubsub.publish(TOPIC, { serviceOrderChanged: { orderId: order.id, type: event.type, order: { ...order }, event } });
  return order;
};

const paginate = <T extends { id: string }>(items: T[], first: number, after?: string | null) => {
  if (first < 1 || first > 100) fail('BAD_USER_INPUT', '`first` va de 1 a 100.');
  const start = after ? items.findIndex((i) => i.id === Buffer.from(after, 'base64url').toString()) + 1 : 0;
  const edges = items.slice(start, start + first)
    .map((node) => ({ node, cursor: Buffer.from(node.id).toString('base64url') }));
  return {
    edges, totalCount: items.length,
    pageInfo: { hasNextPage: start + first < items.length, endCursor: edges.at(-1)?.cursor ?? null },
  };
};

interface OrderFilter {
  statuses?: Status[] | null; priorities?: Priority[] | null; technicianId?: string | null;
  customerId?: string | null; search?: string | null;
}
const RANK: Record<Priority, number> = { URGENT: 3, HIGH: 2, MEDIUM: 1, LOW: 0 };

const filtered = withFilter(
  () => pubsub.asyncIterableIterator(TOPIC),
  (payload?: { serviceOrderChanged: { order: Order } }, args?: { orderId?: string | null }, ctx?: Context) => {
    if (!payload || !ctx?.user) return false;
    const { order } = payload.serviceOrderChanged;
    return (!args?.orderId || order.id === args.orderId) && canSee(ctx.user, order);
  },
);

export const resolvers = {
  ServiceOrder: {
    availableTransitions: (o: Order, _: unknown, ctx: Context) => transitionsFor(ctx.user, o),
  },
  Query: {
    me: (_: unknown, __: unknown, ctx: Context) => requireUser(ctx),
    serviceOrder: (_: unknown, { id }: { id: string }, ctx: Context) => findOrder(requireUser(ctx), id),
    serviceOrders: (
      _: unknown,
      args: { first: number; after?: string | null; filter?: OrderFilter | null; sort: string },
      ctx: Context,
    ) => {
      const user = requireUser(ctx);
      const f = args.filter ?? {};
      const q = f.search?.trim().toLowerCase();
      const found = orders.filter((o) =>
        canSee(user, o) &&
        (!f.statuses?.length || f.statuses.includes(o.status)) &&
        (!f.priorities?.length || f.priorities.includes(o.priority)) &&
        (!f.technicianId || o.assignedTechnician?.id === f.technicianId) &&
        (!f.customerId || o.customer.id === f.customerId) &&
        (!q || [o.code, o.title, o.location.address, o.customer.name].some((v) => v.toLowerCase().includes(q))));
      found.sort((a, b) => {
        const recent = b.createdAt.localeCompare(a.createdAt);
        if (args.sort === 'PRIORITY_DESC') return RANK[b.priority] - RANK[a.priority] || recent;
        if (args.sort === 'SCHEDULED_AT_ASC') return (a.scheduledAt ?? '9').localeCompare(b.scheduledAt ?? '9') || recent;
        return recent;
      });
      return paginate(found, args.first, args.after);
    },
    users: (_: unknown, a: { first: number; after?: string; filter?: { role?: string } }, ctx: Context) => {
      requireAdmin(ctx);
      return paginate(users.filter((u) => !a.filter?.role || u.role === a.filter.role), a.first, a.after);
    },
    customers: (_: unknown, a: { first: number; after?: string }, ctx: Context) => {
      requireAdmin(ctx);
      return paginate(customers, a.first, a.after);
    },
    dashboardMetrics: (_: unknown, { from, to }: { from: string; to: string }, ctx: Context) => {
      requireAdmin(ctx);
      const nowIso = new Date().toISOString();
      const active = orders.filter(isActive);
      const done = orders.filter((o) => o.completedAt && o.completedAt >= from && o.completedAt < to);
      const minutes = done.filter((o) => o.startedAt)
        .map((o) => (Date.parse(o.completedAt!) - Date.parse(o.startedAt!)) / 60_000);
      return {
        countsByStatus: (Object.keys(TRANSITIONS) as Status[])
          .map((status) => ({ status, count: orders.filter((o) => o.status === status).length })),
        activeCount: active.length,
        unassignedCount: orders.filter((o) => o.status === 'NEW').length,
        overdueCount: active.filter((o) => o.scheduledAt && o.scheduledAt < nowIso).length,
        urgentActiveCount: active.filter((o) => o.priority === 'URGENT').length,
        completedInPeriod: done.length,
        averageResolutionMinutes: minutes.length ? minutes.reduce((a, b) => a + b, 0) / minutes.length : null,
      };
    },
  },
  Mutation: {
    login: (_: unknown, { input }: { input: { email: string; password: string } }) => {
      const user = users.find((u) => u.email === input.email.trim().toLowerCase());
      return user && input.password === 'fieldops-demo'
        ? issueSession(user)
        : fail('UNAUTHENTICATED', 'Correo o contraseña incorrectos.');
    },
    refreshSession: (_: unknown, { refreshToken }: { refreshToken: string }) => {
      const user = refreshTokens.get(refreshToken) ?? fail('UNAUTHENTICATED', 'La sesión venció.');
      refreshTokens.delete(refreshToken);
      return issueSession(user);
    },
    logout: (_: unknown, { refreshToken }: { refreshToken: string }) => {
      refreshTokens.delete(refreshToken);
      return true;
    },
    changeOrderStatus: (
      _: unknown,
      { input }: { input: { orderId: string; expectedVersion: number; status: Status; note?: string | null } },
      ctx: Context,
    ) => {
      const user = requireUser(ctx);
      const order = findOrder(user, input.orderId);
      if (order.status === input.status) return order;
      checkVersion(order, input.expectedVersion);
      if (!transitionsFor(user, order).includes(input.status)) {
        fail('INVALID_TRANSITION', 'Ese cambio de estatus no está permitido.');
      }
      if ((NOTE_REQUIRED.includes(input.status) || order.status === 'COMPLETED') && !input.note?.trim()) {
        fail('BAD_USER_INPUT', 'Escribe una nota para este cambio.');
      }
      const from = order.status;
      const at = new Date().toISOString();
      order.status = input.status;
      if (input.status === 'IN_PROGRESS') { order.startedAt ??= at; order.completedAt = null; }
      if (input.status === 'COMPLETED') order.completedAt = at;
      return commit(order, makeEvent(order, 'STATUS_CHANGED', user, from, input.status, input.note ?? null, at));
    },
    assignTechnician: (
      _: unknown,
      { input }: { input: { orderId: string; expectedVersion: number; technicianId?: string | null } },
      ctx: Context,
    ) => {
      const user = requireAdmin(ctx);
      const order = findOrder(user, input.orderId);
      checkVersion(order, input.expectedVersion);
      if (!['NEW', 'ASSIGNED', 'EN_ROUTE', 'ON_HOLD'].includes(order.status)) {
        fail('INVALID_TRANSITION', 'No se puede reasignar en este estatus.');
      }
      const technician = input.technicianId
        ? (users.find((u) => u.id === input.technicianId && u.role === 'TECHNICIAN') ?? fail('NOT_FOUND', 'No existe ese técnico.'))
        : null;
      const from = order.status;
      order.assignedTechnician = technician;
      order.status = technician ? 'ASSIGNED' : 'NEW';
      const changed = from !== order.status;
      return commit(order, makeEvent(order, technician ? 'ASSIGNED' : 'UNASSIGNED', user,
        changed ? from : null, changed ? order.status : null, null));
    },
    updateServiceOrder: (
      _: unknown,
      { input }: { input: { orderId: string; expectedVersion: number; priority?: Priority | null; location?: Location | null } },
      ctx: Context,
    ) => {
      const user = requireAdmin(ctx);
      const order = findOrder(user, input.orderId);
      checkVersion(order, input.expectedVersion);
      if (!isActive(order)) fail('INVALID_TRANSITION', 'La orden ya está cerrada.');
      if (input.priority) order.priority = input.priority;
      if (input.location) order.location = { ...input.location };
      return commit(order, makeEvent(order, 'UPDATED', user, null, null, null));
    },
    setEvidenceVisibility: (
      _: unknown,
      { evidenceId, visibleToClient }: { evidenceId: string; visibleToClient: boolean },
      ctx: Context,
    ) => {
      requireAdmin(ctx);
      const evidence = orders.flatMap((o) => o.evidence).find((e) => e.id === evidenceId)
        ?? fail('NOT_FOUND', 'No existe esa evidencia.');
      evidence.visibleToClient = visibleToClient;
      return evidence;
    },
    createServiceOrder: (
      _: unknown,
      { input }: { input: {
        customerId?: string | null; title: string; description?: string | null; priority?: Priority | null;
        scheduledAt?: string | null; location: { address: string; latitude?: number | null; longitude?: number | null };
        technicianId?: string | null;
      } },
      ctx: Context,
    ) => {
      const user = requireAdmin(ctx);
      const customer = customers.find((c) => c.id === input.customerId) ?? fail('BAD_USER_INPUT', 'Elige un cliente.');
      if (!input.title.trim()) fail('BAD_USER_INPUT', 'Escribe un título.');
      const technician = users.find((u) => u.id === input.technicianId && u.role === 'TECHNICIAN') ?? null;
      const n = orders.length + 1;
      const at = new Date().toISOString();
      const order: Order = {
        id: `o-${n}`, code: `OS-${String(n).padStart(6, '0')}`, title: input.title.trim(),
        description: input.description ?? null, status: technician ? 'ASSIGNED' : 'NEW',
        priority: input.priority ?? 'MEDIUM', customer, assignedTechnician: technician,
        location: { address: input.location.address, latitude: input.location.latitude ?? null, longitude: input.location.longitude ?? null },
        scheduledAt: input.scheduledAt ?? null, startedAt: null, completedAt: null,
        createdBy: user, createdAt: at, updatedAt: at, version: 0, evidence: [], events: [],
      };
      orders.push(order);
      return commit(order, makeEvent(order, 'CREATED', user, null, order.status, null, at));
    },
  },
  Subscription: {
    serviceOrderChanged: {
      subscribe: (_: unknown, args: { orderId?: string | null }, ctx: Context, info: GraphQLResolveInfo) => {
        requireUser(ctx);
        return filtered(undefined, args, ctx, info);
      },
    },
  },
};
