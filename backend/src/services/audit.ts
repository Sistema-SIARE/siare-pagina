import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { Auditoria, JsonValue } from '../types/domain.js';
import { appRoleSchema, estadoPrestamoSchema, estadoReservaSchema, tipoUsuarioSchema } from '../types/domain.js';

const state = z.union([estadoPrestamoSchema, estadoReservaSchema, z.enum(['activo', 'inactivo', 'disponible', 'mantenimiento'])]);
const snapshot = z.object({ cantidad_total: z.number().int().nonnegative().optional(),
  cantidad_disponible: z.number().int().nonnegative().optional(), estado: state.optional(), rol: appRoleSchema.optional() });
// Lista permitida: no copiar cuerpos, valores de perfiles, contraseñas o tokens al historial.
const detailsSchema = z.object({
  campos: z.array(z.enum(['nombre', 'telefono', 'departamento', 'rol', 'tipo_usuario', 'estado', 'activo',
    'descripcion', 'tipo', 'id_categoria', 'ubicacion', 'capacidad'])).optional(),
  rol: appRoleSchema.optional(), tipo_usuario: tipoUsuarioSchema.optional(),
  estado_anterior: state.optional(), estado_actual: state.optional(),
  antes: snapshot.optional(), despues: snapshot.optional(),
  items: z.array(z.object({ id_recurso: z.string().min(1), cantidad: z.number().int().positive() })).optional(),
  condicion_devolucion: z.enum(['buena', 'regular', 'danada']).optional(), reintegrado: z.boolean().optional(),
});

export function recordAudit(rows: Auditoria[], userId: string, action: string,
  entity: 'usuario' | 'recurso' | 'categoria' | 'reserva' | 'prestamo', entityId: string,
  detail: Record<string, JsonValue>, timestamp = new Date().toISOString()): void {
  rows.push({ id: randomUUID(), id_usuario: userId, accion: action, entidad: entity,
    id_entidad: entityId, detalle: detailsSchema.parse(detail) as Record<string, JsonValue>, created_at: timestamp });
}
