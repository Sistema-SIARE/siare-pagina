import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ApiError } from '../src/services/api.js';
import {
  buildCsv, createAdminCategory, createAdminResource, createAdminUser, deactivateAdminUser, getAdminAudit,
  getAdminStats, getAdminUsers, getLoansReport, getUsageReport, updateAdminResource, updateAdminUser,
} from '../src/services/admin.js';
import { category, resource, setupClient } from './helpers.js';

const userProfile = {
  id: 'u-1', auth_id: 'auth-1', nombre: 'Luis', apellidos: 'García', correo: 'luis@uadeo.mx',
  matricula: '202099', telefono: '6671000000', tipo_usuario: 'docente', rol: 'agente',
  departamento: 'Sistemas', estado: 'activo', created_at: '2026-01-01T00:00:00.000Z',
};

test('gestión administrativa de usuarios envía filtros, alta, edición y baja', async (t) => {
  const { client, requests } = await setupClient(t, (req) => {
    if (req.path === '/admin/users' && req.method === 'GET') return { body: { users: [userProfile] } };
    if (req.path === '/admin/users' && req.method === 'POST') {
      return { status: 201, body: { user: userProfile, requires_email_confirmation: true, confirmation_sent: true } };
    }
    if (req.path === `/admin/users/${userProfile.id}` && req.method === 'PATCH') {
      return { body: { user: { ...userProfile, rol: 'administrador' } } };
    }
    if (req.path === `/admin/users/${userProfile.id}` && req.method === 'DELETE') {
      return { body: { user: { ...userProfile, estado: 'inactivo' } } };
    }
    return { status: 404, body: { error: { code: 'NO_ENCONTRADO', message: 'No existe.', details: {} } } };
  });

  const list = await getAdminUsers({ rol: 'agente', q: 'luis' }, undefined, client);
  assert.equal(list[0]?.correo, 'luis@uadeo.mx');
  assert.equal(requests[0]?.searchParams.get('rol'), 'agente');

  const created = await createAdminUser({
    email: 'luis@uadeo.mx', password: 'Password123!', nombre: 'Luis', apellidos: 'García',
    matricula: '202099', telefono: '', departamento: 'Sistemas', tipo_usuario: 'docente', rol: 'agente',
  }, undefined, client);
  assert.equal(created.confirmation_sent, true);
  assert.equal((await updateAdminUser(userProfile.id, { rol: 'administrador' }, undefined, client)).rol, 'administrador');
  assert.equal((await deactivateAdminUser(userProfile.id, undefined, client)).estado, 'inactivo');
});

test('gestión administrativa de recursos y categorías valida contratos', async (t) => {
  const { client, requests } = await setupClient(t, (req) => {
    if (req.path === '/admin/categories' && req.method === 'POST') return { status: 201, body: { category } };
    if (req.path === '/admin/resources' && req.method === 'POST') return { status: 201, body: { resource } };
    if (req.path === `/admin/resources/${resource.id}` && req.method === 'PUT') return { body: { resource } };
    return { status: 404, body: { error: { code: 'NO_ENCONTRADO', message: 'No existe.', details: {} } } };
  });

  assert.equal((await createAdminCategory({ nombre: 'Auditorio', tipo: 'espacio', activo: true }, undefined, client)).id, category.id);
  assert.equal((await createAdminResource({
    nombre: resource.nombre, descripcion: resource.descripcion, tipo: 'espacio', id_categoria: category.id,
    ubicacion: resource.ubicacion, capacidad: 200, cantidad_total: 1, estado: 'disponible', activo: true,
  }, undefined, client)).id, resource.id);
  await updateAdminResource(resource.id, {
    nombre: resource.nombre, descripcion: resource.descripcion, tipo: 'espacio',
    id_categoria: category.id, ubicacion: resource.ubicacion, capacidad: 150,
  }, undefined, client);
  assert.equal(requests[2]?.method, 'PUT');
});

test('estadísticas, reportes, auditoría y exportación CSV segura', async (t) => {
  const resCounts = { pendiente: 1, aprobada: 2, en_curso: 0, finalizada: 3, rechazada: 0, cancelada: 1 };
  const loanCounts = { pendiente: 1, autorizado: 1, entregado: 0, devuelto: 2, rechazado: 0, cancelado: 0 };
  const { client } = await setupClient(t, (req) => {
    if (req.path === '/admin/stats') {
      return {
        body: {
          generado_en: '2026-12-06T20:00:00.000Z', zona_horaria: 'America/Mazatlan',
          usuarios: { total: 10, activos: 9, por_rol: { usuario: 7, agente: 2, administrador: 1 } },
          recursos: { total: 6, activos: 5, espacios: 3, equipos: 3 },
          reservas: { total: 7, por_estado: resCounts },
          prestamos: { total: 4, activos: 1, vencidos: 0, devueltos: 2, por_estado: loanCounts },
        },
      };
    }
    if (req.path === '/admin/reports/usage') {
      return {
        body: {
          generado_en: '2026-12-06T20:00:00.000Z', periodo: { desde: '2026-12-01', hasta: '2026-12-06', zona_horaria: 'America/Mazatlan' },
          total: 7, por_estado: resCounts, horas_solicitadas: 14, horas_confirmadas: 10,
          por_espacio: [{ id_recurso: resource.id, nombre: resource.nombre, total: 7, por_estado: resCounts, horas_solicitadas: 14, horas_confirmadas: 10 }],
          horas_pico: [{ hora: '10:00', minutos_reservados: 180, reservas: 3 }],
        },
      };
    }
    if (req.path === '/admin/reports/loans') {
      return {
        body: {
          generado_en: '2026-12-06T20:00:00.000Z', periodo: { desde: '2026-12-01', hasta: '2026-12-06', zona_horaria: 'America/Mazatlan' },
          total: 4, por_estado: loanCounts, activos: 1, vencidos: 0, devueltos: 2,
          equipos_mas_solicitados: [{ id_recurso: 'eq-1', nombre: 'Proyector', solicitudes: 2, unidades_solicitadas: 4, unidades_autorizadas: 3, unidades_devueltas: 2 }],
        },
      };
    }
    if (req.path === '/admin/audit') {
      return {
        body: {
          events: [{ id: 'ev-1', id_usuario: 'u-1', accion: 'reserva_aprobada', entidad: 'reserva', id_entidad: 'r-1', detalle: { estado_actual: 'aprobada' }, created_at: '2026-12-06T20:00:00.000Z' }],
          pagination: { page: 1, limit: 25, total: 1, pages: 1 },
        },
      };
    }
    return { status: 404, body: { error: { code: 'NO_ENCONTRADO', message: 'No existe.', details: {} } } };
  });

  assert.equal((await getAdminStats(undefined, client)).usuarios.activos, 9);
  assert.equal((await getUsageReport('2026-12-01', '2026-12-06', undefined, client)).horas_confirmadas, 10);
  assert.equal((await getLoansReport('2026-12-01', '2026-12-06', undefined, client)).devueltos, 2);
  assert.equal((await getAdminAudit({ entidad: 'reserva', page: 1, limit: 25 }, undefined, client)).events[0]?.accion, 'reserva_aprobada');

  const csv = buildCsv(['Nombre', 'Total'], [['=SUM(A1:A2)', 5]]);
  assert.match(csv, /"'=SUM\(A1:A2\)"/);

  const badStats = await setupClient(t, () => ({ body: { usuarios: {} } }));
  await assert.rejects(getAdminStats(undefined, badStats.client),
    (error: unknown) => error instanceof ApiError && error.code === 'RESPUESTA_INVALIDA');
});

