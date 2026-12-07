import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { AuthCard, Field, FormMessage, PasswordInput, useAuthForm } from '../components/auth/AuthForm';
import { useAuth } from '../context/AuthContext';
import { ApiError, api, record } from '../services/api';
import { createAuthActions, validateAuthForm, type AuthLink } from '../services/auth-forms';

const actions = createAuthActions(api);

export function Login({ feedback }: { feedback: AuthLink['feedback'] }) {
  const { login } = useAuth();
  const location = useLocation();
  const state = record(location.state) ? location.state : {};
  const initialEmail = typeof state.email === 'string' ? state.email : '';
  const form = useAuthForm();
  const email = useRef(initialEmail);
  const [confirmationSent, setConfirmationSent] = useState(false);
  const [needsConfirmation, setNeedsConfirmation] = useState(feedback === 'expired' || feedback === 'invalid');
  useEffect(() => { if (form.failure?.code === 'CORREO_NO_CONFIRMADO') setNeedsConfirmation(true); }, [form.failure?.code]);
  useEffect(() => {
    setNeedsConfirmation(feedback === 'expired' || feedback === 'invalid');
    setConfirmationSent(false);
  }, [feedback]);
  const preserved = { from: state.from };
  const feedbackMessage = feedback === 'confirmed' ? 'Tu correo fue confirmado. Ya puedes iniciar sesión.'
    : feedback === 'expired' ? 'El enlace venció. Ingresa tu correo para solicitar otra confirmación.'
    : feedback === 'invalid' ? 'No pudimos validar el enlace. Solicita un nuevo correo de confirmación.' : null;

  return <AuthCard title="Inicia sesión" description="Ingresa con tu cuenta institucional para continuar.">
    <FormMessage message={feedbackMessage} error={feedback === 'expired' || feedback === 'invalid'} />
    <form noValidate aria-busy={form.busy} onSubmit={form.submit('login', async (values, signal) => {
      email.current = values.email!.trim().toLowerCase();
      await login(email.current, values.password!, signal);
    })}>
      <Field name="email" label="Correo institucional" error={form.errors.email}><input id="email" name="email" type="email" autoComplete="username" maxLength={254} defaultValue={initialEmail} placeholder="tu.correo@institucion.edu.mx" required {...form.attributes('email')} onChange={(event) => { email.current = event.target.value; setConfirmationSent(false); }} /></Field>
      <Field name="password" label="Contraseña" error={form.errors.password}><PasswordInput autoComplete="current-password" required error={form.errors.password} /></Field>
      <div className="form-links"><Link to="/forgot-password" state={preserved}>Olvidé mi contraseña</Link></div>
      <FormMessage message={form.failure?.message ?? null} error />
      <button type="submit" className="button button-primary auth-submit" disabled={form.busy}>{form.busy ? 'Ingresando…' : 'Ingresar'}</button>
    </form>
    {needsConfirmation && <div className="confirmation-action"><FormMessage message={confirmationSent ? 'Si la cuenta necesita confirmación, recibirás un correo. Revisa también correo no deseado.' : null} />
      <button type="button" className="button button-secondary auth-submit" disabled={form.busy || confirmationSent} onClick={() => {
        void form.run(async (signal) => {
          const invalid = validateAuthForm('forgot', { email: email.current });
          if (invalid.email) throw new ApiError(400, 'DATOS_INVALIDOS', invalid.email);
          await actions.resend(email.current, signal); setConfirmationSent(true);
        });
      }}>{confirmationSent ? 'Confirmación solicitada' : 'Reenviar confirmación'}</button>
    </div>}
    <p className="auth-footer">¿Aún no tienes cuenta? <Link to="/register" state={preserved}>Crear cuenta</Link></p>
  </AuthCard>;
}
