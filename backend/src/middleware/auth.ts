import type { AuthService } from '../services/auth.js';
import { asyncRoute, HttpError } from '../utils/http.js';

export function requireAuth(service: AuthService) {
  return asyncRoute(async (req, _res, next) => {
    const match = /^Bearer ([^\s]+)$/i.exec(req.headers.authorization ?? '');
    const token = match?.[1];
    if (!token || token.length > 8192) throw new HttpError(401, 'SESION_REQUERIDA', 'Inicia sesión para continuar.');
    req.auth = await service.authenticate(token);
    next();
  });
}
