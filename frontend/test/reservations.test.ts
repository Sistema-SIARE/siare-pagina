import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ApiError } from '../src/services/api.js';
import { cancelReservation, createReservation, getMyReservations, getReservation } from '../src/services/reservations.js';
import { reservation, resource, setupClient } from './helpers.js';

const input = {
  id_recurso: resource.id, fecha: '2026-12-10', hora_inicio: '10:00', hora_fin: '12:00',
  motivo: 'Presentación de proyectos', asistentes_estimados: 80,
};

test('crear una reserva envía el contrato y valida la respuesta privada', async (t) => {
  const { client, requests } = await setupClient(t, () => ({ status: 201, body: { reservation } }));
  const created = await createReservation(input, undefined, client);
  assert.deepEqual(requests[0]?.body, input);
  assert.equal(requests[0]?.method, 'POST');
  assert.equal(requests[0]?.path, '/reservations');
  assert.equal(created.estado, 'pendiente');
  assert.equal(created.solicitante?.nombre, 'Ana');
  assert.equal(created.recurso?.ubicacion, resource.ubicacion);
});

test('mis reservas, detalle y cancelación usan las rutas privadas esperadas', async (t) => {
  const cancelled = { ...reservation, estado: 'cancelada' };
  const { client, requests } = await setupClient(t, (req) => {
    if (req.path === '/reservations/mine') return { body: { reservations: [reservation] } };
    if (req.path === `/reservations/${reservation.id}/cancel`) return { body: { reservation: cancelled } };
    if (req.path === `/reservations/${reservation.id}`) return { body: { reservation } };
    return { status: 404, body: { error: { code: 'RESERVA_NO_ENCONTRADA', message: 'No existe.', details: {} } } };
  });

  assert.equal((await getMyReservations(undefined, client))[0]?.id, reservation.id);
  assert.equal((await getReservation(reservation.id, undefined, client)).motivo, input.motivo);
  assert.equal((await cancelReservation(reservation.id, undefined, client)).estado, 'cancelada');
  assert.equal(requests.find((request) => request.path.endsWith('/cancel'))?.method, 'POST');
});

test('una reserva con estado o solicitante inválido se rechaza', async (t) => {
  const first = await setupClient(t, () => ({ body: { reservation: { ...reservation, estado: 'perdida' } } }));
  await assert.rejects(getReservation(reservation.id, undefined, first.client),
    (error: unknown) => error instanceof ApiError && error.code === 'RESPUESTA_INVALIDA');

  const second = await setupClient(t, () => ({
    body: { reservation: { ...reservation, solicitante: { ...reservation.solicitante, tipo_usuario: 'visitante' } } },
  }));
  await assert.rejects(getReservation(reservation.id, undefined, second.client),
    (error: unknown) => error instanceof ApiError && error.code === 'RESPUESTA_INVALIDA');
});
