import type { ReactNode } from 'react';
import { AlertCircle, Inbox, LoaderCircle, RefreshCw, type LucideIcon } from 'lucide-react';

export function LoadingCards({ count = 3, label = 'Cargando catálogo…' }: { count?: number; label?: string }) {
  return <div className="resource-grid" role="status" aria-label={label}>
    {Array.from({ length: count }, (_, index) => <div className="resource-card skeleton-card" key={index} aria-hidden="true">
      <div className="skeleton-media" />
      <div className="skeleton-body"><span /><span /><span /></div>
    </div>)}
    <span className="sr-only">{label}</span>
  </div>;
}

export function LoadingBlock({ label = 'Cargando información…' }: { label?: string }) {
  return <div className="loading-block" role="status"><LoaderCircle size={22} className="spin" aria-hidden="true" />{label}</div>;
}

export function ErrorState({ title = 'No pudimos cargar la información', message, onRetry }: {
  title?: string; message: string; onRetry?: () => void;
}) {
  return <div className="state-panel state-error" role="alert">
    <AlertCircle size={28} aria-hidden="true" />
    <div><h3>{title}</h3><p>{message}</p></div>
    {onRetry && <button type="button" className="button button-secondary" onClick={onRetry}>
      <RefreshCw size={17} aria-hidden="true" />Reintentar
    </button>}
  </div>;
}

export function EmptyState({ title, children, icon: Icon = Inbox, action }: {
  title: string; children: ReactNode; icon?: LucideIcon; action?: ReactNode;
}) {
  return <div className="state-panel state-empty">
    <Icon size={28} aria-hidden="true" />
    <div><h3>{title}</h3><p>{children}</p></div>
    {action}
  </div>;
}
