import type { LoanStatus, ReturnCondition } from '../../types/index.js';

export const LOAN_STATUS_LABEL: Record<LoanStatus, string> = {
  pendiente: 'Pendiente',
  autorizado: 'Autorizado',
  entregado: 'Entregado',
  devuelto: 'Devuelto',
  rechazado: 'Rechazado',
  cancelado: 'Cancelado',
};

export const RETURN_CONDITION_LABEL: Record<ReturnCondition, string> = {
  buena: 'Buena',
  regular: 'Regular',
  danada: 'Dañada',
};

export function canCancelMyLoan(status: LoanStatus): boolean {
  return status === 'pendiente';
}

export function LoanStatusBadge({ status }: { status: LoanStatus }) {
  return <span className={`status-badge status-${status}`}>{LOAN_STATUS_LABEL[status]}</span>;
}

