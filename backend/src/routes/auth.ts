import { Router } from 'express';
import type { AuthService } from '../services/auth.js';
import { requireAuth } from '../middleware/auth.js';
import { authRateLimit } from '../middleware/rateLimit.js';
import { emailSchema, loginSchema, refreshSchema, registerSchema, resetSchema } from '../validators/auth.js';
import { asyncRoute } from '../utils/http.js';

export function authRoutes(service: AuthService): Router {
  const router = Router();
  router.use((_req, res, next) => { res.setHeader('Cache-Control', 'no-store'); next(); });
  router.post('/register', authRateLimit(5), asyncRoute(async (req, res) => {
    res.status(201).json(await service.register(registerSchema.parse(req.body)));
  }));
  router.post('/login', authRateLimit(10), asyncRoute(async (req, res) => {
    const input = loginSchema.parse(req.body);
    res.json(await service.login(input.email, input.password));
  }));
  router.post('/refresh', authRateLimit(60), asyncRoute(async (req, res) => {
    res.json(await service.refresh(refreshSchema.parse(req.body).refresh_token));
  }));
  router.post('/logout', requireAuth(service), asyncRoute(async (req, res) => {
    await service.logout(req.auth!);
    res.json({ message: 'Sesión cerrada.' });
  }));
  router.post('/forgot-password', authRateLimit(5), asyncRoute(async (req, res) => {
    await service.forgotPassword(emailSchema.parse(req.body).email);
    res.json({ message: 'Si la cuenta existe, recibirás instrucciones en tu correo.' });
  }));
  router.post('/resend-confirmation', authRateLimit(5), asyncRoute(async (req, res) => {
    await service.resendConfirmation(emailSchema.parse(req.body).email);
    res.json({ message: 'Si la cuenta necesita confirmación, recibirás un correo.' });
  }));
  router.post('/reset-password', authRateLimit(5), asyncRoute(async (req, res) => {
    const input = resetSchema.parse(req.body);
    await service.resetPassword(input.access_token, input.refresh_token, input.password);
    res.json({ message: 'Contraseña actualizada. Inicia sesión de nuevo.' });
  }));
  router.get('/me', requireAuth(service), asyncRoute(async (req, res) => { res.json({ user: req.auth!.user }); }));
  return router;
}
