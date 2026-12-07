import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { AvailabilitySlot, SlotStatus } from '../src/types/index.js';
import {
  buildSlots, calendarDayState, calendarMonthBounds, dateKey, formatDateLong, formatTimeRange,
  institutionalNow, institutionalToday, rangeIsAvailable, type UiSlot,
} from '../src/utils/dates.js';

function interval(start: string, end: string, estado: SlotStatus): AvailabilitySlot {
  return { hora_inicio: start, hora_fin: end, estado };
}

function slot(start: number, status: SlotStatus = 'libre'): UiSlot {
  return {
    start, end: start + 30, status, startLabel: `${String(start / 60).padStart(2, '0')}:00`,
    endLabel: `${String((start + 30) / 60).padStart(2, '0')}:00`,
  };
}

test('las franjas de media hora reflejan los estados de la API', () => {
  const slots = buildSlots([
    interval('07:00', '08:00', 'libre'), interval('08:00', '08:30', 'en_revision'),
    interval('08:30', '09:00', 'ocupado'), interval('09:00', '09:30', 'bloqueado'),
  ]);
  assert.equal(slots.length, 28);
  assert.deepEqual(slots.slice(0, 5).map((item) => item.status), ['libre', 'libre', 'en_revision', 'ocupado', 'bloqueado']);
  assert.equal(slots[0]?.startLabel, '07:00');
  assert.equal(slots[0]?.endLabel, '07:30');
});

test('la selección exige un rango contiguo, libre y no pasado', () => {
  const slots = Array.from({ length: 6 }, (_, index) => slot(10 * 60 + index * 30));
  const today = new Date(2026, 11, 6);
  assert.equal(rangeIsAvailable(slots, '2026-12-06', 600, 720, today, 600), true);
  assert.equal(rangeIsAvailable(slots, '2026-12-06', 600, 660, today, 600), true);
  assert.equal(rangeIsAvailable(slots, '2026-12-06', 570, 600, today, 600), false);
  assert.equal(rangeIsAvailable(slots, '2026-12-05', 600, 660, today, 600), false);
  const used = slots.map((item, index) => index === 2 ? { ...item, status: 'ocupado' as const } : item);
  assert.equal(rangeIsAvailable(used, '2026-12-06', 600, 720, today, 600), false);
  assert.equal(rangeIsAvailable(slots, '2026-12-06', 600, 730, today, 600), false);
});

test('el estado del día distingue libre, parcial y ocupado', () => {
  assert.equal(calendarDayState({ fecha: '2026-12-10', bloqueado: false, franjas: [interval('07:00', '21:00', 'libre')] }), 'libre');
  assert.equal(calendarDayState({ fecha: '2026-12-10', bloqueado: false, franjas: [
    interval('07:00', '10:00', 'libre'), interval('10:00', '11:00', 'en_revision')] }), 'parcial');
  assert.equal(calendarDayState({ fecha: '2026-12-10', bloqueado: true, franjas: [interval('07:00', '21:00', 'bloqueado')] }), 'ocupado');
  assert.equal(calendarDayState({ fecha: '2026-12-10', bloqueado: false, franjas: [] }), null);
});

test('las fechas institucionales respetan la zona de Mazatlán y el mes consultado', () => {
  const instant = new Date('2026-12-07T05:30:00.000Z');
  assert.equal(dateKey(institutionalToday(instant)), '2026-12-06');
  assert.deepEqual(institutionalNow(instant), { fecha: '2026-12-06', minutos: 22 * 60 + 30 });
  assert.deepEqual(calendarMonthBounds(new Date(2026, 11, 15)), { from: '2026-12-01', to: '2026-12-31' });
  assert.match(formatDateLong('2026-12-10'), /diciembre de 2026/);
  assert.equal(formatTimeRange('10:00', '12:00'), '10:00–12:00');
});
