import { Router } from 'express';
import type { AuthService } from '../services/auth.js';
import type { ReservationsService } from '../services/reservations.js';
import { requireAuth } from '../middleware/auth.js';
import { requireRole } from '../middleware/requireRole.js';
import { resourceIdSchema } from '../validators/resources.js';
import { changeReservationSchema, reservationFiltersSchema } from '../validators/reservations.js';
import { asyncRoute } from '../utils/http.js';
import type { LoansService } from '../services/loans.js';
import { authorizeLoanSchema, inventorySchema, loanFiltersSchema, rejectLoanSchema, returnLoanSchema } from '../validators/loans.js';

export function agenteRoutes(auth: AuthService, service: ReservationsService, loans: LoansService): Router {
  const router = Router();
  router.use((_req, res, next) => { res.setHeader('Cache-Control', 'no-store'); next(); });
  router.use(requireAuth(auth), requireRole('agente'));
  router.get('/reservations', (req, res) => { res.json({ reservations: service.agentList(req.auth!, reservationFiltersSchema.parse(req.query)) }); });
  router.patch('/reservations/:id/status', asyncRoute(async (req, res) => {
    res.json({ reservation: await service.changeStatus(req.auth!, resourceIdSchema.parse(req.params.id), changeReservationSchema.parse(req.body)) });
  }));
  router.get('/loans', (req, res) => { res.json({ loans: loans.list(req.auth!, loanFiltersSchema.parse(req.query).estado) }); });
  router.patch('/loans/:id/authorize', asyncRoute(async (req, res) => {
    res.json({ loan: await loans.authorize(req.auth!, resourceIdSchema.parse(req.params.id), authorizeLoanSchema.parse(req.body)) });
  }));
  router.patch('/loans/:id/reject', asyncRoute(async (req, res) => {
    res.json({ loan: await loans.reject(req.auth!, resourceIdSchema.parse(req.params.id), rejectLoanSchema.parse(req.body).motivo_rechazo) });
  }));
  router.patch('/loans/:id/deliver', asyncRoute(async (req, res) => {
    res.json({ loan: await loans.deliver(req.auth!, resourceIdSchema.parse(req.params.id)) });
  }));
  router.patch('/loans/:id/cancel', asyncRoute(async (req, res) => {
    res.json({ loan: await loans.cancelAuthorized(req.auth!, resourceIdSchema.parse(req.params.id)) });
  }));
  router.patch('/loans/:id/return', asyncRoute(async (req, res) => {
    res.json({ loan: await loans.returnLoan(req.auth!, resourceIdSchema.parse(req.params.id), returnLoanSchema.parse(req.body)) });
  }));
  router.get('/inventory', (req, res) => { res.json({ inventory: loans.inventory.list(req.auth!) }); });
  router.patch('/inventory/:id', asyncRoute(async (req, res) => {
    res.json({ resource: await loans.inventory.adjust(req.auth!, resourceIdSchema.parse(req.params.id), inventorySchema.parse(req.body)) });
  }));
  return router;
}
