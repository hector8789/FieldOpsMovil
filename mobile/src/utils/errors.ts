import { CombinedGraphQLErrors, ServerError, ServerParseError } from '@apollo/client/errors';

export type AppErrorCode =
  | 'UNAUTHENTICATED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'BAD_USER_INPUT'
  | 'VERSION_CONFLICT'
  | 'INVALID_TRANSITION'
  | 'CONFLICT'
  | 'RATE_LIMITED'
  | 'INTERNAL_SERVER_ERROR'
  | 'NETWORK';

const MESSAGES: Record<AppErrorCode, string> = {
  UNAUTHENTICATED: 'Tu sesión terminó. Vuelve a iniciar sesión.',
  FORBIDDEN: 'Tu cuenta no tiene permiso para hacer esto.',
  NOT_FOUND: 'Esta orden ya no existe o ya no tienes acceso a ella.',
  BAD_USER_INPUT: 'Revisa los datos e intenta de nuevo.',
  VERSION_CONFLICT: 'La orden cambió mientras la veías. Ya la actualizamos: revísala e intenta de nuevo.',
  INVALID_TRANSITION: 'La orden ya no puede pasar a ese estatus. Ya la actualizamos.',
  CONFLICT: 'Los datos chocan con algo que ya existe.',
  RATE_LIMITED: 'Demasiados intentos. Espera un momento.',
  INTERNAL_SERVER_ERROR: 'El servidor tuvo un problema. Intenta de nuevo.',
  NETWORK: 'No hay conexión con el servidor. Revisa tu señal e intenta de nuevo.',
};

function isAppErrorCode(code: unknown): code is AppErrorCode {
  return typeof code === 'string' && code in MESSAGES;
}

export function getErrorCode(error: unknown): AppErrorCode {
  if (CombinedGraphQLErrors.is(error)) {
    const code = error.errors[0]?.extensions?.code;
    return isAppErrorCode(code) ? code : 'INTERNAL_SERVER_ERROR';
  }
  if (ServerError.is(error)) {
    if (error.statusCode === 401) return 'UNAUTHENTICATED';
    if (error.statusCode === 429) return 'RATE_LIMITED';
    return 'INTERNAL_SERVER_ERROR';
  }
  if (ServerParseError.is(error)) return 'INTERNAL_SERVER_ERROR';
  return 'NETWORK';
}

/** Mensaje para la persona. El único punto de la app donde un error se vuelve texto. */
export function getErrorMessage(error: unknown): string {
  const code = getErrorCode(error);
  if (code === 'BAD_USER_INPUT' && CombinedGraphQLErrors.is(error)) {
    const fields = error.errors[0]?.extensions?.fields;
    const first: unknown = Array.isArray(fields) ? fields[0]?.message : undefined;
    if (typeof first === 'string') return first;
  }
  return MESSAGES[code];
}

/** Fallos que se pueden resolver solos si se repite la petición. */
export function isTransientError(error: unknown): boolean {
  if (CombinedGraphQLErrors.is(error) || ServerParseError.is(error)) return false;
  if (ServerError.is(error)) return error.statusCode >= 500;
  return true;
}
