import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { AppConfig } from './config/env.js';
import { loadEnv } from './config/env.js';
import { createSupabaseAuth } from './config/supabase.js';
import { JsonStore } from './data/store.js';
import { AuthService } from './services/auth.js';
import { authRoutes } from './routes/auth.js';
import { accountRoutes } from './routes/account.js';
import { adminRoutes } from './routes/admin.js';
import { UsersService } from './services/users.js';
import { ResourcesService } from './services/resources.js';
import { createSupabaseStorage } from './services/storage.js';
import { resourceRoutes } from './routes/resources.js';
import { AvailabilityService } from './services/availability.js';
import { ReservationsService } from './services/reservations.js';
import { reservationRoutes } from './routes/reservations.js';
import { agenteRoutes } from './routes/agente.js';
import { InventoryService } from './services/inventory.js';
import { LoansService } from './services/loans.js';
import { loanRoutes } from './routes/loans.js';
import { ReportsService } from './services/reports.js';
import { errorHandler } from './middleware/errorHandler.js';
import { HttpError } from './utils/http.js';
import { emailSchema } from './validators/auth.js';

export function createApp(config: AppConfig, service: AuthService, users: UsersService, resources: ResourcesService,
  reservations: ReservationsService, loans: LoansService, reports: ReportsService) {
  const app = express();
  app.disable('x-powered-by');
  app.use(helmet());
  app.use(cors({ origin(origin, callback) {
    if (!origin || config.corsOrigins.includes(origin)) callback(null, true);
    else callback(new HttpError(403, 'ORIGEN_NO_PERMITIDO', 'Origen no permitido.'));
  }, methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'], allowedHeaders: ['Content-Type', 'Authorization'] }));
  if (config.nodeEnv !== 'test') app.use(morgan(':method :status :response-time ms'));
  app.use(express.json({ limit: '16kb' }));
  app.get('/health', (_req, res) => { res.json({ status: 'ok' }); });
  app.use('/auth', authRoutes(service));
  app.use('/account', accountRoutes(service));
  app.use('/admin', adminRoutes(service, users, resources, reports));
  app.use(resourceRoutes(resources, reservations.availability, loans.inventory));
  app.use('/reservations', reservationRoutes(service, reservations));
  app.use('/loans', loanRoutes(service, loans));
  app.use('/agente', agenteRoutes(service, reservations, loans));
  app.use((_req, _res, next) => { next(new HttpError(404, 'RUTA_NO_ENCONTRADA', 'La ruta no existe.')); });
  app.use(errorHandler);
  return app;
}

async function main(): Promise<void> {
  const config = loadEnv();
  const store = await JsonStore.open(config.dataDir);
  const provider = createSupabaseAuth(config);
  const service = new AuthService(store, provider);
  if (process.argv[2] === '--bootstrap-admin') {
    const { email } = emailSchema.parse({ email: process.argv[3] });
    await service.bootstrapAdmin(email);
    console.log('Primer administrador configurado en Auth y en el perfil local.');
    return;
  }
  const resources = new ResourcesService(store, service, createSupabaseStorage(config));
  const availability = new AvailabilityService(store, resources, config.timeZone);
  const reservations = new ReservationsService(store, service, availability);
  const inventory = new InventoryService(store, service, resources);
  const loans = new LoansService(store, service, inventory, config.returnDamagedToAvailable);
  const reports = new ReportsService(store, config.timeZone);
  const server = createApp(config, service, new UsersService(store, provider), resources, reservations, loans, reports).listen(config.port, '127.0.0.1', () => {
    console.log(`API SIARE: http://127.0.0.1:${config.port}`);
  });
  server.on('error', () => { console.error('No se pudo iniciar la API; revisa el puerto configurado.'); process.exitCode = 1; });
  const shutdown = () => { server.close(() => { process.exitCode = 0; }); };
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch((error: unknown) => {
    if (error instanceof HttpError) console.error(`${error.code}: ${error.message}`);
    else console.error('No se pudo iniciar SIARE. Revisa las variables de backend/.env, sus claves de Supabase y los archivos JSON.');
    process.exitCode = 1;
  });
}
