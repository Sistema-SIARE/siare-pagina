import { randomUUID } from 'node:crypto';
import type { JsonStore } from '../data/store.js';
import type { AuthContext, AuthService } from './auth.js';
import type { AvailabilityService } from './availability.js';
import type { DeepReadonly, Reserva } from '../types/domain.js';
import type { ChangeReservationInput, CreateReservationInput, ReservationFilters } from '../validators/reservations.js';
import { HttpError } from '../utils/http.js';
import { recordAudit } from './audit.js';

export class ReservationsService {
  constructor(private readonly store: JsonStore, private readonly auth: AuthService, public readonly availability: AvailabilityService) {}

  private async authorize(actor: AuthContext, agentOnly = false) {
    const current = await this.auth.authenticate(actor.accessToken);
    if (current.profile.id !== actor.profile.id || (agentOnly && current.user.role !== 'agente')) {
      throw new HttpError(403, 'SIN_PERMISO', 'Esta operación requiere permisos del encargado de área.');
    }
    return current;
  }

  private view(row: DeepReadonly<Reserva>) {
    const user = this.store.read('usuarios').find((item) => item.id === row.id_usuario);
    const resource = this.store.read('recursos').find((item) => item.id === row.id_recurso);
    return { ...row, solicitante: user ? { nombre: user.nombre, apellidos: user.apellidos, tipo_usuario: user.tipo_usuario } : null,
      recurso: resource ? { nombre: resource.nombre, ubicacion: resource.ubicacion } : null };
  }

  private canAccess(actor: AuthContext, reservation: DeepReadonly<Reserva>): void {
    if (actor.profile.id !== reservation.id_usuario && !['agente', 'administrador'].includes(actor.user.role)) {
      throw new HttpError(403, 'SIN_PERMISO', 'Solo puedes consultar o cancelar tus propias reservas.');
    }
  }

  mine(actor: AuthContext) {
    return this.store.read('reservas').filter((row) => row.id_usuario === actor.profile.id)
      .sort((a, b) => `${b.fecha}${b.hora_inicio}`.localeCompare(`${a.fecha}${a.hora_inicio}`)).map((row) => this.view(row));
  }

  get(actor: AuthContext, id: string) {
    const reservation = this.store.read('reservas').find((row) => row.id === id);
    if (!reservation) throw new HttpError(404, 'RESERVA_NO_ENCONTRADA', 'La reserva no existe.');
    this.canAccess(actor, reservation);
    return this.view(reservation);
  }

  agentList(actor: AuthContext, filters: ReservationFilters) {
    if (actor.user.role !== 'agente') throw new HttpError(403, 'SIN_PERMISO', 'Se requiere el rol agente.');
    return this.store.read('reservas').filter((row) => (!filters.estado || filters.estado === row.estado) &&
      (!filters.fecha || filters.fecha === row.fecha) && (!filters.id_recurso || filters.id_recurso === row.id_recurso))
      .sort((a, b) => `${a.fecha}${a.hora_inicio}`.localeCompare(`${b.fecha}${b.hora_inicio}`)).map((row) => this.view(row));
  }

  async create(actor: AuthContext, input: CreateReservationInput) {
    const reservation = await this.store.transaction(['reservas', 'auditoria'], async (draft) => {
      const rows = draft.reservas;
      const current = await this.authorize(actor);
      const resource = this.availability.space(input.id_recurso);
      this.availability.assertFuture(input.fecha, input.hora_inicio);
      if (input.asistentes_estimados > resource.capacidad) throw new HttpError(400, 'CAPACIDAD_EXCEDIDA', 'Los asistentes superan la capacidad del espacio.');
      this.availability.assertFree(resource.id, input.fecha, input.hora_inicio, input.hora_fin, rows);
      const timestamp = this.availability.now().toISOString();
      const row: Reserva = { ...input, id: randomUUID(), id_usuario: current.profile.id, estado: 'pendiente',
        motivo_rechazo: null, revisado_por: null, revisado_en: null, created_at: timestamp, updated_at: timestamp };
      rows.push(row);
      recordAudit(draft.auditoria, current.profile.id, 'reserva_solicitada', 'reserva', row.id,
        { estado_actual: 'pendiente' }, timestamp);
      return structuredClone(row);
    });
    return this.view(reservation);
  }

  async cancel(actor: AuthContext, id: string) {
    const reservation = await this.store.transaction(['reservas', 'auditoria'], async (draft) => {
      const rows = draft.reservas;
      const current = await this.authorize(actor);
      const row = rows.find((item) => item.id === id);
      if (!row) throw new HttpError(404, 'RESERVA_NO_ENCONTRADA', 'La reserva no existe.');
      this.canAccess(current, row);
      if (row.estado !== 'pendiente' && row.estado !== 'aprobada') throw new HttpError(409, 'TRANSICION_INVALIDA', 'Solo se pueden cancelar reservas pendientes o aprobadas.');
      const previous = row.estado;
      row.estado = 'cancelada';
      row.updated_at = this.availability.now().toISOString();
      recordAudit(draft.auditoria, current.profile.id, 'reserva_cancelada', 'reserva', row.id,
        { estado_anterior: previous, estado_actual: 'cancelada' }, row.updated_at);
      return structuredClone(row);
    });
    return this.view(reservation);
  }

  async changeStatus(actor: AuthContext, id: string, input: ChangeReservationInput) {
    const reservation = await this.store.transaction(['reservas', 'auditoria'], async (draft) => {
      const rows = draft.reservas;
      const current = await this.authorize(actor, true);
      const row = rows.find((item) => item.id === id);
      if (!row) throw new HttpError(404, 'RESERVA_NO_ENCONTRADA', 'La reserva no existe.');
      const expected = { aprobada: 'pendiente', rechazada: 'pendiente', en_curso: 'aprobada', finalizada: 'en_curso' } as const;
      if (row.estado !== expected[input.estado]) throw new HttpError(409, 'TRANSICION_INVALIDA', 'El estado solicitado no es válido para esta reserva.');
      if (input.estado === 'aprobada') {
        const resource = this.availability.space(row.id_recurso);
        const owner = this.store.read('usuarios').find((user) => user.id === row.id_usuario);
        if (!owner || owner.estado !== 'activo') throw new HttpError(409, 'SOLICITANTE_INACTIVO', 'El solicitante ya no tiene un perfil activo.');
        if (row.asistentes_estimados > resource.capacidad) throw new HttpError(409, 'CAPACIDAD_EXCEDIDA', 'La capacidad actual del espacio es insuficiente.');
        this.availability.assertFuture(row.fecha, row.hora_inicio);
        this.availability.assertFree(row.id_recurso, row.fecha, row.hora_inicio, row.hora_fin, rows, row.id);
      }
      const timestamp = this.availability.now().toISOString();
      if (input.estado === 'aprobada' || input.estado === 'rechazada') {
        row.revisado_por = current.profile.id;
        row.revisado_en = timestamp;
        row.motivo_rechazo = input.estado === 'rechazada' ? input.motivo_rechazo : null;
      }
      const previous = row.estado;
      row.estado = input.estado;
      row.updated_at = timestamp;
      recordAudit(draft.auditoria, current.profile.id, `reserva_${input.estado}`, 'reserva', row.id,
        { estado_anterior: previous, estado_actual: row.estado }, timestamp);
      return structuredClone(row);
    });
    return this.view(reservation);
  }
}
