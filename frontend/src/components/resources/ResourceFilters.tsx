import { Search, SlidersHorizontal, X } from 'lucide-react';
import type { Category } from '../../types/index.js';

export interface CatalogFilterValues {
  q: string;
  categoria: string;
  capacidad: string;
}

export function ResourceFilters({ categories, values, resultCount, onChange, onClear }: {
  categories: Category[];
  values: CatalogFilterValues;
  resultCount: number;
  onChange: (patch: Partial<CatalogFilterValues>) => void;
  onClear: () => void;
}) {
  const active = Boolean(values.q || values.categoria || values.capacidad);
  return <section className="catalog-filters" aria-label="Filtros del catálogo">
    <div className="filter-heading"><SlidersHorizontal size={18} aria-hidden="true" /><h2>Filtrar espacios</h2></div>
    <div className="filter-grid">
      <div className="form-field filter-search">
        <label htmlFor="catalog-search">Buscar</label>
        <div className="input-with-icon">
          <Search size={17} aria-hidden="true" />
          <input id="catalog-search" type="search" value={values.q} placeholder="Nombre, ubicación o descripción"
            onChange={(event) => onChange({ q: event.target.value })} />
        </div>
      </div>
      <div className="form-field">
        <label htmlFor="catalog-category">Categoría</label>
        <select id="catalog-category" value={values.categoria} onChange={(event) => onChange({ categoria: event.target.value })}>
          <option value="">Todas las categorías</option>
          {categories.map((category) => <option key={category.id} value={category.id}>{category.nombre}</option>)}
        </select>
      </div>
      <div className="form-field">
        <label htmlFor="catalog-capacity">Capacidad mínima</label>
        <select id="catalog-capacity" value={values.capacidad} onChange={(event) => onChange({ capacidad: event.target.value })}>
          <option value="">Cualquier capacidad</option>
          <option value="10">10 personas o más</option>
          <option value="30">30 personas o más</option>
          <option value="100">100 personas o más</option>
        </select>
      </div>
    </div>
    <div className="filter-footer">
      <p aria-live="polite">{resultCount} {resultCount === 1 ? 'espacio encontrado' : 'espacios encontrados'}</p>
      {active && <button type="button" className="text-button" onClick={onClear}>
        <X size={15} aria-hidden="true" />Limpiar filtros
      </button>}
    </div>
  </section>;
}
