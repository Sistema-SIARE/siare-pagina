import { z } from 'zod';
import { estadoPrestamoSchema } from '../types/domain.js';
import { resourceIdSchema } from './resources.js';

const instant = z.iso.datetime({ offset: true });
const interval = { fecha_salida: instant, fecha_devolucion_esperada: instant };
const ordered = (value: { fecha_salida: string; fecha_devolucion_esperada: string }) =>
  Date.parse(value.fecha_salida) < Date.parse(value.fecha_devolucion_esperada);
const rangeError = { path: ['fecha_devolucion_esperada'], message: 'La devolución debe ser posterior a la salida.' };
export const createLoanSchema = z.strictObject({ ...interval, motivo: z.string().trim().min(5).max(300),
  items: z.array(z.strictObject({ id_recurso: resourceIdSchema, cantidad: z.number().int().min(1).max(1000000) })).min(1).max(50),
}).refine(ordered, rangeError).refine((value) => new Set(value.items.map((item) => item.id_recurso)).size === value.items.length, {
  path: ['items'], message: 'No repitas un recurso en la misma solicitud.',
});
export const authorizeLoanSchema = z.strictObject({ ...interval,
  receptor_nombre: z.string().trim().min(1).max(150), receptor_matricula: z.string().trim().min(1).max(100),
  receptor_correo: z.string().trim().toLowerCase().pipe(z.email().max(254)),
}).refine(ordered, rangeError);
export const rejectLoanSchema = z.strictObject({ motivo_rechazo: z.string().trim().min(5).max(300) });
export const returnLoanSchema = z.strictObject({
  condicion_devolucion: z.enum(['buena', 'regular', 'danada']),
  observaciones_devolucion: z.string().trim().max(1000).default(''), fecha_devolucion_real: instant.optional(),
}).refine((value) => value.condicion_devolucion === 'buena' || value.observaciones_devolucion.length >= 5, {
  path: ['observaciones_devolucion'], message: 'Describe el estado regular o el daño del equipo.',
});
export const inventorySchema = z.strictObject({
  cantidad_total: z.number().int().min(1).max(1000000).optional(),
  cantidad_disponible: z.number().int().min(0).max(1000000).optional(),
  estado: z.enum(['disponible', 'mantenimiento', 'inactivo']).optional(),
}).refine((value) => Object.keys(value).length > 0, { message: 'Indica al menos un campo para actualizar.' });
export const loanFiltersSchema = z.strictObject({
  estado: z.preprocess((value) => value === '' ? undefined : value, estadoPrestamoSchema.optional()),
});
export const equipmentAvailabilitySchema = z.strictObject({ desde: instant.optional(), hasta: instant.optional() })
  .refine((value) => (value.desde === undefined) === (value.hasta === undefined), { message: 'Indica desde y hasta juntos.' })
  .refine((value) => !value.desde || !value.hasta || Date.parse(value.desde) < Date.parse(value.hasta), { message: 'El final debe ser posterior al inicio.' });
export type CreateLoanInput = z.infer<typeof createLoanSchema>;
export type AuthorizeLoanInput = z.infer<typeof authorizeLoanSchema>;
export type ReturnLoanInput = z.infer<typeof returnLoanSchema>;
export type InventoryInput = z.infer<typeof inventorySchema>;
