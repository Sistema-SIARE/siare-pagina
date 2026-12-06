import type { RequestHandler } from 'express';
import type { AppRole } from '../types/domain.js';
import { HttpError } from '../utils/http.js';

export function requireRole(...roles: AppRole[]): RequestHandler {
  return (req, _res, next) => {
    if (!req.auth) return next(new HttpError(401, 'SESION_REQUERIDA', 'Inicia sesión para continuar.'));
    if (!roles.includes(req.auth.user.role)) return next(new HttpError(403, 'SIN_PERMISO', 'No tienes permiso para realizar esta acción.'));
    next();
  };
}
