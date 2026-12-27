import { useMutation, useQuery } from '@apollo/client/react';
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import type { OrderPriority } from '../graphql/generated/graphql';
import { CREATE_ORDER, CUSTOMERS } from '../graphql/operations';
import { errorMessage } from '../lib/errors';
import { PRIORITIES, PRIORITY_LABEL } from '../lib/labels';
import { toPosition, type Position } from '../lib/mapGroups';
import { Notice } from './Notice';

const LocationPicker = lazy(() => import('./LocationPicker'));

interface Props {
  technicians: { id: string; fullName: string }[];
  onCreated: (orderId: string) => void;
  onClose: () => void;
}

export const NewOrderDialog = ({ technicians, onCreated, onClose }: Props) => {
  const dialog = useRef<HTMLDialogElement>(null);
  // La misma clave en cada reintento evita crear la orden dos veces.
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const customers = useQuery(CUSTOMERS);
  const [create, { loading, error }] = useMutation(CREATE_ORDER);
  const [form, setForm] = useState({
    customerId: '', title: '', address: '', priority: 'MEDIUM' as OrderPriority, technicianId: '', scheduledAt: '',
  });
  /** Pin puesto a mano. Mientras sea null, vale el del cliente si no se editó su dirección. */
  const [pin, setPin] = useState<Position | null>(null);
  const set = (changes: Partial<typeof form>): void => setForm((current) => ({ ...current, ...changes }));
  const options = customers.data?.customers.edges.map((e) => e.node) ?? [];

  const suggested = options.find((c) => c.id === form.customerId)?.defaultLocation;
  const suggestedPosition = suggested?.address === form.address ? toPosition(suggested) : null;
  const position = pin ?? suggestedPosition;

  useEffect(() => dialog.current?.showModal(), []);

  const submit = async (): Promise<void> => {
    try {
      const { data } = await create({
        variables: {
          input: {
            idempotencyKey,
            customerId: form.customerId,
            title: form.title.trim(),
            priority: form.priority,
            location: {
              address: form.address.trim(),
              ...(position && { latitude: position[0], longitude: position[1] }),
            },
            ...(form.technicianId && { technicianId: form.technicianId }),
            ...(form.scheduledAt && { scheduledAt: new Date(form.scheduledAt).toISOString() }),
          },
        },
      });
      if (data) onCreated(data.createServiceOrder.id);
    } catch {
      // useMutation ya expone el error y se muestra en el formulario.
    }
  };

  return (
    <dialog ref={dialog} onClose={onClose} aria-labelledby="new-order-title">
      <form onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        <h2 id="new-order-title">Nueva orden</h2>
        {error && <Notice message={errorMessage(error)} />}
        {customers.error && <Notice message={errorMessage(customers.error)} onRetry={() => void customers.refetch()} />}
        <label>
          <span>Cliente</span>
          <select
            required
            value={form.customerId}
            onChange={(e) => {
              setPin(null);
              set({
                customerId: e.target.value,
                address: options.find((c) => c.id === e.target.value)?.defaultLocation?.address ?? form.address,
              });
            }}
          >
            <option value="">Elige un cliente</option>
            {options.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
        <label>
          <span>Título</span>
          <input required maxLength={120} value={form.title} onChange={(e) => set({ title: e.target.value })} />
        </label>
        <label>
          <span>Dirección</span>
          <input required value={form.address} onChange={(e) => set({ address: e.target.value })} />
        </label>
        <Suspense fallback={<div className="map map-small map-loading muted">Cargando mapa</div>}>
          <LocationPicker position={position} near={toPosition(suggested)} onChange={setPin} />
        </Suspense>
        <div className="fields">
          <label>
            <span>Prioridad</span>
            <select value={form.priority} onChange={(e) => set({ priority: e.target.value as OrderPriority })}>
              {PRIORITIES.map((p) => <option key={p} value={p}>{PRIORITY_LABEL[p]}</option>)}
            </select>
          </label>
          <label>
            <span>Técnico (opcional)</span>
            <select value={form.technicianId} onChange={(e) => set({ technicianId: e.target.value })}>
              <option value="">Sin asignar</option>
              {technicians.map((t) => <option key={t.id} value={t.id}>{t.fullName}</option>)}
            </select>
          </label>
        </div>
        <label>
          <span>Cita (opcional)</span>
          <input type="datetime-local" value={form.scheduledAt} onChange={(e) => set({ scheduledAt: e.target.value })} />
        </label>
        <div className="dialog-actions">
          <button type="button" className="button" onClick={() => dialog.current?.close()}>Cancelar</button>
          <button type="submit" className="button button-primary" disabled={loading}>
            {loading ? 'Creando' : 'Crear orden'}
          </button>
        </div>
      </form>
    </dialog>
  );
};
