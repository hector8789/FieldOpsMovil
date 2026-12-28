import { createHmac, timingSafeEqual } from "node:crypto";
import type { PhotoStorage, StoredPhoto } from "./photoStorage.js";

/**
 * Almacenamiento al que la app llega por este servidor, con URLs firmadas con HMAC.
 * Las rutas HTTP están en http/files.ts; cada subclase decide dónde quedan los bytes.
 */
export abstract class SignedPhotoStorage implements PhotoStorage {
  constructor(
    private readonly baseUrl: string,
    private readonly secret: string,
  ) {}

  /** Tamaño en bytes, o null si no existe. */
  abstract size(storageKey: string): Promise<number | null>;
  abstract write(storageKey: string, data: Buffer): Promise<void>;
  abstract read(storageKey: string): Promise<Buffer>;

  uploadUrl = async (photo: StoredPhoto, expiresAt: Date) => this.url("PUT", photo.id, expiresAt);
  readUrl = async (photo: StoredPhoto, expiresAt: Date) => this.url("GET", photo.id, expiresAt);

  /** La ruta PUT ya revisó el contenido y rechaza cambios después del registro: basta con que exista completo. */
  async confirm({ storageKey, byteSize }: StoredPhoto): Promise<string | null> {
    return (await this.size(storageKey)) === byteSize ? storageKey : null;
  }

  verify(method: "PUT" | "GET", uploadId: string, expires: string, signature: string): boolean {
    const expected = Buffer.from(this.sign(method, uploadId, expires));
    const received = Buffer.from(signature);
    return (
      expected.length === received.length && timingSafeEqual(expected, received) && Number(expires) > Date.now()
    );
  }

  private url(method: "PUT" | "GET", uploadId: string, expiresAt: Date): string {
    const expires = String(expiresAt.getTime());
    const query = new URLSearchParams({ expires, signature: this.sign(method, uploadId, expires) });
    return `${this.baseUrl.replace(/\/$/, "")}/files/${uploadId}?${query}`;
  }

  private sign = (method: string, uploadId: string, expires: string) =>
    createHmac("sha256", this.secret).update(`${method}:${uploadId}:${expires}`).digest("base64url");
}
