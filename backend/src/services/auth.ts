import { createHash, randomUUID } from 'node:crypto';
import type { User } from '@supabase/supabase-js';
import type { AuthProvider, AuthSession } from '../config/supabase.js';
import type { JsonStore } from '../data/store.js';
import type { AppRole, DeepReadonly, Usuario } from '../types/domain.js';
import { tipoUsuarioSchema } from '../types/domain.js';
import type { ProfileInput, RegisterInput } from '../validators/auth.js';
import { HttpError } from '../utils/http.js';
import { recordAudit } from './audit.js';

export function resolveRole(value: unknown): AppRole {
  return value === 'agente' || value === 'administrador' ? value : 'usuario';
}

export interface AuthUser {
  can_manage_catalog?: boolean;
  id: string;
  email: string;
  role: AppRole;
  tipo_usuario: Usuario['tipo_usuario'];
}
export interface AuthContext {
  user: AuthUser;
  profile: DeepReadonly<Usuario>;
  accessToken: string;
}

export class AuthService {
  // Logout invalida también el access token en esta instancia hasta su vencimiento.
  private readonly revoked = new Map<string, number>();
  constructor(private readonly store: JsonStore, private readonly provider: AuthProvider) {}

  private context(identity: User, accessToken: string): AuthContext {
    const profile = this.store.read('usuarios').find((row) => row.auth_id === identity.id);
    if (!profile) throw new HttpError(403, 'PERFIL_NO_REGISTRADO', 'La cuenta no tiene un perfil institucional.');
    this.assertActive(profile);
    return { profile, accessToken, user: { id: profile.id, email: identity.email ?? profile.correo,
      role: resolveRole(identity.app_metadata.role), ...(identity.app_metadata.can_manage_catalog === true ? { can_manage_catalog: true } : {}), tipo_usuario: profile.tipo_usuario } };
  }

  private assertActive(profile: DeepReadonly<Usuario>): void {
    if (profile.estado !== 'activo') throw new HttpError(403, 'CUENTA_INACTIVA', 'La cuenta está inactiva.');
  }

  async register(input: RegisterInput) {
    const identity = await this.provider.createUser(input);
    const profile: Usuario = {
      id: randomUUID(), auth_id: identity.id, nombre: input.nombre, apellidos: input.apellidos,
      correo: input.email, matricula: input.matricula, telefono: input.telefono,
      tipo_usuario: input.tipo_usuario, rol: 'usuario', departamento: input.departamento,
      estado: 'activo', created_at: new Date().toISOString(),
    };
    await this.store.transaction(['usuarios', 'auditoria'], (draft) => {
      const rows = draft.usuarios;
      if (rows.some((row) => row.auth_id === identity.id || row.correo.toLowerCase() === input.email ||
        row.matricula.toLowerCase() === input.matricula.toLowerCase())) {
        throw new HttpError(409, 'USUARIO_EXISTENTE', 'Ya existe un perfil con esos datos institucionales.');
      }
      rows.push(profile);
      recordAudit(draft.auditoria, profile.id, 'usuario_registrado', 'usuario', profile.id,
        { rol: 'usuario', tipo_usuario: profile.tipo_usuario }, profile.created_at);
    }, async () => {
      try { await this.provider.deleteUser(identity.id); }
      catch { throw new HttpError(503, 'COMPENSACION_PENDIENTE', 'No se completó el registro. El administrador debe revisar la cuenta en Auth.'); }
    });
    // No confirmar un correo ajeno automáticamente para conseguir una sesión inmediata.
    let confirmationSent = true;
    try { await this.provider.sendConfirmation(input.email); }
    catch { confirmationSent = false; }
    return { user: this.context(identity, '').user, session: null,
      requires_email_confirmation: true, confirmation_sent: confirmationSent,
      message: confirmationSent ? 'Revisa tu correo para confirmar la cuenta e iniciar sesión.'
        : 'Cuenta creada. No se pudo enviar el correo; solicita reenviar la confirmación.' };
  }

  private async sessionResponse(session: AuthSession, action: 'sesion_iniciada' | 'sesion_renovada') {
    try {
      this.context(session.user, session.access_token);
      const user = await this.store.mutate('auditoria', (rows) => {
        const context = this.context(session.user, session.access_token);
        recordAudit(rows, context.profile.id, action, 'usuario', context.profile.id, {});
        return context.user;
      });
      return { user, session: { access_token: session.access_token, refresh_token: session.refresh_token,
        expires_in: session.expires_in, expires_at: session.expires_at } };
    } catch (error) {
      await this.provider.signOut(session.access_token).catch(() => undefined);
      throw error;
    }
  }

  async login(email: string, password: string) { return this.sessionResponse(await this.provider.signIn(email, password), 'sesion_iniciada'); }
  async refresh(token: string) { return this.sessionResponse(await this.provider.refresh(token), 'sesion_renovada'); }

  async authenticate(token: string): Promise<AuthContext> {
    for (const [key, expires] of this.revoked) if (expires <= Date.now()) this.revoked.delete(key);
    if (this.revoked.has(this.tokenKey(token))) throw new HttpError(401, 'SESION_CERRADA', 'La sesión se cerró.');
    return this.context(await this.provider.getUser(token), token);
  }

  async logout(context: AuthContext): Promise<void> {
    await this.provider.signOut(context.accessToken);
    this.revoke(context.accessToken);
    await this.store.mutate('auditoria', (rows) => {
      recordAudit(rows, context.profile.id, 'sesion_cerrada', 'usuario', context.profile.id, {});
    });
  }

  private tokenKey(token: string) { return createHash('sha256').update(token).digest('hex'); }
  private revoke(token: string): void {
    let expiry = Date.now() + 3600000;
    try {
      const claims = JSON.parse(Buffer.from(token.split('.')[1] ?? '', 'base64url').toString()) as { exp?: unknown };
      if (typeof claims.exp === 'number' && Number.isFinite(claims.exp)) expiry = claims.exp * 1000;
    } catch { /* Un proveedor de pruebas puede utilizar tokens opacos. */ }
    this.revoked.set(this.tokenKey(token), expiry);
  }

  async forgotPassword(email: string): Promise<void> {
    // Siempre consultar Auth y dar la misma respuesta: no revelar usuarios existentes.
    await this.emailAction(() => this.provider.forgotPassword(email));
  }
  async resendConfirmation(email: string): Promise<void> {
    await this.emailAction(() => this.provider.sendConfirmation(email));
  }
  private async emailAction(action: () => Promise<void>): Promise<void> {
    try { await action(); }
    catch (error) {
      // El proveedor puede contestar "no existe" o "ya confirmado". No exponer esa diferencia.
      if (error instanceof HttpError && error.status >= 400 && error.status < 500 && error.status !== 429) return;
      throw error;
    }
  }

  async resetPassword(accessToken: string, refreshToken: string, password: string): Promise<void> {
    const context = await this.authenticate(accessToken);
    await this.provider.resetPassword(accessToken, refreshToken, password, context.profile.auth_id);
    this.revoke(accessToken);
    await this.store.mutate('auditoria', (rows) => {
      recordAudit(rows, context.profile.id, 'password_actualizada', 'usuario', context.profile.id, {});
    });
  }

  profile(context: AuthContext) { return { ...context.profile, rol: context.user.role }; }

  async updateProfile(context: AuthContext, input: ProfileInput) {
    const profile = await this.store.transaction(['usuarios', 'auditoria'], (draft) => {
      const rows = draft.usuarios;
      const current = rows.find((row) => row.id === context.profile.id && row.auth_id === context.profile.auth_id);
      if (!current) throw new HttpError(404, 'PERFIL_NO_REGISTRADO', 'El perfil no existe.');
      this.assertActive(current);
      if (input.nombre !== undefined) current.nombre = input.nombre;
      if (input.telefono !== undefined) current.telefono = input.telefono;
      if (input.departamento !== undefined) current.departamento = input.departamento;
      recordAudit(draft.auditoria, current.id, 'perfil_actualizado', 'usuario', current.id, { campos: Object.keys(input) });
      return { ...current, rol: context.user.role };
    });
    return profile;
  }

  /** Operación local con la service key: solo permite configurar el primer administrador. */
  async bootstrapAdmin(email: string): Promise<void> {
    const identity = await this.provider.findUserByEmail(email);
    if (!identity) throw new HttpError(404, 'CUENTA_NO_ENCONTRADA', 'Primero crea la cuenta en Supabase Auth.');
    let attempted = false;
    await this.store.transaction(['usuarios', 'auditoria'], async (draft) => {
      const rows = draft.usuarios;
      if (rows.some((row) => row.rol === 'administrador')) throw new HttpError(409, 'ADMIN_YA_EXISTE', 'Ya existe un administrador local.');
      let profile = rows.find((row) => row.auth_id === identity.id);
      if (profile) this.assertActive(profile);
      else {
        if (rows.some((row) => row.correo.toLowerCase() === email.toLowerCase())) {
          throw new HttpError(409, 'USUARIO_EXISTENTE', 'El correo pertenece a otro perfil local.');
        }
        const text = (key: string, fallback = '') => typeof identity.user_metadata[key] === 'string'
          ? (identity.user_metadata[key] as string).trim() || fallback : fallback;
        const type = tipoUsuarioSchema.safeParse(identity.user_metadata.tipo_usuario);
        profile = { id: randomUUID(), auth_id: identity.id, correo: identity.email ?? email,
          nombre: text('nombre', 'Administrador'), apellidos: text('apellidos', 'Institucional'),
          matricula: text('matricula'), telefono: text('telefono'), departamento: text('departamento'),
          tipo_usuario: type.success ? type.data : 'administrativo', rol: 'administrador',
          estado: 'activo', created_at: new Date().toISOString() };
        rows.push(profile);
      }
      attempted = true;
      await this.provider.setRole(identity.id, 'administrador', identity.app_metadata);
      profile.rol = 'administrador';
      recordAudit(draft.auditoria, profile.id, 'admin_inicial_configurado', 'usuario', profile.id, { rol: 'administrador' });
    }, async () => {
      if (attempted) {
        try { await this.provider.setRole(identity.id, resolveRole(identity.app_metadata.role), identity.app_metadata); }
        catch { throw new HttpError(503, 'COMPENSACION_PENDIENTE', 'Revisa el rol de la cuenta en Supabase Auth; no se pudo revertir.'); }
      }
    });
  }
}
