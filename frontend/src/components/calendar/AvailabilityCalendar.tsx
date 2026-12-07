import { useMemo } from 'react';
import { DayPicker } from 'react-day-picker';
import { format } from 'date-fns';
import { es } from 'date-fns/locale';
import { LoaderCircle } from 'lucide-react';
import type { ResourceCalendar } from '../../types/index.js';
import { calendarDayState, dateFromKey } from '../../utils/dates.js';

export function AvailabilityCalendar({ month, selected, startMonth, endMonth, today, calendar, loading = false,
  maintenance = false, onMonthChange, onSelect }: {
  month: Date;
  selected: Date | null;
  startMonth: Date;
  endMonth: Date;
  today: Date;
  calendar?: ResourceCalendar;
  loading?: boolean;
  maintenance?: boolean;
  onMonthChange: (month: Date) => void;
  onSelect: (date: Date | null) => void;
}) {
  const modifiers = useMemo(() => {
    const free: Date[] = [];
    const partial: Date[] = [];
    const busy: Date[] = [];
    for (const day of calendar?.dias ?? []) {
      const state = calendarDayState(day);
      if (!state) continue;
      const value = dateFromKey(day.fecha);
      (state === 'libre' ? free : state === 'parcial' ? partial : busy).push(value);
    }
    return { dayLibre: free, dayParcial: partial, dayOcupado: busy };
  }, [calendar]);

  return <div className={`calendar-wrap${maintenance ? ' calendar-maintenance' : ''}`}>
    <DayPicker
      mode="single"
      month={month}
      onMonthChange={onMonthChange}
      selected={selected ?? undefined}
      onSelect={(date) => onSelect(date ?? null)}
      startMonth={startMonth}
      endMonth={endMonth}
      disabled={maintenance ? () => true : (date) => date < today || date > endMonth}
      modifiers={modifiers}
      modifiersClassNames={{ dayLibre: 'space-day-free', dayParcial: 'space-day-partial', dayOcupado: 'space-day-busy' }}
      locale={es}
      weekStartsOn={0}
      showOutsideDays={false}
      fixedWeeks
      labels={{
        labelDayButton: (date, dayModifiers) => {
          const labels = [format(date, 'PPPP', { locale: es })];
          if (dayModifiers.today) labels.push('hoy');
          if (dayModifiers.dayLibre) labels.push('día libre');
          if (dayModifiers.dayParcial) labels.push('con horarios libres');
          if (dayModifiers.dayOcupado) labels.push('sin horarios libres');
          if (dayModifiers.disabled) labels.push('no disponible');
          if (dayModifiers.selected) labels.push('seleccionado');
          return labels.join(', ');
        },
      }}
    />
    {loading && <div className="calendar-loading"><LoaderCircle size={18} className="spin" aria-hidden="true" />Actualizando calendario…</div>}
  </div>;
}
