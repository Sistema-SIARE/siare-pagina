import { useState } from 'react';
import { ChevronLeft, ChevronRight, FileText } from 'lucide-react';
import { EmptyState, ErrorState, LoadingBlock } from '../../components/ui/Feedback.js';
import { useAdminAudit } from '../../hooks/useAdmin.js';
import { useDebouncedValue } from '../../hooks/useDebouncedValue.js';
import { apiError } from '../../services/api.js';
import type { AuditEntity } from '../../types/index.js';
import { formatTimestamp } from '../../utils/dates.js';

const ENTITIES: { value: AuditEntity; label: string }[] = [
  { value: 'usuario', label: 'Usuario' },
  { value: 'recurso', label: 'Recurso' },
  { value: 'categoria', label: 'Categoría' },
  { value: 'reserva', label: 'Reserva' },
  { value: 'prestamo', label: 'Préstamo' },
];

export function AdminAudit() {
  const [entidad, setEntidad] = useState<AuditEntity | ''>('');
  const [accion, setAccion] = useState('');
  const [desde, setDesde] = useState('');
  const [hasta, setHasta] = useState('');
  const [page, setPage] = useState(1);

  const debouncedAccion = useDebouncedValue(accion);
  const partialDates = (Boolean(desde) !== Boolean(hasta));
  const invalidOrder = Boolean(desde && hasta && desde > hasta);
  const validRange = Boolean(desde && hasta && !invalidOrder);

  const query = useAdminAudit({
    entidad: entidad || undefined,
    accion: /^[a-z][a-z0-9_]{0,63}$/.test(debouncedAccion.trim()) ? debouncedAccion.trim() : undefined,
    ...(validRange ? { desde, hasta } : {}),
    page,
    limit: 25,
  });

  const data = query.data;

  return <>
    <div className="page-heading">
      <div><p className="eyebrow">Administración</p><h1>Auditoría del sistema</h1>
        <p className="page-description">Bitácora de eventos administrativos y operativos de solo lectura.</p></div>
    </div>

    <section className="catalog-filters" aria-label="Filtros de auditoría">
      <div className="filter-grid admin-user-filters">
        <div className="form-field">
          <label htmlFor="audit-entity">Entidad</label>
          <select id="audit-entity" value={entidad} onChange={(event) => { setEntidad(event.target.value as AuditEntity | ''); setPage(1); }}>
            <option value="">Todas</option>
            {ENTITIES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
          </select>
        </div>
        <div className="form-field">
          <label htmlFor="audit-action">Acción exacta</label>
          <input id="audit-action" value={accion} placeholder="ej. reserva_aprobada"
            onChange={(event) => { setAccion(event.target.value); setPage(1); }} />
        </div>
        <div className="form-field">
          <label htmlFor="audit-from">Desde</label>
          <input id="audit-from" type="date" value={desde} onChange={(event) => { setDesde(event.target.value); setPage(1); }} />
        </div>
        <div className="form-field">
          <label htmlFor="audit-to">Hasta</label>
          <input id="audit-to" type="date" value={hasta} onChange={(event) => { setHasta(event.target.value); setPage(1); }} />
        </div>
      </div>
      {partialDates && <p className="field-hint">Indica ambas fechas (desde y hasta) para filtrar por periodo.</p>}
      {invalidOrder && <p className="field-error" role="alert">La fecha final debe ser igual o posterior a la inicial.</p>}
    </section>

    {query.isLoading && <LoadingBlock label="Cargando bitácora…" />}
    {query.isError && <ErrorState title="No pudimos cargar la auditoría" message={apiError(query.error).message}
      onRetry={() => void query.refetch()} />}

    {data && data.events.length === 0 && <EmptyState icon={FileText} title="No hay eventos con esos filtros">
      Cambia el filtro de entidad, acción o fechas.
    </EmptyState>}

    {data && data.events.length > 0 && <>
      <div className="table-scroll">
        <table className="data-table">
          <thead>
            <tr>
              <th>Fecha</th>
              <th>Acción</th>
              <th>Entidad</th>
              <th>Actor</th>
              <th>Detalle</th>
            </tr>
          </thead>
          <tbody>
            {data.events.map((event) => <tr key={event.id}>
              <td>{formatTimestamp(event.created_at)}</td>
              <td><code>{event.accion}</code></td>
              <td><strong>{event.entidad}</strong><span>{event.id_entidad}</span></td>
              <td><code>{event.id_usuario}</code></td>
              <td><code className="audit-detail">{JSON.stringify(event.detalle)}</code></td>
            </tr>)}
          </tbody>
        </table>
      </div>

      <div className="pagination-bar">
        <p>Página {data.pagination.page} de {Math.max(1, data.pagination.pages)} ({data.pagination.total} eventos)</p>
        <div className="action-cluster">
          <button type="button" className="button button-secondary" disabled={data.pagination.page <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}>
            <ChevronLeft size={16} aria-hidden="true" />Anterior
          </button>
          <button type="button" className="button button-secondary" disabled={data.pagination.page >= data.pagination.pages}
            onClick={() => setPage((p) => p + 1)}>
            Siguiente<ChevronRight size={16} aria-hidden="true" />
          </button>
        </div>
      </div>
    </>}
  </>;
}

