import { useEffect, useRef, useState } from 'react';
import type { Credentials } from './NewUserDialog';

/** Única ocasión para ver la contraseña inicial: el servidor solo guarda su hash. */
export const CredentialsDialog = ({ credentials, onClose }: { credentials: Credentials; onClose: () => void }) => {
  const dialog = useRef<HTMLDialogElement>(null);
  const [copied, setCopied] = useState<'yes' | 'failed' | null>(null);
  useEffect(() => dialog.current?.showModal(), []);

  const { fullName, email, password, role } = credentials;
  const copy = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(`Correo: ${email}\nContraseña: ${password}`);
      setCopied('yes');
    } catch {
      setCopied('failed');
    }
  };

  return (
    <dialog ref={dialog} onClose={onClose} aria-labelledby="credentials-title">
      <div className="credentials">
        <h2 id="credentials-title">Cuenta creada</h2>
        <p>
          Comparte estos datos con {fullName} para que entre a {role === 'ADMIN' ? 'este panel' : 'la app móvil'}.
          La contraseña no se vuelve a mostrar.
        </p>
        <dl className="facts">
          <dt>Correo</dt><dd>{email}</dd>
          <dt>Contraseña</dt><dd><code>{password}</code></dd>
        </dl>
        <p className="muted" role="status">
          {copied === 'yes' && 'Datos copiados.'}
          {copied === 'failed' && 'El navegador no permitió copiar. Selecciona los datos y cópialos a mano.'}
        </p>
        <div className="dialog-actions">
          <button type="button" className="button" onClick={() => void copy()}>Copiar datos</button>
          <button type="button" className="button button-primary" onClick={() => dialog.current?.close()}>Listo</button>
        </div>
      </div>
    </dialog>
  );
};
