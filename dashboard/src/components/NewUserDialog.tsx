import { useMutation } from '@apollo/client/react';
import { useState } from 'react';
import type { Role } from '../graphql/generated/graphql';
import { CREATE_USER } from '../graphql/operations';
import { useActiveCustomers } from '../hooks/useActiveCustomers';
import { errorMessage, fieldErrors } from '../lib/errors';
import { ROLE_LABEL, ROLES } from '../lib/labels';
import { generatePassword } from '../lib/password';
import { Field } from './Field';
import { FormDialog } from './FormDialog';
import { Notice } from './Notice';

export interface Credentials {
  fullName: string;
  email: string;
  password: string;
  role: Role;
}
interface Props {
  onCreated: (credentials: Credentials) => void;
  onClose: () => void;
}

const ROLE_HINT: Record<Role, string> = {
  TECHNICIAN: 'Entra a la app móvil y ve solo las órdenes que tiene asignadas.',
  CLIENT: 'Entra a la app móvil y ve solo las órdenes de su empresa.',
  ADMIN: 'Entra a este panel y puede verlo y cambiarlo todo.',
};

export const NewUserDialog = ({ onCreated, onClose }: Props) => {
  const [create, { loading, error }] = useMutation(CREATE_USER);
  const [form, setForm] = useState({
    fullName: '', email: '', phone: '', role: 'TECHNICIAN' as Role, customerId: '', password: generatePassword(),
  });
  const set = (changes: Partial<typeof form>): void => setForm((current) => ({ ...current, ...changes }));
  const isClient = form.role === 'CLIENT';
  const { customers, error: customersError, refetch } = useActiveCustomers({ skip: !isClient });
  const errors = fieldErrors(error);

  const submit = async (): Promise<void> => {
    try {
      const { data } = await create({
        variables: {
          input: {
            fullName: form.fullName.trim(),
            email: form.email.trim(),
            phone: form.phone.trim() || null,
            role: form.role,
            ...(isClient && { customerId: form.customerId }),
            initialPassword: form.password,
          },
        },
      });
      if (!data) return;
      const { fullName, email, role } = data.createUser;
      onCreated({ fullName, email: email ?? form.email.trim(), role, password: form.password });
    } catch {
      // useMutation ya expone el error y se muestra en el formulario.
    }
  };

  return (
    <FormDialog
      title="Nuevo usuario"
      submitLabel="Crear usuario"
      busyLabel="Creando"
      busy={loading}
      error={error}
      onSubmit={submit}
      onClose={onClose}
    >
      <Field label="Nombre completo" required maxLength={120} autoComplete="off" value={form.fullName} error={errors.fullName} onChange={(fullName) => set({ fullName })} />
      <div className="fields">
        <Field label="Correo" type="email" required maxLength={254} autoComplete="off" value={form.email} error={errors.email} onChange={(email) => set({ email })} />
        <Field label="Teléfono (opcional)" type="tel" maxLength={30} autoComplete="off" value={form.phone} error={errors.phone} onChange={(phone) => set({ phone })} />
      </div>
      <div className="field">
        <label>
          <span>Rol</span>
          <select value={form.role} onChange={(e) => set({ role: e.target.value as Role })}>
            {ROLES.map((role) => <option key={role} value={role}>{ROLE_LABEL[role]}</option>)}
          </select>
        </label>
        <p className="muted">{ROLE_HINT[form.role]} El rol no se puede cambiar después.</p>
      </div>
      {isClient && customersError && <Notice message={errorMessage(customersError)} onRetry={() => void refetch().catch(() => undefined)} />}
      {isClient && (
        <label>
          <span>Cliente al que pertenece</span>
          <select required value={form.customerId} onChange={(e) => set({ customerId: e.target.value })}>
            <option value="">Elige un cliente</option>
            {customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
      )}
      <div className="with-button">
        <Field
          label="Contraseña inicial (mínimo 10 caracteres)"
          required
          minLength={10}
          maxLength={72}
          autoComplete="off"
          spellCheck={false}
          value={form.password}
          error={errors.initialPassword}
          onChange={(password) => set({ password })}
        />
        <button type="button" className="button" onClick={() => set({ password: generatePassword() })}>Generar otra</button>
      </div>
    </FormDialog>
  );
};
