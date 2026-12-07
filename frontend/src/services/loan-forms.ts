import type { CreateLoanInput, LoanItem } from '../types/index.js';
import { institutionalInstantIso } from '../utils/dates.js';

export interface LoanFormValues {
  fechaSalida: string;
  horaSalida: string;
  fechaDevolucion: string;
  horaDevolucion: string;
  motivo: string;
}

export interface LoanFormErrors {
  salida?: string;
  devolucion?: string;
  motivo?: string;
  items?: string;
}

export interface LoanItemDraft {
  id_recurso: string;
  nombre: string;
  cantidad: number;
  maxCantidad?: number;
}

export function validateLoanForm(
  values: LoanFormValues,
  items: readonly LoanItemDraft[],
  nowMs = Date.now(),
): { errors: LoanFormErrors; salidaIso: string | null; devolucionIso: string | null } {
  const errors: LoanFormErrors = {};
  const salidaIso = institutionalInstantIso(values.fechaSalida, values.horaSalida);
  const devolucionIso = institutionalInstantIso(values.fechaDevolucion, values.horaDevolucion);

  if (!salidaIso) {
    errors.salida = 'Indica una fecha y hora de salida válidas.';
  } else if (Date.parse(salidaIso) < Math.floor(nowMs / 60_000) * 60_000) {
    errors.salida = 'La fecha y hora de salida no pueden estar en el pasado.';
  }

  if (!devolucionIso) {
    errors.devolucion = 'Indica una fecha y hora de devolución válidas.';
  } else if (Date.parse(devolucionIso) <= nowMs) {
    errors.devolucion = 'La devolución esperada debe ser futura.';
  } else if (salidaIso && Date.parse(devolucionIso) <= Date.parse(salidaIso)) {
    errors.devolucion = 'La devolución debe ser posterior a la salida.';
  }

  const motivo = values.motivo.trim();
  if (motivo.length < 5) errors.motivo = 'Describe el motivo con al menos 5 caracteres.';
  else if (motivo.length > 300) errors.motivo = 'El motivo no debe superar 300 caracteres.';

  if (items.length === 0) {
    errors.items = 'Agrega al menos un equipo a la solicitud.';
  } else if (items.length > 50) {
    errors.items = 'Puedes incluir como máximo 50 equipos por solicitud.';
  } else {
    const seen = new Set<string>();
    for (const item of items) {
      if (seen.has(item.id_recurso)) {
        errors.items = 'No repitas un equipo en la misma solicitud.';
        break;
      }
      seen.add(item.id_recurso);
      if (!Number.isInteger(item.cantidad) || item.cantidad < 1) {
        errors.items = `Indica una cantidad válida para ${item.nombre}.`;
        break;
      }
      if (item.maxCantidad !== undefined && item.cantidad > item.maxCantidad) {
        errors.items = `Solo hay ${item.maxCantidad} unidades proyectadas para ${item.nombre}.`;
        break;
      }
    }
  }

  return { errors, salidaIso, devolucionIso };
}

export function loanInput(
  salidaIso: string,
  devolucionIso: string,
  motivo: string,
  items: readonly LoanItem[],
): CreateLoanInput {
  return {
    fecha_salida: salidaIso,
    fecha_devolucion_esperada: devolucionIso,
    motivo: motivo.trim(),
    items: items.map((item) => ({ id_recurso: item.id_recurso, cantidad: item.cantidad })),
  };
}

export function loanServerFieldErrors(details: Record<string, unknown>): LoanFormErrors {
  const errors: LoanFormErrors = {};
  if (Array.isArray(details.fields)) {
    for (const value of details.fields) {
      if (!value || typeof value !== 'object' || Array.isArray(value)) continue;
      const item = value as Record<string, unknown>;
      if (typeof item.field !== 'string' || typeof item.message !== 'string') continue;
      const message = item.message.slice(0, 300);
      if (item.field === 'motivo') errors.motivo ??= message;
      else if (item.field === 'fecha_salida') errors.salida ??= message;
      else if (item.field === 'fecha_devolucion_esperada') errors.devolucion ??= message;
      else if (item.field.startsWith('items')) errors.items ??= message;
    }
  }
  if (typeof details.cantidad_disponible === 'number' && typeof details.cantidad_solicitada === 'number') {
    errors.items ??= `Solo quedan ${details.cantidad_disponible} unidades disponibles en ese intervalo.`;
  }
  return errors;
}

