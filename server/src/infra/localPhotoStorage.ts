import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { SignedPhotoStorage } from "./signedPhotoStorage.js";

/** Guarda en disco. */
export class LocalPhotoStorage extends SignedPhotoStorage {
  private readonly root: string;

  constructor(uploadDir: string, baseUrl: string, secret: string) {
    super(baseUrl, secret);
    this.root = path.resolve(uploadDir);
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

  private resolve(storageKey: string): string {
    const file = path.resolve(this.root, storageKey);
    if (!file.startsWith(this.root + path.sep)) throw new Error("Clave de almacenamiento fuera de la carpeta");
    return file;
  }
}
