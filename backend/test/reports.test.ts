import assert from 'node:assert/strict';
import { mkdir, rename } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import type { TestContext } from 'node:test';
import type { Prestamo, Reserva } from '../src/types/domain.js';
import { apiFixture } from './helpers.js';
import { recordAudit } from '../src/services/audit.js';
import { JsonStore } from '../src/data/store.js';
import { HttpError } from '../src/utils/http.js';

const now = () => new Date('2030-01-12T20:00:00Z');
const period = 'desde=2030-01-10&hasta=2030-01-12';
async function setup(t: TestContext) { return apiFixture(t, { now }); }

async function reportData(t: TestContext) {
  const base = await setup(t);
  const spaces = base.store.read('recursos').filter((row) => row.tipo === 'espacio');
  const equipment = base.store.read('recursos').filter((row) => row.tipo === 'equipo');
  const reservation = (id: string, id_recurso: string, data: Partial<Reserva>): Reserva => ({
    id, id_recurso, id_usuario: 'usuario', fecha: '2030-01-10', hora_inicio: '10:00', hora_fin: '11:00',
    motivo: 'Motivo privado que no debe aparecer', asistentes_estimados: 10, estado: 'pendiente',
    motivo_rechazo: null, revisado_por: null, revisado_en: null,
    created_at: '2030-01-01T12:00:00Z', updated_at: '2030-01-01T12:00:00Z', ...data,
  });
  await base.store.mutate('reservas', (rows) => { rows.push(
    reservation('r1', spaces[0]!.id, { hora_inicio: '09:45', hora_fin: '10:15', estado: 'aprobada' }),
    reservation('r2', spaces[1]!.id, { hora_inicio: '10:00', hora_fin: '12:00', estado: 'finalizada' }),
    reservation('r3', spaces[0]!.id, { fecha: '2030-01-11', hora_inicio: '12:00', hora_fin: '13:00' }),
    reservation('r4', spaces[0]!.id, { fecha: '2030-01-12', estado: 'cancelada' }),
    reservation('r5', spaces[0]!.id, { fecha: '2030-01-13', estado: 'rechazada' }),
  ); });
  const loan = (id: string, id_recurso: string, quantity: number, data: Partial<Prestamo>): Prestamo => ({
    id, id_usuario: 'usuario', id_agente: 'agente', motivo: 'Motivo privado que no debe aparecer',
    fecha_salida: '2030-01-10T15:00:00Z', fecha_devolucion_esperada: '2030-01-11T18:00:00Z',
    fecha_devolucion_real: null, receptor_nombre: 'Receptor privado', receptor_matricula: 'MAT-PRIVADA',
    receptor_correo: 'privado@institucion.edu', items: [{ id_recurso, cantidad: quantity }], estado: 'pendiente',
    condicion_devolucion: null, observaciones_devolucion: null, motivo_rechazo: null,
    created_at: '2030-01-01T12:00:00Z', updated_at: '2030-01-01T12:00:00Z', ...data,
  });
  await base.store.mutate('prestamos', (rows) => { rows.push(
    loan('p1', equipment[0]!.id, 2, { estado: 'entregado' }),
    loan('p2', equipment[0]!.id, 1, { estado: 'autorizado', fecha_salida: '2030-01-12T18:00:00Z', fecha_devolucion_esperada: '2030-01-13T18:00:00Z' }),
    loan('p3', equipment[1]!.id, 3, { estado: 'devuelto', fecha_salida: '2030-01-11T16:00:00Z',
      fecha_devolucion_real: '2030-01-11T18:00:00Z', fecha_devolucion_esperada: '2030-01-11T19:00:00Z', condicion_devolucion: 'buena' }),
    loan('p4', equipment[0]!.id, 1, { fecha_salida: '2030-01-11T14:00:00Z', fecha_devolucion_esperada: '2030-01-13T18:00:00Z' }),
    loan('p5', equipment[2]!.id, 5, { estado: 'rechazado', fecha_salida: '2030-01-13T15:00:00Z', fecha_devolucion_esperada: '2030-01-13T18:00:00Z' }),
    loan('p6', equipment[1]!.id, 4, { estado: 'cancelado', fecha_salida: '2030-01-11T02:00:00Z' }),
  ); });
  await base.store.mutate('recursos', (rows) => { rows.find((row) => row.id === equipment[0]!.id)!.cantidad_disponible = 2; });
  return { ...base, spaces, equipment };
}

test('estadísticas distinguen estados, activos, vencidos y devueltos sin convertir vencido en otro estado', async (t) => {
  const { request } = await reportData(t);
  const response = await request('/admin/stats', 'GET', undefined, 'administrador');
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.equal(response.body.usuarios.total, 4);
  assert.deepEqual(response.body.usuarios.por_rol, { usuario: 2, agente: 1, administrador: 1 });
  assert.equal(response.body.recursos.total, 6);
  assert.equal(response.body.reservas.total, 5);
  assert.equal(response.body.reservas.por_estado.cancelada, 1);
  assert.equal(response.body.prestamos.total, 6);
  assert.equal(response.body.prestamos.activos, 2);
  assert.equal(response.body.prestamos.vencidos, 1);
  assert.equal(response.body.prestamos.devueltos, 1);
  assert.equal(response.body.generado_en, now().toISOString());
});

test('reporte de espacios calcula demanda, horas confirmadas y picos con minutos parciales', async (t) => {
  const { request, spaces, store } = await reportData(t);
  // Los recursos retirados deben seguir apareciendo en su historial agregado.
  await store.mutate('recursos', (rows) => { rows.find((row) => row.id === spaces[0]!.id)!.activo = false; });
  const result = await request(`/admin/reports/usage?${period}`, 'GET', undefined, 'administrador');
  assert.equal(result.status, 200);
  assert.equal(result.body.total, 4);
  assert.equal(result.body.horas_solicitadas, 4.5);
  assert.equal(result.body.horas_confirmadas, 2.5);
  assert.equal(result.body.por_estado.rechazada, 0);
  assert.equal(result.body.por_espacio.length, 2);
  assert.equal(result.body.por_espacio[0].id_recurso, spaces[0]!.id);
  assert.equal(result.body.por_espacio[0].total, 3);
  assert.equal(result.body.por_espacio[0].horas_confirmadas, 0.5);
  assert.deepEqual(result.body.horas_pico, [
    { hora: '10:00', minutos_reservados: 75, reservas: 2 },
    { hora: '11:00', minutos_reservados: 60, reservas: 1 },
    { hora: '09:00', minutos_reservados: 15, reservas: 1 },
  ]);
  assert.ok(!JSON.stringify(result.body).includes('Motivo privado'));
  assert.ok(!JSON.stringify(result.body).includes('id_usuario'));
});

test('reporte de préstamos agrega equipos por unidades solicitadas y filtra la salida por fecha institucional', async (t) => {
  const { request, equipment } = await reportData(t);
  const result = await request(`/admin/reports/loans?${period}`, 'GET', undefined, 'administrador');
  assert.equal(result.status, 200);
  assert.equal(result.body.total, 5);
  assert.equal(result.body.activos, 2);
  assert.equal(result.body.vencidos, 1);
  assert.equal(result.body.devueltos, 1);
  assert.equal(result.body.equipos_mas_solicitados[0].id_recurso, equipment[1]!.id);
  assert.equal(result.body.equipos_mas_solicitados[0].unidades_solicitadas, 7);
  assert.equal(result.body.equipos_mas_solicitados[0].unidades_devueltas, 3);
  assert.equal(result.body.equipos_mas_solicitados[1].unidades_autorizadas, 3);
  const oneDay = await request('/admin/reports/loans?desde=2030-01-10&hasta=2030-01-10', 'GET', undefined, 'administrador');
  assert.equal(oneDay.body.total, 2); // Incluye la salida 11 ene 02:00 UTC: localmente es 10 ene.
  for (const secret of ['privado@institucion.edu', 'Receptor privado', 'MAT-PRIVADA', 'Motivo privado']) {
    assert.ok(!JSON.stringify(result.body).includes(secret));
  }
});

test('periodos sin datos devuelven ceros y arreglos vacíos utilizables por la interfaz', async (t) => {
  const { request } = await setup(t);
  const usage = await request(`/admin/reports/usage?${period}`, 'GET', undefined, 'administrador');
  assert.equal(usage.body.total, 0);
  assert.equal(usage.body.horas_confirmadas, 0);
  assert.deepEqual(usage.body.horas_pico, []);
  assert.deepEqual(usage.body.por_espacio, []);
  const loans = await request(`/admin/reports/loans?${period}`, 'GET', undefined, 'administrador');
  assert.equal(loans.body.activos, 0);
  assert.equal(loans.body.vencidos, 0);
  assert.deepEqual(loans.body.equipos_mas_solicitados, []);
  assert.ok(Object.values(loans.body.por_estado).every((value) => value === 0));
});

test('reportes y auditoría están vedados a visitantes, solicitantes y agentes', async (t) => {
  const { request, reports, actor, store } = await setup(t);
  for (const token of [undefined, 'usuario', 'agente']) {
    for (const path of ['/admin/stats', `/admin/reports/usage?${period}`, `/admin/reports/loans?${period}`, '/admin/audit']) {
      assert.equal((await request(path, 'GET', undefined, token)).status, token ? 403 : 401);
    }
  }
  await store.mutate('usuarios', (rows) => { rows.find((row) => row.id === 'administrador')!.estado = 'inactivo'; });
  assert.equal((await request('/admin/stats', 'GET', undefined, 'administrador')).status, 403);
  assert.throws(() => reports.stats(actor), (error: unknown) => error instanceof HttpError && error.status === 403);
});

test('fechas y paginación inválidas se rechazan sin escribir ni consultar rangos abiertos', async (t) => {
  const { request, store } = await setup(t);
  for (const path of ['/admin/reports/usage', '/admin/reports/usage?desde=2030-02-30&hasta=2030-03-01',
    '/admin/reports/loans?desde=2030-02-01&hasta=2030-01-01', '/admin/reports/loans?desde=2029-01-01&hasta=2030-12-31',
    '/admin/audit?limit=201', '/admin/audit?page=0', '/admin/audit?page=1&page=2',
    '/admin/audit?desde=2030-01-01', '/admin/audit?accion=texto%20libre']) {
    assert.equal((await request(path, 'GET', undefined, 'administrador')).status, 400);
  }
  assert.equal(store.read('auditoria').length, 0);
});

test('auditoría registra solicitud, revisión y cancelación una vez con actor y entidad correctos', async (t) => {
  const { request, store } = await setup(t);
  const idResource = store.read('recursos').find((row) => row.tipo === 'espacio')!.id;
  const input = { id_recurso: idResource, fecha: '2030-01-13', hora_inicio: '10:00', hora_fin: '11:00',
    motivo: 'Motivo privado de mi reunión', asistentes_estimados: 5 };
  const created = await request('/reservations', 'POST', input, 'usuario');
  const id = created.body.reservation.id as string;
  await request(`/agente/reservations/${id}/status`, 'PATCH', { estado: 'aprobada' }, 'agente');
  await request(`/reservations/${id}/cancel`, 'POST', {}, 'administrador');
  const audit = await request(`/admin/audit?entidad=reserva&id_entidad=${id}`, 'GET', undefined, 'administrador');
  assert.equal(audit.body.events.length, 3);
  assert.equal(audit.body.events.find((row: any) => row.accion === 'reserva_solicitada').id_usuario, 'usuario');
  assert.equal(audit.body.events.find((row: any) => row.accion === 'reserva_aprobada').id_usuario, 'agente');
  assert.equal(audit.body.events.find((row: any) => row.accion === 'reserva_cancelada').id_usuario, 'administrador');
  assert.ok(!JSON.stringify(audit.body).includes(input.motivo));
  const filtered = await request(`/admin/audit?desde=2030-01-12&hasta=2030-01-12&id_usuario=agente&accion=reserva_aprobada`, 'GET', undefined, 'administrador');
  assert.equal(filtered.body.events.length, 1);
  const pages = await Promise.all([1, 2, 3].map((page) => request(`/admin/audit?limit=1&page=${page}`, 'GET', undefined, 'administrador')));
  assert.equal(new Set(pages.map((page) => page.body.events[0].id)).size, 3);
  assert.deepEqual(pages[0]!.body.pagination, { page: 1, limit: 1, total: 3, pages: 3 });
  assert.equal((await request('/admin/audit?page=4&limit=1', 'GET', undefined, 'administrador')).body.events.length, 0);
});

test('la lista permitida de auditoría descarta secretos y datos personales incluso en detalles anidados', async (t) => {
  const { store, request } = await setup(t);
  await store.mutate('auditoria', (rows) => recordAudit(rows, 'administrador', 'prueba_controlada', 'usuario', 'usuario', {
    password: 'SECRETO_UNICO', access_token: 'TOKEN_UNICO', email: 'dato@privado.test',
    campos: ['nombre'], antes: { cantidad_total: 5, correo: 'dato@privado.test' },
    items: [{ id_recurso: 'equipo', cantidad: 1, receptor_nombre: 'PERSONA_PRIVADA' }],
  }, now().toISOString()));
  const response = await request('/admin/audit', 'GET', undefined, 'administrador');
  const json = JSON.stringify(response.body);
  for (const secret of ['SECRETO_UNICO', 'TOKEN_UNICO', 'dato@privado.test', 'PERSONA_PRIVADA']) assert.ok(!json.includes(secret));
  assert.deepEqual(response.body.events[0].detalle, { campos: ['nombre'], antes: { cantidad_total: 5 }, items: [{ id_recurso: 'equipo', cantidad: 1 }] });
});

test('auditoría ordena instantes con offsets distintos por tiempo real y no permite edición vía API', async (t) => {
  const { request, store } = await setup(t);
  await store.mutate('auditoria', (rows) => {
    recordAudit(rows, 'administrador', 'evento_primero', 'usuario', 'usuario', {}, '2030-01-10T20:30:00+02:00');
    recordAudit(rows, 'administrador', 'evento_segundo', 'usuario', 'usuario', {}, '2030-01-10T13:45:00-05:00');
  });
  const response = await request('/admin/audit', 'GET', undefined, 'administrador');
  assert.equal(response.body.events[0].accion, 'evento_segundo');
  assert.equal((await request('/admin/audit', 'POST', { accion: 'inventada' }, 'administrador')).status, 404);
  assert.equal((await request(`/admin/audit/${response.body.events[0].id}`, 'DELETE', undefined, 'administrador')).status, 404);
  assert.equal(store.read('auditoria').length, 2);
});

test('un fallo de la auditoría revierte el cambio del catálogo y se recuperan juntos tras reparar el archivo', async (t) => {
  const { request, store, directory } = await setup(t);
  await rename(join(directory, 'auditoria.json'), join(directory, 'auditoria.backup'));
  await mkdir(join(directory, 'auditoria.json'));
  const result = await request('/admin/categories', 'POST', { nombre: 'Nueva categoría no confirmada', tipo: 'equipo' }, 'administrador');
  assert.equal(result.status, 503);
  await rename(join(directory, 'auditoria.json'), join(directory, 'destino-bloqueado'));
  const recovered = await JsonStore.open(directory);
  assert.ok(!recovered.read('categorias').some((row) => row.nombre === 'Nueva categoría no confirmada'));
  assert.equal(recovered.read('auditoria').length, 0);
  assert.throws(() => store.read('categorias'));
});
