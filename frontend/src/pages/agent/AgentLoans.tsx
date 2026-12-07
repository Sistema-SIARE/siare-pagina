import { LoanOverview, LoanEquipment, LoanSchedule } from '../../components/loans/LoanOverview';
import { useState, type FormEvent } from 'react';
import { CheckCircle2, Package } from 'lucide-react';
import { LOAN_STATUS_LABEL, LoanStatusBadge, RETURN_CONDITION_LABEL } from '../../components/loans/LoanStatusBadge.js';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog.js';
import { EmptyState, ErrorState, LoadingBlock } from '../../components/ui/Feedback.js';
import { FormDialog } from '../../components/ui/FormDialog.js';
import {
  useAgentLoans, useAgentInventory, useAuthorizeLoan, useCancelAuthorizedLoan, useDeliverLoan, useRejectLoan, useReturnLoan,
} from '../../hooks/useAgent.js';
import { apiError } from '../../services/api.js';
import { USER_TYPE_LABEL, type LoanStatus, type LoanView, type ReturnCondition } from '../../types/index.js';
import { institutionalDateTimeParts, institutionalInstantIso } from '../../utils/dates.js';

export function AgentLoans() {
  const [estado, setEstado] = useState<LoanStatus | ''>('');
  const query = useAgentLoans('');
  const inventory = useAgentInventory();
  const authorize = useAuthorizeLoan();
  const reject = useRejectLoan();
  const deliver = useDeliverLoan();
  const cancelAuthorized = useCancelAuthorizedLoan();
  const returnLoan = useReturnLoan();

  const [authTarget, setAuthTarget] = useState<LoanView | null>(null);
  const [receptorNombre, setReceptorNombre] = useState('');
  const [receptorMatricula, setReceptorMatricula] = useState('');
  const [receptorCorreo, setReceptorCorreo] = useState('');
  const [fechaSalida, setFechaSalida] = useState('');
  const [horaSalida, setHoraSalida] = useState('');
  const [fechaDevolucion, setFechaDevolucion] = useState('');
  const [horaDevolucion, setHoraDevolucion] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);

  const [rejectTarget, setRejectTarget] = useState<LoanView | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [rejectError, setRejectError] = useState<string | null>(null);

  const [cancelTarget, setCancelTarget] = useState<LoanView | null>(null);
  const [cancelError, setCancelError] = useState<string | null>(null);

  const [returnTarget, setReturnTarget] = useState<LoanView | null>(null);
  const [condicion, setCondicion] = useState<ReturnCondition>('buena');
  const [observaciones, setObservaciones] = useState('');
  const [returnError, setReturnError] = useState<string | null>(null);
  const [returnDate, setReturnDate] = useState('');

  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);

  const allLoans = query.data ?? [];
  const loans = estado ? allLoans.filter(l=>l.estado===estado) : allLoans;
  const now = Date.now();

  function openAuthorize(loan: LoanView) {
    const start = institutionalDateTimeParts(loan.fecha_salida);
    const end = institutionalDateTimeParts(loan.fecha_devolucion_esperada);
    setAuthTarget(loan);
    setReceptorNombre(loan.solicitante ? `${loan.solicitante.nombre} ${loan.solicitante.apellidos}`.trim() : '');
    setReceptorMatricula(loan.solicitante?.matricula ?? '');
    setReceptorCorreo(loan.solicitante?.correo ?? '');
    setFechaSalida(start?.fecha ?? '');
    setHoraSalida(start?.hora ?? '');
    setFechaDevolucion(end?.fecha ?? '');
    setHoraDevolucion(end?.hora ?? '');
    setAuthError(null);
  }

  async function submitAuthorize(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!authTarget) return;
    const salidaIso = institutionalInstantIso(fechaSalida, horaSalida);
    const devolucionIso = institutionalInstantIso(fechaDevolucion, horaDevolucion);
    if (!salidaIso || !devolucionIso || Date.parse(salidaIso) >= Date.parse(devolucionIso)) {
      setAuthError('Verifica que las fechas y horas de salida y devolución sean válidas.');
      return;
    }
    if (!receptorNombre.trim() || !receptorMatricula.trim() || !receptorCorreo.trim()) {
      setAuthError('Completa nombre, matrícula y correo del receptor.');
      return;
    }
    setAuthError(null);
    try {
      await authorize.mutateAsync({
        id: authTarget.id,
        input: {
          fecha_salida: salidaIso,
          fecha_devolucion_esperada: devolucionIso,
          receptor_nombre: receptorNombre.trim(),
          receptor_matricula: receptorMatricula.trim(),
          receptor_correo: receptorCorreo.trim(),
        },
      });
      setAuthTarget(null);
      setFeedback({ kind: 'success', text: 'Préstamo autorizado e inventario descontado.' });
    } catch (error) {
      setAuthError(apiError(error).message);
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
      await reject.mutateAsync({ id: rejectTarget.id, motivo_rechazo: reason });
      setRejectTarget(null);
      setRejectReason('');
      setFeedback({ kind: 'success', text: 'Solicitud de préstamo rechazada.' });
    } catch (error) {
      setRejectError(apiError(error).message);
    }
  }

  async function runDeliver(id: string) {
    setFeedback(null);
    try {
      await deliver.mutateAsync(id);
      setFeedback({ kind: 'success', text: 'Entrega del préstamo registrada.' });
    } catch (error) {
      setFeedback({ kind: 'error', text: apiError(error).message });
    }
  }

  async function confirmCancelAuthorized() {
    if (!cancelTarget) return;
    setCancelError(null);
    try {
      await cancelAuthorized.mutateAsync(cancelTarget.id);
      setCancelTarget(null);
      setFeedback({ kind: 'success', text: 'Préstamo autorizado cancelado y unidades reintegradas.' });
    } catch (error) {
      setCancelError(apiError(error).message);
    }
  }

  async function submitReturn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!returnTarget) return;
    const obs = observaciones.trim();
    const actualReturn = returnDate ? institutionalInstantIso(returnDate.split('T')[0], returnDate.split('T')[1]) : undefined;
    if (returnDate && !actualReturn) { setReturnError('Indica una fecha y hora de devolución válidas.'); return; }
    if (condicion !== 'buena' && obs.length < 5) {
      setReturnError('Describe el estado del equipo cuando la condición sea regular o dañada (mínimo 5 caracteres).');
      return;
    }
    setReturnError(null);
    try {
      await returnLoan.mutateAsync({
        id: returnTarget.id,
        input: { condicion_devolucion: condicion, observaciones_devolucion: obs, ...(actualReturn ? {fecha_devolucion_real: actualReturn} : {}) },
      });
      setReturnTarget(null);
      setObservaciones('');
      setReturnDate('');
      setCondicion('buena');
      setFeedback({ kind: 'success', text: 'Devolución registrada correctamente.' });
    } catch (error) {
      setReturnError(apiError(error).message);
    }
  }

  return <>
    <div className="page-heading">
      <div><p className="eyebrow">Panel de área</p><h1>Préstamos de equipos</h1>
        <p className="page-description">Autoriza solicitudes registrando al receptor, entrega equipos y registra devoluciones.</p></div>
    </div>

    <LoanOverview loans={allLoans} />
    <section className="loan-filter-panel" aria-label="Filtrar préstamos">
      <div className="loan-filter-heading"><h2>Bandeja de solicitudes</h2><p>Revisa, autoriza y registra la entrega de equipos.</p></div>
      <div className="filter-grid">
        <div className="form-field">
          <label htmlFor="agent-loan-status">Estado</label>
          <select id="agent-loan-status" value={estado} onChange={(event) => setEstado(event.target.value as LoanStatus | '')}>
            <option value="">Todos los estados</option>
            {(Object.keys(LOAN_STATUS_LABEL) as LoanStatus[]).map((status) =>
              <option key={status} value={status}>{LOAN_STATUS_LABEL[status]}</option>)}
          </select>
        </div>
      </div>
    </section>

    {feedback && <div className={`notice notice-${feedback.kind}`} role={feedback.kind === 'error' ? 'alert' : 'status'}>
      {feedback.kind === 'success' && <CheckCircle2 size={19} aria-hidden="true" />}
      <div><strong>{feedback.text}</strong></div>
      <button type="button" className="text-button" onClick={() => setFeedback(null)}>Cerrar</button>
    </div>}

    {query.isLoading && <LoadingBlock label="Cargando préstamos del área…" />}
    {query.isError && <ErrorState title="No pudimos cargar los préstamos" message={apiError(query.error).message}
      onRetry={() => void query.refetch()} />}

    {query.data && loans.length === 0 && <EmptyState icon={Package} title="No hay préstamos en este estado">
      Cuando lleguen solicitudes aparecerán aquí para su revisión y entrega.
    </EmptyState>}

    {query.data && loans.length > 0 && <div className="loan-card-grid loan-area-grid">
      {loans.map((item) => {
        const overdue = (item.estado === 'autorizado' || item.estado === 'entregado') &&
          Date.parse(item.fecha_devolucion_esperada) <= now;
        return <article key={item.id} className={`loan-card loan-state-${item.estado} ${overdue ? 'loan-overdue' : ''}`}>
          <div className="loan-card-heading">
            <div>
              <p className="loan-reference">SOLICITUD · {item.id.slice(0,8).toUpperCase()}</p>
              <h2>{item.solicitante ? `${item.solicitante.nombre} ${item.solicitante.apellidos}` : 'Solicitante'}</h2>
              <p>{item.solicitante ? `${item.solicitante.nombre} ${item.solicitante.apellidos} (${item.solicitante.matricula}) · ${USER_TYPE_LABEL[item.solicitante.tipo_usuario]}` : 'Solicitante'}</p>
            </div>
            <div className="badge-row">
              {overdue && <span className="status-badge status-rechazado">Vencido</span>}
              <LoanStatusBadge status={item.estado} />
            </div>
          </div>
          <LoanEquipment loan={item} />
          <LoanSchedule loan={item} />
          <div className="loan-purpose"><span>Motivo de la solicitud</span><p>{item.motivo}</p></div>
          {item.receptor_nombre && <p className="loan-recipient">Receptor: <strong>{item.receptor_nombre}</strong></p>}
          {item.condicion_devolucion && <p className="loan-recipient">Estado al devolver: <strong>{RETURN_CONDITION_LABEL[item.condicion_devolucion]}</strong></p>}
          {item.motivo_rechazo && <p className="rejection-note">{item.motivo_rechazo}</p>}
          <div className="loan-card-footer">
            <div className="action-cluster">
              {item.estado === 'pendiente' && <>
                <button type="button" className="button button-primary" onClick={() => openAuthorize(item)}>Autorizar</button>
                <button type="button" className="button button-danger"
                  onClick={() => { setRejectTarget(item); setRejectReason(''); setRejectError(null); }}>Rechazar</button>
              </>}
              {item.estado === 'autorizado' && <>
                <button type="button" className="button button-primary" disabled={deliver.isPending}
                  onClick={() => void runDeliver(item.id)}>Registrar entrega</button>
                <button type="button" className="button button-danger"
                  onClick={() => { setCancelTarget(item); setCancelError(null); }}>Cancelar autorizado</button>
              </>}
              {item.estado === 'entregado' && <button type="button" className="button button-primary"
                onClick={() => { setReturnTarget(item); setCondicion('buena'); setObservaciones(''); setReturnError(null); }}>
                Registrar devolución
              </button>}
            </div>
          </div>
        </article>;
      })}
    </div>}

    <FormDialog open={Boolean(authTarget)} title="Autorizar préstamo" submitLabel="Autorizar préstamo"
      busy={authorize.isPending} error={authError} onSubmit={(event) => void submitAuthorize(event)}
      onClose={() => { if (!authorize.isPending) setAuthTarget(null); }}>
      <section aria-label="Resumen de existencias"><h3>Equipos a autorizar</h3>
        {inventory.isLoading && <p>Cargando existencias…</p>}
        {inventory.isError && <p role="alert">No se pudieron consultar las existencias. El servidor volverá a validarlas al autorizar.</p>}
        <ul>{authTarget?.items.map(item => {
          const resource = inventory.data?.find(r=>r.id===item.id_recurso);
          return <li key={item.id_recurso}><strong>{item.nombre ?? 'Equipo'}</strong>: {item.cantidad} unidades.
            {resource && <> Disponibles: {resource.cantidad_disponible}; después de autorizar: {resource.cantidad_disponible-item.cantidad}.</>}</li>;
        })}</ul><p>Las existencias se verifican nuevamente al confirmar.</p>
      </section>
      <div className="form-field">
        <label htmlFor="auth-receptor-name">Nombre del receptor</label>
        <input id="auth-receptor-name" value={receptorNombre} onChange={(event) => setReceptorNombre(event.target.value)} />
      </div>
      <div className="loan-datetime-grid">
        <div className="form-field">
          <label htmlFor="auth-receptor-id">Matrícula</label>
          <input id="auth-receptor-id" value={receptorMatricula} onChange={(event) => setReceptorMatricula(event.target.value)} />
        </div>
        <div className="form-field">
          <label htmlFor="auth-receptor-email">Correo</label>
          <input id="auth-receptor-email" type="email" value={receptorCorreo} onChange={(event) => setReceptorCorreo(event.target.value)} />
        </div>
      </div>
      <div className="loan-datetime-grid">
        <div className="form-field"><label htmlFor="auth-s-date">Fecha salida</label>
          <input id="auth-s-date" type="date" value={fechaSalida} onChange={(event) => setFechaSalida(event.target.value)} /></div>
        <div className="form-field"><label htmlFor="auth-s-time">Hora salida</label>
          <input id="auth-s-time" type="time" value={horaSalida} onChange={(event) => setHoraSalida(event.target.value)} /></div>
        <div className="form-field"><label htmlFor="auth-e-date">Fecha devolución</label>
          <input id="auth-e-date" type="date" value={fechaDevolucion} onChange={(event) => setFechaDevolucion(event.target.value)} /></div>
        <div className="form-field"><label htmlFor="auth-e-time">Hora devolución</label>
          <input id="auth-e-time" type="time" value={horaDevolucion} onChange={(event) => setHoraDevolucion(event.target.value)} /></div>
      </div>
    </FormDialog>

    <FormDialog open={Boolean(rejectTarget)} title="Rechazar solicitud de préstamo" submitLabel="Rechazar" submitVariant="danger"
      busy={reject.isPending} error={rejectError} onSubmit={(event) => void submitReject(event)}
      onClose={() => { if (!reject.isPending) setRejectTarget(null); }}>
      <div className="form-field">
        <label htmlFor="agent-loan-reject-reason">Motivo del rechazo</label>
        <textarea id="agent-loan-reject-reason" rows={3} maxLength={300} value={rejectReason}
          onChange={(event) => setRejectReason(event.target.value)} />
      </div>
    </FormDialog>

    <ConfirmDialog open={Boolean(cancelTarget)} title="Cancelar préstamo autorizado" confirmLabel="Sí, cancelar y reintegrar"
      busy={cancelAuthorized.isPending} error={cancelError} onConfirm={() => void confirmCancelAuthorized()}
      onClose={() => { if (!cancelAuthorized.isPending) setCancelTarget(null); }}>
      <p>Se cancelará este préstamo antes de su entrega y se reintegrarán sus unidades al inventario disponible.</p>
    </ConfirmDialog>

    <FormDialog open={Boolean(returnTarget)} title="Registrar devolución" submitLabel="Confirmar devolución"
      busy={returnLoan.isPending} error={returnError} onSubmit={(event) => void submitReturn(event)}
      onClose={() => { if (!returnLoan.isPending) setReturnTarget(null); }}>
      <div className="form-field"><label htmlFor="return-actual-date">Fecha y hora real de devolución</label><input id="return-actual-date" type="datetime-local" value={returnDate} onChange={e=>setReturnDate(e.target.value)} /><p className="field-hint">Horario institucional. Si lo dejas vacío se registra la hora actual.</p></div>
      <section aria-label="Resumen de devolución"><h3>Unidades que se recibirán</h3><ul>{returnTarget?.items.map(item=><li key={item.id_recurso}>{item.nombre ?? 'Equipo'}: {item.cantidad} unidades.</li>)}</ul>
        <p>{condicion === 'danada' ? 'El servidor aplicará la política de daño configurada y confirmará el inventario resultante.' : 'Las unidades se reintegrarán a las existencias disponibles.'}</p>
      </section>
      <div className="form-field">
        <label htmlFor="return-condition">Condición de devolución</label>
        <select id="return-condition" value={condicion} onChange={(event) => setCondicion(event.target.value as ReturnCondition)}>
          <option value="buena">Buena (reintegra existencias)</option>
          <option value="regular">Regular (reintegra existencias)</option>
          <option value="danada">Dañada (pasa equipo a mantenimiento)</option>
        </select>
      </div>
      <div className="form-field">
        <label htmlFor="return-notes">Observaciones {condicion !== 'buena' ? '(obligatorias)' : '(opcionales)'}</label>
        <textarea id="return-notes" rows={3} maxLength={1000} value={observaciones}
          onChange={(event) => setObservaciones(event.target.value)} placeholder="Describe el estado en que se recibe el equipo." />
      </div>
    </FormDialog>
  </>;
}

