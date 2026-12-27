import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';

import type { RequestPhotoUploadMutation } from '../graphql/generated';

export type PhotoSource = 'camera' | 'library';

export interface PickedPhoto {
  uri: string;
  capturedAt: string;
}

export interface PreparedPhoto {
  uri: string;
  blob: Blob;
  contentType: 'image/jpeg';
}

export type UploadTicket = RequestPhotoUploadMutation['requestPhotoUpload'];

export interface PhotoService {
  /** Null si la persona cancela. */
  pick: (source: PhotoSource) => Promise<PickedPhoto | null>;
  prepare: (photo: PickedPhoto) => Promise<PreparedPhoto>;
  upload: (ticket: UploadTicket, photo: PreparedPhoto) => Promise<void>;
}

export class PhotoPermissionError extends Error {
  constructor() {
    super('Falta el permiso de la cámara');
    this.name = 'PhotoPermissionError';
  }
}

const MAX_SIDE_PX = 1600;
const UPLOAD_ATTEMPTS = 3;

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function pick(source: PhotoSource): Promise<PickedPhoto | null> {
  if (source === 'camera') {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) throw new PhotoPermissionError();
  }
  const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'] };
  const result =
    source === 'camera'
      ? await ImagePicker.launchCameraAsync(options)
      : await ImagePicker.launchImageLibraryAsync(options);
  const asset = result.canceled ? null : result.assets[0];
  return asset ? { uri: asset.uri, capturedAt: new Date().toISOString() } : null;
}

/** Reduce y convierte a JPEG: cubre HEIC de iPhone y gasta menos datos móviles. */
async function prepare(photo: PickedPhoto): Promise<PreparedPhoto> {
  const original = await ImageManipulator.manipulate(photo.uri).renderAsync();
  const context = ImageManipulator.manipulate(photo.uri);
  if (Math.max(original.width, original.height) > MAX_SIDE_PX) {
    context.resize(
      original.width >= original.height ? { width: MAX_SIDE_PX } : { height: MAX_SIDE_PX },
    );
  }
  const rendered = await context.renderAsync();
  const saved = await rendered.saveAsync({ compress: 0.7, format: SaveFormat.JPEG });
  const blob = await (await fetch(saved.uri)).blob();
  return { uri: saved.uri, blob, contentType: 'image/jpeg' };
}

async function upload(ticket: UploadTicket, photo: PreparedPhoto): Promise<void> {
  const headers = Object.fromEntries(ticket.headers.map(({ name, value }) => [name, value]));
  for (let attempt = 1; ; attempt += 1) {
    try {
      const response = await fetch(ticket.uploadUrl, { method: 'PUT', headers, body: photo.blob });
      if (response.ok) return;
      throw new Error(`La subida respondió ${response.status}`);
    } catch (error) {
      if (attempt >= UPLOAD_ATTEMPTS) throw error;
      await wait(500 * 2 ** attempt);
    }
  }
}

export const photoService: PhotoService = { pick, prepare, upload };
