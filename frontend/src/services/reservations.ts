import type { AxiosInstance } from 'axios';
import type {
  CreateReservationInput, ReservationRequester, ReservationResource, ReservationStatus, ReservationView, TipoUsuario,
} from '../types/index.js';
import { ApiError, api, record } from './api.js';

const STATUSES: readonly ReservationStatus[] = ['pendiente', 'aprobada', 'en_curso', 'finalizada', 'rechazada', 'cancelada'];
const TYPES: readonly TipoUsuario[] = ['alumno', 'docente', 'directivo', 'administrativo'];
const datePattern = /^\d{4}-\d{2}-\d{2}$/;
const timePattern = /^([01]\d|2[0-3]):[0-5]\d$/;

function invalid(message = 'No pudimos interpretar la respuesta de la solicitud.'): never {
  throw new ApiError(502, 'RESPUESTA_INVALIDA', message);
}

function text(value: unknown, max = 2000): string {
  if (typeof value !== 'string' || !value.trim() || value.length > max) invalid();
  return value;
}

function nullableText(value: unknown, max = 2000): string | null {
  if (value === null) return null;
  if (typeof value !== 'string' || value.length > max) invalid();
  return value;
}

function integer(value: unknown, minimum = 0): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < minimum) invalid();
  return value;
}

function timestamp(value: unknown): string {
  if (typeof value !== 'string' || Number.isNaN(Date.parse(value))) invalid();
  return value;
}

function requester(value: unknown): ReservationRequester | null {
  if (value === null) return null;
  if (!record(value) || !TYPES.includes(value.tipo_usuario as TipoUsuario)) invalid();
  return {
    nombre: text(value.nombre, 100), apellidos: text(value.apellidos, 100),
    tipo_usuario: value.tipo_usuario as TipoUsuario,
  };
}

function resource(value: unknown): ReservationResource | null {
  if (value === null) return null;
  if (!record(value)) invalid();
  return { nombre: text(value.nombre, 120), ubicacion: text(value.ubicacion, 200) };
}

export function parseReservation(value: unknown): ReservationView {
  if (!record(value) || !STATUSES.includes(value.estado as ReservationStatus)) invalid();
  if (typeof value.fecha !== 'string' || !datePattern.test(value.fecha)) invalid();
  if (typeof value.hora_inicio !== 'string' || !timePattern.test(value.hora_inicio)) invalid();
  if (typeof value.hora_fin !== 'string' || !timePattern.test(value.hora_fin)) invalid();
  return {
    id: text(value.id, 128), id_recurso: text(value.id_recurso, 128), id_usuario: text(value.id_usuario, 128),
    fecha: value.fecha, hora_inicio: value.hora_inicio, hora_fin: value.hora_fin,
    motivo: text(value.motivo, 300), asistentes_estimados: integer(value.asistentes_estimados),
    estado: value.estado as ReservationStatus, motivo_rechazo: nullableText(value.motivo_rechazo, 300),
    revisado_por: value.revisado_por === null ? null : text(value.revisado_por, 128),
    revisado_en: value.revisado_en === null ? null : timestamp(value.revisado_en),
    created_at: timestamp(value.created_at), updated_at: timestamp(value.updated_at),
    solicitante: requester(value.solicitante), recurso: resource(value.recurso),
  };
}

function wraps(key: 'reservation' | 'reservations', data: unknown, message: string): unknown {
  if (!record(data)) invalid(message);
  const value = data[key];
  if (key === 'reservation') return value;
  if (!Array.isArray(value)) invalid(message);
  return value;
}

export async function createReservation(input: CreateReservationInput, signal?: AbortSignal, client: AxiosInstance = api): Promise<ReservationView> {
  const { data } = await client.post<unknown>('/reservations', input, { signal });
  return parseReservation(wraps('reservation', data, 'No pudimos interpretar la solicitud creada.'));
}

export async function getMyReservations(signal?: AbortSignal, client: AxiosInstance = api): Promise<ReservationView[]> {
  const { data } = await client.get<unknown>('/reservations/mine', { signal });
  const rows = wraps('reservations', data, 'No pudimos interpretar tus reservas.');
  return (rows as unknown[]).map(parseReservation);
}

export async function getReservation(id: string, signal?: AbortSignal, client: AxiosInstance = api): Promise<ReservationView> {
  const { data } = await client.get<unknown>(`/reservations/${encodeURIComponent(id)}`, { signal });
  return parseReservation(wraps('reservation', data, 'No pudimos interpretar la reserva.'));
}

export async function cancelReservation(id: string, signal?: AbortSignal, client: AxiosInstance = api): Promise<ReservationView> {
  const { data } = await client.post<unknown>(`/reservations/${encodeURIComponent(id)}/cancel`, undefined, { signal });
  return parseReservation(wraps('reservation', data, 'No pudimos interpretar la reserva cancelada.'));
}
