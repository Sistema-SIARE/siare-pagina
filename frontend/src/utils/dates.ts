import { endOfMonth, format, parseISO, startOfMonth } from 'date-fns';
import { es } from 'date-fns/locale';
import type { AvailabilitySlot, CalendarDay, SlotStatus } from '../types/index.js';

/** Zona institucional por defecto; la API devuelve la suya en cada calendario. */
export const INSTITUTIONAL_TIME_ZONE = 'America/Mazatlan';
export const OPEN_MINUTE = 7 * 60;
export const CLOSE_MINUTE = 21 * 60;
export const SLOT_MINUTES = 30;

export type CalendarDayState = 'libre' | 'parcial' | 'ocupado';
export interface UiSlot {
  start: number;
  end: number;
  startLabel: string;
  endLabel: string;
  status: SlotStatus;
}
export interface InstitutionalNow {
  fecha: string;
  minutos: number;
}

export function dateKey(value: Date): string {
  return format(value, 'yyyy-MM-dd');
}

export function dateFromKey(value: string): Date {
  return parseISO(value);
}

export function isValidDateKey(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(dateFromKey(value).getTime());
}

export function institutionalToday(now = new Date()): Date {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: INSTITUTIONAL_TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(now);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((item) => item.type === type)!.value;
  return new Date(Number(part('year')), Number(part('month')) - 1, Number(part('day')));
}

export function institutionalNow(now = new Date()): InstitutionalNow {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: INSTITUTIONAL_TIME_ZONE, hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(now);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((item) => item.type === type)!.value;
  return { fecha: dateKey(institutionalToday(now)), minutos: Number(part('hour')) * 60 + Number(part('minute')) };
}

export function formatDateLong(value: string | Date): string {
  return format(typeof value === 'string' ? dateFromKey(value) : value, "EEEE d 'de' MMMM 'de' yyyy", { locale: es });
}

export function formatDateShort(value: string | Date): string {
  return format(typeof value === 'string' ? dateFromKey(value) : value, "d MMM yyyy", { locale: es });
}

export function formatTimestamp(value: string | null): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('es-MX', {
    timeZone: INSTITUTIONAL_TIME_ZONE, dateStyle: 'medium', timeStyle: 'short',
  }).format(date);
}

export function minutesFromTime(value: string): number {
  return Number(value.slice(0, 2)) * 60 + Number(value.slice(3, 5));
}

export function timeFromMinutes(value: number): string {
  return `${String(Math.floor(value / 60)).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`;
}

function overlaps(start: number, end: number, otherStart: number, otherEnd: number): boolean {
  return start < otherEnd && end > otherStart;
}

/** Convierte las franjas exactas de la API en bloques de media hora para seleccionar. */
export function buildSlots(franjas: readonly AvailabilitySlot[]): UiSlot[] {
  const intervals = franjas.map((item) => ({
    start: minutesFromTime(item.hora_inicio), end: minutesFromTime(item.hora_fin), status: item.estado,
  }));
  const slots: UiSlot[] = [];
  for (let start = OPEN_MINUTE; start + SLOT_MINUTES <= CLOSE_MINUTE; start += SLOT_MINUTES) {
    const end = start + SLOT_MINUTES;
    const active = intervals.filter((item) => overlaps(start, end, item.start, item.end));
    const status: SlotStatus = !active.length ? 'bloqueado'
      : active.some((item) => item.status === 'bloqueado') ? 'bloqueado'
      : active.some((item) => item.status === 'ocupado') ? 'ocupado'
      : active.some((item) => item.status === 'en_revision') ? 'en_revision' : 'libre';
    slots.push({ start, end, startLabel: timeFromMinutes(start), endLabel: timeFromMinutes(end), status });
  }
  return slots;
}

export function isSlotPast(date: string, start: number, today = institutionalToday(), nowMinute = institutionalNow().minutos): boolean {
  const key = dateKey(today);
  return date < key || (date === key && start < nowMinute);
}

export function rangeIsAvailable(slots: readonly UiSlot[], date: string, start: number | null, end: number | null,
  today = institutionalToday(), nowMinute = institutionalNow().minutos): boolean {
  if (start === null || end === null || start >= end || (end - start) % SLOT_MINUTES !== 0) return false;
  const selected = slots.filter((slot) => slot.start >= start && slot.end <= end);
  return selected.length * SLOT_MINUTES === end - start && selected.every((slot) => slot.status === 'libre' &&
    !isSlotPast(date, slot.start, today, nowMinute));
}

export function calendarDayState(day: CalendarDay | undefined): CalendarDayState | null {
  if (!day || !day.franjas.length) return null;
  const free = day.franjas.filter((slot) => slot.estado === 'libre').length;
  if (free === 0) return 'ocupado';
  return free === day.franjas.length ? 'libre' : 'parcial';
}

export function calendarMonthBounds(month: Date): { from: string; to: string } {
  return { from: dateKey(startOfMonth(month)), to: dateKey(endOfMonth(month)) };
}

export function formatTimeRange(start: string, end: string): string {
  return `${start}–${end}`;
}

/** Convierte fecha (YYYY-MM-DD) y hora (HH:mm) de la zona institucional a ISO UTC. */
export function institutionalInstantIso(date: string, time: string): string | null {
  if (!isValidDateKey(date) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return null;
  const [year, month, day] = date.split('-').map(Number);
  const [hour, minute] = time.split(':').map(Number);
  const targetUtc = Date.UTC(year!, month! - 1, day!, hour!, minute!, 0, 0);
  let guess = targetUtc + 7 * 3_600_000;
  for (let i = 0; i < 3; i++) {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: INSTITUTIONAL_TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    }).formatToParts(new Date(guess));
    const p = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find((item) => item.type === type)!.value);
    const localAsUtc = Date.UTC(p('year'), p('month') - 1, p('day'), p('hour'), p('minute'), 0, 0);
    const diff = targetUtc - localAsUtc;
    if (diff === 0) break;
    guess += diff;
  }
  return new Date(guess).toISOString();
}

export function institutionalDateTimeParts(iso: string): { fecha: string; hora: string } | null {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return null;
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: INSTITUTIONAL_TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date(ms));
  const p = (type: Intl.DateTimeFormatPartTypes) => parts.find((item) => item.type === type)!.value;
  return { fecha: `${p('year')}-${p('month')}-${p('day')}`, hora: `${p('hour')}:${p('minute')}` };
}
