import assert from 'node:assert/strict';
import { mkdir, readFile, readdir, rename } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import type { TestContext } from 'node:test';
import { apiFixture } from './helpers.js';
import { JsonStore } from '../src/data/store.js';
import { HttpError } from '../src/utils/http.js';

async function setup(t: TestContext, damaged = false) {
  let current = '2030-01-10T15:00:00.000Z';
  const base = await apiFixture(t, { now: () => new Date(current), returnDamagedToAvailable: damaged });
  const equipment = base.store.read('recursos').filter((resource) => resource.tipo === 'equipo');
  const first = equipment[0]!, second = equipment[1]!;
  const input = { motivo: 'Exposición de proyectos', fecha_salida: current, fecha_devolucion_esperada: '2030-01-10T18:00:00.000Z',
    items: [{ id_recurso: first.id, cantidad: 2 }] };
  const authorization = { receptor_nombre: 'Ana López', receptor_matricula: 'MAT-001', receptor_correo: 'ana@institucion.edu',
    fecha_salida: input.fecha_salida, fecha_devolucion_esperada: input.fecha_devolucion_esperada };
  const create = (body = input, token = 'usuario') => base.request('/loans', 'POST', body, token);
  const authorize = (id: string, body = authorization) => base.request(`/agente/loans/${id}/authorize`, 'PATCH', body, 'agente');
  const deliver = (id: string) => base.request(`/agente/loans/${id}/deliver`, 'PATCH', {}, 'agente');
  return { ...base, first, second, input, authorization, create, authorize, deliver, setNow: (value: string) => { current = value; } };
}

test('solicitud queda pendiente, no descuenta inventario y solo aparece en el historial propio', async (t) => {
  const { create, request, first, store } = await setup(t);
  const created = await create();
  assert.equal(created.status, 201);
  assert.equal(created.body.loan.estado, 'pendiente');
  assert.equal(created.body.loan.id_usuario, 'usuario');
  assert.equal(store.read('recursos').find((row) => row.id === first.id)?.cantidad_disponible, 5);
  assert.equal((await request('/loans/mine', 'GET', undefined, 'usuario')).body.loans.length, 1);
  assert.equal((await request('/loans/mine', 'GET', undefined, 'usuario-2')).body.loans.length, 0);
  const id = created.body.loan.id as string;
  assert.equal((await request(`/loans/${id}`, 'GET', undefined, 'usuario-2')).status, 403);
  for (const role of ['usuario', 'agente', 'administrador']) assert.equal((await request(`/loans/${id}`, 'GET', undefined, role)).status, 200);
});

test('validación rechaza duplicados, cantidades inválidas, fechas pasadas, identidades y estados falsificados', async (t) => {
  const { create, input, first, store, request } = await setup(t);
  for (const body of [{ ...input, items: [] }, { ...input, items: [...input.items, ...input.items] },
    { ...input, items: [{ id_recurso: first.id, cantidad: 0 }] }, { ...input, items: [{ id_recurso: first.id, cantidad: 1.5 }] },
    { ...input, fecha_salida: '2029-01-01T00:00:00Z' }, { ...input, fecha_devolucion_esperada: input.fecha_salida },
    { ...input, fecha_salida: '2030-01-10T15:00:00' }, { ...input, id_usuario: 'usuario-2' }, { ...input, estado: 'autorizado' }]) {
    assert.equal((await request('/loans', 'POST', body, 'usuario')).status, 400);
  }
  const space = store.read('recursos').find((row) => row.tipo === 'espacio')!;
  assert.equal((await create({ ...input, items: [{ id_recurso: space.id, cantidad: 1 }] })).status, 400);
  assert.equal((await request('/loans', 'POST', input)).status, 401);
  assert.equal(store.read('prestamos').length, 0);
});

test('pendientes solapadas consumen disponibilidad proyectada y solicitudes simultáneas no sobreasignan', async (t) => {
  const { create, input, first, store } = await setup(t);
  const results = await Promise.all(Array.from({ length: 6 }, (_, index) => create(input, index % 2 ? 'usuario' : 'usuario-2')));
  assert.equal(results.filter((result) => result.status === 201).length, 2);
  assert.equal(results.filter((result) => result.status === 409).length, 4);
  assert.equal(store.read('prestamos').length, 2);
  assert.equal(store.read('recursos').find((row) => row.id === first.id)?.cantidad_disponible, 5);
});

test('intervalos contiguos no se suman: una solicitud larga se valida contra el pico real', async (t) => {
  const { create, input, first, request } = await setup(t);
  await create({ ...input, fecha_devolucion_esperada: '2030-01-10T16:00:00Z' });
  await create({ ...input, fecha_salida: '2030-01-10T16:00:00Z' });
  assert.equal((await create({ ...input, items: [{ id_recurso: first.id, cantidad: 3 }] })).status, 201);
  const availability = await request(`/resources/${first.id}/availability?desde=${encodeURIComponent(input.fecha_salida)}&hasta=${encodeURIComponent(input.fecha_devolucion_esperada)}`);
  assert.equal(availability.body.cantidad_disponible, 5);
  assert.equal(availability.body.cantidad_proyectada, 0);
});

test('autorización descuenta una sola vez, guarda receptor y no cuenta dos veces equipo ya autorizado', async (t) => {
  const { create, authorize, input, first, request, store, directory } = await setup(t);
  const firstLoan = (await create()).body.loan.id as string;
  const secondLoan = (await create({ ...input, items: [{ id_recurso: first.id, cantidad: 3 }] }, 'usuario-2')).body.loan.id as string;
  assert.equal((await authorize(firstLoan)).status, 200);
  const approved = await authorize(secondLoan);
  assert.equal(approved.status, 200);
  assert.equal(approved.body.loan.receptor_nombre, 'Ana López');
  assert.equal(approved.body.loan.id_agente, 'agente');
  assert.equal(store.read('recursos').find((row) => row.id === first.id)?.cantidad_disponible, 0);
  assert.equal((await authorize(firstLoan)).status, 409);
  const summary = await request(`/resources/${first.id}/availability`);
  assert.equal(summary.body.cantidad_comprometida, 5);
  assert.equal(summary.body.prestamos_activos, 2);
  const recovered = await JsonStore.open(directory);
  assert.equal(recovered.read('recursos').find((row) => row.id === first.id)?.cantidad_disponible, 0);
  assert.equal(recovered.read('prestamos').filter((row) => row.estado === 'autorizado').length, 2);
  assert.equal(recovered.read('auditoria').filter((row) => row.accion === 'prestamo_autorizado').length, 2);
  assert.ok(!(await readdir(directory)).includes('.transaction.json'));
});

test('solo agente puede operar préstamos o inventario, nunca administrador ni solicitante', async (t) => {
  const { create, input, authorization, first, request } = await setup(t);
  const id = (await create()).body.loan.id as string;
  for (const token of [undefined, 'usuario', 'administrador']) {
    for (const [method, path, body] of [['GET', '/agente/loans', undefined], ['GET', '/agente/inventory', undefined],
      ['PATCH', `/agente/loans/${id}/authorize`, authorization], ['PATCH', `/agente/loans/${id}/reject`, { motivo_rechazo: 'Sin equipo' }],
      ['PATCH', `/agente/loans/${id}/deliver`, {}], ['PATCH', `/agente/loans/${id}/cancel`, {}],
      ['PATCH', `/agente/loans/${id}/return`, { condicion_devolucion: 'buena' }],
      ['PATCH', `/agente/inventory/${first.id}`, { cantidad_total: 99 }]] as const) {
      assert.equal((await request(path, method, body, token)).status, token ? 403 : 401);
    }
  }
  assert.equal((await request('/agente/loans?estado=pendiente', 'GET', undefined, 'agente')).body.loans.length, 1);
  assert.equal((await request('/loans', 'POST', { ...input, fecha_salida: '2030-01-11T15:00:00Z', fecha_devolucion_esperada: '2030-01-11T18:00:00Z' }, 'administrador')).status, 201);
});

test('autorizar varios equipos es indivisible si alguno no tiene existencias físicas', async (t) => {
  const { create, authorize, first, second, input, request, store } = await setup(t);
  const allocated = (await create({ ...input, items: [{ id_recurso: second.id, cantidad: 3 }] })).body.loan.id as string;
  assert.equal((await authorize(allocated)).status, 200);
  const future = { ...input, fecha_salida: '2030-01-11T15:00:00Z', fecha_devolucion_esperada: '2030-01-11T18:00:00Z',
    items: [{ id_recurso: first.id, cantidad: 2 }, { id_recurso: second.id, cantidad: 1 }] };
  const id = (await create(future)).body.loan.id as string;
  const rejected = await authorize(id, { receptor_nombre: 'Ana López', receptor_matricula: 'MAT-001', receptor_correo: 'ana@institucion.edu',
    fecha_salida: future.fecha_salida, fecha_devolucion_esperada: future.fecha_devolucion_esperada });
  assert.equal(rejected.status, 409);
  assert.equal(rejected.body.error.code, 'SIN_EXISTENCIAS_FISICAS');
  assert.equal(store.read('recursos').find((row) => row.id === first.id)?.cantidad_disponible, 5);
  assert.equal(store.read('prestamos').find((row) => row.id === id)?.estado, 'pendiente');
  assert.equal((await request('/agente/loans?estado=autorizado', 'GET', undefined, 'agente')).body.loans.length, 1);
});

test('cancelar pendientes o autorizados reintegra exactamente lo que corresponde sin entregar', async (t) => {
  const { create, authorize, first, request, store } = await setup(t);
  const pending = (await create()).body.loan.id as string;
  assert.equal((await request(`/loans/${pending}/cancel`, 'POST', {}, 'usuario-2')).status, 403);
  assert.equal((await request(`/loans/${pending}/cancel`, 'POST', {}, 'usuario')).status, 200);
  const id = (await create()).body.loan.id as string;
  await authorize(id);
  assert.equal((await request(`/loans/${id}/cancel`, 'POST', {}, 'usuario')).status, 409);
  assert.equal((await request(`/agente/loans/${id}/cancel`, 'PATCH', {}, 'agente')).status, 200);
  assert.equal((await request(`/agente/loans/${id}/cancel`, 'PATCH', {}, 'agente')).status, 409);
  assert.equal(store.read('recursos').find((row) => row.id === first.id)?.cantidad_disponible, 5);
});

test('entrega y devolución normal reintegran una vez y registran condición, fecha y auditoría', async (t) => {
  const { create, authorize, deliver, first, request, store, setNow } = await setup(t);
  const id = (await create()).body.loan.id as string;
  await authorize(id);
  assert.equal((await request(`/agente/loans/${id}/return`, 'PATCH', { condicion_devolucion: 'buena' }, 'agente')).status, 409);
  assert.equal((await deliver(id)).status, 200);
  setNow('2030-01-10T17:00:00Z');
  const results = await Promise.all([0, 1].map(() => request(`/agente/loans/${id}/return`, 'PATCH', {
    condicion_devolucion: 'buena', observaciones_devolucion: 'Equipo completo',
  }, 'agente')));
  assert.deepEqual(results.map((result) => result.status).sort(), [200, 409]);
  const loan = store.read('prestamos').find((row) => row.id === id)!;
  assert.equal(loan.estado, 'devuelto');
  assert.equal(loan.fecha_devolucion_real, '2030-01-10T17:00:00.000Z');
  assert.equal(loan.condicion_devolucion, 'buena');
  assert.equal(store.read('recursos').find((row) => row.id === first.id)?.cantidad_disponible, 5);
  assert.equal(store.read('auditoria').filter((row) => row.accion === 'prestamo_devuelto').length, 1);
});

test('equipo dañado queda fuera de disponible y en mantenimiento; el agente puede registrar reparación', async (t) => {
  const { create, authorize, deliver, first, request, store } = await setup(t);
  const id = (await create()).body.loan.id as string;
  await authorize(id); await deliver(id);
  assert.equal((await request(`/agente/loans/${id}/return`, 'PATCH', { condicion_devolucion: 'danada' }, 'agente')).status, 400);
  assert.equal((await request(`/agente/loans/${id}/return`, 'PATCH', {
    condicion_devolucion: 'danada', observaciones_devolucion: 'Lente del equipo roto',
  }, 'agente')).status, 200);
  const resource = store.read('recursos').find((row) => row.id === first.id)!;
  assert.equal(resource.cantidad_disponible, 3);
  assert.equal(resource.estado, 'mantenimiento');
  assert.equal((await create()).status, 409);
  assert.equal((await request(`/agente/inventory/${first.id}`, 'PATCH', { cantidad_disponible: 5, estado: 'disponible' }, 'agente')).status, 200);
  assert.equal((await create()).status, 201);
});

test('la configuración puede reintegrar cantidades dañadas, manteniendo el equipo en mantenimiento', async (t) => {
  const { create, authorize, deliver, first, request, store } = await setup(t, true);
  const id = (await create()).body.loan.id as string;
  await authorize(id); await deliver(id);
  await request(`/agente/loans/${id}/return`, 'PATCH', { condicion_devolucion: 'danada', observaciones_devolucion: 'Requiere revisión técnica' }, 'agente');
  assert.equal(store.read('recursos').find((row) => row.id === first.id)?.cantidad_disponible, 5);
  assert.equal(store.read('recursos').find((row) => row.id === first.id)?.estado, 'mantenimiento');
});

test('ajustes rechazan totales incompatibles con préstamos y pendientes, y no alteran espacios', async (t) => {
  const { create, authorize, first, request, store } = await setup(t);
  const id = (await create()).body.loan.id as string;
  await authorize(id);
  assert.equal((await request(`/agente/inventory/${first.id}`, 'PATCH', { cantidad_disponible: 5 }, 'agente')).status, 409);
  assert.equal((await request(`/agente/inventory/${first.id}`, 'PATCH', { cantidad_total: 1, cantidad_disponible: 0 }, 'agente')).status, 409);
  assert.equal((await request(`/agente/inventory/${first.id}`, 'PATCH', { cantidad_total: 8, cantidad_disponible: 6 }, 'agente')).status, 200);
  assert.equal((await request(`/agente/inventory/${first.id}`, 'PATCH', { cantidad_disponible: 9 }, 'agente')).status, 400);
  const space = store.read('recursos').find((row) => row.tipo === 'espacio')!;
  assert.equal((await request(`/agente/inventory/${space.id}`, 'PATCH', { cantidad_total: 2 }, 'agente')).status, 400);
  assert.equal((await request('/agente/inventory', 'GET', undefined, 'agente')).body.inventory.length, 3);
});

test('préstamos vencidos sin devolver siguen ocupando equipo en solicitudes futuras', async (t) => {
  const { create, authorize, deliver, first, input, setNow, request } = await setup(t);
  const id = (await create({ ...input, items: [{ id_recurso: first.id, cantidad: 5 }] })).body.loan.id as string;
  await authorize(id); await deliver(id);
  setNow('2030-01-11T15:00:00Z');
  assert.equal((await create({ ...input, fecha_salida: '2030-01-11T15:00:00Z', fecha_devolucion_esperada: '2030-01-11T18:00:00Z',
    items: [{ id_recurso: first.id, cantidad: 1 }] })).status, 409);
  const summary = await request(`/resources/${first.id}/availability?desde=2030-01-12T15%3A00%3A00Z&hasta=2030-01-12T18%3A00%3A00Z`);
  assert.equal(summary.body.cantidad_proyectada, 0);
  assert.ok(!JSON.stringify(summary.body).includes('ana@institucion.edu'));
});

test('rechazar o cancelar pendientes libera el intervalo y no cambia las existencias', async (t) => {
  const { create, request, first, input, store } = await setup(t);
  const id = (await create({ ...input, items: [{ id_recurso: first.id, cantidad: 5 }] })).body.loan.id as string;
  assert.equal((await request(`/agente/loans/${id}/reject`, 'PATCH', {}, 'agente')).status, 400);
  assert.equal((await request(`/agente/loans/${id}/reject`, 'PATCH', { motivo_rechazo: 'Uso institucional prioritario' }, 'agente')).status, 200);
  assert.equal((await create({ ...input, items: [{ id_recurso: first.id, cantidad: 5 }] })).status, 201);
  assert.equal(store.read('recursos').find((row) => row.id === first.id)?.cantidad_disponible, 5);
});

test('no se entrega antes de la salida ni se acepta una devolución futura o anterior a la entrega', async (t) => {
  const { create, authorize, deliver, input, authorization, request, setNow } = await setup(t);
  const future = { ...input, fecha_salida: '2030-01-10T16:00:00Z' };
  const id = (await create(future)).body.loan.id as string;
  await authorize(id, { ...authorization, fecha_salida: future.fecha_salida });
  assert.equal((await deliver(id)).status, 409);
  setNow('2030-01-10T16:30:00Z');
  assert.equal((await deliver(id)).status, 200);
  for (const actual of ['2030-01-10T16:00:00Z', '2030-01-10T20:00:00Z']) {
    assert.equal((await request(`/agente/loans/${id}/return`, 'PATCH', { condicion_devolucion: 'buena', fecha_devolucion_real: actual }, 'agente')).status, 400);
  }
});

test('permisos retirados y solicitantes inactivos no pueden autorizar o recibir nuevos equipos', async (t) => {
  const { create, authorize, deliver, input, loans, auth, identities, store, request } = await setup(t);
  const id = (await create()).body.loan.id as string;
  const oldAgent = await auth.authenticate('agente');
  identities.get('agente')!.app_metadata.role = 'administrador';
  await assert.rejects(loans.authorize(oldAgent, id, { receptor_nombre: 'Ana', receptor_matricula: '123', receptor_correo: 'ana@institucion.edu',
    fecha_salida: input.fecha_salida, fecha_devolucion_esperada: input.fecha_devolucion_esperada }),
    (error: unknown) => error instanceof HttpError && error.status === 403);
  identities.get('agente')!.app_metadata.role = 'agente';
  await authorize(id);
  await store.mutate('usuarios', (rows) => { rows.find((row) => row.id === 'usuario')!.estado = 'inactivo'; });
  assert.equal((await deliver(id)).status, 409);
  assert.equal((await request('/loans', 'POST', input, 'usuario')).status, 403);
  assert.equal((await request(`/agente/loans/${id}/cancel`, 'PATCH', {}, 'agente')).status, 200);
});

test('un fallo entre archivos no publica el préstamo ni stock parciales y se recupera al reiniciar', async (t) => {
  const { create, authorize, first, directory, store } = await setup(t);
  const id = (await create()).body.loan.id as string;
  const beforeStock = store.read('recursos').find((row) => row.id === first.id)!.cantidad_disponible;
  const beforeAudit = store.read('auditoria').length;
  await rename(join(directory, 'recursos.json'), join(directory, 'recursos.backup'));
  await mkdir(join(directory, 'recursos.json'));
  const result = await authorize(id);
  assert.equal(result.status, 503);
  assert.equal(result.body.error.code, 'PERSISTENCIA_NO_DISPONIBLE');
  assert.equal(JSON.parse(await readFile(join(directory, 'prestamos.json'), 'utf8'))[0].estado, 'pendiente');
  await rename(join(directory, 'recursos.json'), join(directory, 'destino-bloqueado'));
  const recovered = await JsonStore.open(directory);
  assert.equal(recovered.read('prestamos')[0]?.estado, 'pendiente');
  assert.equal(recovered.read('recursos').find((row) => row.id === first.id)?.cantidad_disponible, beforeStock);
  assert.equal(recovered.read('auditoria').length, beforeAudit);
  assert.ok(!(await readdir(directory)).includes('.transaction.json'));
});

test('autorizaciones simultáneas de intervalos distintos no sobreasignan las existencias físicas', async (t) => {
  const { create, authorize, input, authorization, first, store } = await setup(t);
  const early = { ...input, fecha_devolucion_esperada: '2030-01-10T16:00:00Z', items: [{ id_recurso: first.id, cantidad: 3 }] };
  const late = { ...input, fecha_salida: '2030-01-10T16:00:00Z', items: [{ id_recurso: first.id, cantidad: 3 }] };
  const firstId = (await create(early)).body.loan.id as string;
  const secondId = (await create(late, 'usuario-2')).body.loan.id as string;
  const results = await Promise.all([
    authorize(firstId, { ...authorization, fecha_devolucion_esperada: early.fecha_devolucion_esperada }),
    authorize(secondId, { ...authorization, fecha_salida: late.fecha_salida }),
  ]);
  assert.deepEqual(results.map((result) => result.status).sort(), [200, 409]);
  assert.equal(store.read('recursos').find((row) => row.id === first.id)?.cantidad_disponible, 2);
  assert.equal(store.read('prestamos').filter((row) => row.estado === 'autorizado').length, 1);
});

test('una reducción de inventario tampoco puede dejar solicitudes pendientes sin capacidad', async (t) => {
  const { create, input, first, request, store } = await setup(t);
  const id = (await create({ ...input, items: [{ id_recurso: first.id, cantidad: 3 }] })).body.loan.id as string;
  const path = `/agente/inventory/${first.id}`;
  assert.equal((await request(path, 'PATCH', { cantidad_total: 2, cantidad_disponible: 2 }, 'agente')).status, 409);
  assert.equal(store.read('recursos').find((row) => row.id === first.id)?.cantidad_total, 5);
  await request(`/loans/${id}/cancel`, 'POST', {}, 'usuario');
  assert.equal((await request(path, 'PATCH', { cantidad_total: 2, cantidad_disponible: 2 }, 'agente')).status, 200);
});
