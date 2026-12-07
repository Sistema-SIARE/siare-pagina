import { useMemo, useState } from 'react';
import { subDays } from 'date-fns';
import { BarChart3, Download } from 'lucide-react';
import { ErrorState, LoadingBlock } from '../../components/ui/Feedback.js';
import { useLoansReport, useUsageReport } from '../../hooks/useAdmin.js';
import { buildCsv } from '../../services/admin.js';
import { apiError } from '../../services/api.js';
import { dateKey, institutionalToday, isValidDateKey } from '../../utils/dates.js';

function downloadCsv(filename: string, csv: string) {
  const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export function AdminReports() {
  const today = useMemo(() => institutionalToday(), []);
  const [desde, setDesde] = useState(() => dateKey(subDays(today, 30)));
  const [hasta, setHasta] = useState(() => dateKey(today));

  const rangeError = useMemo(() => {
    if (!isValidDateKey(desde) || !isValidDateKey(hasta)) return 'Selecciona ambas fechas válidas.';
    if (desde > hasta) return 'La fecha final debe ser igual o posterior a la inicial.';
    if (Date.parse(`${hasta}T00:00:00Z`) - Date.parse(`${desde}T00:00:00Z`) >= 366 * 86_400_000) {
      return 'El rango máximo permitido es de 366 días inclusivos.';
    }
    return null;
  }, [desde, hasta]);

  const usage = useUsageReport(desde, hasta, !rangeError);
  const loans = useLoansReport(desde, hasta, !rangeError);

  function exportUsageCsv() {
    if (!usage.data) return;
    const csv = buildCsv(
      ['Espacio', 'Total solicitudes', 'Aprobadas', 'En curso', 'Finalizadas', 'Pendientes', 'Rechazadas', 'Canceladas', 'Horas solicitadas', 'Horas confirmadas'],
      usage.data.por_espacio.map((row) => [
        row.nombre, row.total, row.por_estado.aprobada, row.por_estado.en_curso, row.por_estado.finalizada,
        row.por_estado.pendiente, row.por_estado.rechazada, row.por_estado.cancelada,
        row.horas_solicitadas, row.horas_confirmadas,
      ]),
    );
    downloadCsv(`uso-espacios-${desde}-a-${hasta}.csv`, csv);
  }

  function exportLoansCsv() {
    if (!loans.data) return;
    const csv = buildCsv(
      ['Equipo', 'Solicitudes', 'Unidades solicitadas', 'Unidades autorizadas', 'Unidades devueltas'],
      loans.data.equipos_mas_solicitados.map((row) => [
        row.nombre, row.solicitudes, row.unidades_solicitadas, row.unidades_autorizadas, row.unidades_devueltas,
      ]),
    );
    downloadCsv(`prestamos-equipos-${desde}-a-${hasta}.csv`, csv);
  }

  const maxPeakMinutes = Math.max(1, ...(usage.data?.horas_pico.map((row) => row.minutos_reservados) ?? [1]));

  return <>
    <div className="page-heading">
      <div><p className="eyebrow">Administración</p><h1>Reportes de uso y préstamos</h1>
        <p className="page-description">Analiza demanda de espacios, horas pico y equipos más solicitados sin exponer datos personales.</p></div>
      <span className="today"><BarChart3 size={18} aria-hidden="true" />Máximo 366 días</span>
    </div>

    <section className="catalog-filters" aria-label="Periodo del reporte">
      <div className="filter-grid">
        <div className="form-field"><label htmlFor="rep-from">Desde</label>
          <input id="rep-from" type="date" value={desde} onChange={(event) => setDesde(event.target.value)} /></div>
        <div className="form-field"><label htmlFor="rep-to">Hasta</label>
          <input id="rep-to" type="date" value={hasta} onChange={(event) => setHasta(event.target.value)} /></div>
      </div>
      {rangeError && <p className="field-error" role="alert">{rangeError}</p>}
    </section>

    {(usage.isLoading || loans.isLoading) && <LoadingBlock label="Calculando reportes…" />}
    {(usage.isError || loans.isError) && <ErrorState title="No pudimos cargar los reportes"
      message={apiError(usage.error ?? loans.error).message}
      onRetry={() => { void usage.refetch(); void loans.refetch(); }} />}

    {usage.data && <section className="report-section" aria-labelledby="usage-report-title">
      <div className="section-heading">
        <h2 id="usage-report-title">Uso de espacios ({usage.data.periodo.desde} a {usage.data.periodo.hasta})</h2>
        <button type="button" className="button button-secondary" onClick={exportUsageCsv} disabled={usage.data.por_espacio.length === 0}>
          <Download size={16} aria-hidden="true" />Exportar CSV
        </button>
      </div>

      <div className="kpi-grid">
        <article className="kpi-card"><p className="eyebrow">Solicitudes</p><strong>{usage.data.total}</strong>
          <span>{usage.data.por_estado.aprobada + usage.data.por_estado.en_curso + usage.data.por_estado.finalizada} confirmadas</span></article>
        <article className="kpi-card"><p className="eyebrow">Horas solicitadas</p><strong>{usage.data.horas_solicitadas} h</strong>
          <span>Todas las solicitudes del periodo</span></article>
        <article className="kpi-card"><p className="eyebrow">Horas confirmadas</p><strong>{usage.data.horas_confirmadas} h</strong>
          <span>Aprobadas, en curso y finalizadas</span></article>
      </div>

      {usage.data.por_espacio.length === 0 ? <p className="field-hint">No hay reservas registradas en este periodo.</p> : <div className="table-scroll">
        <table className="data-table">
          <thead><tr><th>Espacio</th><th>Solicitudes</th><th>Confirmadas</th><th>Horas solicitadas</th><th>Horas confirmadas</th></tr></thead>
          <tbody>
            {usage.data.por_espacio.map((row) => <tr key={row.id_recurso}>
              <td><strong>{row.nombre}</strong></td>
              <td>{row.total}</td>
              <td>{row.por_estado.aprobada + row.por_estado.en_curso + row.por_estado.finalizada}</td>
              <td>{row.horas_solicitadas} h</td>
              <td>{row.horas_confirmadas} h</td>
            </tr>)}
          </tbody>
        </table>
      </div>}

      {usage.data.horas_pico.length > 0 && <div className="peak-hours-panel">
        <h3>Horas pico confirmadas</h3>
        <ul className="peak-bars">
          {usage.data.horas_pico.slice(0, 8).map((row) => <li key={row.hora}>
            <span className="peak-hour-label">{row.hora}</span>
            <div className="peak-bar-track"><div className="peak-bar-fill" style={{ width: `${Math.round((row.minutos_reservados / maxPeakMinutes) * 100)}%` }} /></div>
            <span className="peak-hour-value">{row.minutos_reservados} min ({row.reservas})</span>
          </li>)}
        </ul>
      </div>}
    </section>}

    {loans.data && <section className="report-section" aria-labelledby="loans-report-title">
      <div className="section-heading">
        <h2 id="loans-report-title">Préstamos de equipos ({loans.data.periodo.desde} a {loans.data.periodo.hasta})</h2>
        <button type="button" className="button button-secondary" onClick={exportLoansCsv} disabled={loans.data.equipos_mas_solicitados.length === 0}>
          <Download size={16} aria-hidden="true" />Exportar CSV
        </button>
      </div>

      <div className="kpi-grid">
        <article className="kpi-card"><p className="eyebrow">Préstamos del periodo</p><strong>{loans.data.total}</strong>
          <span>Por fecha institucional de salida</span></article>
        <article className="kpi-card"><p className="eyebrow">Activos / Vencidos</p><strong>{loans.data.activos}</strong>
          <span>{loans.data.vencidos} vencidos sin devolver</span></article>
        <article className="kpi-card"><p className="eyebrow">Devueltos</p><strong>{loans.data.devueltos}</strong>
          <span>Préstamos cerrados</span></article>
      </div>

      {loans.data.equipos_mas_solicitados.length === 0 ? <p className="field-hint">No hay préstamos con salida en este periodo.</p> : <div className="table-scroll">
        <table className="data-table">
          <thead><tr><th>Equipo</th><th>Solicitudes</th><th>Uds. solicitadas</th><th>Uds. autorizadas</th><th>Uds. devueltas</th></tr></thead>
          <tbody>
            {loans.data.equipos_mas_solicitados.map((row) => <tr key={row.id_recurso}>
              <td><strong>{row.nombre}</strong></td>
              <td>{row.solicitudes}</td>
              <td>{row.unidades_solicitadas}</td>
              <td>{row.unidades_autorizadas}</td>
              <td>{row.unidades_devueltas}</td>
            </tr>)}
          </tbody>
        </table>
      </div>}
    </section>}
  </>;
}

