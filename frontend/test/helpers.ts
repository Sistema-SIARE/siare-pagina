import { createServer, type IncomingHttpHeaders } from 'node:http';
import type { TestContext } from 'node:test';
import { createApiClient } from '../src/services/api.js';

export interface TestRequest {
  path: string;
  method: string;
  headers: IncomingHttpHeaders;
  body: unknown;
  searchParams: URLSearchParams;
}
export interface TestReply { status?: number; body?: unknown }
export type TestHandler = (request: TestRequest) => TestReply | Promise<TestReply>;

export async function setupClient(t: TestContext, handler: TestHandler) {
  const requests: TestRequest[] = [];
  const server = createServer(async (req, res) => {
    let raw = '';
    for await (const chunk of req) raw += chunk;
    let body: unknown;
    try { body = raw ? JSON.parse(raw) : undefined; } catch { body = raw; }
    const url = new URL(req.url ?? '/', 'http://127.0.0.1');
    const request: TestRequest = {
      path: url.pathname, method: req.method ?? 'GET', headers: req.headers, body, searchParams: url.searchParams,
    };
    requests.push(request);
    const reply = await handler(request);
    res.writeHead(reply.status ?? 200, { 'content-type': 'application/json' });
    res.end(reply.body === undefined ? '' : JSON.stringify(reply.body));
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('No se pudo iniciar el servidor de prueba.');
  t.after(() => new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));
  return { client: createApiClient(`http://127.0.0.1:${address.port}`), requests };
}

export const category = { id: 'cat-auditorio', nombre: 'Auditorio', tipo: 'espacio', activo: true };
export const resource = {
  id: 'e1000000-0000-4000-8000-000000000001', nombre: 'Auditorio Principal',
  descripcion: 'Espacio para conferencias.', tipo: 'espacio', id_categoria: 'cat-auditorio',
  ubicacion: 'Edificio A, planta baja', capacidad: 200, cantidad_total: 1, cantidad_disponible: 1,
  imagen_url: null, estado: 'disponible', activo: true,
  created_at: '2026-01-01T00:00:00.000Z', updated_at: '2026-01-01T00:00:00.000Z',
};
export const reservation = {
  id: 'b1000000-0000-4000-8000-000000000001', id_recurso: resource.id, id_usuario: 'user-profile',
  fecha: '2026-12-10', hora_inicio: '10:00', hora_fin: '12:00', motivo: 'Presentación de proyectos',
  asistentes_estimados: 80, estado: 'pendiente', motivo_rechazo: null, revisado_por: null, revisado_en: null,
  created_at: '2026-12-06T18:00:00.000Z', updated_at: '2026-12-06T18:00:00.000Z',
  solicitante: { nombre: 'Ana', apellidos: 'Pérez', tipo_usuario: 'docente' },
  recurso: { nombre: resource.nombre, ubicacion: resource.ubicacion },
};
