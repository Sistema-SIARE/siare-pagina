import { z } from 'zod';
import { appRoleSchema, tipoUsuarioSchema } from '../types/domain.js';
import { registerSchema } from './auth.js';

export const createUserSchema = registerSchema.extend({ rol: appRoleSchema.default('usuario') });
export const updateUserSchema = z.strictObject({
  rol: appRoleSchema.optional(), tipo_usuario: tipoUsuarioSchema.optional(),
  departamento: z.string().trim().min(1).max(100).optional(),
  estado: z.enum(['activo', 'inactivo']).optional(),
}).refine((value) => Object.keys(value).length > 0, { message: 'Indica al menos un campo para actualizar.' });

const optionalFilter = <T extends z.ZodType>(schema: T) =>
  z.preprocess((value) => value === '' ? undefined : value, schema.optional());
export const userFiltersSchema = z.strictObject({
  rol: optionalFilter(appRoleSchema), tipo_usuario: optionalFilter(tipoUsuarioSchema),
  estado: optionalFilter(z.enum(['activo', 'inactivo'])),
  q: z.string().trim().max(100).default(''),
});
export const userIdSchema = z.string().trim().min(1).max(128);
export type CreateUserInput = z.infer<typeof createUserSchema>;
export type UpdateUserInput = z.infer<typeof updateUserSchema>;
export type UserFilters = z.infer<typeof userFiltersSchema>;
