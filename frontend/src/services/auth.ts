import type { AxiosInstance } from 'axios';
import type { AuthUser, Role, SessionTokens, TipoUsuario } from '../types/index.js';
import { ApiError, apiError, bindSession, record } from './api.js';

export const SESSION_KEY = 'siare.session';
type StorageAccess = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
export interface AuthSnapshot {
  readonly status: 'loading' | 'anonymous' | 'authenticated' | 'error';
  readonly user: AuthUser | null;
  readonly message: string | null;
}

function token(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= 8192 && !/\s/.test(value);
}

function parseTokens(value: unknown, now: number, response = false): SessionTokens {
  if (!record(value) || !token(value.access_token) || !token(value.refresh_token)) throw invalidResponse();
  const expiresAt = value.expires_at ?? (response && typeof value.expires_in === 'number' ? Math.floor(now / 1000) + value.expires_in : undefined);
  if (typeof expiresAt !== 'number' || !Number.isFinite(expiresAt) || expiresAt <= 0 || (response && expiresAt * 1000 <= now)) throw invalidResponse();
  return { access_token: value.access_token, refresh_token: value.refresh_token, expires_at: expiresAt };
}

function parseUser(value: unknown): AuthUser {
  if (!record(value) || typeof value.id !== 'string' || !value.id.trim() || typeof value.email !== 'string' || !value.email.trim() ||
    typeof value.role !== 'string' || !['usuario', 'agente', 'administrador'].includes(value.role) ||
    typeof value.tipo_usuario !== 'string' || !['alumno', 'docente', 'directivo', 'administrativo'].includes(value.tipo_usuario)) throw invalidResponse();
  return { ...(value.can_manage_catalog === true ? {can_manage_catalog: true} : {}), id: value.id, email: value.email, role: value.role as Role, tipo_usuario: value.tipo_usuario as TipoUsuario };
}

function invalidResponse() { return new ApiError(502, 'SESION_INVALIDA', 'No pudimos verificar los datos de tu sesión. Intenta nuevamente.'); }
function cancelled() { return new ApiError(409, 'OPERACION_CANCELADA', 'La sesión cambió durante la operación.'); }
function terminal(error: ApiError) {
  return error.status === 401 || (error.status === 403 && ['CUENTA_INACTIVA', 'PERFIL_NO_REGISTRADO'].includes(error.code));
}

/** Tokens por pestaña; identidad y permisos se verifican siempre con la API. */
export class AuthSession {
  private snapshot: AuthSnapshot = { status: 'loading', user: null, message: null };
  private tokens: SessionTokens | null = null;
  private readonly listeners = new Set<() => void>();
  private generation = 0;
  private started = false;
  private running = false;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private validation: Promise<void> | undefined;
  private renewal: { generation: number; task: Promise<void> } | undefined;
  private readonly unbind: () => void;

  constructor(private readonly client: AxiosInstance,
    private readonly storage: () => StorageAccess = () => window.sessionStorage,
    private readonly now: () => number = Date.now) {
    this.unbind = bindSession(client, {
      current: () => this.tokens ? { accessToken: this.tokens.access_token, generation: this.generation } : null,
      invalidate: (generation) => {
        if (generation === this.generation) this.clear('Tu sesión ya no está disponible. Inicia sesión nuevamente.');
      },
    });
  }

  getSnapshot = (): AuthSnapshot => this.snapshot;
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };

  start(): Promise<void> {
    this.running = true;
    if (!this.started) { this.started = true; return this.revalidate(); }
    this.schedule();
    return this.validation ?? Promise.resolve();
  }

  stop(): void { this.running = false; this.stopTimer(); }
  dispose(): void { this.stop(); this.generation++; this.unbind(); }

  private publish(snapshot: AuthSnapshot): void {
    this.snapshot = snapshot;
    for (const listener of this.listeners) listener();
  }

  private persist(): void {
    try {
      if (this.tokens) this.storage().setItem(SESSION_KEY, JSON.stringify(this.tokens));
      else this.storage().removeItem(SESSION_KEY);
    } catch { /* Sin almacenamiento, la sesión vive solo en memoria hasta recargar. */ }
  }

  private readStored(): SessionTokens | null {
    try {
      const raw = this.storage().getItem(SESSION_KEY);
      if (!raw) return null;
      return parseTokens(JSON.parse(raw) as unknown, this.now());
    } catch { this.persist(); return null; }
  }

  private clear(message: string | null = null): void {
    this.generation++;
    this.validation = undefined;
    this.renewal = undefined;
    this.tokens = null;
    this.stopTimer();
    this.persist();
    this.publish({ status: 'anonymous', user: null, message });
  }

  private stopTimer(): void { if (this.timer !== undefined) clearTimeout(this.timer); this.timer = undefined; }
  private schedule(): void {
    this.stopTimer();
    if (!this.running || !this.tokens || this.snapshot.status !== 'authenticated') return;
    const delay = Math.max(1000, Math.min(2147483647, this.tokens.expires_at * 1000 - this.now() - 30000));
    this.timer = setTimeout(() => { void this.refresh().catch(() => undefined); }, delay);
    this.timer.unref?.();
  }

  private adopt(data: unknown, generation: number): void {
    if (generation !== this.generation) throw cancelled();
    if (!record(data)) throw invalidResponse();
    const user = parseUser(data.user);
    const tokens = parseTokens(data.session, this.now(), true);
    this.tokens = tokens;
    this.generation++;
    this.persist();
    this.publish({ status: 'authenticated', user, message: null });
    this.schedule();
  }

  private fail(error: unknown, generation: number): void {
    if (generation !== this.generation) return;
    const failure = apiError(error);
    if (terminal(failure)) this.clear(failure.status === 403 ? failure.message : 'Tu sesión expiró. Inicia sesión nuevamente.');
    else {
      this.stopTimer();
      this.publish({ status: 'error', user: null, message: failure.message });
    }
  }

  revalidate = (): Promise<void> => {
    if (this.validation) return this.validation;
    this.tokens ??= this.readStored();
    if (!this.tokens) { this.publish({ status: 'anonymous', user: null, message: this.snapshot.message }); return Promise.resolve(); }
    const generation = this.generation;
    this.publish({ status: 'loading', user: null, message: null });
    const task = (async () => {
      try {
        if (this.tokens!.expires_at * 1000 <= this.now() + 30000) { await this.refresh(); return; }
        const { data } = await this.client.get<unknown>('/auth/me');
        if (generation !== this.generation) return;
        if (!record(data)) throw invalidResponse();
        const user = parseUser(data.user);
        this.publish({ status: 'authenticated', user, message: null });
        this.schedule();
      } catch (error) { this.fail(error, generation); }
    })();
    this.validation = task;
    void task.finally(() => { if (this.validation === task) this.validation = undefined; });
    return task;
  };

  login = async (email: string, password: string, signal?: AbortSignal): Promise<AuthUser> => {
    this.clear();
    const generation = this.generation;
    try {
      const { data } = await this.client.post<unknown>('/auth/login', { email, password }, { authPolicy: 'none', signal });
      this.adopt(data, generation);
      return this.snapshot.user!;
    } catch (error) {
      if (generation === this.generation) this.publish({ status: 'anonymous', user: null, message: null });
      throw apiError(error);
    }
  };

  refresh = (): Promise<void> => {
    const generation = this.generation;
    if (this.renewal?.generation === generation) return this.renewal.task;
    if (!this.tokens) return Promise.reject(cancelled());
    const refreshToken = this.tokens.refresh_token;
    const task = (async () => {
      try {
        const { data } = await this.client.post<unknown>('/auth/refresh', { refresh_token: refreshToken }, { authPolicy: 'none' });
        this.adopt(data, generation);
      } catch (error) { this.fail(error, generation); throw apiError(error); }
    })();
    this.renewal = { generation, task };
    void task.finally(() => { if (this.renewal?.task === task) this.renewal = undefined; }).catch(() => undefined);
    return task;
  };

  logout = async (): Promise<void> => {
    const accessToken = this.tokens?.access_token;
    this.clear();
    const generation = this.generation;
    if (!accessToken) return;
    try {
      await this.client.post('/auth/logout', {}, { authPolicy: 'none', headers: { Authorization: `Bearer ${accessToken}` } });
    } catch (error) {
      if (generation === this.generation && apiError(error).status !== 401) {
        this.publish({ status: 'anonymous', user: null,
          message: 'Saliste de este navegador. No pudimos confirmar el cierre en el servidor; las otras sesiones podrían seguir abiertas.' });
      }
    }
  };

  clearSession = (): void => { this.clear(); };
}
