import { Link } from 'react-router-dom';
import { MapPin, Monitor, PackageCheck, Plus, Check } from 'lucide-react';
import type { Resource } from '../../types/index.js';

export function EquipmentCard({
  resource, category, inCart, onAdd,
}: {
  resource: Resource;
  category?: string;
  inCart?: boolean;
  onAdd?: (resource: Resource) => void;
}) {
  const maintenance = resource.estado === 'mantenimiento';
  const inactive = resource.estado === 'inactivo';
  const available = resource.estado === 'disponible' && resource.cantidad_disponible > 0;
  const dotClass = maintenance || inactive ? 'availability-dot maintenance'
    : available ? 'availability-dot free' : 'availability-dot busy';
  const statusLabel = maintenance ? 'En mantenimiento'
    : inactive ? 'Fuera de servicio'
    : available ? `${resource.cantidad_disponible} de ${resource.cantidad_total} disponibles ahora`
    : `0 de ${resource.cantidad_total} libres ahora (consulta fechas)`;

  return <article className="resource-card">
    <Link to={`/equipos/${resource.id}`} className="resource-card-link" aria-labelledby={`equipment-${resource.id}`}>
      <div className="resource-media">
        {resource.imagen_url
          ? <img src={resource.imagen_url} alt="" loading="lazy" />
          : <div className="resource-placeholder" aria-hidden="true"><Monitor size={54} strokeWidth={1.4} /><span>Equipo</span></div>}
        {maintenance && <span className="status-badge status-mantenimiento resource-media-badge">Mantenimiento</span>}
      </div>
      <div className="resource-card-body">
        <div className="resource-card-topline"><span>{category ?? 'Equipo'}</span><span className="availability-indicator">
          <i className={dotClass} aria-hidden="true" />{statusLabel}
        </span></div>
        <h2 id={`equipment-${resource.id}`}>{resource.nombre}</h2>
        <p className="resource-description">{resource.descripcion || 'Consulta la disponibilidad por fechas y solicita un préstamo.'}</p>
        <ul className="resource-meta">
          <li><MapPin size={16} aria-hidden="true" /><span>{resource.ubicacion}</span></li>
          <li><PackageCheck size={16} aria-hidden="true" /><span>Inventario total: {resource.cantidad_total} {resource.cantidad_total === 1 ? 'unidad' : 'unidades'}</span></li>
        </ul>
      </div>
    </Link>
    {onAdd && resource.estado === 'disponible' && <div className="equipment-card-footer">
      <button type="button" className={inCart ? 'button button-secondary' : 'button button-primary'}
        onClick={() => onAdd(resource)}>
        {inCart ? <><Check size={16} aria-hidden="true" />En tu solicitud</> : <><Plus size={16} aria-hidden="true" />Agregar a solicitud</>}
      </button>
    </div>}
  </article>;
}

