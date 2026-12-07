import { useState } from 'react';
import { Link } from 'react-router-dom';
import { AuthCard, Field, FormMessage, PasswordInput, useAuthForm } from '../components/auth/AuthForm';
import { useAuth } from '../context/AuthContext';
import { api } from '../services/api';
import { createAuthActions, type AuthLink } from '../services/auth-forms';

const actions = createAuthActions(api);

export function ResetPassword({ link }: { link: AuthLink }) {
  const form = useAuthForm();
  const { clearSession } = useAuth();
  const [completed, setCompleted] = useState(false);
  const [invalid, setInvalid] = useState(false);
  if (completed) return <AuthCard title="Contraseña actualizada" description="Ya puedes ingresar con tu nueva contraseña.">
    <Link to="/login" className="button button-primary auth-submit">Iniciar sesión</Link>
  </AuthCard>;
  if (!link.recovery || invalid) return <AuthCard title="Solicita un nuevo enlace" description={link.feedback === 'expired' || invalid ? 'El enlace ya no es válido o ha vencido.' : 'Abre el enlace de recuperación que recibiste en tu correo.'}>
    <Link to="/forgot-password" className="button button-primary auth-submit">Solicitar enlace de recuperación</Link>
    <p className="auth-footer"><Link to="/login">Volver a iniciar sesión</Link></p>
  </AuthCard>;
  return <AuthCard title="Elige tu nueva contraseña" description="Usa una contraseña de al menos 8 caracteres.">
    <form noValidate aria-busy={form.busy} onSubmit={form.submit('reset', async (values, signal) => {
      try { await actions.reset(link.recovery!, values.password!, signal); clearSession(); setCompleted(true); }
      catch (error) { if (error && typeof error === 'object' && 'status' in error && error.status === 401) setInvalid(true); throw error; }
    })}>
      <Field name="password" label="Nueva contraseña" error={form.errors.password}><PasswordInput autoComplete="new-password" required error={form.errors.password} /></Field>
      <Field name="confirm_password" label="Confirmar contraseña" error={form.errors.confirm_password}><PasswordInput name="confirm_password" autoComplete="new-password" required error={form.errors.confirm_password} /></Field>
      <FormMessage message={form.failure?.message ?? null} error />
      <button type="submit" className="button button-primary auth-submit" disabled={form.busy}>{form.busy ? 'Actualizando…' : 'Actualizar contraseña'}</button>
    </form>
  </AuthCard>;
}
