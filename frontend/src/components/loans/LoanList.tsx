import { Link } from 'react-router-dom';
import { CalendarClock, ChevronRight, Package } from 'lucide-react';
import type { LoanView } from '../../types/index.js';
import { formatTimestamp } from '../../utils/dates.js';
import { LoanStatusBadge, canCancelMyLoan } from './LoanStatusBadge.js';

export function LoanList({ loans, onCancel }: {
  loans: LoanView[];
  onCancel: (loan: LoanView) => void;
}) {
  return <div className="reservation-list">
    {loans.map((loan) => {
      const summary = loan.items.map((item) => `${item.nombre ?? item.id_recurso} (${item.cantidad})`).join(' · ');
      return <article key={loan.id} className="reservation-card">
        <div className="reservation-card-header">
          <div>
            <h2>{summary}</h2>
            <p><Package size={15} aria-hidden="true" /> {loan.items.length} {loan.items.length === 1 ? 'equipo solicitado' : 'equipos solicitados'}</p>
          </div>
          <LoanStatusBadge status={loan.estado} />
        </div>
        <dl className="reservation-card-meta">
          <div><dt>Salida</dt><dd><CalendarClock size={15} aria-hidden="true" />{formatTimestamp(loan.fecha_salida)}</dd></div>
          <div><dt>Devolución esperada</dt><dd>{formatTimestamp(loan.fecha_devolucion_esperada)}</dd></div>
          <div><dt>Motivo</dt><dd>{loan.motivo}</dd></div>
        </dl>
        {loan.estado === 'rechazado' && loan.motivo_rechazo && <p className="rejection-note">Motivo del rechazo: {loan.motivo_rechazo}</p>}
        <div className="reservation-actions">
          <Link to={`/account/loans/${loan.id}`} className="button button-secondary">
            Ver detalle<ChevronRight size={16} aria-hidden="true" />
          </Link>
          {canCancelMyLoan(loan.estado) && <button type="button" className="button button-danger" onClick={() => onCancel(loan)}>
            Cancelar solicitud
          </button>}
        </div>
      </article>;
    })}
  </div>;
}

