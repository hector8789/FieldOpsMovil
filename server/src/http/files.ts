import express, { Router } from "express";
import { matchesPhotoType } from "../domain/photoType.js";
import { isUuid, PHOTO_MAX_BYTES, PHOTO_TYPES } from "../domain/validation.js";
import type { Db } from "../infra/prisma.js";
import type { SignedPhotoStorage } from "../infra/signedPhotoStorage.js";

/** Subida y lectura de fotos con URL firmada. La firma es el permiso: no se pide token. */
export function filesRouter(db: Db, storage: SignedPhotoStorage): Router {
  const router = Router();

  router.use("/:uploadId", async (req, res, next) => {
    const method = req.method === "PUT" ? "PUT" : req.method === "GET" || req.method === "HEAD" ? "GET" : null;
    const { uploadId } = req.params;
    const { expires, signature } = req.query;
    const signed =
      method !== null &&
      isUuid(uploadId) &&
      typeof expires === "string" &&
      typeof signature === "string" &&
      storage.verify(method, uploadId, expires, signature);
    if (!signed) {
      res.status(403).json({ error: "La URL no es válida o ya venció." });
      return;
    }
    res.locals.upload = await db.photoUpload.findUnique({ where: { id: uploadId } });
    if (!res.locals.upload) {
      res.status(404).json({ error: "No encontramos el archivo." });
      return;
    }
    next();
  });

  router.put(
    "/:uploadId",
    express.raw({ type: [...PHOTO_TYPES], limit: PHOTO_MAX_BYTES }),
    async (req, res) => {
      const { upload } = res.locals;
      const body: Buffer | null = Buffer.isBuffer(req.body) ? req.body : null;
      if (upload.consumedAt) {
        res.status(409).json({ error: "Esa foto ya se registró." });
      } else if (!body || !req.is(upload.contentType) || !matchesPhotoType(body, upload.contentType)) {
        res.status(415).json({ error: `El archivo debe ser ${upload.contentType}.` });
      } else if (body.length !== upload.byteSize) {
        res.status(400).json({ error: `Se esperaban ${upload.byteSize} bytes y llegaron ${body.length}.` });
      } else {
        await storage.write(upload.storageKey, body);
        res.status(204).end();
      }
    },
  );

  router.get("/:uploadId", async (_req, res) => {
    const { upload } = res.locals;
    if ((await storage.size(upload.storageKey)) === null) {
      res.status(404).json({ error: "No encontramos el archivo." });
      return;
    }
    res
      .set({
        "Content-Type": upload.contentType,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, max-age=900",
        "Cross-Origin-Resource-Policy": "cross-origin",
      })
      .send(await storage.read(upload.storageKey));
  });

  return router;
}
