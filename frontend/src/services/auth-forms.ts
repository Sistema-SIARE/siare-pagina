import type { AxiosInstance } from 'axios';
import type { AuthUser, TipoUsuario } from '../types/index.js';
import { ROLE_HOME } from '../types/index.js';
import { ApiError, record } from './api.js';

export type FormKind = 'login' | 'register' | 'forgot' | 'reset';
export type FormValues = Record<string, string>;
export type FieldErrors = Record<string, string>;
export interface RecoveryTokens { access_token: string; refresh_token: string }
export interface AuthLink {
  recovery: RecoveryTokens | null;
  feedback: 'confirmed' | 'expired' | 'invalid' | null;
  cleanUrl: string | null;
}

export function validateAuthForm(kind: FormKind, values: FormValues): FieldErrors {
  const errors: FieldErrors = {};
  if (kind !== 'reset') {
    const email = (values.email ?? '').trim();
    if (!email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.email = 'Escribe un correo válido.';
  }
  if (kind !== 'forgot') {
    const password = values.password ?? '';
    const minimum = kind === 'login' ? 1 : 8;
    if (password.length < minimum) errors.password = kind === 'login' ? 'Escribe tu contraseña.' : 'Usa al menos 8 caracteres.';
    else if (password.length > 128) errors.password = 'Usa un máximo de 128 caracteres.';
    if (kind !== 'login' && values.confirm_password !== password) errors.confirm_password = 'Las contraseñas no coinciden.';
  }
  if (kind === 'register') {
    for (const [name, label] of Object.entries({ nombre: 'tu nombre', apellidos: 'tus apellidos', matricula: 'tu matrícula o número de personal', departamento: 'tu departamento o carrera' })) {
      const value = (values[name] ?? '').trim();
      if (!value) errors[name] = `Escribe ${label}.`;
      else if (value.length > 100) errors[name] = 'Usa un máximo de 100 caracteres.';
    }
    if (!['alumno', 'docente', 'directivo', 'administrativo'].includes(values.tipo_usuario ?? '')) errors.tipo_usuario = 'Selecciona tu tipo de usuario.';
    if ((values.telefono ?? '').trim().length > 30) errors.telefono = 'Usa un máximo de 30 caracteres.';
  }
  return errors;
}

export function registrationPayload(values: FormValues) {
  return {
    email: values.email!.trim().toLowerCase(), password: values.password!,
    nombre: values.nombre!.trim(), apellidos: values.apellidos!.trim(), matricula: values.matricula!.trim(),
    tipo_usuario: values.tipo_usuario as TipoUsuario, departamento: values.departamento!.trim(), telefono: (values.telefono ?? '').trim(),
  };
}

export function createAuthActions(client: AxiosInstance) {
  return {
    async register(values: FormValues, signal?: AbortSignal): Promise<{ confirmationSent: boolean }> {
      const { data } = await client.post<unknown>('/auth/register', registrationPayload(values), { authPolicy: 'none', signal });
      if (!record(data) || data.session !== null || data.requires_email_confirmation !== true || typeof data.confirmation_sent !== 'boolean') {
        throw new ApiError(502, 'RESPUESTA_INVALIDA', 'No pudimos confirmar el registro. Intenta ingresar o solicita ayuda al encargado.');
      }
      return { confirmationSent: data.confirmation_sent };
    },
    async forgot(email: string, signal?: AbortSignal): Promise<void> {
      await client.post('/auth/forgot-password', { email: email.trim().toLowerCase() }, { authPolicy: 'none', signal });
    },
    async resend(email: string, signal?: AbortSignal): Promise<void> {
      await client.post('/auth/resend-confirmation', { email: email.trim().toLowerCase() }, { authPolicy: 'none', signal });
    },
    async reset(tokens: RecoveryTokens, password: string, signal?: AbortSignal): Promise<void> {
      await client.post('/auth/reset-password', { access_token: tokens.access_token, refresh_token: tokens.refresh_token, password }, { authPolicy: 'none', signal });
    },
  };
}

/** Solo se retoman rutas internas compatibles con el rol confirmado. */
export function loginDestination(user: AuthUser, state: unknown): string {
  const fallback = ROLE_HOME[user.role];
  if (!record(state) || !record(state.from) || typeof state.from.pathname !== 'string') return fallback;
  const path = state.from.pathname;
  if (!path.startsWith('/') || path.startsWith('//') || /[\\\u0000-\u0020\u007f]/.test(path)) return fallback;
  const search = typeof state.from.search === 'string' && state.from.search.startsWith('?') ? state.from.search : '';
  const hash = typeof state.from.hash === 'string' && state.from.hash.startsWith('#') ? state.from.hash : '';
  try {
    const url = new URL(path + search + hash, 'https://siare.invalid');
    if (url.origin !== 'https://siare.invalid') return fallback;
    const base = url.pathname.split('/')[1];
    if (['account', 'espacios', 'equipos'].includes(base ?? '') ||
      (base === 'agente' && user.role === 'agente') || (base === 'admin' && user.role === 'administrador')) return url.pathname + url.search + url.hash;
  } catch { /* Un destino inválido vuelve al inicio del rol. */ }
  return fallback;
}

/** Leer antes de montar el router y borrar las credenciales de la dirección. */
export function consumeAuthLink(href: string): AuthLink {
  const result: AuthLink = { recovery: null, feedback: null, cleanUrl: null };
  const url = new URL(href);
  const fragment = new URLSearchParams(url.hash.slice(1));
  const keys = ['access_token', 'refresh_token', 'expires_at', 'expires_in', 'token_type', 'type', 'error', 'error_code', 'error_description', 'code', 'provider_token', 'provider_refresh_token'];
  if (!keys.some(key => fragment.has(key) || url.searchParams.has(key))) return result;
  const type = fragment.get('type');
  const access = fragment.get('access_token');
  const refresh = fragment.get('refresh_token');
  const valid = (value: string | null): value is string => !!value && value.length <= 8192 && !/\s/.test(value);
  if (fragment.has('error') || url.searchParams.has('error')) result.feedback = (fragment.get('error_code') ?? url.searchParams.get('error_code')) === 'otp_expired' ? 'expired' : 'invalid';
  else if (url.pathname === '/reset-password' && type === 'recovery' && valid(access) && valid(refresh)) result.recovery = { access_token: access, refresh_token: refresh };
  else if (url.pathname === '/login' && type === 'signup' && valid(access) && valid(refresh)) result.feedback = 'confirmed';
  else result.feedback = 'invalid';
  for (const key of keys) { fragment.delete(key); url.searchParams.delete(key); }
  const rest = fragment.toString();
  result.cleanUrl = url.pathname + url.search + (rest ? `#${rest}` : '');
  return result;
}
