import { Router } from 'express';
import type { AuthService } from '../services/auth.js';
import type { ReservationsService } from '../services/reservations.js';
import { requireAuth } from '../middleware/auth.js';
import { resourceIdSchema } from '../validators/resources.js';
import { createReservationSchema } from '../validators/reservations.js';
import { asyncRoute } from '../utils/http.js';

export function reservationRoutes(auth: AuthService, service: ReservationsService): Router {
  const router = Router();
  router.use((_req, res, next) => { res.setHeader('Cache-Control', 'no-store'); next(); });
  router.use(requireAuth(auth));
  router.get('/mine', (req, res) => { res.json({ reservations: service.mine(req.auth!) }); });
  router.get('/:id', (req, res) => { res.json({ reservation: service.get(req.auth!, resourceIdSchema.parse(req.params.id)) }); });
  router.post('/', asyncRoute(async (req, res) => {
    res.status(201).json({ reservation: await service.create(req.auth!, createReservationSchema.parse(req.body)) });
  }));
  router.post('/:id/cancel', asyncRoute(async (req, res) => {
    res.json({ reservation: await service.cancel(req.auth!, resourceIdSchema.parse(req.params.id)) });
  }));
  return router;
}
