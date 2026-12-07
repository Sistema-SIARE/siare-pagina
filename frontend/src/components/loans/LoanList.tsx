import { Link } from 'react-router-dom';
import { Package } from 'lucide-react';
import type { LoanView } from '../../types/index.js';
import { LoanEquipment, LoanSchedule } from './LoanOverview';
import { LoanStatusBadge, canCancelMyLoan } from './LoanStatusBadge.js';

export function LoanList({ loans, onCancel }: {
  loans: LoanView[];
  onCancel: (loan: LoanView) => void;
}) {
  return <div className="loan-card-grid">
    {loans.map((loan) => {
      return <article key={loan.id} className={`loan-card loan-state-${loan.estado}`}>
        <div className="loan-card-heading">
          <div>
            <p className="loan-reference">SOLICITUD · {loan.id.slice(0,8).toUpperCase()}</p>
            <h2><Package size={17} aria-hidden="true" /> Préstamo de equipo</h2>
          </div>
          <LoanStatusBadge status={loan.estado} />
        </div>
        <LoanEquipment loan={loan} />
        <LoanSchedule loan={loan} />
        <div className="loan-purpose"><span>Motivo de la solicitud</span><p>{loan.motivo}</p></div>
        {loan.estado === 'rechazado' && loan.motivo_rechazo && <p className="rejection-note">Motivo del rechazo: {loan.motivo_rechazo}</p>}
        <div className="loan-card-footer">
          <Link to={`/account/loans/${loan.id}`} className="button button-secondary">
            Ver detalle
          </Link>
          {canCancelMyLoan(loan.estado) && <button type="button" className="button button-danger" onClick={() => onCancel(loan)}>
            Cancelar solicitud
          </button>}
        </div>
      </article>;
    })}
  </div>;
}

