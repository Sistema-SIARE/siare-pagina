import multer from 'multer';
import { MulterError } from 'multer';
import type { RequestHandler } from 'express';
import { IMAGE_TYPES, MAX_IMAGE_BYTES } from '../services/storage.js';
import { HttpError } from '../utils/http.js';

const parseImage = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_IMAGE_BYTES, files: 1, fields: 0, parts: 2 },
  fileFilter(_req, file, callback) {
    if (!IMAGE_TYPES.some((type) => type === file.mimetype)) {
      callback(new HttpError(415, 'IMAGEN_INVALIDA', 'Solo se permiten imágenes PNG, JPEG o WebP.'));
    } else callback(null, true);
  },
}).single('image');

export const uploadImage: RequestHandler = (req, res, next) => {
  parseImage(req, res, (error: unknown) => {
    if (error && !(error instanceof MulterError) && !(error instanceof HttpError)) {
      next(new HttpError(400, 'ARCHIVO_INVALIDO', 'El formulario multipart de la imagen está incompleto o es inválido.'));
    } else next(error);
  });
};
