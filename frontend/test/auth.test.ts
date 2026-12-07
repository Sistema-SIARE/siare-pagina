import assert from 'node:assert/strict';
import { createServer, type IncomingHttpHeaders } from 'node:http';
import { test, type TestContext } from 'node:test';
import { AuthSession, SESSION_KEY } from '../src/services/auth.js';
import { ApiError, createApiClient } from '../src/services/api.js';
import { ROLE_HOME, type AuthUser, type Role } from '../src/types/index.js';

const now = 1800000000000;
const tokens = { access_token: 'access-original', refresh_token: 'refresh-original', expires_at: now / 1000 + 3600 };
const user: AuthUser = { id: 'institutional-user', email: 'persona@example.test', role: 'usuario', tipo_usuario: 'docente' };
const response = (role: Role = 'usuario', suffix = 'new') => ({
  user: { ...user, role }, session: { ...tokens, access_token: `access-${suffix}`, refresh_token: `refresh-${suffix}`, expires_in: 3600 },
});

interface Request { path: string; method: string; headers: IncomingHttpHeaders; body: unknown }
interface Reply { status?: number; body?: unknown }
type Handler = (request: Request) => Reply | Promise<Reply>;

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
}

async function setup(t: TestContext, handler: Handler, saved?: unknown, blockedStorage = false) {
  const requests: Request[] = [];
  const values = new Map<string, string>();
  if (saved) values.set(SESSION_KEY, JSON.stringify(saved));
  const storage = {
    getItem(key: string) { if (blockedStorage) throw new Error('Storage blocked'); return values.get(key) ?? null; },
    setItem(key: string, value: string) { if (blockedStorage) throw new Error('Storage blocked'); values.set(key, value); },
    removeItem(key: string) { if (blockedStorage) throw new Error('Storage blocked'); values.delete(key); },
  };
  const server = createServer(async (req, res) => {
    try {
      const chunks: Buffer[] = [];
      for await (const chunk of req) chunks.push(Buffer.from(chunk));
      const raw = Buffer.concat(chunks).toString();
      const request = { path: req.url ?? '', method: req.method ?? '', headers: req.headers, body: raw ? JSON.parse(raw) as unknown : undefined };
      requests.push(request);
      const reply = await handler(request);
      res.writeHead(reply.status ?? 200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(reply.body ?? {}));
    } catch { res.writeHead(500).end(); }
  });
  await new Promise<void>((resolve) => { server.listen(0, '127.0.0.1', resolve); });
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('HTTP test server unavailable');
  const client = createApiClient(`http://127.0.0.1:${address.port}`);
  client.defaults.proxy = false;
  const session = new AuthSession(client, () => storage, () => now);
  t.after(async () => {
    session.dispose();
    server.closeAllConnections();
    await new Promise<void>((resolve) => { server.close(() => { resolve(); }); });
  });
  return { session, client, values, requests };
}

const failure = (status: number, code = 'SESION_INVALIDA') => ({ status, body: { error: { code, message: 'Mensaje del servidor.', details: {} } } });

test('visitante sin tokens no consulta Auth ni requiere backend', async (t) => {
  const { session, requests } = await setup(t, () => failure(500));
  await session.start();
  assert.equal(session.getSnapshot().status, 'anonymous');
  assert.deepEqual(requests, []);
});

test('restaura con Bearer y toma rol/tipo de la API, ignorando el perfil adulterado del navegador', async (t) => {
  const { session, requests } = await setup(t, () => ({ body: { user } }), { ...tokens, user: { ...user, role: 'administrador' } });
  await session.start();
  assert.deepEqual(session.getSnapshot().user, user);
  assert.equal(requests[0]?.path, '/auth/me');
  assert.equal(requests[0]?.headers.authorization, 'Bearer access-original');
  assert.equal(ROLE_HOME[session.getSnapshot().user!.role], '/espacios');
});

test('reconoce los tres roles y sus destinos sin usar el tipo institucional como permiso', async (t) => {
  for (const role of ['usuario', 'agente', 'administrador'] as const) {
    const { session } = await setup(t, () => ({ body: { user: { ...user, role, tipo_usuario: 'administrativo' } } }), tokens);
    await session.start();
    assert.equal(session.getSnapshot().user?.role, role);
    assert.equal(ROLE_HOME[role], role === 'usuario' ? '/espacios' : role === 'agente' ? '/agente' : '/admin');
  }
});

test('descarta JSON corrupto y tokens incompletos sin enviar credenciales a la API', async (t) => {
  for (const raw of ['{invalid', JSON.stringify({ access_token: 'x', user: { role: 'administrador' } })]) {
    const { session, values, requests } = await setup(t, () => failure(500));
    values.set(SESSION_KEY, raw);
    await session.start();
    assert.equal(session.getSnapshot().status, 'anonymous');
    assert.equal(values.has(SESSION_KEY), false);
    assert.equal(requests.length, 0);
  }
});

test('sesión vencida se renueva una vez ante llamadas simultáneas y persiste solo tokens', async (t) => {
  const { session, values, requests } = await setup(t, () => ({ body: response('agente') }), { ...tokens, expires_at: now / 1000 - 1 });
  await Promise.all([session.start(), session.start(), session.revalidate(), session.refresh()]);
  assert.equal(requests.length, 1);
  assert.equal(requests[0]?.path, '/auth/refresh');
  assert.deepEqual(requests[0]?.body, { refresh_token: 'refresh-original' });
  assert.equal(requests[0]?.headers.authorization, undefined);
  assert.equal(session.getSnapshot().user?.role, 'agente');
  assert.deepEqual(JSON.parse(values.get(SESSION_KEY)!), { access_token: 'access-new', refresh_token: 'refresh-new', expires_at: tokens.expires_at });
});

test('401 durante restauración o petición autenticada borra sesión y no crea un bucle de renovación', async (t) => {
  for (const initial401 of [true, false]) {
    const { session, client, values, requests } = await setup(t, (req) => req.path === '/auth/me' && !initial401 ? { body: { user } } : failure(401), tokens);
    await session.start();
    if (!initial401) await assert.rejects(client.get('/private'), (error: unknown) => error instanceof ApiError && error.status === 401);
    assert.equal(session.getSnapshot().status, 'anonymous');
    assert.equal(values.has(SESSION_KEY), false);
    assert.equal(requests.some(req => req.path === '/auth/refresh'), false);
  }
});

test('403 de permisos conserva la sesión; una cuenta inactiva o sin perfil la elimina', async (t) => {
  for (const code of ['SIN_PERMISOS', 'CUENTA_INACTIVA', 'PERFIL_NO_REGISTRADO']) {
    const { session, client, values } = await setup(t, (req) => req.path === '/auth/me' ? { body: { user } } : failure(403, code), tokens);
    await session.start();
    await assert.rejects(client.get('/private'));
    assert.equal(session.getSnapshot().status, code === 'SIN_PERMISOS' ? 'authenticated' : 'anonymous');
    assert.equal(values.has(SESSION_KEY), code === 'SIN_PERMISOS');
  }
});

test('renovación rechazada limpia los tokens y termina sin nuevos intentos', async (t) => {
  const { session, values, requests } = await setup(t, () => failure(401), { ...tokens, expires_at: now / 1000 - 1 });
  await session.start();
  assert.equal(session.getSnapshot().status, 'anonymous');
  assert.equal(values.has(SESSION_KEY), false);
  assert.equal(requests.length, 1);
});

test('fallo temporal bloquea el acceso sin perder tokens y permite verificar nuevamente', async (t) => {
  let available = false;
  const { session, values } = await setup(t, () => available ? { body: { user } } : failure(503, 'AUTH_NO_DISPONIBLE'), tokens);
  await session.start();
  assert.equal(session.getSnapshot().status, 'error');
  assert.equal(session.getSnapshot().user, null);
  assert.equal(values.has(SESSION_KEY), true);
  available = true;
  await session.revalidate();
  assert.equal(session.getSnapshot().status, 'authenticated');
});

test('respuesta con rol desconocido o forma inválida nunca habilita rutas privadas', async (t) => {
  for (const role of ['superadmin', ['administrador'], null]) {
    const { session } = await setup(t, () => ({ body: { user: { ...user, role } } }), tokens);
    await session.start();
    assert.equal(session.getSnapshot().status, 'error');
    assert.equal(session.getSnapshot().user, null);
  }
});

test('login usa el contrato HTTP y no persiste correo, contraseña ni permisos', async (t) => {
  const { session, requests, values } = await setup(t, () => ({ body: response('administrador') }));
  const logged = await session.login('persona@example.test', 'password-test-only');
  assert.equal(logged.role, 'administrador');
  assert.deepEqual(requests[0]?.body, { email: 'persona@example.test', password: 'password-test-only' });
  assert.equal(requests[0]?.headers.authorization, undefined);
  const stored = values.get(SESSION_KEY)!;
  assert.equal(/password|example|administrador/.test(stored), false);
});

test('logout mientras llega un login no permite que la respuesta tardía restaure la sesión', async (t) => {
  const arrived = deferred<void>();
  const reply = deferred<Reply>();
  const { session, values } = await setup(t, () => { arrived.resolve(); return reply.promise; });
  const login = session.login(user.email, 'test-password');
  const rejected = assert.rejects(login, (error: unknown) => error instanceof ApiError && error.code === 'OPERACION_CANCELADA');
  await arrived.promise;
  await session.logout();
  reply.resolve({ body: response('administrador') });
  await rejected;
  assert.equal(session.getSnapshot().status, 'anonymous');
  assert.equal(values.has(SESSION_KEY), false);
});

test('un 401 tardío de una sesión anterior no cierra una cuenta iniciada después', async (t) => {
  const arrived = deferred<void>();
  const oldReply = deferred<Reply>();
  const { session, client } = await setup(t, (req) => {
    if (req.path === '/auth/me') return { body: { user } };
    if (req.path === '/private') { arrived.resolve(); return oldReply.promise; }
    return { body: response('agente') };
  }, tokens);
  await session.start();
  const oldRequest = assert.rejects(client.get('/private'));
  await arrived.promise;
  await session.login(user.email, 'new-password');
  oldReply.resolve(failure(401));
  await oldRequest;
  assert.equal(session.getSnapshot().status, 'authenticated');
  assert.equal(session.getSnapshot().user?.role, 'agente');
});

test('logout durante renovación invalida la respuesta tardía y envía el Bearer anterior al servidor', async (t) => {
  const arrived = deferred<void>();
  const late = deferred<Reply>();
  const { session, requests, values } = await setup(t, (req) => {
    if (req.path === '/auth/me') return { body: { user } };
    if (req.path === '/auth/refresh') { arrived.resolve(); return late.promise; }
    return {};
  }, tokens);
  await session.start();
  const refreshing = assert.rejects(session.refresh());
  await arrived.promise;
  await session.logout();
  late.resolve({ body: response('administrador') });
  await refreshing;
  assert.equal(session.getSnapshot().status, 'anonymous');
  assert.equal(values.has(SESSION_KEY), false);
  assert.equal(requests.find(req => req.path === '/auth/logout')?.headers.authorization, 'Bearer access-original');
});

test('logout sin conexión cierra localmente y comunica que la revocación remota no se confirmó', async (t) => {
  const { session, values } = await setup(t, req => req.path === '/auth/me' ? { body: { user } } : failure(503), tokens);
  await session.start();
  await session.logout();
  assert.equal(session.getSnapshot().status, 'anonymous');
  assert.equal(values.has(SESSION_KEY), false);
  assert.match(session.getSnapshot().message!, /No pudimos confirmar/);
});

test('sin almacenamiento disponible funciona en memoria y no falla la aplicación', async (t) => {
  const { session, values } = await setup(t, () => ({ body: response() }), undefined, true);
  await session.start();
  assert.equal(session.getSnapshot().status, 'anonymous');
  await session.login(user.email, 'test-password');
  assert.equal(session.getSnapshot().status, 'authenticated');
  assert.equal(values.size, 0);
});

test('montar, desmontar y montar en StrictMode no repite la restauración', async (t) => {
  const { session, requests } = await setup(t, () => ({ body: { user } }), tokens);
  const pending = session.start();
  session.stop();
  await session.start();
  await pending;
  assert.equal(requests.length, 1);
  assert.equal(session.getSnapshot().status, 'authenticated');
});

test('renueva automáticamente antes del vencimiento mientras el proveedor está activo', async (t) => {
  const { session, requests } = await setup(t, req => req.path === '/auth/me' ? { body: { user } } : { body: response('agente') },
    { ...tokens, expires_at: now / 1000 + 31 });
  t.mock.timers.enable({ apis: ['setTimeout'] });
  await session.start();
  const renewed = deferred<void>();
  const unsubscribe = session.subscribe(() => { if (session.getSnapshot().user?.role === 'agente') renewed.resolve(); });
  t.after(unsubscribe);
  t.mock.timers.tick(1000);
  await renewed.promise;
  assert.equal(requests.filter(req => req.path === '/auth/refresh').length, 1);
  assert.equal(session.getSnapshot().status, 'authenticated');
});

test('rechaza una respuesta de login incompleta sin guardar una sesión parcial', async (t) => {
  const { session, values } = await setup(t, () => ({ body: { user, session: { access_token: 'partial', expires_in: 3600 } } }));
  await assert.rejects(session.login(user.email, 'test-password'), (error: unknown) => error instanceof ApiError && error.status === 502);
  assert.equal(session.getSnapshot().status, 'anonymous');
  assert.equal(values.has(SESSION_KEY), false);
});
