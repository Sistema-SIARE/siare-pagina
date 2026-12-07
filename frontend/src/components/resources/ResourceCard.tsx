import { Link } from 'react-router-dom';
import { Building2, CalendarClock, MapPin, Users } from 'lucide-react';
import type { Resource } from '../../types/index.js';
import type { CalendarDayState } from '../../utils/dates.js';

function availabilityCopy(state: CalendarDayState | null, loading: boolean, maintenance: boolean) {
  if (maintenance) return { label: 'No disponible por mantenimiento', className: 'availability-dot maintenance' };
  if (loading) return { label: 'Consultando disponibilidad de hoy…', className: 'availability-dot loading' };
  if (state === 'libre') return { label: 'Hoy con todo el horario libre', className: 'availability-dot free' };
  if (state === 'parcial') return { label: 'Hoy con algunos horarios libres', className: 'availability-dot partial' };
  if (state === 'ocupado') return { label: 'Hoy sin horarios libres', className: 'availability-dot busy' };
  return { label: 'Consulta el calendario de disponibilidad', className: 'availability-dot unknown' };
}

export function ResourceCard({ resource, category, availability, availabilityLoading = false }: {
  resource: Resource;
  category?: string;
  availability: CalendarDayState | null;
  availabilityLoading?: boolean;
}) {
  const maintenance = resource.estado === 'mantenimiento';
  const status = availabilityCopy(availability, availabilityLoading, maintenance);
  return <article className="resource-card">
    <Link to={`/espacios/${resource.id}`} className="resource-card-link" aria-labelledby={`resource-${resource.id}`}>
      <div className="resource-media">
        {resource.imagen_url
          ? <img src={resource.imagen_url} alt="" loading="lazy" />
          : <div className="resource-placeholder" aria-hidden="true"><Building2 size={54} strokeWidth={1.4} /><span>Espacio</span></div>}
        {maintenance && <span className="status-badge status-mantenimiento resource-media-badge">Mantenimiento</span>}
      </div>
      <div className="resource-card-body">
        <div className="resource-card-topline"><span>{category ?? 'Espacio'}</span><span className="availability-indicator">
          <i className={status.className} aria-hidden="true" />{status.label}
        </span></div>
        <h2 id={`resource-${resource.id}`}>{resource.nombre}</h2>
        <p className="resource-description">{resource.descripcion || 'Consulta los detalles y horarios de este espacio.'}</p>
        <ul className="resource-meta">
          <li><MapPin size={16} aria-hidden="true" /><span>{resource.ubicacion}</span></li>
          <li><Users size={16} aria-hidden="true" /><span>Capacidad para {resource.capacidad} personas</span></li>
          <li><CalendarClock size={16} aria-hidden="true" /><span>Horario de 07:00 a 21:00</span></li>
        </ul>
      </div>
    </Link>
  </article>;
}
