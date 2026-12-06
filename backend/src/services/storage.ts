import { randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import type { AppConfig } from '../config/env.js';
import { HttpError } from '../utils/http.js';

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp'] as const;
export interface ValidatedImage {
  buffer: Buffer;
  contentType: typeof IMAGE_TYPES[number];
  extension: 'png' | 'jpg' | 'webp';
}
export interface StoredImage { path: string; url: string; }
export interface ImageStorage {
  upload(resourceId: string, image: ValidatedImage): Promise<StoredImage>;
  remove(path: string): Promise<void>;
  managedPath(url: string, resourceId: string): string | undefined;
}

export function validateImage(buffer: Buffer, mime: string): ValidatedImage {
  if (buffer.length > MAX_IMAGE_BYTES) throw new HttpError(413, 'IMAGEN_DEMASIADO_GRANDE', 'La imagen no debe superar 5 MB.');
  const invalid = () => new HttpError(415, 'IMAGEN_INVALIDA', 'Usa una imagen PNG, JPEG o WebP válida cuyo contenido coincida con el formato declarado.');
  let extension: ValidatedImage['extension'];
  if (mime === 'image/png') {
    const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
    const end = Buffer.from([0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130]);
    if (buffer.length < 45 || !buffer.subarray(0, 8).equals(signature) || buffer.readUInt32BE(8) !== 13 ||
      buffer.toString('ascii', 12, 16) !== 'IHDR' || !buffer.subarray(-12).equals(end) ||
      buffer.readUInt32BE(16) < 1 || buffer.readUInt32BE(20) < 1 ||
      buffer.readUInt32BE(16) > 10000 || buffer.readUInt32BE(20) > 10000) throw invalid();
    extension = 'png';
  } else if (mime === 'image/jpeg') {
    if (buffer.length < 4 || buffer[0] !== 255 || buffer[1] !== 216 || buffer[2] !== 255 ||
      buffer[buffer.length - 2] !== 255 || buffer[buffer.length - 1] !== 217) throw invalid();
    extension = 'jpg';
  } else if (mime === 'image/webp') {
    if (buffer.length < 20 || buffer.toString('ascii', 0, 4) !== 'RIFF' ||
      buffer.toString('ascii', 8, 12) !== 'WEBP' || buffer.readUInt32LE(4) + 8 !== buffer.length ||
      !['VP8 ', 'VP8L', 'VP8X'].includes(buffer.toString('ascii', 12, 16))) throw invalid();
    extension = 'webp';
  } else throw invalid();
  return { buffer, contentType: mime as ValidatedImage['contentType'], extension };
}

export function createSupabaseStorage(config: AppConfig, fetcher: typeof fetch = fetch): ImageStorage {
  const client = createClient(config.supabaseUrl, config.supabaseServiceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: (input, init) => fetcher(input, { ...init, signal: AbortSignal.timeout(15000) }) },
  });
  const bucket = client.storage.from(config.storageBucket);
  const prefix = `${config.supabaseUrl}/storage/v1/object/public/${config.storageBucket}/`;
  const safePath = (path: string) => /^[a-zA-Z0-9_-]{1,128}\/[0-9a-f-]{36}\.(png|jpg|webp)$/.test(path);
  return {
    async upload(resourceId, image) {
      if (!/^[a-zA-Z0-9_-]{1,128}$/.test(resourceId)) throw new HttpError(400, 'ID_INVALIDO', 'Identificador de recurso inválido.');
      const path = `${resourceId}/${randomUUID()}.${image.extension}`;
      const { error } = await bucket.upload(path, image.buffer, { contentType: image.contentType, cacheControl: '3600', upsert: false });
      if (error) throw new HttpError(503, 'STORAGE_NO_DISPONIBLE', 'No se pudo guardar la imagen en Storage.');
      return { path, url: bucket.getPublicUrl(path).data.publicUrl };
    },
    async remove(path) {
      if (!safePath(path)) throw new HttpError(400, 'RUTA_IMAGEN_INVALIDA', 'La ruta de imagen no pertenece al catálogo.');
      const { error } = await bucket.remove([path]);
      if (error) throw new HttpError(503, 'STORAGE_NO_DISPONIBLE', 'No se pudo eliminar la imagen de Storage.');
    },
    managedPath(url, resourceId) {
      if (!url.startsWith(prefix)) return undefined;
      const path = url.slice(prefix.length);
      return safePath(path) && path.startsWith(`${resourceId}/`) ? path : undefined;
    },
  };
}
