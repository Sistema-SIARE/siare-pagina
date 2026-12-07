import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { CreateReservationInput } from '../types/index.js';
import { cancelReservation, createReservation, getMyReservations, getReservation } from '../services/reservations.js';

export const reservationKeys = {
  all: ['reservations'] as const,
  mine: ['reservations', 'mine'] as const,
  detail: (id: string) => ['reservations', 'detail', id] as const,
};

export function useMyReservations() {
  return useQuery({
    queryKey: reservationKeys.mine,
    queryFn: ({ signal }) => getMyReservations(signal),
    staleTime: 15_000,
  });
}

export function useReservation(id: string | undefined) {
  return useQuery({
    queryKey: reservationKeys.detail(id ?? ''),
    queryFn: ({ signal }) => getReservation(id!, signal),
    enabled: Boolean(id),
    staleTime: 15_000,
  });
}

function useReservationInvalidation() {
  const client = useQueryClient();
  return async () => {
    await Promise.all([
      client.invalidateQueries({ queryKey: reservationKeys.all }),
      client.invalidateQueries({ queryKey: ['availability'] }),
      client.invalidateQueries({ queryKey: ['calendar'] }),
    ]);
  };
}

export function useCreateReservation() {
  const invalidate = useReservationInvalidation();
  return useMutation({
    mutationFn: (input: CreateReservationInput) => createReservation(input),
    onSuccess: invalidate,
  });
}

export function useCancelReservation() {
  const invalidate = useReservationInvalidation();
  return useMutation({
    mutationFn: (id: string) => cancelReservation(id),
    onSuccess: invalidate,
  });
}
