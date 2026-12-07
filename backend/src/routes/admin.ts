import { Router } from 'express';
import type { AuthService } from '../services/auth.js';
import type { UsersService } from '../services/users.js';
import { requireAuth } from '../middleware/auth.js';
import { requireRole } from '../middleware/requireRole.js';
import { createUserSchema, updateUserSchema, userFiltersSchema, userIdSchema } from '../validators/users.js';
import { asyncRoute, HttpError } from '../utils/http.js';
import type { ResourcesService } from '../services/resources.js';
import { createCategorySchema, createResourceSchema, resourceFiltersSchema, resourceIdSchema,
  updateCategorySchema, updateResourceSchema } from '../validators/resources.js';
import { uploadImage } from '../middleware/upload.js';
import type { ReportsService } from '../services/reports.js';
import { auditQuerySchema, reportRangeSchema } from '../validators/reports.js';

export function adminRoutes(auth: AuthService, users: UsersService, resources: ResourcesService, reports: ReportsService): Router {
  const router = Router();
  router.use((_req, res, next) => { res.setHeader('Cache-Control', 'no-store'); next(); });
  router.use(requireAuth(auth));
  router.use((req, res, next) => {
    const catalog = /^\/(resources|categories)(\/|$)/.test(req.path);
    if (catalog && req.auth?.user.can_manage_catalog) return next();
    return requireRole('administrador')(req, res, next);
  });
  router.get('/stats', (req, res) => { res.json(reports.stats(req.auth!)); });
  router.get('/reports/usage', (req, res) => { res.json(reports.usage(req.auth!, reportRangeSchema.parse(req.query))); });
  router.get('/reports/loans', (req, res) => { res.json(reports.loans(req.auth!, reportRangeSchema.parse(req.query))); });
  router.get('/audit', (req, res) => { res.json(reports.audit(req.auth!, auditQuerySchema.parse(req.query))); });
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
  router.get('/resources', (req, res) => { res.json({ resources: resources.list(resourceFiltersSchema.parse(req.query), true) }); });
  router.post('/resources', asyncRoute(async (req, res) => {
    res.status(201).json({ resource: await resources.createResource(req.auth!, createResourceSchema.parse(req.body)) });
  }));
  router.put('/resources/:id', asyncRoute(async (req, res) => {
    res.json({ resource: await resources.updateResource(req.auth!, resourceIdSchema.parse(req.params.id), updateResourceSchema.parse(req.body)) });
  }));
  router.delete('/resources/:id', asyncRoute(async (req, res) => {
    res.json({ resource: await resources.deactivateResource(req.auth!, resourceIdSchema.parse(req.params.id)) });
  }));
  router.post('/resources/:id/image', (req, _res, next) => {
    const parsed = resourceIdSchema.safeParse(req.params.id);
    next(parsed.success ? undefined : parsed.error);
  }, uploadImage, asyncRoute(async (req, res) => {
    if (!req.file) throw new HttpError(400, 'IMAGEN_REQUERIDA', 'Adjunta una imagen en el campo image.');
    res.json({ resource: await resources.setImage(req.auth!, resourceIdSchema.parse(req.params.id), req.file) });
  }));
  router.get('/categories', (_req, res) => { res.json({ categories: resources.categories(true) }); });
  router.post('/categories', asyncRoute(async (req, res) => {
    res.status(201).json({ category: await resources.createCategory(req.auth!, createCategorySchema.parse(req.body)) });
  }));
  router.put('/categories/:id', asyncRoute(async (req, res) => {
    res.json({ category: await resources.updateCategory(req.auth!, resourceIdSchema.parse(req.params.id), updateCategorySchema.parse(req.body)) });
  }));
  router.delete('/categories/:id', asyncRoute(async (req, res) => {
    res.json({ category: await resources.deactivateCategory(req.auth!, resourceIdSchema.parse(req.params.id)) });
  }));
  return router;
}
