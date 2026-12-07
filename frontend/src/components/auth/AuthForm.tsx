import { useEffect, useRef, useState, type FormEvent, type InputHTMLAttributes, type ReactNode } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { apiError, record } from '../../services/api';
import { validateAuthForm, type FieldErrors, type FormKind, type FormValues } from '../../services/auth-forms';

export function AuthCard({ title, description, children, wide = false }: { title: string; description: string; children: ReactNode; wide?: boolean }) {
  return <section className={`auth-card${wide ? ' auth-card-wide' : ''}`} aria-labelledby="auth-title">
    <header className="auth-heading"><p className="eyebrow">Comunidad SIARE</p><h1 id="auth-title">{title}</h1><p>{description}</p></header>
    {children}
  </section>;
}

export function Field({ name, label, error, hint, children }: { name: string; label: string; error?: string; hint?: string; children: ReactNode }) {
  return <div className="form-field"><label htmlFor={name}>{label}</label>{children}
    {hint && <p id={`${name}-hint`} className="field-hint">{hint}</p>}
    {error && <p id={`${name}-error`} className="field-error">{error}</p>}
  </div>;
}

export function PasswordInput({ name = 'password', error, ...props }: InputHTMLAttributes<HTMLInputElement> & { name?: string; error?: string }) {
  const [visible, setVisible] = useState(false);
  return <div className="password-control"><input {...props} id={name} name={name} type={visible ? 'text' : 'password'} maxLength={128}
    aria-invalid={!!error} aria-describedby={error ? `${name}-error` : props['aria-describedby']} />
    <button type="button" className="icon-button" aria-label={`${visible ? 'Ocultar' : 'Mostrar'} ${name === 'confirm_password' ? 'confirmación de contraseña' : 'contraseña'}`} aria-pressed={visible} onClick={() => setVisible(!visible)}>
      {visible ? <EyeOff size={19} aria-hidden="true" /> : <Eye size={19} aria-hidden="true" />}
    </button>
  </div>;
}

export function FormMessage({ message, error = false }: { message: string | null; error?: boolean }) {
  return message ? <p className={`form-message${error ? ' form-message-error' : ''}`} role={error ? 'alert' : 'status'}>{message}</p> : null;
}

/** Mantener errores y campos, bloquear envíos repetidos y abortar al salir. */
export function useAuthForm() {
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [failure, setFailure] = useState<{ code: string; message: string } | null>(null);
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => { controller.current?.abort(); }, []);

  const run = async (action: (signal: AbortSignal) => Promise<void>, form?: HTMLFormElement) => {
    if (controller.current) return;
    const pending = new AbortController(); controller.current = pending;
    setBusy(true); setErrors({}); setFailure(null);
    try { await action(pending.signal); }
    catch (error) {
      if (!pending.signal.aborted) {
        const info = apiError(error);
        setFailure({ code: info.code, message: info.message });
        const fields: FieldErrors = {};
        if (Array.isArray(info.details.fields)) for (const item of info.details.fields) {
          if (record(item) && typeof item.field === 'string' && typeof item.message === 'string') fields[item.field] = item.message;
        }
        setErrors(fields);
        const first = Object.keys(fields)[0];
        if (first && form) (form.elements.namedItem(first) as HTMLElement | null)?.focus();
      }
    } finally {
      if (controller.current === pending) controller.current = null;
      if (!pending.signal.aborted) setBusy(false);
    }
  };

  const submit = (kind: FormKind, action: (values: FormValues, signal: AbortSignal) => Promise<void>) => (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (controller.current) return;
    const form = event.currentTarget;
    const values = Object.fromEntries([...new FormData(form)].map(([key, value]) => [key, String(value)]));
    const invalid = validateAuthForm(kind, values);
    setFailure(null); setErrors(invalid);
    const first = Object.keys(invalid)[0];
    if (first) { (form.elements.namedItem(first) as HTMLElement | null)?.focus(); return; }
    void run((signal) => action(values, signal), form);
  };
  const attributes = (name: string) => ({ 'aria-invalid': !!errors[name], 'aria-describedby': errors[name] ? `${name}-error` : undefined });
  return { busy, errors, failure, submit, run, attributes };
}
