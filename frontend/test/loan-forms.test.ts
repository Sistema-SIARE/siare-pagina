import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loanInput, loanServerFieldErrors, validateLoanForm } from '../src/services/loan-forms.js';
import { institutionalInstantIso } from '../src/utils/dates.js';

const nowMs = Date.parse('2026-12-10T15:00:00.000Z'); // 08:00 America/Mazatlan

test('validación de préstamo exige fechas futuras ordenadas, motivo e ítems válidos', () => {
  const invalid = validateLoanForm(
    { fechaSalida: '2026-12-10', horaSalida: '07:30', fechaDevolucion: '2026-12-10', horaDevolucion: '07:00', motivo: 'abc' },
    [],
    nowMs,
  );
  assert.ok(invalid.errors.salida);
  assert.ok(invalid.errors.devolucion);
  assert.ok(invalid.errors.motivo);
  assert.ok(invalid.errors.items);

  const valid = validateLoanForm(
    { fechaSalida: '2026-12-10', horaSalida: '09:00', fechaDevolucion: '2026-12-10', horaDevolucion: '12:00', motivo: '  Exposición final de curso  ' },
    [{ id_recurso: 'eq-1', nombre: 'Proyector', cantidad: 2, maxCantidad: 3 }],
    nowMs,
  );
  assert.deepEqual(valid.errors, {});
  assert.equal(valid.salidaIso, institutionalInstantIso('2026-12-10', '09:00'));
  assert.equal(valid.salidaIso, '2026-12-10T16:00:00.000Z');
  const payload = loanInput(valid.salidaIso!, valid.devolucionIso!, '  Exposición final de curso  ', [{ id_recurso: 'eq-1', cantidad: 2 }]);
  assert.equal(payload.motivo, 'Exposición final de curso');
});

test('validación de préstamo detecta duplicados y exceso sobre disponibilidad proyectada', () => {
  const dup = validateLoanForm(
    { fechaSalida: '2026-12-10', horaSalida: '09:00', fechaDevolucion: '2026-12-10', horaDevolucion: '11:00', motivo: 'Actividad académica' },
    [
      { id_recurso: 'eq-1', nombre: 'Proyector', cantidad: 1 },
      { id_recurso: 'eq-1', nombre: 'Proyector', cantidad: 1 },
    ],
    nowMs,
  );
  assert.ok(dup.errors.items);

  const over = validateLoanForm(
    { fechaSalida: '2026-12-10', horaSalida: '09:00', fechaDevolucion: '2026-12-10', horaDevolucion: '11:00', motivo: 'Actividad académica' },
    [{ id_recurso: 'eq-1', nombre: 'Proyector', cantidad: 4, maxCantidad: 2 }],
    nowMs,
  );
  assert.match(over.errors.items ?? '', /2 unidades/);

  const mapped = loanServerFieldErrors({ cantidad_disponible: 1, cantidad_solicitada: 4 });
  assert.match(mapped.items ?? '', /1 unidades/);
});

