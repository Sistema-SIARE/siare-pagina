import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, CalendarDays, CheckCircle2, Clock3, MapPin, Users } from 'lucide-react';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog.js';
import { ErrorState, LoadingBlock } from '../../components/ui/Feedback.js';
import { ReservationStatusBadge, canCancelReservation } from '../../components/reservations/ReservationStatusBadge.js';
import { useCancelReservation, useReservation } from '../../hooks/useReservations.js';
import { apiError } from '../../services/api.js';
import type { ReservationStatus } from '../../types/index.js';
import { formatDateLong, formatTimeRange, formatTimestamp } from '../../utils/dates.js';

const statusDescription: Record<ReservationStatus, string> = {
  pendiente: 'El encargado de área revisará tu solicitud. Te avisaremos cuando cambie de estado.',
  aprobada: 'Tu apartado está aprobado. Presenta esta información el día de la actividad.',
  en_curso: 'El apartado está en curso en este momento.',
  finalizada: 'El apartado ya finalizó.',
  rechazada: 'La solicitud fue rechazada. Consulta el motivo y puedes buscar otro horario.',
  cancelada: 'Esta solicitud fue cancelada y su horario quedó libre.',
};

export function MyReservationDetail() {
  const { id } = useParams<{ id: string }>();
  const query = useReservation(id);
  const cancel = useCancelReservation();
  const [confirming, setConfirming] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  async function confirmCancel() {
    if (!query.data) return;
    setCancelError(null);
    try {
      await cancel.mutateAsync(query.data.id);
      setConfirming(false);
      setSuccess('La reserva fue cancelada correctamente.');
    } catch (error) {
      setCancelError(apiError(error).message);
    }
  }

  if (query.isLoading) return <div className="page-detail-loading"><LoadingBlock label="Cargando la reserva…" /></div>;
  if (query.isError || !query.data) {
    const failure = query.error ? apiError(query.error) : null;
    const status = failure?.status;
    return <ErrorState
      title={status === 404 ? 'No encontramos esta reserva' : status === 403 ? 'No tienes acceso a esta reserva' : 'No pudimos cargar la reserva'}
      message={status === 404 ? 'Puede que no exista o que haya sido eliminada.'
        : status === 403 ? 'Esta solicitud no pertenece a tu cuenta.'
        : failure?.message ?? 'Revisa la conexión e inténtalo de nuevo.'}
      onRetry={status === 404 || status === 403 ? undefined : () => void query.refetch()} />;
  }

  const reservation = query.data;
  return <article className="reservation-detail">
    <nav className="breadcrumb" aria-label="Migas de pan">
      <Link to="/account/reservations"><ArrowLeft size={15} aria-hidden="true" />Mis reservas</Link>
      <span aria-hidden="true">/</span><span>Detalle</span>
    </nav>

    <header className="detail-heading">
      <div><p className="eyebrow">Solicitud de apartado</p><h1>{reservation.recurso?.nombre ?? 'Reserva de espacio'}</h1>
        <p className="page-description">{statusDescription[reservation.estado]}</p></div>
      <ReservationStatusBadge status={reservation.estado} />
    </header>

    {success && <div className="notice notice-success" role="status">
      <CheckCircle2 size={19} aria-hidden="true" /><div><strong>{success}</strong></div>
      <button type="button" className="text-button" onClick={() => setSuccess(null)}>Cerrar</button>
    </div>}

    <div className="detail-grid">
      <section className="detail-panel" aria-labelledby="reservation-details-title">
        <div className="panel-heading"><div><p className="eyebrow">Apartado</p><h2 id="reservation-details-title">Datos de la reserva</h2></div></div>
        <dl className="detail-list">
          <div><dt><CalendarDays size={17} aria-hidden="true" />Fecha</dt><dd>{formatDateLong(reservation.fecha)}</dd></div>
          <div><dt><Clock3 size={17} aria-hidden="true" />Horario</dt><dd>{formatTimeRange(reservation.hora_inicio, reservation.hora_fin)}</dd></div>
          <div><dt><Users size={17} aria-hidden="true" />Asistentes</dt><dd>{reservation.asistentes_estimados}</dd></div>
          <div><dt><MapPin size={17} aria-hidden="true" />Ubicación</dt><dd>{reservation.recurso?.ubicacion ?? 'Consulta el espacio'}</dd></div>
          <div className="detail-list-wide"><dt>Motivo</dt><dd>{reservation.motivo}</dd></div>
        </dl>
        {reservation.estado === 'rechazada' && reservation.motivo_rechazo && <div className="notice notice-error">
          <div><strong>Motivo del rechazo</strong><p>{reservation.motivo_rechazo}</p></div>
        </div>}
      </section>

      <aside className="detail-panel" aria-labelledby="reservation-history-title">
        <div className="panel-heading"><div><p className="eyebrow">Seguimiento</p><h2 id="reservation-history-title">Estado de la solicitud</h2></div></div>
        <ol className="status-timeline">
          <li className="complete"><span aria-hidden="true" /><div><strong>Solicitud enviada</strong><p>{formatTimestamp(reservation.created_at)}</p></div></li>
          {reservation.revisado_en && <li className="complete"><span aria-hidden="true" /><div>
            <strong>Revisada por el encargado de área</strong><p>{formatTimestamp(reservation.revisado_en)}</p></div></li>}
          <li className={reservation.estado === 'pendiente' ? 'current' : 'complete'}><span aria-hidden="true" /><div>
            <strong>{reservation.estado === 'pendiente' ? 'En espera de revisión' : 'Resolución'}</strong>
            <p><ReservationStatusBadge status={reservation.estado} /></p></div></li>
        </ol>
        <div className="detail-actions">
          {canCancelReservation(reservation.estado) && <button type="button" className="button button-danger"
            onClick={() => { setSuccess(null); setCancelError(null); setConfirming(true); }}>Cancelar reserva</button>}
          <Link className="button button-secondary" to={`/espacios/${reservation.id_recurso}`}>Buscar otro horario</Link>
        </div>
      </aside>
    </div>

    <ConfirmDialog open={confirming} title="Cancelar reserva" confirmLabel="Sí, cancelar reserva"
      busy={cancel.isPending} error={cancelError} onConfirm={() => void confirmCancel()}
      onClose={() => { if (!cancel.isPending) { setConfirming(false); setCancelError(null); cancel.reset(); } }}>
      <p>¿Quieres cancelar tu reserva de <strong>{reservation.recurso?.nombre ?? 'este espacio'}</strong> el{' '}
        <strong>{formatDateLong(reservation.fecha)}</strong>, de {formatTimeRange(reservation.hora_inicio, reservation.hora_fin)}?</p>
      <p>Esta acción no se puede deshacer.</p>
    </ConfirmDialog>
  </article>;
}
