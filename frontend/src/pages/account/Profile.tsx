import { useState, type FormEvent } from 'react';
import { BadgeCheck, Building2, Mail, Save, ShieldCheck, UserRound } from 'lucide-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, apiError } from '../../services/api';
import { parseUserProfile } from '../../services/admin';
import { ROLE_LABEL, USER_TYPE_LABEL, type UserProfile } from '../../types';

function ProfileForm({ profile }: { profile: UserProfile }) {
  const client = useQueryClient();
  const [nombre, setNombre] = useState(profile.nombre);
  const [telefono, setTelefono] = useState(profile.telefono);
  const [departamento, setDepartamento] = useState(profile.departamento);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [failed, setFailed] = useState(false);
  async function save(event: FormEvent) {
    event.preventDefault(); setBusy(true); setMessage(''); setFailed(false);
    try {
      const { data } = await api.patch('/account/profile', { nombre: nombre.trim(), telefono: telefono.trim(), departamento: departamento.trim() });
      client.setQueryData(['account-profile'], parseUserProfile(data.profile));
      setMessage('Perfil actualizado correctamente.');
    } catch (error) { setFailed(true); setMessage(apiError(error).message); }
    finally { setBusy(false); }
  }
  const initials = [profile.nombre,profile.apellidos].map(value=>value.trim().charAt(0)).join('').toUpperCase();
  return <div className="profile-workspace">
    <aside className="profile-identity" aria-label="Identidad institucional">
      <div className="profile-identity-top"><div className="profile-avatar" aria-hidden="true">{initials || <UserRound size={32}/>}</div>
        <h2>{profile.nombre} {profile.apellidos}</h2><span className="profile-role"><ShieldCheck size={14} aria-hidden="true"/>{ROLE_LABEL[profile.rol]}</span>
      </div>
      <dl className="profile-facts">
        <div><dt><Mail size={16} aria-hidden="true"/>Correo institucional</dt><dd>{profile.correo}</dd></div>
        <div><dt><BadgeCheck size={16} aria-hidden="true"/>Matrícula</dt><dd>{profile.matricula || 'Sin matrícula'}</dd></div>
        <div><dt><Building2 size={16} aria-hidden="true"/>Tipo institucional</dt><dd>{USER_TYPE_LABEL[profile.tipo_usuario]}</dd></div>
      </dl>
      <p className="profile-identity-note">Los datos institucionales y permisos los gestiona la administración.</p>
    </aside>
    <form onSubmit={save} className="profile-editor">
      <div className="profile-section-heading"><span className="profile-section-icon"><UserRound size={22} aria-hidden="true"/></span><div><h2>Información personal</h2><p>Actualiza tu nombre y tus datos de contacto.</p></div></div>
      <div className="profile-fields">
        <div className="form-field"><label htmlFor="profile-name">Nombre</label><input id="profile-name" autoComplete="given-name" required maxLength={100} value={nombre} onChange={e=>setNombre(e.target.value)} /></div>
        <div className="form-field"><label htmlFor="profile-lastname">Apellidos</label><input id="profile-lastname" autoComplete="family-name" value={profile.apellidos} readOnly aria-describedby="profile-lastname-help" /><small id="profile-lastname-help">Dato institucional de solo lectura.</small></div>
        <div className="form-field"><label htmlFor="profile-phone">Teléfono</label><input id="profile-phone" type="tel" autoComplete="tel" placeholder="Agrega un número de contacto" maxLength={30} value={telefono} onChange={e=>setTelefono(e.target.value)} /><small>Opcional. Incluye la lada.</small></div>
        <div className="form-field"><label htmlFor="profile-department">Departamento o área</label><input id="profile-department" autoComplete="organization" required maxLength={100} value={departamento} onChange={e=>setDepartamento(e.target.value)} /></div>
      </div>
      {message && <div className={`notice notice-${failed?'error':'success'} profile-save-notice`} role={failed?'alert':'status'}>{message}</div>}
      <div className="profile-editor-footer"><p>Los cambios se aplicarán a tu perfil.</p><button disabled={busy} className="button button-primary"><Save size={17} aria-hidden="true"/>{busy ? 'Guardando…' : 'Guardar cambios'}</button></div>
    </form>
  </div>;
}
export function Profile() {
  const query = useQuery({ queryKey:['account-profile'], queryFn: async ({signal}) => parseUserProfile((await api.get('/account/profile',{signal})).data.profile) });
  return <><div className="page-heading"><div><p className="eyebrow">Mi cuenta</p><h1>Mi perfil</h1><p className="page-description">Consulta tus datos institucionales y mantén actualizada tu información de contacto.</p></div></div>
    {query.isLoading && <p role="status">Cargando perfil…</p>}
    {query.error && <div role="alert"><p>{apiError(query.error).message}</p><button className="button button-secondary" onClick={()=>void query.refetch()}>Reintentar</button></div>}
    {query.data && <ProfileForm profile={query.data} />}</>;
}
