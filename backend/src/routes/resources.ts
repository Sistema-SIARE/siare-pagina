import { Router } from 'express';
import type { ResourcesService } from '../services/resources.js';
import { resourceFiltersSchema, resourceIdSchema } from '../validators/resources.js';
import type { AvailabilityService } from '../services/availability.js';
import { availabilityQuerySchema, calendarQuerySchema } from '../validators/reservations.js';

export function resourceRoutes(service: ResourcesService, availability: AvailabilityService): Router {
  const router = Router();
  router.get('/categories', (_req, res) => { res.json({ categories: service.categories() }); });
  router.get('/resources', (req, res) => { res.json({ resources: service.list(resourceFiltersSchema.parse(req.query)) }); });
  router.get('/resources/:id/availability', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const query = availabilityQuerySchema.parse(req.query);
    res.json(availability.day(resourceIdSchema.parse(req.params.id), query.fecha));
  });
  router.get('/resources/:id/calendar', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const query = calendarQuerySchema.parse(req.query);
    res.json(availability.calendar(resourceIdSchema.parse(req.params.id), query.desde, query.hasta));
  });
  router.get('/resources/:id', (req, res) => { res.json({ resource: service.get(resourceIdSchema.parse(req.params.id)) }); });
  return router;
}
