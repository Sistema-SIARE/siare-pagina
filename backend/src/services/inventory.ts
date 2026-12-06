import { randomUUID } from 'node:crypto';
import type { JsonStore } from '../data/store.js';
import type { Auditoria, DeepReadonly, JsonValue, Prestamo, Recurso } from '../types/domain.js';
import type { AuthContext, AuthService } from './auth.js';
import type { ResourcesService } from './resources.js';
import type { InventoryInput } from '../validators/loans.js';
import { HttpError } from '../utils/http.js';

type Loans = readonly DeepReadonly<Prestamo>[];
type Resources = readonly DeepReadonly<Recurso>[];
export const isAllocated = (loan: DeepReadonly<Prestamo>) => loan.estado === 'autorizado' || loan.estado === 'entregado';
export const allocatedUnits = (id: string, loans: Loans) => loans.filter(isAllocated)
  .reduce((sum, loan) => sum + (loan.items.find((item) => item.id_recurso === id)?.cantidad ?? 0), 0);

export function recordInventoryAction(rows: Auditoria[], userId: string, action: string, entity: string,
  entityId: string, detail: Record<string, JsonValue>, timestamp: string): void {
  rows.push({ id: randomUUID(), id_usuario: userId, accion: action, entidad: entity,
    id_entidad: entityId, detalle: detail, created_at: timestamp });
}

export class InventoryService {
  constructor(private readonly store: JsonStore, private readonly auth: AuthService,
    private readonly resources: ResourcesService, public readonly now: () => Date = () => new Date()) {}

  async requireAgent(actor: AuthContext) {
    const current = await this.auth.authenticate(actor.accessToken);
    if (current.profile.id !== actor.profile.id || current.user.role !== 'agente') {
      throw new HttpError(403, 'SIN_PERMISO', 'Solo el encargado de área puede gestionar préstamos e inventario.');
    }
    return current;
  }

  equipment(id: string, rows: Resources, bookable = true) {
    const resource = rows.find((row) => row.id === id);
    if (!resource) throw new HttpError(404, 'RECURSO_NO_ENCONTRADO', 'El equipo no existe.');
    if (resource.tipo !== 'equipo') throw new HttpError(400, 'TIPO_RECURSO_INVALIDO', 'Solo se pueden prestar equipos.');
    if (bookable) {
      this.resources.get(id);
      if (resource.estado !== 'disponible') throw new HttpError(409, 'EQUIPO_NO_DISPONIBLE', 'El equipo está en mantenimiento o inactivo.');
    }
    return resource;
  }

  private peak(id: string, from: number, to: number, loans: Loans, exceptId?: string): number {
    const events: { time: number; delta: number }[] = [];
    for (const loan of loans) {
      if (loan.id === exceptId || !(loan.estado === 'pendiente' || isAllocated(loan))) continue;
      const quantity = loan.items.find((item) => item.id_recurso === id)?.cantidad;
      if (!quantity) continue;
      const start = Math.max(from, Date.parse(loan.fecha_salida));
      let expectedEnd = Date.parse(loan.fecha_devolucion_esperada);
      // Un préstamo vencido sin devolver sigue ocupando equipo: no asumir una devolución que no ocurrió.
      if (isAllocated(loan) && expectedEnd <= this.now().getTime()) expectedEnd = Infinity;
      const end = Math.min(to, expectedEnd);
      if (start < end) events.push({ time: start, delta: quantity }, { time: end, delta: -quantity });
    }
    events.sort((a, b) => a.time - b.time || a.delta - b.delta);
    let current = 0, peak = 0;
    for (const event of events) { current += event.delta; peak = Math.max(peak, current); }
    return peak;
  }

  private pool(resource: DeepReadonly<Recurso>, loans: Loans) {
    const pool = resource.cantidad_disponible + allocatedUnits(resource.id, loans);
    if (pool > resource.cantidad_total) throw new HttpError(409, 'INVENTARIO_INCONSISTENTE', 'Las existencias y los préstamos activos no son consistentes.');
    return pool;
  }

  assertAvailable(items: readonly { id_recurso: string; cantidad: number }[], from: string, to: string,
    loans: Loans, resources: Resources, exceptId?: string): void {
    for (const item of items) {
      const resource = this.equipment(item.id_recurso, resources);
      const projected = this.pool(resource, loans) - this.peak(resource.id, Date.parse(from), Date.parse(to), loans, exceptId);
      if (projected < item.cantidad) throw new HttpError(409, 'SIN_DISPONIBILIDAD', 'No hay suficientes equipos libres en el intervalo solicitado.', {
        id_recurso: item.id_recurso, cantidad_solicitada: item.cantidad, cantidad_disponible: Math.max(0, projected),
      });
    }
  }

  availability(id: string, from?: string, to?: string) {
    const resource = this.resources.get(id);
    this.equipment(id, this.store.read('recursos'), false);
    const loans = this.store.read('prestamos');
    const active = loans.filter((loan) => isAllocated(loan) && loan.items.some((item) => item.id_recurso === id));
    const projected = from && to ? Math.max(0, this.pool(resource, loans) - this.peak(id, Date.parse(from), Date.parse(to), loans)) : undefined;
    return { id_recurso: id, cantidad_total: resource.cantidad_total, cantidad_disponible: resource.cantidad_disponible,
      prestamos_activos: active.length, cantidad_comprometida: allocatedUnits(id, loans), estado: resource.estado,
      ...(from && to ? { desde: from, hasta: to, cantidad_proyectada: resource.estado === 'disponible' ? projected : 0 } : {}) };
  }

  list(actor: AuthContext) {
    if (actor.user.role !== 'agente') throw new HttpError(403, 'SIN_PERMISO', 'Se requiere el rol agente.');
    const loans = this.store.read('prestamos');
    return this.store.read('recursos').filter((row) => row.tipo === 'equipo').map((row) => ({ ...row,
      cantidad_comprometida: allocatedUnits(row.id, loans),
      cantidad_fuera_de_servicio: row.cantidad_total - row.cantidad_disponible - allocatedUnits(row.id, loans) }));
  }

  async adjust(actor: AuthContext, id: string, input: InventoryInput) {
    return this.store.transaction(['recursos', 'auditoria'], async (draft) => {
      const current = await this.requireAgent(actor);
      this.equipment(id, draft.recursos, false);
      const resource = draft.recursos.find((row) => row.id === id)!;
      const before = { cantidad_total: resource.cantidad_total, cantidad_disponible: resource.cantidad_disponible, estado: resource.estado };
      const next = { ...resource, cantidad_total: input.cantidad_total ?? resource.cantidad_total,
        cantidad_disponible: input.cantidad_disponible ?? resource.cantidad_disponible, estado: input.estado ?? resource.estado };
      if (next.cantidad_disponible > next.cantidad_total) throw new HttpError(400, 'CANTIDADES_INVALIDAS', 'La cantidad disponible no puede superar la total.');
      const loans = this.store.read('prestamos');
      const pool = this.pool(next, loans);
      if (this.peak(id, this.now().getTime(), Infinity, loans) > pool) {
        throw new HttpError(409, 'INVENTARIO_COMPROMETIDO', 'El ajuste dejaría solicitudes o préstamos sin existencias suficientes.');
      }
      Object.assign(resource, next, { updated_at: this.now().toISOString() });
      recordInventoryAction(draft.auditoria, current.profile.id, 'inventario_ajustado', 'recurso', id,
        { antes: before, despues: { cantidad_total: resource.cantidad_total, cantidad_disponible: resource.cantidad_disponible, estado: resource.estado } }, resource.updated_at);
      return structuredClone(resource);
    });
  }
}
