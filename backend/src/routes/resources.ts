import { Router } from 'express';
import type { ResourcesService } from '../services/resources.js';
import { resourceFiltersSchema, resourceIdSchema } from '../validators/resources.js';

export function resourceRoutes(service: ResourcesService): Router {
  const router = Router();
  router.get('/categories', (_req, res) => { res.json({ categories: service.categories() }); });
  router.get('/resources', (req, res) => { res.json({ resources: service.list(resourceFiltersSchema.parse(req.query)) }); });
  router.get('/resources/:id', (req, res) => { res.json({ resource: service.get(resourceIdSchema.parse(req.params.id)) }); });
  return router;
}
