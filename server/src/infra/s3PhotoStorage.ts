import { randomUUID } from "node:crypto";
import {
  CopyObjectCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  PutObjectCommand,
  S3Client,
  S3ServiceException,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import type { S3Config } from "../config/env.js";
import { matchesPhotoType, PHOTO_SIGNATURE_BYTES } from "../domain/photoType.js";
import type { PhotoStorage, StoredPhoto } from "./photoStorage.js";

/** Las subidas llegan aquí. El bucket debe borrar este prefijo a los pocos días (ver README). */
const PENDING_PREFIX = "pending/";

/**
 * Fotos en S3 o en un servicio compatible. El bucket es privado: la app sube y lee con URLs prefirmadas.
 * Una URL de subida sirve varias veces hasta que vence, así que al registrar la foto se copia a una clave
 * nueva que ninguna URL de subida puede tocar, y se valida esa copia.
 */
export class S3PhotoStorage implements PhotoStorage {
  private constructor(
    private readonly client: S3Client,
    private readonly bucket: string,
  ) {}

  /** Falla al arrancar, y no en la primera foto, si el bucket o las credenciales están mal. */
  static async connect({ bucket, accessKeyId, secretAccessKey, ...config }: S3Config): Promise<S3PhotoStorage> {
    const client = new S3Client({
      ...config,
      credentials: { accessKeyId, secretAccessKey },
      // Por defecto el SDK firma el checksum de un cuerpo vacío en la URL y el PUT de la app fallaría.
      requestChecksumCalculation: "WHEN_REQUIRED",
      responseChecksumValidation: "WHEN_REQUIRED",
      requestHandler: { connectionTimeout: 3_000, requestTimeout: 10_000, throwOnRequestTimeout: true },
    });
    try {
      await client.send(new HeadBucketCommand({ Bucket: bucket }));
    } catch (cause) {
      client.destroy();
      throw new Error(`No se pudo abrir el bucket «${bucket}». Revisa las variables S3_* y sus permisos.`, {
        cause,
      });
    }
    return new S3PhotoStorage(client, bucket);
  }

  /** El tipo y el tamaño van firmados: el servicio rechaza un archivo distinto al declarado. */
  uploadUrl({ storageKey, contentType, byteSize }: StoredPhoto, expiresAt: Date): Promise<string> {
    const command = new PutObjectCommand({
      Bucket: this.bucket,
      Key: PENDING_PREFIX + storageKey,
      ContentType: contentType,
      ContentLength: byteSize,
    });
    return getSignedUrl(this.client, command, {
      expiresIn: secondsUntil(expiresAt),
      signableHeaders: new Set(["host", "content-type", "content-length"]),
    });
  }

  readUrl({ storageKey }: StoredPhoto, expiresAt: Date): Promise<string> {
    const command = new GetObjectCommand({ Bucket: this.bucket, Key: storageKey });
    return getSignedUrl(this.client, command, { expiresIn: secondsUntil(expiresAt) });
  }

  async confirm(photo: StoredPhoto): Promise<string | null> {
    const key = photo.storageKey.replace(/(\.\w+)$/, `-${randomUUID()}$1`);
    try {
      await this.client.send(
        new CopyObjectCommand({
          Bucket: this.bucket,
          Key: key,
          CopySource: `${this.bucket}/${PENDING_PREFIX}${photo.storageKey}`,
          MetadataDirective: "REPLACE",
          ContentType: photo.contentType,
          CacheControl: "private, max-age=900",
        }),
      );
    } catch (error) {
      if (error instanceof S3ServiceException && error.name === "NoSuchKey") return null;
      throw error;
    }
    if (await this.isValid(key, photo)) return key;
    await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
    return null;
  }

  /** Lee solo los primeros bytes: el tamaño total viene en Content-Range. */
  private async isValid(key: string, { contentType, byteSize }: StoredPhoto): Promise<boolean> {
    const { Body, ContentRange } = await this.client.send(
      new GetObjectCommand({ Bucket: this.bucket, Key: key, Range: `bytes=0-${PHOTO_SIGNATURE_BYTES - 1}` }),
    );
    const head = Buffer.from((await Body?.transformToByteArray()) ?? []);
    return Number(ContentRange?.split("/")[1]) === byteSize && matchesPhotoType(head, contentType);
  }
}

const secondsUntil = (date: Date) => Math.max(1, Math.round((date.getTime() - Date.now()) / 1000));
