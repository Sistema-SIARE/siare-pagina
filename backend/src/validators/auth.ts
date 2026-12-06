import { z } from 'zod';
import { tipoUsuarioSchema } from '../types/domain.js';

const email = z.string().trim().toLowerCase().pipe(z.email().max(254));
const password = z.string().min(8).max(128);
const text = z.string().trim().min(1).max(100);
export const registerSchema = z.strictObject({
  email, password, nombre: text, apellidos: text, matricula: text,
  tipo_usuario: tipoUsuarioSchema, departamento: text, telefono: z.string().trim().max(30).default(''),
});
export const loginSchema = z.strictObject({ email, password: z.string().min(1).max(128) });
export const emailSchema = z.strictObject({ email });
export const refreshSchema = z.strictObject({ refresh_token: z.string().min(1).max(8192) });
export const resetSchema = z.strictObject({
  access_token: z.string().min(1).max(8192), refresh_token: z.string().min(1).max(8192), password,
});
export const profileSchema = z.strictObject({
  nombre: text.optional(), telefono: z.string().trim().max(30).optional(), departamento: text.optional(),
}).refine((value) => Object.keys(value).length > 0, { message: 'Indica al menos un campo para actualizar.' });

export type RegisterInput = z.infer<typeof registerSchema>;
export type ProfileInput = z.infer<typeof profileSchema>;
