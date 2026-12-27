import type { Viewer } from "../domain/viewer.js";
import type { Db } from "../infra/prisma.js";
import type { Services } from "../services/index.js";
import { createLoaders, type Loaders } from "./loaders.js";

export interface GraphQLContext {
  /** Null si no hay token o no es válido. Las operaciones protegidas responden UNAUTHENTICATED. */
  viewer: Viewer | null;
  ip: string;
  services: Services;
  loaders: Loaders;
}

export const bearer = (header: unknown): string | null =>
  typeof header === "string" ? (/^Bearer\s+(\S+)$/i.exec(header)?.[1] ?? null) : null;

export async function buildContext(
  services: Services,
  db: Db,
  request: { token: string | null; ip: string },
): Promise<GraphQLContext> {
  let viewer: Viewer | null = null;
  if (request.token) {
    try {
      ({ viewer } = await services.auth.authenticate(request.token));
    } catch (error) {
      // Un token vencido no debe impedir login ni refreshSession.
      if (!(error instanceof Error) || error.name !== "DomainError") throw error;
    }
  }
  return { viewer, ip: request.ip, services, loaders: createLoaders(db, viewer) };
}
