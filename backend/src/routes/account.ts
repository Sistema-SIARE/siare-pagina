import { Router } from 'express';
import type { AuthService } from '../services/auth.js';
import { requireAuth } from '../middleware/auth.js';
import { profileSchema } from '../validators/auth.js';
import { asyncRoute } from '../utils/http.js';

export function accountRoutes(service: AuthService): Router {
  const router = Router();
  router.use((_req, res, next) => { res.setHeader('Cache-Control', 'no-store'); next(); });
  router.use(requireAuth(service));
  router.get('/profile', (req, res) => { res.json({ profile: service.profile(req.auth!) }); });
  router.patch('/profile', asyncRoute(async (req, res) => {
    res.json({ profile: await service.updateProfile(req.auth!, profileSchema.parse(req.body)) });
  }));
  return router;
}
