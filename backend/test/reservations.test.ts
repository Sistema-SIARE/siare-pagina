import assert from 'node:assert/strict';
import { mkdir, readFile, rename } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import type { TestContext } from 'node:test';
import { apiFixture } from './helpers.js';
import { JsonStore, StoreRecoveryError } from '../src/data/store.js';
import { createReservationSchema } from '../src/validators/reservations.js';
import { HttpError } from '../src/utils/http.js';

const date = '2030-01-11';
const fixedNow = () => new Date('2030-01-10T15:00:00Z');
async function setup(t: TestContext, now = fixedNow) {
  const base = await apiFixture(t, { now });
  const resource = base.store.read('recursos').find((row) => row.tipo === 'espacio')!;
  const input = { id_recurso: resource.id, fecha: date, hora_inicio: '10:00', hora_fin: '12:00',
    motivo: 'Exposición de proyectos privados', asistentes_estimados: 10 };
  return { ...base, resource, input };
}

test('reserva nace pendiente, bloquea como en revisión y se conserva al reiniciar', async (t) => {
  const { request, input, resource, directory } = await setup(t);
  const created = await request('/reservations', 'POST', input, 'usuario');
  assert.equal(created.status, 201);
  assert.equal(created.body.reservation.estado, 'pendiente');
  assert.equal(created.body.reservation.id_usuario, 'usuario');
  assert.equal(created.body.reservation.revisado_por, null);
  const day = await request(`/resources/${resource.id}/availability?fecha=${date}`);
  assert.equal(day.status, 200);
  assert.equal(day.headers.get('cache-control'), 'no-store');
  assert.equal(day.body.zona_horaria, 'America/Mazatlan');
  assert.equal(day.body.franjas.find((slot: any) => slot.hora_inicio === '10:00').estado, 'en_revision');
  const reopened = await JsonStore.open(directory);
  assert.equal(reopened.read('reservas')[0]?.id, created.body.reservation.id);
  assert.equal(reopened.read('reservas')[0]?.estado, 'pendiente');
});

test('dos extremos contiguos son válidos y las reservas de otros días o espacios no interfieren', async (t) => {
  const { request, input, store } = await setup(t);
  assert.equal((await request('/reservations', 'POST', input, 'usuario')).status, 201);
  for (const body of [{ ...input, hora_inicio: '08:00', hora_fin: '10:00' },
    { ...input, hora_inicio: '12:00', hora_fin: '13:00' }, { ...input, fecha: '2030-01-12' },
    { ...input, id_recurso: store.read('recursos').find((row) => row.tipo === 'espacio' && row.id !== input.id_recurso)!.id }]) {
    assert.equal((await request('/reservations', 'POST', body, 'usuario-2')).status, 201);
  }
});

test('conflictos parciales o completos devuelven 409 con alternativas libres de igual duración', async (t) => {
  const { request, input } = await setup(t);
  await request('/reservations', 'POST', input, 'usuario');
  for (const [start, end] of [['10:00', '12:00'], ['09:00', '11:00'], ['11:00', '13:00'], ['09:00', '13:00']]) {
    const result = await request('/reservations', 'POST', { ...input, hora_inicio: start, hora_fin: end }, 'usuario-2');
    assert.equal(result.status, 409);
    assert.equal(result.body.error.code, 'CONFLICTO_HORARIO');
    const alternatives = result.body.error.details.alternativas as { hora_inicio: string; hora_fin: string }[];
    assert.ok(alternatives.length > 0 && alternatives.length <= 3);
    for (const alternative of alternatives) {
      assert.ok(alternative.hora_fin <= '10:00' || alternative.hora_inicio >= '12:00');
      assert.equal((await request('/reservations', 'POST', { ...input, ...alternative }, 'usuario-2')).status, 201);
      // Liberar para que las otras alternativas se comprueben de forma independiente.
      const mine = await request('/reservations/mine', 'GET', undefined, 'usuario-2');
      const current = mine.body.reservations.find((row: any) => row.estado === 'pendiente');
      await request(`/reservations/${current.id}/cancel`, 'POST', {}, 'usuario-2');
    }
  }
});

test('solicitudes simultáneas del mismo horario solo guardan una reserva', async (t) => {
  const { request, input, store, directory } = await setup(t);
  const results = await Promise.all(Array.from({ length: 12 }, (_, index) =>
    request('/reservations', 'POST', input, index % 2 ? 'usuario' : 'usuario-2')));
  assert.equal(results.filter((result) => result.status === 201).length, 1);
  assert.equal(results.filter((result) => result.status === 409).length, 11);
  assert.equal(store.read('reservas').length, 1);
  assert.equal((await JsonStore.open(directory)).read('reservas').length, 1);
});

test('bloqueos y mantenimiento impiden apartados, sin revelar motivos de bloqueos', async (t) => {
  const { request, input, resource, store } = await setup(t);
  await store.mutate('bloqueos', (rows) => { rows.push({ id: 'bloqueo', id_recurso: resource.id, fecha: date,
    hora_inicio: '09:00', hora_fin: '13:00', motivo: 'Mantenimiento privado del personal', created_by: 'administrador' }); });
  assert.equal((await request('/reservations', 'POST', input, 'usuario')).status, 409);
  const day = await request(`/resources/${resource.id}/availability?fecha=${date}`);
  assert.equal(day.body.franjas.find((row: any) => row.hora_inicio === '10:00').estado, 'bloqueado');
  assert.ok(!JSON.stringify(day.body).includes('Mantenimiento privado'));
  await store.mutate('recursos', (rows) => { rows.find((row) => row.id === resource.id)!.estado = 'mantenimiento'; });
  const unavailable = await request('/reservations', 'POST', input, 'usuario');
  assert.equal(unavailable.status, 409);
  assert.deepEqual(unavailable.body.error.details.alternativas, []);
  assert.equal((await request(`/resources/${resource.id}/availability?fecha=${date}`)).body.bloqueado, true);
});

test('las franjas conservan los límites exactos de reservas con minutos distintos de la media hora', async (t) => {
  const { request, input, resource } = await setup(t);
  assert.equal((await request('/reservations', 'POST', { ...input, hora_inicio: '09:45', hora_fin: '10:15' }, 'usuario')).status, 201);
  const slots = (await request(`/resources/${resource.id}/availability?fecha=${date}`)).body.franjas as any[];
  assert.equal(slots.find((row) => row.hora_inicio === '09:30').estado, 'libre');
  assert.equal(slots.find((row) => row.hora_inicio === '09:45').estado, 'en_revision');
  assert.equal(slots.find((row) => row.hora_inicio === '10:00').estado, 'en_revision');
  assert.equal(slots.find((row) => row.hora_inicio === '10:15').estado, 'libre');
});

test('solo el agente revisa reservas y registra el revisor; el administrador no hereda ese permiso', async (t) => {
  const { request, input, resource } = await setup(t);
  const id = (await request('/reservations', 'POST', input, 'usuario')).body.reservation.id as string;
  for (const token of [undefined, 'usuario', 'administrador']) {
    assert.equal((await request('/agente/reservations', 'GET', undefined, token)).status, token ? 403 : 401);
    assert.equal((await request(`/agente/reservations/${id}/status`, 'PATCH', { estado: 'aprobada' }, token)).status, token ? 403 : 401);
  }
  const approved = await request(`/agente/reservations/${id}/status`, 'PATCH', { estado: 'aprobada' }, 'agente');
  assert.equal(approved.status, 200);
  assert.equal(approved.body.reservation.revisado_por, 'agente');
  assert.ok(approved.body.reservation.revisado_en);
  const day = await request(`/resources/${resource.id}/availability?fecha=${date}`);
  assert.equal(day.body.franjas.find((slot: any) => slot.hora_inicio === '10:00').estado, 'ocupado');
  assert.equal((await request(`/agente/reservations?estado=aprobada&fecha=${date}&id_recurso=${resource.id}`, 'GET', undefined, 'agente')).body.reservations.length, 1);
  assert.equal((await request('/agente/reservations?estado=inventado', 'GET', undefined, 'agente')).status, 400);
});

test('flujo aprobada → en curso → finalizada libera el horario y rechaza saltos o estados terminales', async (t) => {
  const { request, input } = await setup(t);
  const id = (await request('/reservations', 'POST', input, 'usuario')).body.reservation.id as string;
  const path = `/agente/reservations/${id}/status`;
  assert.equal((await request(path, 'PATCH', { estado: 'finalizada' }, 'agente')).status, 409);
  for (const estado of ['aprobada', 'en_curso']) assert.equal((await request(path, 'PATCH', { estado }, 'agente')).status, 200);
  assert.equal((await request(`/reservations/${id}/cancel`, 'POST', {}, 'usuario')).status, 409);
  assert.equal((await request(path, 'PATCH', { estado: 'finalizada' }, 'agente')).status, 200);
  assert.equal((await request(path, 'PATCH', { estado: 'aprobada' }, 'agente')).status, 409);
  assert.equal((await request('/reservations', 'POST', input, 'usuario-2')).status, 201);
});

test('rechazo exige motivo, libera el horario y conserva la resolución en el historial privado', async (t) => {
  const { request, input } = await setup(t);
  const id = (await request('/reservations', 'POST', input, 'usuario')).body.reservation.id as string;
  const path = `/agente/reservations/${id}/status`;
  assert.equal((await request(path, 'PATCH', { estado: 'rechazada' }, 'agente')).status, 400);
  const rejected = await request(path, 'PATCH', { estado: 'rechazada', motivo_rechazo: 'Revisión institucional pendiente' }, 'agente');
  assert.equal(rejected.status, 200);
  assert.equal(rejected.body.reservation.motivo_rechazo, 'Revisión institucional pendiente');
  assert.equal((await request('/reservations', 'POST', input, 'usuario-2')).status, 201);
  const mine = await request('/reservations/mine', 'GET', undefined, 'usuario');
  assert.equal(mine.body.reservations[0].estado, 'rechazada');
  assert.equal(mine.body.reservations[0].solicitante.nombre, 'Ana');
});

test('cada usuario consulta solo sus reservas; agente y administrador pueden consultar y cancelar otras', async (t) => {
  const { request, input } = await setup(t);
  const id = (await request('/reservations', 'POST', input, 'usuario')).body.reservation.id as string;
  assert.equal((await request('/reservations/mine', 'GET', undefined, 'usuario-2')).body.reservations.length, 0);
  assert.equal((await request(`/reservations/${id}`, 'GET', undefined, 'usuario-2')).status, 403);
  assert.equal((await request(`/reservations/${id}/cancel`, 'POST', {}, 'usuario-2')).status, 403);
  for (const role of ['usuario', 'agente', 'administrador']) {
    assert.equal((await request(`/reservations/${id}`, 'GET', undefined, role)).status, 200);
  }
  assert.equal((await request(`/reservations/${id}/cancel`, 'POST', {}, 'administrador')).status, 200);
  assert.equal((await request(`/reservations/${id}/cancel`, 'POST', {}, 'usuario')).status, 409);
  assert.equal((await request('/reservations', 'POST', input, 'usuario-2')).status, 201);
});

test('roles distintos también pueden solicitar para sí mismos; no pueden falsificar usuario ni estado', async (t) => {
  const { request, input } = await setup(t);
  for (const [index, token] of ['usuario', 'agente', 'administrador'].entries()) {
    const created = await request('/reservations', 'POST', { ...input, fecha: `2030-01-${11 + index}` }, token);
    assert.equal(created.status, 201);
    assert.equal(created.body.reservation.id_usuario, token);
    assert.equal(created.body.reservation.estado, 'pendiente');
  }
  for (const extra of [{ id_usuario: 'usuario-2' }, { estado: 'aprobada' }, { revisado_por: 'agente' }]) {
    assert.equal((await request('/reservations', 'POST', { ...input, ...extra }, 'usuario')).status, 400);
  }
  assert.equal((await request('/reservations', 'POST', input)).status, 401);
  assert.equal((await request('/reservations/mine')).status, 401);
  assert.equal((await request('/reservations/no-existe', 'GET', undefined, 'usuario')).status, 404);
});

test('validación rechaza fechas imposibles, horarios fuera de apertura, motivos vacíos y exceso de capacidad', async (t) => {
  const { request, input, store } = await setup(t);
  for (const change of [{ fecha: '2030-02-30' }, { fecha: '2029-12-31' }, { hora_inicio: '06:30' },
    { hora_fin: '21:30' }, { hora_inicio: '25:00' }, { hora_fin: '09:00' },
    { motivo: '  ' }, { motivo: 'x'.repeat(301) }, { asistentes_estimados: -1 }, { asistentes_estimados: 1.5 },
    { asistentes_estimados: 201 }]) {
    assert.equal((await request('/reservations', 'POST', { ...input, ...change }, 'usuario')).status, 400);
  }
  const equipment = store.read('recursos').find((row) => row.tipo === 'equipo')!;
  assert.equal((await request('/reservations', 'POST', { ...input, id_recurso: equipment.id }, 'usuario')).status, 400);
  assert.equal((await request('/reservations', 'POST', { ...input, id_recurso: 'no-existe' }, 'usuario')).status, 404);
  assert.equal(store.read('reservas').length, 0);
});

test('las fechas actuales se evalúan en la zona institucional y no en UTC ni en el reloj del servidor', async (t) => {
  const { request, input } = await setup(t, () => new Date('2030-01-11T00:30:00Z'));
  assert.equal((await request('/reservations', 'POST', { ...input, fecha: '2030-01-10', hora_inicio: '18:00', hora_fin: '19:00' }, 'usuario')).status, 201);
  const past = await request('/reservations', 'POST', { ...input, fecha: '2030-01-10', hora_inicio: '17:00', hora_fin: '18:00' }, 'usuario');
  assert.equal(past.status, 400);
  assert.equal(past.body.error.code, 'HORARIO_PASADO');
});

test('el calendario admite semanas y meses, limita el rango y no expone datos personales ni motivos', async (t) => {
  const { request, resource, input } = await setup(t);
  await request('/reservations', 'POST', input, 'usuario');
  const week = await request(`/resources/${resource.id}/calendar?desde=2030-01-10&hasta=2030-01-16`);
  assert.equal(week.status, 200);
  assert.equal(week.body.dias.length, 7);
  assert.equal(week.headers.get('cache-control'), 'no-store');
  const text = JSON.stringify(week.body);
  for (const secret of [input.motivo, 'Ana', 'López', 'id_usuario', 'revisado_por', '@institucion.edu']) assert.ok(!text.includes(secret));
  const month = await request(`/resources/${resource.id}/calendar?desde=2030-01-01&hasta=2030-01-31`);
  assert.equal(month.body.dias.length, 31);
  assert.equal((await request(`/resources/${resource.id}/calendar?desde=2030-01-01&hasta=2030-03-03`)).body.dias.length, 62);
  assert.equal((await request(`/resources/${resource.id}/calendar?desde=2030-01-01&hasta=2030-03-04`)).status, 400);
  assert.equal((await request(`/resources/${resource.id}/calendar?desde=2030-02-01&hasta=2030-01-01`)).status, 400);
  assert.equal((await request(`/resources/${resource.id}/availability?fecha=2030-02-30`)).status, 400);
  assert.equal((await request(`/resources/${resource.id}/availability`)).status, 400);
});

test('la aprobación vuelve a comprobar bloqueos nuevos e ignora su propia reserva pendiente', async (t) => {
  const { request, resource, input, store } = await setup(t);
  const created = await request('/reservations', 'POST', input, 'usuario');
  await store.mutate('bloqueos', (rows) => { rows.push({ id: 'bloqueo', id_recurso: resource.id, fecha: date,
    hora_inicio: '11:00', hora_fin: '12:00', motivo: 'Bloqueo posterior', created_by: 'administrador' }); });
  const path = `/agente/reservations/${created.body.reservation.id}/status`;
  assert.equal((await request(path, 'PATCH', { estado: 'aprobada' }, 'agente')).status, 409);
  assert.equal(store.read('reservas')[0]?.estado, 'pendiente');
  await store.mutate('bloqueos', (rows) => { rows.length = 0; });
  assert.equal((await request(path, 'PATCH', { estado: 'aprobada' }, 'agente')).status, 200);
});

test('cuentas inactivas y permisos retirados mientras una operación espera no pueden escribir', async (t) => {
  const { request, input, identities, reservations, auth, store } = await setup(t);
  const id = (await request('/reservations', 'POST', input, 'usuario')).body.reservation.id as string;
  const oldAgent = await auth.authenticate('agente');
  identities.get('agente')!.app_metadata.role = 'usuario';
  await assert.rejects(reservations.changeStatus(oldAgent, id, { estado: 'aprobada' }), (error: unknown) => error instanceof HttpError && error.status === 403);
  const oldUser = await auth.authenticate('usuario');
  await store.mutate('usuarios', (rows) => { rows.find((row) => row.id === 'usuario')!.estado = 'inactivo'; });
  await assert.rejects(reservations.create(oldUser, createReservationSchema.parse({ ...input, hora_inicio: '13:00', hora_fin: '14:00' })),
    (error: unknown) => error instanceof HttpError && error.status === 403);
  identities.get('agente')!.app_metadata.role = 'agente';
  const result = await request(`/agente/reservations/${id}/status`, 'PATCH', { estado: 'aprobada' }, 'agente');
  assert.equal(result.status, 409);
  assert.equal(result.body.error.code, 'SOLICITANTE_INACTIVO');
});

test('un fallo al guardar bloquea nuevas operaciones y restaura reserva y auditoría sin aprobación al reiniciar', async (t) => {
  const { request, resource, input, directory, store } = await setup(t);
  const id = (await request('/reservations', 'POST', input, 'usuario')).body.reservation.id as string;
  await rename(join(directory, 'reservas.json'), join(directory, 'reservas.backup'));
  await mkdir(join(directory, 'reservas.json'));
  assert.equal((await request(`/agente/reservations/${id}/status`, 'PATCH', { estado: 'aprobada' }, 'agente')).status, 503);
  assert.equal((await request('/reservations', 'POST', { ...input, hora_inicio: '13:00', hora_fin: '14:00' }, 'usuario')).status, 503);
  assert.throws(() => store.read('reservas'), StoreRecoveryError);
  const day = await request(`/resources/${resource.id}/availability?fecha=${date}`);
  assert.equal(day.status, 503);
  await rename(join(directory, 'reservas.json'), join(directory, 'destino-bloqueado'));
  const recovered = await JsonStore.open(directory);
  assert.equal(recovered.read('reservas').length, 1);
  assert.equal(recovered.read('reservas')[0]?.estado, 'pendiente');
  assert.equal(recovered.read('reservas')[0]?.revisado_por, null);
  assert.equal(recovered.read('auditoria').filter((row) => row.accion === 'reserva_aprobada').length, 0);
  assert.equal(JSON.parse(await readFile(join(directory, 'reservas.backup'), 'utf8')).length, 1);
});
