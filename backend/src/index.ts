import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { AppConfig } from './config/env.js';
import { ConfigurationError, loadEnv } from './config/env.js';
import { createSupabaseAuth } from './config/supabase.js';
import { JsonStore, StoreError, StoreRecoveryError } from './data/store.js';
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

export interface AppServices {
  auth: AuthService;
  users: UsersService;
  resources: ResourcesService;
  reservations: ReservationsService;
  loans: LoansService;
  reports: ReportsService;
}

export function createApp(config: AppConfig, services: AppServices, isReady: () => boolean = () => true) {
  const { auth: service, users, resources, reservations, loans, reports } = services;
  const app = express();
  app.disable('x-powered-by');
  app.use(helmet());
  app.use(cors({ origin(origin, callback) {
    if (!origin || config.corsOrigins.includes(origin)) callback(null, true);
    else callback(new HttpError(403, 'ORIGEN_NO_PERMITIDO', 'Origen no permitido.'));
  }, methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'], allowedHeaders: ['Content-Type', 'Authorization'] }));
  if (config.nodeEnv !== 'test') app.use(morgan(':method :status :response-time ms'));
  app.get('/health', (_req, res) => {
    const ready = isReady();
    res.setHeader('Cache-Control', 'no-store');
    res.status(ready ? 200 : 503).json({ status: ready ? 'ok' : 'unavailable' });
  });
  app.use((_req, res, next) => {
    if (!isReady()) {
      res.setHeader('Cache-Control', 'no-store');
      return next(new HttpError(503, 'SERVICIO_NO_DISPONIBLE', 'La API está cerrando o necesita recuperar su persistencia.'));
    }
    next();
  });
  app.use(express.json({ limit: '16kb' }));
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

export async function startApi(config: AppConfig, store: JsonStore, services: AppServices) {
  let closing = false;
  const server = createApp(config, services, () => !closing && store.isHealthy()).listen(config.port, config.host);
  await new Promise<void>((resolve, reject) => {
    const onError = (error: Error) => { server.off('listening', onListen); reject(error); };
    const onListen = () => { server.off('error', onError); resolve(); };
    server.once('error', onError);
    server.once('listening', onListen);
  });
  let closeTask: Promise<void> | undefined;
  return { server, close(): Promise<void> {
    if (closeTask) return closeTask;
    closing = true;
    closeTask = new Promise<void>((resolve, reject) => {
      server.close((error) => {
        if (error) reject(error);
        else void store.drain().then(resolve, reject);
      });
      server.closeIdleConnections();
    });
    return closeTask;
  } };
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
  const runtime = await startApi(config, store, { auth: service, users: new UsersService(store, provider), resources, reservations, loans, reports });
  const host = config.host.includes(':') ? `[${config.host}]` : config.host;
  console.log(`API SIARE: http://${host}:${config.port}`);
  runtime.server.on('error', () => { console.error('Se produjo un error del servidor HTTP.'); process.exitCode = 1; });
  let stopping = false;
  const shutdown = () => {
    if (stopping) return;
    stopping = true;
    const deadline = setTimeout(() => {
      console.error('El cierre está tardando más de lo previsto; se cerrarán las conexiones HTTP pendientes.');
      runtime.server.closeAllConnections();
      process.exitCode = 1;
    }, 20000);
    deadline.unref();
    void runtime.close().then(() => { clearTimeout(deadline); process.exitCode ??= 0; }, () => {
      clearTimeout(deadline); console.error('No se pudo completar el cierre de la API.'); process.exitCode = 1;
    });
  };
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch((error: unknown) => {
    if (error instanceof HttpError) console.error(`${error.code}: ${error.message}`);
    else if (error instanceof ConfigurationError || error instanceof StoreError || error instanceof StoreRecoveryError) console.error(error.message);
    else if (error instanceof Error && 'code' in error && error.code === 'EADDRINUSE') console.error('El puerto de la API está ocupado. Revisa HOST y PORT.');
    else console.error('No se pudo iniciar SIARE. Revisa las variables de backend/.env, sus claves de Supabase y los archivos JSON.');
    process.exitCode = 1;
  });
}
