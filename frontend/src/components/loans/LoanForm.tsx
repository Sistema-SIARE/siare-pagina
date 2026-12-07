import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { CalendarClock, CheckCircle2, LoaderCircle, LogIn, PackagePlus, Trash2 } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.js';
import { useCreateLoan } from '../../hooks/useLoans.js';
import { useEquipmentAvailability } from '../../hooks/useAvailability.js';
import { apiError } from '../../services/api.js';
import {
  loanInput, loanServerFieldErrors, validateLoanForm, type LoanFormErrors, type LoanItemDraft,
} from '../../services/loan-forms.js';
import type { LoanView } from '../../types/index.js';
import {
  INSTITUTIONAL_TIME_ZONE, dateKey, formatTimestamp, institutionalInstantIso, institutionalToday,
} from '../../utils/dates.js';
import { LoanStatusBadge } from './LoanStatusBadge.js';

export function LoanForm({
  items,
  singleResourceId,
  maintenance = false,
  onSetQuantity,
  onRemoveItem,
  onSuccess,
  onDateRangeChange,
}: {
  items: LoanItemDraft[];
  singleResourceId?: string;
  maintenance?: boolean;
  onSetQuantity: (id: string, cantidad: number) => void;
  onRemoveItem?: (id: string) => void;
  onSuccess?: () => void;
  onDateRangeChange?: (range: { desde: string; hasta: string } | undefined) => void;
}) {
  const { status, message, revalidate } = useAuth();
  const location = useLocation();
  const create = useCreateLoan();
  const todayKey = useMemo(() => dateKey(institutionalToday()), []);

  const [fechaSalida, setFechaSalida] = useState(todayKey);
  const [horaSalida, setHoraSalida] = useState('09:00');
  const [fechaDevolucion, setFechaDevolucion] = useState(todayKey);
  const [horaDevolucion, setHoraDevolucion] = useState('17:00');
  const [motivo, setMotivo] = useState('');
  const [errors, setErrors] = useState<LoanFormErrors>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [created, setCreated] = useState<LoanView | null>(null);

  const range = useMemo(() => {
    const desde = institutionalInstantIso(fechaSalida, horaSalida);
    const hasta = institutionalInstantIso(fechaDevolucion, horaDevolucion);
    if (!desde || !hasta || Date.parse(desde) >= Date.parse(hasta)) return undefined;
    return { desde, hasta };
  }, [fechaSalida, horaSalida, fechaDevolucion, horaDevolucion]);

  useEffect(() => {
    onDateRangeChange?.(range);
  }, [range, onDateRangeChange]);

  const projected = useEquipmentAvailability(singleResourceId ?? '', range, Boolean(singleResourceId && range && !maintenance));
  const authenticated = status === 'authenticated';
  const busy = create.isPending;
  const disabled = maintenance || !authenticated || busy;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setServerError(null);
    const draftItems = items.map((item) =>
      item.id_recurso === singleResourceId && projected.data?.cantidad_proyectada !== undefined
        ? { ...item, maxCantidad: projected.data.cantidad_proyectada }
        : item,
    );
    const { errors: local, salidaIso, devolucionIso } = validateLoanForm(
      { fechaSalida, horaSalida, fechaDevolucion, horaDevolucion, motivo },
      draftItems,
    );
    setErrors(local);
    if (Object.keys(local).length || !salidaIso || !devolucionIso) return;

    try {
      const loan = await create.mutateAsync(loanInput(salidaIso, devolucionIso, motivo, draftItems));
      setCreated(loan);
      setMotivo('');
      setErrors({});
      onSuccess?.();
    } catch (error) {
      const failure = apiError(error);
      setErrors(loanServerFieldErrors(failure.details));
      setServerError(failure.message);
    }
  }

  if (created) {
    return <section className="reservation-success" role="status" aria-live="polite">
      <span className="success-icon" aria-hidden="true"><CheckCircle2 size={34} /></span>
      <p className="eyebrow">Solicitud registrada</p>
      <h2>Tu préstamo quedó pendiente</h2>
      <p>El encargado de área revisará la disponibilidad y los datos de entrega. Consulta su avance en “Mis préstamos”.</p>
      <dl className="reservation-summary">
        <div><dt>Equipos</dt><dd>{created.items.map((item) => `${item.nombre ?? item.id_recurso} (${item.cantidad})`).join(', ')}</dd></div>
        <div><dt>Salida</dt><dd>{formatTimestamp(created.fecha_salida)}</dd></div>
        <div><dt>Devolución esperada</dt><dd>{formatTimestamp(created.fecha_devolucion_esperada)}</dd></div>
        <div><dt>Estado</dt><dd><LoanStatusBadge status={created.estado} /></dd></div>
      </dl>
      <div className="success-actions">
        <Link className="button button-primary" to={`/account/loans/${created.id}`}>Ver mi préstamo</Link>
        <button type="button" className="button button-secondary" onClick={() => { setCreated(null); create.reset(); }}>
          Nueva solicitud
        </button>
      </div>
    </section>;
  }

  return <section className="reservation-panel" aria-labelledby="loan-form-title">
    <div className="panel-heading">
      <div><p className="eyebrow">Solicitud de préstamo</p><h2 id="loan-form-title">Programa tu préstamo</h2></div>
      <PackagePlus size={22} aria-hidden="true" />
    </div>

    {maintenance && <div className="notice notice-maintenance" role="status">
      Este equipo está en mantenimiento y no acepta solicitudes por ahora.
    </div>}

    {status === 'anonymous' && <div className="notice notice-info">
      <LogIn size={19} aria-hidden="true" />
      <div><strong>Necesitas una cuenta institucional.</strong>
        <p>Consulta la disponibilidad por fechas y después inicia sesión para enviar la solicitud.</p>
        <Link className="button button-primary" to="/login" state={{ from: location }}>Iniciar sesión para solicitar</Link>
      </div>
    </div>}

    {status === 'error' && <div className="notice notice-error" role="alert">
      <div><strong>No pudimos verificar tu sesión.</strong><p>{message ?? 'Revisa la conexión e inténtalo de nuevo.'}</p>
        <div className="notice-actions">
          <button type="button" className="button button-secondary" onClick={() => void revalidate()}>Reintentar</button>
          <Link className="button button-secondary" to="/login" state={{ from: location }}>Iniciar sesión</Link>
        </div>
      </div>
    </div>}

    {status === 'loading' && <p className="session-check"><LoaderCircle size={16} className="spin" aria-hidden="true" />Verificando tu sesión…</p>}

    <form noValidate className="reservation-form" aria-busy={busy} onSubmit={submit}>
      <fieldset disabled={disabled}>
        <legend className="sr-only">Datos de la solicitud de préstamo</legend>

        <div className="loan-datetime-grid">
          <div className="form-field">
            <label htmlFor="loan-start-date">Fecha de salida</label>
            <input id="loan-start-date" type="date" min={todayKey} value={fechaSalida}
              aria-invalid={Boolean(errors.salida)} onChange={(event) => setFechaSalida(event.target.value)} />
          </div>
          <div className="form-field">
            <label htmlFor="loan-start-time">Hora de salida</label>
            <input id="loan-start-time" type="time" value={horaSalida}
              aria-invalid={Boolean(errors.salida)} onChange={(event) => setHoraSalida(event.target.value)} />
          </div>
          <div className="form-field">
            <label htmlFor="loan-end-date">Fecha de devolución</label>
            <input id="loan-end-date" type="date" min={fechaSalida || todayKey} value={fechaDevolucion}
              aria-invalid={Boolean(errors.devolucion)} onChange={(event) => setFechaDevolucion(event.target.value)} />
          </div>
          <div className="form-field">
            <label htmlFor="loan-end-time">Hora de devolución</label>
            <input id="loan-end-time" type="time" value={horaDevolucion}
              aria-invalid={Boolean(errors.devolucion)} onChange={(event) => setHoraDevolucion(event.target.value)} />
          </div>
        </div>
        <p className="timezone-note"><CalendarClock size={15} aria-hidden="true" /> Horario en zona institucional ({INSTITUTIONAL_TIME_ZONE}).</p>
        {errors.salida && <p className="field-error" role="alert">{errors.salida}</p>}
        {errors.devolucion && <p className="field-error" role="alert">{errors.devolucion}</p>}

        {singleResourceId && projected.data?.cantidad_proyectada !== undefined && <div className="selection-summary selection-complete">
          <CalendarClock size={19} aria-hidden="true" />
          <div>
            <strong>{projected.data.cantidad_proyectada} {projected.data.cantidad_proyectada === 1 ? 'unidad proyectada' : 'unidades proyectadas'} en ese horario</strong>
            <span>De {projected.data.cantidad_total} en inventario ({projected.data.cantidad_disponible} libres ahora).</span>
          </div>
        </div>}

        <div className="loan-items-block">
          <div className="loan-items-heading">
            <span>Equipos incluidos ({items.length})</span>
          </div>
          {items.length === 0 ? <p className="field-hint">Agrega al menos un equipo desde el catálogo.</p> : <ul className="loan-items-list">
            {items.map((item) => {
              const limit = item.maxCantidad ?? 999;
              return <li key={item.id_recurso} className="loan-item-row">
                <div>
                  <strong>{item.nombre}</strong>
                  {item.maxCantidad !== undefined && <span>Máximo {item.maxCantidad} disponibles</span>}
                </div>
                <div className="loan-item-controls">
                  <label htmlFor={`qty-${item.id_recurso}`} className="sr-only">Cantidad de {item.nombre}</label>
                  <input id={`qty-${item.id_recurso}`} type="number" min={1} max={Math.max(1, limit)} step={1}
                    value={item.cantidad} onChange={(event) => onSetQuantity(item.id_recurso, Number(event.target.value))} />
                  {onRemoveItem && <button type="button" className="icon-button" aria-label={`Quitar ${item.nombre}`}
                    onClick={() => onRemoveItem(item.id_recurso)}><Trash2 size={17} aria-hidden="true" /></button>}
                </div>
              </li>;
            })}
          </ul>}
          {errors.items && <p className="field-error" role="alert">{errors.items}</p>}
        </div>

        <div className="form-field">
          <label htmlFor="loan-reason">Motivo del préstamo</label>
          <textarea id="loan-reason" rows={4} value={motivo} maxLength={300}
            aria-invalid={Boolean(errors.motivo)}
            aria-describedby={`loan-reason-help${errors.motivo ? ' loan-reason-error' : ''}`}
            placeholder="Describe para qué actividad o clase necesitas el equipo."
            onChange={(event) => setMotivo(event.target.value)} />
          <div className="field-support">
            <p id="loan-reason-help" className="field-hint">Entre 5 y 300 caracteres.</p>
            <span>{motivo.length}/300</span>
          </div>
          {errors.motivo && <p id="loan-reason-error" className="field-error" role="alert">{errors.motivo}</p>}
        </div>

        {serverError && <div className="notice notice-error" role="alert"><div><strong>{serverError}</strong></div></div>}

        <button type="submit" className="button button-primary auth-submit submit-button"
          disabled={disabled || items.length === 0}>
          {busy ? <><LoaderCircle size={18} className="spin" aria-hidden="true" />Enviando solicitud…</> : 'Solicitar préstamo'}
        </button>
        {status === 'anonymous' && <p className="submit-note">Inicia sesión para habilitar el envío.</p>}
      </fieldset>
    </form>
  </section>;
}

