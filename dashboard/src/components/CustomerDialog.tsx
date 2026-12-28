import { useMutation } from '@apollo/client/react';
import { lazy, Suspense, useState } from 'react';
import type { CustomerFieldsFragment } from '../graphql/generated/graphql';
import { CREATE_CUSTOMER, UPDATE_CUSTOMER } from '../graphql/operations';
import { fieldErrors } from '../lib/errors';
import { toPosition, type Position } from '../lib/mapGroups';
import { Field } from './Field';
import { FormDialog } from './FormDialog';

const LocationPicker = lazy(() => import('./LocationPicker'));

interface Props {
  /** Null para dar de alta uno nuevo. */
  customer: CustomerFieldsFragment | null;
  onSaved: (name: string) => void;
  onClose: () => void;
}

export const CustomerDialog = ({ customer, onSaved, onClose }: Props) => {
  const [create, creating] = useMutation(CREATE_CUSTOMER);
  const [update, updating] = useMutation(UPDATE_CUSTOMER);
  const [form, setForm] = useState({
    name: customer?.name ?? '',
    contactName: customer?.contactName ?? '',
    email: customer?.email ?? '',
    phone: customer?.phone ?? '',
    address: customer?.defaultLocation?.address ?? '',
    isActive: customer?.isActive ?? true,
  });
  /** Pin puesto a mano. Mientras sea null, vale el guardado si no se editó la dirección. */
  const [pin, setPin] = useState<Position | null>(null);
  const set = (changes: Partial<typeof form>): void => setForm((current) => ({ ...current, ...changes }));

  const address = form.address.trim();
  const saved = customer?.defaultLocation;
  const savedPosition = toPosition(saved);
  const position = pin ?? (saved?.address === address ? savedPosition : null);
  const error = creating.error ?? updating.error;
  const errors = fieldErrors(error);

  const submit = async (): Promise<void> => {
    const input = {
      name: form.name.trim(),
      contactName: form.contactName.trim() || null,
      email: form.email.trim() || null,
      phone: form.phone.trim() || null,
      defaultLocation: address
        ? { address, ...(position && { latitude: position[0], longitude: position[1] }) }
        : null,
    };
    try {
      if (customer) await update({ variables: { input: { customerId: customer.id, isActive: form.isActive, ...input } } });
      else await create({ variables: { input } });
      onSaved(input.name);
    } catch {
      // useMutation ya expone el error y se muestra en el formulario.
    }
  };

  return (
    <FormDialog
      title={customer ? 'Editar cliente' : 'Nuevo cliente'}
      submitLabel={customer ? 'Guardar cambios' : 'Crear cliente'}
      busyLabel="Guardando"
      busy={creating.loading || updating.loading}
      error={error}
      onSubmit={submit}
      onClose={onClose}
    >
      <Field label="Nombre" required maxLength={160} value={form.name} error={errors.name} onChange={(name) => set({ name })} />
      <Field label="Persona de contacto (opcional)" maxLength={120} value={form.contactName} error={errors.contactName} onChange={(contactName) => set({ contactName })} />
      <div className="fields">
        <Field label="Correo (opcional)" type="email" maxLength={254} value={form.email} error={errors.email} onChange={(email) => set({ email })} />
        <Field label="Teléfono (opcional)" type="tel" maxLength={30} value={form.phone} error={errors.phone} onChange={(phone) => set({ phone })} />
      </div>
      <Field
        label="Dirección habitual (opcional)"
        maxLength={300}
        value={form.address}
        error={errors['defaultLocation.address'] ?? errors.defaultLocation}
        onChange={(next) => set({ address: next })}
      />
      {address && (
        <Suspense fallback={<div className="map map-small map-loading muted">Cargando mapa</div>}>
          <LocationPicker position={position} near={savedPosition} onChange={setPin} />
        </Suspense>
      )}
      {customer && (
        <div className="field">
          <label className="check">
            <input type="checkbox" checked={form.isActive} onChange={(e) => set({ isActive: e.target.checked })} />
            <span>Cliente activo</span>
          </label>
          {!form.isActive && <p className="muted">No se podrán crear órdenes nuevas para este cliente. Las que ya existen siguen su curso.</p>}
        </div>
      )}
    </FormDialog>
  );
};
