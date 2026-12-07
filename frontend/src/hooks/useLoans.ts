import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { CreateLoanInput } from '../types/index.js';
import { cancelMyLoan, createLoan, getLoan, getMyLoans } from '../services/loans.js';

export const loanKeys = {
  all: ['loans'] as const,
  mine: ['loans', 'mine'] as const,
  detail: (id: string) => ['loans', 'detail', id] as const,
};

export function useMyLoans() {
  return useQuery({
    queryKey: loanKeys.mine,
    queryFn: ({ signal }) => getMyLoans(signal),
    staleTime: 15_000,
  });
}

export function useLoan(id: string | undefined) {
  return useQuery({
    queryKey: loanKeys.detail(id ?? ''),
    queryFn: ({ signal }) => getLoan(id!, signal),
    enabled: Boolean(id),
    staleTime: 15_000,
  });
}

function useLoanInvalidation() {
  const client = useQueryClient();
  return async () => {
    await Promise.all([
      client.invalidateQueries({ queryKey: loanKeys.all }),
      client.invalidateQueries({ queryKey: ['equipment-availability'] }),
      client.invalidateQueries({ queryKey: ['resources'] }),
    ]);
  };
}

export function useCreateLoan() {
  const invalidate = useLoanInvalidation();
  return useMutation({
    mutationFn: (input: CreateLoanInput) => createLoan(input),
    onSuccess: invalidate,
  });
}

export function useCancelMyLoan() {
  const invalidate = useLoanInvalidation();
  return useMutation({
    mutationFn: (id: string) => cancelMyLoan(id),
    onSuccess: invalidate,
  });
}

