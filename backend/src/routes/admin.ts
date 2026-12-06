import { Router } from 'express';
import type { AuthService } from '../services/auth.js';
import type { UsersService } from '../services/users.js';
import { requireAuth } from '../middleware/auth.js';
import { requireRole } from '../middleware/requireRole.js';
import { createUserSchema, updateUserSchema, userFiltersSchema, userIdSchema } from '../validators/users.js';
import { asyncRoute } from '../utils/http.js';

export function adminRoutes(auth: AuthService, users: UsersService): Router {
  const router = Router();
  router.use((_req, res, next) => { res.setHeader('Cache-Control', 'no-store'); next(); });
  router.use(requireAuth(auth), requireRole('administrador'));
  router.get('/users', (req, res) => { res.json({ users: users.list(req.auth!, userFiltersSchema.parse(req.query)) }); });
  router.post('/users', asyncRoute(async (req, res) => {
    res.status(201).json(await users.create(req.auth!, createUserSchema.parse(req.body)));
  }));
  router.patch('/users/:id', asyncRoute(async (req, res) => {
    res.json({ user: await users.update(req.auth!, userIdSchema.parse(req.params.id), updateUserSchema.parse(req.body)) });
  }));
  router.delete('/users/:id', asyncRoute(async (req, res) => {
    res.json({ user: await users.deactivate(req.auth!, userIdSchema.parse(req.params.id)) });
  }));
  return router;
}
