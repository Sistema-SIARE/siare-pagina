import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { addMonths, startOfMonth } from 'date-fns';
import { ArrowLeft, Building2, CalendarDays, MapPin, Users, Wrench } from 'lucide-react';
import { AvailabilityCalendar } from '../../components/calendar/AvailabilityCalendar.js';
import { AvailabilityLegend } from '../../components/calendar/AvailabilityLegend.js';
import { TimeSlotGrid } from '../../components/calendar/TimeSlotGrid.js';
import { ReservationForm } from '../../components/reservations/ReservationForm.js';
import { ErrorState, LoadingBlock } from '../../components/ui/Feedback.js';
import { useCategories, useResource } from '../../hooks/useResources.js';
import { useDayAvailability, useSpaceCalendar } from '../../hooks/useAvailability.js';
import { apiError } from '../../services/api.js';
import {
  INSTITUTIONAL_TIME_ZONE, buildSlots, calendarMonthBounds, dateKey, formatDateLong, formatTimeRange,
  institutionalNow, institutionalToday, isSlotPast, rangeIsAvailable, timeFromMinutes, type UiSlot,
} from '../../utils/dates.js';

export function SpaceDetail() {
  const { id } = useParams<{ id: string }>();
  const resourceQuery = useResource(id);
  const categories = useCategories();
  const today = useMemo(() => institutionalToday(), []);
  const now = institutionalNow();
  const nowMinute = now.minutos;
  const [month, setMonth] = useState(() => startOfMonth(today));
  const [selectedDate, setSelectedDate] = useState<Date | null>(null);
  const [start, setStart] = useState<number | null>(null);
  const [end, setEnd] = useState<number | null>(null);
  const [selectionNote, setSelectionNote] = useState<string | null>(null);

  const resource = resourceQuery.data;
  const unavailable = Boolean(resource && resource.estado !== 'disponible');
  const bounds = calendarMonthBounds(month);
  const calendar = useSpaceCalendar(id ?? '', bounds.from, bounds.to, Boolean(resource && !unavailable));
  const selectedKey = selectedDate ? dateKey(selectedDate) : null;
  const day = useDayAvailability(id ?? '', selectedKey, Boolean(resource && !unavailable && selectedKey));
  const slots = useMemo(() => day.data ? buildSlots(day.data.franjas) : [], [day.data]);
  const category = categories.data?.find((item) => item.id === resource?.id_categoria);

  function clearRange() {
    setStart(null);
    setEnd(null);
    setSelectionNote(null);
  }

  function changeMonth(next: Date) {
    setMonth(startOfMonth(next));
    if (selectedDate && (selectedDate.getMonth() !== next.getMonth() || selectedDate.getFullYear() !== next.getFullYear())) {
      setSelectedDate(null);
      clearRange();
    }
  }

  function selectDate(date: Date | null) {
    setSelectedDate(date);
    clearRange();
  }

  function selectSlot(slot: UiSlot) {
    setSelectionNote(null);
    if (start === null || end === null || slot.start < start || slot.start === start) {
      setStart(slot.start);
      setEnd(slot.end);
      return;
    }
    if (slot.start >= end) {
      if (rangeIsAvailable(slots, selectedKey ?? '', start, slot.end, today, nowMinute)) {
        setEnd(slot.end);
      } else {
        setStart(slot.start);
        setEnd(slot.end);
        setSelectionNote('El rango incluía un horario no disponible; se reinició la selección.');
      }
      return;
    }
    if (rangeIsAvailable(slots, selectedKey ?? '', start, slot.end, today, nowMinute)) {
      setEnd(slot.end);
    } else {
      setStart(slot.start);
      setEnd(slot.end);
      setSelectionNote('El rango incluía un horario no disponible; se reinició la selección.');
    }
  }

  function applyAlternative(nextStart: number, nextEnd: number) {
    setStart(nextStart);
    setEnd(nextEnd);
    setSelectionNote(`Horario alternativo aplicado: ${formatTimeRange(timeFromMinutes(nextStart), timeFromMinutes(nextEnd))}.`);
    void day.refetch();
  }

  function another() {
    clearRange();
    void day.refetch();
  }

  function retryResource() {
    void resourceQuery.refetch();
    void categories.refetch();
  }

  if (resourceQuery.isLoading) {
    return <div className="page-detail-loading"><LoadingBlock label="Cargando el espacio…" /></div>;
  }
  if (resourceQuery.isError || !resource) {
    const failure = resourceQuery.error ? apiError(resourceQuery.error) : null;
    return <ErrorState title={failure?.status === 404 ? 'El espacio no está disponible' : 'No pudimos abrir el espacio'}
      message={failure?.status === 404 ? 'Puede que ya no exista o que se haya retirado del catálogo.' : 'Revisa la conexión con la API e inténtalo de nuevo.'}
      onRetry={failure?.status === 404 ? undefined : retryResource} />;
  }
  if (resource.tipo !== 'espacio') {
    return <ErrorState title="Este recurso no es un espacio" message="Vuelve al catálogo para elegir un espacio del campus." />;
  }

  const calendarError = calendar.isError;
  const dayError = day.isError;
  const hasFreeSlots = slots.some((slot) => slot.status === 'libre');
  const selectedLabel = start !== null && end !== null
    ? formatTimeRange(timeFromMinutes(start), timeFromMinutes(end))
    : null;

  return <article className="space-detail">
    <nav className="breadcrumb" aria-label="Migas de pan">
      <Link to="/espacios"><ArrowLeft size={15} aria-hidden="true" />Espacios</Link><span aria-hidden="true">/</span><span>{resource.nombre}</span>
    </nav>

    <header className="space-hero">
      <div className="space-hero-media">
        {resource.imagen_url
          ? <img src={resource.imagen_url} alt={`Imagen de ${resource.nombre}`} />
          : <div className="resource-placeholder large" aria-hidden="true"><Building2 size={74} strokeWidth={1.2} /><span>Espacio institucional</span></div>}
      </div>
      <div className="space-hero-info">
        <p className="eyebrow">{category?.nombre ?? 'Espacio'} · {resource.ubicacion}</p>
        <h1>{resource.nombre}</h1>
        <p className="page-description">{resource.descripcion || 'Consulta la disponibilidad y solicita este espacio para tu actividad.'}</p>
        <ul className="space-facts">
          <li><MapPin size={17} aria-hidden="true" /><span>{resource.ubicacion}</span></li>
          <li><Users size={17} aria-hidden="true" /><span>Capacidad para {resource.capacidad} personas</span></li>
          <li><CalendarDays size={17} aria-hidden="true" /><span>Apartados de 07:00 a 21:00</span></li>
        </ul>
        {resource.estado === 'mantenimiento' && <div className="notice notice-maintenance" role="status">
          <Wrench size={19} aria-hidden="true" /><div><strong>Espacio en mantenimiento</strong>
            <p>La consulta está disponible, pero no se pueden enviar solicitudes mientras dure el mantenimiento.</p></div>
        </div>}
        {resource.estado === 'inactivo' && <div className="notice notice-maintenance" role="status">
          <Wrench size={19} aria-hidden="true" /><div><strong>Espacio fuera de servicio</strong>
            <p>Este espacio no está recibiendo solicitudes por el momento.</p></div>
        </div>}
      </div>
    </header>

    <div className="space-booking-layout">
      <section className="availability-panel" aria-labelledby="availability-title">
        <div className="panel-heading">
          <div><p className="eyebrow">Calendario</p><h2 id="availability-title">Disponibilidad del espacio</h2></div>
          <CalendarDays size={22} aria-hidden="true" />
        </div>
        <p className="panel-intro">Los días marcados muestran si queda algún horario libre. Elige un día para consultar las franjas.</p>
        <AvailabilityCalendar month={month} selected={selectedDate} startMonth={startOfMonth(today)}
          endMonth={addMonths(startOfMonth(today), 12)} today={today} calendar={calendar.data}
          loading={calendar.isFetching && !calendarError} maintenance={unavailable}
          onMonthChange={changeMonth} onSelect={selectDate} />
        <AvailabilityLegend kind="calendar" />
        {calendarError && <div className="notice notice-error calendar-error" role="alert">
          <div><strong>No pudimos cargar el calendario.</strong><p>Aun así puedes elegir un día y consultar sus horarios.</p></div>
          <button type="button" className="button button-secondary" onClick={() => void calendar.refetch()}>Reintentar</button>
        </div>}

        <div className="selected-day" aria-live="polite">
          <div className="selected-day-heading">
            <div>
              <h3>{selectedDate ? formatDateLong(selectedDate) : 'Elige un día'}</h3>
              <p>{selectedDate ? 'Cada bloque dura 30 minutos. Toca el bloque de inicio y luego el bloque final de tu apartado.' : 'Al elegir un día verás las franjas libres, ocupadas y en revisión.'}</p>
            </div>
            {selectedKey && <span className="timezone-note">Zona horaria: {day.data?.zona_horaria ?? INSTITUTIONAL_TIME_ZONE}</span>}
          </div>

          {!selectedDate && <div className="empty-inline"><CalendarDays size={24} aria-hidden="true" /><p>Selecciona una fecha en el calendario para comenzar.</p></div>}
          {selectedDate && day.isLoading && <LoadingBlock label="Consultando horarios…" />}
          {selectedDate && dayError && <ErrorState title="No pudimos consultar ese día" message={apiError(day.error).message}
            onRetry={() => void day.refetch()} />}
          {selectedDate && day.data && <>
            <AvailabilityLegend kind="slots" />
            {!hasFreeSlots && <div className="notice notice-maintenance" role="status">
              <div><strong>No quedan horarios libres ese día.</strong><p>Prueba con otra fecha o consulta el calendario.</p></div>
            </div>}
            <TimeSlotGrid slots={slots} start={start} end={end} date={selectedKey ?? ''}
              pastStart={(slot) => isSlotPast(selectedKey ?? '', slot.start, today, nowMinute)}
              disabled={unavailable} onSelect={selectSlot} onClear={clearRange} />
            {selectedLabel && <p className="selection-feedback" role="status">Horario seleccionado: <strong>{selectedLabel}</strong></p>}
            {selectionNote && <p className="inline-help" role="status">{selectionNote}</p>}
            <p className="timezone-note">Los horarios se muestran en la zona institucional ({day.data.zona_horaria}).</p>
          </>}
        </div>
      </section>

      <ReservationForm resource={resource} date={selectedKey} start={start} end={end} slots={slots}
        today={today} nowMinute={nowMinute} maintenance={unavailable}
        onApplyAlternative={applyAlternative} onAnother={another} onReserved={clearRange} />
    </div>
  </article>;
}
