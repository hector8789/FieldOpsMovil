import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { loadEnv } from "../src/config/env.js";
import { S3PhotoStorage } from "../src/infra/s3PhotoStorage.js";
import { useApi } from "./helpers.js";

/** El S3 de docker-compose.yml, o el que indique TEST_S3_ENDPOINT. */
const s3 = {
  bucket: process.env.TEST_S3_BUCKET ?? "fieldops",
  accessKeyId: process.env.TEST_S3_ACCESS_KEY_ID ?? "fieldops",
  secretAccessKey: process.env.TEST_S3_SECRET_ACCESS_KEY ?? "fieldops-dev-only",
  region: process.env.TEST_S3_REGION ?? "us-east-1",
  endpoint: process.env.TEST_S3_ENDPOINT ?? "http://localhost:7070",
  forcePathStyle: true,
};

const api = useApi({ s3 });
let c: Awaited<ReturnType<typeof api.company>>;
beforeAll(async () => {
  c = await api.company();
});

const REQUEST = `mutation($input: RequestPhotoUploadInput!) { requestPhotoUpload(input: $input) { uploadId uploadUrl headers { name value } } }`;
const ADD_PHOTO = `mutation($input: AddPhotoEvidenceInput!) { addPhotoEvidence(input: $input) { id photoUrl } }`;
const PHOTO_URLS = `query($id: ID!) { serviceOrder(id: $id) { evidence { id photoUrl } } }`;
const SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const png = (fill: number) => Buffer.concat([Buffer.from(SIGNATURE), Buffer.alloc(100, fill)]);
const capturedAt = new Date().toISOString();

async function ticket() {
  const order = await api.createOrder(c, { technicianId: c.tech.id });
  const input = { orderId: order.id, contentType: "image/png", byteSize: png(0).length };
  const { uploadId, uploadUrl, headers } = (await api.ok(REQUEST, { input }, c.tech)).requestPhotoUpload;
  // Igual que la app: envía las cabeceras del ticket tal cual.
  const ticketHeaders = Object.fromEntries(headers.map((h: { name: string; value: string }) => [h.name, h.value]));
  const put = (body: Buffer, extra = {}) =>
    fetch(uploadUrl, { method: "PUT", headers: { ...ticketHeaders, ...extra }, body: new Uint8Array(body) });
  const photo = { idempotencyKey: randomUUID(), orderId: order.id, uploadId, capturedAt };
  return { orderId: order.id as string, uploadUrl: uploadUrl as string, put, photo };
}

const read = async (url: string) => Buffer.from(await (await fetch(url)).arrayBuffer());

describe("fotos en S3", () => {
  it("sube directo al bucket, registra y lee con URLs prefirmadas", async () => {
    const { orderId, uploadUrl, put, photo } = await ticket();
    expect(uploadUrl.startsWith(s3.endpoint)).toBe(true);
    await api.fails("BAD_USER_INPUT", ADD_PHOTO, { input: photo }, c.tech);

    expect((await put(png(1))).status).toBe(200);
    const added = (await api.ok(ADD_PHOTO, { input: photo }, c.tech)).addPhotoEvidence;
    const res = await fetch(added.photoUrl);
    expect(res.headers.get("content-type")).toBe("image/png");
    expect(Buffer.from(await res.arrayBuffer()).equals(png(1))).toBe(true);

    const seen = (await api.ok(PHOTO_URLS, { id: orderId }, c.admin)).serviceOrder.evidence;
    expect((await read(seen[0].photoUrl)).equals(png(1))).toBe(true);
    // Sin firma el bucket no entrega nada.
    expect((await fetch(added.photoUrl.split("?")[0])).status).toBe(403);
  });

  it("volver a usar la URL de subida no cambia una foto ya registrada", async () => {
    const { put, photo } = await ticket();
    await put(png(1));
    const { photoUrl } = (await api.ok(ADD_PHOTO, { input: photo }, c.tech)).addPhotoEvidence;
    await put(png(2));
    expect((await read(photoUrl)).equals(png(1))).toBe(true);
    await api.fails("CONFLICT", ADD_PHOTO, { input: { ...photo, idempotencyKey: randomUUID() } }, c.tech);
  });

  it("rechaza otro tamaño, otro tipo y contenido que no es una imagen", async () => {
    const { put, photo } = await ticket();
    expect((await put(Buffer.concat([png(1), png(1)]))).status).toBe(403);
    expect((await put(png(1), { "Content-Type": "text/html" })).status).toBe(403);
    expect((await put(Buffer.alloc(png(0).length, 1))).status).toBe(200);
    await api.fails("BAD_USER_INPUT", ADD_PHOTO, { input: photo }, c.tech);
    // La misma subida sirve si después llega la foto correcta.
    expect((await put(png(1))).status).toBe(200);
    await api.ok(ADD_PHOTO, { input: photo }, c.tech);
  });

  it("reintentos simultáneos registran una sola evidencia", async () => {
    const { orderId, put, photo } = await ticket();
    await put(png(1));
    const added = await Promise.all(Array.from({ length: 5 }, () => api.ok(ADD_PHOTO, { input: photo }, c.tech)));
    expect(new Set(added.map((r) => r.addPhotoEvidence.id)).size).toBe(1);
    expect((await api.ok(PHOTO_URLS, { id: orderId }, c.admin)).serviceOrder.evidence).toHaveLength(1);
  });

  it("no arranca con un bucket inexistente ni con la configuración incompleta", async () => {
    await expect(S3PhotoStorage.connect({ ...s3, bucket: "no-existe" })).rejects.toThrow("no-existe");
    const base = {
      DATABASE_URL: "postgresql://x",
      JWT_ACCESS_SECRET: "x".repeat(32),
      UPLOAD_SIGNING_SECRET: "y".repeat(32),
      S3_ENDPOINT: "",
    };
    expect(loadEnv(base).s3).toBeNull();
    expect(() => loadEnv({ ...base, STORAGE_DRIVER: "s3", S3_BUCKET: "fotos" })).toThrow("S3_ACCESS_KEY_ID");
  });
});
