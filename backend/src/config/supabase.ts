import { createClient } from '@supabase/supabase-js';
import type { AuthError, Session, User } from '@supabase/supabase-js';
import type { AppConfig } from './env.js';
import type { RegisterInput } from '../validators/auth.js';
import type { AppRole } from '../types/domain.js';
import { HttpError } from '../utils/http.js';

export interface AuthSession {
  user: User;
  access_token: string;
  refresh_token: string;
  expires_in: number;
  expires_at?: number;
}

export interface AuthProvider {
  createUser(input: RegisterInput, role?: AppRole): Promise<User>;
  getUserById(id: string): Promise<User>;
  deleteUser(id: string): Promise<void>;
  sendConfirmation(email: string): Promise<void>;
  signIn(email: string, password: string): Promise<AuthSession>;
  getUser(token: string): Promise<User>;
  refresh(token: string): Promise<AuthSession>;
  signOut(token: string): Promise<void>;
  forgotPassword(email: string): Promise<void>;
  resetPassword(accessToken: string, refreshToken: string, password: string, expectedUserId: string): Promise<void>;
  findUserByEmail(email: string): Promise<User | undefined>;
  setRole(id: string, role: AppRole, metadata: Record<string, unknown>): Promise<void>;
}

function check(error: AuthError | null): void {
  if (!error) return;
  if (error.status === 429) throw new HttpError(429, 'LIMITE_SOLICITUDES', 'Demasiados intentos. Espera antes de volver a intentar.');
  if (error.code === 'email_not_confirmed') throw new HttpError(403, 'CORREO_NO_CONFIRMADO', 'Confirma tu correo antes de iniciar sesión.');
  if (['email_exists', 'user_already_exists'].includes(error.code ?? '')) {
    throw new HttpError(409, 'CUENTA_EXISTENTE', 'No se pudo registrar esta cuenta.');
  }
  if (error.code === 'weak_password' || error.code === 'same_password') {
    throw new HttpError(400, 'PASSWORD_INVALIDA', 'Elige una contraseña diferente que cumpla los requisitos.');
  }
  if (error.status === 400 || error.status === 401 || error.status === 403 || error.status === 422) {
    throw new HttpError(401, 'CREDENCIALES_INVALIDAS', 'Credenciales o sesión inválidas.');
  }
  throw new HttpError(503, 'AUTH_NO_DISPONIBLE', 'No fue posible conectar con el servicio de autenticación.');
}

function sessionValue(session: Session | null): AuthSession {
  if (!session) throw new HttpError(401, 'SESION_INVALIDA', 'No se pudo obtener una sesión válida.');
  return session;
}

export function createSupabaseAuth(config: AppConfig, fetcher: typeof fetch = fetch): AuthProvider {
  // Nunca compartir una sesión mutable entre peticiones de distintos usuarios.
  const client = (admin = false) => createClient(
    config.supabaseUrl, admin ? config.supabaseServiceRoleKey : config.supabaseAnonKey,
    { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      global: { fetch: (input, init) => fetcher(input, { ...init, signal: AbortSignal.timeout(10000) }) } },
  );
  return {
    async createUser(input, role = 'usuario') {
      const { email, password, ...metadata } = input;
      const { data, error } = await client(true).auth.admin.createUser({
        email, password, email_confirm: false, app_metadata: { role }, user_metadata: metadata,
      });
      check(error);
      if (!data.user) throw new HttpError(503, 'AUTH_NO_DISPONIBLE', 'No se pudo crear la cuenta.');
      return data.user;
    },
    async getUserById(id) {
      const { data, error } = await client(true).auth.admin.getUserById(id);
      if (error?.status === 404) throw new HttpError(404, 'CUENTA_NO_ENCONTRADA', 'La cuenta no existe en Supabase Auth.');
      check(error);
      if (!data.user) throw new HttpError(404, 'CUENTA_NO_ENCONTRADA', 'La cuenta no existe en Supabase Auth.');
      return data.user;
    },
    async deleteUser(id) { check((await client(true).auth.admin.deleteUser(id)).error); },
    async sendConfirmation(email) {
      check((await client().auth.resend({ type: 'signup', email,
        options: { emailRedirectTo: `${config.frontendUrl}/login` } })).error);
    },
    async signIn(email, password) {
      const { data, error } = await client().auth.signInWithPassword({ email, password });
      check(error);
      return sessionValue(data.session);
    },
    async getUser(token) {
      const { data, error } = await client().auth.getUser(token);
      check(error);
      if (!data.user) throw new HttpError(401, 'SESION_INVALIDA', 'La sesión no es válida.');
      return data.user;
    },
    async refresh(token) {
      const { data, error } = await client().auth.refreshSession({ refresh_token: token });
      check(error);
      return sessionValue(data.session);
    },
    async signOut(token) { check((await client(true).auth.admin.signOut(token, 'global')).error); },
    async forgotPassword(email) {
      check((await client().auth.resetPasswordForEmail(email,
        { redirectTo: `${config.frontendUrl}/reset-password` })).error);
    },
    async resetPassword(access_token, refresh_token, password, expectedUserId) {
      const auth = client().auth;
      const { data, error } = await auth.setSession({ access_token, refresh_token });
      check(error);
      if (data.user?.id !== expectedUserId) throw new HttpError(401, 'SESION_INVALIDA', 'La sesión no es válida.');
      check((await auth.updateUser({ password })).error);
      check((await auth.signOut({ scope: 'global' })).error);
    },
    async findUserByEmail(email) {
      for (let page = 1; ; page++) {
        const { data, error } = await client(true).auth.admin.listUsers({ page, perPage: 1000 });
        check(error);
        const user = data.users.find((entry) => entry.email?.toLowerCase() === email.toLowerCase());
        if (user) return user;
        if (data.users.length < 1000) return undefined;
      }
    },
    async setRole(id, role, metadata) {
      check((await client(true).auth.admin.updateUserById(id, { app_metadata: { ...metadata, role } })).error);
    },
  };
}
