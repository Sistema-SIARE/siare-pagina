import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ApiError } from '../src/services/api.js';
import { cancelMyLoan, createLoan, getLoan, getMyLoans } from '../src/services/loans.js';
import { equipment, loan, setupClient } from './helpers.js';

const input = {
  fecha_salida: '2026-12-10T16:00:00.000Z',
  fecha_devolucion_esperada: '2026-12-10T20:00:00.000Z',
  motivo: 'Presentación de tesis',
  items: [{ id_recurso: equipment.id, cantidad: 2 }],
};

test('crear préstamo envía el contrato y valida la respuesta privada', async (t) => {
  const { client, requests } = await setupClient(t, () => ({ status: 201, body: { loan } }));
  const created = await createLoan(input, undefined, client);
  assert.deepEqual(requests[0]?.body, input);
  assert.equal(requests[0]?.method, 'POST');
  assert.equal(requests[0]?.path, '/loans');
  assert.equal(created.estado, 'pendiente');
  assert.equal(created.items[0]?.nombre, equipment.nombre);
});

test('mis préstamos, detalle y cancelación usan las rutas privadas esperadas', async (t) => {
  const cancelled = { ...loan, estado: 'cancelado' };
  const { client, requests } = await setupClient(t, (req) => {
    if (req.path === '/loans/mine') return { body: { loans: [loan] } };
    if (req.path === `/loans/${loan.id}/cancel`) return { body: { loan: cancelled } };
    if (req.path === `/loans/${loan.id}`) return { body: { loan } };
    return { status: 404, body: { error: { code: 'PRESTAMO_NO_ENCONTRADO', message: 'No existe.', details: {} } } };
  });

  assert.equal((await getMyLoans(undefined, client))[0]?.id, loan.id);
  assert.equal((await getLoan(loan.id, undefined, client)).motivo, input.motivo);
  assert.equal((await cancelMyLoan(loan.id, undefined, client)).estado, 'cancelado');
  assert.equal(requests.find((req) => req.path.endsWith('/cancel'))?.method, 'POST');
});

test('rechaza préstamos con estado inválido o sin ítems', async (t) => {
  const badStatus = await setupClient(t, () => ({ body: { loan: { ...loan, estado: 'prestado' } } }));
  await assert.rejects(getLoan(loan.id, undefined, badStatus.client),
    (error: unknown) => error instanceof ApiError && error.code === 'RESPUESTA_INVALIDA');

  const emptyItems = await setupClient(t, () => ({ body: { loan: { ...loan, items: [] } } }));
  await assert.rejects(getLoan(loan.id, undefined, emptyItems.client),
    (error: unknown) => error instanceof ApiError && error.code === 'RESPUESTA_INVALIDA');
});

