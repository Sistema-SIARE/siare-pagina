import type { JsonStore } from '../data/store.js';
import type { AuthContext } from './auth.js';
import type { DeepReadonly, Prestamo, Reserva } from '../types/domain.js';
import { appRoleSchema, estadoPrestamoSchema, estadoReservaSchema } from '../types/domain.js';
import type { AuditQuery, ReportRange } from '../validators/reports.js';
import { localDateTime, minutes } from '../utils/dates.js';
import { isAllocated } from './inventory.js';
import { HttpError } from '../utils/http.js';

function counts<T extends string>(states: readonly T[], rows: readonly { readonly estado: T }[]): Record<T, number> {
  const result = Object.fromEntries(states.map((state) => [state, 0])) as Record<T, number>;
  for (const row of rows) result[row.estado]++;
  return result;
}
const hours = (value: number) => Math.round(value / 60 * 100) / 100;
const confirmed = (row: DeepReadonly<Reserva>) => ['aprobada', 'en_curso', 'finalizada'].includes(row.estado);

export class ReportsService {
  constructor(private readonly store: JsonStore, public readonly timeZone: string, private readonly now: () => Date = () => new Date()) {}

  private authorize(actor: AuthContext): void {
    const current = this.store.read('usuarios').find((row) => row.id === actor.profile.id && row.auth_id === actor.profile.auth_id);
    if (!current || current.estado !== 'activo' || actor.user.role !== 'administrador') {
      throw new HttpError(403, 'SIN_PERMISO', 'Solo el administrador puede consultar reportes y auditoría.');
    }
  }

  private loanSummary(rows: readonly DeepReadonly<Prestamo>[]) {
    const now = this.now().getTime();
    return { total: rows.length, por_estado: counts(estadoPrestamoSchema.options, rows),
      activos: rows.filter(isAllocated).length,
      vencidos: rows.filter((row) => isAllocated(row) && Date.parse(row.fecha_devolucion_esperada) <= now).length,
      devueltos: rows.filter((row) => row.estado === 'devuelto').length };
  }

  stats(actor: AuthContext) {
    this.authorize(actor);
    const users = this.store.read('usuarios'), resources = this.store.read('recursos');
    const categories = new Set(this.store.read('categorias').filter((row) => row.activo).map((row) => row.id));
    return { generado_en: this.now().toISOString(), zona_horaria: this.timeZone,
      usuarios: { total: users.length, activos: users.filter((row) => row.estado === 'activo').length,
        por_rol: Object.fromEntries(appRoleSchema.options.map((role) => [role, users.filter((row) => row.rol === role).length])) },
      recursos: { total: resources.length,
        activos: resources.filter((row) => row.activo && row.estado !== 'inactivo' && categories.has(row.id_categoria)).length,
        espacios: resources.filter((row) => row.tipo === 'espacio').length, equipos: resources.filter((row) => row.tipo === 'equipo').length },
      reservas: { total: this.store.read('reservas').length, por_estado: counts(estadoReservaSchema.options, this.store.read('reservas')) },
      prestamos: this.loanSummary(this.store.read('prestamos')) };
  }

  usage(actor: AuthContext, range: ReportRange) {
    this.authorize(actor);
    const rows = this.store.read('reservas').filter((row) => row.fecha >= range.desde && row.fecha <= range.hasta);
    const groups = new Map<string, DeepReadonly<Reserva>[]>();
    for (const row of rows) { const group = groups.get(row.id_recurso) ?? []; group.push(row); groups.set(row.id_recurso, group); }
    const totalMinutes = (items: readonly DeepReadonly<Reserva>[]) => items.reduce((sum, row) => sum + minutes(row.hora_fin) - minutes(row.hora_inicio), 0);
    const bySpace = [...groups].map(([id, reservations]) => ({
      id_recurso: id, nombre: this.store.read('recursos').find((row) => row.id === id)?.nombre ?? 'Recurso no disponible',
      total: reservations.length, por_estado: counts(estadoReservaSchema.options, reservations),
      horas_solicitadas: hours(totalMinutes(reservations)), horas_confirmadas: hours(totalMinutes(reservations.filter(confirmed))),
    })).sort((a, b) => b.total - a.total || a.id_recurso.localeCompare(b.id_recurso));
    const peak = Array.from({ length: 24 }, (_, index) => ({ hora: `${String(index).padStart(2, '0')}:00`, minutos_reservados: 0, reservas: 0 }));
    for (const row of rows.filter(confirmed)) {
      for (let index = 0; index < peak.length; index++) {
        const overlap = Math.min(minutes(row.hora_fin), (index + 1) * 60) - Math.max(minutes(row.hora_inicio), index * 60);
        if (overlap > 0) { peak[index]!.minutos_reservados += overlap; peak[index]!.reservas++; }
      }
    }
    return { generado_en: this.now().toISOString(), periodo: { ...range, zona_horaria: this.timeZone },
      total: rows.length, por_estado: counts(estadoReservaSchema.options, rows),
      horas_solicitadas: hours(totalMinutes(rows)), horas_confirmadas: hours(totalMinutes(rows.filter(confirmed))),
      por_espacio: bySpace, horas_pico: peak.filter((row) => row.minutos_reservados > 0)
        .sort((a, b) => b.minutos_reservados - a.minutos_reservados || a.hora.localeCompare(b.hora)) };
  }

  loans(actor: AuthContext, range: ReportRange) {
    this.authorize(actor);
    const rows = this.store.read('prestamos').filter((row) => {
      const date = localDateTime(new Date(row.fecha_salida), this.timeZone).fecha;
      return date >= range.desde && date <= range.hasta;
    });
    const equipment = new Map<string, { id_recurso: string; nombre: string; solicitudes: number; unidades_solicitadas: number; unidades_autorizadas: number; unidades_devueltas: number }>();
    for (const loan of rows) for (const item of loan.items) {
      const resource = equipment.get(item.id_recurso) ?? { id_recurso: item.id_recurso,
        nombre: this.store.read('recursos').find((row) => row.id === item.id_recurso)?.nombre ?? 'Recurso no disponible',
        solicitudes: 0, unidades_solicitadas: 0, unidades_autorizadas: 0, unidades_devueltas: 0 };
      resource.solicitudes++; resource.unidades_solicitadas += item.cantidad;
      if (isAllocated(loan) || loan.estado === 'devuelto') resource.unidades_autorizadas += item.cantidad;
      if (loan.estado === 'devuelto') resource.unidades_devueltas += item.cantidad;
      equipment.set(item.id_recurso, resource);
    }
    return { generado_en: this.now().toISOString(), periodo: { ...range, zona_horaria: this.timeZone },
      ...this.loanSummary(rows), equipos_mas_solicitados: [...equipment.values()]
        .sort((a, b) => b.unidades_solicitadas - a.unidades_solicitadas || b.solicitudes - a.solicitudes || a.id_recurso.localeCompare(b.id_recurso)) };
  }

  audit(actor: AuthContext, query: AuditQuery) {
    this.authorize(actor);
    const events = this.store.read('auditoria').filter((row) => {
      if ((query.accion && row.accion !== query.accion) || (query.entidad && row.entidad !== query.entidad) ||
        (query.id_usuario && row.id_usuario !== query.id_usuario) || (query.id_entidad && row.id_entidad !== query.id_entidad)) return false;
      if (!query.desde || !query.hasta) return true;
      const date = localDateTime(new Date(row.created_at), this.timeZone).fecha;
      return date >= query.desde && date <= query.hasta;
    }).sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at) || b.id.localeCompare(a.id));
    return { events: events.slice((query.page - 1) * query.limit, query.page * query.limit),
      pagination: { page: query.page, limit: query.limit, total: events.length, pages: Math.ceil(events.length / query.limit) } };
  }
}
