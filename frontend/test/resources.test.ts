import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ApiError } from '../src/services/api.js';
import { getAvailability, getCalendar, getCategories, getEquipmentAvailability, getResource, getResources } from '../src/services/resources.js';
import { category, equipment, resource, setupClient } from './helpers.js';

test('el catálogo consulta filtros y valida recursos, disponibilidad y calendario', async (t) => {
  const availability = {
    id_recurso: resource.id, fecha: '2026-12-10', zona_horaria: 'America/Mazatlan', bloqueado: false,
    franjas: [{ hora_inicio: '07:00', hora_fin: '08:00', estado: 'libre' }],
  };
  const calendar = {
    id_recurso: resource.id, desde: '2026-12-01', hasta: '2026-12-31', zona_horaria: 'America/Mazatlan',
    dias: [{ fecha: '2026-12-10', bloqueado: false, franjas: availability.franjas }],
  };
  const { client, requests } = await setupClient(t, (req) => {
    if (req.path === '/categories') return { body: { categories: [category] } };
    if (req.path === '/resources') return { body: { resources: [resource] } };
    if (req.path === '/resources/e1000000-0000-4000-8000-000000000001') return { body: { resource } };
    if (req.path.endsWith('/availability')) return { body: availability };
    if (req.path.endsWith('/calendar')) return { body: calendar };
    return { status: 404, body: { error: { code: 'NO_ENCONTRADO', message: 'No existe.', details: {} } } };
  });

  assert.deepEqual(await getCategories(undefined, client), [category]);
  const list = await getResources({ tipo: 'espacio', categoria: 'cat-auditorio', q: ' auditorio ', disponible: true }, undefined, client);
  assert.equal(list[0]?.nombre, 'Auditorio Principal');
  const query = requests.find((request) => request.path === '/resources')!.searchParams;
  assert.equal(query.get('tipo'), 'espacio');
  assert.equal(query.get('categoria'), 'cat-auditorio');
  assert.equal(query.get('q'), 'auditorio');
  assert.equal(query.get('disponible'), 'true');

  const detail = await getResource(resource.id, undefined, client);
  assert.equal(detail.id, resource.id);
  assert.equal((await getAvailability(resource.id, '2026-12-10', undefined, client)).franjas[0]?.estado, 'libre');
  const month = await getCalendar(resource.id, '2026-12-01', '2026-12-31', undefined, client);
  assert.equal(month.dias[0]?.fecha, '2026-12-10');
});

test('el servicio rechaza respuestas con forma inválida o estados desconocidos', async (t) => {
  const { client } = await setupClient(t, () => ({
    body: { resources: [{ ...resource, capacidad: 'doscientos' }] },
  }));
  await assert.rejects(getResources({}, undefined, client),
    (error: unknown) => error instanceof ApiError && error.status === 502 && error.code === 'RESPUESTA_INVALIDA');

  const second = await setupClient(t, () => ({
    body: { id_recurso: resource.id, fecha: '2026-12-10', zona_horaria: 'America/Mazatlan', bloqueado: false,
      franjas: [{ hora_inicio: '07:00', hora_fin: '08:00', estado: 'cancelado' }] },
  }));
  await assert.rejects(getAvailability(resource.id, '2026-12-10', undefined, second.client),
    (error: unknown) => error instanceof ApiError && error.code === 'RESPUESTA_INVALIDA');
});

test('el identificador se codifica en la ruta del recurso', async (t) => {
  const { client, requests } = await setupClient(t, () => ({ body: { resource } }));
  await getResource('auditorio/principal', undefined, client);
  assert.equal(requests[0]?.path, '/resources/auditorio%2Fprincipal');
});

test('disponibilidad de equipo consulta resumen y proyección de intervalo', async (t) => {
  const { client, requests } = await setupClient(t, (req) => {
    const hasRange = req.searchParams.has('desde') && req.searchParams.has('hasta');
    return {
      body: {
        id_recurso: equipment.id, cantidad_total: 5, cantidad_disponible: 4,
        prestamos_activos: 1, cantidad_comprometida: 1, estado: 'disponible',
        ...(hasRange ? { desde: req.searchParams.get('desde'), hasta: req.searchParams.get('hasta'), cantidad_proyectada: 2 } : {}),
      },
    };
  });
  const base = await getEquipmentAvailability(equipment.id, undefined, undefined, client);
  assert.equal(base.cantidad_comprometida, 1);
  assert.equal(base.cantidad_proyectada, undefined);

  const ranged = await getEquipmentAvailability(equipment.id, {
    desde: '2026-12-10T16:00:00.000Z', hasta: '2026-12-10T20:00:00.000Z',
  }, undefined, client);
  assert.equal(ranged.cantidad_proyectada, 2);
  assert.equal(requests[1]?.searchParams.get('desde'), '2026-12-10T16:00:00.000Z');
});
