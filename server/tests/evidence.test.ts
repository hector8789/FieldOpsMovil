import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { useApi } from "./helpers.js";

const api = useApi();
let c: Awaited<ReturnType<typeof api.company>>;
beforeAll(async () => {
  c = await api.company();
});

const REQUEST = `mutation($input: RequestPhotoUploadInput!) { requestPhotoUpload(input: $input) { uploadId uploadUrl headers { name value } } }`;
const ADD_PHOTO = `mutation($input: AddPhotoEvidenceInput!) { addPhotoEvidence(input: $input) { id kind note photoUrl } }`;
const ADD_NOTE = `mutation($input: AddNoteEvidenceInput!) { addNoteEvidence(input: $input) { id note } }`;
const SEEN = `query($id: ID!) { serviceOrder(id: $id) { version evidence { id } } }`;
const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(100, 7)]);
const capturedAt = new Date().toISOString();

async function ticket(orderId: string) {
  const { requestPhotoUpload } = await api.ok(REQUEST, { input: { orderId, contentType: "image/png", byteSize: png.length } }, c.tech);
  // PUBLIC_URL apunta al puerto por defecto; la prueba usa uno libre.
  const local = (url: string) => url.replace(/^http:\/\/[^/]+/, api.url());
  const put = (body: Buffer, url = requestPhotoUpload.uploadUrl) =>
    fetch(local(url), { method: "PUT", headers: { "content-type": "image/png" }, body: new Uint8Array(body) });
  return { ...requestPhotoUpload, local, put };
}

describe("evidencia", () => {
  it("sube, registra y lee una foto con URLs firmadas", async () => {
    const order = await api.createOrder(c, { technicianId: c.tech.id });
    const upload = await ticket(order.id);
    const input = { idempotencyKey: randomUUID(), orderId: order.id, uploadId: upload.uploadId, caption: "Antes", capturedAt };
    await api.fails("BAD_USER_INPUT", ADD_PHOTO, { input }, c.tech);

    expect((await upload.put(png)).status).toBe(204);
    const photo = (await api.ok(ADD_PHOTO, { input }, c.tech)).addPhotoEvidence;
    expect(photo).toMatchObject({ kind: "PHOTO", note: "Antes" });
    const read = await fetch(upload.local(photo.photoUrl));
    expect(Buffer.from(await read.arrayBuffer()).equals(png)).toBe(true);

    expect((await api.ok(ADD_PHOTO, { input }, c.tech)).addPhotoEvidence.id).toBe(photo.id);
    await api.fails("CONFLICT", ADD_PHOTO, { input: { ...input, idempotencyKey: randomUUID() } }, c.tech);
    expect((await upload.put(png)).status).toBe(409);
    expect((await api.ok(SEEN, { id: order.id }, c.admin)).serviceOrder.version).toBe(order.version);
  });

  it("rechaza firmas alteradas, contenido falso y tipos no permitidos", async () => {
    const order = await api.createOrder(c, { technicianId: c.tech.id });
    const upload = await ticket(order.id);
    const other = await ticket(order.id);
    expect((await upload.put(png, upload.uploadUrl.replace(upload.uploadId, other.uploadId))).status).toBe(403);
    expect((await upload.put(png, upload.uploadUrl.replace(/expires=\d+/, "expires=9999999999999"))).status).toBe(403);
    expect((await fetch(upload.local(upload.uploadUrl))).status).toBe(403);
    expect((await upload.put(Buffer.alloc(png.length, 1))).status).toBe(415);
    expect((await upload.put(Buffer.concat([png, png]))).status).toBe(400);
    await api.fails("BAD_USER_INPUT", REQUEST, { input: { orderId: order.id, contentType: "image/svg+xml", byteSize: 5 } }, c.tech);
    await api.fails("BAD_USER_INPUT", REQUEST, { input: { orderId: order.id, contentType: "image/png", byteSize: 10485761 } }, c.tech);
  });

  it("el cliente solo ve la evidencia marcada como visible", async () => {
    const order = await api.createOrder(c, { technicianId: c.tech.id });
    const input = { idempotencyKey: randomUUID(), orderId: order.id, note: "Interna", capturedAt };
    const { id } = (await api.ok(ADD_NOTE, { input }, c.tech)).addNoteEvidence;
    expect((await api.ok(ADD_NOTE, { input }, c.tech)).addNoteEvidence.id).toBe(id);
    const seen = async () => (await api.ok(SEEN, { id: order.id }, c.client)).serviceOrder.evidence;
    expect(await seen()).toEqual([]);
    await api.ok(`mutation($id: ID!) { setEvidenceVisibility(evidenceId: $id, visibleToClient: true) { id } }`, { id }, c.admin);
    expect(await seen()).toEqual([{ id }]);
    await api.fails("NOT_FOUND", ADD_NOTE, { input: { ...input, idempotencyKey: randomUUID() } }, c.tech2);
  });

  it("respeta el máximo de 30 aunque lleguen a la vez", async () => {
    const order = await api.createOrder(c, { technicianId: c.tech.id });
    const results = await Promise.all(
      Array.from({ length: 32 }, () =>
        api.request(ADD_NOTE, { input: { idempotencyKey: randomUUID(), orderId: order.id, note: "n", capturedAt } }, c.tech.accessToken),
      ),
    );
    expect(results.filter((r) => !r.errors)).toHaveLength(30);
    expect(results.flatMap((r) => r.errors ?? []).map((e) => e.extensions.code)).toEqual(["CONFLICT", "CONFLICT"]);
  });
});
