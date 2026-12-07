import { useState, type FormEvent } from 'react';
import { CheckCircle2, UserPlus, Users } from 'lucide-react';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog.js';
import { EmptyState, ErrorState, LoadingBlock } from '../../components/ui/Feedback.js';
import { FormDialog } from '../../components/ui/FormDialog.js';
import { useAdminUsers, useCreateAdminUser, useDeactivateAdminUser, useUpdateAdminUser } from '../../hooks/useAdmin.js';
import { useDebouncedValue } from '../../hooks/useDebouncedValue.js';
import { apiError } from '../../services/api.js';
import {
  ROLE_LABEL, USER_TYPE_LABEL, type AdminUserFilters, type Role, type TipoUsuario, type UserProfile,
} from '../../types/index.js';

export function AdminUsers() {
  const [filters, setFilters] = useState<AdminUserFilters>({ rol: '', tipo_usuario: '', estado: '', q: '' });
  const debouncedQ = useDebouncedValue(filters.q ?? '');
  const query = useAdminUsers({ ...filters, q: debouncedQ });
  const create = useCreateAdminUser();
  const update = useUpdateAdminUser();
  const deactivate = useDeactivateAdminUser();

  const [createOpen, setCreateOpen] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [nombre, setNombre] = useState('');
  const [apellidos, setApellidos] = useState('');
  const [matricula, setMatricula] = useState('');
  const [telefono, setTelefono] = useState('');
  const [departamento, setDepartamento] = useState('');
  const [tipoUsuario, setTipoUsuario] = useState<TipoUsuario>('alumno');
  const [rol, setRol] = useState<Role>('usuario');
  const [createError, setCreateError] = useState<string | null>(null);

  const [editTarget, setEditTarget] = useState<UserProfile | null>(null);
  const [editRol, setEditRol] = useState<Role>('usuario');
  const [editTipo, setEditTipo] = useState<TipoUsuario>('alumno');
  const [editDepto, setEditDepto] = useState('');
  const [editEstado, setEditEstado] = useState<'activo' | 'inactivo'>('activo');
  const [editError, setEditError] = useState<string | null>(null);

  const [deactivateTarget, setDeactivateTarget] = useState<UserProfile | null>(null);
  const [deactivateError, setDeactivateError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  function openCreate() {
    setEmail(''); setPassword(''); setNombre(''); setApellidos(''); setMatricula('');
    setTelefono(''); setDepartamento(''); setTipoUsuario('alumno'); setRol('usuario');
    setCreateError(null); setCreateOpen(true);
  }

  async function submitCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!email.trim() || password.length < 8 || !nombre.trim() || !apellidos.trim() || !matricula.trim() || !departamento.trim()) {
      setCreateError('Completa todos los campos obligatorios (contraseña mínima de 8 caracteres).');
      return;
    }
    setCreateError(null);
    try {
      const result = await create.mutateAsync({
        email: email.trim(),
        password,
        nombre: nombre.trim(),
        apellidos: apellidos.trim(),
        matricula: matricula.trim(),
        telefono: telefono.trim(),
        departamento: departamento.trim(),
        tipo_usuario: tipoUsuario,
        rol,
      });
      setCreateOpen(false);
      setFeedback(result.confirmation_sent
        ? `Usuario ${result.user.correo} creado. Se envió el correo de confirmación.`
        : `Usuario ${result.user.correo} creado, pero no se pudo enviar el correo de confirmación.`);
    } catch (error) {
      setCreateError(apiError(error).message);
    }
  }

  function openEdit(user: UserProfile) {
    setEditTarget(user);
    setEditRol(user.rol);
    setEditTipo(user.tipo_usuario);
    setEditDepto(user.departamento);
    setEditEstado(user.estado);
    setEditError(null);
  }

  async function submitEdit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editTarget || !editDepto.trim()) {
      setEditError('El departamento es obligatorio.');
      return;
    }
    setEditError(null);
    try {
      await update.mutateAsync({
        id: editTarget.id,
        input: { rol: editRol, tipo_usuario: editTipo, departamento: editDepto.trim(), estado: editEstado },
      });
      setEditTarget(null);
      setFeedback(`Perfil de ${editTarget.nombre} ${editTarget.apellidos} actualizado.`);
    } catch (error) {
      setEditError(apiError(error).message);
    }
  }

  async function confirmDeactivate() {
    if (!deactivateTarget) return;
    setDeactivateError(null);
    try {
      await deactivate.mutateAsync(deactivateTarget.id);
      setDeactivateTarget(null);
      setFeedback(`Usuario ${deactivateTarget.correo} dado de baja.`);
    } catch (error) {
      setDeactivateError(apiError(error).message);
    }
  }

  const users = query.data ?? [];

  return <>
    <div className="page-heading">
      <div><p className="eyebrow">Administración</p><h1>Usuarios institucionales</h1>
        <p className="page-description">Consulta perfiles, crea cuentas institucionales, asigna roles o aplica bajas lógicas.</p></div>
      <button type="button" className="button button-primary" onClick={openCreate}><UserPlus size={18} aria-hidden="true" />Nuevo usuario</button>
    </div>

    <section className="catalog-filters" aria-label="Filtros de usuarios">
      <div className="filter-grid admin-user-filters">
        <div className="form-field">
          <label htmlFor="admin-user-q">Buscar</label>
          <input id="admin-user-q" type="search" value={filters.q ?? ''} placeholder="Nombre, correo, matrícula o área"
            onChange={(event) => setFilters((cur) => ({ ...cur, q: event.target.value }))} />
        </div>
        <div className="form-field">
          <label htmlFor="admin-user-role">Rol</label>
          <select id="admin-user-role" value={filters.rol ?? ''}
            onChange={(event) => setFilters((cur) => ({ ...cur, rol: event.target.value as Role | '' }))}>
            <option value="">Todos</option>
            {(Object.keys(ROLE_LABEL) as Role[]).map((item) => <option key={item} value={item}>{ROLE_LABEL[item]}</option>)}
          </select>
        </div>
        <div className="form-field">
          <label htmlFor="admin-user-type">Tipo</label>
          <select id="admin-user-type" value={filters.tipo_usuario ?? ''}
            onChange={(event) => setFilters((cur) => ({ ...cur, tipo_usuario: event.target.value as TipoUsuario | '' }))}>
            <option value="">Todos</option>
            {(Object.keys(USER_TYPE_LABEL) as TipoUsuario[]).map((item) =>
              <option key={item} value={item}>{USER_TYPE_LABEL[item]}</option>)}
          </select>
        </div>
        <div className="form-field">
          <label htmlFor="admin-user-state">Estado</label>
          <select id="admin-user-state" value={filters.estado ?? ''}
            onChange={(event) => setFilters((cur) => ({ ...cur, estado: event.target.value as 'activo' | 'inactivo' | '' }))}>
            <option value="">Todos</option>
            <option value="activo">Activo</option>
            <option value="inactivo">Inactivo</option>
          </select>
        </div>
      </div>
    </section>

    {feedback && <div className="notice notice-success" role="status">
      <CheckCircle2 size={19} aria-hidden="true" /><div><strong>{feedback}</strong></div>
      <button type="button" className="text-button" onClick={() => setFeedback(null)}>Cerrar</button>
    </div>}

    {query.isLoading && <LoadingBlock label="Cargando usuarios…" />}
    {query.isError && <ErrorState title="No pudimos cargar los usuarios" message={apiError(query.error).message}
      onRetry={() => void query.refetch()} />}

    {query.data && users.length === 0 && <EmptyState icon={Users} title="No hay usuarios con esos filtros">
      Ajusta la búsqueda o crea un nuevo usuario institucional.
    </EmptyState>}

    {query.data && users.length > 0 && <div className="table-scroll">
      <table className="data-table">
        <thead>
          <tr>
            <th>Usuario</th>
            <th>Matrícula / Área</th>
            <th>Tipo</th>
            <th>Rol</th>
            <th>Estado</th>
            <th>Acciones</th>
          </tr>
        </thead>
        <tbody>
          {users.map((user) => <tr key={user.id}>
            <td><strong>{user.nombre} {user.apellidos}</strong><span>{user.correo}</span></td>
            <td><strong>{user.matricula}</strong><span>{user.departamento}</span></td>
            <td>{USER_TYPE_LABEL[user.tipo_usuario]}</td>
            <td>{ROLE_LABEL[user.rol]}</td>
            <td><span className={`status-badge status-${user.estado === 'activo' ? 'aprobada' : 'inactivo'}`}>{user.estado}</span></td>
            <td>
              <div className="action-cluster">
                <button type="button" className="button button-secondary" onClick={() => openEdit(user)}>Editar</button>
                {user.estado === 'activo' && <button type="button" className="button button-danger"
                  onClick={() => { setDeactivateTarget(user); setDeactivateError(null); }}>Dar de baja</button>}
              </div>
            </td>
          </tr>)}
        </tbody>
      </table>
    </div>}

    <FormDialog open={createOpen} title="Crear usuario institucional" submitLabel="Crear usuario"
      busy={create.isPending} error={createError} onSubmit={(event) => void submitCreate(event)}
      onClose={() => { if (!create.isPending) setCreateOpen(false); }}>
      <div className="loan-datetime-grid">
        <div className="form-field"><label htmlFor="cu-name">Nombre</label>
          <input id="cu-name" value={nombre} onChange={(event) => setNombre(event.target.value)} /></div>
        <div className="form-field"><label htmlFor="cu-last">Apellidos</label>
          <input id="cu-last" value={apellidos} onChange={(event) => setApellidos(event.target.value)} /></div>
      </div>
      <div className="loan-datetime-grid">
        <div className="form-field"><label htmlFor="cu-email">Correo</label>
          <input id="cu-email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} /></div>
        <div className="form-field"><label htmlFor="cu-pass">Contraseña inicial</label>
          <input id="cu-pass" type="password" value={password} onChange={(event) => setPassword(event.target.value)} /></div>
      </div>
      <div className="loan-datetime-grid">
        <div className="form-field"><label htmlFor="cu-mat">Matrícula</label>
          <input id="cu-mat" value={matricula} onChange={(event) => setMatricula(event.target.value)} /></div>
        <div className="form-field"><label htmlFor="cu-tel">Teléfono (opcional)</label>
          <input id="cu-tel" value={telefono} onChange={(event) => setTelefono(event.target.value)} /></div>
      </div>
      <div className="form-field"><label htmlFor="cu-depto">Departamento o programa</label>
        <input id="cu-depto" value={departamento} onChange={(event) => setDepartamento(event.target.value)} /></div>
      <div className="loan-datetime-grid">
        <div className="form-field"><label htmlFor="cu-type">Tipo institucional</label>
          <select id="cu-type" value={tipoUsuario} onChange={(event) => setTipoUsuario(event.target.value as TipoUsuario)}>
            {(Object.keys(USER_TYPE_LABEL) as TipoUsuario[]).map((item) =>
              <option key={item} value={item}>{USER_TYPE_LABEL[item]}</option>)}
          </select></div>
        <div className="form-field"><label htmlFor="cu-role">Rol de sistema</label>
          <select id="cu-role" value={rol} onChange={(event) => setRol(event.target.value as Role)}>
            {(Object.keys(ROLE_LABEL) as Role[]).map((item) => <option key={item} value={item}>{ROLE_LABEL[item]}</option>)}
          </select></div>
      </div>
    </FormDialog>

    <FormDialog open={Boolean(editTarget)} title={editTarget ? `Editar ${editTarget.nombre}` : 'Editar usuario'}
      submitLabel="Guardar cambios" busy={update.isPending} error={editError}
      onSubmit={(event) => void submitEdit(event)} onClose={() => { if (!update.isPending) setEditTarget(null); }}>
      <div className="loan-datetime-grid">
        <div className="form-field"><label htmlFor="eu-role">Rol</label>
          <select id="eu-role" value={editRol} onChange={(event) => setEditRol(event.target.value as Role)}>
            {(Object.keys(ROLE_LABEL) as Role[]).map((item) => <option key={item} value={item}>{ROLE_LABEL[item]}</option>)}
          </select></div>
        <div className="form-field"><label htmlFor="eu-type">Tipo institucional</label>
          <select id="eu-type" value={editTipo} onChange={(event) => setEditTipo(event.target.value as TipoUsuario)}>
            {(Object.keys(USER_TYPE_LABEL) as TipoUsuario[]).map((item) =>
              <option key={item} value={item}>{USER_TYPE_LABEL[item]}</option>)}
          </select></div>
      </div>
      <div className="form-field"><label htmlFor="eu-depto">Departamento</label>
        <input id="eu-depto" value={editDepto} onChange={(event) => setEditDepto(event.target.value)} /></div>
      <div className="form-field"><label htmlFor="eu-state">Estado</label>
        <select id="eu-state" value={editEstado} onChange={(event) => setEditEstado(event.target.value as 'activo' | 'inactivo')}>
          <option value="activo">Activo</option>
          <option value="inactivo">Inactivo</option>
        </select></div>
    </FormDialog>

    <ConfirmDialog open={Boolean(deactivateTarget)} title="Dar de baja usuario" confirmLabel="Sí, dar de baja"
      busy={deactivate.isPending} error={deactivateError} onConfirm={() => void confirmDeactivate()}
      onClose={() => { if (!deactivate.isPending) setDeactivateTarget(null); }}>
      {deactivateTarget && <p>Se desactivará la cuenta de <strong>{deactivateTarget.nombre} {deactivateTarget.apellidos}</strong> ({deactivateTarget.correo}), conservando su historial.</p>}
    </ConfirmDialog>
  </>;
}

