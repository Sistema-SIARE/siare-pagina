import { Link } from 'react-router-dom';
import { BarChart3, Building2, ChevronRight, FileText, Settings2, Users } from 'lucide-react';
import { ErrorState, LoadingBlock } from '../../components/ui/Feedback.js';
import { useAdminStats, useUsageReport } from '../../hooks/useAdmin.js';
import { dateKey, institutionalToday } from '../../utils/dates.js';
import { apiError } from '../../services/api.js';
import { formatTimestamp } from '../../utils/dates.js';

export function AdminDashboard() {
  const stats = useAdminStats();
  const today = institutionalToday();
  const monthStart = new Date(today.getFullYear(), today.getMonth(), 1);
  const monthEnd = new Date(today.getFullYear(), today.getMonth()+1, 0);
  const monthly = useUsageReport(dateKey(monthStart), dateKey(monthEnd), true);
  const data = stats.data;

  return <>
    <div className="page-heading">
      <div>
        <p className="eyebrow">Gobierno y catálogo</p>
        <h1>Panel de administración</h1>
        <p className="page-description">Administra usuarios institucionales, catálogo de recursos, reportes de uso y auditoría general.</p>
      </div>
      <span className="today"><Settings2 size={18} aria-hidden="true" />Administrador</span>
    </div>

    {stats.isLoading && <LoadingBlock label="Cargando estadísticas generales…" />}
    {stats.isError && <ErrorState title="No pudimos cargar las estadísticas" message={apiError(stats.error).message}
      onRetry={() => void stats.refetch()} />}

    {data && <>
      <section className="kpi-grid" aria-label="Indicadores generales">
        <article className="kpi-card"><p className="eyebrow">Reservas del mes</p><strong>{monthly.isLoading ? '…' : monthly.data?.total ?? '—'}</strong><span>{dateKey(monthStart)} a {dateKey(monthEnd)}</span>{monthly.isError && <button className="text-button" onClick={()=>void monthly.refetch()}>Reintentar indicador</button>}</article>
        <article className="kpi-card">
          <p className="eyebrow">Usuarios</p>
          <strong>{data.usuarios.activos} / {data.usuarios.total}</strong>
          <span>Activos ({data.usuarios.por_rol.usuario} solicitantes, {data.usuarios.por_rol.agente} agentes, {data.usuarios.por_rol.administrador} administradores)</span>
        </article>
        <article className="kpi-card">
          <p className="eyebrow">Recursos publicados</p>
          <strong>{data.recursos.activos} / {data.recursos.total}</strong>
          <span>{data.recursos.espacios} espacios y {data.recursos.equipos} equipos registrados</span>
        </article>
        <article className="kpi-card">
          <p className="eyebrow">Reservas y préstamos</p>
          <strong>{data.reservas.total + data.prestamos.total}</strong>
          <span>{data.reservas.por_estado.pendiente} reservas pendientes · {data.prestamos.activos} préstamos activos ({data.prestamos.vencidos} vencidos)</span>
        </article>
      </section>
      <section className="detail-panel"><h2>Reservas por estado</h2><ul className="peak-bars">{Object.entries(data.reservas.por_estado).map(([estado,total])=><li key={estado}><span>{estado}</span><meter min={0} max={Math.max(1,data.reservas.total)} value={total} aria-label={estado} /><strong>{total}</strong></li>)}</ul></section>
      <p className="timezone-note">Corte generado el {formatTimestamp(data.generado_en)} ({data.zona_horaria}).</p>
    </>}

    <section className="panel-links-grid admin-links-grid" aria-label="Módulos administrativos">
      <Link to="/admin/users" className="panel-link-card">
        <Users size={24} aria-hidden="true" />
        <div><h2>Usuarios institucionales</h2><p>Altas, cambios de rol, departamento, reactivación y bajas lógicas.</p></div>
        <ChevronRight size={20} aria-hidden="true" />
      </Link>
      <Link to="/admin/resources" className="panel-link-card">
        <Building2 size={24} aria-hidden="true" />
        <div><h2>Recursos y categorías</h2><p>Espacios, equipos, categorías e imágenes en Storage.</p></div>
        <ChevronRight size={20} aria-hidden="true" />
      </Link>
      <Link to="/admin/reports" className="panel-link-card">
        <BarChart3 size={24} aria-hidden="true" />
        <div><h2>Reportes</h2><p>Demanda de espacios, horas pico, préstamos por periodo y exportación CSV.</p></div>
        <ChevronRight size={20} aria-hidden="true" />
      </Link>
      <Link to="/admin/audit" className="panel-link-card">
        <FileText size={24} aria-hidden="true" />
        <div><h2>Auditoría</h2><p>Bitácora de movimientos del sistema con filtros y paginación.</p></div>
        <ChevronRight size={20} aria-hidden="true" />
      </Link>
    </section>
  </>;
}

