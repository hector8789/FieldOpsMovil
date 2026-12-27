import { GraphQLError, type GraphQLFormattedError } from "graphql";
import { DomainError } from "../domain/errors.js";

/**
 * Único lugar donde un error se vuelve respuesta, por HTTP y por WebSocket.
 * Lo inesperado se registra completo en el servidor y sale sin detalles.
 */
export function formatError(formatted: GraphQLFormattedError, error: unknown): GraphQLFormattedError {
  const original = error instanceof GraphQLError && error.originalError ? error.originalError : error;
  const { message, locations, path } = formatted;
  const base = { message, ...(locations && { locations }), ...(path && { path }) };

  if (original instanceof DomainError) {
    return {
      ...base,
      message: original.message,
      extensions: { code: original.code, ...(original.fields && { fields: original.fields }) },
    };
  }
  // Errores de graphql-js y de Apollo (sintaxis, validación, variables): son del cliente y ya traen código.
  const code = formatted.extensions?.code;
  if (error instanceof GraphQLError && !error.originalError) {
    return { ...base, extensions: { code: code && code !== "INTERNAL_SERVER_ERROR" ? code : "BAD_USER_INPUT" } };
  }
  if (typeof code === "string" && code !== "INTERNAL_SERVER_ERROR") return { ...base, extensions: { code } };

  console.error("Error inesperado en", path?.join(".") ?? "la operación", original);
  return { ...base, message: "Algo salió mal. Inténtalo de nuevo.", extensions: { code: "INTERNAL_SERVER_ERROR" } };
}
