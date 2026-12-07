import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { TestContext } from 'node:test';
import { JsonStore } from '../src/data/store.js';
import type { User } from '@supabase/supabase-js';
import type { AddressInfo } from 'node:net';
import { loadEnv } from '../src/config/env.js';
import { createSupabaseAuth } from '../src/config/supabase.js';
import { AuthService } from '../src/services/auth.js';
import { UsersService } from '../src/services/users.js';
import { ResourcesService } from '../src/services/resources.js';
import { AvailabilityService } from '../src/services/availability.js';
import { ReservationsService } from '../src/services/reservations.js';
import { InventoryService } from '../src/services/inventory.js';
import { LoansService } from '../src/services/loans.js';
import { ReportsService } from '../src/services/reports.js';
import { createSupabaseStorage } from '../src/services/storage.js';
import type { ImageStorage } from '../src/services/storage.js';
import { createApp } from '../src/index.js';
import { seed } from '../src/seed.js';
import { HttpError } from '../src/utils/http.js';

export async function fixture(t: TestContext) {
  const directory = await mkdtemp(join(tmpdir(), 'siare-backend-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const store = await JsonStore.open(directory);
  return { directory, store };
}

export const testApiConfig = loadEnv({ NODE_ENV: 'test', SUPABASE_URL: 'https://storage.example.test',
  SUPABASE_ANON_KEY: 'test-public-key', SUPABASE_SERVICE_ROLE_KEY: 'test-service-key' });

export async function apiFixture(t: TestContext, options: { storage?: ImageStorage; now?: () => Date;
  timeZone?: string; returnDamagedToAvailable?: boolean } = {}) {
  const base = await fixture(t);
  await seed(base.store);
  const config = { ...testApiConfig, timeZone: options.timeZone ?? testApiConfig.timeZone };
  const identities = new Map<string, User>();
  for (const name of ['administrador', 'usuario', 'agente', 'usuario-2'] as const) {
    const role = name === 'usuario-2' ? 'usuario' : name;
    const identity: User = { id: `auth-${name}`, email: `${name}@institucion.edu`, aud: 'authenticated',
      app_metadata: { role }, user_metadata: {}, created_at: new Date().toISOString() };
    identities.set(name, identity);
    await base.store.mutate('usuarios', (rows) => { rows.push({ id: name, auth_id: identity.id,
      nombre: 'Ana', apellidos: 'López', correo: identity.email!, matricula: name, telefono: '',
      tipo_usuario: 'administrativo', rol: role, departamento: 'Sistemas', estado: 'activo', created_at: identity.created_at }); });
  }
  const noNetwork: typeof fetch = async () => { throw new Error('Esta prueba no debe acceder a la red.'); };
  const provider = { ...createSupabaseAuth(config, noNetwork), async getUser(token: string) {
    const identity = identities.get(token);
    if (!identity) throw new HttpError(401, 'SESION_INVALIDA', 'Sesión inválida.');
    return structuredClone(identity);
  } };
  const auth = new AuthService(base.store, provider);
  const resources = new ResourcesService(base.store, auth, options.storage ?? createSupabaseStorage(config, noNetwork));
  const availability = new AvailabilityService(base.store, resources, config.timeZone, options.now);
  const reservations = new ReservationsService(base.store, auth, availability);
  const inventory = new InventoryService(base.store, auth, resources, availability.now);
  const loans = new LoansService(base.store, auth, inventory, options.returnDamagedToAvailable ?? config.returnDamagedToAvailable);
  const reports = new ReportsService(base.store, config.timeZone, availability.now);
  const services = { auth, users: new UsersService(base.store, provider), resources, reservations, loans, reports };
  const app = createApp(config, services, () => base.store.isHealthy());
  const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
    const instance = app.listen(0, '127.0.0.1', () => resolve(instance));
  });
  t.after(() => new Promise<void>((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve()); server.closeAllConnections();
  }));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const request = async (path: string, method = 'GET', body?: unknown, token?: string) => {
    const headers: Record<string, string> = {};
    if (token) headers.Authorization = `Bearer ${token}`;
    if (!(body instanceof FormData)) headers['Content-Type'] = 'application/json';
    const response = await fetch(`${url}${path}`, { method, headers, ...(body === undefined ? {} : {
      body: body instanceof FormData ? body : JSON.stringify(body),
    }) });
    return { status: response.status, headers: response.headers, body: await response.json() as Record<string, any> };
  };
  return { ...base, identities, config, auth, resources, availability, reservations, inventory, loans, reports, services, request,
    actor: await auth.authenticate('administrador'), url };
}
