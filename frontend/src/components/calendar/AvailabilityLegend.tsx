const legends = {
  calendar: [
    { className: 'legend-swatch legend-free', label: 'Día libre' },
    { className: 'legend-swatch legend-partial', label: 'Con horarios libres' },
    { className: 'legend-swatch legend-busy', label: 'Sin horarios libres' },
  ],
  slots: [
    { className: 'legend-swatch legend-free', label: 'Libre' },
    { className: 'legend-swatch legend-review', label: 'En revisión' },
    { className: 'legend-swatch legend-busy', label: 'Ocupado' },
    { className: 'legend-swatch legend-blocked', label: 'No disponible' },
  ],
};

export function AvailabilityLegend({ kind = 'slots' }: { kind?: keyof typeof legends }) {
  return <ul className="availability-legend" aria-label="Leyenda de disponibilidad">
    {legends[kind].map((item) => <li key={item.label}>
      <span className={item.className} aria-hidden="true" />{item.label}
    </li>)}
  </ul>;
}
