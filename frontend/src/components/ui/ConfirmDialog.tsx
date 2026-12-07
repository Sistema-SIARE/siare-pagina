import { useEffect, useRef, type ReactNode } from 'react';
import { AlertTriangle, X } from 'lucide-react';

export function ConfirmDialog({ open, title, children, confirmLabel = 'Confirmar', busy = false,
  error, onConfirm, onClose }: {
  open: boolean;
  title: string;
  children: ReactNode;
  confirmLabel?: string;
  busy?: boolean;
  error?: string | null;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return <dialog ref={ref} className="confirm-dialog" aria-labelledby="confirm-title" aria-describedby="confirm-description"
    onCancel={(event) => { event.preventDefault(); if (!busy) close.current(); }}
    onClose={() => { if (open) close.current(); }}>
    <div className="confirm-heading">
      <span className="confirm-icon" aria-hidden="true"><AlertTriangle size={20} /></span>
      <h2 id="confirm-title">{title}</h2>
      <button type="button" className="icon-button" aria-label="Cerrar" onClick={() => close.current()} disabled={busy}>
        <X size={19} aria-hidden="true" />
      </button>
    </div>
    <div id="confirm-description" className="confirm-body">{children}</div>
    {error && <p className="form-message form-message-error" role="alert">{error}</p>}
    <div className="confirm-actions">
      <button type="button" className="button button-secondary" onClick={() => close.current()} disabled={busy} autoFocus>Volver</button>
      <button type="button" className="button button-danger" onClick={onConfirm} disabled={busy}>
        {busy ? 'Procesando…' : confirmLabel}
      </button>
    </div>
  </dialog>;
}
