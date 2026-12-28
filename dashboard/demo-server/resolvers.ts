import { randomUUID } from 'node:crypto';
import { GraphQLError, type GraphQLResolveInfo } from 'graphql';
import { PubSub, withFilter } from 'graphql-subscriptions';
import {
  customers, makeEvent, orders, organization, users,
  type Customer, type Location, type Order, type Role, type OrderEvent, type Priority, type Status, type User,
} from './data.js';

export interface Context { user: User | null }

const TOPIC = 'ORDER_CHANGED';
const pubsub = new PubSub();
const accessTokens = new Map<string, User>();
const refreshTokens = new Map<string, User>();
/** Contraseñas de las cuentas creadas en esta ejecución. Las de ejemplo usan DEMO_PASSWORD. */
const passwords = new Map<string, string>();
const DEMO_PASSWORD = 'fieldops-demo';

export const userFromToken = (token: unknown): User | null => {
  const user = typeof token === 'string' ? accessTokens.get(token) : undefined;
  return user?.isActive ? user : null;
};
export const userFromHeader = (header: string | undefined): User | null =>
  userFromToken(header?.replace(/^Bearer /, ''));

const fail = (code: string, message: string): never => {
  throw new GraphQLError(message, { extensions: { code } });
};
const failField = (path: string, message: string): never => {
  throw new GraphQLError('Revisa los datos enviados.', { extensions: { code: 'BAD_USER_INPUT', fields: [{ path, message }] } });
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

const byName = <T,>(name: (item: T) => string) => (a: T, b: T): number => name(a).localeCompare(name(b), 'es');
const matches = (search: string | null | undefined, ...values: string[]): boolean => {
  const q = search?.trim().toLowerCase();
  return !q || values.some((v) => v.toLowerCase().includes(q));
};
const sameState = (isActive: boolean, wanted: boolean | null | undefined): boolean => wanted == null || wanted === isActive;
const toLocation = (l: Partial<Location> & { address: string }): Location =>
  ({ address: l.address, latitude: l.latitude ?? null, longitude: l.longitude ?? null });

interface CustomerInput {
  name: string; contactName?: string | null; email?: string | null; phone?: string | null;
  defaultLocation?: (Partial<Location> & { address: string }) | null;
}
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
    users: (_: unknown, a: { first: number; after?: string; filter?: { role?: Role; isActive?: boolean; search?: string } }, ctx: Context) => {
      requireAdmin(ctx);
      const f = a.filter ?? {};
      const found = users.filter((u) =>
        (!f.role || u.role === f.role) && sameState(u.isActive, f.isActive) && matches(f.search, u.fullName, u.email));
      return paginate(found.sort(byName((u) => u.fullName)), a.first, a.after);
    },
    customers: (_: unknown, a: { first: number; after?: string; search?: string; isActive?: boolean }, ctx: Context) => {
      requireAdmin(ctx);
      const found = customers.filter((c) => sameState(c.isActive, a.isActive) && matches(a.search, c.name));
      return paginate(found.sort(byName((c) => c.name)), a.first, a.after);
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
      return user?.isActive && input.password === (passwords.get(user.id) ?? DEMO_PASSWORD)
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
        ? (users.find((u) => u.id === input.technicianId && u.role === 'TECHNICIAN' && u.isActive) ?? fail('NOT_FOUND', 'No existe ese técnico.'))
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
      if (!customer.isActive) fail('CONFLICT', 'El cliente está inactivo.');
      if (!input.title.trim()) fail('BAD_USER_INPUT', 'Escribe un título.');
      const technician = users.find((u) => u.id === input.technicianId && u.role === 'TECHNICIAN' && u.isActive) ?? null;
      const n = orders.length + 1;
      const at = new Date().toISOString();
      const order: Order = {
        id: `o-${n}`, code: `OS-${String(n).padStart(6, '0')}`, title: input.title.trim(),
        description: input.description ?? null, status: technician ? 'ASSIGNED' : 'NEW',
        priority: input.priority ?? 'MEDIUM', customer, assignedTechnician: technician,
        location: toLocation(input.location),
        scheduledAt: input.scheduledAt ?? null, startedAt: null, completedAt: null,
        createdBy: user, createdAt: at, updatedAt: at, version: 0, evidence: [], events: [],
      };
      orders.push(order);
      return commit(order, makeEvent(order, 'CREATED', user, null, order.status, null, at));
    },
    createCustomer: (_: unknown, { input }: { input: CustomerInput }, ctx: Context) => {
      requireAdmin(ctx);
      if (!input.name.trim()) failField('name', 'Este campo es obligatorio.');
      const customer: Customer = {
        id: randomUUID(), name: input.name.trim(), contactName: input.contactName ?? null, email: input.email ?? null,
        phone: input.phone ?? null, defaultLocation: input.defaultLocation ? toLocation(input.defaultLocation) : null,
        isActive: true, createdAt: new Date().toISOString(),
      };
      customers.push(customer);
      return customer;
    },
    updateCustomer: (
      _: unknown,
      { input: { customerId, defaultLocation, ...fields } }: { input: Partial<CustomerInput> & { customerId: string; isActive?: boolean } },
      ctx: Context,
    ) => {
      requireAdmin(ctx);
      const customer = customers.find((c) => c.id === customerId) ?? fail('NOT_FOUND', 'No encontramos el cliente.');
      if (defaultLocation !== undefined) customer.defaultLocation = defaultLocation && toLocation(defaultLocation);
      return Object.assign(customer, fields);
    },
    createUser: (
      _: unknown,
      { input }: { input: {
        fullName: string; email: string; phone?: string | null; role: Role; customerId?: string | null; initialPassword: string;
      } },
      ctx: Context,
    ) => {
      requireAdmin(ctx);
      const email = input.email.trim().toLowerCase();
      if (users.some((u) => u.email === email)) fail('CONFLICT', 'Ese correo ya está registrado.');
      if (input.initialPassword.length < 10) failField('initialPassword', 'Usa al menos 10 caracteres.');
      const customer = customers.find((c) => c.id === input.customerId) ?? null;
      if ((input.role === 'CLIENT') !== Boolean(customer)) failField('customerId', 'Elige un cliente solo para el rol Cliente.');
      const user: User = {
        id: randomUUID(), fullName: input.fullName.trim(), role: input.role, email, phone: input.phone ?? null,
        isActive: true, customer, organization, createdAt: new Date().toISOString(),
      };
      users.push(user);
      passwords.set(user.id, input.initialPassword);
      return user;
    },
    updateUser: (
      _: unknown,
      { input: { userId, ...fields } }: { input: { userId: string; fullName?: string; phone?: string | null; isActive?: boolean } },
      ctx: Context,
    ) => {
      requireAdmin(ctx);
      const user = users.find((u) => u.id === userId) ?? fail('NOT_FOUND', 'No encontramos el usuario.');
      if (fields.isActive === false && user.isActive) {
        if (user.role === 'ADMIN' && users.filter((u) => u.role === 'ADMIN' && u.isActive).length === 1) {
          fail('CONFLICT', 'Es el último admin activo de la empresa.');
        }
        if (orders.some((o) => isActive(o) && o.assignedTechnician?.id === userId)) {
          fail('CONFLICT', 'El técnico tiene órdenes activas. Reasígnalas primero.');
        }
      }
      return Object.assign(user, fields);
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
