import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { AuthCard, Field, FormMessage, PasswordInput, useAuthForm } from '../components/auth/AuthForm';
import { api, record } from '../services/api';
import { createAuthActions } from '../services/auth-forms';
import { USER_TYPE_LABEL } from '../types/index';

const actions = createAuthActions(api);

export function Register() {
  const form = useAuthForm();
  const location = useLocation();
  const state = record(location.state) ? location.state : {};
  const [registered, setRegistered] = useState<{ email: string; sent: boolean } | null>(null);
  const [resent, setResent] = useState(false);
  if (registered) return <AuthCard title="Confirma tu correo" description="Tu cuenta fue creada. Confirma el correo para poder ingresar.">
    <p className="confirmation-email">{registered.email}</p>
    <FormMessage message={registered.sent || resent ? 'Revisa tu bandeja de entrada y correo no deseado. Abre el enlace de confirmación y después inicia sesión.' : 'No pudimos enviar la confirmación. Puedes solicitar otro correo sin volver a registrar tu cuenta.'} />
    <FormMessage message={form.failure?.message ?? null} error />
    <button type="button" className="button button-secondary auth-submit" disabled={form.busy || resent} onClick={() => { void form.run(async (signal) => { await actions.resend(registered.email, signal); setResent(true); }); }}>{form.busy ? 'Enviando…' : resent ? 'Confirmación solicitada' : 'Reenviar confirmación'}</button>
    <Link to="/login" state={{ email: registered.email, from: state.from }} className="button button-primary auth-submit">Ir a iniciar sesión</Link>
  </AuthCard>;

  return <AuthCard wide title="Crea tu cuenta" description="Completa tus datos institucionales. Tu correo requiere confirmación.">
    <form noValidate aria-busy={form.busy} onSubmit={form.submit('register', async (values, signal) => {
      const result = await actions.register(values, signal);
      setRegistered({ email: values.email!.trim().toLowerCase(), sent: result.confirmationSent });
    })}>
      <div className="form-grid">
        <Field name="nombre" label="Nombre" error={form.errors.nombre}><input id="nombre" name="nombre" autoComplete="given-name" maxLength={100} required {...form.attributes('nombre')} /></Field>
        <Field name="apellidos" label="Apellidos" error={form.errors.apellidos}><input id="apellidos" name="apellidos" autoComplete="family-name" maxLength={100} required {...form.attributes('apellidos')} /></Field>
        <Field name="matricula" label="Matrícula o número de personal" error={form.errors.matricula}><input id="matricula" name="matricula" maxLength={100} required {...form.attributes('matricula')} /></Field>
        <Field name="tipo_usuario" label="Tipo de usuario" error={form.errors.tipo_usuario}><select id="tipo_usuario" name="tipo_usuario" defaultValue="alumno" required {...form.attributes('tipo_usuario')}>{Object.entries(USER_TYPE_LABEL).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></Field>
        <Field name="departamento" label="Departamento o carrera" error={form.errors.departamento}><input id="departamento" name="departamento" autoComplete="organization" maxLength={100} required {...form.attributes('departamento')} /></Field>
        <Field name="telefono" label="Teléfono (opcional)" error={form.errors.telefono}><input id="telefono" name="telefono" type="tel" autoComplete="tel" maxLength={30} {...form.attributes('telefono')} /></Field>
      </div>
      <Field name="email" label="Correo institucional" error={form.errors.email}><input id="email" name="email" type="email" autoComplete="username" maxLength={254} required {...form.attributes('email')} /></Field>
      <div className="form-grid">
        <Field name="password" label="Contraseña" hint="Entre 8 y 128 caracteres." error={form.errors.password}><PasswordInput autoComplete="new-password" required error={form.errors.password} aria-describedby="password-hint" /></Field>
        <Field name="confirm_password" label="Confirmar contraseña" error={form.errors.confirm_password}><PasswordInput name="confirm_password" autoComplete="new-password" required error={form.errors.confirm_password} /></Field>
      </div>
      <FormMessage message={form.failure?.message ?? null} error />
      <button type="submit" className="button button-primary auth-submit" disabled={form.busy}>{form.busy ? 'Creando cuenta…' : 'Crear cuenta'}</button>
    </form>
    <p className="auth-footer">¿Ya tienes cuenta? <Link to="/login" state={{ from: state.from }}>Iniciar sesión</Link></p>
  </AuthCard>;
}
