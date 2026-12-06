import { Router } from 'express';
import type { AuthService } from '../services/auth.js';
import type { ReservationsService } from '../services/reservations.js';
import { requireAuth } from '../middleware/auth.js';
import { requireRole } from '../middleware/requireRole.js';
import { resourceIdSchema } from '../validators/resources.js';
import { changeReservationSchema, reservationFiltersSchema } from '../validators/reservations.js';
import { asyncRoute } from '../utils/http.js';

export function agenteRoutes(auth: AuthService, service: ReservationsService): Router {
  const router = Router();
  router.use((_req, res, next) => { res.setHeader('Cache-Control', 'no-store'); next(); });
  router.use(requireAuth(auth), requireRole('agente'));
  router.get('/reservations', (req, res) => { res.json({ reservations: service.agentList(req.auth!, reservationFiltersSchema.parse(req.query)) }); });
  router.patch('/reservations/:id/status', asyncRoute(async (req, res) => {
    res.json({ reservation: await service.changeStatus(req.auth!, resourceIdSchema.parse(req.params.id), changeReservationSchema.parse(req.body)) });
  }));
  return router;
}
