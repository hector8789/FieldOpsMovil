import { ApolloLink } from '@apollo/client';
import { buildSchema, execute, GraphQLError, type ExecutionResult } from 'graphql';
import { Observable } from 'rxjs';

import type {
  AddNoteEvidenceInput,
  AddPhotoEvidenceInput,
  ChangeOrderStatusInput,
  CreateServiceOrderInput,
  EvidenceKind,
  LoginInput,
  OrderEventType,
  OrderPriority,
  OrderSort,
  OrderStatus,
  RequestPhotoUploadInput,
  Role,
  ServiceOrderFilter,
} from '../graphql/generated';
import type { MockControls } from '../services/createServices';
import type { PhotoService, PreparedPhoto, UploadTicket } from '../services/photos';
import * as seed from './data';
import { typeDefs } from './schema.generated';

/*
 * Servidor simulado en memoria. Ejecuta el mismo esquema que el backend real
 * (docs/schema.graphql) y sigue docs/transiciones.md, solo en lo que usa la app.
 */

interface MockUser {
  id: string;
  fullName: string;
  email: string;
  password: string;
  role: Role;
  /** Solo en usuarios CLIENT. */
  customer: MockCustomer | null;
}

interface MockCustomer {
  id: string;
  name: string;
  contactName: string;
  phone: string | null;
  defaultLocation: MockLocation;
}

interface MockLocation {
  address: string;
  latitude: number | null;
  longitude: number | null;
}

interface MockEvidence {
  id: string;
  orderId: string;
  kind: EvidenceKind;
  note: string | null;
  photoUrl: string | null;
  visibleToClient: boolean;
  capturedAt: string;
  createdAt: string;
  createdBy: MockUser;
}

interface MockEvent {
  id: string;
  orderId: string;
  type: OrderEventType;
  fromStatus: OrderStatus | null;
  toStatus: OrderStatus | null;
  note: string | null;
  createdAt: string;
  actor: MockUser;
}

export interface MockOrder {
  id: string;
  code: string;
  title: string;
  description: string | null;
  status: OrderStatus;
  priority: OrderPriority;
  customer: MockCustomer;
  assignedTechnician: MockUser | null;
  location: MockLocation;
  scheduledAt: string | null;
  startedAt: string | null;
  completedAt: string | null;
  createdAt: string;
  version: number;
  evidence: MockEvidence[];
  events: MockEvent[];
}

interface Context {
  user: MockUser | null;
}

interface Change {
  orderId: string;
  type: OrderEventType;
  order: MockOrder;
  /** Quien acaba de perder la orden también recibe el aviso. */
  previousTechnician?: MockUser | null;
  hiddenFromClient?: boolean;
}

const TECHNICIAN_TRANSITIONS: Partial<Record<OrderStatus, OrderStatus[]>> = {
  ASSIGNED: ['EN_ROUTE', 'IN_PROGRESS'],
  EN_ROUTE: ['IN_PROGRESS'],
  IN_PROGRESS: ['COMPLETED', 'ON_HOLD'],
  ON_HOLD: ['IN_PROGRESS'],
};

const CLIENT_TRANSITIONS: Partial<Record<OrderStatus, OrderStatus[]>> = { NEW: ['CANCELLED'] };
const CLIENT_EVENTS: OrderEventType[] = ['CREATED', 'ASSIGNED', 'STATUS_CHANGED'];

const NOTE_REQUIRED: OrderStatus[] = ['ON_HOLD', 'COMPLETED', 'CANCELLED'];
const PRIORITY_RANK: Record<OrderPriority, number> = { URGENT: 0, HIGH: 1, MEDIUM: 2, LOW: 3 };
const HOUR_MS = 3_600_000;
const ACCESS_TOKEN_MS = 15 * 60_000;

function fail(code: string, message: string, fields?: { path: string; message: string }[]): never {
  throw new GraphQLError(message, { extensions: { code, ...(fields ? { fields } : {}) } });
}

const schema = buildSchema(typeDefs);

export interface MockBackend extends MockControls {
  link: ApolloLink;
  photos: Pick<PhotoService, 'upload'>;
  orders: MockOrder[];
  /** Operaciones recibidas, en orden. Para las pruebas. */
  requests: string[];
  expireAccessTokens: () => void;
  /** Cambio hecho por otra persona, por ejemplo un admin desde el dashboard. */
  changeAsAdmin: (orderId: string, change: Partial<Pick<MockOrder, 'priority' | 'title'>>) => void;
  unassign: (orderId: string) => void;
  /** Asigna la orden al técnico de demostración. */
  assign: (orderId: string) => void;
  setEvidenceVisibility: (evidenceId: string, visibleToClient: boolean) => void;
}

interface MockOptions {
  latencyMs?: number;
}

export function createMockBackend({ latencyMs = 600 }: MockOptions = {}): MockBackend {
  let sequence = 0;
  let online = true;
  const nextId = (prefix: string) => `${prefix}-${(sequence += 1)}`;
  const now = () => new Date().toISOString();

  const customers = seed.customers.map((customer, index): MockCustomer => ({
    ...customer,
    id: `customer-${index + 1}`,
    defaultLocation: {
      address: seed.orders.find((order) => order[1] === index)?.[2] ?? '',
      latitude: null,
      longitude: null,
    },
  }));

  const technician: MockUser = {
    id: 'user-tech',
    fullName: 'Diego Salas',
    email: 'tecnico@demo.fieldops.dev',
    password: 'FieldOps-Demo-2027',
    role: 'TECHNICIAN',
    customer: null,
  };
  const admin: MockUser = {
    id: 'user-admin',
    fullName: 'Ana Torres',
    email: 'admin@demo.fieldops.dev',
    password: 'FieldOps-Demo-2027',
    role: 'ADMIN',
    customer: null,
  };
  const client: MockUser = {
    id: 'user-client',
    fullName: seed.customers[seed.DEMO_CUSTOMER].contactName,
    email: 'cliente@demo.fieldops.dev',
    password: 'FieldOps-Demo-2027',
    role: 'CLIENT',
    customer: customers[seed.DEMO_CUSTOMER]!,
  };
  const users = [technician, admin, client];

  const accessTokens = new Map<string, { user: MockUser; expiresAt: number }>();
  const refreshTokens = new Map<string, MockUser>();
  const uploads = new Map<string, string>();
  const evidenceByKey = new Map<string, MockEvidence>();
  const orderByKey = new Map<string, MockOrder>();
  const requests: string[] = [];
  const listeners = new Set<(change: Change) => void>();

  const orders = seed.orders.map(
    ([title, customer, address, priority, status, hours, description], index): MockOrder => {
      const id = `order-${index + 1}`;
      const createdAt = new Date(Date.now() - (index + 24) * HOUR_MS).toISOString();
      const scheduledAt = new Date(Date.now() + hours * HOUR_MS).toISOString();
      const started = ['IN_PROGRESS', 'ON_HOLD', 'COMPLETED'].includes(status);
      return {
        id,
        code: `OS-${String(1201 + index).padStart(6, '0')}`,
        title,
        description,
        status,
        priority,
        customer: customers[customer]!,
        assignedTechnician: technician,
        location: { address, latitude: null, longitude: null },
        scheduledAt,
        startedAt: started ? scheduledAt : null,
        completedAt: status === 'COMPLETED' ? scheduledAt : null,
        createdAt,
        version: 1,
        evidence: seed.evidence
          .filter(([order]) => order === index)
          .map(([, note, visibleToClient]): MockEvidence => ({
            id: nextId('evidence'),
            orderId: id,
            kind: 'NOTE',
            note,
            photoUrl: null,
            visibleToClient,
            capturedAt: scheduledAt,
            createdAt: scheduledAt,
            createdBy: technician,
          })),
        events: [
          {
            id: nextId('event'),
            orderId: id,
            type: 'ASSIGNED',
            fromStatus: 'NEW',
            toStatus: 'ASSIGNED',
            note: null,
            createdAt,
            actor: admin,
          },
        ],
      };
    },
  );

  const emit = (change: Change) => listeners.forEach((listener) => listener(change));

  const requireUser = ({ user }: Context): MockUser =>
    user ?? fail('UNAUTHENTICATED', 'Sesión no válida');

  const canSee = (user: MockUser, order: MockOrder): boolean =>
    user.role === 'CLIENT'
      ? order.customer.id === user.customer?.id
      : order.assignedTechnician?.id === user.id;

  const requireTechnician = (context: Context): MockUser => {
    const user = requireUser(context);
    return user.role === 'TECHNICIAN' ? user : fail('FORBIDDEN', 'Tu rol no permite esta operación');
  };

  const transitionsFor = (user: MockUser, status: OrderStatus): OrderStatus[] =>
    (user.role === 'CLIENT' ? CLIENT_TRANSITIONS : TECHNICIAN_TRANSITIONS)[status] ?? [];

  const findOrder = (id: string, context: Context): MockOrder => {
    const user = requireUser(context);
    const order = orders.find((item) => item.id === id && canSee(user, item));
    return order ?? fail('NOT_FOUND', 'Orden no encontrada');
  };

  /** La orden como la entrega el servidor a cada rol. */
  const view = (order: MockOrder, user: MockUser) => {
    const isClient = user.role === 'CLIENT';
    return {
      ...order,
      events: order.events
        .filter((event) => !isClient || CLIENT_EVENTS.includes(event.type))
        .map((event) =>
          // El motivo de una pausa es interno.
          isClient && event.toStatus !== 'COMPLETED' && event.toStatus !== 'CANCELLED'
            ? { ...event, note: null }
            : event,
        ),
      evidence: order.evidence.filter((item) => !isClient || item.visibleToClient),
      availableTransitions: transitionsFor(user, order.status),
    };
  };

  const startSession = (user: MockUser) => {
    const accessToken = nextId('access');
    const refreshToken = nextId('refresh');
    const expiresAt = Date.now() + ACCESS_TOKEN_MS;
    accessTokens.set(accessToken, { user, expiresAt });
    refreshTokens.set(refreshToken, user);
    return {
      accessToken,
      accessTokenExpiresAt: new Date(expiresAt).toISOString(),
      refreshToken,
      user,
    };
  };

  const addEvidence = (
    context: Context,
    input: { idempotencyKey: string; orderId: string; capturedAt: string; visibleToClient?: boolean },
    content: Pick<MockEvidence, 'kind' | 'note' | 'photoUrl'>,
  ): MockEvidence => {
    const user = requireTechnician(context);
    const order = findOrder(input.orderId, context);
    const previous = evidenceByKey.get(input.idempotencyKey);
    if (previous) return previous;
    const evidence: MockEvidence = {
      id: nextId('evidence'),
      orderId: order.id,
      ...content,
      visibleToClient: input.visibleToClient ?? false,
      capturedAt: input.capturedAt,
      createdAt: now(),
      createdBy: user,
    };
    evidenceByKey.set(input.idempotencyKey, evidence);
    order.evidence.unshift(evidence);
    order.events.unshift({
      id: nextId('event'),
      orderId: order.id,
      type: 'EVIDENCE_ADDED',
      fromStatus: null,
      toStatus: null,
      note: null,
      createdAt: evidence.createdAt,
      actor: user,
    });
    emit({
      orderId: order.id,
      type: 'EVIDENCE_ADDED',
      order,
      hiddenFromClient: !evidence.visibleToClient,
    });
    return evidence;
  };

  const matches = (order: MockOrder, filter: ServiceOrderFilter) => {
    if (filter.statuses?.length && !filter.statuses.includes(order.status)) return false;
    if (filter.priorities?.length && !filter.priorities.includes(order.priority)) return false;
    const search = filter.search?.trim().toLowerCase();
    if (!search) return true;
    return [order.code, order.title, order.location.address, order.customer.name].some((text) =>
      text.toLowerCase().includes(search),
    );
  };

  const COMPARE: Record<OrderSort, (a: MockOrder, b: MockOrder) => number> = {
    CREATED_AT_DESC: (a, b) => b.createdAt.localeCompare(a.createdAt),
    SCHEDULED_AT_ASC: (a, b) => (a.scheduledAt ?? '9').localeCompare(b.scheduledAt ?? '9'),
    PRIORITY_DESC: (a, b) =>
      PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority] || b.createdAt.localeCompare(a.createdAt),
  };

  const root = {
    login({ input }: { input: LoginInput }) {
      const user = users.find(
        (item) => item.email === input.email.trim().toLowerCase() && item.password === input.password,
      );
      return startSession(user ?? fail('UNAUTHENTICATED', 'Credenciales no válidas'));
    },
    refreshSession({ refreshToken }: { refreshToken: string }) {
      const user = refreshTokens.get(refreshToken);
      if (!user) {
        refreshTokens.clear();
        return fail('UNAUTHENTICATED', 'La sesión terminó');
      }
      refreshTokens.delete(refreshToken);
      return startSession(user);
    },
    logout({ refreshToken }: { refreshToken: string }) {
      refreshTokens.delete(refreshToken);
      return true;
    },
    serviceOrders(
      args: { first: number; after?: string; filter?: ServiceOrderFilter; sort: OrderSort },
      context: Context,
    ) {
      const user = requireUser(context);
      const found = orders
        .filter((order) => canSee(user, order) && matches(order, args.filter ?? {}))
        .sort(COMPARE[args.sort]);
      const start = args.after ? found.findIndex((order) => order.id === args.after) + 1 : 0;
      const page = found.slice(start, start + args.first);
      return {
        edges: page.map((order) => ({ cursor: order.id, node: view(order, user) })),
        pageInfo: {
          hasNextPage: start + args.first < found.length,
          endCursor: page.at(-1)?.id ?? null,
        },
        totalCount: found.length,
      };
    },
    serviceOrder: ({ id }: { id: string }, context: Context) =>
      view(findOrder(id, context), requireUser(context)),
    me: (_args: unknown, context: Context) => requireUser(context),
    createServiceOrder({ input }: { input: CreateServiceOrderInput }, context: Context) {
      const user = requireUser(context);
      const { customer } = user;
      if (user.role !== 'CLIENT' || !customer) return fail('FORBIDDEN', 'Tu rol no permite esta operación');
      const previous = orderByKey.get(input.idempotencyKey);
      if (previous) return view(previous, user);
      const createdAt = now();
      const id = `order-${orders.length + 1}`;
      const order: MockOrder = {
        id,
        code: `OS-${String(1201 + orders.length).padStart(6, '0')}`,
        title: input.title.trim(),
        description: input.description?.trim() || null,
        status: 'NEW',
        priority: 'MEDIUM',
        customer,
        assignedTechnician: null,
        location: {
          address: input.location.address.trim(),
          latitude: input.location.latitude ?? null,
          longitude: input.location.longitude ?? null,
        },
        scheduledAt: null,
        startedAt: null,
        completedAt: null,
        createdAt,
        version: 1,
        evidence: [],
        events: [
          {
            id: nextId('event'),
            orderId: id,
            type: 'CREATED',
            fromStatus: null,
            toStatus: null,
            note: null,
            createdAt,
            actor: user,
          },
        ],
      };
      orders.push(order);
      orderByKey.set(input.idempotencyKey, order);
      emit({ orderId: id, type: 'CREATED', order });
      return view(order, user);
    },
    changeOrderStatus({ input }: { input: ChangeOrderStatusInput }, context: Context) {
      const user = requireUser(context);
      const order = findOrder(input.orderId, context);
      if (order.status === input.status) return view(order, user);
      if (order.version !== input.expectedVersion) fail('VERSION_CONFLICT', 'La orden cambió');
      if (!transitionsFor(user, order.status).includes(input.status)) {
        fail('INVALID_TRANSITION', 'Cambio de estatus no permitido');
      }
      const note = input.note?.trim() || null;
      if (NOTE_REQUIRED.includes(input.status) && !note) {
        fail('BAD_USER_INPUT', 'Falta la nota', [{ path: 'note', message: 'Escribe una nota.' }]);
      }
      const at = now();
      order.events.unshift({
        id: nextId('event'),
        orderId: order.id,
        type: 'STATUS_CHANGED',
        fromStatus: order.status,
        toStatus: input.status,
        note,
        createdAt: at,
        actor: user,
      });
      order.status = input.status;
      order.version += 1;
      if (input.status === 'IN_PROGRESS') order.startedAt ??= at;
      if (input.status === 'COMPLETED') order.completedAt = at;
      emit({ orderId: order.id, type: 'STATUS_CHANGED', order });
      return view(order, user);
    },
    requestPhotoUpload({ input }: { input: RequestPhotoUploadInput }, context: Context) {
      requireTechnician(context);
      findOrder(input.orderId, context);
      const uploadId = nextId('upload');
      return {
        uploadId,
        uploadUrl: `mock://uploads/${uploadId}`,
        headers: [{ name: 'Content-Type', value: input.contentType }],
        expiresAt: new Date(Date.now() + ACCESS_TOKEN_MS).toISOString(),
      };
    },
    addPhotoEvidence({ input }: { input: AddPhotoEvidenceInput }, context: Context) {
      const photoUrl =
        uploads.get(input.uploadId) ??
        fail('BAD_USER_INPUT', 'Sin archivo', [{ path: 'uploadId', message: 'La foto no terminó de subir.' }]);
      return addEvidence(context, input, { kind: 'PHOTO', note: input.caption ?? null, photoUrl });
    },
    addNoteEvidence({ input }: { input: AddNoteEvidenceInput }, context: Context) {
      const note = input.note.trim();
      if (!note) fail('BAD_USER_INPUT', 'Nota vacía', [{ path: 'note', message: 'Escribe una nota.' }]);
      return addEvidence(context, input, { kind: 'NOTE', note, photoUrl: null });
    },
  };

  const readUser = (operation: ApolloLink.Operation): MockUser | null => {
    const headers = operation.getContext().headers as Record<string, string> | undefined;
    const token = headers?.authorization?.replace('Bearer ', '') ?? '';
    const session = accessTokens.get(token);
    return session && session.expiresAt > Date.now() ? session.user : null;
  };

  const run = async (operation: ApolloLink.Operation, rootValue: unknown, context: Context) => {
    const result: ExecutionResult = await execute({
      schema,
      document: operation.query,
      rootValue,
      contextValue: context,
      variableValues: operation.variables,
      operationName: operation.operationName,
    });
    // Como en la red: el resultado viaja como JSON y no comparte referencias.
    return JSON.parse(JSON.stringify(result)) as ApolloLink.Result;
  };

  const isSubscription = (operation: ApolloLink.Operation) =>
    operation.query.definitions.some(
      (item) => item.kind === 'OperationDefinition' && item.operation === 'subscription',
    );

  const link = new ApolloLink((operation) => {
    if (isSubscription(operation)) {
      return new Observable<ApolloLink.Result>((observer) => {
        const user = readUser(operation);
        const context = { user };
        const listener = ({ orderId, type, order, previousTechnician, hiddenFromClient }: Change) => {
          if (!online || !user) return;
          if (user.role === 'CLIENT' && hiddenFromClient) return;
          const visible = canSee(user, order);
          if (!visible && previousTechnician?.id !== user.id) return;
          const payload = { orderId, type, order: visible ? view(order, user) : null, event: null };
          void run(operation, { serviceOrderChanged: payload }, context).then((result) =>
            observer.next(result),
          );
        };
        listeners.add(listener);
        return () => listeners.delete(listener);
      });
    }

    return new Observable<ApolloLink.Result>((observer) => {
      const timer = setTimeout(() => {
        requests.push(operation.operationName ?? '');
        if (!online) {
          observer.error(new TypeError('Network request failed'));
          return;
        }
        run(operation, root, { user: readUser(operation) }).then(
          (result) => {
            observer.next(result);
            observer.complete();
          },
          (error: unknown) => observer.error(error),
        );
      }, latencyMs);
      return () => clearTimeout(timer);
    });
  });

  return {
    link,
    orders,
    requests,
    demoCredentials: {
      TECHNICIAN: { email: technician.email, password: technician.password },
      CLIENT: { email: client.email, password: client.password },
    },
    isOnline: () => online,
    setOnline: (value) => {
      online = value;
    },
    photos: {
      async upload(ticket: UploadTicket, photo: PreparedPhoto) {
        await new Promise((resolve) => setTimeout(resolve, latencyMs));
        if (!online) throw new TypeError('Network request failed');
        uploads.set(ticket.uploadId, photo.uri);
      },
    },
    expireAccessTokens: () => accessTokens.clear(),
    changeAsAdmin(orderId, change) {
      const order = orders.find((item) => item.id === orderId);
      if (!order) return;
      Object.assign(order, change);
      order.version += 1;
      emit({ orderId, type: 'UPDATED', order });
    },
    unassign(orderId) {
      const order = orders.find((item) => item.id === orderId);
      if (!order) return;
      const previousTechnician = order.assignedTechnician;
      order.assignedTechnician = null;
      order.status = 'NEW';
      order.version += 1;
      emit({ orderId, type: 'UNASSIGNED', order, previousTechnician });
    },
    assign(orderId) {
      const order = orders.find((item) => item.id === orderId);
      if (!order) return;
      order.events.unshift({
        id: nextId('event'),
        orderId,
        type: 'ASSIGNED',
        fromStatus: order.status,
        toStatus: 'ASSIGNED',
        note: null,
        createdAt: now(),
        actor: admin,
      });
      order.assignedTechnician = technician;
      order.status = 'ASSIGNED';
      order.version += 1;
      emit({ orderId, type: 'ASSIGNED', order });
    },
    setEvidenceVisibility(evidenceId, visibleToClient) {
      for (const order of orders) {
        const evidence = order.evidence.find((item) => item.id === evidenceId);
        if (!evidence) continue;
        evidence.visibleToClient = visibleToClient;
        emit({ orderId: order.id, type: 'EVIDENCE_VISIBILITY_CHANGED', order });
      }
    },
  };
}
