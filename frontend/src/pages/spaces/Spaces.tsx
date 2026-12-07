import { useMemo, useState } from 'react';
import { useQueries } from '@tanstack/react-query';
import { Building2, CalendarDays } from 'lucide-react';
import { ResourceFilters, type CatalogFilterValues } from '../../components/resources/ResourceFilters.js';
import { ResourceCard } from '../../components/resources/ResourceCard.js';
import { EmptyState, ErrorState, LoadingCards } from '../../components/ui/Feedback.js';
import { useCategories, useResources } from '../../hooks/useResources.js';
import { useDebouncedValue } from '../../hooks/useDebouncedValue.js';
import { availabilityKeys } from '../../hooks/useAvailability.js';
import { getAvailability } from '../../services/resources.js';
import { calendarDayState, dateKey, institutionalToday } from '../../utils/dates.js';

const emptyFilters: CatalogFilterValues = { q: '', categoria: '', capacidad: '' };

export function Spaces() {
  const [filters, setFilters] = useState<CatalogFilterValues>(emptyFilters);
  const debouncedSearch = useDebouncedValue(filters.q);
  const today = useMemo(() => institutionalToday(), []);
  const todayKey = dateKey(today);
  const categories = useCategories();
  const resources = useResources({
    tipo: 'espacio', categoria: filters.categoria || undefined, q: debouncedSearch.trim() || undefined,
  });

  const minimumCapacity = Number(filters.capacidad) || 0;
  const visible = useMemo(() => (resources.data ?? []).filter((resource) => resource.capacidad >= minimumCapacity),
    [resources.data, minimumCapacity]);
  const availability = useQueries({
    queries: visible.map((resource) => ({
      queryKey: availabilityKeys.day(resource.id, todayKey),
      queryFn: ({ signal }: { signal: AbortSignal }) => getAvailability(resource.id, todayKey, signal),
      enabled: resource.estado === 'disponible',
      staleTime: 60_000,
    })),
  });
  const categoryNames = useMemo(() => new Map((categories.data ?? []).map((category) => [category.id, category.nombre])),
    [categories.data]);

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
        <h1>Espacios del campus</h1>
        <p className="page-description">Consulta la disponibilidad, conoce cada lugar y solicita el apartado que necesitas.</p>
      </div>
      <time className="today" dateTime={todayKey}><CalendarDays size={18} aria-hidden="true" />
        {new Intl.DateTimeFormat('es-MX', { dateStyle: 'long', timeZone: 'America/Mazatlan' }).format(new Date())}
      </time>
    </div>

    <ResourceFilters categories={(categories.data ?? []).filter((category) => category.tipo === 'espacio' && category.activo)}
      values={filters} resultCount={visible.length} onChange={update} onClear={clear} />
    {categories.isError && <p className="inline-help">No pudimos cargar los nombres de las categorías; los filtros de búsqueda siguen disponibles.</p>}

    {resources.isLoading && <LoadingCards />}
    {resources.isError && !resources.data && <ErrorState
      title="No pudimos cargar los espacios"
      message="Revisa que la API esté disponible e inténtalo de nuevo."
      onRetry={retry}
    />}
    {resources.data && visible.length === 0 && <EmptyState icon={Building2} title="No hay espacios con esos filtros"
      action={<button type="button" className="button button-secondary" onClick={clear}>Limpiar filtros</button>}>
      Prueba con otra categoría, una capacidad menor o una búsqueda distinta.
    </EmptyState>}
    {resources.isFetching && resources.data && <div className="catalog-status" aria-live="polite">Actualizando resultados…</div>}
    {resources.data && visible.length > 0 && <>
      <div className="resource-grid">
        {visible.map((resource, index) => {
          const day = availability[index]?.data;
          return <ResourceCard key={resource.id} resource={resource} category={categoryNames.get(resource.id_categoria)}
            availability={resource.estado === 'mantenimiento' ? null : day ? calendarDayState(day) : null}
            availabilityLoading={resource.estado === 'disponible' && Boolean(availability[index]?.isFetching)} />;
        })}
      </div>
    </>}
    {resources.isError && resources.data && <ErrorState
      title="No se pudieron actualizar los espacios"
      message="Se muestran los últimos resultados disponibles."
      onRetry={retry}
    />}
  </>;
}
