import { useEffect, useId, useRef, type ReactNode } from 'react';
import { errorMessage, fieldErrors } from '../lib/errors';
import { Notice } from './Notice';

interface Props {
  title: string;
  submitLabel: string;
  busyLabel: string;
  busy: boolean;
  error: Error | undefined;
  onSubmit: () => Promise<void>;
  onClose: () => void;
  children: ReactNode;
}

/** Formulario en un diálogo modal. Los errores de cada campo los muestra `Field`. */
export const FormDialog = ({ title, submitLabel, busyLabel, busy, error, onSubmit, onClose, children }: Props) => {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => dialog.current?.showModal(), []);
  const hasFieldErrors = Object.keys(fieldErrors(error)).length > 0;

  return (
    <dialog ref={dialog} onClose={onClose} aria-labelledby={titleId}>
      <form onSubmit={(e) => { e.preventDefault(); void onSubmit(); }}>
        <h2 id={titleId}>{title}</h2>
        {error && <Notice message={hasFieldErrors ? 'Revisa los campos marcados.' : errorMessage(error)} />}
        {children}
        <div className="dialog-actions">
          <button type="button" className="button" onClick={() => dialog.current?.close()}>Cancelar</button>
          <button type="submit" className="button button-primary" disabled={busy}>{busy ? busyLabel : submitLabel}</button>
        </div>
      </form>
    </dialog>
  );
};
