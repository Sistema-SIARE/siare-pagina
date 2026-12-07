import { z } from 'zod';
import { resourceIdSchema } from './resources.js';

const date = z.iso.date();
const inOrder = (value: { desde?: string | undefined; hasta?: string | undefined }) => !value.desde || !value.hasta || value.desde <= value.hasta;
const bounded = (value: { desde?: string | undefined; hasta?: string | undefined }) => !value.desde || !value.hasta ||
  Date.parse(`${value.hasta}T00:00:00Z`) - Date.parse(`${value.desde}T00:00:00Z`) < 366 * 86400000;
export const reportRangeSchema = z.strictObject({ desde: date, hasta: date })
  .refine(inOrder, { path: ['hasta'], message: 'La fecha final debe ser posterior o igual a la inicial.' })
  .refine(bounded, { path: ['hasta'], message: 'Consulta como máximo 366 días inclusivos.' });
const integerQuery = (fallback: number, max: number) => z.preprocess(
  (value) => typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value,
  z.number().int().min(1).max(max).default(fallback),
);
export const auditQuerySchema = z.strictObject({
  desde: date.optional(), hasta: date.optional(),
  accion: z.string().regex(/^[a-z][a-z0-9_]{0,63}$/).optional(),
  entidad: z.enum(['usuario', 'recurso', 'categoria', 'reserva', 'prestamo']).optional(),
  id_usuario: resourceIdSchema.optional(), id_entidad: resourceIdSchema.optional(),
  page: integerQuery(1, 1000000), limit: integerQuery(50, 200),
}).refine((value) => (value.desde === undefined) === (value.hasta === undefined), { message: 'Indica desde y hasta juntos.' })
  .refine(inOrder, { path: ['hasta'], message: 'La fecha final debe ser posterior o igual a la inicial.' })
  .refine(bounded, { path: ['hasta'], message: 'Consulta como máximo 366 días inclusivos.' });
export type ReportRange = z.infer<typeof reportRangeSchema>;
export type AuditQuery = z.infer<typeof auditQuerySchema>;
