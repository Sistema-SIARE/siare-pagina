import { useState, type FormEvent } from 'react';
import { CheckCircle2, Wrench } from 'lucide-react';
import { EmptyState, ErrorState, LoadingBlock } from '../../components/ui/Feedback.js';
import { FormDialog } from '../../components/ui/FormDialog.js';
import { useAdjustInventory, useAgentInventory } from '../../hooks/useAgent.js';
import { apiError } from '../../services/api.js';
import type { InventoryItemView, Resource } from '../../types/index.js';

const STATE_LABEL: Record<Resource['estado'], string> = {
  disponible: 'Disponible',
  mantenimiento: 'Mantenimiento',
  inactivo: 'Inactivo',
};

export function AgentInventory() {
  const query = useAgentInventory();
  const adjust = useAdjustInventory();

  const [target, setTarget] = useState<InventoryItemView | null>(null);
  const [total, setTotal] = useState('1');
  const [disponible, setDisponible] = useState('0');
  const [estado, setEstado] = useState<Resource['estado']>('disponible');
  const [formError, setFormError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  function openEdit(item: InventoryItemView) {
    setTarget(item);
    setTotal(String(item.cantidad_total));
    setDisponible(String(item.cantidad_disponible));
    setEstado(item.estado);
    setFormError(null);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!target) return;
    const nextTotal = Number(total);
    const nextAvail = Number(disponible);
    if (!Number.isInteger(nextTotal) || nextTotal < 1 || !Number.isInteger(nextAvail) || nextAvail < 0 || nextAvail > nextTotal) {
      setFormError('Indica cantidades enteras válidas (0 <= disponible <= total, total >= 1).');
      return;
    }
    setFormError(null);
    try {
      await adjust.mutateAsync({
        id: target.id,
        input: { cantidad_total: nextTotal, cantidad_disponible: nextAvail, estado },
      });
      setTarget(null);
      setFeedback(`Inventario de ${target.nombre} actualizado.`);
    } catch (error) {
      setFormError(apiError(error).message);
    }
  }

  const rows = query.data ?? [];

  return <>
    <div className="page-heading">
      <div><p className="eyebrow">Panel de área</p><h1>Inventario de equipos</h1>
        <p className="page-description">Ajusta existencias físicas, registra equipos reparados y actualiza su disponibilidad operativa.</p></div>
    </div>

    {feedback && <div className="notice notice-success" role="status">
      <CheckCircle2 size={19} aria-hidden="true" /><div><strong>{feedback}</strong></div>
      <button type="button" className="text-button" onClick={() => setFeedback(null)}>Cerrar</button>
    </div>}

    {query.isLoading && <LoadingBlock label="Cargando inventario…" />}
    {query.isError && <ErrorState title="No pudimos cargar el inventario" message={apiError(query.error).message}
      onRetry={() => void query.refetch()} />}

    {query.data && rows.length === 0 && <EmptyState icon={Wrench} title="No hay equipos en inventario">
      Los equipos creados por administración aparecerán aquí.
    </EmptyState>}

    {query.data && rows.length > 0 && <div className="table-scroll">
      <table className="data-table">
        <thead>
          <tr>
            <th>Equipo</th>
            <th>Estado</th>
            <th>Total</th>
            <th>Disponibles</th>
            <th>Comprometidas</th>
            <th>Fuera de servicio</th>
            <th>Acción</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((item) => <tr key={item.id}>
            <td><strong>{item.nombre}</strong><span>{item.ubicacion}</span></td>
            <td><span className={`status-badge status-${item.estado === 'disponible' ? 'aprobada' : item.estado}`}>{STATE_LABEL[item.estado]}</span></td>
            <td>{item.cantidad_total}</td>
            <td>{item.cantidad_disponible}</td>
            <td>{item.cantidad_comprometida}</td>
            <td>{item.cantidad_fuera_de_servicio}</td>
            <td><button type="button" className="button button-secondary" onClick={() => openEdit(item)}>Ajustar</button></td>
          </tr>)}
        </tbody>
      </table>
    </div>}

    <FormDialog open={Boolean(target)} title={target ? `Ajustar ${target.nombre}` : 'Ajustar inventario'}
      submitLabel="Guardar ajuste" busy={adjust.isPending} error={formError}
      onSubmit={(event) => void submit(event)} onClose={() => { if (!adjust.isPending) setTarget(null); }}>
      <div className="loan-datetime-grid">
        <div className="form-field">
          <label htmlFor="inv-total">Cantidad total</label>
          <input id="inv-total" type="number" min={1} step={1} value={total} onChange={(event) => setTotal(event.target.value)} />
        </div>
        <div className="form-field">
          <label htmlFor="inv-avail">Cantidad disponible</label>
          <input id="inv-avail" type="number" min={0} step={1} value={disponible} onChange={(event) => setDisponible(event.target.value)} />
        </div>
      </div>
      <div className="form-field">
        <label htmlFor="inv-state">Estado operativo</label>
        <select id="inv-state" value={estado} onChange={(event) => setEstado(event.target.value as Resource['estado'])}>
          <option value="disponible">Disponible</option>
          <option value="mantenimiento">En mantenimiento</option>
          <option value="inactivo">Inactivo</option>
        </select>
      </div>
    </FormDialog>
  </>;
}

