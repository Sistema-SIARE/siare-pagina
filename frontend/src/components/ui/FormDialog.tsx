import { useEffect, useRef, type FormEvent, type ReactNode } from 'react';
import { X } from 'lucide-react';

export function FormDialog({
  open, title, submitLabel = 'Guardar', submitVariant = 'primary', busy = false, error,
  onSubmit, onClose, children, wide = false,
}: {
  open: boolean;
  title: string;
  submitLabel?: string;
  submitVariant?: 'primary' | 'danger';
  busy?: boolean;
  error?: string | null;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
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

  return <dialog ref={ref} className={`confirm-dialog form-dialog${wide ? ' form-dialog-wide' : ''}`} aria-labelledby="form-dialog-title"
    onCancel={(event) => { event.preventDefault(); if (!busy) close.current(); }}
    onClose={() => { if (open) close.current(); }}>
    <div className="confirm-heading">
      <h2 id="form-dialog-title">{title}</h2>
      <button type="button" className="icon-button" aria-label="Cerrar" onClick={() => close.current()} disabled={busy}>
        <X size={19} aria-hidden="true" />
      </button>
    </div>
    <form noValidate className="dialog-form" onSubmit={onSubmit}>
      <div className="dialog-form-body">{children}</div>
      {error && <p className="form-message form-message-error" role="alert">{error}</p>}
      <div className="confirm-actions">
        <button type="button" className="button button-secondary" onClick={() => close.current()} disabled={busy}>Cancelar</button>
        <button type="submit" className={`button button-${submitVariant}`} disabled={busy}>
          {busy ? 'Guardando…' : submitLabel}
        </button>
      </div>
    </form>
  </dialog>;
}

