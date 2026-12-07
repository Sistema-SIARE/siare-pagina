import { Link } from 'react-router-dom';
import { Building2, CalendarCheck2, ClipboardList, Clock3, Monitor, ShieldCheck } from 'lucide-react';
import { dateKey, formatDateLong, institutionalToday } from '../utils/dates.js';

export function Home() {
  const today = institutionalToday();
  const date = formatDateLong(today);
  return <>
    <div className="page-heading">
      <div><p className="eyebrow">Tu comunidad, mejor organizada</p><h1>Recursos para tus ideas.</h1><p className="page-description">Un solo lugar para apartar espacios y solicitar el equipo que necesitas.</p></div>
      <time className="today" dateTime={dateKey(today)}><CalendarCheck2 size={18} aria-hidden="true" />{date}</time>
    </div>

    <section aria-labelledby="explore-title">
      <div className="section-heading"><h2 id="explore-title">¿Qué necesitas para tu actividad?</h2><span>Explora el campus</span></div>
      <div className="resource-options">
        <article className="resource-option">
          <div className="resource-illustration" aria-hidden="true"><Building2 size={80} strokeWidth={1.25} /><span>ESPACIOS DEL CAMPUS</span></div>
          <div className="resource-option-content"><p className="eyebrow">Reuniones, clases y eventos</p><h3>El lugar adecuado.</h3><p>Auditorios, salones, laboratorios y áreas deportivas para tu próxima actividad.</p><Link to="/espacios" className="button button-primary">Explorar espacios</Link></div>
        </article>
        <article className="resource-option">
          <div className="resource-illustration" aria-hidden="true"><Monitor size={80} strokeWidth={1.25} /><span>EQUIPO INSTITUCIONAL</span></div>
          <div className="resource-option-content"><p className="eyebrow">Herramientas para tus proyectos</p><h3>Todo para empezar.</h3><p>Equipos de cómputo, proyección y apoyo para las actividades de tu comunidad.</p><Link to="/equipos" className="button button-primary">Explorar equipos</Link></div>
        </article>
      </div>
    </section>

    <section className="process-panel" aria-labelledby="process-title">
      <div className="section-heading"><h2 id="process-title">Así funciona tu solicitud</h2></div>
      <div className="process-grid">
        <div className="process-item"><ClipboardList size={22} aria-hidden="true" /><div><h3>Elige y solicita</h3><p>Encuentra un recurso y señala cuándo lo necesitas.</p></div></div>
        <div className="process-item"><ShieldCheck size={22} aria-hidden="true" /><div><h3>Tu área lo revisa</h3><p>El encargado valida la disponibilidad y los detalles.</p></div></div>
        <div className="process-item"><CalendarCheck2 size={22} aria-hidden="true" /><div><h3>Consulta la respuesta</h3><p>Da seguimiento a cada apartado o equipo desde Mis reservas y Mis préstamos.</p></div></div>
      </div>
    </section>

    <aside className="notice"><Clock3 size={20} aria-hidden="true" /><p><strong>Planea con anticipación.</strong> El envío de una solicitud requiere la aprobación del encargado de área.</p></aside>
  </>;
}
