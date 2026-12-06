import type { JsonStore } from '../data/store.js';
import type { DeepReadonly, Reserva } from '../types/domain.js';
import type { ResourcesService } from './resources.js';
import { HttpError } from '../utils/http.js';
import { calendarDays, clockTime, CLOSE_MINUTE, localDateTime, minutes, OPEN_MINUTE, overlaps, SLOT_MINUTES } from '../utils/dates.js';

export const BLOCKING_RESERVATION_STATES = ['pendiente', 'aprobada', 'en_curso'] as const;
type Status = 'libre' | 'en_revision' | 'ocupado' | 'bloqueado';
interface Occupied { start: number; end: number; status: Exclude<Status, 'libre'>; }

export class AvailabilityService {
  constructor(private readonly store: JsonStore, private readonly resources: ResourcesService,
    public readonly timeZone: string, public readonly now: () => Date = () => new Date()) {}

  space(id: string) {
    const resource = this.resources.get(id);
    if (resource.tipo !== 'espacio') throw new HttpError(400, 'TIPO_RECURSO_INVALIDO', 'Esta operación corresponde a un espacio.');
    return resource;
  }

  private occupied(id: string, date: string, reservations: readonly DeepReadonly<Reserva>[] = this.store.read('reservas'), exceptId?: string): Occupied[] {
    const resource = this.space(id);
    if (resource.estado !== 'disponible') return [{ start: OPEN_MINUTE, end: CLOSE_MINUTE, status: 'bloqueado' }];
    const holds: Occupied[] = reservations.filter((row) => row.id !== exceptId && row.id_recurso === id && row.fecha === date &&
      BLOCKING_RESERVATION_STATES.some((state) => state === row.estado)).map((row) => ({
      start: minutes(row.hora_inicio), end: minutes(row.hora_fin), status: row.estado === 'pendiente' ? 'en_revision' : 'ocupado',
    }));
    for (const row of this.store.read('bloqueos')) {
      if (row.id_recurso === id && row.fecha === date) holds.push({ start: minutes(row.hora_inicio), end: minutes(row.hora_fin), status: 'bloqueado' });
    }
    return holds;
  }

  assertFuture(date: string, start: string): void {
    const current = localDateTime(this.now(), this.timeZone);
    if (date < current.fecha || (date === current.fecha && start < current.hora)) {
      throw new HttpError(400, 'HORARIO_PASADO', 'Selecciona una fecha y hora que no hayan pasado en la zona horaria institucional.');
    }
  }

  assertFree(id: string, date: string, start: string, end: string, reservations: readonly DeepReadonly<Reserva>[], exceptId?: string): void {
    const holds = this.occupied(id, date, reservations, exceptId);
    const from = minutes(start), to = minutes(end);
    if (!holds.some((hold) => overlaps(from, to, hold.start, hold.end))) return;
    const current = localDateTime(this.now(), this.timeZone);
    const duration = to - from;
    const alternatives: { hora_inicio: string; hora_fin: string }[] = [];
    for (let candidate = OPEN_MINUTE; candidate + duration <= CLOSE_MINUTE; candidate += SLOT_MINUTES) {
      if (date < current.fecha || (date === current.fecha && candidate < minutes(current.hora))) continue;
      if (!holds.some((hold) => overlaps(candidate, candidate + duration, hold.start, hold.end))) {
        alternatives.push({ hora_inicio: clockTime(candidate), hora_fin: clockTime(candidate + duration) });
      }
    }
    alternatives.sort((a, b) => Math.abs(minutes(a.hora_inicio) - from) - Math.abs(minutes(b.hora_inicio) - from) || a.hora_inicio.localeCompare(b.hora_inicio));
    throw new HttpError(409, 'CONFLICTO_HORARIO', 'El espacio ya está ocupado o bloqueado en ese horario.', { alternativas: alternatives.slice(0, 3) });
  }

  private slots(id: string, date: string) {
    const holds = this.occupied(id, date);
    const boundaries = new Set<number>();
    for (let value = OPEN_MINUTE; value <= CLOSE_MINUTE; value += SLOT_MINUTES) boundaries.add(value);
    // Conservar límites exactos, aunque una reserva no empiece en la media hora.
    for (const hold of holds) {
      if (hold.start > OPEN_MINUTE && hold.start < CLOSE_MINUTE) boundaries.add(hold.start);
      if (hold.end > OPEN_MINUTE && hold.end < CLOSE_MINUTE) boundaries.add(hold.end);
    }
    const ordered = [...boundaries].sort((a, b) => a - b);
    const franjas: { hora_inicio: string; hora_fin: string; estado: Status }[] = [];
    for (let index = 0; index < ordered.length - 1; index++) {
      const start = ordered[index]!, end = ordered[index + 1]!;
      const active = holds.filter((hold) => overlaps(start, end, hold.start, hold.end));
      const status: Status = active.some((hold) => hold.status === 'bloqueado') ? 'bloqueado'
        : active.some((hold) => hold.status === 'ocupado') ? 'ocupado' : active.length ? 'en_revision' : 'libre';
      franjas.push({ hora_inicio: clockTime(start), hora_fin: clockTime(end), estado: status });
    }
    return { fecha: date, bloqueado: franjas.every((slot) => slot.estado === 'bloqueado'), franjas };
  }

  day(id: string, date: string) {
    return { id_recurso: id, zona_horaria: this.timeZone, ...this.slots(id, date) };
  }

  calendar(id: string, from: string, to: string) {
    this.space(id);
    return { id_recurso: id, desde: from, hasta: to, zona_horaria: this.timeZone,
      dias: calendarDays(from, to).map((date) => this.slots(id, date)) };
  }
}
