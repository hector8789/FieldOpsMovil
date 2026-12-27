interface Props {
  message: string;
  onRetry?: () => void;
}

export const Notice = ({ message, onRetry }: Props) => (
  <div className="notice" role="alert">
    <span>{message}</span>
    {onRetry && (
      <button type="button" className="button" onClick={onRetry}>
        Reintentar
      </button>
    )}
  </div>
);
