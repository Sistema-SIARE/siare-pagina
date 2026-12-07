import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, readFile, rename } from 'node:fs/promises';
import { createServer } from 'node:net';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { test } from 'node:test';
import type { TestContext } from 'node:test';
import { startApi } from '../src/index.js';
import { ConfigurationError, loadEnv } from '../src/config/env.js';
import { JsonStore, StoreRecoveryError } from '../src/data/store.js';
import { apiFixture, fixture, testApiConfig } from './helpers.js';
import { seed } from '../src/seed.js';

test('HOST es local por defecto y la configuración inválida informa campos sin revelar valores', () => {
  const env = { SUPABASE_URL: testApiConfig.supabaseUrl, SUPABASE_ANON_KEY: 'CLAVE_PUBLICA_QA', SUPABASE_SERVICE_ROLE_KEY: 'CLAVE_SERVIDOR_QA' };
  assert.equal(loadEnv(env).host, '127.0.0.1');
  assert.equal(loadEnv({ ...env, HOST: '0.0.0.0' }).host, '0.0.0.0');
  assert.equal(loadEnv({ ...env, HOST: '::1' }).host, '::1');
  for (const extra of [{ HOST: 'nombre-invalido' }, { PORT: '0' }, { PORT: '99999' }]) {
    assert.throws(() => loadEnv({ ...env, ...extra }), (error: unknown) => error instanceof ConfigurationError &&
      !error.message.includes('CLAVE_PUBLICA_QA') && !error.message.includes('CLAVE_SERVIDOR_QA'));
  }
  for (const url of ['', 'no-es-una-url', 'file:///dato-privado']) {
    assert.throws(() => loadEnv({ ...env, SUPABASE_URL: url }), (error: unknown) =>
      error instanceof ConfigurationError && error.message.includes('SUPABASE_URL') && !error.message.includes('dato-privado'));
  }
});

test('el servidor real escucha, informa salud y conserva cambios al cerrar y reabrir', async (t) => {
  const base = await apiFixture(t);
  const runtime = await startApi({ ...base.config, port: 0 }, base.store, base.services);
  t.after(() => runtime.close());
  const address = runtime.server.address() as AddressInfo;
  const url = `http://127.0.0.1:${address.port}`;
  const health = await fetch(`${url}/health`);
  assert.equal(health.status, 200);
  assert.equal(health.headers.get('cache-control'), 'no-store');
  const created = await fetch(`${url}/admin/categories`, { method: 'POST', headers: {
    Authorization: 'Bearer administrador', 'Content-Type': 'application/json',
  }, body: JSON.stringify({ nombre: 'Categoría persistente', tipo: 'equipo' }) });
  assert.equal(created.status, 201);
  await created.json();
  await runtime.close();
  await runtime.close(); // El cierre es idempotente.
  const reopened = await JsonStore.open(base.directory);
  assert.ok(reopened.read('categorias').some((row) => row.nombre === 'Categoría persistente'));
});

test('el cierre espera escrituras pendientes en lugar de abandonar la cola', async (t) => {
  const base = await apiFixture(t);
  const runtime = await startApi({ ...base.config, port: 0 }, base.store, base.services);
  let release!: () => void, started!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  const entered = new Promise<void>((resolve) => { started = resolve; });
  const operation = base.store.mutate('categorias', async (rows) => {
    started(); await gate;
    rows.push({ id: 'cierre', nombre: 'Escritura al cerrar', tipo: 'equipo', activo: true });
  });
  await entered;
  let closed = false;
  const closing = runtime.close().then(() => { closed = true; });
  try {
    await delay(10);
    assert.equal(closed, false);
  } finally {
    release();
    await Promise.all([operation, closing]);
  }
  const stored = JSON.parse(await readFile(join(base.directory, 'categorias.json'), 'utf8')) as { id: string }[];
  assert.ok(stored.some((row) => row.id === 'cierre'));
});

test('health responde 503 si la persistencia requiere recuperación', async (t) => {
  const base = await apiFixture(t);
  await rename(join(base.directory, 'recursos.json'), join(base.directory, 'recursos.backup'));
  await mkdir(join(base.directory, 'recursos.json'));
  await assert.rejects(base.store.transaction(['categorias', 'recursos'], (draft) => {
    draft.categorias[0]!.nombre = 'No publicar'; draft.recursos[0]!.nombre = 'No publicar';
  }), StoreRecoveryError);
  const health = await base.request('/health');
  assert.equal(health.status, 503);
  assert.equal(health.body.status, 'unavailable');
  assert.equal((await base.request('/resources')).status, 503);
});

async function unusedPort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  const port = (server.address() as AddressInfo).port;
  await new Promise<void>((resolve, reject) => { server.close((error) => error ? reject(error) : resolve()); });
  return port;
}

function launch(env: NodeJS.ProcessEnv) {
  const entry = fileURLToPath(new URL('../src/index.js', import.meta.url));
  const child = spawn(process.execPath, [entry], { env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  let output = '';
  child.stdout.on('data', (data: Buffer) => { output += data.toString(); });
  child.stderr.on('data', (data: Buffer) => { output += data.toString(); });
  const exited = new Promise<number | null>((resolve, reject) => { child.once('error', reject); child.once('close', resolve); });
  return { child, exited, output: () => output };
}

test('entrada compilada arranca con datos persistidos y rechaza credenciales ausentes sin publicarlas', { timeout: 15000 }, async (t: TestContext) => {
  const { directory, store } = await fixture(t);
  await seed(store);
  const port = await unusedPort();
  const env: NodeJS.ProcessEnv = { ...process.env, NODE_ENV: 'production', HOST: '127.0.0.1', PORT: String(port),
    DATA_DIR: directory, TIME_ZONE: 'America/Mazatlan', FRONTEND_URL: 'http://localhost:4173', CORS_ORIGIN: 'http://localhost:4173',
    SUPABASE_URL: 'https://qa.example.invalid', SUPABASE_ANON_KEY: 'CLAVE_PUBLICA_QA', SUPABASE_SERVICE_ROLE_KEY: 'CLAVE_SERVIDOR_QA' };
  const runtime = launch(env);
  try {
    const deadline = Date.now() + 8000;
    let ready = false;
    while (Date.now() < deadline && runtime.child.exitCode === null) {
      try {
        const response = await fetch(`http://127.0.0.1:${port}/health`, { signal: AbortSignal.timeout(500) });
        if (response.ok) { await response.json(); ready = true; break; }
      } catch { /* El proceso todavía está iniciando. */ }
      await delay(25);
    }
    assert.equal(ready, true, 'La API compilada debe iniciar sin acceder a Auth para health o catálogo.');
    const catalog = await fetch(`http://127.0.0.1:${port}/resources`);
    assert.equal(((await catalog.json()) as { resources: unknown[] }).resources.length, 6);
    assert.ok(!runtime.output().includes('CLAVE_SERVIDOR_QA'));
  } finally {
    if (runtime.child.exitCode === null) runtime.child.kill();
    await runtime.exited;
  }
  const invalid = launch({ ...env, SUPABASE_URL: '' });
  assert.equal(await invalid.exited, 1);
  assert.ok(invalid.output().includes('SUPABASE_URL'));
  assert.ok(!invalid.output().includes('CLAVE_SERVIDOR_QA'));
});
