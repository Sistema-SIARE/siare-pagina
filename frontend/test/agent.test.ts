import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ApiError } from '../src/services/api.js';
import {
  adjustAgentInventory, authorizeAgentLoan, cancelAgentLoan, changeAgentReservationStatus, deliverAgentLoan,
  getAgentInventory, getAgentLoans, getAgentReservations, rejectAgentLoan, returnAgentLoan,
} from '../src/services/agent.js';
import { equipment, loan, reservation, setupClient } from './helpers.js';

test('bandeja de reservas del agente envía filtros y transiciones permitidas', async (t) => {
  const approved = { ...reservation, estado: 'aprobada', revisado_por: 'agent-1', revisado_en: '2026-12-06T19:00:00.000Z' };
  const { client, requests } = await setupClient(t, (req) => {
    if (req.path === '/agente/reservations') return { body: { reservations: [reservation] } };
    if (req.path === `/agente/reservations/${reservation.id}/status`) return { body: { reservation: approved } };
    return { status: 404, body: { error: { code: 'NO_ENCONTRADO', message: 'No existe.', details: {} } } };
  });

  const rows = await getAgentReservations({ estado: 'pendiente', fecha: '2026-12-10' }, undefined, client);
  assert.equal(rows[0]?.id, reservation.id);
  assert.equal(requests[0]?.searchParams.get('estado'), 'pendiente');
  assert.equal(requests[0]?.searchParams.get('fecha'), '2026-12-10');

  const updated = await changeAgentReservationStatus(reservation.id, { estado: 'aprobada' }, undefined, client);
  assert.equal(updated.estado, 'aprobada');
  assert.deepEqual(requests[1]?.body, { estado: 'aprobada' });
});

test('bandeja de préstamos del agente cubre autorizar, rechazar, entregar, cancelar y devolver', async (t) => {
  const authorized = {
    ...loan, estado: 'autorizado', id_agente: 'agent-1',
    receptor_nombre: 'Ana Pérez', receptor_matricula: '202011', receptor_correo: 'ana@uadeo.mx',
  };
  const { client, requests } = await setupClient(t, (req) => {
    if (req.path === '/agente/loans') return { body: { loans: [loan] } };
    if (req.path.endsWith('/authorize')) return { body: { loan: authorized } };
    if (req.path.endsWith('/reject')) return { body: { loan: { ...loan, estado: 'rechazado', motivo_rechazo: 'Sin cupo' } } };
    if (req.path.endsWith('/deliver')) return { body: { loan: { ...authorized, estado: 'entregado' } } };
    if (req.path.endsWith('/cancel')) return { body: { loan: { ...authorized, estado: 'cancelado' } } };
    if (req.path.endsWith('/return')) return { body: { loan: { ...authorized, estado: 'devuelto', condicion_devolucion: 'buena' } } };
    return { status: 404, body: { error: { code: 'NO_ENCONTRADO', message: 'No existe.', details: {} } } };
  });

  assert.equal((await getAgentLoans('pendiente', undefined, client)).length, 1);
  assert.equal((await authorizeAgentLoan(loan.id, {
    fecha_salida: loan.fecha_salida,
    fecha_devolucion_esperada: loan.fecha_devolucion_esperada,
    receptor_nombre: 'Ana Pérez',
    receptor_matricula: '202011',
    receptor_correo: 'ana@uadeo.mx',
  }, undefined, client)).estado, 'autorizado');
  assert.equal((await rejectAgentLoan(loan.id, 'Sin cupo', undefined, client)).estado, 'rechazado');
  assert.equal((await deliverAgentLoan(loan.id, undefined, client)).estado, 'entregado');
  assert.equal((await cancelAgentLoan(loan.id, undefined, client)).estado, 'cancelado');
  assert.equal((await returnAgentLoan(loan.id, { condicion_devolucion: 'buena', observaciones_devolucion: '' }, undefined, client)).estado, 'devuelto');
  assert.equal(requests.filter((req) => req.method === 'PATCH').length, 5);
});

test('inventario del agente valida campos comprometidos y ajusta existencias', async (t) => {
  const item = { ...equipment, cantidad_comprometida: 1, cantidad_fuera_de_servicio: 0 };
  const { client, requests } = await setupClient(t, (req) => {
    if (req.path === '/agente/inventory' && req.method === 'GET') return { body: { inventory: [item] } };
    if (req.path === `/agente/inventory/${equipment.id}` && req.method === 'PATCH') {
      return { body: { resource: { ...equipment, cantidad_total: 6, cantidad_disponible: 5 } } };
    }
    return { status: 404, body: { error: { code: 'NO_ENCONTRADO', message: 'No existe.', details: {} } } };
  });

  const list = await getAgentInventory(undefined, client);
  assert.equal(list[0]?.cantidad_comprometida, 1);

  const adjusted = await adjustAgentInventory(equipment.id, { cantidad_total: 6, cantidad_disponible: 5 }, undefined, client);
  assert.equal(adjusted.cantidad_total, 6);
  assert.deepEqual(requests[1]?.body, { cantidad_total: 6, cantidad_disponible: 5 });

  const invalid = await setupClient(t, () => ({ body: { inventory: [{ ...equipment, cantidad_comprometida: 'uno' }] } }));
  await assert.rejects(getAgentInventory(undefined, invalid.client),
    (error: unknown) => error instanceof ApiError && error.code === 'RESPUESTA_INVALIDA');
});

