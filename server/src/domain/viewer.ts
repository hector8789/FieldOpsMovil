import type { Role } from "../generated/graphql.js";

/** Quien hace la petición. Sale del token y de la base, nunca de los argumentos. */
export interface Viewer {
  id: string;
  organizationId: string;
  role: Role;
  /** Solo en usuarios CLIENT. */
  customerId: string | null;
}
