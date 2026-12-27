import type { ErrorCode } from "../generated/graphql.js";

export interface FieldError {
  path: string;
  message: string;
}

/** Error de negocio. Los servicios lo lanzan y la capa GraphQL lo traduce a `extensions.code`. */
export class DomainError extends Error {
  constructor(
    readonly code: Exclude<ErrorCode, "INTERNAL_SERVER_ERROR">,
    message: string,
    readonly fields?: FieldError[],
  ) {
    super(message);
    this.name = "DomainError";
  }
}

export const unauthenticated = (message = "Inicia sesión para continuar.") =>
  new DomainError("UNAUTHENTICATED", message);
export const forbidden = (message = "Tu rol no permite esta operación.") => new DomainError("FORBIDDEN", message);
export const notFound = (what: string) => new DomainError("NOT_FOUND", `No encontramos ${what}.`);
export const conflict = (message: string) => new DomainError("CONFLICT", message);
export const badInput = (path: string, message: string) =>
  new DomainError("BAD_USER_INPUT", message, [{ path, message }]);
export const versionConflict = () =>
  new DomainError("VERSION_CONFLICT", "La orden cambió mientras la editabas. Recárgala e inténtalo de nuevo.");
export const invalidTransition = (message: string) => new DomainError("INVALID_TRANSITION", message);
