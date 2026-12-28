import { useMutation } from '@apollo/client/react';
import { lazy, Suspense, useState } from 'react';
import type { OrderPriority } from '../graphql/generated/graphql';
import { CREATE_ORDER } from '../graphql/operations';
import { useActiveCustomers } from '../hooks/useActiveCustomers';
import { errorMessage, fieldErrors } from '../lib/errors';
import { PRIORITIES, PRIORITY_LABEL } from '../lib/labels';
import { toPosition, type Position } from '../lib/mapGroups';
import { Field } from './Field';
import { FormDialog } from './FormDialog';
import { Notice } from './Notice';

const LocationPicker = lazy(() => import('./LocationPicker'));

interface Props {
  technicians: { id: string; fullName: string }[];
  onCreated: (orderId: string) => void;
  onClose: () => void;
}

export const NewOrderDialog = ({ technicians, onCreated, onClose }: Props) => {
  // La misma clave en cada reintento evita crear la orden dos veces.
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const { customers: options, error: customersError, refetch } = useActiveCustomers();
  const [create, { loading, error }] = useMutation(CREATE_ORDER);
  const [form, setForm] = useState({
    customerId: '', title: '', address: '', priority: 'MEDIUM' as OrderPriority, technicianId: '', scheduledAt: '',
  });
  /** Pin puesto a mano. Mientras sea null, vale el del cliente si no se editó su dirección. */
  const [pin, setPin] = useState<Position | null>(null);
  const set = (changes: Partial<typeof form>): void => setForm((current) => ({ ...current, ...changes }));

  const errors = fieldErrors(error);

  const suggested = options.find((c) => c.id === form.customerId)?.defaultLocation;
  const suggestedPosition = suggested?.address === form.address ? toPosition(suggested) : null;
  const position = pin ?? suggestedPosition;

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
    <FormDialog
      title="Nueva orden"
      submitLabel="Crear orden"
      busyLabel="Creando"
      busy={loading}
      error={error}
      onSubmit={submit}
      onClose={onClose}
    >
      {customersError && <Notice message={errorMessage(customersError)} onRetry={() => void refetch().catch(() => undefined)} />}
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
      <Field label="Título" required minLength={3} maxLength={140} value={form.title} error={errors.title} onChange={(title) => set({ title })} />
      <Field
        label="Dirección"
        required
        maxLength={300}
        value={form.address}
        error={errors['location.address'] ?? errors.location}
        onChange={(address) => set({ address })}
      />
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
    </FormDialog>
  );
};
