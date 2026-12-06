import { Router } from 'express';
import type { AuthService } from '../services/auth.js';
import type { LoansService } from '../services/loans.js';
import { requireAuth } from '../middleware/auth.js';
import { resourceIdSchema } from '../validators/resources.js';
import { createLoanSchema } from '../validators/loans.js';
import { asyncRoute } from '../utils/http.js';

export function loanRoutes(auth: AuthService, service: LoansService): Router {
  const router = Router();
  router.use((_req, res, next) => { res.setHeader('Cache-Control', 'no-store'); next(); });
  router.use(requireAuth(auth));
  router.get('/mine', (req, res) => { res.json({ loans: service.mine(req.auth!) }); });
  router.get('/:id', (req, res) => { res.json({ loan: service.get(req.auth!, resourceIdSchema.parse(req.params.id)) }); });
  router.post('/', asyncRoute(async (req, res) => {
    res.status(201).json({ loan: await service.create(req.auth!, createLoanSchema.parse(req.body)) });
  }));
  router.post('/:id/cancel', asyncRoute(async (req, res) => {
    res.json({ loan: await service.cancelMine(req.auth!, resourceIdSchema.parse(req.params.id)) });
  }));
  return router;
}
