import type { AxiosInstance } from 'axios';
import type {
  CreateLoanInput, LoanItemView, LoanRequester, LoanStatus, LoanView, ReturnCondition, TipoUsuario,
} from '../types/index.js';
import { ApiError, api, record } from './api.js';

const STATUSES: readonly LoanStatus[] = ['pendiente', 'autorizado', 'entregado', 'devuelto', 'rechazado', 'cancelado'];
const TYPES: readonly TipoUsuario[] = ['alumno', 'docente', 'directivo', 'administrativo'];
const CONDITIONS: readonly ReturnCondition[] = ['buena', 'regular', 'danada'];

function invalid(message = 'No pudimos interpretar la respuesta del préstamo.'): never {
  throw new ApiError(502, 'RESPUESTA_INVALIDA', message);
}

function requiredText(value: unknown, max = 2000): string {
  if (typeof value !== 'string' || !value.trim() || value.length > max) invalid();
  return value;
}

function optionalText(value: unknown, max = 2000): string {
  if (typeof value !== 'string' || value.length > max) invalid();
  return value;
}

function nullableText(value: unknown, max = 2000): string | null {
  if (value === null) return null;
  if (typeof value !== 'string' || value.length > max) invalid();
  return value;
}

function integer(value: unknown, minimum = 1): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < minimum) invalid();
  return value;
}

function timestamp(value: unknown): string {
  if (typeof value !== 'string' || Number.isNaN(Date.parse(value))) invalid();
  return value;
}

function requester(value: unknown): LoanRequester | null {
  if (value === null) return null;
  if (!record(value) || !TYPES.includes(value.tipo_usuario as TipoUsuario)) invalid();
  return {
    nombre: requiredText(value.nombre, 100),
    apellidos: requiredText(value.apellidos, 100),
    matricula: optionalText(value.matricula, 100),
    correo: requiredText(value.correo, 254),
    tipo_usuario: value.tipo_usuario as TipoUsuario,
  };
}

function loanItem(value: unknown): LoanItemView {
  if (!record(value)) invalid();
  return {
    id_recurso: requiredText(value.id_recurso, 128),
    cantidad: integer(value.cantidad, 1),
    nombre: value.nombre === undefined ? null : nullableText(value.nombre, 120),
  };
}

export function parseLoan(value: unknown): LoanView {
  if (!record(value) || !STATUSES.includes(value.estado as LoanStatus)) invalid();
  if (!Array.isArray(value.items) || value.items.length === 0) invalid();
  if (value.condicion_devolucion !== null && !CONDITIONS.includes(value.condicion_devolucion as ReturnCondition)) invalid();
  return {
    id: requiredText(value.id, 128),
    id_usuario: requiredText(value.id_usuario, 128),
    id_agente: value.id_agente === null ? null : requiredText(value.id_agente, 128),
    motivo: requiredText(value.motivo, 300),
    fecha_salida: timestamp(value.fecha_salida),
    fecha_devolucion_esperada: timestamp(value.fecha_devolucion_esperada),
    fecha_devolucion_real: value.fecha_devolucion_real === null ? null : timestamp(value.fecha_devolucion_real),
    receptor_nombre: nullableText(value.receptor_nombre, 150),
    receptor_matricula: nullableText(value.receptor_matricula, 100),
    receptor_correo: nullableText(value.receptor_correo, 254),
    items: value.items.map(loanItem),
    estado: value.estado as LoanStatus,
    condicion_devolucion: value.condicion_devolucion as ReturnCondition | null,
    observaciones_devolucion: nullableText(value.observaciones_devolucion, 1000),
    motivo_rechazo: nullableText(value.motivo_rechazo, 300),
    created_at: timestamp(value.created_at),
    updated_at: timestamp(value.updated_at),
    solicitante: value.solicitante === undefined ? null : requester(value.solicitante),
  };
}

function wraps(key: 'loan' | 'loans', data: unknown, message: string): unknown {
  if (!record(data)) invalid(message);
  const value = data[key];
  if (key === 'loan') return value;
  if (!Array.isArray(value)) invalid(message);
  return value;
}

export async function createLoan(input: CreateLoanInput, signal?: AbortSignal, client: AxiosInstance = api): Promise<LoanView> {
  const { data } = await client.post<unknown>('/loans', input, { signal });
  return parseLoan(wraps('loan', data, 'No pudimos interpretar la solicitud de préstamo creada.'));
}

export async function getMyLoans(signal?: AbortSignal, client: AxiosInstance = api): Promise<LoanView[]> {
  const { data } = await client.get<unknown>('/loans/mine', { signal });
  const rows = wraps('loans', data, 'No pudimos interpretar tus préstamos.');
  return (rows as unknown[]).map(parseLoan);
}

export async function getLoan(id: string, signal?: AbortSignal, client: AxiosInstance = api): Promise<LoanView> {
  const { data } = await client.get<unknown>(`/loans/${encodeURIComponent(id)}`, { signal });
  return parseLoan(wraps('loan', data, 'No pudimos interpretar el préstamo.'));
}

export async function cancelMyLoan(id: string, signal?: AbortSignal, client: AxiosInstance = api): Promise<LoanView> {
  const { data } = await client.post<unknown>(`/loans/${encodeURIComponent(id)}/cancel`, undefined, { signal });
  return parseLoan(wraps('loan', data, 'No pudimos interpretar el préstamo cancelado.'));
}

