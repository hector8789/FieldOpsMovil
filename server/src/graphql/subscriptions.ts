import { GraphQLError, type GraphQLSchema, specifiedRules, validate } from "graphql";
import type { ServerOptions } from "graphql-ws";
import type { Db } from "../infra/prisma.js";
import type { Services } from "../services/index.js";
import { buildContext } from "./context.js";
import { depthLimit } from "./depthLimit.js";
import { formatError } from "./formatError.js";

/** 4403 y no 4401: graphql-ws reintenta con 4403, y así la app reconecta con un token nuevo. */
const WS_FORBIDDEN = 4403;
export const MAX_WS_MESSAGE_BYTES = 256 * 1024;

const MAX_DEPTH = 8;
export const validationRules = [depthLimit(MAX_DEPTH)];

type Params = Record<string, unknown>;
interface Extra {
  socket: { close(code: number, reason: string): unknown };
}

const wsToken = (params: Readonly<Params> | undefined) =>
  typeof params?.accessToken === "string" ? params.accessToken : null;

/** Reglas del WebSocket, iguales en Node y en Cloudflare. */
export function subscriptionOptions<E extends object>({
  schema,
  services,
  db,
  ip,
}: {
  schema: GraphQLSchema;
  services: Services;
  db: Db;
  ip: (extra: E) => string;
}): ServerOptions<Params, E & Extra> {
  const expiryTimers = new WeakMap<object, NodeJS.Timeout>();
  return {
    schema,
    validate: (target, document) => validate(target, document, [...specifiedRules, ...validationRules]),
    onConnect: async ({ connectionParams, extra }) => {
      const token = wsToken(connectionParams);
      if (!token) return false;
      try {
        const { expiresAt } = await services.auth.authenticate(token);
        // La conexión no dura más que el token con el que se abrió.
        const timer = setTimeout(() => extra.socket.close(WS_FORBIDDEN, "Forbidden"), expiresAt.getTime() - Date.now());
        expiryTimers.set(extra.socket, timer);
        return true;
      } catch {
        return false;
      }
    },
    onClose: ({ extra }) => clearTimeout(expiryTimers.get(extra.socket)),
    context: ({ connectionParams, extra }) =>
      buildContext(services, db, { token: wsToken(connectionParams), ip: ip(extra) }),
    onError: (_ctx, _id, _payload, errors) =>
      errors.map((e) => formatError(e instanceof GraphQLError ? e.toJSON() : e, e)),
    onNext: (_ctx, _id, _payload, _args, { data, errors }) =>
      errors && {
        ...(data !== undefined && { data }),
        errors: errors.map((e) => formatError(e instanceof GraphQLError ? e.toJSON() : e, e)),
      },
  };
}
