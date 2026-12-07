import { useEffect, useState, type FormEvent } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { CalendarCheck2, CheckCircle2, Clock3, LoaderCircle, LogIn, Users } from 'lucide-react';
import type { ReservationAlternative, ReservationFormErrors } from '../../services/reservation-forms.js';
import {
  parseAlternatives, reservationInput, serverFieldErrors, validateReservationForm,
} from '../../services/reservation-forms.js';
import { apiError } from '../../services/api.js';
import { useAuth } from '../../context/AuthContext.js';
import { useCreateReservation } from '../../hooks/useReservations.js';
import type { Resource, ReservationView } from '../../types/index.js';
import { formatDateLong, formatDateShort, formatTimeRange, minutesFromTime, timeFromMinutes, type UiSlot } from '../../utils/dates.js';
import { ReservationStatusBadge } from './ReservationStatusBadge.js';

export function ReservationForm({ resource, date, start, end, slots, today, nowMinute, maintenance,
  onApplyAlternative, onAnother, onReserved }: {
  resource: Resource;
  date: string | null;
  start: number | null;
  end: number | null;
  slots: UiSlot[];
  today: Date;
  nowMinute: number;
  maintenance: boolean;
  onApplyAlternative: (start: number, end: number) => void;
  onAnother: () => void;
  onReserved: () => void;
}) {
  const { status, message, revalidate } = useAuth();
  const location = useLocation();
  const create = useCreateReservation();
  const [motivo, setMotivo] = useState('');
  const [asistentes, setAsistentes] = useState('0');
  const [errors, setErrors] = useState<ReservationFormErrors>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [alternatives, setAlternatives] = useState<ReservationAlternative[]>([]);
  const [created, setCreated] = useState<ReservationView | null>(null);

  const authenticated = status === 'authenticated';
  const busy = create.isPending;
  const fieldsDisabled = maintenance || !authenticated || busy;

  useEffect(() => {
    setErrors((current) => ({ ...current, horario: undefined }));
    setServerError(null);
    setAlternatives([]);
    create.reset();
    // create.reset es estable; solo cambia la selección.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [date, start, end]);

  function resetForAnother() {
    setCreated(null);
    setMotivo('');
    setAsistentes('0');
    setErrors({});
    setServerError(null);
    setAlternatives([]);
    create.reset();
    onAnother();
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setServerError(null);
    setAlternatives([]);
    const local = validateReservationForm({ motivo, asistentes }, {
      date, start, end, capacity: resource.capacidad, slots, today, nowMinute,
    });
    setErrors(local);
    if (Object.keys(local).length || !date || start === null || end === null) return;
    try {
      const reservation = await create.mutateAsync(reservationInput({ motivo, asistentes }, resource.id, date, start, end));
      setCreated(reservation);
      setMotivo('');
      setAsistentes('0');
      setErrors({});
      onReserved();
    } catch (error) {
      const failure = apiError(error);
      setErrors(serverFieldErrors(failure.details));
      if (failure.code === 'CONFLICTO_HORARIO') {
        setAlternatives(parseAlternatives(failure.details));
        setServerError('Ese horario ya está ocupado. Elige una de las alternativas o cambia tu selección.');
      } else if (failure.code === 'CAPACIDAD_EXCEDIDA') {
        setErrors({ asistentes: failure.message });
      } else if (failure.code === 'HORARIO_PASADO') {
        setErrors({ horario: failure.message });
      } else {
        setServerError(failure.message);
      }
    }
  }

  if (created) {
    return <section className="reservation-success" role="status" aria-live="polite">
      <span className="success-icon" aria-hidden="true"><CheckCircle2 size={34} /></span>
      <p className="eyebrow">Solicitud registrada</p>
      <h2>Tu apartado quedó pendiente</h2>
      <p>El encargado de área revisará tu solicitud. Puedes consultar su estado en “Mis reservas”.</p>
      <dl className="reservation-summary">
        <div><dt>Espacio</dt><dd>{resource.nombre}</dd></div>
        <div><dt>Fecha</dt><dd>{formatDateLong(created.fecha)}</dd></div>
        <div><dt>Horario</dt><dd>{formatTimeRange(created.hora_inicio, created.hora_fin)}</dd></div>
        <div><dt>Estado</dt><dd><ReservationStatusBadge status={created.estado} /></dd></div>
      </dl>
      <div className="success-actions">
        <Link className="button button-primary" to={`/account/reservations/${created.id}`}>Ver mi solicitud</Link>
        <button type="button" className="button button-secondary" onClick={resetForAnother}>Solicitar otro horario</button>
      </div>
    </section>;
  }

  const summaryDate = date ? formatDateLong(date) : null;
  const summaryRange = start !== null && end !== null ? formatTimeRange(timeFromMinutes(start), timeFromMinutes(end)) : null;

  return <section className="reservation-panel" aria-labelledby="reservation-form-title">
    <div className="panel-heading">
      <div><p className="eyebrow">Solicitud de apartado</p><h2 id="reservation-form-title">Reserva este espacio</h2></div>
      <Clock3 size={22} aria-hidden="true" />
    </div>

    {maintenance && <div className="notice notice-maintenance" role="status">
      Este espacio está en mantenimiento y no acepta solicitudes por ahora.
    </div>}

    {status === 'anonymous' && <div className="notice notice-info">
      <LogIn size={19} aria-hidden="true" />
      <div><strong>Necesitas una cuenta institucional.</strong><p>Consulta el calendario y elige tu horario; después inicia sesión para enviar la solicitud.</p>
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
      <fieldset disabled={fieldsDisabled}>
        <legend className="sr-only">Datos de la solicitud</legend>
        <div className={`selection-summary${summaryDate && summaryRange ? ' selection-complete' : ''}`}>
          <CalendarCheck2 size={19} aria-hidden="true" />
          <div>
            <strong>{summaryDate ?? 'Elige un día en el calendario'}</strong>
            <span>{summaryRange ? summaryRange : 'Después selecciona un horario disponible'}</span>
          </div>
        </div>
        {errors.horario && <p className="field-error" role="alert">{errors.horario}</p>}

        <div className="form-field">
          <label htmlFor="reservation-reason">Motivo de la actividad</label>
          <textarea id="reservation-reason" name="motivo" rows={4} value={motivo} maxLength={300}
            aria-invalid={Boolean(errors.motivo)} aria-describedby={`reservation-reason-help${errors.motivo ? ' reservation-reason-error' : ''}`}
            placeholder="Describe brevemente la actividad, el evento o la clase."
            onChange={(event) => setMotivo(event.target.value)} />
          <div className="field-support">
            <p id="reservation-reason-help" className="field-hint">Entre 5 y 300 caracteres.</p>
            <span>{motivo.length}/300</span>
          </div>
          {errors.motivo && <p id="reservation-reason-error" className="field-error" role="alert">{errors.motivo}</p>}
        </div>

        <div className="form-field">
          <label htmlFor="reservation-attendees">Asistentes estimados</label>
          <div className="input-with-icon"><Users size={17} aria-hidden="true" />
            <input id="reservation-attendees" name="asistentes" type="number" min={0} max={resource.capacidad} step={1}
              value={asistentes} aria-invalid={Boolean(errors.asistentes)}
              aria-describedby={`reservation-attendees-hint${errors.asistentes ? ' reservation-attendees-error' : ''}`}
              onChange={(event) => setAsistentes(event.target.value)} />
          </div>
          <p id="reservation-attendees-hint" className="field-hint">Capacidad máxima: {resource.capacidad} personas.</p>
          {errors.asistentes && <p id="reservation-attendees-error" className="field-error" role="alert">{errors.asistentes}</p>}
        </div>

        {serverError && <div className="notice notice-error" role="alert">
          <div><strong>{serverError}</strong>
            {alternatives.length > 0 && <div className="conflict-alternatives">
              <p>Horarios alternativos disponibles:</p>
              <div>
                {alternatives.map((item) => <button key={item.hora_inicio} type="button" className="button button-secondary"
                  onClick={() => {
                    onApplyAlternative(minutesFromTime(item.hora_inicio), minutesFromTime(item.hora_fin));
                    setServerError(null); setAlternatives([]);
                  }}>{formatTimeRange(item.hora_inicio, item.hora_fin)}</button>)}
              </div>
            </div>}
          </div>
        </div>}

        <button type="submit" className="button button-primary auth-submit submit-button" disabled={busy || maintenance || !authenticated}
          aria-label={date && summaryRange ? `Solicitar ${resource.nombre} el ${formatDateLong(date)}, de ${summaryRange}` : undefined}>
          {busy ? <><LoaderCircle size={18} className="spin" aria-hidden="true" />Enviando solicitud…</> : <>
            <span>Solicitar apartado</span>
            {date && summaryRange && <span className="submit-summary">{resource.nombre} · {formatDateShort(date).replace(/\s+\d{4}$/, '')} · {summaryRange}</span>}
          </>}
        </button>
        {status === 'anonymous' && <p className="submit-note">Inicia sesión para habilitar el envío.</p>}
      </fieldset>
    </form>
  </section>;
}
