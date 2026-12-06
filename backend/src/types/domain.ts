import { z } from 'zod';

export const appRoleSchema = z.enum(['usuario', 'agente', 'administrador']);
export const tipoUsuarioSchema = z.enum(['alumno', 'docente', 'directivo', 'administrativo']);
export const tipoRecursoSchema = z.enum(['espacio', 'equipo']);
export const estadoReservaSchema = z.enum([
  'pendiente', 'aprobada', 'en_curso', 'finalizada', 'rechazada', 'cancelada',
]);
export const estadoPrestamoSchema = z.enum([
  'pendiente', 'autorizado', 'entregado', 'devuelto', 'rechazado', 'cancelado',
]);

const id = z.string().trim().min(1);
const texto = z.string().trim().min(1);
const fechaHora = z.iso.datetime({ offset: true });
const hora = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const cantidad = z.number().int().nonnegative();

export const usuarioSchema = z.strictObject({
  id, auth_id: id, nombre: texto, apellidos: texto, correo: z.email(),
  matricula: z.string(), telefono: z.string(), tipo_usuario: tipoUsuarioSchema,
  rol: appRoleSchema, departamento: z.string(), estado: z.enum(['activo', 'inactivo']),
  created_at: fechaHora,
});

export const categoriaSchema = z.strictObject({
  id, nombre: texto, tipo: tipoRecursoSchema, activo: z.boolean(),
});

export const recursoSchema = z.strictObject({
  id, nombre: texto, descripcion: z.string(), tipo: tipoRecursoSchema,
  id_categoria: id, ubicacion: texto, capacidad: cantidad,
  cantidad_total: z.number().int().positive(), cantidad_disponible: cantidad,
  imagen_url: z.url().nullable(), estado: z.enum(['disponible', 'mantenimiento', 'inactivo']),
  activo: z.boolean(), created_at: fechaHora, updated_at: fechaHora,
}).refine((r) => r.cantidad_disponible <= r.cantidad_total, {
  message: 'La disponibilidad no puede superar el total.', path: ['cantidad_disponible'],
}).refine((r) => r.tipo !== 'espacio' || r.cantidad_total === 1, {
  message: 'Un espacio debe tener cantidad total igual a uno.', path: ['cantidad_total'],
});

export const reservaSchema = z.strictObject({
  id, id_recurso: id, id_usuario: id, fecha: z.iso.date(), hora_inicio: hora, hora_fin: hora,
  motivo: texto, asistentes_estimados: cantidad, estado: estadoReservaSchema,
  motivo_rechazo: z.string().nullable(), revisado_por: id.nullable(),
  revisado_en: fechaHora.nullable(), created_at: fechaHora, updated_at: fechaHora,
}).refine((r) => r.hora_inicio < r.hora_fin, {
  message: 'El horario de fin debe ser posterior al de inicio.', path: ['hora_fin'],
});

export const prestamoSchema = z.strictObject({
  id, id_usuario: id, id_agente: id.nullable(), motivo: texto,
  fecha_salida: fechaHora, fecha_devolucion_esperada: fechaHora,
  fecha_devolucion_real: fechaHora.nullable(), receptor_nombre: z.string().nullable(),
  receptor_matricula: z.string().nullable(), receptor_correo: z.email().nullable(),
  items: z.array(z.strictObject({ id_recurso: id, cantidad: z.number().int().positive() })).min(1),
  estado: estadoPrestamoSchema, condicion_devolucion: z.enum(['buena', 'regular', 'danada']).nullable(),
  observaciones_devolucion: z.string().nullable(), motivo_rechazo: z.string().nullable(),
  created_at: fechaHora, updated_at: fechaHora,
}).refine((p) => Date.parse(p.fecha_salida) < Date.parse(p.fecha_devolucion_esperada), {
  message: 'La devolución esperada debe ser posterior a la salida.', path: ['fecha_devolucion_esperada'],
}).refine((p) => new Set(p.items.map((item) => item.id_recurso)).size === p.items.length, {
  message: 'No se permiten recursos duplicados en un préstamo.', path: ['items'],
});

export const bloqueoSchema = z.strictObject({
  id, id_recurso: id, fecha: z.iso.date(), hora_inicio: hora, hora_fin: hora,
  motivo: texto, created_by: id,
}).refine((b) => b.hora_inicio < b.hora_fin, {
  message: 'El horario de fin debe ser posterior al de inicio.', path: ['hora_fin'],
});

export type JsonValue = string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue };
const jsonValue: z.ZodType<JsonValue> = z.lazy(() => z.union([
  z.string(), z.number(), z.boolean(), z.null(), z.array(jsonValue), z.record(z.string(), jsonValue),
]));

export const auditoriaSchema = z.strictObject({
  id, id_usuario: id, accion: texto, entidad: texto, id_entidad: id,
  detalle: z.record(z.string(), jsonValue), created_at: fechaHora,
});

export type AppRole = z.infer<typeof appRoleSchema>;
export type TipoUsuario = z.infer<typeof tipoUsuarioSchema>;
export type TipoRecurso = z.infer<typeof tipoRecursoSchema>;
export type Usuario = z.infer<typeof usuarioSchema>;
export type Categoria = z.infer<typeof categoriaSchema>;
export type Recurso = z.infer<typeof recursoSchema>;
export type Reserva = z.infer<typeof reservaSchema>;
export type Prestamo = z.infer<typeof prestamoSchema>;
export type Bloqueo = z.infer<typeof bloqueoSchema>;
export type Auditoria = z.infer<typeof auditoriaSchema>;

export interface CollectionData {
  usuarios: Usuario;
  categorias: Categoria;
  recursos: Recurso;
  reservas: Reserva;
  prestamos: Prestamo;
  bloqueos: Bloqueo;
  auditoria: Auditoria;
}
export type Collection = keyof CollectionData;
export type DeepReadonly<T> = T extends object ? { readonly [K in keyof T]: DeepReadonly<T[K]> } : T;

export const collectionSchemas = {
  usuarios: z.array(usuarioSchema), categorias: z.array(categoriaSchema),
  recursos: z.array(recursoSchema), reservas: z.array(reservaSchema),
  prestamos: z.array(prestamoSchema), bloqueos: z.array(bloqueoSchema),
  auditoria: z.array(auditoriaSchema),
} satisfies { [K in Collection]: z.ZodType<CollectionData[K][]> };

export const collections = Object.keys(collectionSchemas) as Collection[];
