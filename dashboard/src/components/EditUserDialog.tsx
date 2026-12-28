import { useMutation } from '@apollo/client/react';
import { useState } from 'react';
import type { UserFieldsFragment } from '../graphql/generated/graphql';
import { UPDATE_USER } from '../graphql/operations';
import { fieldErrors } from '../lib/errors';
import { ROLE_LABEL } from '../lib/labels';
import { Field } from './Field';
import { FormDialog } from './FormDialog';

interface Props {
  user: UserFieldsFragment;
  /** Quien edita su propia cuenta no puede darse de baja: perdería el acceso al guardar. */
  isSelf: boolean;
  onSaved: (name: string) => void;
  onClose: () => void;
}

export const EditUserDialog = ({ user, isSelf, onSaved, onClose }: Props) => {
  const [update, { loading, error }] = useMutation(UPDATE_USER);
  const [form, setForm] = useState({ fullName: user.fullName, phone: user.phone ?? '', isActive: user.isActive });
  const set = (changes: Partial<typeof form>): void => setForm((current) => ({ ...current, ...changes }));
  const errors = fieldErrors(error);

  const submit = async (): Promise<void> => {
    const fullName = form.fullName.trim();
    try {
      await update({
        variables: {
          input: { userId: user.id, fullName, phone: form.phone.trim() || null, ...(!isSelf && { isActive: form.isActive }) },
        },
      });
      onSaved(fullName);
    } catch {
      // useMutation ya expone el error y se muestra en el formulario.
    }
  };

  return (
    <FormDialog
      title="Editar usuario"
      submitLabel="Guardar cambios"
      busyLabel="Guardando"
      busy={loading}
      error={error}
      onSubmit={submit}
      onClose={onClose}
    >
      <dl className="facts">
        <dt>Correo</dt><dd>{user.email}</dd>
        <dt>Rol</dt><dd>{ROLE_LABEL[user.role]}</dd>
        {user.customer && <><dt>Cliente</dt><dd>{user.customer.name}</dd></>}
      </dl>
      <Field label="Nombre completo" required maxLength={120} value={form.fullName} error={errors.fullName} onChange={(fullName) => set({ fullName })} />
      <Field label="Teléfono (opcional)" type="tel" maxLength={30} value={form.phone} error={errors.phone} onChange={(phone) => set({ phone })} />
      <div className="field">
        <label className="check">
          <input type="checkbox" checked={form.isActive} disabled={isSelf} onChange={(e) => set({ isActive: e.target.checked })} />
          <span>Usuario activo</span>
        </label>
        {isSelf && <p className="muted">No puedes desactivar tu propia cuenta.</p>}
        {!form.isActive && user.isActive && <p className="muted">Al guardar se cierran sus sesiones y ya no podrá entrar.</p>}
      </div>
    </FormDialog>
  );
};
