import type { ErrorRequestHandler } from 'express';
import { ZodError } from 'zod';
import { HttpError } from '../utils/http.js';

export const errorHandler: ErrorRequestHandler = (error: unknown, _req, res, _next) => {
  if (error instanceof HttpError) {
    res.status(error.status).json({ error: { code: error.code, message: error.message, details: error.details } });
    return;
  }
  if (error instanceof ZodError) {
    res.status(400).json({ error: { code: 'DATOS_INVALIDOS', message: 'Revisa los campos enviados.',
      details: { fields: error.issues.map((issue) => ({ field: issue.path.join('.'), message: issue.message })) } } });
    return;
  }
  const kind = error && typeof error === 'object' && 'type' in error ? error.type : undefined;
  if (kind === 'entity.parse.failed' || kind === 'entity.too.large') {
    res.status(kind === 'entity.too.large' ? 413 : 400).json({ error: {
      code: 'CUERPO_INVALIDO', message: 'El cuerpo debe ser JSON válido y no superar 16 KB.', details: {},
    } });
    return;
  }
  // No publicar contraseñas, tokens, claves, cuerpos de peticiones ni errores del proveedor.
  res.status(500).json({ error: { code: 'ERROR_INTERNO', message: 'No fue posible completar la operación.', details: {} } });
};
