import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarDays, CalendarPlus, CheckCircle2 } from 'lucide-react';
import { EmptyState, ErrorState, LoadingBlock } from '../../components/ui/Feedback.js';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog.js';
import { ReservationList } from '../../components/reservations/ReservationList.js';
import { RESERVATION_STATUS_LABEL, canCancelReservation } from '../../components/reservations/ReservationStatusBadge.js';
import { useCancelReservation, useMyReservations } from '../../hooks/useReservations.js';
import { apiError } from '../../services/api.js';
import type { ReservationStatus, ReservationView } from '../../types/index.js';
import { formatDateLong, formatTimeRange } from '../../utils/dates.js';

type Filter = ReservationStatus | 'todas';

export function MyReservations() {
  const query = useMyReservations();
  const cancel = useCancelReservation();
  const [filter, setFilter] = useState<Filter>('todas');
  const [target, setTarget] = useState<ReservationView | null>(null);
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const reservations = query.data ?? [];
  const filtered = useMemo(() => filter === 'todas' ? reservations : reservations.filter((item) => item.estado === filter),
    [reservations, filter]);
  const counts = useMemo(() => reservations.reduce<Partial<Record<ReservationStatus, number>>>((all, item) => {
    all[item.estado] = (all[item.estado] ?? 0) + 1;
    return all;
  }, {}), [reservations]);

  function closeDialog() {
    if (cancel.isPending) return;
    setTarget(null);
    setCancelError(null);
    cancel.reset();
  }

  async function confirmCancel() {
    if (!target) return;
    setCancelError(null);
    try {
      await cancel.mutateAsync(target.id);
      setTarget(null);
      setSuccess('La reserva fue cancelada correctamente.');
    } catch (error) {
      setCancelError(apiError(error).message);
    }
  }

  return <>
    <div className="page-heading">
      <div><p className="eyebrow">Tu actividad</p><h1>Mis reservas</h1>
        <p className="page-description">Consulta el estado de tus apartados y cancela los que ya no necesites.</p></div>
      <Link className="button button-primary" to="/espacios"><CalendarPlus size={18} aria-hidden="true" />Reservar un espacio</Link>
    </div>

    {success && <div className="notice notice-success" role="status">
      <CheckCircle2 size={19} aria-hidden="true" /><div><strong>{success}</strong></div>
      <button type="button" className="text-button" onClick={() => setSuccess(null)}>Cerrar</button>
    </div>}

    {query.isLoading && <LoadingBlock label="Cargando tus reservas…" />}
    {query.isError && <ErrorState title="No pudimos cargar tus reservas" message={apiError(query.error).message}
      onRetry={() => void query.refetch()} />}
    {query.data && <>
      <div className="list-toolbar">
        <div className="form-field">
          <label htmlFor="reservation-filter">Filtrar por estado</label>
          <select id="reservation-filter" value={filter} onChange={(event) => setFilter(event.target.value as Filter)}>
            <option value="todas">Todas ({reservations.length})</option>
            {(Object.keys(RESERVATION_STATUS_LABEL) as ReservationStatus[]).map((status) =>
              <option key={status} value={status}>{RESERVATION_STATUS_LABEL[status]} ({counts[status] ?? 0})</option>)}
          </select>
        </div>
        <p aria-live="polite">{filtered.length} {filtered.length === 1 ? 'reserva' : 'reservas'}</p>
      </div>

      {reservations.length === 0 && <EmptyState icon={CalendarDays} title="Todavía no tienes reservas"
        action={<Link className="button button-primary" to="/espacios">Explorar espacios</Link>}>
        Cuando solicites un espacio, aparecerá aquí con su estado de revisión.
      </EmptyState>}
      {reservations.length > 0 && filtered.length === 0 && <EmptyState icon={CalendarDays} title="No hay reservas con ese estado"
        action={<button type="button" className="button button-secondary" onClick={() => setFilter('todas')}>Ver todas</button>}>
        Cambia el filtro para consultar tus demás solicitudes.
      </EmptyState>}
      {filtered.length > 0 && <ReservationList reservations={filtered}
        onCancel={(reservation) => { setSuccess(null); setCancelError(null); setTarget(reservation); }} />}
    </>}

    <ConfirmDialog open={Boolean(target)} title="Cancelar reserva" confirmLabel="Sí, cancelar reserva"
      busy={cancel.isPending} error={cancelError} onConfirm={() => void confirmCancel()} onClose={closeDialog}>
      {target && <p>¿Quieres cancelar tu reserva de <strong>{target.recurso?.nombre ?? 'este espacio'}</strong> el{' '}
        <strong>{formatDateLong(target.fecha)}</strong>, de {formatTimeRange(target.hora_inicio, target.hora_fin)}?</p>}
      <p>Esta acción no se puede deshacer. El horario volverá a quedar disponible para otras personas.</p>
      {target && !canCancelReservation(target.estado) && <p className="field-error">Esta reserva ya no puede cancelarse.</p>}
    </ConfirmDialog>
  </>;
}
