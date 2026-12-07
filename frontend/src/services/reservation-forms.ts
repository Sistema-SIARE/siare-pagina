import type { CreateReservationInput } from '../types/index.js';
import type { UiSlot } from '../utils/dates.js';
import {
  CLOSE_MINUTE, OPEN_MINUTE, SLOT_MINUTES, dateKey, institutionalNow, institutionalToday, isValidDateKey,
  rangeIsAvailable,
} from '../utils/dates.js';

export interface ReservationFormValues {
  motivo: string;
  asistentes: string;
}

export interface ReservationFormErrors {
  horario?: string;
  motivo?: string;
  asistentes?: string;
}

export interface ReservationAlternative {
  hora_inicio: string;
  hora_fin: string;
}

export function validateReservationForm(values: ReservationFormValues, context: {
  date: string | null;
  start: number | null;
  end: number | null;
  capacity: number;
  slots: UiSlot[];
  today?: Date;
  nowMinute?: number;
}): ReservationFormErrors {
  const errors: ReservationFormErrors = {};
  const today = context.today ?? institutionalToday();
  const nowMinute = context.nowMinute ?? institutionalNow().minutos;
  const todayKey = dateKey(today);

  if (!context.date || !isValidDateKey(context.date)) {
    errors.horario = 'Elige un día en el calendario.';
  } else if (context.date < todayKey) {
    errors.horario = 'Elige una fecha de hoy en adelante.';
  } else if (context.start === null || context.end === null) {
    errors.horario = 'Selecciona la hora de inicio y la hora de fin.';
  } else if (context.start >= context.end) {
    errors.horario = 'La hora de fin debe ser posterior a la de inicio.';
  } else if (context.start < OPEN_MINUTE || context.end > CLOSE_MINUTE) {
    errors.horario = 'El horario permitido es de 07:00 a 21:00.';
  } else if ((context.end - context.start) % SLOT_MINUTES !== 0) {
    errors.horario = 'Selecciona el horario en bloques de 30 minutos.';
  } else if (!rangeIsAvailable(context.slots, context.date, context.start, context.end, today, nowMinute)) {
    errors.horario = 'Ese rango incluye un horario que ya no está disponible.';
  }

  const motivo = values.motivo.trim();
  if (motivo.length < 5) errors.motivo = 'Describe el motivo con al menos 5 caracteres.';
  else if (motivo.length > 300) errors.motivo = 'El motivo no debe superar 300 caracteres.';

  const attendees = values.asistentes.trim();
  if (!attendees) {
    errors.asistentes = 'Indica cuántos asistentes esperas.';
  } else {
    const count = Number(attendees);
    if (!Number.isInteger(count) || count < 0) errors.asistentes = 'Usa un número entero igual o mayor que cero.';
    else if (count > context.capacity) errors.asistentes = `La capacidad máxima es de ${context.capacity} personas.`;
  }
  return errors;
}

export function reservationInput(values: ReservationFormValues, resourceId: string, date: string,
  start: number, end: number): CreateReservationInput {
  return {
    id_recurso: resourceId,
    fecha: date,
    hora_inicio: `${String(Math.floor(start / 60)).padStart(2, '0')}:${String(start % 60).padStart(2, '0')}`,
    hora_fin: `${String(Math.floor(end / 60)).padStart(2, '0')}:${String(end % 60).padStart(2, '0')}`,
    motivo: values.motivo.trim(),
    asistentes_estimados: Number(values.asistentes),
  };
}

const timePattern = /^([01]\d|2[0-3]):[0-5]\d$/;

export function parseAlternatives(details: Record<string, unknown>): ReservationAlternative[] {
  if (!Array.isArray(details.alternativas)) return [];
  return details.alternativas.flatMap((value) => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return [];
    const item = value as Record<string, unknown>;
    if (typeof item.hora_inicio !== 'string' || !timePattern.test(item.hora_inicio)) return [];
    if (typeof item.hora_fin !== 'string' || !timePattern.test(item.hora_fin)) return [];
    const start = Number(item.hora_inicio.slice(0, 2)) * 60 + Number(item.hora_inicio.slice(3, 5));
    const end = Number(item.hora_fin.slice(0, 2)) * 60 + Number(item.hora_fin.slice(3, 5));
    if (start < OPEN_MINUTE || end > CLOSE_MINUTE || start >= end) return [];
    return [{ hora_inicio: item.hora_inicio, hora_fin: item.hora_fin }];
  }).slice(0, 3);
}

export function serverFieldErrors(details: Record<string, unknown>): ReservationFormErrors {
  const errors: ReservationFormErrors = {};
  if (!Array.isArray(details.fields)) return errors;
  for (const value of details.fields) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) continue;
    const item = value as Record<string, unknown>;
    if (typeof item.field !== 'string' || typeof item.message !== 'string') continue;
    const message = item.message.slice(0, 300);
    if (item.field === 'motivo') errors.motivo ??= message;
    else if (item.field === 'asistentes_estimados') errors.asistentes ??= message;
    else errors.horario ??= message;
  }
  return errors;
}
