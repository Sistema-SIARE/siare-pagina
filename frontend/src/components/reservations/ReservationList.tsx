import { Link } from 'react-router-dom';
import { CalendarDays, Clock3, MapPin, Users } from 'lucide-react';
import type { ReservationView } from '../../types/index.js';
import { formatDateLong, formatTimeRange } from '../../utils/dates.js';
import { canCancelReservation, ReservationStatusBadge } from './ReservationStatusBadge.js';

export function ReservationList({ reservations, onCancel }: {
  reservations: ReservationView[];
  onCancel?: (reservation: ReservationView) => void;
}) {
  return <ul className="reservation-list">
    {reservations.map((reservation) => <li key={reservation.id}>
      <article className="reservation-card" aria-labelledby={`reservation-${reservation.id}`}>
        <div className="reservation-card-head">
          <div>
            <p className="eyebrow">{reservation.recurso?.ubicacion ?? 'Espacio institucional'}</p>
            <h2 id={`reservation-${reservation.id}`}>
              <Link to={`/account/reservations/${reservation.id}`}>{reservation.recurso?.nombre ?? 'Reserva de espacio'}</Link>
            </h2>
          </div>
          <ReservationStatusBadge status={reservation.estado} />
        </div>
        <ul className="reservation-meta">
          <li><CalendarDays size={16} aria-hidden="true" /><span>{formatDateLong(reservation.fecha)}</span></li>
          <li><Clock3 size={16} aria-hidden="true" /><span>{formatTimeRange(reservation.hora_inicio, reservation.hora_fin)}</span></li>
          <li><Users size={16} aria-hidden="true" /><span>{reservation.asistentes_estimados} {reservation.asistentes_estimados === 1 ? 'asistente' : 'asistentes'}</span></li>
          {reservation.recurso?.ubicacion && <li><MapPin size={16} aria-hidden="true" /><span>{reservation.recurso.ubicacion}</span></li>}
        </ul>
        <p className="reservation-reason">{reservation.motivo}</p>
        {reservation.estado === 'rechazada' && reservation.motivo_rechazo && <div className="notice notice-error">
          <div><strong>Motivo del rechazo</strong><p>{reservation.motivo_rechazo}</p></div>
        </div>}
        <div className="reservation-actions">
          <Link className="button button-secondary" to={`/account/reservations/${reservation.id}`}>Ver detalle</Link>
          {onCancel && canCancelReservation(reservation.estado) && <button type="button" className="text-button text-danger"
            onClick={() => onCancel(reservation)}>Cancelar reserva</button>}
        </div>
      </article>
    </li>)}
  </ul>;
}
