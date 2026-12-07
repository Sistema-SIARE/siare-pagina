import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  AdminCategoryInput, AdminCreateResourceInput, AdminCreateUserInput, AdminUpdateResourceInput,
  AdminUpdateUserInput, AdminUserFilters, AuditQuery, ResourceFilters,
} from '../types/index.js';
import {
  createAdminCategory, createAdminResource, createAdminUser, deactivateAdminCategory, deactivateAdminResource,
  deactivateAdminUser, getAdminAudit, getAdminCategories, getAdminResources, getAdminStats, getAdminUsers,
  getLoansReport, getUsageReport, updateAdminCategory, updateAdminResource, updateAdminUser, uploadAdminResourceImage,
} from '../services/admin.js';
import { resourceKeys } from './useResources.js';

export const adminKeys = {
  all: ['admin'] as const,
  stats: ['admin', 'stats'] as const,
  users: (filters: AdminUserFilters) => ['admin', 'users', filters] as const,
  resources: (filters: ResourceFilters) => ['admin', 'resources', filters] as const,
  categories: ['admin', 'categories'] as const,
  usageReport: (desde: string, hasta: string) => ['admin', 'reports', 'usage', desde, hasta] as const,
  loansReport: (desde: string, hasta: string) => ['admin', 'reports', 'loans', desde, hasta] as const,
  audit: (query: AuditQuery) => ['admin', 'audit', query] as const,
};

function useAdminInvalidation() {
  const client = useQueryClient();
  return async () => {
    await Promise.all([
      client.invalidateQueries({ queryKey: adminKeys.all }),
      client.invalidateQueries({ queryKey: ['resources'] }),
      client.invalidateQueries({ queryKey: ['resource'] }),
      client.invalidateQueries({ queryKey: resourceKeys.categories }),
    ]);
  };
}

export function useAdminStats() {
  return useQuery({ queryKey: adminKeys.stats, queryFn: ({ signal }) => getAdminStats(signal), staleTime: 15_000 });
}

export function useAdminUsers(filters: AdminUserFilters) {
  return useQuery({
    queryKey: adminKeys.users(filters),
    queryFn: ({ signal }) => getAdminUsers(filters, signal),
    staleTime: 15_000,
  });
}

export function useCreateAdminUser() {
  const invalidate = useAdminInvalidation();
  return useMutation({ mutationFn: (input: AdminCreateUserInput) => createAdminUser(input), onSuccess: invalidate });
}

export function useUpdateAdminUser() {
  const invalidate = useAdminInvalidation();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: AdminUpdateUserInput }) => updateAdminUser(id, input),
    onSuccess: invalidate,
  });
}

export function useDeactivateAdminUser() {
  const invalidate = useAdminInvalidation();
  return useMutation({ mutationFn: (id: string) => deactivateAdminUser(id), onSuccess: invalidate });
}

export function useAdminResources(filters: ResourceFilters) {
  return useQuery({
    queryKey: adminKeys.resources(filters),
    queryFn: ({ signal }) => getAdminResources(filters, signal),
    staleTime: 15_000,
  });
}

export function useCreateAdminResource() {
  const invalidate = useAdminInvalidation();
  return useMutation({ mutationFn: (input: AdminCreateResourceInput) => createAdminResource(input), onSuccess: invalidate });
}

export function useUpdateAdminResource() {
  const invalidate = useAdminInvalidation();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: AdminUpdateResourceInput }) => updateAdminResource(id, input),
    onSuccess: invalidate,
  });
}

export function useDeactivateAdminResource() {
  const invalidate = useAdminInvalidation();
  return useMutation({ mutationFn: (id: string) => deactivateAdminResource(id), onSuccess: invalidate });
}

export function useUploadResourceImage() {
  const invalidate = useAdminInvalidation();
  return useMutation({
    mutationFn: ({ id, file }: { id: string; file: File }) => uploadAdminResourceImage(id, file),
    onSuccess: invalidate,
  });
}

export function useAdminCategories() {
  return useQuery({
    queryKey: adminKeys.categories,
    queryFn: ({ signal }) => getAdminCategories(signal),
    staleTime: 15_000,
  });
}

export function useCreateAdminCategory() {
  const invalidate = useAdminInvalidation();
  return useMutation({ mutationFn: (input: AdminCategoryInput) => createAdminCategory(input), onSuccess: invalidate });
}

export function useUpdateAdminCategory() {
  const invalidate = useAdminInvalidation();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: AdminCategoryInput }) => updateAdminCategory(id, input),
    onSuccess: invalidate,
  });
}

export function useDeactivateAdminCategory() {
  const invalidate = useAdminInvalidation();
  return useMutation({ mutationFn: (id: string) => deactivateAdminCategory(id), onSuccess: invalidate });
}

export function useUsageReport(desde: string, hasta: string, enabled: boolean) {
  return useQuery({
    queryKey: adminKeys.usageReport(desde, hasta),
    queryFn: ({ signal }) => getUsageReport(desde, hasta, signal),
    enabled: enabled && Boolean(desde) && Boolean(hasta),
    staleTime: 30_000,
  });
}

export function useLoansReport(desde: string, hasta: string, enabled: boolean) {
  return useQuery({
    queryKey: adminKeys.loansReport(desde, hasta),
    queryFn: ({ signal }) => getLoansReport(desde, hasta, signal),
    enabled: enabled && Boolean(desde) && Boolean(hasta),
    staleTime: 30_000,
  });
}

export function useAdminAudit(query: AuditQuery) {
  return useQuery({
    queryKey: adminKeys.audit(query),
    queryFn: ({ signal }) => getAdminAudit(query, signal),
    staleTime: 15_000,
  });
}

