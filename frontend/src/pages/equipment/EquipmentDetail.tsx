import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Check, MapPin, Monitor, PackageCheck, Plus, Wrench } from 'lucide-react';
import { LoanForm } from '../../components/loans/LoanForm.js';
import { ErrorState, LoadingBlock } from '../../components/ui/Feedback.js';
import { useLoanCart } from '../../context/LoanCartContext.js';
import { useEquipmentAvailability } from '../../hooks/useAvailability.js';
import { useCategories, useResource } from '../../hooks/useResources.js';
import { apiError } from '../../services/api.js';

export function EquipmentDetail() {
  const { id } = useParams<{ id: string }>();
  const resourceQuery = useResource(id);
  const categories = useCategories();
  const [range, setRange] = useState<{ desde: string; hasta: string } | undefined>();
  const [quantity, setQuantity] = useState(1);
  const availability = useEquipmentAvailability(id ?? '', range, Boolean(id));
  const cart = useLoanCart();

  function retry() {
    void resourceQuery.refetch();
    void categories.refetch();
    void availability.refetch();
  }

  if (resourceQuery.isLoading) {
    return <div className="page-detail-loading"><LoadingBlock label="Cargando el equipo…" /></div>;
  }
  if (resourceQuery.isError || !resourceQuery.data) {
    const failure = resourceQuery.error ? apiError(resourceQuery.error) : null;
    return <ErrorState
      title={failure?.status === 404 ? 'El equipo no está disponible' : 'No pudimos abrir el equipo'}
      message={failure?.status === 404 ? 'Puede que ya no exista o que se haya retirado del catálogo.' : 'Revisa la conexión con la API e inténtalo de nuevo.'}
      onRetry={failure?.status === 404 ? undefined : retry}
    />;
  }
  const resource = resourceQuery.data;
  if (resource.tipo !== 'equipo') {
    return <ErrorState title="Este recurso no es un equipo" message="Vuelve al catálogo para elegir un equipo institucional." />;
  }

  const category = categories.data?.find((item) => item.id === resource.id_categoria);
  const unavailable = resource.estado !== 'disponible';
  const summary = availability.data;
  const maxSelectable = summary?.cantidad_proyectada ?? resource.cantidad_total;
  const inCart = cart.items.some((item) => item.id_recurso === resource.id);

  return <article className="space-detail">
    <nav className="breadcrumb" aria-label="Migas de pan">
      <Link to="/equipos"><ArrowLeft size={15} aria-hidden="true" />Equipos</Link>
      <span aria-hidden="true">/</span><span>{resource.nombre}</span>
    </nav>

    <header className="space-hero">
      <div className="space-hero-media">
        {resource.imagen_url
          ? <img src={resource.imagen_url} alt={`Imagen de ${resource.nombre}`} />
          : <div className="resource-placeholder large" aria-hidden="true"><Monitor size={74} strokeWidth={1.2} /><span>Equipo institucional</span></div>}
      </div>
      <div className="space-hero-info">
        <p className="eyebrow">{category?.nombre ?? 'Equipo'} · {resource.ubicacion}</p>
        <h1>{resource.nombre}</h1>
        <p className="page-description">{resource.descripcion || 'Consulta las existencias y solicita un préstamo para tu actividad.'}</p>
        <ul className="space-facts">
          <li><MapPin size={17} aria-hidden="true" /><span>{resource.ubicacion}</span></li>
          <li><PackageCheck size={17} aria-hidden="true" /><span>{resource.cantidad_disponible} de {resource.cantidad_total} disponibles ahora</span></li>
        </ul>
        {!unavailable && <div className="equipment-cart-actions">
          <button type="button" className={inCart ? 'button button-secondary' : 'button button-secondary'}
            onClick={() => cart.addItem(resource, quantity)}>
            {inCart ? <><Check size={17} aria-hidden="true" />Agregado a solicitud múltiple</> : <><Plus size={17} aria-hidden="true" />Agregar a solicitud múltiple</>}
          </button>
          {inCart && <Link to="/equipos" className="text-button">Ver solicitud múltiple en el catálogo</Link>}
        </div>}
        {resource.estado === 'mantenimiento' && <div className="notice notice-maintenance" role="status">
          <Wrench size={19} aria-hidden="true" /><div><strong>Equipo en mantenimiento</strong>
            <p>La consulta está disponible, pero no se pueden solicitar préstamos mientras dure el mantenimiento.</p></div>
        </div>}
        {resource.estado === 'inactivo' && <div className="notice notice-maintenance" role="status">
          <Wrench size={19} aria-hidden="true" /><div><strong>Equipo fuera de servicio</strong>
            <p>Este equipo no está recibiendo solicitudes por el momento.</p></div>
        </div>}
      </div>
    </header>

    <div className="space-booking-layout">
      <section className="availability-panel" aria-labelledby="equipment-stock-title">
        <div className="panel-heading">
          <div><p className="eyebrow">Inventario</p><h2 id="equipment-stock-title">Resumen de existencias</h2></div>
          <PackageCheck size={22} aria-hidden="true" />
        </div>
        <p className="panel-intro">El cupo por horario considera solicitudes pendientes y préstamos actualmente comprometidos.</p>

        {availability.isLoading && <LoadingBlock label="Consultando existencias…" />}
        {availability.isError && <ErrorState title="No pudimos consultar el inventario" message={apiError(availability.error).message}
          onRetry={() => void availability.refetch()} />}
        {summary && <dl className="detail-list">
          <div><dt>Inventario total</dt><dd>{summary.cantidad_total}</dd></div>
          <div><dt>Disponibles físicamente ahora</dt><dd>{summary.cantidad_disponible}</dd></div>
          <div><dt>Unidades comprometidas (autorizadas o entregadas)</dt><dd>{summary.cantidad_comprometida}</dd></div>
          <div><dt>Préstamos activos que incluyen este equipo</dt><dd>{summary.prestamos_activos}</dd></div>
          {summary.cantidad_proyectada !== undefined && <div className="detail-list-wide">
            <dt>Disponibilidad proyectada en el intervalo elegido</dt>
            <dd><strong>{summary.cantidad_proyectada}</strong> {summary.cantidad_proyectada === 1 ? 'unidad libre' : 'unidades libres'}</dd>
          </div>}
        </dl>}
      </section>

      <LoanForm
        items={[{
          id_recurso: resource.id,
          nombre: resource.nombre,
          cantidad: Math.min(quantity, Math.max(1, maxSelectable)),
          maxCantidad: maxSelectable,
        }]}
        singleResourceId={resource.id}
        maintenance={unavailable}
        onSetQuantity={(_id, next) => setQuantity(Math.max(1, next))}
        onDateRangeChange={setRange}
      />
    </div>
  </article>;
}

