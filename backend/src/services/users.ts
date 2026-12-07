import { randomUUID } from 'node:crypto';
import type { AuthProvider } from '../config/supabase.js';
import type { JsonStore } from '../data/store.js';
import type { AppRole, DeepReadonly, Usuario } from '../types/domain.js';
import type { CreateUserInput, UpdateUserInput, UserFilters } from '../validators/users.js';
import type { AuthContext } from './auth.js';
import { resolveRole } from './auth.js';
import { HttpError } from '../utils/http.js';
import { recordAudit } from './audit.js';

const searchText = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export class UsersService {
  constructor(private readonly store: JsonStore, private readonly provider: AuthProvider) {}

  private checkActor(actor: AuthContext, rows: readonly DeepReadonly<Usuario>[]): void {
    const current = rows.find((row) => row.id === actor.profile.id && row.auth_id === actor.profile.auth_id);
    if (!current || current.estado !== 'activo') throw new HttpError(403, 'CUENTA_INACTIVA', 'La cuenta está inactiva.');
    if (actor.user.role !== 'administrador') throw new HttpError(403, 'SIN_PERMISO', 'Se requiere el rol administrador.');
  }

  private async authorizeWrite(actor: AuthContext, rows: readonly DeepReadonly<Usuario>[]): Promise<void> {
    this.checkActor(actor, rows);
    // Puede haber esperado en la cola mientras otro administrador le retiraba el rol.
    const identity = await this.provider.getUser(actor.accessToken);
    if (identity.id !== actor.profile.auth_id || resolveRole(identity.app_metadata.role) !== 'administrador') {
      throw new HttpError(403, 'SIN_PERMISO', 'Ya no tienes permisos de administrador.');
    }
  }

  list(actor: AuthContext, filters: UserFilters) {
    const rows = this.store.read('usuarios');
    this.checkActor(actor, rows);
    const query = searchText(filters.q);
    return rows.filter((row) => (!filters.rol || row.rol === filters.rol) &&
      (!filters.tipo_usuario || row.tipo_usuario === filters.tipo_usuario) &&
      (!filters.estado || row.estado === filters.estado) && (!query ||
        searchText([row.nombre, row.apellidos, row.correo, row.matricula, row.departamento].join(' ')).includes(query)));
  }

  async create(actor: AuthContext, input: CreateUserInput) {
    let createdAuthId: string | undefined;
    const user = await this.store.transaction(['usuarios', 'auditoria'], async (draft) => {
      const rows = draft.usuarios;
      await this.authorizeWrite(actor, rows);
      if (rows.some((row) => row.correo.toLowerCase() === input.email ||
        row.matricula.toLowerCase() === input.matricula.toLowerCase())) {
        throw new HttpError(409, 'USUARIO_EXISTENTE', 'Ya existe un perfil con esos datos institucionales.');
      }
      const { rol, ...registration } = input;
      const identity = await this.provider.createUser(registration, rol);
      if (rows.some((row) => row.auth_id === identity.id)) {
        throw new HttpError(409, 'CUENTA_INCONSISTENTE', 'La identidad ya pertenece a un perfil local.');
      }
      createdAuthId = identity.id;
      if (resolveRole(identity.app_metadata.role) !== rol) {
        throw new HttpError(409, 'CUENTA_INCONSISTENTE', 'No se pudo crear una identidad nueva con el rol solicitado.');
      }
      const profile: Usuario = {
        id: randomUUID(), auth_id: identity.id, nombre: input.nombre, apellidos: input.apellidos,
        correo: input.email, matricula: input.matricula, telefono: input.telefono,
        tipo_usuario: input.tipo_usuario, rol, departamento: input.departamento,
        estado: 'activo', created_at: new Date().toISOString(),
      };
      rows.push(profile);
      recordAudit(draft.auditoria, actor.profile.id, 'usuario_creado', 'usuario', profile.id,
        { rol, tipo_usuario: input.tipo_usuario }, profile.created_at);
      return structuredClone(profile);
    }, async () => {
      if (!createdAuthId) return;
      try { await this.provider.deleteUser(createdAuthId); }
      catch { throw new HttpError(503, 'COMPENSACION_PENDIENTE', 'No se completó el alta; revisa la identidad creada en Supabase Auth.'); }
    });
    let confirmationSent = true;
    try { await this.provider.sendConfirmation(input.email); }
    catch { confirmationSent = false; }
    return { user, requires_email_confirmation: true, confirmation_sent: confirmationSent };
  }

  async update(actor: AuthContext, id: string, input: UpdateUserInput) {
    let rollback: { id: string; role: AppRole; metadata: Record<string, unknown> } | undefined;
    return this.store.transaction(['usuarios', 'auditoria'], async (draft) => {
      const rows = draft.usuarios;
      await this.authorizeWrite(actor, rows);
      const current = rows.find((row) => row.id === id);
      if (!current) throw new HttpError(404, 'USUARIO_NO_ENCONTRADO', 'El usuario no existe.');
      const next = { ...current, ...input };
      const before = { rol: current.rol, estado: current.estado };
      const changed = Object.entries(input).some(([key, value]) => current[key as keyof Usuario] !== value);
      if (current.rol === 'administrador' && current.estado === 'activo' &&
        (next.rol !== 'administrador' || next.estado !== 'activo') &&
        !rows.some((row) => row.id !== id && row.rol === 'administrador' && row.estado === 'activo')) {
        throw new HttpError(409, 'ULTIMO_ADMINISTRADOR', 'Debe permanecer al menos un administrador activo.');
      }
      if (input.rol !== undefined) {
        const identity = await this.provider.getUserById(current.auth_id);
        if (identity.app_metadata.role !== input.rol) {
          rollback = { id: current.auth_id, role: resolveRole(identity.app_metadata.role),
            metadata: structuredClone(identity.app_metadata) };
          await this.provider.setRole(current.auth_id, input.rol, identity.app_metadata);
        }
      }
      Object.assign(current, next);
      if (changed || rollback) recordAudit(draft.auditoria, actor.profile.id,
        current.estado !== before.estado ? (current.estado === 'inactivo' ? 'usuario_desactivado' : 'usuario_reactivado') : 'usuario_actualizado',
        'usuario', id, { campos: Object.keys(input), antes: before, despues: { rol: current.rol, estado: current.estado } });
      return structuredClone(current);
    }, async () => {
      if (!rollback) return;
      try { await this.provider.setRole(rollback.id, rollback.role, rollback.metadata); }
      catch { throw new HttpError(503, 'COMPENSACION_PENDIENTE', 'No se pudo revertir el cambio de rol; revisa la cuenta en Supabase Auth.'); }
    });
  }

  deactivate(actor: AuthContext, id: string) { return this.update(actor, id, { estado: 'inactivo' }); }
}
