import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, CalendarClock, CheckCircle2, ClipboardCheck, Package, UserCheck } from 'lucide-react';
import { LoanStatusBadge, RETURN_CONDITION_LABEL, canCancelMyLoan } from '../../components/loans/LoanStatusBadge.js';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog.js';
import { ErrorState, LoadingBlock } from '../../components/ui/Feedback.js';
import { useCancelMyLoan, useLoan } from '../../hooks/useLoans.js';
import { apiError } from '../../services/api.js';
import type { LoanStatus } from '../../types/index.js';
import { formatTimestamp } from '../../utils/dates.js';

const statusDescription: Record<LoanStatus, string> = {
  pendiente: 'El encargado de área revisará la disponibilidad de los equipos solicitados.',
  autorizado: 'Tu préstamo fue autorizado. Acude a recoger el equipo en el horario indicado.',
  entregado: 'Los equipos fueron entregados. Recuerda devolverlos antes de la fecha esperada.',
  devuelto: 'Los equipos ya fueron devueltos y el préstamo concluyó.',
  rechazado: 'La solicitud fue rechazada. Consulta el motivo y realiza una nueva solicitud si lo necesitas.',
  cancelado: 'Este préstamo fue cancelado.',
};

export function MyLoanDetail() {
  const { id } = useParams<{ id: string }>();
  const query = useLoan(id);
  const cancel = useCancelMyLoan();
  const [confirming, setConfirming] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  async function confirmCancel() {
    if (!query.data) return;
    setCancelError(null);
    try {
      await cancel.mutateAsync(query.data.id);
      setConfirming(false);
      setSuccess('La solicitud de préstamo fue cancelada.');
    } catch (error) {
      setCancelError(apiError(error).message);
    }
  }

  if (query.isLoading) return <div className="page-detail-loading"><LoadingBlock label="Cargando el préstamo…" /></div>;
  if (query.isError || !query.data) {
    const failure = query.error ? apiError(query.error) : null;
    const status = failure?.status;
    return <ErrorState
      title={status === 404 ? 'No encontramos este préstamo' : status === 403 ? 'No tienes acceso a este préstamo' : 'No pudimos cargar el préstamo'}
      message={status === 404 ? 'Puede que no exista o haya sido retirado.'
        : status === 403 ? 'Esta solicitud no pertenece a tu cuenta.'
        : failure?.message ?? 'Revisa la conexión e inténtalo de nuevo.'}
      onRetry={status === 404 || status === 403 ? undefined : () => void query.refetch()}
    />;
  }

  const loan = query.data;
  return <article className="reservation-detail">
    <nav className="breadcrumb" aria-label="Migas de pan">
      <Link to="/account/loans"><ArrowLeft size={15} aria-hidden="true" />Mis préstamos</Link>
      <span aria-hidden="true">/</span><span>Detalle</span>
    </nav>

    <header className="detail-heading">
      <div><p className="eyebrow">Solicitud de préstamo</p><h1>Préstamo de equipo</h1>
        <p className="page-description">{statusDescription[loan.estado]}</p></div>
      <LoanStatusBadge status={loan.estado} />
    </header>

    {success && <div className="notice notice-success" role="status">
      <CheckCircle2 size={19} aria-hidden="true" /><div><strong>{success}</strong></div>
      <button type="button" className="text-button" onClick={() => setSuccess(null)}>Cerrar</button>
    </div>}

    <div className="detail-grid">
      <section className="detail-panel" aria-labelledby="loan-details-title">
        <div className="panel-heading"><div><p className="eyebrow">Préstamo</p><h2 id="loan-details-title">Datos de la solicitud</h2></div></div>
        <dl className="detail-list">
          <div><dt><CalendarClock size={17} aria-hidden="true" />Salida programada</dt><dd>{formatTimestamp(loan.fecha_salida)}</dd></div>
          <div><dt><CalendarClock size={17} aria-hidden="true" />Devolución esperada</dt><dd>{formatTimestamp(loan.fecha_devolucion_esperada)}</dd></div>
          {loan.fecha_devolucion_real && <div><dt><ClipboardCheck size={17} aria-hidden="true" />Devolución registrada</dt><dd>{formatTimestamp(loan.fecha_devolucion_real)}</dd></div>}
          <div className="detail-list-wide"><dt>Motivo</dt><dd>{loan.motivo}</dd></div>
          <div className="detail-list-wide">
            <dt><Package size={17} aria-hidden="true" />Equipos incluidos</dt>
            <dd>
              <ul className="loan-detail-items">
                {loan.items.map((item) => <li key={item.id_recurso}>
                  <Link to={`/equipos/${item.id_recurso}`}>{item.nombre ?? item.id_recurso}</Link>
                  <span>× {item.cantidad}</span>
                </li>)}
              </ul>
            </dd>
          </div>
          {loan.receptor_nombre && <div className="detail-list-wide">
            <dt><UserCheck size={17} aria-hidden="true" />Receptor registrado</dt>
            <dd>{loan.receptor_nombre} · {loan.receptor_matricula} · {loan.receptor_correo}</dd>
          </div>}
          {loan.condicion_devolucion && <div className="detail-list-wide">
            <dt>Condición de devolución</dt>
            <dd>{RETURN_CONDITION_LABEL[loan.condicion_devolucion]}{loan.observaciones_devolucion ? ` — ${loan.observaciones_devolucion}` : ''}</dd>
          </div>}
        </dl>
        {loan.estado === 'rechazado' && loan.motivo_rechazo && <div className="notice notice-error">
          <div><strong>Motivo del rechazo</strong><p>{loan.motivo_rechazo}</p></div>
        </div>}
      </section>

      <aside className="detail-panel" aria-labelledby="loan-history-title">
        <div className="panel-heading"><div><p className="eyebrow">Seguimiento</p><h2 id="loan-history-title">Estado de la solicitud</h2></div></div>
        <ol className="status-timeline">
          <li className="complete"><span aria-hidden="true" /><div><strong>Solicitud enviada</strong><p>{formatTimestamp(loan.created_at)}</p></div></li>
          {loan.id_agente && <li className="complete"><span aria-hidden="true" /><div><strong>Revisada por encargado de área</strong><p>{formatTimestamp(loan.updated_at)}</p></div></li>}
          <li className={loan.estado === 'pendiente' ? 'current' : 'complete'}><span aria-hidden="true" /><div>
            <strong>{loan.estado === 'pendiente' ? 'En espera de revisión' : 'Estado actual'}</strong>
            <p><LoanStatusBadge status={loan.estado} /></p></div></li>
        </ol>
        <div className="detail-actions">
          {canCancelMyLoan(loan.estado) && <button type="button" className="button button-danger"
            onClick={() => { setSuccess(null); setCancelError(null); setConfirming(true); }}>Cancelar solicitud</button>}
          <Link className="button button-secondary" to="/equipos">Volver al catálogo de equipos</Link>
        </div>
      </aside>
    </div>

    <ConfirmDialog open={confirming} title="Cancelar solicitud de préstamo" confirmLabel="Sí, cancelar solicitud"
      busy={cancel.isPending} error={cancelError} onConfirm={() => void confirmCancel()}
      onClose={() => { if (!cancel.isPending) { setConfirming(false); setCancelError(null); cancel.reset(); } }}>
      <p>¿Quieres cancelar tu solicitud programada para el <strong>{formatTimestamp(loan.fecha_salida)}</strong>?</p>
      <p>Esta acción no se puede deshacer.</p>
    </ConfirmDialog>
  </article>;
}

