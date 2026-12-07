import { randomUUID } from 'node:crypto';
import type { JsonStore } from '../data/store.js';
import type { DeepReadonly, Prestamo } from '../types/domain.js';
import type { AuthContext, AuthService } from './auth.js';
import { allocatedUnits, InventoryService } from './inventory.js';
import { recordAudit } from './audit.js';
import type { AuthorizeLoanInput, CreateLoanInput, ReturnLoanInput } from '../validators/loans.js';
import { HttpError } from '../utils/http.js';

export class LoansService {
  constructor(private readonly store: JsonStore, private readonly auth: AuthService,
    public readonly inventory: InventoryService, private readonly returnDamagedToAvailable = false) {}

  private async authenticate(actor: AuthContext) {
    const current = await this.auth.authenticate(actor.accessToken);
    if (current.profile.id !== actor.profile.id) throw new HttpError(403, 'SIN_PERMISO', 'La sesión no corresponde al perfil.');
    return current;
  }

  private dates(from: string, to: string): void {
    const now = this.inventory.now().getTime();
    if (Date.parse(from) < Math.floor(now / 60000) * 60000 || Date.parse(to) <= now) {
      throw new HttpError(400, 'FECHA_PASADA', 'La salida no puede estar en el pasado y la devolución debe ser futura.');
    }
  }

  private find(rows: readonly DeepReadonly<Prestamo>[], id: string) {
    const loan = rows.find((row) => row.id === id);
    if (!loan) throw new HttpError(404, 'PRESTAMO_NO_ENCONTRADO', 'El préstamo no existe.');
    return loan;
  }

  private view(loan: DeepReadonly<Prestamo>) {
    const owner = this.store.read('usuarios').find((user) => user.id === loan.id_usuario);
    return { ...loan, solicitante: owner ? { nombre: owner.nombre, apellidos: owner.apellidos,
      matricula: owner.matricula, correo: owner.correo, tipo_usuario: owner.tipo_usuario } : null,
      items: loan.items.map((item) => ({ ...item, nombre: this.store.read('recursos').find((resource) => resource.id === item.id_recurso)?.nombre ?? null })) };
  }

  mine(actor: AuthContext) {
    return this.store.read('prestamos').filter((loan) => loan.id_usuario === actor.profile.id)
      .sort((a, b) => b.created_at.localeCompare(a.created_at)).map((loan) => this.view(loan));
  }

  get(actor: AuthContext, id: string) {
    const loan = this.find(this.store.read('prestamos'), id);
    if (loan.id_usuario !== actor.profile.id && !['agente', 'administrador'].includes(actor.user.role)) {
      throw new HttpError(403, 'SIN_PERMISO', 'Solo puedes consultar tus propios préstamos.');
    }
    return this.view(loan);
  }

  list(actor: AuthContext, state?: Prestamo['estado']) {
    if (actor.user.role !== 'agente') throw new HttpError(403, 'SIN_PERMISO', 'Se requiere el rol agente.');
    return this.store.read('prestamos').filter((loan) => !state || loan.estado === state)
      .sort((a, b) => a.fecha_salida.localeCompare(b.fecha_salida)).map((loan) => this.view(loan));
  }

  async create(actor: AuthContext, input: CreateLoanInput) {
    const loan = await this.store.transaction(['prestamos', 'auditoria'], async (draft) => {
      const rows = draft.prestamos;
      const current = await this.authenticate(actor);
      this.dates(input.fecha_salida, input.fecha_devolucion_esperada);
      this.inventory.assertAvailable(input.items, input.fecha_salida, input.fecha_devolucion_esperada, rows, this.store.read('recursos'));
      const timestamp = this.inventory.now().toISOString();
      const row: Prestamo = { ...input, items: structuredClone(input.items), id: randomUUID(), id_usuario: current.profile.id,
        id_agente: null, fecha_salida: new Date(input.fecha_salida).toISOString(),
        fecha_devolucion_esperada: new Date(input.fecha_devolucion_esperada).toISOString(), fecha_devolucion_real: null,
        receptor_nombre: null, receptor_matricula: null, receptor_correo: null, estado: 'pendiente',
        condicion_devolucion: null, observaciones_devolucion: null, motivo_rechazo: null, created_at: timestamp, updated_at: timestamp };
      rows.push(row);
      recordAudit(draft.auditoria, current.profile.id, 'prestamo_solicitado', 'prestamo', row.id,
        { items: row.items.map((item) => ({ ...item })) }, timestamp);
      return structuredClone(row);
    });
    return this.view(loan);
  }

  async cancelMine(actor: AuthContext, id: string) {
    const loan = await this.store.transaction(['prestamos', 'auditoria'], async (draft) => {
      const rows = draft.prestamos;
      const current = await this.authenticate(actor);
      const row = rows.find((item) => item.id === id);
      if (!row) throw new HttpError(404, 'PRESTAMO_NO_ENCONTRADO', 'El préstamo no existe.');
      if (row.id_usuario !== current.profile.id) throw new HttpError(403, 'SIN_PERMISO', 'Solo puedes cancelar tu propia solicitud pendiente.');
      if (row.estado !== 'pendiente') throw new HttpError(409, 'TRANSICION_INVALIDA', 'Solo puedes cancelar préstamos pendientes.');
      row.estado = 'cancelado'; row.updated_at = this.inventory.now().toISOString();
      recordAudit(draft.auditoria, current.profile.id, 'prestamo_cancelado', 'prestamo', row.id,
        { estado_anterior: 'pendiente', estado_actual: 'cancelado' }, row.updated_at);
      return structuredClone(row);
    });
    return this.view(loan);
  }

  async authorize(actor: AuthContext, id: string, input: AuthorizeLoanInput) {
    const loan = await this.store.transaction(['prestamos', 'recursos', 'auditoria'], async (draft) => {
      const current = await this.inventory.requireAgent(actor);
      this.find(draft.prestamos, id);
      const row = draft.prestamos.find((item) => item.id === id)!;
      if (row.estado !== 'pendiente') throw new HttpError(409, 'TRANSICION_INVALIDA', 'Solo se pueden autorizar préstamos pendientes.');
      const owner = this.store.read('usuarios').find((user) => user.id === row.id_usuario);
      if (!owner || owner.estado !== 'activo') throw new HttpError(409, 'SOLICITANTE_INACTIVO', 'El solicitante está inactivo.');
      this.dates(input.fecha_salida, input.fecha_devolucion_esperada);
      this.inventory.assertAvailable(row.items, input.fecha_salida, input.fecha_devolucion_esperada, draft.prestamos, draft.recursos, id);
      for (const item of row.items) {
        const resource = draft.recursos.find((resource) => resource.id === item.id_recurso)!;
        if (resource.cantidad_disponible < item.cantidad) throw new HttpError(409, 'SIN_EXISTENCIAS_FISICAS', 'Espera la devolución del equipo antes de autorizar.', { id_recurso: resource.id });
      }
      const timestamp = this.inventory.now().toISOString();
      for (const item of row.items) {
        const resource = draft.recursos.find((resource) => resource.id === item.id_recurso)!;
        resource.cantidad_disponible -= item.cantidad; resource.updated_at = timestamp;
      }
      Object.assign(row, input, { fecha_salida: new Date(input.fecha_salida).toISOString(),
        fecha_devolucion_esperada: new Date(input.fecha_devolucion_esperada).toISOString(),
        estado: 'autorizado', id_agente: current.profile.id, updated_at: timestamp });
      recordAudit(draft.auditoria, current.profile.id, 'prestamo_autorizado', 'prestamo', id,
        { items: row.items.map((item) => ({ ...item })) }, timestamp);
      return structuredClone(row);
    });
    return this.view(loan);
  }

  async reject(actor: AuthContext, id: string, reason: string) {
    const loan = await this.store.transaction(['prestamos', 'auditoria'], async (draft) => {
      const rows = draft.prestamos;
      const current = await this.inventory.requireAgent(actor);
      this.find(rows, id);
      const row = rows.find((item) => item.id === id)!;
      if (row.estado !== 'pendiente') throw new HttpError(409, 'TRANSICION_INVALIDA', 'Solo se pueden rechazar solicitudes pendientes.');
      Object.assign(row, { estado: 'rechazado', motivo_rechazo: reason, id_agente: current.profile.id, updated_at: this.inventory.now().toISOString() });
      recordAudit(draft.auditoria, current.profile.id, 'prestamo_rechazado', 'prestamo', row.id,
        { estado_anterior: 'pendiente', estado_actual: 'rechazado' }, row.updated_at);
      return structuredClone(row);
    });
    return this.view(loan);
  }

  async deliver(actor: AuthContext, id: string) {
    const loan = await this.store.transaction(['prestamos', 'auditoria'], async (draft) => {
      const current = await this.inventory.requireAgent(actor);
      this.find(draft.prestamos, id);
      const row = draft.prestamos.find((item) => item.id === id)!;
      if (row.estado !== 'autorizado') throw new HttpError(409, 'TRANSICION_INVALIDA', 'Solo se puede entregar un préstamo autorizado.');
      if (!this.store.read('usuarios').some((user) => user.id === row.id_usuario && user.estado === 'activo')) {
        throw new HttpError(409, 'SOLICITANTE_INACTIVO', 'El solicitante está inactivo.');
      }
      if (Date.parse(row.fecha_salida) > this.inventory.now().getTime()) throw new HttpError(409, 'ENTREGA_ANTICIPADA', 'La fecha de salida todavía no llega.');
      for (const item of row.items) this.inventory.equipment(item.id_recurso, this.store.read('recursos'));
      row.estado = 'entregado'; row.updated_at = this.inventory.now().toISOString();
      recordAudit(draft.auditoria, current.profile.id, 'prestamo_entregado', 'prestamo', id, {}, row.updated_at);
      return structuredClone(row);
    });
    return this.view(loan);
  }

  async cancelAuthorized(actor: AuthContext, id: string) {
    const loan = await this.store.transaction(['prestamos', 'recursos', 'auditoria'], async (draft) => {
      const current = await this.inventory.requireAgent(actor);
      this.find(draft.prestamos, id);
      const row = draft.prestamos.find((item) => item.id === id)!;
      if (row.estado !== 'autorizado') throw new HttpError(409, 'TRANSICION_INVALIDA', 'Solo se puede cancelar un préstamo autorizado que no se haya entregado.');
      row.estado = 'cancelado'; row.updated_at = this.inventory.now().toISOString();
      for (const item of row.items) {
        const resource = draft.recursos.find((resource) => resource.id === item.id_recurso);
        if (!resource || resource.cantidad_disponible + item.cantidad + allocatedUnits(item.id_recurso, draft.prestamos) > resource.cantidad_total) {
          throw new HttpError(409, 'INVENTARIO_INCONSISTENTE', 'No se pudo reintegrar el equipo.');
        }
        resource.cantidad_disponible += item.cantidad; resource.updated_at = row.updated_at;
      }
      recordAudit(draft.auditoria, current.profile.id, 'prestamo_cancelado_por_agente', 'prestamo', id, {}, row.updated_at);
      return structuredClone(row);
    });
    return this.view(loan);
  }

  async returnLoan(actor: AuthContext, id: string, input: ReturnLoanInput) {
    const loan = await this.store.transaction(['prestamos', 'recursos', 'auditoria'], async (draft) => {
      const current = await this.inventory.requireAgent(actor);
      this.find(draft.prestamos, id);
      const row = draft.prestamos.find((item) => item.id === id)!;
      if (row.estado !== 'entregado') throw new HttpError(409, 'TRANSICION_INVALIDA', 'Solo se puede devolver un préstamo entregado y no devuelto.');
      const now = this.inventory.now();
      const actual = input.fecha_devolucion_real ? new Date(input.fecha_devolucion_real) : now;
      if (actual.getTime() < Math.max(Date.parse(row.fecha_salida), Date.parse(row.updated_at)) || actual.getTime() > now.getTime()) {
        throw new HttpError(400, 'FECHA_DEVOLUCION_INVALIDA', 'La devolución debe estar entre la salida y el momento actual.');
      }
      const damaged = input.condicion_devolucion === 'danada';
      Object.assign(row, input, { estado: 'devuelto', fecha_devolucion_real: actual.toISOString(), updated_at: now.toISOString() });
      for (const item of row.items) {
        const resource = draft.recursos.find((resource) => resource.id === item.id_recurso);
        if (!resource) throw new HttpError(409, 'INVENTARIO_INCONSISTENTE', 'No se encontró el equipo del préstamo.');
        if (!damaged || this.returnDamagedToAvailable) resource.cantidad_disponible += item.cantidad;
        if (resource.cantidad_disponible + allocatedUnits(resource.id, draft.prestamos) > resource.cantidad_total) {
          throw new HttpError(409, 'INVENTARIO_INCONSISTENTE', 'La devolución excede las existencias totales.');
        }
        if (damaged) resource.estado = 'mantenimiento';
        resource.updated_at = now.toISOString();
      }
      recordAudit(draft.auditoria, current.profile.id, 'prestamo_devuelto', 'prestamo', id,
        { condicion_devolucion: input.condicion_devolucion, reintegrado: !damaged || this.returnDamagedToAvailable }, now.toISOString());
      return structuredClone(row);
    });
    return this.view(loan);
  }
}
