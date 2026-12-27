import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { ASSIGN, CHANGE_STATUS, LIST, ORDER, type Session, useApi } from "./helpers.js";

const api = useApi();
let c: Awaited<ReturnType<typeof api.company>>;
beforeAll(async () => {
  c = await api.company();
});
const GET = `query($id: ID!) { serviceOrder(id: $id) { ${ORDER} events { type fromStatus toStatus note } } }`;
const UPDATE = `mutation($input: UpdateServiceOrderInput!) { updateServiceOrder(input: $input) { ${ORDER} description } }`;
const assigned = () => api.createOrder(c, { technicianId: c.tech.id });
const ids = (data: { serviceOrders: { edges: { node: { id: string } }[] } }) => data.serviceOrders.edges.map((e) => e.node.id);

describe("permisos por rol", () => {
  it("cada operación rechaza a los roles que no le corresponden", async () => {
    const id = randomUUID();
    const now = new Date().toISOString();
    const location = { address: "x" };
    const adminOnly: [string, object][] = [
      [`{ customers { totalCount } }`, {}],
      [`{ users { totalCount } }`, {}],
      [`query($id: ID!) { customer(id: $id) { id } }`, { id }],
      [`query($d: DateTime!) { dashboardMetrics(from: $d, to: $d) { activeCount } }`, { d: now }],
      [UPDATE, { input: { orderId: id, expectedVersion: 1 } }],
      [ASSIGN, { input: { orderId: id, expectedVersion: 1 } }],
      [`mutation($id: ID!) { setEvidenceVisibility(evidenceId: $id, visibleToClient: true) { id } }`, { id }],
      [`mutation($input: CreateCustomerInput!) { createCustomer(input: $input) { id } }`, { input: { name: "x" } }],
      [`mutation($input: UpdateCustomerInput!) { updateCustomer(input: $input) { id } }`, { input: { customerId: id } }],
      [
        `mutation($input: CreateUserInput!) { createUser(input: $input) { id } }`,
        { input: { fullName: "x", email: "x@x.dev", role: "ADMIN", initialPassword: "1234567890" } },
      ],
      [`mutation($input: UpdateUserInput!) { updateUser(input: $input) { id } }`, { input: { userId: id } }],
    ];
    for (const [query, variables] of adminOnly) {
      await api.fails("UNAUTHENTICATED", query, variables);
      await api.fails("FORBIDDEN", query, variables, c.tech);
      await api.fails("FORBIDDEN", query, variables, c.client);
    }
    await api.fails(
      "FORBIDDEN",
      `mutation($input: CreateServiceOrderInput!) { createServiceOrder(input: $input) { id } }`,
      { input: { idempotencyKey: id, title: "Orden", location } },
      c.tech,
    );
    const note = { input: { idempotencyKey: id, orderId: id, note: "x", capturedAt: now } };
    await api.fails("FORBIDDEN", `mutation($input: AddNoteEvidenceInput!) { addNoteEvidence(input: $input) { id } }`, note, c.client);
  });

  it("cada rol ve solo sus órdenes; las demás no existen para él", async () => {
    const mine = await assigned();
    const otherCustomer = await c.addCustomer("Cliente Dos");
    const foreign = await api.createOrder(c, { customerId: otherCustomer });
    const outsider = await api.company();

    expect(ids(await api.ok(LIST, {}, c.tech))).toContain(mine.id);
    expect(ids(await api.ok(LIST, {}, c.tech2))).not.toContain(mine.id);
    expect(ids(await api.ok(LIST, { first: 100 }, c.client))).toContain(mine.id);
    expect(ids(await api.ok(LIST, { first: 100 }, c.client))).not.toContain(foreign.id);
    expect((await api.ok(LIST, {}, outsider.admin)).serviceOrders.totalCount).toBe(0);

    for (const who of [c.tech2, outsider.admin, outsider.tech]) await api.fails("NOT_FOUND", GET, { id: mine.id }, who);
    await api.fails("NOT_FOUND", GET, { id: foreign.id }, c.client);
    await api.fails("NOT_FOUND", GET, { id: "no-es-uuid" }, c.admin);
    await api.fails("NOT_FOUND", CHANGE_STATUS, { input: { orderId: mine.id, expectedVersion: 1, status: "EN_ROUTE" } }, c.tech2);
  });

  it("no mezcla empresas al asignar ni al crear", async () => {
    const outsider = await api.company();
    const order = await api.createOrder(c);
    await api.fails("NOT_FOUND", ASSIGN, { input: { orderId: order.id, expectedVersion: 1, technicianId: outsider.tech.id } }, c.admin);
    await api.fails("NOT_FOUND", ASSIGN, { input: { orderId: order.id, expectedVersion: 1, technicianId: c.client.id } }, c.admin);
    await api.fails(
      "NOT_FOUND",
      `mutation($input: CreateServiceOrderInput!) { createServiceOrder(input: $input) { id } }`,
      { input: { idempotencyKey: randomUUID(), customerId: outsider.customerId, title: "Orden", location: { address: "x" } } },
      c.admin,
    );
  });

  it("el cliente crea para sí mismo, sin prioridad ni técnico", async () => {
    const order = await api.createOrder(c, {}, c.client);
    expect(order).toMatchObject({ status: "NEW", priority: "MEDIUM", availableTransitions: ["CANCELLED"] });
    const input = { idempotencyKey: randomUUID(), title: "Orden", location: { address: "x" }, priority: "URGENT" };
    await api.fails("FORBIDDEN", `mutation($input: CreateServiceOrderInput!) { createServiceOrder(input: $input) { id } }`, { input }, c.client);
  });

  it("el cliente no ve el contacto del técnico ni las notas internas", async () => {
    let order = await assigned();
    order = await api.changeStatus(c.tech, order, "IN_PROGRESS");
    order = await api.changeStatus(c.tech, order, "ON_HOLD", "Nota interna");
    const query = `query($id: ID!) { serviceOrder(id: $id) { assignedTechnician { fullName email phone } events { type toStatus note } } }`;
    const seen = (await api.ok(query, { id: order.id }, c.client)).serviceOrder;
    expect(seen.assignedTechnician).toEqual({ fullName: "Usuario TECHNICIAN", email: null, phone: null });
    expect(seen.events[0]).toEqual({ type: "STATUS_CHANGED", toStatus: "ON_HOLD", note: null });
    const admin = (await api.ok(query, { id: order.id }, c.admin)).serviceOrder;
    expect(admin.events[0].note).toBe("Nota interna");
    expect(admin.assignedTechnician.email).toBe(c.tech.email);
  });
});

describe("ciclo de una orden", () => {
  it("va de NEW a COMPLETED con historial y tiempos", async () => {
    let order = await api.createOrder(c);
    expect(order).toMatchObject({ status: "NEW", version: 1, code: expect.stringMatching(/^OS-\d{6}$/) });
    order = (await api.ok(ASSIGN, { input: { orderId: order.id, expectedVersion: 1, technicianId: c.tech.id } }, c.admin)).assignTechnician;
    expect(order).toMatchObject({ status: "ASSIGNED", version: 2, assignedTechnician: { id: c.tech.id } });
    order = await api.changeStatus(c.tech, order, "EN_ROUTE");
    order = await api.changeStatus(c.tech, order, "IN_PROGRESS");
    const { startedAt } = order;
    order = await api.changeStatus(c.tech, order, "COMPLETED", "Listo");
    expect(order).toMatchObject({ status: "COMPLETED", version: 5, startedAt });
    expect(order.completedAt).not.toBeNull();
    order = await api.changeStatus(c.admin, order, "IN_PROGRESS", "Volvió a fallar");
    expect(order).toMatchObject({ completedAt: null, startedAt });

    const { events } = (await api.ok(GET, { id: order.id }, c.admin)).serviceOrder;
    expect(events.map((e: { toStatus: string }) => e.toStatus)).toEqual([
      "IN_PROGRESS", "COMPLETED", "IN_PROGRESS", "EN_ROUTE", "ASSIGNED", null,
    ]);
  });

  it("aplica las reglas de transición en el orden acordado", async () => {
    const order = await assigned();
    const attempt = (who: Session, status: string, expectedVersion = order.version, note?: string) =>
      [CHANGE_STATUS, { input: { orderId: order.id, expectedVersion, status, note } }, who] as const;
    await api.fails("BAD_USER_INPUT", ...attempt(c.admin, "NEW"));
    await api.fails("VERSION_CONFLICT", ...attempt(c.tech, "EN_ROUTE", 99));
    await api.fails("INVALID_TRANSITION", ...attempt(c.tech, "COMPLETED", order.version, "x"));
    await api.fails("FORBIDDEN", ...attempt(c.tech, "CANCELLED", order.version, "x"));
    await api.fails("FORBIDDEN", ...attempt(c.client, "CANCELLED", order.version, "x"));
    await api.fails("BAD_USER_INPUT", ...attempt(c.admin, "CANCELLED", order.version, "   "));
  });

  it("un reintento con la versión anterior no duplica el cambio", async () => {
    const order = await assigned();
    const first = await api.changeStatus(c.tech, order, "EN_ROUTE");
    const retry = await api.changeStatus(c.tech, order, "EN_ROUTE");
    expect(retry.version).toBe(first.version);
  });

  it("dos cambios simultáneos no se pisan", async () => {
    const order = await assigned();
    const send = (status: string, note?: string) =>
      api.request(CHANGE_STATUS, { input: { orderId: order.id, expectedVersion: order.version, status, note } }, c.admin.accessToken);
    const results = await Promise.all([send("EN_ROUTE"), send("CANCELLED", "x")]);
    const errors = results.flatMap((r) => r.errors ?? []);
    expect(errors.map((e) => e.extensions.code)).toEqual(["VERSION_CONFLICT"]);
  });

  it("crear es idempotente, también con peticiones simultáneas, y los folios no se repiten", async () => {
    const idempotencyKey = randomUUID();
    const same = await Promise.all([1, 2, 3].map(() => api.createOrder(c, { idempotencyKey })));
    expect(new Set(same.map((o) => o.id)).size).toBe(1);
    const different = await Promise.all(Array.from({ length: 8 }, () => api.createOrder(c)));
    expect(new Set(different.map((o) => o.code)).size).toBe(8);
  });

  it("quitar al técnico la devuelve a NEW y no se reasigna una en curso", async () => {
    const order = await assigned();
    const unassign = { input: { orderId: order.id, expectedVersion: order.version, technicianId: null } };
    expect((await api.ok(ASSIGN, unassign, c.admin)).assignTechnician).toMatchObject({ status: "NEW", assignedTechnician: null });

    const busy = await api.changeStatus(c.tech, await assigned(), "IN_PROGRESS");
    const reassign = { input: { orderId: busy.id, expectedVersion: busy.version, technicianId: c.tech2.id } };
    await api.fails("INVALID_TRANSITION", ASSIGN, reassign, c.admin);
  });

  it("editar distingue ausente de null y valida", async () => {
    const order = await api.createOrder(c, { description: "Detalle" });
    const edit = (version: number, fields: object) => [UPDATE, { input: { orderId: order.id, expectedVersion: version, ...fields } }, c.admin] as const;
    expect((await api.ok(...edit(1, { priority: "URGENT" }))).updateServiceOrder).toMatchObject({ priority: "URGENT", description: "Detalle", version: 2 });
    expect((await api.ok(...edit(2, { description: null }))).updateServiceOrder.description).toBeNull();
    await api.fails("VERSION_CONFLICT", ...edit(2, { priority: "LOW" }));
    await api.fails("BAD_USER_INPUT", ...edit(3, { title: null }));
    await api.fails("BAD_USER_INPUT", ...edit(3, { location: { address: "x", latitude: 10 } }));
  });
});

describe("listado", () => {
  let list: typeof c;
  const day = (n: number) => new Date(Date.UTC(2027, 0, n)).toISOString();
  beforeAll(async () => {
    list = await api.company();
    const priorities = ["LOW", "URGENT", "MEDIUM", "URGENT", "HIGH", "LOW", "MEDIUM"];
    for (const [i, priority] of priorities.entries()) {
      await api.createOrder(list, { title: `Orden ${i}`, priority, scheduledAt: [day(3), null, day(1), day(3), null, day(2), day(5)][i] });
    }
    await api.createOrder(list, { title: "Descuento 100% ya", technicianId: list.tech.id, location: { address: "Av. Júarez 5" } });
  });

  it.each(["CREATED_AT_DESC", "SCHEDULED_AT_ASC", "PRIORITY_DESC"])("pagina sin saltos ni repetidos: %s", async (sort) => {
    const all = ids(await api.ok(LIST, { first: 100, sort }, list.admin));
    const paged: string[] = [];
    let after: string | null = null;
    do {
      const { serviceOrders } = await api.ok(LIST, { first: 3, after, sort }, list.admin);
      expect(serviceOrders.totalCount).toBe(8);
      paged.push(...ids({ serviceOrders }));
      after = serviceOrders.pageInfo.hasNextPage ? serviceOrders.pageInfo.endCursor : null;
    } while (after);
    expect(paged).toEqual(all);
    expect(new Set(paged).size).toBe(8);
  });

  it("ordena por prioridad y por cita, con las sin fecha al final", async () => {
    const nodes = async (sort: string) =>
      (await api.ok(LIST, { sort }, list.admin)).serviceOrders.edges.map((e: { node: { title: string } }) => e.node.title);
    expect((await nodes("PRIORITY_DESC")).slice(0, 3)).toEqual(["Orden 3", "Orden 1", "Orden 4"]);
    expect((await nodes("SCHEDULED_AT_ASC")).slice(0, 2)).toEqual(["Orden 2", "Orden 5"]);
  });

  it("una orden nueva no desplaza la página siguiente", async () => {
    const { serviceOrders: first } = await api.ok(LIST, { first: 3 }, list.admin);
    const before = ids(await api.ok(LIST, { first: 3, after: first.pageInfo.endCursor }, list.admin));
    const other = await api.company();
    await api.createOrder(other);
    const extra = await api.createOrder(list, { title: "Recién llegada" });
    expect(ids(await api.ok(LIST, { first: 3, after: first.pageInfo.endCursor }, list.admin))).toEqual(before);
    await api.changeStatus(list.admin, extra, "CANCELLED", "limpieza");
  });

  it("filtra y busca, sin tratar % como comodín", async () => {
    const titles = async (filter: object, who = list.admin) =>
      (await api.ok(LIST, { filter }, who)).serviceOrders.edges.map((e: { node: { title: string } }) => e.node.title).sort();
    expect(await titles({ priorities: ["URGENT"], statuses: ["NEW"] })).toEqual(["Orden 1", "Orden 3"]);
    expect(await titles({ technicianId: list.tech.id })).toEqual(["Descuento 100% ya"]);
    expect(await titles({ scheduledFrom: day(1), scheduledTo: day(3) })).toEqual(["Orden 2", "Orden 5"]);
    expect(await titles({ search: "ORDEN 4" })).toEqual(["Orden 4"]);
    expect(await titles({ search: "os-000002" })).toEqual(["Orden 1"]);
    expect(await titles({ search: "0%" })).toEqual(["Descuento 100% ya"]);
    expect(await titles({ search: "%%" })).toEqual([]);
    expect((await titles({ search: "cliente uno" })).length).toBeGreaterThan(5);
  });

  it("rechaza filtros, tamaños y cursores no válidos", async () => {
    await api.fails("FORBIDDEN", LIST, { filter: { technicianId: list.tech2.id } }, list.tech);
    await api.fails("BAD_USER_INPUT", LIST, { filter: { search: "a" } }, list.admin);
    await api.fails("BAD_USER_INPUT", LIST, { first: 0 }, list.admin);
    await api.fails("BAD_USER_INPUT", LIST, { first: 101 }, list.admin);
    await api.fails("BAD_USER_INPUT", LIST, { after: "basura" }, list.admin);
    await api.fails("BAD_USER_INPUT", LIST, { filter: { scheduledFrom: "ayer" } }, list.admin);
    const { serviceOrders } = await api.ok(LIST, { first: 1 }, list.admin);
    await api.fails("BAD_USER_INPUT", LIST, { after: serviceOrders.pageInfo.endCursor, sort: "PRIORITY_DESC" }, list.admin);
  });
});
