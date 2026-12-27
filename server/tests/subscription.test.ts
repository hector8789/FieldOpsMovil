import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { ASSIGN, useApi } from "./helpers.js";

const ADD_NOTE = `mutation($input: AddNoteEvidenceInput!) { addNoteEvidence(input: $input) { id } }`;

describe("serviceOrderChanged", () => {
  const api = useApi();
  let c: Awaited<ReturnType<typeof api.company>>;
  beforeAll(async () => {
    c = await api.company();
  });

  it("el admin ve al instante el cambio que hace el técnico, y otra empresa no", async () => {
    const outsider = await api.company();
    const order = await api.createOrder(c, { technicianId: c.tech.id });
    const [admin, stranger, otherTech] = await Promise.all([api.subscribe(c.admin), api.subscribe(outsider.admin), api.subscribe(c.tech2)]);
    await api.changeStatus(c.tech, order, "EN_ROUTE");
    expect((await admin.next()).data.serviceOrderChanged).toEqual({
      orderId: order.id,
      type: "STATUS_CHANGED",
      order: { id: order.id, status: "EN_ROUTE", version: 2 },
      event: { type: "STATUS_CHANGED", fromStatus: "ASSIGNED", toStatus: "EN_ROUTE", note: null },
    });
    expect(await stranger.silent()).toBe(true);
    expect(await otherTech.silent()).toBe(true);
    for (const s of [admin, stranger, otherTech]) s.close();
  });

  it("al reasignar, el técnico anterior recibe la orden en null y el nuevo la recibe completa", async () => {
    const order = await api.createOrder(c, { technicianId: c.tech.id });
    const [before, after] = await Promise.all([api.subscribe(c.tech), api.subscribe(c.tech2)]);
    await api.ok(ASSIGN, { input: { orderId: order.id, expectedVersion: 1, technicianId: c.tech2.id } }, c.admin);
    expect((await before.next()).data.serviceOrderChanged).toMatchObject({ orderId: order.id, order: null });
    expect((await after.next()).data.serviceOrderChanged).toMatchObject({ type: "ASSIGNED", order: { id: order.id } });
    before.close();
    after.close();
  });

  it("el cliente no se entera de evidencia interna", async () => {
    const order = await api.createOrder(c, { technicianId: c.tech.id });
    const client = await api.subscribe(c.client, order.id);
    const note = (visibleToClient: boolean) =>
      api.ok(ADD_NOTE, { input: { idempotencyKey: randomUUID(), orderId: order.id, note: "n", capturedAt: new Date().toISOString(), visibleToClient } }, c.tech);
    await note(false);
    expect(await client.silent()).toBe(true);
    await note(true);
    expect((await client.next()).data.serviceOrderChanged).toMatchObject({ type: "EVIDENCE_ADDED", event: null });
    client.close();
  });

  it("con orderId solo llegan los cambios de esa orden, y una ajena falla", async () => {
    const [mine, other] = [await api.createOrder(c, { technicianId: c.tech.id }), await api.createOrder(c, { technicianId: c.tech.id })];
    const detail = await api.subscribe(c.tech, mine.id);
    await api.changeStatus(c.tech, other, "EN_ROUTE");
    expect(await detail.silent()).toBe(true);
    await api.changeStatus(c.tech, mine, "EN_ROUTE");
    expect((await detail.next()).data.serviceOrderChanged.orderId).toBe(mine.id);
    detail.close();

    const denied = await api.subscribe(c.tech2, mine.id);
    expect((await denied.next()).errors?.[0]?.extensions.code).toBe("NOT_FOUND");
    denied.close();
  });

  it("rechaza la conexión sin token válido", async () => {
    const denied = await api.subscribe({ ...c.admin, accessToken: "falso" });
    expect(await denied.closeCode()).toBe(4403);
  });
});

describe("vencimiento del token", () => {
  const api = useApi({ ACCESS_TOKEN_TTL_MINUTES: 2 / 60 });

  it("cierra el WebSocket con 4403 cuando vence", async () => {
    const { admin } = await api.company();
    const socket = await api.subscribe(await api.login(admin.email));
    expect(await socket.closeCode(4000)).toBe(4403);
  });
});
