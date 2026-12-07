import type { UiSlot } from '../../utils/dates.js';
import { formatTimeRange } from '../../utils/dates.js';

const slotStatusLabel = {
  libre: 'Libre', en_revision: 'En revisión', ocupado: 'Ocupado', bloqueado: 'No disponible',
} as const;

const slotStatusClass: Record<UiSlot['status'], string> = {
  libre: 'slot-libre', en_revision: 'slot-en_revision', ocupado: 'slot-ocupado', bloqueado: 'slot-bloqueado',
};

function slotAria(slot: UiSlot, selected: boolean, past: boolean, disabled: boolean) {
  const state = past ? 'horario pasado' : disabled ? 'no disponible' : slotStatusLabel[slot.status].toLowerCase();
  return `${formatTimeRange(slot.startLabel, slot.endLabel)}, ${state}${selected ? ', seleccionado' : ''}`;
}

export function TimeSlotGrid({ slots, start, end, date, pastStart, disabled = false, onSelect, onClear }: {
  slots: UiSlot[];
  start: number | null;
  end: number | null;
  date: string;
  pastStart: (slot: UiSlot) => boolean;
  disabled?: boolean;
  onSelect: (slot: UiSlot) => void;
  onClear: () => void;
}) {
  const morning = slots.filter((slot) => slot.start < 14 * 60);
  const afternoon = slots.filter((slot) => slot.start >= 14 * 60);
  const hasSelection = start !== null && end !== null;

  function group(title: string, items: UiSlot[]) {
    return <section className="slot-group" aria-label={title}>
      <h3>{title}</h3>
      <div className="slot-grid">
        {items.map((slot) => {
          const past = pastStart(slot);
          const selectable = !disabled && slot.status === 'libre' && !past;
          const selected = hasSelection && slot.start >= start! && slot.end <= end!;
          return <button key={slot.start} type="button" className={`slot-button ${slotStatusClass[slot.status]}${selected ? ' slot-selected' : ''}`}
            disabled={!selectable} aria-pressed={selected} aria-label={slotAria(slot, selected, past, disabled || slot.status !== 'libre')}
            title={past ? 'Este horario ya pasó' : slot.status !== 'libre' ? `Horario ${slotStatusLabel[slot.status].toLowerCase()}` : undefined}
            onClick={() => onSelect(slot)}>
            <span className="slot-time">{slot.startLabel}</span>
            <span className="slot-state">{past ? 'Pasado' : slotStatusLabel[slot.status]}</span>
          </button>;
        })}
      </div>
    </section>;
  }

  return <div className="time-slot-grid" aria-label={`Horarios del ${date}`}>
    {group('Mañana', morning)}
    {group('Tarde', afternoon)}
    {hasSelection && <button type="button" className="text-button slot-clear" onClick={onClear}>Limpiar horario</button>}
  </div>;
}
