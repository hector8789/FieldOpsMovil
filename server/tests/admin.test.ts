import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import { PASSWORD, useApi } from "./helpers.js";

const api = useApi();
let c: Awaited<ReturnType<typeof api.company>>;
beforeEach(async () => {
  c = await api.company();
});
const UPDATE_USER = `mutation($input: UpdateUserInput!) { updateUser(input: $input) { id isActive phone } }`;

describe("administración", () => {
  it("desactivar a un usuario corta su acceso al momento", async () => {
    await api.ok(UPDATE_USER, { input: { userId: c.tech.id, isActive: false } }, c.admin);
    await api.fails("UNAUTHENTICATED", `{ me { id } }`, {}, c.tech);
    await api.fails("UNAUTHENTICATED", `mutation($t: String!) { refreshSession(refreshToken: $t) { accessToken } }`, { t: c.tech.refreshToken });
    await api.fails("UNAUTHENTICATED", `mutation($i: LoginInput!) { login(input: $i) { accessToken } }`, { i: { email: c.tech.email, password: PASSWORD } });
  });

  it("protege al último admin y a los técnicos con órdenes activas", async () => {
    await api.fails("CONFLICT", UPDATE_USER, { input: { userId: c.admin.id, isActive: false } }, c.admin);
    await api.createOrder(c, { technicianId: c.tech.id });
    await api.fails("CONFLICT", UPDATE_USER, { input: { userId: c.tech.id, isActive: false } }, c.admin);

    const second = await c.addUser("ADMIN");
    const results = await Promise.all(
      [
        [c.admin, second.id],
        [second, c.admin.id],
      ].map(([who, userId]) =>
        api.request(UPDATE_USER, { input: { userId, isActive: false } }, (who as typeof second).accessToken),
      ),
    );
    expect(results.filter((r) => !r.errors)).toHaveLength(1);
  });

  it("no toca usuarios ni clientes de otra empresa", async () => {
    const outsider = await api.company();
    await api.fails("NOT_FOUND", UPDATE_USER, { input: { userId: c.tech.id, fullName: "X" } }, outsider.admin);
    await api.fails("NOT_FOUND", `mutation($i: UpdateCustomerInput!) { updateCustomer(input: $i) { id } }`, { i: { customerId: c.customerId, name: "X" } }, outsider.admin);
    await api.fails("NOT_FOUND", `query($id: ID!) { customer(id: $id) { id } }`, { id: c.customerId }, outsider.admin);
  });

  it("exige cliente solo para el rol CLIENT", async () => {
    const CREATE = `mutation($input: CreateUserInput!) { createUser(input: $input) { id } }`;
    const input = { fullName: "X", email: `${randomUUID()}@test.dev`, initialPassword: PASSWORD };
    await api.fails("BAD_USER_INPUT", CREATE, { input: { ...input, role: "CLIENT" } }, c.admin);
    await api.fails("BAD_USER_INPUT", CREATE, { input: { ...input, role: "TECHNICIAN", customerId: c.customerId } }, c.admin);
  });

  it("da de alta a un usuario una sola vez por correo, sin distinguir mayúsculas", async () => {
    const CREATE = `mutation($input: CreateUserInput!) { createUser(input: $input) { id email } }`;
    const email = `${randomUUID()}@test.dev`;
    const input = { fullName: "Ana", email: email.toUpperCase(), role: "TECHNICIAN", initialPassword: PASSWORD };
    expect((await api.ok(CREATE, { input }, c.admin)).createUser.email).toBe(email);
    await api.fails("CONFLICT", CREATE, { input: { ...input, email } }, c.admin);
    await api.login(email);
  });

  it("edita un cliente: lo ausente no cambia y null borra", async () => {
    const UPDATE = `mutation($input: UpdateCustomerInput!) { updateCustomer(input: $input) { name email phone defaultLocation { address } } }`;
    const change = async (input: object) =>
      (await api.ok(UPDATE, { input: { customerId: c.customerId, ...input } }, c.admin)).updateCustomer;
    await change({ email: "a@test.dev", phone: "555", defaultLocation: { address: "Calle 1" } });
    expect(await change({ phone: null })).toEqual({
      name: "Cliente Uno", email: "a@test.dev", phone: null, defaultLocation: { address: "Calle 1" },
    });
    expect((await change({ defaultLocation: null })).defaultLocation).toBeNull();
  });

  it("no crea órdenes para un cliente inactivo", async () => {
    await api.ok(`mutation($i: UpdateCustomerInput!) { updateCustomer(input: $i) { id } }`, { i: { customerId: c.customerId, isActive: false } }, c.admin);
    const input = { idempotencyKey: randomUUID(), customerId: c.customerId, title: "Orden", location: { address: "x" } };
    await api.fails("CONFLICT", `mutation($input: CreateServiceOrderInput!) { createServiceOrder(input: $input) { id } }`, { input }, c.admin);
  });

  it("pagina y busca en el directorio", async () => {
    for (const name of ["Beta", "Alfa", "Gama"]) await c.addCustomer(name);
    const LIST = `query($first: Int! = 20, $after: String, $search: String) { customers(first: $first, after: $after, search: $search) { totalCount pageInfo { endCursor } edges { node { name } } } }`;
    const page = async (v: object) => (await api.ok(LIST, v, c.admin)).customers;
    const names = (p: { edges: { node: { name: string } }[] }) => p.edges.map((e) => e.node.name);
    const first = await page({ first: 2 });
    expect(names(first)).toEqual(["Alfa", "Beta"]);
    expect(names(await page({ first: 2, after: first.pageInfo.endCursor }))).toEqual(["Cliente Uno", "Gama"]);
    expect(names(await page({ search: "gam" }))).toEqual(["Gama"]);
    const { users } = await api.ok(`{ users(filter: { role: TECHNICIAN, isActive: true }) { totalCount } }`, {}, c.admin);
    expect(users.totalCount).toBe(2);
  });

  it("calcula las métricas de la empresa", async () => {
    await api.createOrder(c, { priority: "URGENT", scheduledAt: "2020-01-01T00:00:00Z" });
    let done = await api.createOrder(c, { technicianId: c.tech.id });
    done = await api.changeStatus(c.tech, done, "IN_PROGRESS");
    await api.server().db.serviceOrder.update({ where: { id: done.id }, data: { startedAt: new Date(Date.now() - 30 * 60_000) } });
    await api.changeStatus(c.tech, done, "COMPLETED", "ok");
    const METRICS = `query($from: DateTime!, $to: DateTime!) { dashboardMetrics(from: $from, to: $to) {
      countsByStatus { status count } activeCount unassignedCount urgentActiveCount overdueCount completedInPeriod averageResolutionMinutes } }`;
    const range = { from: new Date(Date.now() - 3600_000).toISOString(), to: new Date(Date.now() + 3600_000).toISOString() };
    const { dashboardMetrics: m } = await api.ok(METRICS, range, c.admin);
    expect(m).toMatchObject({ activeCount: 1, unassignedCount: 1, urgentActiveCount: 1, overdueCount: 1, completedInPeriod: 1 });
    expect(m.countsByStatus).toHaveLength(7);
    expect(m.averageResolutionMinutes).toBeCloseTo(30, 0);
    await api.fails("BAD_USER_INPUT", METRICS, { from: range.to, to: range.from }, c.admin);
  });

  it("oculta los errores inesperados", async () => {
    const api500 = api.server().services.users;
    const original = api500.me;
    const log = console.error;
    console.error = () => {};
    api500.me = (() => Promise.reject(new Error("clave secreta en el mensaje"))) as unknown as typeof original;
    const error = await api.fails("INTERNAL_SERVER_ERROR", `{ me { id } }`, {}, c.admin);
    api500.me = original;
    console.error = log;
    expect(error.message).not.toContain("secreta");
  });
});
