import { createHmac, timingSafeEqual } from "node:crypto";
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import type { PhotoStorage, StoredPhoto } from "./photoStorage.js";

/** Guarda en disco y firma las URLs con HMAC. Las rutas HTTP están en http/files.ts. */
export class LocalPhotoStorage implements PhotoStorage {
  private readonly root: string;

  constructor(
    uploadDir: string,
    private readonly baseUrl: string,
    private readonly secret: string,
  ) {
    this.root = path.resolve(uploadDir);
  }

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

  async size(storageKey: string): Promise<number | null> {
    try {
      return (await stat(this.resolve(storageKey))).size;
    } catch {
      return null;
    }
  }

  async write(storageKey: string, data: Buffer): Promise<void> {
    const file = this.resolve(storageKey);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, data);
  }

  read = (storageKey: string) => readFile(this.resolve(storageKey));

  private url(method: "PUT" | "GET", uploadId: string, expiresAt: Date): string {
    const expires = String(expiresAt.getTime());
    const query = new URLSearchParams({ expires, signature: this.sign(method, uploadId, expires) });
    return `${this.baseUrl.replace(/\/$/, "")}/files/${uploadId}?${query}`;
  }

  private sign = (method: string, uploadId: string, expires: string) =>
    createHmac("sha256", this.secret).update(`${method}:${uploadId}:${expires}`).digest("base64url");

  private resolve(storageKey: string): string {
    const file = path.resolve(this.root, storageKey);
    if (!file.startsWith(this.root + path.sep)) throw new Error("Clave de almacenamiento fuera de la carpeta");
    return file;
  }
}
