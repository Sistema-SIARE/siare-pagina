import type { AxiosInstance } from 'axios';
import type {
  AdminCategoryInput, AdminCreateResourceInput, AdminCreateUserInput, AdminStats, AdminUpdateResourceInput,
  AdminUpdateUserInput, AdminUserFilters, AuditEvent, AuditPage, AuditQuery, Category, EquipmentDemandRow,
  LoansReport, LoanStatus, PeakHourRow, ReservationStatus, Resource, ResourceFilters, Role, SpaceUsageRow,
  TipoUsuario, UsageReport, UserProfile,
} from '../types/index.js';
import { ApiError, api, record } from './api.js';
import { parseCategory, parseResource } from './resources.js';

const ROLES: readonly Role[] = ['usuario', 'agente', 'administrador'];
const USER_TYPES: readonly TipoUsuario[] = ['alumno', 'docente', 'directivo', 'administrativo'];
const RES_STATES: readonly ReservationStatus[] = ['pendiente', 'aprobada', 'en_curso', 'finalizada', 'rechazada', 'cancelada'];
const LOAN_STATES: readonly LoanStatus[] = ['pendiente', 'autorizado', 'entregado', 'devuelto', 'rechazado', 'cancelado'];

function invalid(message = 'No pudimos interpretar la respuesta administrativa.'): never {
  throw new ApiError(502, 'RESPUESTA_INVALIDA', message);
}

function text(value: unknown, max = 2000): string {
  if (typeof value !== 'string' || value.length > max) invalid();
  return value;
}

function requiredText(value: unknown, max = 2000): string {
  if (typeof value !== 'string' || !value.trim() || value.length > max) invalid();
  return value;
}

function nonNegInt(value: unknown): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) invalid();
  return value;
}

function nonNegNum(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) invalid();
  return value;
}

function timestamp(value: unknown): string {
  if (typeof value !== 'string' || Number.isNaN(Date.parse(value))) invalid();
  return value;
}

function countMap<T extends string>(value: unknown, keys: readonly T[]): Record<T, number> {
  if (!record(value)) invalid();
  const out = {} as Record<T, number>;
  for (const key of keys) out[key] = nonNegInt(value[key]);
  return out;
}

export function parseUserProfile(value: unknown): UserProfile {
  if (!record(value) || !ROLES.includes(value.rol as Role) || !USER_TYPES.includes(value.tipo_usuario as TipoUsuario)) invalid();
  if (value.estado !== 'activo' && value.estado !== 'inactivo') invalid();
  return {
    id: requiredText(value.id, 128),
    auth_id: requiredText(value.auth_id, 128),
    nombre: requiredText(value.nombre, 100),
    apellidos: requiredText(value.apellidos, 100),
    correo: requiredText(value.correo, 254),
    matricula: text(value.matricula, 100),
    telefono: text(value.telefono, 50),
    tipo_usuario: value.tipo_usuario as TipoUsuario,
    rol: value.rol as Role,
    departamento: text(value.departamento, 100),
    estado: value.estado,
    created_at: timestamp(value.created_at),
  };
}

export async function getAdminUsers(
  filters: AdminUserFilters = {}, signal?: AbortSignal, client: AxiosInstance = api,
): Promise<UserProfile[]> {
  const params = new URLSearchParams();
  if (filters.rol) params.set('rol', filters.rol);
  if (filters.tipo_usuario) params.set('tipo_usuario', filters.tipo_usuario);
  if (filters.estado) params.set('estado', filters.estado);
  const q = filters.q?.trim();
  if (q) params.set('q', q);
  const { data } = await client.get<unknown>('/admin/users', { params, signal });
  if (!record(data) || !Array.isArray(data.users)) invalid('No pudimos interpretar los usuarios.');
  return data.users.map(parseUserProfile);
}

export async function createAdminUser(
  input: AdminCreateUserInput, signal?: AbortSignal, client: AxiosInstance = api,
): Promise<{ user: UserProfile; requires_email_confirmation: boolean; confirmation_sent: boolean }> {
  const { data } = await client.post<unknown>('/admin/users', input, { signal });
  if (!record(data) || typeof data.confirmation_sent !== 'boolean') invalid();
  return {
    user: parseUserProfile(data.user),
    requires_email_confirmation: Boolean(data.requires_email_confirmation),
    confirmation_sent: data.confirmation_sent,
  };
}

export async function updateAdminUser(
  id: string, input: AdminUpdateUserInput, signal?: AbortSignal, client: AxiosInstance = api,
): Promise<UserProfile> {
  const { data } = await client.patch<unknown>(`/admin/users/${encodeURIComponent(id)}`, input, { signal });
  if (!record(data)) invalid();
  return parseUserProfile(data.user);
}

export async function deactivateAdminUser(id: string, signal?: AbortSignal, client: AxiosInstance = api): Promise<UserProfile> {
  const { data } = await client.delete<unknown>(`/admin/users/${encodeURIComponent(id)}`, { signal });
  if (!record(data)) invalid();
  return parseUserProfile(data.user);
}

export async function getAdminResources(
  filters: ResourceFilters = {}, signal?: AbortSignal, client: AxiosInstance = api,
): Promise<Resource[]> {
  const params = new URLSearchParams();
  if (filters.tipo) params.set('tipo', filters.tipo);
  if (filters.categoria) params.set('categoria', filters.categoria);
  const q = filters.q?.trim();
  if (q) params.set('q', q);
  if (filters.disponible !== undefined) params.set('disponible', String(filters.disponible));
  const { data } = await client.get<unknown>('/admin/resources', { params, signal });
  if (!record(data) || !Array.isArray(data.resources)) invalid();
  return data.resources.map(parseResource);
}

export async function createAdminResource(
  input: AdminCreateResourceInput, signal?: AbortSignal, client: AxiosInstance = api,
): Promise<Resource> {
  const { data } = await client.post<unknown>('/admin/resources', input, { signal });
  if (!record(data)) invalid();
  return parseResource(data.resource);
}

export async function updateAdminResource(
  id: string, input: AdminUpdateResourceInput, signal?: AbortSignal, client: AxiosInstance = api,
): Promise<Resource> {
  const { data } = await client.put<unknown>(`/admin/resources/${encodeURIComponent(id)}`, input, { signal });
  if (!record(data)) invalid();
  return parseResource(data.resource);
}

export async function deactivateAdminResource(id: string, signal?: AbortSignal, client: AxiosInstance = api): Promise<Resource> {
  const { data } = await client.delete<unknown>(`/admin/resources/${encodeURIComponent(id)}`, { signal });
  if (!record(data)) invalid();
  return parseResource(data.resource);
}

export async function uploadAdminResourceImage(
  id: string, file: File, signal?: AbortSignal, client: AxiosInstance = api,
): Promise<Resource> {
  const form = new FormData();
  form.append('image', file);
  const { data } = await client.post<unknown>(`/admin/resources/${encodeURIComponent(id)}/image`, form, {
    signal,
    headers: { 'Content-Type': undefined },
  });
  if (!record(data)) invalid();
  return parseResource(data.resource);
}

export async function getAdminCategories(signal?: AbortSignal, client: AxiosInstance = api): Promise<Category[]> {
  const { data } = await client.get<unknown>('/admin/categories', { signal });
  if (!record(data) || !Array.isArray(data.categories)) invalid();
  return data.categories.map(parseCategory);
}

export async function createAdminCategory(
  input: AdminCategoryInput, signal?: AbortSignal, client: AxiosInstance = api,
): Promise<Category> {
  const { data } = await client.post<unknown>('/admin/categories', input, { signal });
  if (!record(data)) invalid();
  return parseCategory(data.category);
}

export async function updateAdminCategory(
  id: string, input: AdminCategoryInput, signal?: AbortSignal, client: AxiosInstance = api,
): Promise<Category> {
  const { data } = await client.put<unknown>(`/admin/categories/${encodeURIComponent(id)}`, input, { signal });
  if (!record(data)) invalid();
  return parseCategory(data.category);
}

export async function deactivateAdminCategory(id: string, signal?: AbortSignal, client: AxiosInstance = api): Promise<Category> {
  const { data } = await client.delete<unknown>(`/admin/categories/${encodeURIComponent(id)}`, { signal });
  if (!record(data)) invalid();
  return parseCategory(data.category);
}

export async function getAdminStats(signal?: AbortSignal, client: AxiosInstance = api): Promise<AdminStats> {
  const { data } = await client.get<unknown>('/admin/stats', { signal });
  if (!record(data) || !record(data.usuarios) || !record(data.recursos) || !record(data.reservas) || !record(data.prestamos)) invalid();
  return {
    generado_en: timestamp(data.generado_en),
    zona_horaria: requiredText(data.zona_horaria, 100),
    usuarios: {
      total: nonNegInt(data.usuarios.total),
      activos: nonNegInt(data.usuarios.activos),
      por_rol: countMap(data.usuarios.por_rol, ROLES),
    },
    recursos: {
      total: nonNegInt(data.recursos.total),
      activos: nonNegInt(data.recursos.activos),
      espacios: nonNegInt(data.recursos.espacios),
      equipos: nonNegInt(data.recursos.equipos),
    },
    reservas: {
      total: nonNegInt(data.reservas.total),
      por_estado: countMap(data.reservas.por_estado, RES_STATES),
    },
    prestamos: {
      total: nonNegInt(data.prestamos.total),
      activos: nonNegInt(data.prestamos.activos),
      vencidos: nonNegInt(data.prestamos.vencidos),
      devueltos: nonNegInt(data.prestamos.devueltos),
      por_estado: countMap(data.prestamos.por_estado, LOAN_STATES),
    },
  };
}

function parseSpaceUsage(value: unknown): SpaceUsageRow {
  if (!record(value)) invalid();
  return {
    id_recurso: requiredText(value.id_recurso, 128),
    nombre: requiredText(value.nombre, 200),
    total: nonNegInt(value.total),
    por_estado: countMap(value.por_estado, RES_STATES),
    horas_solicitadas: nonNegNum(value.horas_solicitadas),
    horas_confirmadas: nonNegNum(value.horas_confirmadas),
  };
}

function parsePeakHour(value: unknown): PeakHourRow {
  if (!record(value)) invalid();
  return {
    hora: requiredText(value.hora, 16),
    minutos_reservados: nonNegInt(value.minutos_reservados),
    reservas: nonNegInt(value.reservas),
  };
}

export async function getUsageReport(
  desde: string, hasta: string, signal?: AbortSignal, client: AxiosInstance = api,
): Promise<UsageReport> {
  const { data } = await client.get<unknown>('/admin/reports/usage', { params: { desde, hasta }, signal });
  if (!record(data) || !record(data.periodo) || !Array.isArray(data.por_espacio) || !Array.isArray(data.horas_pico)) invalid();
  return {
    generado_en: timestamp(data.generado_en),
    periodo: {
      desde: requiredText(data.periodo.desde, 20),
      hasta: requiredText(data.periodo.hasta, 20),
      zona_horaria: requiredText(data.periodo.zona_horaria, 100),
    },
    total: nonNegInt(data.total),
    por_estado: countMap(data.por_estado, RES_STATES),
    horas_solicitadas: nonNegNum(data.horas_solicitadas),
    horas_confirmadas: nonNegNum(data.horas_confirmadas),
    por_espacio: data.por_espacio.map(parseSpaceUsage),
    horas_pico: data.horas_pico.map(parsePeakHour),
  };
}

function parseEquipmentDemand(value: unknown): EquipmentDemandRow {
  if (!record(value)) invalid();
  return {
    id_recurso: requiredText(value.id_recurso, 128),
    nombre: requiredText(value.nombre, 200),
    solicitudes: nonNegInt(value.solicitudes),
    unidades_solicitadas: nonNegInt(value.unidades_solicitadas),
    unidades_autorizadas: nonNegInt(value.unidades_autorizadas),
    unidades_devueltas: nonNegInt(value.unidades_devueltas),
  };
}

export async function getLoansReport(
  desde: string, hasta: string, signal?: AbortSignal, client: AxiosInstance = api,
): Promise<LoansReport> {
  const { data } = await client.get<unknown>('/admin/reports/loans', { params: { desde, hasta }, signal });
  if (!record(data) || !record(data.periodo) || !Array.isArray(data.equipos_mas_solicitados)) invalid();
  return {
    generado_en: timestamp(data.generado_en),
    periodo: {
      desde: requiredText(data.periodo.desde, 20),
      hasta: requiredText(data.periodo.hasta, 20),
      zona_horaria: requiredText(data.periodo.zona_horaria, 100),
    },
    total: nonNegInt(data.total),
    por_estado: countMap(data.por_estado, LOAN_STATES),
    activos: nonNegInt(data.activos),
    vencidos: nonNegInt(data.vencidos),
    devueltos: nonNegInt(data.devueltos),
    equipos_mas_solicitados: data.equipos_mas_solicitados.map(parseEquipmentDemand),
  };
}

function parseAuditEvent(value: unknown): AuditEvent {
  if (!record(value) || !record(value.detalle)) invalid();
  return {
    id: requiredText(value.id, 128),
    id_usuario: requiredText(value.id_usuario, 128),
    accion: requiredText(value.accion, 64),
    entidad: requiredText(value.entidad, 64),
    id_entidad: requiredText(value.id_entidad, 128),
    detalle: value.detalle,
    created_at: timestamp(value.created_at),
  };
}

export async function getAdminAudit(
  query: AuditQuery = {}, signal?: AbortSignal, client: AxiosInstance = api,
): Promise<AuditPage> {
  const params = new URLSearchParams();
  if (query.desde && query.hasta) {
    params.set('desde', query.desde);
    params.set('hasta', query.hasta);
  }
  if (query.accion?.trim()) params.set('accion', query.accion.trim());
  if (query.entidad) params.set('entidad', query.entidad);
  if (query.id_usuario?.trim()) params.set('id_usuario', query.id_usuario.trim());
  if (query.id_entidad?.trim()) params.set('id_entidad', query.id_entidad.trim());
  if (query.page) params.set('page', String(query.page));
  if (query.limit) params.set('limit', String(query.limit));
  const { data } = await client.get<unknown>('/admin/audit', { params, signal });
  if (!record(data) || !Array.isArray(data.events) || !record(data.pagination)) invalid();
  return {
    events: data.events.map(parseAuditEvent),
    pagination: {
      page: nonNegInt(data.pagination.page),
      limit: nonNegInt(data.pagination.limit),
      total: nonNegInt(data.pagination.total),
      pages: nonNegInt(data.pagination.pages),
    },
  };
}

/** Neutraliza fórmulas de hojas de cálculo al exportar CSV desde el navegador. */
export function buildCsv(headers: readonly string[], rows: readonly (readonly (string | number)[])[]): string {
  const escapeCell = (cell: string | number) => {
    let textValue = String(cell);
    if (/^[=+\-@\t\r]/.test(textValue)) textValue = `'${textValue}`;
    return `"${textValue.replace(/"/g, '""')}"`;
  };
  return [headers.map(escapeCell).join(','), ...rows.map((row) => row.map(escapeCell).join(','))].join('\r\n');
}

