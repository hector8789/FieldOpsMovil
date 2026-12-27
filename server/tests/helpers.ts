import { randomUUID } from "node:crypto";
import { createClient } from "graphql-ws";
import { afterAll, beforeAll, expect } from "vitest";
import WebSocket from "ws";
import type { Env } from "../src/config/env.js";
import { RateLimiter } from "../src/infra/rateLimiter.js";
import { startServer } from "../src/server.js";
import { testEnv } from "./env.js";

export const PASSWORD = "clave-de-prueba-1";

interface Response {
  // Las respuestas se comprueban con expect, no con tipos.
  data: any;
  errors?: { message: string; path?: string[]; extensions: { code: string; fields?: { path: string }[] } }[];
}

export interface Session {
  id: string;
  email: string;
  accessToken: string;
  refreshToken: string;
}

/** Levanta el servidor real en un puerto libre: las pruebas pasan por HTTP, WebSocket y PostgreSQL. */
export function useApi(overrides: Partial<Env> = {}, limiter = new RateLimiter(10_000, 60_000)) {
  let server: Awaited<ReturnType<typeof startServer>>;
  beforeAll(async () => {
    server = await startServer({ ...testEnv, ...overrides }, { limiter });
  });
  afterAll(() => server.stop());

  const url = () => `http://localhost:${server.port}`;

  async function request(query: string, variables: object = {}, token?: string): Promise<Response> {
    const res = await fetch(`${url()}/graphql`, {
      method: "POST",
      headers: { "content-type": "application/json", ...(token && { authorization: `Bearer ${token}` }) },
      body: JSON.stringify({ query, variables }),
    });
    return (await res.json()) as Response;
  }

  async function ok(query: string, variables: object = {}, who?: Session) {
    const { data, errors } = await request(query, variables, who?.accessToken);
    expect(errors).toBeUndefined();
    return data;
  }

  async function fails(code: string, query: string, variables: object = {}, who?: Session) {
    const { errors } = await request(query, variables, who?.accessToken);
    expect(errors?.[0]?.extensions.code).toBe(code);
    return errors![0]!;
  }

  async function login(email: string): Promise<Session> {
    const { login } = await ok(
      `mutation($input: LoginInput!) { login(input: $input) { accessToken refreshToken user { id } } }`,
      { input: { email, password: PASSWORD } },
    );
    return { id: login.user.id, email, accessToken: login.accessToken, refreshToken: login.refreshToken };
  }

  /** Empresa nueva con un admin, dos técnicos y un cliente con su usuario. */
  async function company() {
    const email = `admin-${randomUUID()}@test.dev`;
    await ok(`mutation($input: RegisterOrganizationInput!) { registerOrganization(input: $input) { accessToken } }`, {
      input: { organizationName: "Prueba", timezone: "America/Mexico_City", fullName: "Admin", email, password: PASSWORD },
    });
    const admin = await login(email);
    const addCustomer = async (name: string): Promise<string> =>
      (await ok(`mutation($input: CreateCustomerInput!) { createCustomer(input: $input) { id } }`, { input: { name } }, admin))
        .createCustomer.id;
    const addUser = async (role: string, customerId?: string) => {
      const userEmail = `${role.toLowerCase()}-${randomUUID()}@test.dev`;
      await ok(
        `mutation($input: CreateUserInput!) { createUser(input: $input) { id } }`,
        { input: { fullName: `Usuario ${role}`, email: userEmail, phone: "555", role, customerId, initialPassword: PASSWORD } },
        admin,
      );
      return login(userEmail);
    };
    const customerId = await addCustomer("Cliente Uno");
    const [tech, tech2, client] = await Promise.all([
      addUser("TECHNICIAN"),
      addUser("TECHNICIAN"),
      addUser("CLIENT", customerId),
    ]);
    return { admin, tech, tech2, client, customerId, addCustomer, addUser };
  }
  type Company = Awaited<ReturnType<typeof company>>;

  const createOrder = async (c: Company, input: object = {}, who = c.admin) =>
    (
      await ok(
        `mutation($input: CreateServiceOrderInput!) { createServiceOrder(input: $input) { ${ORDER} } }`,
        {
          input: {
            idempotencyKey: randomUUID(),
            ...(who === c.admin && { customerId: c.customerId }),
            title: "Orden de prueba",
            location: { address: "Calle 1" },
            ...input,
          },
        },
        who,
      )
    ).createServiceOrder;

  const changeStatus = async (who: Session, order: { id: string; version: number }, status: string, note?: string) =>
    (await ok(CHANGE_STATUS, { input: { orderId: order.id, expectedVersion: order.version, status, note } }, who))
      .changeOrderStatus;

  /** Abre una suscripción y devuelve un lector de mensajes en orden. */
  async function subscribe(who: Session, orderId?: string) {
    const messages: Response[] = [];
    let wake: (() => void) | undefined;
    let closed: { code: number } | undefined;
    let connected!: () => void;
    const ready = new Promise<void>((resolve) => (connected = resolve));
    const client = createClient({
      url: `${url().replace("http", "ws")}/graphql`,
      webSocketImpl: WebSocket,
      connectionParams: { accessToken: who.accessToken },
      retryAttempts: 0,
      on: {
        connected: () => connected(),
        closed: (event) => {
          closed = event as { code: number };
          connected();
          wake?.();
        },
      },
    });
    const push = (message: Response) => {
      messages.push(message);
      wake?.();
    };
    client.subscribe(
      {
        query: `subscription($orderId: ID) { serviceOrderChanged(orderId: $orderId) {
          orderId type order { id status version } event { type fromStatus toStatus note } } }`,
        variables: { orderId },
      },
      {
        next: (value) => push(value as Response),
        error: (errors) => push({ data: null, errors: errors as never }),
        complete: () => {},
      },
    );
    await ready;
    // El servidor procesa «subscribe» justo después de aceptar la conexión.
    await new Promise((resolve) => setTimeout(resolve, 150));
    const waitFor = async (condition: () => boolean, ms: number) => {
      const deadline = Date.now() + ms;
      while (!condition() && Date.now() < deadline) {
        await Promise.race([new Promise<void>((r) => (wake = r)), new Promise((r) => setTimeout(r, 50))]);
      }
    };
    return {
      next: async () => {
        await waitFor(() => messages.length > 0, 5000);
        const message = messages.shift();
        if (!message) throw new Error("No llegó ningún mensaje");
        return message;
      },
      silent: async () => {
        await new Promise((resolve) => setTimeout(resolve, 300));
        return messages.length === 0;
      },
      closeCode: async (ms = 5000) => {
        await waitFor(() => closed !== undefined, ms);
        return closed?.code;
      },
      close: () => client.dispose(),
    };
  }

  return { url, request, ok, fails, login, company, createOrder, changeStatus, subscribe, server: () => server };
}

export const ORDER = `id code title status priority version startedAt completedAt availableTransitions
  assignedTechnician { id }`;
export const CHANGE_STATUS = `mutation($input: ChangeOrderStatusInput!) { changeOrderStatus(input: $input) { ${ORDER} } }`;
export const ASSIGN = `mutation($input: AssignTechnicianInput!) { assignTechnician(input: $input) { ${ORDER} } }`;
export const LIST = `query($first: Int! = 20, $after: String, $filter: ServiceOrderFilter, $sort: OrderSort! = CREATED_AT_DESC) {
  serviceOrders(first: $first, after: $after, filter: $filter, sort: $sort) {
    totalCount pageInfo { hasNextPage endCursor } edges { node { id title status priority } } } }`;
