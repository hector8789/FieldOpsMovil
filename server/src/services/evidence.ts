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
import type { PhotoStorage, StoredPhoto } from "../infra/photoStorage.js";
import { type Db, isUniqueViolation, type Tx } from "../infra/prisma.js";
import { addEvent } from "./orders.js";
import { findVisibleOrder } from "./orderScope.js";

const MAX_PER_ORDER = 30;
const URL_TTL_MS = 15 * 60_000;
/** Una foto capturada sin señal puede tardar en registrarse aunque la URL ya haya vencido. */
const REGISTER_GRACE_MS = 24 * 3600_000;
const EXTENSIONS: Record<PhotoType, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

const ALREADY_REGISTERED = "Esa foto ya se registró.";

type Claim = (tx: Tx) => Promise<void>;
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
    const upload = await this.db.photoUpload.create({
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
      uploadUrl: await this.storage.uploadUrl(upload, expiresAt),
      headers: [{ name: "Content-Type", value: input.contentType }],
      expiresAt,
    };
  }

  async addPhoto(viewer: Viewer, raw: AddPhotoEvidenceInput): Promise<Evidence> {
    const input = parse(addPhotoSchema, raw);
    const uploadId = requireId(input.uploadId, "la subida");
    return this.add(
      viewer,
      input.orderId,
      {
        idempotencyKey: input.idempotencyKey,
        kind: "PHOTO",
        note: input.caption ?? null,
        photoUploadId: uploadId,
        capturedAt: input.capturedAt,
        visibleToClient: input.visibleToClient,
      },
      (order) => this.claimUpload(viewer, order, uploadId),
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
  photoUrl = (photo: StoredPhoto): Promise<string> => this.storage.readUrl(photo, new Date(Date.now() + URL_TTL_MS));

  /**
   * Confirma el archivo y devuelve el paso que consume la subida dentro de la transacción.
   * El almacenamiento puede estar en otra red: se consulta antes, sin tener bloqueada la orden.
   */
  private async claimUpload(viewer: Viewer, order: ServiceOrder, uploadId: string): Promise<Claim> {
    const upload = await this.db.photoUpload.findFirst({
      where: { id: uploadId, orderId: order.id, createdById: viewer.id },
    });
    if (!upload) throw notFound("la subida");
    // Se rechaza dentro de la transacción, después de descartar que sea un reintento simultáneo de la misma foto.
    if (upload.consumedAt) return () => Promise.reject(conflict(ALREADY_REGISTERED));
    if (upload.expiresAt.getTime() + REGISTER_GRACE_MS < Date.now()) {
      throw badInput("uploadId", "La subida venció. Pide otra URL.");
    }
    const storageKey = await this.storage.confirm(upload);
    if (!storageKey) throw badInput("uploadId", "La foto no terminó de subir o no es una imagen válida.");
    return async (tx) => {
      const { count } = await tx.photoUpload.updateMany({
        where: { id: upload.id, consumedAt: null },
        data: { consumedAt: new Date(), storageKey },
      });
      if (count === 0) throw conflict(ALREADY_REGISTERED);
    };
  }

  private async add(
    viewer: Viewer,
    orderId: string,
    data: NewEvidence,
    prepare?: (order: ServiceOrder) => Promise<Claim>,
  ): Promise<Evidence> {
    // La orden se comprueba antes: un reintento no devuelve evidencia de una orden que ya no se ve.
    const visible = await findVisibleOrder(this.db, viewer, orderId);
    const findExisting = () =>
      this.db.evidence.findFirst({
        where: { createdById: viewer.id, idempotencyKey: data.idempotencyKey, orderId: visible.id },
      });
    const existing = await findExisting();
    if (existing) return existing;
    assertAcceptsEvidence(visible);
    await assertRoom(this.db, visible.id);
    const claim = await prepare?.(visible);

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
        await assertRoom(tx, order.id);
        await claim?.(tx);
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

async function assertRoom(db: Db | Tx, orderId: string): Promise<void> {
  if ((await db.evidence.count({ where: { orderId } })) >= MAX_PER_ORDER) {
    throw conflict(`Una orden admite ${MAX_PER_ORDER} evidencias como máximo.`);
  }
}
