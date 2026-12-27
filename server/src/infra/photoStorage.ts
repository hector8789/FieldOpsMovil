import { createHmac, timingSafeEqual } from "node:crypto";
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";

/** Contrato del almacenamiento. En producción lo puede cumplir S3 o R2 con URLs prefirmadas. */
export interface PhotoStorage {
  uploadUrl(uploadId: string, expiresAt: Date): string;
  readUrl(uploadId: string, expiresAt: Date): string;
  size(storageKey: string): Promise<number | null>;
}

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

  uploadUrl = (uploadId: string, expiresAt: Date) => this.url("PUT", uploadId, expiresAt);
  readUrl = (uploadId: string, expiresAt: Date) => this.url("GET", uploadId, expiresAt);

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
