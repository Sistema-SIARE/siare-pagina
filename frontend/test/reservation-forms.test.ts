import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  parseAlternatives, reservationInput, serverFieldErrors, validateReservationForm,
} from '../src/services/reservation-forms.js';
import { buildSlots } from '../src/utils/dates.js';

const slots = buildSlots([{ hora_inicio: '07:00', hora_fin: '21:00', estado: 'libre' }]);
const base = {
  date: '2026-12-10', start: 600, end: 720, capacity: 20, slots,
  today: new Date(2026, 11, 6), nowMinute: 0,
};

test('la validación de la reserva cubre fecha, rango, motivo y asistentes', () => {
  assert.deepEqual(validateReservationForm({ motivo: 'Presentación de proyectos', asistentes: '10' }, base), {});
  assert.match(validateReservationForm({ motivo: 'Presentación', asistentes: '10' }, { ...base, date: null }).horario!, /Elige un día/);
  assert.match(validateReservationForm({ motivo: 'Presentación', asistentes: '10' }, { ...base, start: 720, end: 600 }).horario!, /posterior/);
  assert.match(validateReservationForm({ motivo: 'Hola', asistentes: '10' }, base).motivo!, /5 caracteres/);
  assert.match(validateReservationForm({ motivo: 'Presentación', asistentes: '21' }, base).asistentes!, /capacidad máxima/);
  assert.match(validateReservationForm({ motivo: 'Presentación', asistentes: '' }, base).asistentes!, /cuántos asistentes/);
  assert.match(validateReservationForm({ motivo: 'Presentación', asistentes: '10' }, { ...base, date: '2026-12-05' }).horario!, /hoy en adelante/);
});

test('la validación rechaza rangos con franjas ocupadas', () => {
  const used = slots.map((item) => item.start === 660 ? { ...item, status: 'ocupado' as const } : item);
  const errors = validateReservationForm({ motivo: 'Presentación de proyectos', asistentes: '10' }, { ...base, slots: used });
  assert.match(errors.horario!, /ya no está disponible/);
});

test('el formulario construye el contrato del backend y limpia el motivo', () => {
  assert.deepEqual(reservationInput({ motivo: '  Presentación de proyectos  ', asistentes: '10' }, 'resource-id', '2026-12-10', 600, 720), {
    id_recurso: 'resource-id', fecha: '2026-12-10', hora_inicio: '10:00', hora_fin: '12:00',
    motivo: 'Presentación de proyectos', asistentes_estimados: 10,
  });
});

test('las alternativas del conflicto se validan y se limita su cantidad', () => {
  const alternatives = parseAlternatives({
    alternativas: [
      { hora_inicio: '08:00', hora_fin: '10:00' },
      { hora_inicio: '12:00', hora_fin: '14:00' },
      { hora_inicio: '14:00', hora_fin: '16:00' },
      { hora_inicio: '16:00', hora_fin: '18:00' },
      { hora_inicio: '18:00', hora_fin: '17:00' },
      { hora_inicio: '06:00', hora_fin: '08:00' },
      { hora_inicio: '20:00', hora_fin: '22:00' },
    ],
  });
  assert.deepEqual(alternatives, [
    { hora_inicio: '08:00', hora_fin: '10:00' },
    { hora_inicio: '12:00', hora_fin: '14:00' },
    { hora_inicio: '14:00', hora_fin: '16:00' },
  ]);
  assert.deepEqual(parseAlternatives({ alternativas: 'no es un arreglo' }), []);
});

test('los errores de campos del backend se muestran en el campo correspondiente', () => {
  const errors = serverFieldErrors({
    fields: [
      { field: 'motivo', message: 'Describe mejor el motivo.' },
      { field: 'asistentes_estimados', message: 'La cantidad no es válida.' },
      { field: 'hora_fin', message: 'La hora de fin debe ser posterior.' },
    ],
  });
  assert.equal(errors.motivo, 'Describe mejor el motivo.');
  assert.equal(errors.asistentes, 'La cantidad no es válida.');
  assert.equal(errors.horario, 'La hora de fin debe ser posterior.');
});
