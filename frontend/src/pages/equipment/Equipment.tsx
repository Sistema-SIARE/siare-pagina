import { useMemo, useState } from 'react';
import { Monitor, PackagePlus } from 'lucide-react';
import { ResourceFilters, type CatalogFilterValues } from '../../components/resources/ResourceFilters.js';
import { EquipmentCard } from '../../components/resources/EquipmentCard.js';
import { LoanForm } from '../../components/loans/LoanForm.js';
import { EmptyState, ErrorState, LoadingCards } from '../../components/ui/Feedback.js';
import { useLoanCart } from '../../context/LoanCartContext.js';
import { useDebouncedValue } from '../../hooks/useDebouncedValue.js';
import { useCategories, useResources } from '../../hooks/useResources.js';

const emptyFilters: CatalogFilterValues = { q: '', categoria: '', capacidad: '', disponible: '' };

export function Equipment() {
  const [filters, setFilters] = useState<CatalogFilterValues>(emptyFilters);
  const [showRequestPanel, setShowRequestPanel] = useState(false);
  const debouncedSearch = useDebouncedValue(filters.q);
  const categories = useCategories();
  const disponible = filters.disponible === 'true' ? true : filters.disponible === 'false' ? false : undefined;
  const resources = useResources({
    tipo: 'equipo',
    categoria: filters.categoria || undefined,
    q: debouncedSearch.trim() || undefined,
    disponible,
  });
  const cart = useLoanCart();

  const visible = resources.data ?? [];
  const categoryNames = useMemo(() => new Map((categories.data ?? []).map((category) => [category.id, category.nombre])),
    [categories.data]);
  const cartIds = useMemo(() => new Set(cart.items.map((item) => item.id_recurso)), [cart.items]);

  function update(patch: Partial<CatalogFilterValues>) {
    setFilters((current) => ({ ...current, ...patch }));
  }

  function clear() {
    setFilters(emptyFilters);
  }

  function retry() {
    void categories.refetch();
    void resources.refetch();
  }

  return <>
    <div className="page-heading">
      <div>
        <p className="eyebrow">Catálogo institucional</p>
        <h1>Equipos del campus</h1>
        <p className="page-description">Consulta las existencias disponibles, verifica fechas y solicita el préstamo de uno o varios equipos.</p>
      </div>
      {cart.items.length > 0 && <button type="button" className="button button-primary"
        onClick={() => setShowRequestPanel((current) => !current)}>
        <PackagePlus size={18} aria-hidden="true" />
        {showRequestPanel ? 'Ocultar solicitud' : `Revisar solicitud (${cart.items.length})`}
      </button>}
    </div>

    {showRequestPanel && cart.items.length > 0 && <div className="equipment-cart-panel">
      <LoanForm
        items={cart.items.map((item) => ({
          id_recurso: item.id_recurso,
          nombre: item.nombre,
          cantidad: item.cantidad,
          maxCantidad: item.cantidad_total,
        }))}
        onSetQuantity={cart.setQuantity}
        onRemoveItem={cart.removeItem}
        onSuccess={() => { cart.clear(); }}
      />
    </div>}

    <ResourceFilters
      mode="equipo"
      categories={(categories.data ?? []).filter((category) => category.tipo === 'equipo' && category.activo)}
      values={filters}
      resultCount={visible.length}
      onChange={update}
      onClear={clear}
    />
    {categories.isError && <p className="inline-help">No pudimos cargar los nombres de las categorías; la búsqueda sigue disponible.</p>}

    {resources.isLoading && <LoadingCards />}
    {resources.isError && !resources.data && <ErrorState
      title="No pudimos cargar los equipos"
      message="Revisa que la API esté disponible e inténtalo de nuevo."
      onRetry={retry}
    />}
    {resources.data && visible.length === 0 && <EmptyState icon={Monitor} title="No hay equipos con esos filtros"
      action={<button type="button" className="button button-secondary" onClick={clear}>Limpiar filtros</button>}>
      Prueba con otra categoría o cambia el filtro de disponibilidad.
    </EmptyState>}
    {resources.isFetching && resources.data && <div className="catalog-status" aria-live="polite">Actualizando resultados…</div>}
    {resources.data && visible.length > 0 && <div className="resource-grid">
      {visible.map((resource) => <EquipmentCard
        key={resource.id}
        resource={resource}
        category={categoryNames.get(resource.id_categoria)}
        inCart={cartIds.has(resource.id)}
        onAdd={(selected) => {
          if (cartIds.has(selected.id)) {
            setShowRequestPanel(true);
          } else {
            cart.addItem(selected);
            setShowRequestPanel(true);
          }
        }}
      />)}
    </div>}
    {resources.isError && resources.data && <ErrorState
      title="No se pudieron actualizar los equipos"
      message="Se muestran los últimos resultados disponibles."
      onRetry={retry}
    />}
  </>;
}

