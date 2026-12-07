import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  AdjustInventoryInput, AgentReservationFilters, AuthorizeLoanInput, LoanStatus, ReservationStatus, ReturnLoanInput,
} from '../types/index.js';
import {
  adjustAgentInventory, authorizeAgentLoan, cancelAgentLoan, changeAgentReservationStatus, deliverAgentLoan,
  getAgentInventory, getAgentLoans, getAgentReservations, rejectAgentLoan, returnAgentLoan,
} from '../services/agent.js';
import { reservationKeys } from './useReservations.js';
import { loanKeys } from './useLoans.js';

export const agentKeys = {
  all: ['agent'] as const,
  reservations: (filters: AgentReservationFilters) => ['agent', 'reservations', filters] as const,
  loans: (estado: LoanStatus | '') => ['agent', 'loans', estado] as const,
  inventory: ['agent', 'inventory'] as const,
};

function useAgentInvalidation() {
  const client = useQueryClient();
  return async () => {
    await Promise.all([
      client.invalidateQueries({ queryKey: agentKeys.all }),
      client.invalidateQueries({ queryKey: reservationKeys.all }),
      client.invalidateQueries({ queryKey: loanKeys.all }),
      client.invalidateQueries({ queryKey: ['availability'] }),
      client.invalidateQueries({ queryKey: ['calendar'] }),
      client.invalidateQueries({ queryKey: ['equipment-availability'] }),
      client.invalidateQueries({ queryKey: ['resources'] }),
    ]);
  };
}

export function useAgentReservations(filters: AgentReservationFilters) {
  return useQuery({
    queryKey: agentKeys.reservations(filters),
    queryFn: ({ signal }) => getAgentReservations(filters, signal),
    staleTime: 10_000,
  });
}

export function useChangeReservationStatus() {
  const invalidate = useAgentInvalidation();
  return useMutation({
    mutationFn: ({ id, estado, motivo_rechazo }: {
      id: string;
      estado: Exclude<ReservationStatus, 'pendiente' | 'cancelada'>;
      motivo_rechazo?: string;
    }) => changeAgentReservationStatus(id, { estado, ...(motivo_rechazo ? { motivo_rechazo } : {}) }),
    onSuccess: invalidate,
  });
}

export function useAgentLoans(estado: LoanStatus | '' = '') {
  return useQuery({
    queryKey: agentKeys.loans(estado),
    queryFn: ({ signal }) => getAgentLoans(estado, signal),
    staleTime: 10_000,
  });
}

export function useAuthorizeLoan() {
  const invalidate = useAgentInvalidation();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: AuthorizeLoanInput }) => authorizeAgentLoan(id, input),
    onSuccess: invalidate,
  });
}

export function useRejectLoan() {
  const invalidate = useAgentInvalidation();
  return useMutation({
    mutationFn: ({ id, motivo_rechazo }: { id: string; motivo_rechazo: string }) => rejectAgentLoan(id, motivo_rechazo),
    onSuccess: invalidate,
  });
}

export function useDeliverLoan() {
  const invalidate = useAgentInvalidation();
  return useMutation({
    mutationFn: (id: string) => deliverAgentLoan(id),
    onSuccess: invalidate,
  });
}

export function useCancelAuthorizedLoan() {
  const invalidate = useAgentInvalidation();
  return useMutation({
    mutationFn: (id: string) => cancelAgentLoan(id),
    onSuccess: invalidate,
  });
}

export function useReturnLoan() {
  const invalidate = useAgentInvalidation();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: ReturnLoanInput }) => returnAgentLoan(id, input),
    onSuccess: invalidate,
  });
}

export function useAgentInventory() {
  return useQuery({
    queryKey: agentKeys.inventory,
    queryFn: ({ signal }) => getAgentInventory(signal),
    staleTime: 10_000,
  });
}

export function useAdjustInventory() {
  const invalidate = useAgentInvalidation();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: AdjustInventoryInput }) => adjustAgentInventory(id, input),
    onSuccess: invalidate,
  });
}

