import { useId, type InputHTMLAttributes } from 'react';

interface Props extends Omit<InputHTMLAttributes<HTMLInputElement>, 'onChange'> {
  label: string;
  error?: string | undefined;
  onChange: (value: string) => void;
}

/** Campo de texto con su mensaje de validación. */
export const Field = ({ label, error, onChange, ...input }: Props) => {
  const errorId = useId();
  return (
    <div className="field">
      <label>
        <span>{label}</span>
        <input
          {...input}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          onChange={(e) => onChange(e.target.value)}
        />
      </label>
      {error && <p id={errorId} className="field-error">{error}</p>}
    </div>
  );
};
