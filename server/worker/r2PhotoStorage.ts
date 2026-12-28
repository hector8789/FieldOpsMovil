import { SignedPhotoStorage } from "../src/infra/signedPhotoStorage.js";

/** Con 10 MB por foto son 2 GB al día como mucho: con el borrado automático cabe en los 10 GB gratuitos de R2. */
const MAX_UPLOADS_PER_DAY = 200;

/**
 * Fotos en R2 con acceso directo desde el Worker: el bucket no necesita claves S3 ni ser público.
 * Cualquiera puede entrar a la demo, así que las subidas del día tienen un tope.
 */
export class R2PhotoStorage extends SignedPhotoStorage {
  constructor(
    private readonly bucket: R2Bucket,
    private readonly counters: DurableObjectStorage,
    baseUrl: string,
    secret: string,
  ) {
    super(baseUrl, secret);
  }

  size = async (storageKey: string) => (await this.bucket.head(storageKey))?.size ?? null;

  async write(storageKey: string, data: Buffer): Promise<void> {
    const day = new Date().toISOString().slice(0, 10);
    const today = await this.counters.get<{ day: string; count: number }>("uploads");
    const count = today?.day === day ? today.count : 0;
    if (count >= MAX_UPLOADS_PER_DAY) {
      throw Object.assign(new Error("Se alcanzó el tope de fotos de hoy"), { status: 429 });
    }
    await this.counters.put("uploads", { day, count: count + 1 });
    await this.bucket.put(storageKey, data);
  }

  async read(storageKey: string): Promise<Buffer> {
    const object = await this.bucket.get(storageKey);
    if (!object) throw new Error(`Falta el archivo ${storageKey}`);
    return Buffer.from(await object.arrayBuffer());
  }
}
