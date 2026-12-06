import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import type { TestContext } from 'node:test';
import type { AddressInfo } from 'node:net';
import type { User } from '@supabase/supabase-js';
import { loadEnv } from '../src/config/env.js';
import { createSupabaseAuth } from '../src/config/supabase.js';
import { AuthService } from '../src/services/auth.js';
import { UsersService } from '../src/services/users.js';
import { ResourcesService } from '../src/services/resources.js';
import { createSupabaseStorage, MAX_IMAGE_BYTES, validateImage } from '../src/services/storage.js';
import type { ImageStorage, ValidatedImage } from '../src/services/storage.js';
import { createApp } from '../src/index.js';
import { seed } from '../src/seed.js';
import { HttpError } from '../src/utils/http.js';
import { createCategorySchema, createResourceSchema } from '../src/validators/resources.js';
import { fixture } from './helpers.js';

const config = loadEnv({ NODE_ENV: 'test', SUPABASE_URL: 'https://storage.example.test',
  SUPABASE_ANON_KEY: 'test-public-key', SUPABASE_SERVICE_ROLE_KEY: 'test-service-key' });
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/X9sAAAAASUVORK5CYII=', 'base64');
const equipment = { nombre: 'Proyector de prueba', descripcion: 'Equipo para exposiciones', tipo: 'equipo',
  id_categoria: 'cat-proyector', ubicacion: 'Almacén', capacidad: 0, cantidad_total: 4 };
const space = { nombre: 'Sala de exposiciones', descripcion: 'Sala de reuniones', tipo: 'espacio',
  id_categoria: 'cat-salon', ubicacion: 'Edificio A', capacidad: 40, cantidad_total: 1 };
const metadata = ({ cantidad_total: _ignored, ...input }: typeof equipment) => input;

class FakeStorage implements ImageStorage {
  files = new Map<string, Buffer>();
  removed: string[] = [];
  failUpload = false;
  failRemove = false;
  async upload(id: string, image: ValidatedImage) {
    if (this.failUpload) throw new HttpError(503, 'STORAGE_NO_DISPONIBLE', 'Storage no disponible.');
    const path = `${id}/${randomUUID()}.${image.extension}`;
    this.files.set(path, image.buffer);
    return { path, url: `${config.supabaseUrl}/images/${path}` };
  }
  async remove(path: string) {
    if (this.failRemove) throw new Error('Storage no disponible');
    this.removed.push(path);
    this.files.delete(path);
  }
  managedPath(url: string, id: string) {
    const prefix = `${config.supabaseUrl}/images/`;
    const path = url.startsWith(prefix) ? url.slice(prefix.length) : '';
    return path.startsWith(`${id}/`) ? path : undefined;
  }
}

async function setup(t: TestContext) {
  const base = await fixture(t);
  await seed(base.store);
  const identities = new Map<string, User>();
  for (const role of ['administrador', 'usuario', 'agente'] as const) {
    const identity: User = { id: `auth-${role}`, email: `${role}@institucion.edu`, aud: 'authenticated',
      app_metadata: { role }, user_metadata: {}, created_at: new Date().toISOString() };
    identities.set(role, identity);
    await base.store.mutate('usuarios', (rows) => { rows.push({ id: role, auth_id: identity.id,
      nombre: 'Ana', apellidos: 'López', correo: identity.email!, matricula: role, telefono: '',
      tipo_usuario: 'administrativo', rol: role, departamento: 'Sistemas', estado: 'activo', created_at: identity.created_at }); });
  }
  const provider = { ...createSupabaseAuth(config, async () => { throw new Error('No debe acceder a la red.'); }),
    async getUser(token: string) {
      const identity = identities.get(token);
      if (!identity) throw new HttpError(401, 'SESION_INVALIDA', 'Sesión inválida.');
      return structuredClone(identity);
    },
  };
  const auth = new AuthService(base.store, provider);
  const storage = new FakeStorage();
  const resources = new ResourcesService(base.store, auth, storage);
  const app = createApp(config, auth, new UsersService(base.store, provider), resources);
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
    return { status: response.status, body: await response.json() as Record<string, any> };
  };
  const actor = await auth.authenticate('administrador');
  return { ...base, identities, storage, resources, auth, request, actor, url };
}

function form(buffer = png, type = 'image/png', name = 'imagen.png', field = 'image') {
  const data = new FormData();
  data.append(field, new Blob([new Uint8Array(buffer)], { type }), name);
  return data;
}

test('catálogo y detalle públicos muestran espacios y equipos y combinan filtros', async (t) => {
  const { request, store } = await setup(t);
  const all = await request('/resources');
  assert.equal(all.status, 200);
  assert.equal(all.body.resources.length, 6);
  assert.equal((await request('/categories')).body.categories.length, 8);
  const equipmentOnly = await request('/resources?tipo=equipo&categoria=cat-proyector&q=proyector&disponible=true');
  assert.equal(equipmentOnly.body.resources.length, 1);
  assert.equal(equipmentOnly.body.resources[0].cantidad_total, 5);
  const id = equipmentOnly.body.resources[0].id as string;
  assert.equal((await request(`/resources/${id}`)).body.resource.id, id);
  assert.equal((await request('/resources/no-existe')).status, 404);
  await store.mutate('recursos', (rows) => { rows.find((row) => row.id === id)!.estado = 'mantenimiento'; });
  assert.equal((await request('/resources?disponible=false')).body.resources.length, 1);
  assert.equal((await request('/resources?disponible=true')).body.resources.length, 5);
  assert.equal((await request('/resources?disponible=no')).status, 400);
  assert.equal((await request('/resources?tipo=otro')).status, 400);
  assert.equal((await request('/resources?q=futbol')).body.resources.length, 1);
});

test('catálogo público oculta bajas y categorías inactivas; el administrador conserva el historial', async (t) => {
  const { request, store } = await setup(t);
  const resource = store.read('recursos')[0]!;
  assert.equal((await request(`/admin/resources/${resource.id}`, 'DELETE', undefined, 'administrador')).status, 200);
  assert.equal((await request(`/resources/${resource.id}`)).status, 404);
  assert.equal((await request('/resources')).body.resources.length, 5);
  assert.equal((await request('/admin/resources', 'GET', undefined, 'administrador')).body.resources.length, 6);
  assert.equal((await request(`/admin/categories/${resource.id_categoria}`, 'DELETE', undefined, 'administrador')).status, 200);
  assert.equal((await request('/categories')).body.categories.length, 7);
  assert.equal((await request('/admin/categories', 'GET', undefined, 'administrador')).body.categories.length, 8);
  // También se ocultan recursos de datos importados cuya categoría ya esté inactiva.
  await store.mutate('recursos', (rows) => { rows[0]!.activo = true; rows[0]!.estado = 'disponible'; });
  assert.equal((await request(`/resources/${resource.id}`)).status, 404);
});

test('todas las rutas administrativas de catálogo e imágenes exigen administrador', async (t) => {
  const { request } = await setup(t);
  for (const token of [undefined, 'usuario', 'agente']) {
    for (const [method, path, body] of [['GET', '/admin/resources', undefined], ['POST', '/admin/resources', equipment],
      ['PUT', '/admin/resources/recurso', metadata(equipment)], ['DELETE', '/admin/resources/recurso', undefined],
      ['POST', '/admin/resources/recurso/image', undefined], ['GET', '/admin/categories', undefined],
      ['POST', '/admin/categories', { nombre: 'Otra', tipo: 'equipo' }],
      ['PUT', '/admin/categories/categoria', { nombre: 'Otra', tipo: 'equipo' }],
      ['DELETE', '/admin/categories/categoria', undefined]] as const) {
      assert.equal((await request(path, method, body, token)).status, token ? 403 : 401);
    }
  }
});

test('alta y edición de recursos validan categoría y mantienen las existencias fuera del CRUD administrativo', async (t) => {
  const { request, store } = await setup(t);
  const created = await request('/admin/resources', 'POST', equipment, 'administrador');
  assert.equal(created.status, 201);
  assert.equal(created.body.resource.cantidad_total, 4);
  assert.equal(created.body.resource.cantidad_disponible, 4);
  assert.equal(created.body.resource.imagen_url, null);
  const id = created.body.resource.id as string;
  const updated = await request(`/admin/resources/${id}`, 'PUT', { ...metadata(equipment), nombre: 'Proyector actualizado' }, 'administrador');
  assert.equal(updated.status, 200);
  assert.equal(updated.body.resource.nombre, 'Proyector actualizado');
  assert.equal(updated.body.resource.cantidad_disponible, 4);
  for (const extra of [{ cantidad_total: 99 }, { cantidad_disponible: 99 }, { imagen_url: 'https://ajeno.test/a.svg' }]) {
    assert.equal((await request(`/admin/resources/${id}`, 'PUT', { ...metadata(equipment), ...extra }, 'administrador')).status, 400);
  }
  assert.equal((await request('/admin/resources', 'POST', { ...equipment, id_categoria: 'cat-salon' }, 'administrador')).status, 409);
  assert.equal((await request('/admin/resources', 'POST', { ...equipment, id_categoria: 'no-existe' }, 'administrador')).status, 409);
  assert.equal((await request('/admin/resources', 'POST', { ...space, cantidad_total: 2 }, 'administrador')).status, 400);
  assert.equal((await request('/admin/resources', 'POST', { ...equipment, cantidad_total: -1 }, 'administrador')).status, 400);
  assert.equal((await request('/admin/resources', 'POST', { ...equipment, cantidad_disponible: 3 }, 'administrador')).status, 400);
  assert.equal((await request(`/admin/resources/${id}`, 'PUT', metadata(space), 'administrador')).status, 409);
  assert.equal(store.read('recursos').find((row) => row.id === id)?.cantidad_total, 4);
});

test('categorías: crear, renombrar, retirar y reactivar; no duplicar ni alterar referencias', async (t) => {
  const { request } = await setup(t);
  const created = await request('/admin/categories', 'POST', { nombre: 'Cámara', tipo: 'equipo' }, 'administrador');
  assert.equal(created.status, 201);
  const id = created.body.category.id as string;
  assert.equal((await request('/admin/categories', 'POST', { nombre: 'CAMARA', tipo: 'equipo' }, 'administrador')).status, 409);
  assert.equal((await request(`/admin/categories/${id}`, 'PUT', { nombre: 'Cámara de video', tipo: 'equipo' }, 'administrador')).status, 200);
  assert.equal((await request(`/admin/categories/${id}`, 'DELETE', undefined, 'administrador')).status, 200);
  assert.equal((await request('/admin/resources', 'POST', { ...equipment, id_categoria: id }, 'administrador')).status, 409);
  assert.equal((await request(`/admin/categories/${id}`, 'PUT', { nombre: 'Cámara de video', tipo: 'equipo', activo: true }, 'administrador')).status, 200);
  assert.equal((await request('/admin/categories/cat-proyector', 'DELETE', undefined, 'administrador')).status, 409);
  assert.equal((await request('/admin/categories/cat-proyector', 'PUT', { nombre: 'Proyector', tipo: 'espacio' }, 'administrador')).status, 409);
  assert.equal((await request('/admin/categories/no-existe', 'DELETE', undefined, 'administrador')).status, 404);
});

test('retiro y reducción de capacidad respetan reservas pendientes; el historial finalizado no impide la baja', async (t) => {
  const { request, store } = await setup(t);
  const created = await request('/admin/resources', 'POST', space, 'administrador');
  const id = created.body.resource.id as string;
  const timestamp = new Date().toISOString();
  await store.mutate('reservas', (rows) => { rows.push({ id: 'reserva', id_recurso: id, id_usuario: 'usuario',
    fecha: '2026-12-12', hora_inicio: '10:00', hora_fin: '12:00', motivo: 'Conferencia', asistentes_estimados: 30,
    estado: 'pendiente', motivo_rechazo: null, revisado_por: null, revisado_en: null, created_at: timestamp, updated_at: timestamp }); });
  assert.equal((await request(`/admin/resources/${id}`, 'DELETE', undefined, 'administrador')).status, 409);
  assert.equal((await request(`/admin/resources/${id}`, 'PUT', { ...metadata(space), estado: 'mantenimiento' }, 'administrador')).status, 409);
  assert.equal((await request(`/admin/resources/${id}`, 'PUT', { ...metadata(space), capacidad: 10 }, 'administrador')).status, 409);
  await store.mutate('reservas', (rows) => { rows[0]!.estado = 'finalizada'; });
  assert.equal((await request(`/admin/resources/${id}`, 'DELETE', undefined, 'administrador')).status, 200);
  assert.equal(store.read('reservas').length, 1);
});

test('alta de recurso y baja de categoría simultáneas no dejan referencias activas inválidas', async (t) => {
  const { resources, actor, store } = await setup(t);
  const category = await resources.createCategory(actor, createCategorySchema.parse({ nombre: 'Equipo especial', tipo: 'equipo' }));
  const results = await Promise.allSettled([
    resources.deactivateCategory(actor, category.id),
    resources.createResource(actor, createResourceSchema.parse({ ...equipment, id_categoria: category.id })),
  ]);
  assert.equal(results.filter((result) => result.status === 'fulfilled').length, 1);
  const activeCategories = new Set(store.read('categorias').filter((row) => row.activo).map((row) => row.id));
  assert.ok(store.read('recursos').filter((row) => row.activo).every((row) => activeCategories.has(row.id_categoria)));
});

test('la imagen se valida por contenido, se publica y al reemplazarla se elimina la anterior', async (t) => {
  const { request, storage, store } = await setup(t);
  const id = store.read('recursos')[0]!.id;
  const first = await request(`/admin/resources/${id}/image`, 'POST', form(), 'administrador');
  assert.equal(first.status, 200);
  assert.equal(storage.files.size, 1);
  assert.equal((await request(`/resources/${id}`)).body.resource.imagen_url, first.body.resource.imagen_url);
  const second = await request(`/admin/resources/${id}/image`, 'POST', form(png, 'image/png', '../../nombre-ajeno.svg'), 'administrador');
  assert.equal(second.status, 200);
  assert.notEqual(first.body.resource.imagen_url, second.body.resource.imagen_url);
  assert.equal(storage.files.size, 1);
  assert.equal(storage.removed.length, 1);
  assert.ok(!second.body.resource.imagen_url.includes('nombre-ajeno'));
});

test('carga rechaza SVG, formatos falsos, más de un archivo, campos ajenos y tamaño excesivo', async (t) => {
  const { request, storage, store, url } = await setup(t);
  const path = `/admin/resources/${store.read('recursos')[0]!.id}/image`;
  assert.equal((await request(path, 'POST', form(Buffer.from('<svg/>'), 'image/svg+xml'), 'administrador')).status, 415);
  assert.equal((await request(path, 'POST', form(Buffer.from('no es un PNG')), 'administrador')).status, 415);
  assert.equal((await request(path, 'POST', form(png, 'image/jpeg'), 'administrador')).status, 415);
  assert.equal((await request(path, 'POST', form(png, 'image/png', 'foto.png', 'file'), 'administrador')).status, 400);
  assert.equal((await request(path, 'POST', {}, 'administrador')).status, 400);
  const two = form(); two.append('image', new Blob([new Uint8Array(png)], { type: 'image/png' }), 'otra.png');
  assert.equal((await request(path, 'POST', two, 'administrador')).status, 400);
  const extra = form(); extra.append('rol', 'administrador');
  assert.equal((await request(path, 'POST', extra, 'administrador')).status, 400);
  assert.equal((await request(path, 'POST', form(Buffer.alloc(MAX_IMAGE_BYTES + 1)), 'administrador')).status, 413);
  const malformed = await fetch(`${url}${path}`, { method: 'POST', body: 'multipart sin boundary',
    headers: { Authorization: 'Bearer administrador', 'Content-Type': 'multipart/form-data' } });
  assert.equal(malformed.status, 400);
  await malformed.json();
  assert.equal(storage.files.size, 0);
});

test('Storage no disponible conserva la imagen; un fallo de disco elimina la recién subida', async (t) => {
  const { request, directory, storage, store } = await setup(t);
  const id = store.read('recursos')[0]!.id;
  const path = `/admin/resources/${id}/image`;
  const original = await request(path, 'POST', form(), 'administrador');
  storage.failUpload = true;
  assert.equal((await request(path, 'POST', form(), 'administrador')).status, 503);
  assert.equal(store.read('recursos')[0]?.imagen_url, original.body.resource.imagen_url);
  storage.failUpload = false;
  await rename(join(directory, 'recursos.json'), join(directory, 'recursos.backup'));
  await mkdir(join(directory, 'recursos.json'));
  assert.equal((await request(path, 'POST', form(), 'administrador')).status, 500);
  assert.equal(storage.files.size, 1);
  assert.equal(store.read('recursos')[0]?.imagen_url, original.body.resource.imagen_url);
  const preserved = JSON.parse(await readFile(join(directory, 'recursos.backup'), 'utf8')) as { imagen_url: string }[];
  assert.equal(preserved[0]?.imagen_url, original.body.resource.imagen_url);
});

test('subidas simultáneas dejan una sola imagen vigente y no eliminan imágenes ajenas', async (t) => {
  const { request, storage, store } = await setup(t);
  const id = store.read('recursos')[0]!.id;
  const other = store.read('recursos')[1]!.id;
  await request(`/admin/resources/${other}/image`, 'POST', form(), 'administrador');
  const otherUrl = store.read('recursos')[1]!.imagen_url;
  const results = await Promise.all([0, 1].map(() => request(`/admin/resources/${id}/image`, 'POST', form(), 'administrador')));
  assert.ok(results.every((result) => result.status === 200));
  assert.equal(storage.files.size, 2);
  assert.equal(store.read('recursos')[1]?.imagen_url, otherUrl);
});

test('adaptador Storage usa la clave del servidor, rutas generadas y no borra URLs de otros recursos', async () => {
  const seen: { url: string; method: string; headers: Headers; body: unknown }[] = [];
  const provider = createSupabaseStorage(config, async (input, init) => {
    const url = String(input);
    seen.push({ url, method: init?.method ?? 'GET', headers: new Headers(init?.headers), body: init?.body });
    return Response.json(init?.method === 'DELETE' ? [] : { Key: 'recursos/imagen' });
  });
  const image = await provider.upload('recurso-1', validateImage(png, 'image/png'));
  assert.match(image.path, /^recurso-1\/[0-9a-f-]{36}\.png$/);
  assert.equal(provider.managedPath(image.url, 'recurso-1'), image.path);
  assert.equal(provider.managedPath(image.url, 'otro'), undefined);
  assert.equal(provider.managedPath(image.url.replace('storage.example.test', 'ajeno.test'), 'recurso-1'), undefined);
  await provider.remove(image.path);
  await assert.rejects(provider.remove('../ajeno.png'), (error: unknown) => error instanceof HttpError && error.status === 400);
  assert.equal(seen.length, 2);
  assert.equal(seen[0]!.headers.get('Authorization'), `Bearer ${config.supabaseServiceRoleKey}`);
  assert.equal(seen[0]!.headers.get('Content-Type'), 'image/png');
  assert.equal(seen[0]!.headers.get('x-upsert'), 'false');
  assert.ok(seen[1]!.url.includes('/storage/v1/object/recursos'));
  assert.deepEqual(JSON.parse(String(seen[1]!.body)), { prefixes: [image.path] });
});
