import assert from 'node:assert/strict';
import express from 'express';
import type { Express } from 'express';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { readFile, rename } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import type { TestContext } from 'node:test';
import type { User } from '@supabase/supabase-js';
import type { AuthProvider, AuthSession } from '../src/config/supabase.js';
import { createSupabaseAuth } from '../src/config/supabase.js';
import { loadEnv } from '../src/config/env.js';
import type { AppRole, Usuario } from '../src/types/domain.js';
import type { RegisterInput } from '../src/validators/auth.js';
import { registerSchema } from '../src/validators/auth.js';
import { AuthService, resolveRole } from '../src/services/auth.js';
import { UsersService } from '../src/services/users.js';
import { ResourcesService } from '../src/services/resources.js';
import { AvailabilityService } from '../src/services/availability.js';
import { ReservationsService } from '../src/services/reservations.js';
import { InventoryService } from '../src/services/inventory.js';
import { LoansService } from '../src/services/loans.js';
import { ReportsService } from '../src/services/reports.js';
import { createSupabaseStorage } from '../src/services/storage.js';
import { createApp } from '../src/index.js';
import { requireAuth } from '../src/middleware/auth.js';
import { requireRole } from '../src/middleware/requireRole.js';
import { errorHandler } from '../src/middleware/errorHandler.js';
import { HttpError } from '../src/utils/http.js';
import { fixture } from './helpers.js';
import { JsonStore, StoreRecoveryError } from '../src/data/store.js';

const config = loadEnv({ NODE_ENV: 'test', SUPABASE_URL: 'https://auth.example.test',
  SUPABASE_ANON_KEY: 'test-public-key', SUPABASE_SERVICE_ROLE_KEY: 'test-service-key' });
const registration = { email: 'ana@institucion.edu', password: 'Prueba123!', nombre: 'Ana', apellidos: 'López',
  matricula: '20260001', tipo_usuario: 'alumno', departamento: 'Ingeniería' };

function identity(id: string, role: unknown = 'usuario'): User {
  return { id, email: `${id}@institucion.edu`, aud: 'authenticated', app_metadata: { role },
    user_metadata: { nombre: 'Ana', apellidos: 'López', tipo_usuario: 'alumno' }, created_at: new Date().toISOString() };
}
function profile(user: User, role: AppRole = 'usuario'): Usuario {
  return { id: `perfil-${user.id}`, auth_id: user.id, nombre: 'Ana', apellidos: 'López', correo: user.email!,
    matricula: user.id, telefono: '', tipo_usuario: 'alumno', rol: role, departamento: 'Ingeniería',
    estado: 'activo', created_at: new Date().toISOString() };
}

class FakeAuth implements AuthProvider {
  users = new Map<string, User>();
  sessions = new Map<string, string>();
  deleted: string[] = [];
  signedOut: string[] = [];
  failConfirmation = false;
  failDelete = false;
  passwordChanges: string[] = [];
  add(user: User) { this.users.set(user.id, structuredClone(user)); return user; }
  session(user: User): AuthSession {
    const access_token = `token-${user.id}`;
    this.sessions.set(access_token, user.id);
    return { user: structuredClone(user), access_token, refresh_token: `refresh-${user.id}`, expires_in: 3600 };
  }
  async createUser(input: RegisterInput, role: AppRole = 'usuario') {
    if ([...this.users.values()].some((user) => user.email === input.email)) throw new HttpError(409, 'CUENTA_EXISTENTE', 'Cuenta existente.');
    return this.add({ ...identity(`nuevo-${this.users.size}`, role), email: input.email });
  }
  async getUserById(id: string) {
    const user = this.users.get(id);
    if (!user) throw new HttpError(404, 'CUENTA_NO_ENCONTRADA', 'La cuenta no existe en Auth.');
    return structuredClone(user);
  }
  async deleteUser(id: string) {
    if (this.failDelete) throw new Error('Auth no disponible');
    this.deleted.push(id); this.users.delete(id);
  }
  async sendConfirmation(_email: string) { if (this.failConfirmation) throw new HttpError(503, 'AUTH_NO_DISPONIBLE', 'Temporalmente no disponible.'); }
  async signIn(email: string, password: string) {
    const user = [...this.users.values()].find((entry) => entry.email === email);
    if (!user || password !== 'Prueba123!') throw new HttpError(401, 'CREDENCIALES_INVALIDAS', 'Credenciales inválidas.');
    return this.session(user);
  }
  async getUser(token: string) {
    const user = this.users.get(this.sessions.get(token) ?? '');
    if (!user) throw new HttpError(401, 'SESION_INVALIDA', 'Token inválido o vencido.');
    return structuredClone(user);
  }
  async refresh(token: string) {
    const user = [...this.users.values()].find((entry) => token === `refresh-${entry.id}`);
    if (!user) throw new HttpError(401, 'SESION_INVALIDA', 'Sesión inválida.');
    return this.session(user);
  }
  async signOut(token: string) { this.signedOut.push(token); }
  async forgotPassword(_email: string) {}
  async resetPassword(accessToken: string, refreshToken: string, _password: string, expectedUserId: string) {
    const user = await this.getUser(accessToken);
    if (user.id !== expectedUserId || refreshToken !== `refresh-${user.id}`) throw new HttpError(401, 'SESION_INVALIDA', 'Sesión inválida.');
    this.passwordChanges.push(user.id);
  }
  async findUserByEmail(email: string) { return structuredClone([...this.users.values()].find((user) => user.email === email)); }
  async setRole(id: string, role: AppRole, metadata: Record<string, unknown>) { this.users.get(id)!.app_metadata = { ...metadata, role }; }
}

async function listen(t: TestContext, app: Express) {
  const server: Server = await new Promise((resolve) => {
    const instance = app.listen(0, '127.0.0.1', () => resolve(instance));
  });
  t.after(() => new Promise<void>((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
    server.closeAllConnections();
  }));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return async (path: string, method = 'GET', body?: unknown, token?: string,
    options: { headers?: Record<string, string>; raw?: string } = {}) => {
    const headers: Record<string, string> = { 'Content-Type': 'application/json', ...options.headers };
    if (token) headers.Authorization = `Bearer ${token}`;
    const response = await fetch(`${base}${path}`, { method, headers,
      ...(options.raw !== undefined ? { body: options.raw } : body === undefined ? {} : { body: JSON.stringify(body) }) });
    return { status: response.status, headers: response.headers, body: await response.json() as Record<string, any> };
  };
}

async function setup(t: TestContext) {
  const base = await fixture(t);
  const provider = new FakeAuth();
  const service = new AuthService(base.store, provider);
  const users = new UsersService(base.store, provider);
  const resources = new ResourcesService(base.store, service, createSupabaseStorage(config,
    async () => { throw new Error('Esta prueba no debe llamar a Storage.'); }));
  const availability = new AvailabilityService(base.store, resources, config.timeZone);
  const inventory = new InventoryService(base.store, service, resources);
  const request = await listen(t, createApp(config, { auth: service, users, resources,
    reservations: new ReservationsService(base.store, service, availability),
    loans: new LoansService(base.store, service, inventory), reports: new ReportsService(base.store, config.timeZone) }, () => base.store.isHealthy()));
  return { ...base, provider, service, users, request };
}

test('registro crea perfil sin contraseña y obliga a confirmar correo; no permite elegir rol', async (t) => {
  const { request, store, directory, provider } = await setup(t);
  const created = await request('/auth/register', 'POST', registration);
  assert.equal(created.status, 201);
  assert.equal(created.body.user.role, 'usuario');
  assert.equal(created.body.user.tipo_usuario, 'alumno');
  assert.equal(created.body.session, null);
  assert.equal(created.body.requires_email_confirmation, true);
  assert.equal(created.body.confirmation_sent, true);
  assert.equal(store.read('usuarios')[0]?.correo, registration.email);
  const saved = await readFile(join(directory, 'usuarios.json'), 'utf8');
  assert.ok(!saved.includes(registration.password));
  assert.ok(!saved.includes('access_token'));
  const audit = store.read('auditoria');
  assert.equal(audit.filter((row) => row.accion === 'usuario_registrado' && row.id_entidad === created.body.user.id).length, 1);
  assert.ok(!JSON.stringify(audit).includes(registration.password));
  for (const extra of [{ rol: 'administrador' }, { role: 'agente' }, { app_metadata: { role: 'administrador' } }]) {
    assert.equal((await request('/auth/register', 'POST', { ...registration, ...extra })).status, 400);
  }
  assert.equal(provider.users.size, 1);
});

test('registro compensa la identidad creada si no se puede guardar el perfil', async (t) => {
  const { service, provider, directory, store } = await setup(t);
  const path = join(directory, 'usuarios.json');
  await rename(path, join(directory, 'usuarios.backup'));
  // Un directorio en el destino impide el rename final.
  const { mkdir } = await import('node:fs/promises');
  await mkdir(path);
  await assert.rejects(service.register(registerSchema.parse(registration)), StoreRecoveryError);
  assert.equal(provider.deleted.length, 1);
  assert.equal(provider.users.size, 0);
  assert.throws(() => store.read('usuarios'), StoreRecoveryError);
  await rename(path, join(directory, 'destino-bloqueado'));
  const recovered = await JsonStore.open(directory);
  assert.equal(recovered.read('usuarios').length, 0);
  assert.equal(recovered.read('auditoria').length, 0);
});

test('matrícula duplicada no crea otro perfil y revierte solo la identidad nueva', async (t) => {
  const { request, provider, store } = await setup(t);
  assert.equal((await request('/auth/register', 'POST', registration)).status, 201);
  assert.equal((await request('/auth/register', 'POST', { ...registration, email: 'otra@institucion.edu' })).status, 409);
  assert.equal(store.read('usuarios').length, 1);
  assert.equal(provider.users.size, 1);
  assert.deepEqual(provider.deleted, ['nuevo-1']);
});

test('un fallo al enviar confirmación conserva la cuenta creada y permite reenviar', async (t) => {
  const { request, provider, store } = await setup(t);
  provider.failConfirmation = true;
  const created = await request('/auth/register', 'POST', registration);
  assert.equal(created.status, 201);
  assert.equal(created.body.confirmation_sent, false);
  assert.equal(store.read('usuarios').length, 1);
  provider.failConfirmation = false;
  assert.equal((await request('/auth/resend-confirmation', 'POST', { email: registration.email })).status, 200);
});

test('login, refresh y me devuelven el rol de Auth aunque el JSON diga administrador', async (t) => {
  const { request, provider, store } = await setup(t);
  const user = provider.add(identity('ana'));
  await store.mutate('usuarios', (rows) => { rows.push(profile(user, 'administrador')); });
  const login = await request('/auth/login', 'POST', { email: user.email, password: 'Prueba123!' });
  assert.equal(login.status, 200);
  assert.equal(login.body.user.role, 'usuario');
  assert.equal(login.headers.get('cache-control'), 'no-store');
  const token = login.body.session.access_token as string;
  const me = await request('/auth/me', 'GET', undefined, token);
  assert.equal(me.status, 200);
  assert.equal(me.body.user.id, 'perfil-ana');
  assert.equal(me.body.user.role, 'usuario');
  assert.equal((await request('/auth/refresh', 'POST', { refresh_token: 'refresh-ana' })).status, 200);
  assert.equal((await request('/auth/login', 'POST', { email: user.email, password: 'incorrecta' })).status, 401);
  assert.equal((await request('/auth/refresh', 'POST', { refresh_token: 'invalido' })).status, 401);
  assert.deepEqual(store.read('auditoria').map((row) => row.accion), ['sesion_iniciada', 'sesion_renovada']);
});

test('no acepta tokens inválidos ni cuentas sin perfil; una baja bloquea sesiones ya abiertas', async (t) => {
  const { request, provider, store } = await setup(t);
  assert.equal((await request('/auth/me')).status, 401);
  assert.equal((await request('/auth/me', 'GET', undefined, 'falso')).status, 401);
  const user = provider.add(identity('ana'));
  const token = provider.session(user).access_token;
  assert.equal((await request('/auth/me', 'GET', undefined, token)).status, 403);
  await store.mutate('usuarios', (rows) => { rows.push(profile(user)); });
  assert.equal((await request('/auth/me', 'GET', undefined, token)).status, 200);
  await store.mutate('usuarios', (rows) => { rows[0]!.estado = 'inactivo'; });
  assert.equal((await request('/auth/me', 'GET', undefined, token)).status, 403);
  assert.equal((await request('/auth/login', 'POST', { email: user.email, password: 'Prueba123!' })).status, 403);
  assert.equal((await request('/auth/refresh', 'POST', { refresh_token: 'refresh-ana' })).status, 403);
});

test('perfil edita solo nombre, teléfono y departamento; no permite autoasignar privilegios', async (t) => {
  const { request, provider, store } = await setup(t);
  const user = provider.add(identity('ana'));
  await store.mutate('usuarios', (rows) => { rows.push(profile(user)); });
  const token = provider.session(user).access_token;
  const changed = await request('/account/profile', 'PATCH', { nombre: 'Ana María', telefono: '12345678', departamento: 'Sistemas' }, token);
  assert.equal(changed.status, 200);
  assert.equal(changed.body.profile.nombre, 'Ana María');
  assert.equal((await request('/account/profile', 'GET', undefined, token)).body.profile.departamento, 'Sistemas');
  for (const body of [{ rol: 'administrador' }, { estado: 'activo' }, { tipo_usuario: 'directivo' },
    { id: 'otra' }, { auth_id: 'otro' }, { correo: 'otro@institucion.edu' }, {}]) {
    assert.equal((await request('/account/profile', 'PATCH', body, token)).status, 400);
  }
  assert.equal(store.read('usuarios')[0]?.rol, 'usuario');
  const trail = store.read('auditoria').filter((row) => row.accion === 'perfil_actualizado');
  assert.equal(trail.length, 1);
  const detail = trail[0]?.detalle as unknown as Record<string, unknown>;
  assert.deepEqual(detail.campos, ['nombre', 'telefono', 'departamento']);
  assert.ok(!JSON.stringify(trail).includes('Ana María'));
  assert.ok(!JSON.stringify(trail).includes('12345678'));
});

test('guards separan roles: administrador no hereda operaciones de agente y admiten varios roles', async (t) => {
  const { store } = await fixture(t);
  const provider = new FakeAuth();
  const service = new AuthService(store, provider);
  const app = express();
  app.get('/sin-sesion', requireRole('agente'), (_req, res) => { res.sendStatus(200); });
  app.use(requireAuth(service));
  for (const [route, roles] of [['/operacion', ['agente']], ['/administracion', ['administrador']],
    ['/compartido', ['usuario', 'agente']]] as const) {
    app.get(route, requireRole(...roles), (_req, res) => { res.json({ permitido: true }); });
  }
  app.use(errorHandler);
  const request = await listen(t, app);
  assert.equal((await request('/sin-sesion')).status, 401);
  for (const role of ['usuario', 'agente', 'administrador', 'desconocido'] as const) {
    const user = provider.add(identity(role, role));
    await store.mutate('usuarios', (rows) => { rows.push(profile(user)); });
    const token = provider.session(user).access_token;
    assert.equal((await request('/operacion', 'GET', undefined, token)).status, role === 'agente' ? 200 : 403);
    assert.equal((await request('/administracion', 'GET', undefined, token)).status, role === 'administrador' ? 200 : 403);
    assert.equal((await request('/compartido', 'GET', undefined, token)).status, role === 'administrador' ? 403 : 200);
  }
  assert.equal(resolveRole(undefined), 'usuario');
  assert.equal(resolveRole('admin'), 'usuario');
});

test('logout bloquea el token presentado y solicita revocar las sesiones en Auth', async (t) => {
  const { request, provider, store } = await setup(t);
  const user = provider.add(identity('ana'));
  await store.mutate('usuarios', (rows) => { rows.push(profile(user)); });
  const token = provider.session(user).access_token;
  assert.equal((await request('/auth/logout', 'POST', {}, token)).status, 200);
  assert.deepEqual(provider.signedOut, [token]);
  assert.equal(store.read('auditoria').filter((row) => row.accion === 'sesion_cerrada').length, 1);
  assert.ok(!JSON.stringify(store.read('auditoria')).includes(token));
  assert.equal((await request('/auth/me', 'GET', undefined, token)).status, 401);
});

test('recuperación no enumera correos y reset requiere una sesión válida del mismo usuario', async (t) => {
  const { request, provider, store } = await setup(t);
  const user = provider.add(identity('ana'));
  await store.mutate('usuarios', (rows) => { rows.push(profile(user)); });
  const known = await request('/auth/forgot-password', 'POST', { email: user.email });
  const unknown = await request('/auth/forgot-password', 'POST', { email: 'nadie@institucion.edu' });
  assert.equal(known.status, 200);
  assert.deepEqual(known.body, unknown.body);
  assert.equal((await request('/auth/reset-password', 'POST', { password: 'Nueva123!' })).status, 400);
  assert.equal((await request('/auth/reset-password', 'POST', {
    access_token: 'falso', refresh_token: 'falso', password: 'Nueva123!',
  })).status, 401);
  const token = provider.session(user).access_token;
  assert.equal((await request('/auth/reset-password', 'POST', {
    access_token: token, refresh_token: 'refresh-otro', password: 'Nueva123!',
  })).status, 401);
  assert.equal(provider.passwordChanges.length, 0);
  assert.equal((await request('/auth/reset-password', 'POST', {
    access_token: token, refresh_token: 'refresh-ana', password: 'Nueva123!',
  })).status, 200);
  assert.deepEqual(provider.passwordChanges, ['ana']);
  assert.equal(store.read('auditoria').filter((row) => row.accion === 'password_actualizada').length, 1);
  assert.ok(!JSON.stringify(store.read('auditoria')).includes('Nueva123!'));
  assert.equal((await request('/auth/me', 'GET', undefined, token)).status, 401);
});

test('login no bloquea usuarios por intentos compartidos y JSON inválido no filtra el cuerpo', async (t) => {
  const { request, provider, store } = await setup(t);
  for (let attempt = 0; attempt < 12; attempt++) {
    assert.equal((await request('/auth/login', 'POST', { email: 'nadie@institucion.edu', password: 'invalida' })).status, 401);
  }
  for (const id of ['primero', 'segundo']) {
    const user = provider.add(identity(id));
    await store.mutate('usuarios', (rows) => { rows.push(profile(user)); });
    assert.equal((await request('/auth/login', 'POST', { email: user.email, password: 'Prueba123!' })).status, 200);
  }
  const invalid = await request('/auth/register', 'POST', { ...registration, email: 'no-es-correo' });
  assert.equal(invalid.status, 400);
  assert.ok(!JSON.stringify(invalid.body).includes(registration.password));
  assert.equal((await request('/no-existe')).status, 404);
});

test('bootstrap configura solo el primer administrador en Auth y en JSON', async (t) => {
  const { provider, store, service } = await setup(t);
  const first = provider.add(identity('primero'));
  const second = provider.add(identity('segundo'));
  await service.bootstrapAdmin(first.email!);
  assert.equal(store.read('usuarios')[0]?.rol, 'administrador');
  assert.equal(provider.users.get(first.id)?.app_metadata.role, 'administrador');
  await assert.rejects(service.bootstrapAdmin(second.email!), /Ya existe/);
  assert.equal(provider.users.get(second.id)?.app_metadata.role, 'usuario');
});

test('bootstrap revierte el rol de Auth si falla el guardado JSON', async (t) => {
  const { provider, service, directory, store } = await setup(t);
  const user = provider.add(identity('primero'));
  const path = join(directory, 'usuarios.json');
  await rename(path, join(directory, 'usuarios.backup'));
  const { mkdir } = await import('node:fs/promises');
  await mkdir(path);
  await assert.rejects(service.bootstrapAdmin(user.email!), StoreRecoveryError);
  assert.equal(provider.users.get(user.id)?.app_metadata.role, 'usuario');
  assert.throws(() => store.read('usuarios'), StoreRecoveryError);
  await rename(path, join(directory, 'destino-bloqueado'));
  assert.equal((await JsonStore.open(directory)).read('usuarios').length, 0);
});

test('adaptador Supabase verifica tokens con Auth y aísla las sesiones entre peticiones', async () => {
  const targetId = '40000000-0000-4000-8000-000000000001';
  const seen: { path: string; authorization: string; body: Record<string, unknown> }[] = [];
  const fetcher: typeof fetch = async (input, init) => {
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
    const authorization = new Headers(init?.headers).get('Authorization') ?? '';
    const body = init?.body ? JSON.parse(String(init.body)) as Record<string, unknown> : {};
    seen.push({ path: url.pathname, authorization, body });
    if (url.pathname.endsWith('/token')) {
      const user = identity(String(body.email).split('@')[0]!);
      return Response.json({ user, access_token: `access-${user.id}`, refresh_token: `refresh-${user.id}`, expires_in: 3600, token_type: 'bearer' });
    }
    if (url.pathname.endsWith('/user')) {
      if (authorization === 'Bearer invalid') return Response.json({ code: 'bad_jwt', msg: 'Invalid JWT' }, { status: 401 });
      return Response.json(identity(authorization.replace('Bearer access-', '')));
    }
    if (url.pathname.endsWith('/admin/users')) return Response.json({ user: identity('nuevo') });
    if (url.pathname.includes('/admin/users/')) return Response.json({ user: {
      ...identity(targetId, 'agente'), app_metadata: { role: 'agente', provider: 'email' },
    } });
    return Response.json({});
  };
  const provider = createSupabaseAuth(config, fetcher);
  const [ana, luis] = await Promise.all([provider.signIn('ana@institucion.edu', 'Prueba123!'), provider.signIn('luis@institucion.edu', 'Prueba123!')]);
  assert.equal(ana.user.id, 'ana');
  assert.equal(luis.user.id, 'luis');
  assert.equal((await provider.getUser(ana.access_token)).id, 'ana');
  assert.equal((await provider.getUser(luis.access_token)).id, 'luis');
  await assert.rejects(provider.getUser('invalid'), (error: unknown) => error instanceof HttpError && error.status === 401);
  await provider.createUser(registerSchema.parse(registration));
  const create = seen.find((entry) => entry.path.endsWith('/admin/users'))!;
  assert.equal(create.authorization, `Bearer ${config.supabaseServiceRoleKey}`);
  assert.deepEqual(create.body.app_metadata, { role: 'usuario' });
  assert.equal(create.body.email_confirm, false);
  const target = await provider.getUserById(targetId);
  assert.equal(target.app_metadata.role, 'agente');
  await provider.setRole(target.id, 'administrador', target.app_metadata);
  const change = seen.find((entry) => entry.path.endsWith(`/admin/users/${targetId}`) && 'app_metadata' in entry.body)!;
  assert.equal(change.authorization, `Bearer ${config.supabaseServiceRoleKey}`);
  assert.deepEqual(change.body.app_metadata, { role: 'administrador', provider: 'email' });
  for (const call of seen.filter((entry) => entry.path.endsWith('/token'))) {
    assert.equal(call.authorization, `Bearer ${config.supabaseAnonKey}`);
  }
});

test('configuración rechaza claves faltantes y CORS abierto sin mostrar secretos', () => {
  assert.throws(() => loadEnv({ SUPABASE_ANON_KEY: 'un-secreto-que-no-debe-salir' }), (error: unknown) =>
    error instanceof Error && error.message.includes('SUPABASE_URL') && !error.message.includes('un-secreto-que-no-debe-salir'));
  assert.throws(() => loadEnv({ SUPABASE_URL: config.supabaseUrl, SUPABASE_ANON_KEY: 'public',
    SUPABASE_SERVICE_ROLE_KEY: 'private', CORS_ORIGIN: '*' }), /CORS_ORIGIN/);
});

test('CORS restringe orígenes, limita cuerpos JSON y mantiene cabeceras de seguridad', async (t) => {
  const { request } = await setup(t);
  const health = await request('/health', 'GET', undefined, undefined, { headers: { Origin: 'http://localhost:4173' } });
  assert.equal(health.status, 200);
  assert.equal(health.headers.get('access-control-allow-origin'), 'http://localhost:4173');
  assert.equal(health.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(health.headers.get('x-powered-by'), null);
  const foreign = await request('/auth/me', 'GET', undefined, undefined, { headers: { Origin: 'https://ajeno.example' } });
  assert.equal(foreign.status, 403);
  assert.equal(foreign.headers.get('access-control-allow-origin'), null);
  const malformed = await request('/auth/login', 'POST', undefined, undefined, { raw: '{"password":"secreto"' });
  assert.equal(malformed.status, 400);
  assert.ok(!JSON.stringify(malformed.body).includes('secreto'));
  assert.equal((await request('/auth/login', 'POST', { password: 'x'.repeat(20000) })).status, 413);
});

test('recuperación oculta rechazos del proveedor que revelarían si existe una cuenta', async (t) => {
  const { service, provider } = await setup(t);
  provider.forgotPassword = async () => { throw new HttpError(404, 'NO_EXISTE', 'No existe la cuenta.'); };
  provider.sendConfirmation = async () => { throw new HttpError(409, 'YA_CONFIRMADO', 'Cuenta confirmada.'); };
  await assert.doesNotReject(service.forgotPassword('nadie@institucion.edu'));
  await assert.doesNotReject(service.resendConfirmation('ana@institucion.edu'));
  provider.forgotPassword = async () => { throw new HttpError(429, 'LIMITE_SOLICITUDES', 'Espera.'); };
  await assert.rejects(service.forgotPassword('ana@institucion.edu'), (error: unknown) => error instanceof HttpError && error.status === 429);
});

async function adminSetup(t: TestContext) {
  const base = await setup(t);
  const admin = base.provider.add(identity('admin', 'administrador'));
  await base.store.mutate('usuarios', (rows) => { rows.push(profile(admin, 'administrador')); });
  const token = base.provider.session(admin).access_token;
  return { ...base, admin, token };
}

test('gestión de usuarios rechaza visitantes, solicitantes y agentes en todas sus rutas', async (t) => {
  const { provider, store, request } = await adminSetup(t);
  for (const role of ['visitante', 'usuario', 'agente'] as const) {
    let token: string | undefined;
    if (role !== 'visitante') {
      const user = provider.add(identity(role, role));
      await store.mutate('usuarios', (rows) => { rows.push(profile(user, role)); });
      token = provider.session(user).access_token;
    }
    for (const [method, path, body] of [['GET', '/admin/users', undefined],
      ['POST', '/admin/users', registration], ['PATCH', '/admin/users/perfil-admin', { rol: 'usuario' }],
      ['DELETE', '/admin/users/perfil-admin', undefined]] as const) {
      assert.equal((await request(path, method, body, token)).status, role === 'visitante' ? 401 : 403);
    }
  }
});

test('listado combina filtros y busca por nombre, correo, matrícula y departamento sin distinguir acentos', async (t) => {
  const { provider, store, request, token } = await adminSetup(t);
  const user = provider.add(identity('docente', 'agente'));
  await store.mutate('usuarios', (rows) => { rows.push({ ...profile(user, 'agente'),
    nombre: 'María', matricula: 'DOC-15', tipo_usuario: 'docente', departamento: 'Investigación', estado: 'inactivo' }); });
  const all = await request('/admin/users', 'GET', undefined, token);
  assert.equal(all.status, 200);
  assert.equal(all.body.users.length, 2);
  assert.equal(all.headers.get('cache-control'), 'no-store');
  const filtered = await request('/admin/users?rol=agente&tipo_usuario=docente&estado=inactivo&q=maria', 'GET', undefined, token);
  assert.equal(filtered.body.users.length, 1);
  assert.equal(filtered.body.users[0].matricula, 'DOC-15');
  for (const q of ['docente%40institucion.edu', 'DOC-15', 'investigacion']) {
    assert.equal((await request(`/admin/users?q=${q}`, 'GET', undefined, token)).body.users.length, 1);
  }
  assert.equal((await request('/admin/users?rol=&estado=&tipo_usuario=', 'GET', undefined, token)).body.users.length, 2);
  assert.equal((await request('/admin/users?rol=superadmin', 'GET', undefined, token)).status, 400);
  assert.equal((await request('/admin/users?estado=activo&estado=inactivo', 'GET', undefined, token)).status, 400);
});

test('alta administrativa crea cada rol y tipo institucional en Auth y JSON sin guardar contraseñas', async (t) => {
  const { provider, store, directory, request, token } = await adminSetup(t);
  for (const [index, rol] of ['usuario', 'agente', 'administrador'].entries()) {
    const created = await request('/admin/users', 'POST', { ...registration,
      email: `cuenta${index}@institucion.edu`, matricula: `MAT-${index}`, rol, tipo_usuario: 'directivo' }, token);
    assert.equal(created.status, 201);
    assert.equal(created.body.user.rol, rol);
    assert.equal(created.body.user.tipo_usuario, 'directivo');
    assert.equal(created.body.requires_email_confirmation, true);
    assert.equal(provider.users.get(created.body.user.auth_id)?.app_metadata.role, rol);
    const events = store.read('auditoria').filter((row) => row.accion === 'usuario_creado' && row.id_entidad === created.body.user.id);
    assert.equal(events.length, 1);
    assert.equal((events[0]?.detalle as unknown as Record<string, unknown>).rol, rol);
  }
  assert.equal(store.read('usuarios').length, 4);
  assert.ok(!(await readFile(join(directory, 'usuarios.json'), 'utf8')).includes(registration.password));
  const originalSize = provider.users.size;
  assert.equal((await request('/admin/users', 'POST', { ...registration, matricula: 'MAT-0' }, token)).status, 409);
  assert.equal((await request('/admin/users', 'POST', { ...registration, email: 'cuenta0@institucion.edu' }, token)).status, 409);
  assert.equal(provider.users.size, originalSize);
  assert.equal((await request('/admin/users', 'POST', { ...registration, rol: 'superadmin' }, token)).status, 400);
  assert.equal((await request('/admin/users', 'POST', { ...registration, estado: 'inactivo' }, token)).status, 400);
});

test('edición cambia rol en Auth conservando metadatos y actualiza permisos de sesiones abiertas', async (t) => {
  const { provider, store, request, token } = await adminSetup(t);
  const user = provider.add({ ...identity('ana'), app_metadata: { role: 'usuario', provider: 'email', otro: 'conservar' } });
  await store.mutate('usuarios', (rows) => { rows.push(profile(user)); });
  const userToken = provider.session(user).access_token;
  const promoted = await request('/admin/users/perfil-ana', 'PATCH', {
    rol: 'administrador', tipo_usuario: 'administrativo', departamento: 'Dirección',
  }, token);
  assert.equal(promoted.status, 200);
  assert.equal(promoted.body.user.rol, 'administrador');
  assert.equal(promoted.body.user.tipo_usuario, 'administrativo');
  assert.deepEqual(provider.users.get(user.id)?.app_metadata, { role: 'administrador', provider: 'email', otro: 'conservar' });
  assert.equal((await request('/admin/users', 'GET', undefined, userToken)).status, 200);
  const demoted = await request('/admin/users/perfil-ana', 'PATCH', { rol: 'agente' }, token);
  assert.equal(demoted.status, 200);
  assert.equal((await request('/auth/me', 'GET', undefined, userToken)).body.user.role, 'agente');
  assert.equal((await request('/admin/users', 'GET', undefined, userToken)).status, 403);
  for (const body of [{ email: 'otro@institucion.edu' }, { auth_id: 'otro' }, { password: 'Otra123!' }, {}]) {
    assert.equal((await request('/admin/users/perfil-ana', 'PATCH', body, token)).status, 400);
  }
  assert.equal((await request('/admin/users/no-existe', 'PATCH', { estado: 'inactivo' }, token)).status, 404);
});

test('baja lógica conserva la cuenta y bloquea login, refresh y tokens abiertos; se puede reactivar', async (t) => {
  const { provider, store, request, token } = await adminSetup(t);
  const user = provider.add(identity('ana'));
  await store.mutate('usuarios', (rows) => { rows.push(profile(user)); });
  const userToken = provider.session(user).access_token;
  for (let attempt = 0; attempt < 2; attempt++) {
    const removed = await request('/admin/users/perfil-ana', 'DELETE', undefined, token);
    assert.equal(removed.status, 200);
    assert.equal(removed.body.user.estado, 'inactivo');
  }
  assert.equal(store.read('usuarios').length, 2);
  assert.equal(provider.users.has(user.id), true);
  assert.equal(provider.deleted.length, 0);
  assert.equal(store.read('auditoria').filter((row) => row.accion === 'usuario_desactivado' && row.id_entidad === 'perfil-ana').length, 1);
  assert.equal((await request('/auth/me', 'GET', undefined, userToken)).status, 403);
  assert.equal((await request('/auth/login', 'POST', { email: user.email, password: 'Prueba123!' })).status, 403);
  assert.equal((await request('/auth/refresh', 'POST', { refresh_token: 'refresh-ana' })).status, 403);
  assert.equal((await request('/admin/users/perfil-ana', 'PATCH', { estado: 'activo' }, token)).status, 200);
  assert.equal((await request('/auth/login', 'POST', { email: user.email, password: 'Prueba123!' })).status, 200);
});

test('protección del último administrador aplica a baja, desactivación y cambio de rol', async (t) => {
  const { provider, request, token } = await adminSetup(t);
  assert.equal((await request('/admin/users/perfil-admin', 'DELETE', undefined, token)).status, 409);
  for (const body of [{ rol: 'usuario' }, { estado: 'inactivo' }, { rol: 'agente', estado: 'inactivo' }]) {
    const result = await request('/admin/users/perfil-admin', 'PATCH', body, token);
    assert.equal(result.status, 409);
    assert.equal(result.body.error.code, 'ULTIMO_ADMINISTRADOR');
  }
  assert.equal(provider.users.get('admin')?.app_metadata.role, 'administrador');
});

test('altas simultáneas con la misma matrícula solo crean una cuenta y un perfil', async (t) => {
  const { provider, store, request, token } = await adminSetup(t);
  const results = await Promise.all([0, 1].map((index) => request('/admin/users', 'POST', {
    ...registration, email: `nueva${index}@institucion.edu`, rol: 'agente',
  }, token)));
  assert.deepEqual(results.map((result) => result.status).sort(), [201, 409]);
  assert.equal(store.read('usuarios').length, 2);
  assert.equal(provider.users.size, 2);
});

test('la cola vuelve a verificar al administrador si perdió su rol mientras esperaba', async (t) => {
  const { provider, store, service, users, token } = await adminSetup(t);
  const second = provider.add(identity('segundo', 'administrador'));
  await store.mutate('usuarios', (rows) => { rows.push(profile(second, 'administrador')); });
  const actor = await service.authenticate(token);
  const removedActor = await service.authenticate(provider.session(second).access_token);
  // Ambos contextos eran válidos antes de entrar a la cola.
  const results = await Promise.allSettled([
    users.update(actor, 'perfil-segundo', { rol: 'usuario' }),
    users.update(removedActor, 'perfil-admin', { departamento: 'No debe guardarse' }),
  ]);
  assert.equal(results[0]?.status, 'fulfilled');
  assert.equal(results[1]?.status, 'rejected');
  assert.equal(store.read('usuarios').find((row) => row.id === 'perfil-admin')?.departamento, 'Ingeniería');
});

test('alta administrativa compensa Auth si falla el disco', async (t) => {
  const { provider, directory, request, store, token } = await adminSetup(t);
  await rename(join(directory, 'usuarios.json'), join(directory, 'usuarios.backup'));
  const { mkdir } = await import('node:fs/promises');
  await mkdir(join(directory, 'usuarios.json'));
  const result = await request('/admin/users', 'POST', { ...registration, rol: 'agente' }, token);
  assert.equal(result.status, 503);
  assert.deepEqual(provider.deleted, ['nuevo-1']);
  assert.equal(provider.users.size, 1);
  assert.throws(() => store.read('usuarios'), StoreRecoveryError);
  await rename(join(directory, 'usuarios.json'), join(directory, 'destino-bloqueado'));
  const recovered = await JsonStore.open(directory);
  assert.equal(recovered.read('usuarios').length, 1);
  assert.equal(recovered.read('auditoria').length, 0);
});

test('un fallo de disco revierte el rol remoto antes de liberar la cola a otra escritura', async (t) => {
  const { provider, directory, store, service, users, token } = await adminSetup(t);
  const user = provider.add(identity('ana'));
  await store.mutate('usuarios', (rows) => { rows.push(profile(user)); });
  await rename(join(directory, 'usuarios.json'), join(directory, 'usuarios.backup'));
  const { mkdir } = await import('node:fs/promises');
  await mkdir(join(directory, 'usuarios.json'));
  const actor = await service.authenticate(token);
  let release!: () => void;
  let rollbackStarted!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  const started = new Promise<void>((resolve) => { rollbackStarted = resolve; });
  const original = provider.setRole.bind(provider);
  provider.setRole = async (id, role, metadata) => {
    if (role === 'usuario') { rollbackStarted(); await gate; }
    await original(id, role, metadata);
  };
  let queuedRan = false;
  const change = assert.rejects(users.update(actor, 'perfil-ana', { rol: 'agente' }), StoreRecoveryError);
  let queuedSettled = false;
  const queued = assert.rejects(store.mutate('auditoria', () => {
    queuedRan = true;
    assert.equal(provider.users.get(user.id)?.app_metadata.role, 'usuario');
  }), StoreRecoveryError).then(() => { queuedSettled = true; });
  await started;
  assert.equal(queuedRan, false);
  assert.equal(queuedSettled, false);
  release();
  await Promise.all([change, queued]);
  assert.equal(queuedRan, false);
  assert.equal(provider.users.get(user.id)?.app_metadata.role, 'usuario');
  await rename(join(directory, 'usuarios.json'), join(directory, 'destino-bloqueado'));
  const recovered = await JsonStore.open(directory);
  assert.equal(recovered.read('usuarios').find((row) => row.auth_id === user.id)?.rol, 'usuario');
  assert.equal(recovered.read('auditoria').length, 0);
});

test('si Auth rechaza un cambio no se modifica el JSON y una compensación fallida se informa', async (t) => {
  const { provider, store, request, token } = await adminSetup(t);
  const user = provider.add(identity('ana'));
  await store.mutate('usuarios', (rows) => { rows.push(profile(user)); });
  const original = provider.setRole.bind(provider);
  provider.setRole = async (id, role, metadata) => {
    if (role === 'agente') throw new HttpError(503, 'AUTH_NO_DISPONIBLE', 'Temporalmente no disponible.');
    await original(id, role, metadata);
  };
  assert.equal((await request('/admin/users/perfil-ana', 'PATCH', { rol: 'agente', departamento: 'No guardar' }, token)).status, 503);
  assert.equal(store.read('usuarios').find((row) => row.auth_id === user.id)?.departamento, 'Ingeniería');
  provider.setRole = async () => { throw new Error('Auth no disponible'); };
  const failed = await request('/admin/users/perfil-ana', 'PATCH', { rol: 'agente' }, token);
  assert.equal(failed.status, 503);
  assert.equal(failed.body.error.code, 'COMPENSACION_PENDIENTE');
});

test('dos administradores que intentan quitarse su propio rol a la vez conservan uno activo', async (t) => {
  const { provider, store, service, users, token } = await adminSetup(t);
  const second = provider.add(identity('segundo', 'administrador'));
  await store.mutate('usuarios', (rows) => { rows.push(profile(second, 'administrador')); });
  const firstActor = await service.authenticate(token);
  const secondActor = await service.authenticate(provider.session(second).access_token);
  const results = await Promise.allSettled([
    users.update(firstActor, firstActor.profile.id, { rol: 'usuario' }),
    users.update(secondActor, secondActor.profile.id, { rol: 'usuario' }),
  ]);
  assert.equal(results.filter((result) => result.status === 'fulfilled').length, 1);
  assert.equal(store.read('usuarios').filter((row) => row.rol === 'administrador' && row.estado === 'activo').length, 1);
});
