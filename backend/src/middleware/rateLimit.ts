import { rateLimit } from 'express-rate-limit';

export function authRateLimit(limit: number) {
  return rateLimit({ windowMs: 15 * 60 * 1000, limit, standardHeaders: 'draft-7', legacyHeaders: false,
    message: { error: { code: 'LIMITE_SOLICITUDES', message: 'Demasiados intentos. Espera 15 minutos.', details: {} } },
  });
}
