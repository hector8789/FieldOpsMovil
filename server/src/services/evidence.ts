import { randomUUID } from "node:crypto";
import { badInput, conflict, notFound } from "../domain/errors.js";
import {
  addNoteSchema,
  addPhotoSchema,
  parse,
  type PhotoType,
  requestUploadSchema,
  requireId,
} from "../domain/validation.js";
import type { Viewer } from "../domain/viewer.js";
import type { AddNoteEvidenceInput, AddPhotoEvidenceInput, RequestPhotoUploadInput } from "../generated/graphql.js";
import type { Evidence, Prisma, ServiceOrder } from "../generated/prisma/client.js";
import type { OrderFeed } from "../infra/orderFeed.js";
import type { PhotoStorage } from "../infra/photoStorage.js";
import { type Db, isUniqueViolation, type Tx } from "../infra/prisma.js";
import { addEvent } from "./orders.js";
import { findVisibleOrder } from "./orderScope.js";

const MAX_PER_ORDER = 30;
const URL_TTL_MS = 15 * 60_000;
/** Una foto capturada sin señal puede tardar en registrarse aunque la URL ya haya vencido. */
const REGISTER_GRACE_MS = 24 * 3600_000;
const EXTENSIONS: Record<PhotoType, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

type NewEvidence = Pick<
  Prisma.EvidenceUncheckedCreateInput,
  "idempotencyKey" | "kind" | "note" | "photoUploadId" | "capturedAt" | "visibleToClient"
>;

export class EvidenceService {
  constructor(
    private readonly db: Db,
    private readonly feed: OrderFeed,
    private readonly storage: PhotoStorage,
  ) {}

  async requestUpload(viewer: Viewer, raw: RequestPhotoUploadInput) {
    const input = parse(requestUploadSchema, raw);
    const order = await findVisibleOrder(this.db, viewer, input.orderId);
    assertAcceptsEvidence(order);
    const id = randomUUID();
    const expiresAt = new Date(Date.now() + URL_TTL_MS);
    await this.db.photoUpload.create({
      data: {
        id,
        orderId: order.id,
        createdById: viewer.id,
        storageKey: `org/${order.organizationId}/orders/${order.id}/${id}.${EXTENSIONS[input.contentType]}`,
        contentType: input.contentType,
        byteSize: input.byteSize,
        expiresAt,
      },
    });
    return {
      uploadId: id,
      uploadUrl: this.storage.uploadUrl(id, expiresAt),
      headers: [{ name: "Content-Type", value: input.contentType }],
      expiresAt,
    };
  }

  async addPhoto(viewer: Viewer, raw: AddPhotoEvidenceInput): Promise<Evidence> {
    const input = parse(addPhotoSchema, raw);
    return this.add(
      viewer,
      input.orderId,
      {
        idempotencyKey: input.idempotencyKey,
        kind: "PHOTO",
        note: input.caption ?? null,
        photoUploadId: requireId(input.uploadId, "la subida"),
        capturedAt: input.capturedAt,
        visibleToClient: input.visibleToClient,
      },
      async (tx, order) => {
        const upload = await tx.photoUpload.findFirst({
          where: { id: input.uploadId, orderId: order.id, createdById: viewer.id },
        });
        if (!upload) throw notFound("la subida");
        if (upload.consumedAt) throw conflict("Esa foto ya se registró.");
        if (upload.expiresAt.getTime() + REGISTER_GRACE_MS < Date.now()) {
          throw badInput("uploadId", "La subida venció. Pide otra URL.");
        }
        if ((await this.storage.size(upload.storageKey)) !== upload.byteSize) {
          throw badInput("uploadId", "La foto aún no termina de subir.");
        }
        await tx.photoUpload.update({ where: { id: upload.id }, data: { consumedAt: new Date() } });
      },
    );
  }

  async addNote(viewer: Viewer, raw: AddNoteEvidenceInput): Promise<Evidence> {
    const { orderId, ...input } = parse(addNoteSchema, raw);
    return this.add(viewer, orderId, { ...input, kind: "NOTE" });
  }

  async setVisibility(viewer: Viewer, id: string, visibleToClient: boolean): Promise<Evidence> {
    const { evidence, order, event } = await this.db.$transaction(async (tx) => {
      const found = await tx.evidence.findFirst({
        where: { id: requireId(id, "la evidencia"), order: { organizationId: viewer.organizationId } },
        include: { order: true },
      });
      if (!found) throw notFound("la evidencia");
      const { order, ...evidence } = found;
      if (evidence.visibleToClient === visibleToClient) return { evidence, order, event: null };
      return {
        evidence: await tx.evidence.update({ where: { id }, data: { visibleToClient } }),
        order,
        event: await addEvent(tx, viewer, order, { type: "EVIDENCE_VISIBILITY_CHANGED" }),
      };
    });
    // El cliente recibe el aviso en ambos sentidos: también debe quitar la evidencia que se le oculta.
    if (event) await this.announce(order, event, true);
    return evidence;
  }

  /** Las URLs duran 15 minutos: se firman al leer, no se guardan. */
  photoUrl = (evidence: Evidence): string | null =>
    evidence.photoUploadId ? this.storage.readUrl(evidence.photoUploadId, new Date(Date.now() + URL_TTL_MS)) : null;

  private async add(
    viewer: Viewer,
    orderId: string,
    data: NewEvidence,
    claim?: (tx: Tx, order: ServiceOrder) => Promise<void>,
  ): Promise<Evidence> {
    // La orden se comprueba antes: un reintento no devuelve evidencia de una orden que ya no se ve.
    const visible = await findVisibleOrder(this.db, viewer, orderId);
    const findExisting = () =>
      this.db.evidence.findFirst({
        where: { createdById: viewer.id, idempotencyKey: data.idempotencyKey, orderId: visible.id },
      });
    const existing = await findExisting();
    if (existing) return existing;

    try {
      const { evidence, order, event } = await this.db.$transaction(async (tx) => {
        // El bloqueo hace que el límite se respete con subidas simultáneas.
        await tx.$queryRaw`SELECT 1 FROM "ServiceOrder" WHERE id = ${visible.id}::uuid FOR UPDATE`;
        const order = await findVisibleOrder(tx, viewer, visible.id);
        assertAcceptsEvidence(order);
        const replay = await tx.evidence.findFirst({
          where: { createdById: viewer.id, idempotencyKey: data.idempotencyKey, orderId: order.id },
        });
        if (replay) return { evidence: replay, order, event: null };
        if ((await tx.evidence.count({ where: { orderId: order.id } })) >= MAX_PER_ORDER) {
          throw conflict(`Una orden admite ${MAX_PER_ORDER} evidencias como máximo.`);
        }
        await claim?.(tx, order);
        const evidence = await tx.evidence.create({ data: { ...data, orderId: order.id, createdById: viewer.id } });
        // La versión de la orden no sube: agregar evidencia no debe invalidar el siguiente cambio de estatus.
        return { evidence, order, event: await addEvent(tx, viewer, order, { type: "EVIDENCE_ADDED" }) };
      });
      if (event) await this.announce(order, event, evidence.visibleToClient);
      return evidence;
    } catch (error) {
      if (isUniqueViolation(error)) throw conflict("Esa clave ya se usó en otra orden.");
      throw error;
    }
  }

  private announce = (order: ServiceOrder, event: Awaited<ReturnType<typeof addEvent>>, visibleToClient: boolean) =>
    this.feed.publish({
      organizationId: order.organizationId,
      orderId: order.id,
      customerId: order.customerId,
      technicianId: order.technicianId,
      previousTechnicianId: order.technicianId,
      type: event.type,
      event,
      visibleToClient,
    });
}

function assertAcceptsEvidence(order: ServiceOrder): void {
  if (order.status === "CANCELLED") throw conflict("Una orden cancelada no admite evidencia.");
}
