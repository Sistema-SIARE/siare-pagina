import { useState } from 'react';
import { Link } from 'react-router-dom';
import { AuthCard, Field, FormMessage, useAuthForm } from '../components/auth/AuthForm';
import { api } from '../services/api';
import { createAuthActions } from '../services/auth-forms';

const actions = createAuthActions(api);

export function ForgotPassword() {
  const form = useAuthForm();
  const [sent, setSent] = useState(false);
  return <AuthCard title={sent ? 'Revisa tu correo' : 'Recupera tu acceso'} description={sent ? 'Si existe una cuenta con ese correo, recibirás un enlace para cambiar tu contraseña.' : 'Escribe tu correo institucional y te enviaremos las instrucciones.'}>
    {sent ? <FormMessage message="Revisa también correo no deseado. Si no recibes el enlace, contacta al encargado de tu área." />
      : <form noValidate aria-busy={form.busy} onSubmit={form.submit('forgot', async (values, signal) => { await actions.forgot(values.email!, signal); setSent(true); })}>
        <Field name="email" label="Correo institucional" error={form.errors.email}><input id="email" name="email" type="email" autoComplete="username" maxLength={254} required {...form.attributes('email')} /></Field>
        <FormMessage message={form.failure?.message ?? null} error />
        <button type="submit" className="button button-primary auth-submit" disabled={form.busy}>{form.busy ? 'Enviando…' : 'Enviar instrucciones'}</button>
      </form>}
    <p className="auth-footer"><Link to="/login">Volver a iniciar sesión</Link></p>
  </AuthCard>;
}
