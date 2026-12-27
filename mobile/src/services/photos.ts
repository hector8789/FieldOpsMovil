import AsyncStorage from '@react-native-async-storage/async-storage';
import { Directory, File, Paths } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { Platform } from 'react-native';

import type { RequestPhotoUploadMutation } from '../graphql/generated';

export type PhotoSource = 'camera' | 'library';

export interface PickedPhoto {
  uri: string;
  capturedAt: string;
}

/** Lo que hace falta para volver a la orden si Android cierra la app con la cámara abierta. */
export interface PickContext {
  orderId: string;
  text: string;
}

export interface RecoveredPhoto extends PickContext {
  photo: PickedPhoto;
}

export interface PreparedPhoto {
  uri: string;
  blob: Blob;
  contentType: 'image/jpeg';
}

export type UploadTicket = RequestPhotoUploadMutation['requestPhotoUpload'];

export interface PhotoService {
  /** Null si la persona cancela. */
  pick: (source: PhotoSource, context: PickContext) => Promise<PickedPhoto | null>;
  /** Foto elegida justo antes de que Android cerrara la app. Se entrega una sola vez. */
  recover: () => Promise<RecoveredPhoto | null>;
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
const PENDING_PICK_KEY = 'fieldops.pendingPick';

type PendingPick = PickContext & { source: PhotoSource; startedAt: number };

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function toPickedPhoto(result: ImagePicker.ImagePickerResult): PickedPhoto | null {
  const asset = result.canceled ? null : result.assets[0];
  return asset ? { uri: asset.uri, capturedAt: new Date().toISOString() } : null;
}

async function pick(source: PhotoSource, context: PickContext): Promise<PickedPhoto | null> {
  if (source === 'camera') {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) throw new PhotoPermissionError();
  }
  const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'] };
  const pending: PendingPick = { ...context, source, startedAt: Date.now() };
  await AsyncStorage.setItem(PENDING_PICK_KEY, JSON.stringify(pending));
  try {
    return toPickedPhoto(
      source === 'camera'
        ? await ImagePicker.launchCameraAsync(options)
        : await ImagePicker.launchImageLibraryAsync(options),
    );
  } finally {
    await AsyncStorage.removeItem(PENDING_PICK_KEY);
  }
}

/**
 * expo-image-picker entrega el resultado pendiente si Android solo destruyó la pantalla. Si
 * mató el proceso no lo guarda, pero la cámara ya dejó el archivo en la caché de la app.
 */
function findCameraFile(startedAt: number): PickedPhoto | null {
  const directory = new Directory(Paths.cache, 'ImagePicker');
  if (!directory.exists) return null;
  const [latest] = directory
    .list()
    .filter((entry): entry is File => entry instanceof File)
    .map((file) => ({ uri: file.uri, size: file.size, savedAt: file.lastModified ?? 0 }))
    // Si la persona canceló, el archivo existe pero está vacío.
    .filter((file) => file.size > 0 && file.savedAt >= startedAt)
    .sort((a, b) => b.savedAt - a.savedAt);
  return latest ? { uri: latest.uri, capturedAt: new Date(latest.savedAt).toISOString() } : null;
}

async function recover(): Promise<RecoveredPhoto | null> {
  if (Platform.OS !== 'android') return null;
  const stored = await AsyncStorage.getItem(PENDING_PICK_KEY);
  if (!stored) return null;
  await AsyncStorage.removeItem(PENDING_PICK_KEY);
  const { orderId, text, source, startedAt } = JSON.parse(stored) as PendingPick;
  const result = await ImagePicker.getPendingResultAsync();
  const photo =
    (result && 'canceled' in result ? toPickedPhoto(result) : null) ??
    (source === 'camera' ? findCameraFile(startedAt) : null);
  return photo ? { orderId, text, photo } : null;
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

export const photoService: PhotoService = { pick, recover, prepare, upload };
