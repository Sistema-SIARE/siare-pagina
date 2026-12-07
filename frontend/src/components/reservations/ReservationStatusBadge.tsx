import type { ReservationStatus } from '../../types/index.js';

export const RESERVATION_STATUS_LABEL: Record<ReservationStatus, string> = {
  pendiente: 'Pendiente', aprobada: 'Aprobada', en_curso: 'En curso',
  finalizada: 'Finalizada', rechazada: 'Rechazada', cancelada: 'Cancelada',
};

const RESERVATION_STATUS_CLASS: Record<ReservationStatus, string> = {
  pendiente: 'status-badge status-pendiente',
  aprobada: 'status-badge status-aprobada',
  en_curso: 'status-badge status-en_curso',
  finalizada: 'status-badge status-finalizada',
  rechazada: 'status-badge status-rechazada',
  cancelada: 'status-badge status-cancelada',
};

export function ReservationStatusBadge({ status }: { status: ReservationStatus }) {
  return <span className={RESERVATION_STATUS_CLASS[status]}>{RESERVATION_STATUS_LABEL[status]}</span>;
}

export function canCancelReservation(status: ReservationStatus): boolean {
  return status === 'pendiente' || status === 'aprobada';
}
