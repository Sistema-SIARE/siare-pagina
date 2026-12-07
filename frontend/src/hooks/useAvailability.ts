import { useQuery } from '@tanstack/react-query';
import { getAvailability, getCalendar } from '../services/resources.js';

const AVAILABILITY_STALE_TIME = 15_000;
const CALENDAR_STALE_TIME = 30_000;

export const availabilityKeys = {
  day: (id: string, fecha: string) => ['availability', id, fecha] as const,
  calendar: (id: string, from: string, to: string) => ['calendar', id, from, to] as const,
};

export function useDayAvailability(id: string, fecha: string | null, enabled = true) {
  return useQuery({
    queryKey: availabilityKeys.day(id, fecha ?? ''),
    queryFn: ({ signal }) => getAvailability(id, fecha!, signal),
    enabled: enabled && Boolean(id) && Boolean(fecha),
    staleTime: AVAILABILITY_STALE_TIME,
  });
}

export function useSpaceCalendar(id: string, from: string, to: string, enabled = true) {
  return useQuery({
    queryKey: availabilityKeys.calendar(id, from, to),
    queryFn: ({ signal }) => getCalendar(id, from, to, signal),
    enabled: enabled && Boolean(id) && Boolean(from) && Boolean(to),
    staleTime: CALENDAR_STALE_TIME,
  });
}
