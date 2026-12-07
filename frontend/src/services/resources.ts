import type { AxiosInstance } from 'axios';
import type {
  AvailabilitySlot, CalendarDay, Category, DayAvailability, EquipmentAvailability, Resource, ResourceCalendar,
  ResourceFilters, ResourceType, SlotStatus,
} from '../types/index.js';
import { ApiError, api, record } from './api.js';

const STATUSES: readonly SlotStatus[] = ['libre', 'en_revision', 'ocupado', 'bloqueado'];
const datePattern = /^\d{4}-\d{2}-\d{2}$/;
const timePattern = /^([01]\d|2[0-3]):[0-5]\d$/;

function invalid(message = 'No pudimos interpretar la respuesta del catálogo.'): never {
  throw new ApiError(502, 'RESPUESTA_INVALIDA', message);
}

function text(value: unknown, max = 2000): string {
  if (typeof value !== 'string' || value.length > max) invalid();
  return value;
}

function integer(value: unknown, minimum = 0): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < minimum) invalid();
  return value;
}

function boolean(value: unknown): boolean {
  if (typeof value !== 'boolean') invalid();
  return value;
}

function timestamp(value: unknown): string {
  if (typeof value !== 'string' || Number.isNaN(Date.parse(value))) invalid();
  return value;
}

function date(value: unknown): string {
  if (typeof value !== 'string' || !datePattern.test(value)) invalid();
  return value;
}

function time(value: unknown): string {
  if (typeof value !== 'string' || !timePattern.test(value)) invalid();
  return value;
}

function resourceType(value: unknown): ResourceType {
  if (value !== 'espacio' && value !== 'equipo') invalid();
  return value;
}

export function parseCategory(value: unknown): Category {
  if (!record(value)) invalid();
  return {
    id: text(value.id, 128), nombre: text(value.nombre, 100), tipo: resourceType(value.tipo),
    activo: boolean(value.activo),
  };
}

export function parseResource(value: unknown): Resource {
  if (!record(value)) invalid();
  const total = integer(value.cantidad_total, 1);
  const available = integer(value.cantidad_disponible);
  if (available > total) invalid();
  if (value.estado !== 'disponible' && value.estado !== 'mantenimiento' && value.estado !== 'inactivo') invalid();
  if (value.imagen_url !== null && (typeof value.imagen_url !== 'string' || value.imagen_url.length > 2048)) invalid();
  return {
    id: text(value.id, 128), nombre: text(value.nombre, 120), descripcion: text(value.descripcion),
    tipo: resourceType(value.tipo), id_categoria: text(value.id_categoria, 128), ubicacion: text(value.ubicacion, 200),
    capacidad: integer(value.capacidad), cantidad_total: total, cantidad_disponible: available,
    imagen_url: value.imagen_url, estado: value.estado, activo: boolean(value.activo),
    created_at: timestamp(value.created_at), updated_at: timestamp(value.updated_at),
  };
}

export function parseAvailabilitySlot(value: unknown): AvailabilitySlot {
  if (!record(value) || !STATUSES.includes(value.estado as SlotStatus)) invalid();
  return { hora_inicio: time(value.hora_inicio), hora_fin: time(value.hora_fin), estado: value.estado as SlotStatus };
}

function slots(value: unknown): AvailabilitySlot[] {
  if (!Array.isArray(value)) invalid();
  return value.map(parseAvailabilitySlot);
}

function calendarDay(value: unknown): CalendarDay {
  if (!record(value)) invalid();
  return { fecha: date(value.fecha), bloqueado: boolean(value.bloqueado), franjas: slots(value.franjas) };
}

export function parseDayAvailability(value: unknown): DayAvailability {
  if (!record(value)) invalid();
  return {
    id_recurso: text(value.id_recurso, 128), fecha: date(value.fecha), zona_horaria: text(value.zona_horaria, 100),
    bloqueado: boolean(value.bloqueado), franjas: slots(value.franjas),
  };
}

export function parseResourceCalendar(value: unknown): ResourceCalendar {
  if (!record(value) || !Array.isArray(value.dias)) invalid();
  return {
    id_recurso: text(value.id_recurso, 128), desde: date(value.desde), hasta: date(value.hasta),
    zona_horaria: text(value.zona_horaria, 100), dias: value.dias.map(calendarDay),
  };
}

function query(filters: ResourceFilters): URLSearchParams {
  const params = new URLSearchParams();
  if (filters.tipo) params.set('tipo', filters.tipo);
  if (filters.categoria) params.set('categoria', filters.categoria);
  const search = filters.q?.trim();
  if (search) params.set('q', search);
  if (filters.disponible !== undefined) params.set('disponible', String(filters.disponible));
  return params;
}

export async function getCategories(signal?: AbortSignal, client: AxiosInstance = api): Promise<Category[]> {
  const { data } = await client.get<unknown>('/categories', { signal });
  if (!record(data) || !Array.isArray(data.categories)) invalid('No pudimos interpretar las categorías.');
  return data.categories.map(parseCategory);
}

export async function getResources(filters: ResourceFilters = {}, signal?: AbortSignal, client: AxiosInstance = api): Promise<Resource[]> {
  const { data } = await client.get<unknown>('/resources', { params: query(filters), signal });
  if (!record(data) || !Array.isArray(data.resources)) invalid();
  return data.resources.map(parseResource);
}

export async function getResource(id: string, signal?: AbortSignal, client: AxiosInstance = api): Promise<Resource> {
  const { data } = await client.get<unknown>(`/resources/${encodeURIComponent(id)}`, { signal });
  if (!record(data)) invalid();
  return parseResource(data.resource);
}

export async function getAvailability(id: string, fecha: string, signal?: AbortSignal, client: AxiosInstance = api): Promise<DayAvailability> {
  const { data } = await client.get<unknown>(`/resources/${encodeURIComponent(id)}/availability`, { params: { fecha }, signal });
  return parseDayAvailability(data);
}

export async function getCalendar(id: string, desde: string, hasta: string, signal?: AbortSignal, client: AxiosInstance = api): Promise<ResourceCalendar> {
  const { data } = await client.get<unknown>(`/resources/${encodeURIComponent(id)}/calendar`, { params: { desde, hasta }, signal });
  return parseResourceCalendar(data);
}

export function parseEquipmentAvailability(value: unknown): EquipmentAvailability {
  if (!record(value)) invalid();
  const total = integer(value.cantidad_total, 1);
  const available = integer(value.cantidad_disponible);
  if (available > total) invalid();
  if (value.estado !== 'disponible' && value.estado !== 'mantenimiento' && value.estado !== 'inactivo') invalid();
  const result: EquipmentAvailability = {
    id_recurso: text(value.id_recurso, 128),
    cantidad_total: total,
    cantidad_disponible: available,
    prestamos_activos: integer(value.prestamos_activos),
    cantidad_comprometida: integer(value.cantidad_comprometida),
    estado: value.estado,
  };
  if (value.desde !== undefined) result.desde = timestamp(value.desde);
  if (value.hasta !== undefined) result.hasta = timestamp(value.hasta);
  if (value.cantidad_proyectada !== undefined) result.cantidad_proyectada = integer(value.cantidad_proyectada);
  return result;
}

export async function getEquipmentAvailability(
  id: string, range?: { desde: string; hasta: string }, signal?: AbortSignal, client: AxiosInstance = api,
): Promise<EquipmentAvailability> {
  const params = range ? { desde: range.desde, hasta: range.hasta } : undefined;
  const { data } = await client.get<unknown>(`/resources/${encodeURIComponent(id)}/availability`, { params, signal });
  return parseEquipmentAvailability(data);
}
