import type { AxiosInstance } from 'axios';
import type {
  AdjustInventoryInput, AgentReservationFilters, AuthorizeLoanInput, InventoryItemView, LoanStatus, LoanView,
  ReservationStatus, ReservationView, Resource, ReturnLoanInput,
} from '../types/index.js';
import { ApiError, api, record } from './api.js';
import { parseLoan } from './loans.js';
import { parseReservation } from './reservations.js';
import { parseResource } from './resources.js';

function invalid(message = 'No pudimos interpretar la respuesta operativa.'): never {
  throw new ApiError(502, 'RESPUESTA_INVALIDA', message);
}

function integer(value: unknown, minimum = 0): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < minimum) invalid();
  return value;
}

export function parseInventoryItem(value: unknown): InventoryItemView {
  const base = parseResource(value);
  const raw = value as Record<string, unknown>;
  return {
    ...base,
    cantidad_comprometida: integer(raw.cantidad_comprometida),
    cantidad_fuera_de_servicio: integer(raw.cantidad_fuera_de_servicio),
  };
}

export async function getAgentReservations(
  filters: AgentReservationFilters = {}, signal?: AbortSignal, client: AxiosInstance = api,
): Promise<ReservationView[]> {
  const params = new URLSearchParams();
  if (filters.estado) params.set('estado', filters.estado);
  if (filters.fecha) params.set('fecha', filters.fecha);
  if (filters.id_recurso) params.set('id_recurso', filters.id_recurso);
  const { data } = await client.get<unknown>('/agente/reservations', { params, signal });
  if (!record(data) || !Array.isArray(data.reservations)) invalid('No pudimos interpretar la bandeja de reservas.');
  return data.reservations.map(parseReservation);
}

export async function changeAgentReservationStatus(
  id: string,
  payload: { estado: Exclude<ReservationStatus, 'pendiente' | 'cancelada'>; motivo_rechazo?: string },
  signal?: AbortSignal,
  client: AxiosInstance = api,
): Promise<ReservationView> {
  const { data } = await client.patch<unknown>(`/agente/reservations/${encodeURIComponent(id)}/status`, payload, { signal });
  if (!record(data)) invalid();
  return parseReservation(data.reservation);
}

export async function getAgentLoans(
  estado?: LoanStatus | '', signal?: AbortSignal, client: AxiosInstance = api,
): Promise<LoanView[]> {
  const params = estado ? { estado } : undefined;
  const { data } = await client.get<unknown>('/agente/loans', { params, signal });
  if (!record(data) || !Array.isArray(data.loans)) invalid('No pudimos interpretar la bandeja de préstamos.');
  return data.loans.map(parseLoan);
}

export async function authorizeAgentLoan(
  id: string, input: AuthorizeLoanInput, signal?: AbortSignal, client: AxiosInstance = api,
): Promise<LoanView> {
  const { data } = await client.patch<unknown>(`/agente/loans/${encodeURIComponent(id)}/authorize`, input, { signal });
  if (!record(data)) invalid();
  return parseLoan(data.loan);
}

export async function rejectAgentLoan(
  id: string, motivo_rechazo: string, signal?: AbortSignal, client: AxiosInstance = api,
): Promise<LoanView> {
  const { data } = await client.patch<unknown>(`/agente/loans/${encodeURIComponent(id)}/reject`, { motivo_rechazo }, { signal });
  if (!record(data)) invalid();
  return parseLoan(data.loan);
}

export async function deliverAgentLoan(id: string, signal?: AbortSignal, client: AxiosInstance = api): Promise<LoanView> {
  const { data } = await client.patch<unknown>(`/agente/loans/${encodeURIComponent(id)}/deliver`, undefined, { signal });
  if (!record(data)) invalid();
  return parseLoan(data.loan);
}

export async function cancelAgentLoan(id: string, signal?: AbortSignal, client: AxiosInstance = api): Promise<LoanView> {
  const { data } = await client.patch<unknown>(`/agente/loans/${encodeURIComponent(id)}/cancel`, undefined, { signal });
  if (!record(data)) invalid();
  return parseLoan(data.loan);
}

export async function returnAgentLoan(
  id: string, input: ReturnLoanInput, signal?: AbortSignal, client: AxiosInstance = api,
): Promise<LoanView> {
  const { data } = await client.patch<unknown>(`/agente/loans/${encodeURIComponent(id)}/return`, input, { signal });
  if (!record(data)) invalid();
  return parseLoan(data.loan);
}

export async function getAgentInventory(signal?: AbortSignal, client: AxiosInstance = api): Promise<InventoryItemView[]> {
  const { data } = await client.get<unknown>('/agente/inventory', { signal });
  if (!record(data) || !Array.isArray(data.inventory)) invalid('No pudimos interpretar el inventario de equipos.');
  return data.inventory.map(parseInventoryItem);
}

export async function adjustAgentInventory(
  id: string, input: AdjustInventoryInput, signal?: AbortSignal, client: AxiosInstance = api,
): Promise<Resource> {
  const { data } = await client.patch<unknown>(`/agente/inventory/${encodeURIComponent(id)}`, input, { signal });
  if (!record(data)) invalid();
  return parseResource(data.resource);
}

