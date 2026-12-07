import { DayPicker } from 'react-day-picker';
import { es } from 'date-fns/locale';
import { dateKey, dateFromKey } from '../../utils/dates';
import { useState, type FormEvent } from 'react';
import { CalendarDays, CheckCircle2, Users } from 'lucide-react';
import { RESERVATION_STATUS_LABEL, ReservationStatusBadge } from '../../components/reservations/ReservationStatusBadge.js';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog.js';
import { EmptyState, ErrorState, LoadingBlock } from '../../components/ui/Feedback.js';
import { FormDialog } from '../../components/ui/FormDialog.js';
import { useAgentReservations, useChangeReservationStatus } from '../../hooks/useAgent.js';
import { useCancelReservation } from '../../hooks/useReservations.js';
import { useResources } from '../../hooks/useResources.js';
import { apiError } from '../../services/api.js';
import { USER_TYPE_LABEL, type AgentReservationFilters, type ReservationStatus, type ReservationView } from '../../types/index.js';
import { formatDateLong, formatTimeRange } from '../../utils/dates.js';

export function AgentReservations() {
  const [calendarView, setCalendarView] = useState(false);
  const calendarQuery = useAgentReservations({});
  const [approveTarget, setApproveTarget] = useState<ReservationView | null>(null);
  const [filters, setFilters] = useState<AgentReservationFilters>({ estado: '', fecha: '', id_recurso: '' });
  const spacesQuery = useResources({ tipo: 'espacio' });
  const query = useAgentReservations(filters);
  const changeStatus = useChangeReservationStatus();
  const cancel = useCancelReservation();

  const [rejectTarget, setRejectTarget] = useState<ReservationView | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [rejectError, setRejectError] = useState<string | null>(null);
  const [cancelTarget, setCancelTarget] = useState<ReservationView | null>(null);
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);

  const reservations = query.data ?? [];

  async function runTransition(id: string, estado: Exclude<ReservationStatus, 'pendiente' | 'cancelada'>) {
    setFeedback(null);
    try {
      await changeStatus.mutateAsync({ id, estado });
      setFeedback({ kind: 'success', text: `Reserva actualizada a ${RESERVATION_STATUS_LABEL[estado].toLowerCase()}.` });
    } catch (error) {
      setFeedback({ kind: 'error', text: apiError(error).message });
    }
  }

  async function submitReject(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!rejectTarget) return;
    const reason = rejectReason.trim();
    if (reason.length < 5 || reason.length > 300) {
      setRejectError('Describe el motivo del rechazo (entre 5 y 300 caracteres).');
      return;
    }
    setRejectError(null);
    try {
      await changeStatus.mutateAsync({ id: rejectTarget.id, estado: 'rechazada', motivo_rechazo: reason });
      setRejectTarget(null);
      setRejectReason('');
      setFeedback({ kind: 'success', text: 'La reserva fue rechazada.' });
    } catch (error) {
      setRejectError(apiError(error).message);
    }
  }

  async function confirmCancel() {
    if (!cancelTarget) return;
    setCancelError(null);
    try {
      await cancel.mutateAsync(cancelTarget.id);
      setCancelTarget(null);
      setFeedback({ kind: 'success', text: 'La reserva fue cancelada.' });
    } catch (error) {
      setCancelError(apiError(error).message);
    }
  }

  return <>
    <div className="page-heading">
      <div><p className="eyebrow">Panel de área</p><h1>Reservas de espacios</h1>
        <p className="page-description">Revisa solicitudes, aprueba o rechaza apartados y registra el inicio y fin de cada actividad.</p></div>
    </div>

    <div className="detail-actions"><button type="button" className="button button-secondary" onClick={()=>setCalendarView(v=>!v)}>{calendarView ? 'Ocultar calendario' : 'Ver calendario de apartados'}</button></div>
    {calendarView && <section className="detail-panel"><h2>Agenda de espacios</h2><p>Selecciona un día para revisar sus solicitudes. Ámbar: en revisión. Azul: aprobado o en curso.</p>
      {calendarQuery.isError && <p role="alert">No se pudo cargar la agenda. <button onClick={()=>void calendarQuery.refetch()}>Reintentar</button></p>}
      <DayPicker mode="single" locale={es} selected={filters.fecha ? dateFromKey(filters.fecha) : undefined} onSelect={d=>setFilters(f=>({...f,fecha:d ? dateKey(d):''}))}
        modifiers={{pendiente:(calendarQuery.data??[]).filter(r=>r.estado==='pendiente' && (!filters.id_recurso || r.id_recurso===filters.id_recurso)).map(r=>dateFromKey(r.fecha)), ocupado:(calendarQuery.data??[]).filter(r=>['aprobada','en_curso'].includes(r.estado) && (!filters.id_recurso || r.id_recurso===filters.id_recurso)).map(r=>dateFromKey(r.fecha))}}
        modifiersStyles={{pendiente:{borderBottom:'3px solid #d97706'},ocupado:{outline:'2px solid #2563eb'}}} />
    </section>}
    <section className="catalog-filters" aria-label="Filtros de reservas">
      <div className="filter-grid">
        <div className="form-field">
          <label htmlFor="agent-res-status">Estado</label>
          <select id="agent-res-status" value={filters.estado ?? ''}
            onChange={(event) => setFilters((cur) => ({ ...cur, estado: event.target.value as ReservationStatus | '' }))}>
            <option value="">Todos los estados</option>
            {(Object.keys(RESERVATION_STATUS_LABEL) as ReservationStatus[]).map((status) =>
              <option key={status} value={status}>{RESERVATION_STATUS_LABEL[status]}</option>)}
          </select>
        </div>
        <div className="form-field">
          <label htmlFor="agent-res-date">Fecha</label>
          <input id="agent-res-date" type="date" value={filters.fecha ?? ''}
            onChange={(event) => setFilters((cur) => ({ ...cur, fecha: event.target.value }))} />
        </div>
        <div className="form-field">
          <label htmlFor="agent-res-space">Espacio</label>
          <select id="agent-res-space" value={filters.id_recurso ?? ''}
            onChange={(event) => setFilters((cur) => ({ ...cur, id_recurso: event.target.value }))}>
            <option value="">Todos los espacios</option>
            {(spacesQuery.data ?? []).map((space) => <option key={space.id} value={space.id}>{space.nombre}</option>)}
          </select>
        </div>
      </div>
      {(filters.estado || filters.fecha || filters.id_recurso) && <div className="filter-footer">
        <p>{reservations.length} resultados</p>
        <button type="button" className="text-button" onClick={() => setFilters({ estado: '', fecha: '', id_recurso: '' })}>
          Limpiar filtros
        </button>
      </div>}
    </section>

    {feedback && <div className={`notice notice-${feedback.kind}`} role={feedback.kind === 'error' ? 'alert' : 'status'}>
      {feedback.kind === 'success' && <CheckCircle2 size={19} aria-hidden="true" />}
      <div><strong>{feedback.text}</strong></div>
      <button type="button" className="text-button" onClick={() => setFeedback(null)}>Cerrar</button>
    </div>}

    {query.isLoading && <LoadingBlock label="Cargando reservas del área…" />}
    {query.isError && <ErrorState title="No pudimos cargar las reservas" message={apiError(query.error).message}
      onRetry={() => void query.refetch()} />}

    {query.data && reservations.length === 0 && <EmptyState icon={CalendarDays} title="No hay reservas con esos filtros">
      Cuando lleguen nuevas solicitudes o cambies los filtros aparecerán aquí.
    </EmptyState>}

    {query.data && reservations.length > 0 && <div className="reservation-list">
      {reservations.map((item) => <article key={item.id} className="reservation-card">
        <div className="reservation-card-header">
          <div>
            <h2>{item.recurso?.nombre ?? 'Espacio'}</h2>
            <p>{item.solicitante ? `${item.solicitante.nombre} ${item.solicitante.apellidos} · ${USER_TYPE_LABEL[item.solicitante.tipo_usuario]}` : 'Solicitante'}</p>
          </div>
          <ReservationStatusBadge status={item.estado} />
        </div>
        <dl className="reservation-card-meta">
          <div><dt>Fecha</dt><dd>{formatDateLong(item.fecha)}</dd></div>
          <div><dt>Horario</dt><dd>{formatTimeRange(item.hora_inicio, item.hora_fin)}</dd></div>
          <div><dt>Asistentes</dt><dd><Users size={15} aria-hidden="true" />{item.asistentes_estimados}</dd></div>
          <div><dt>Motivo</dt><dd>{item.motivo}</dd></div>
        </dl>
        {item.estado === 'rechazada' && item.motivo_rechazo && <p className="rejection-note">Motivo del rechazo: {item.motivo_rechazo}</p>}
        <div className="reservation-actions">
          <div className="action-cluster">
            {item.estado === 'pendiente' && <>
              <button type="button" className="button button-primary" disabled={changeStatus.isPending}
                onClick={() => setApproveTarget(item)}>Aprobar</button>
              <button type="button" className="button button-danger" disabled={changeStatus.isPending}
                onClick={() => { setRejectTarget(item); setRejectReason(''); setRejectError(null); }}>Rechazar</button>
            </>}
            {item.estado === 'aprobada' && <button type="button" className="button button-primary" disabled={changeStatus.isPending}
              onClick={() => void runTransition(item.id, 'en_curso')}>Iniciar actividad</button>}
            {item.estado === 'en_curso' && <button type="button" className="button button-primary" disabled={changeStatus.isPending}
              onClick={() => void runTransition(item.id, 'finalizada')}>Finalizar</button>}
            {(item.estado === 'pendiente' || item.estado === 'aprobada') && <button type="button" className="button button-secondary"
              onClick={() => { setCancelTarget(item); setCancelError(null); }}>Cancelar</button>}
          </div>
        </div>
      </article>)}
    </div>}

    <FormDialog open={Boolean(rejectTarget)} title="Rechazar reserva" submitLabel="Rechazar reserva" submitVariant="danger"
      busy={changeStatus.isPending} error={rejectError} onSubmit={(event) => void submitReject(event)}
      onClose={() => { if (!changeStatus.isPending) setRejectTarget(null); }}>
      {rejectTarget && <p className="field-hint">Espacio: <strong>{rejectTarget.recurso?.nombre}</strong> ({formatDateLong(rejectTarget.fecha)})</p>}
      <div className="form-field">
        <label htmlFor="agent-reject-reason">Motivo del rechazo</label>
        <textarea id="agent-reject-reason" rows={3} maxLength={300} value={rejectReason}
          onChange={(event) => setRejectReason(event.target.value)} placeholder="Indica por qué no es posible aprobar el apartado." />
      </div>
    </FormDialog>

    <ConfirmDialog open={Boolean(approveTarget)} title="Aprobar apartado" confirmLabel="Sí, aprobar" busy={changeStatus.isPending}
      onClose={()=>{if(!changeStatus.isPending)setApproveTarget(null);}} onConfirm={async()=>{if(approveTarget){await runTransition(approveTarget.id,'aprobada');setApproveTarget(null);}}}>
      <p>¿Confirmas aprobar el apartado de {approveTarget?.recurso?.nombre}? El horario permanecerá bloqueado para otras solicitudes.</p>
    </ConfirmDialog>
    <ConfirmDialog open={Boolean(cancelTarget)} title="Cancelar reserva" confirmLabel="Sí, cancelar"
      busy={cancel.isPending} error={cancelError} onConfirm={() => void confirmCancel()}
      onClose={() => { if (!cancel.isPending) setCancelTarget(null); }}>
      {cancelTarget && <p>¿Confirmas cancelar la reserva de <strong>{cancelTarget.recurso?.nombre}</strong> para el {formatDateLong(cancelTarget.fecha)}?</p>}
    </ConfirmDialog>
  </>;
}

