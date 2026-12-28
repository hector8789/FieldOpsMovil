import { CombinedGraphQLErrors } from '@apollo/client';

const MESSAGES: Record<string, string> = {
  FORBIDDEN: 'Tu rol no permite esta acción.',
  NOT_FOUND: 'Ya no existe o no tienes acceso.',
  VERSION_CONFLICT: 'Alguien cambió esta orden antes que tú. Ya se cargó la versión actual; revisa y repite el cambio.',
  INVALID_TRANSITION: 'La orden no puede pasar a ese estatus desde el actual.',
  RATE_LIMITED: 'Demasiados intentos. Espera un momento y vuelve a probar.',
};

export const errorCode = (error: unknown): string | undefined => {
  if (!CombinedGraphQLErrors.is(error)) return undefined;
  const code = error.errors[0]?.extensions?.code;
  return typeof code === 'string' ? code : undefined;
};

/** Mensajes de validación del servidor por campo, por ejemplo `email` o `defaultLocation.address`. */
export const fieldErrors = (error: unknown): Record<string, string> => {
  if (!CombinedGraphQLErrors.is(error)) return {};
  const fields = error.errors[0]?.extensions?.fields as { path: string; message: string }[] | undefined;
  return Object.fromEntries((fields ?? []).map(({ path, message }) => [path, message]));
};

/** Único lugar donde un error se convierte en texto para la persona. */
export const errorMessage = (error: unknown): string => {
  if (!CombinedGraphQLErrors.is(error)) {
    return 'No hay conexión con el servidor. Revisa la red y vuelve a intentar.';
  }
  const code = errorCode(error);
  return (code && MESSAGES[code]) || error.errors[0]?.message || 'Algo falló en el servidor. Vuelve a intentar.';
};
