import { z } from 'zod';
import { estadoReservaSchema } from '../types/domain.js';
import { resourceIdSchema } from './resources.js';
import { CLOSE_MINUTE, MAX_CALENDAR_DAYS, minutes, OPEN_MINUTE } from '../utils/dates.js';

const date = z.iso.date();
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
export const createReservationSchema = z.strictObject({
  id_recurso: resourceIdSchema, fecha: date, hora_inicio: time, hora_fin: time,
  motivo: z.string().trim().min(5).max(300), asistentes_estimados: z.number().int().nonnegative().default(0),
}).refine((value) => value.hora_inicio < value.hora_fin, {
  path: ['hora_fin'], message: 'La hora de fin debe ser posterior a la de inicio.',
}).refine((value) => minutes(value.hora_inicio) >= OPEN_MINUTE && minutes(value.hora_fin) <= CLOSE_MINUTE, {
  path: ['hora_inicio'], message: 'El horario permitido es de 07:00 a 21:00, sin cruzar de día.',
});
export const availabilityQuerySchema = z.strictObject({ fecha: date });
export const calendarQuerySchema = z.strictObject({ desde: date, hasta: date }).refine((value) => value.desde <= value.hasta, {
  path: ['hasta'], message: 'La fecha final debe ser igual o posterior a la inicial.',
}).refine((value) => Date.parse(`${value.hasta}T00:00:00Z`) - Date.parse(`${value.desde}T00:00:00Z`) < MAX_CALENDAR_DAYS * 86400000, {
  path: ['hasta'], message: `Consulta como máximo ${MAX_CALENDAR_DAYS} días por petición.`,
});
const optional = <T extends z.ZodType>(schema: T) => z.preprocess((value) => value === '' ? undefined : value, schema.optional());
export const reservationFiltersSchema = z.strictObject({
  estado: optional(estadoReservaSchema), fecha: optional(date), id_recurso: optional(resourceIdSchema),
});
export const changeReservationSchema = z.discriminatedUnion('estado', [
  z.strictObject({ estado: z.literal('rechazada'), motivo_rechazo: z.string().trim().min(5).max(300) }),
  z.strictObject({ estado: z.enum(['aprobada', 'en_curso', 'finalizada']) }),
]);
export type CreateReservationInput = z.infer<typeof createReservationSchema>;
export type ReservationFilters = z.infer<typeof reservationFiltersSchema>;
export type ChangeReservationInput = z.infer<typeof changeReservationSchema>;
