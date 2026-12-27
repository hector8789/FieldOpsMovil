/** Bytes iniciales que bastan para reconocer cualquiera de los tipos admitidos. */
export const PHOTO_SIGNATURE_BYTES = 12;

/** Los primeros bytes deben corresponder al tipo declarado. */
export function matchesPhotoType(data: Buffer, type: string): boolean {
  switch (type) {
    case "image/jpeg":
      return data.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]));
    case "image/png":
      return data.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    case "image/webp":
      return data.toString("latin1", 0, 4) === "RIFF" && data.toString("latin1", 8, 12) === "WEBP";
    default:
      return false;
  }
}
