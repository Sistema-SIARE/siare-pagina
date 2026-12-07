import { Link } from 'react-router-dom';
import { CalendarDays, ChevronRight, Package, ShieldCheck, Wrench } from 'lucide-react';
import { ErrorState, LoadingBlock } from '../../components/ui/Feedback.js';
import { useAgentInventory, useAgentLoans, useAgentReservations } from '../../hooks/useAgent.js';
import { institutionalDateTimeParts } from '../../utils/dates';
import { apiError } from '../../services/api.js';

export function AgentDashboard() {
  const reservations = useAgentReservations({});
  const loans = useAgentLoans('');
  const inventory = useAgentInventory();

  const resRows = reservations.data ?? [];
  const loanRows = loans.data ?? [];
  const invRows = inventory.data ?? [];
  const now = Date.now();
  const today = institutionalDateTimeParts(new Date().toISOString())?.fecha;
  const dueToday = loanRows.filter(l => ['autorizado','entregado'].includes(l.estado) && institutionalDateTimeParts(l.fecha_devolucion_esperada)?.fecha === today).length;
  const unitsOut = loanRows.filter(l => l.estado === 'entregado').reduce((n,l)=>n+l.items.reduce((a,i)=>a+i.cantidad,0),0);

  const pendingReservations = resRows.filter((item) => item.estado === 'pendiente').length;
  const approvedReservations = resRows.filter((item) => item.estado === 'aprobada' || item.estado === 'en_curso').length;
  const pendingLoans = loanRows.filter((item) => item.estado === 'pendiente').length;
  const activeLoans = loanRows.filter((item) => item.estado === 'autorizado' || item.estado === 'entregado').length;
  const overdueLoans = loanRows.filter((item) =>
    (item.estado === 'autorizado' || item.estado === 'entregado') && Date.parse(item.fecha_devolucion_esperada) <= now).length;
  const maintenanceEquipment = invRows.filter((item) => item.estado === 'mantenimiento').length;

  const loading = reservations.isLoading || loans.isLoading || inventory.isLoading;
  const failed = reservations.error || loans.error || inventory.error;

  return <>
    <div className="page-heading">
      <div>
        <p className="eyebrow">Operación de área</p>
        <h1>Panel del encargado de área</h1>
        <p className="page-description">Revisa apartados de espacios, autoriza o recibe préstamos y mantén al día el inventario de equipos.</p>
      </div>
      <span className="today"><ShieldCheck size={18} aria-hidden="true" />Encargado de área</span>
    </div>

    {loading && <LoadingBlock label="Cargando resumen operativo…" />}
    {failed && <ErrorState title="No pudimos cargar todo el resumen" message={apiError(failed).message}
      onRetry={() => { void reservations.refetch(); void loans.refetch(); void inventory.refetch(); }} />}

    {!loading && <>
      <section className="kpi-grid" aria-label="Indicadores operativos">
        <article className="kpi-card"><p className="eyebrow">Devoluciones de hoy</p><strong>{dueToday}</strong><span>Préstamos pendientes de recibir hoy</span></article>
        <article className="kpi-card"><p className="eyebrow">Equipos prestados</p><strong>{unitsOut}</strong><span>Unidades entregadas sin devolver</span></article>
        <article className="kpi-card">
          <p className="eyebrow">Reservas de espacios</p>
          <strong>{pendingReservations}</strong>
          <span>Pendientes por revisar ({approvedReservations} activas o aprobadas)</span>
        </article>
        <article className="kpi-card">
          <p className="eyebrow">Préstamos de equipo</p>
          <strong>{pendingLoans}</strong>
          <span>Pendientes por autorizar ({activeLoans} en curso{overdueLoans ? `, ${overdueLoans} vencidos` : ''})</span>
        </article>
        <article className="kpi-card">
          <p className="eyebrow">Inventario</p>
          <strong>{invRows.length}</strong>
          <span>Equipos registrados ({maintenanceEquipment} en mantenimiento)</span>
        </article>
      </section>

      <section className="panel-links-grid" aria-label="Módulos operativos">
        <Link to="/agente/reservations" className="panel-link-card">
          <CalendarDays size={24} aria-hidden="true" />
          <div>
            <h2>Reservas de espacios</h2>
            <p>Aprobar, rechazar, iniciar, finalizar o cancelar solicitudes por fecha y espacio.</p>
          </div>
          <ChevronRight size={20} aria-hidden="true" />
        </Link>
        <Link to="/agente/loans" className="panel-link-card">
          <Package size={24} aria-hidden="true" />
          <div>
            <h2>Préstamos de equipos</h2>
            <p>Autorizar con datos de receptor, entregar equipos y registrar devoluciones.</p>
          </div>
          <ChevronRight size={20} aria-hidden="true" />
        </Link>
        <Link to="/agente/inventory" className="panel-link-card">
          <Wrench size={24} aria-hidden="true" />
          <div>
            <h2>Inventario de equipos</h2>
            <p>Consultar existencias comprometidas y ajustar cantidades o estado de mantenimiento.</p>
          </div>
          <ChevronRight size={20} aria-hidden="true" />
        </Link>
      </section>
    </>}
  </>;
}

