import { z } from 'zod';
import { tipoRecursoSchema } from '../types/domain.js';

export const resourceIdSchema = z.string().regex(/^[a-zA-Z0-9_-]{1,128}$/);
const metadata = {
  nombre: z.string().trim().min(1).max(120),
  descripcion: z.string().trim().max(2000).default(''), tipo: tipoRecursoSchema,
  id_categoria: resourceIdSchema, ubicacion: z.string().trim().min(1).max(200),
  capacidad: z.number().int().nonnegative().max(1000000).default(0),
};
const estado = z.enum(['disponible', 'mantenimiento', 'inactivo']);
export const createResourceSchema = z.strictObject({ ...metadata,
  cantidad_total: z.number().int().min(1).max(1000000).default(1),
  estado: estado.default('disponible'), activo: z.boolean().default(true),
}).refine((r) => r.tipo !== 'espacio' || r.cantidad_total === 1, {
  path: ['cantidad_total'], message: 'Un espacio debe tener cantidad total igual a uno.',
});
// Las cantidades se inicializan al crear. Solo el agente podrá ajustarlas (paso 6).
export const updateResourceSchema = z.strictObject({ ...metadata, estado: estado.optional(), activo: z.boolean().optional() });
export const createCategorySchema = z.strictObject({
  nombre: z.string().trim().min(1).max(100), tipo: tipoRecursoSchema, activo: z.boolean().default(true),
});
export const updateCategorySchema = createCategorySchema.omit({ activo: true }).extend({ activo: z.boolean().optional() });
const optionalType = z.preprocess((value) => value === '' ? undefined : value, tipoRecursoSchema.optional());
export const resourceFiltersSchema = z.strictObject({
  tipo: optionalType, categoria: z.preprocess((value) => value === '' ? undefined : value, resourceIdSchema.optional()),
  q: z.string().trim().max(100).default(''),
  disponible: z.preprocess((value) => value === '' ? undefined : value,
    z.enum(['true', 'false']).transform((value) => value === 'true').optional()),
});
export type CreateResourceInput = z.infer<typeof createResourceSchema>;
export type UpdateResourceInput = z.infer<typeof updateResourceSchema>;
export type CreateCategoryInput = z.infer<typeof createCategorySchema>;
export type UpdateCategoryInput = z.infer<typeof updateCategorySchema>;
export type ResourceFilters = z.infer<typeof resourceFiltersSchema>;
