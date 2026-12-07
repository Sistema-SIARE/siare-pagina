import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type { ResourceFilters } from '../types/index.js';
import { getCategories, getResource, getResources } from '../services/resources.js';

export const CATALOG_STALE_TIME = 60_000;

function filterKey(filters: ResourceFilters) {
  return {
    tipo: filters.tipo ?? null,
    categoria: filters.categoria ?? null,
    q: filters.q?.trim() ?? '',
    disponible: filters.disponible ?? null,
  };
}

export const resourceKeys = {
  categories: ['resource-categories'] as const,
  list: (filters: ResourceFilters) => ['resources', filterKey(filters)] as const,
  detail: (id: string) => ['resource', id] as const,
};

export function useCategories() {
  return useQuery({
    queryKey: resourceKeys.categories,
    queryFn: ({ signal }) => getCategories(signal),
    staleTime: CATALOG_STALE_TIME,
  });
}

export function useResources(filters: ResourceFilters) {
  return useQuery({
    queryKey: resourceKeys.list(filters),
    queryFn: ({ signal }) => getResources(filters, signal),
    staleTime: CATALOG_STALE_TIME,
    placeholderData: keepPreviousData,
  });
}

export function useResource(id: string | undefined) {
  return useQuery({
    queryKey: resourceKeys.detail(id ?? ''),
    queryFn: ({ signal }) => getResource(id!, signal),
    enabled: Boolean(id),
    staleTime: CATALOG_STALE_TIME,
  });
}
