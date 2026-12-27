/** Datos de una subida que necesita el almacenamiento. Es la fila PhotoUpload. */
export interface StoredPhoto {
  id: string;
  storageKey: string;
  contentType: string;
  byteSize: number;
}

/**
 * Contrato del almacenamiento de fotos: disco en desarrollo, S3 o compatible al publicar.
 * La app hace PUT a `uploadUrl` y después registra la foto, que es cuando se llama a `confirm`.
 */
export interface PhotoStorage {
  uploadUrl(photo: StoredPhoto, expiresAt: Date): Promise<string>;
  readUrl(photo: StoredPhoto, expiresAt: Date): Promise<string>;
  /**
   * Comprueba el archivo subido y devuelve la clave donde queda guardado, que ya no se puede sobrescribir
   * con la URL de subida. Null si no ha llegado o no es lo que se declaró.
   */
  confirm(photo: StoredPhoto): Promise<string | null>;
}
