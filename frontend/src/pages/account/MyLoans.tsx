import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, Package, PackagePlus } from 'lucide-react';
import { LoanList } from '../../components/loans/LoanList.js';
import { LoanOverview } from '../../components/loans/LoanOverview';
import { LOAN_STATUS_LABEL, canCancelMyLoan } from '../../components/loans/LoanStatusBadge.js';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog.js';
import { EmptyState, ErrorState, LoadingBlock } from '../../components/ui/Feedback.js';
import { useCancelMyLoan, useMyLoans } from '../../hooks/useLoans.js';
import { apiError } from '../../services/api.js';
import type { LoanStatus, LoanView } from '../../types/index.js';
import { formatTimestamp } from '../../utils/dates.js';

type Filter = LoanStatus | 'todos';

export function MyLoans() {
  const query = useMyLoans();
  const cancel = useCancelMyLoan();
  const [filter, setFilter] = useState<Filter>('todos');
  const [target, setTarget] = useState<LoanView | null>(null);
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const loans = query.data ?? [];
  const filtered = useMemo(() => filter === 'todos' ? loans : loans.filter((item) => item.estado === filter),
    [loans, filter]);
  const counts = useMemo(() => loans.reduce<Partial<Record<LoanStatus, number>>>((all, item) => {
    all[item.estado] = (all[item.estado] ?? 0) + 1;
    return all;
  }, {}), [loans]);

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
      setSuccess('La solicitud de préstamo fue cancelada correctamente.');
    } catch (error) {
      setCancelError(apiError(error).message);
    }
  }

  return <>
    <div className="page-heading">
      <div><p className="eyebrow">Tu actividad</p><h1>Mis préstamos</h1>
        <p className="page-description">Da seguimiento a tus solicitudes de equipo y cancela las que sigan pendientes si ya no las necesitas.</p></div>
      <Link className="button button-primary" to="/equipos"><PackagePlus size={18} aria-hidden="true" />Solicitar equipo</Link>
    </div>

    {query.data && <LoanOverview loans={loans} />}
    {success && <div className="notice notice-success" role="status">
      <CheckCircle2 size={19} aria-hidden="true" /><div><strong>{success}</strong></div>
      <button type="button" className="text-button" onClick={() => setSuccess(null)}>Cerrar</button>
    </div>}

    {query.isLoading && <LoadingBlock label="Cargando tus préstamos…" />}
    {query.isError && <ErrorState title="No pudimos cargar tus préstamos" message={apiError(query.error).message}
      onRetry={() => void query.refetch()} />}
    {query.data && <>
      <div className="loan-filter-panel">
        <div className="loan-filter-heading"><h2>Historial de solicitudes</h2><p>Consulta tus equipos y sus fechas de entrega.</p></div>
        <div className="form-field">
          <label htmlFor="loan-filter">Filtrar por estado</label>
          <select id="loan-filter" value={filter} onChange={(event) => setFilter(event.target.value as Filter)}>
            <option value="todos">Todos ({loans.length})</option>
            {(Object.keys(LOAN_STATUS_LABEL) as LoanStatus[]).map((status) =>
              <option key={status} value={status}>{LOAN_STATUS_LABEL[status]} ({counts[status] ?? 0})</option>)}
          </select>
        </div>
        <p aria-live="polite">{filtered.length} {filtered.length === 1 ? 'préstamo' : 'préstamos'}</p>
      </div>

      {loans.length === 0 && <EmptyState icon={Package} title="Todavía no tienes préstamos"
        action={<Link className="button button-primary" to="/equipos">Explorar equipos</Link>}>
        Cuando solicites equipos, aparecerán aquí con su estado de revisión y entrega.
      </EmptyState>}
      {loans.length > 0 && filtered.length === 0 && <EmptyState icon={Package} title="No hay préstamos con ese estado"
        action={<button type="button" className="button button-secondary" onClick={() => setFilter('todos')}>Ver todos</button>}>
        Cambia el filtro para consultar tus demás solicitudes.
      </EmptyState>}
      {filtered.length > 0 && <LoanList loans={filtered}
        onCancel={(loan) => { setSuccess(null); setCancelError(null); setTarget(loan); }} />}
    </>}

    <ConfirmDialog open={Boolean(target)} title="Cancelar solicitud de préstamo" confirmLabel="Sí, cancelar solicitud"
      busy={cancel.isPending} error={cancelError} onConfirm={() => void confirmCancel()} onClose={closeDialog}>
      {target && <p>¿Quieres cancelar tu solicitud programada para el <strong>{formatTimestamp(target.fecha_salida)}</strong>?</p>}
      <p>Solo es posible cancelar solicitudes pendientes antes de su autorización.</p>
      {target && !canCancelMyLoan(target.estado) && <p className="field-error">Este préstamo ya no puede cancelarse.</p>}
    </ConfirmDialog>
  </>;
}

