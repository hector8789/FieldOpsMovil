import type { GraphQLResolveInfo } from "graphql";
import { forbidden, unauthenticated } from "../domain/errors.js";
import type { Viewer } from "../domain/viewer.js";
import type { Role } from "../generated/graphql.js";
import type { GraphQLContext } from "./context.js";

export type ViewerContext = GraphQLContext & { viewer: Viewer };
type Resolver<P, A, C, R> = (parent: P, args: A, context: C, info: GraphQLResolveInfo) => R;

const declared = new WeakSet<object>();

export const ANY_ROLE: readonly Role[] = ["ADMIN", "TECHNICIAN", "CLIENT"];
export const ADMIN: readonly Role[] = ["ADMIN"];
export const FIELD: readonly Role[] = ["ADMIN", "TECHNICIAN"];

/** Exige sesión y uno de los roles. Dentro del resolver, `context.viewer` ya no es null. */
export function allow<P, A, R>(roles: readonly Role[], resolver: Resolver<P, A, ViewerContext, R>) {
  const guarded: Resolver<P, A, GraphQLContext, R> = (parent, args, context, info) => {
    const { viewer } = context;
    if (!viewer) throw unauthenticated();
    if (!roles.includes(viewer.role)) throw forbidden();
    return resolver(parent, args, { ...context, viewer }, info);
  };
  declared.add(guarded);
  return guarded;
}

/** Operación sin sesión. Existe para que ser pública sea una decisión escrita. */
export function open<P, A, R>(resolver: Resolver<P, A, GraphQLContext, R>) {
  const wrapped: typeof resolver = (...args) => resolver(...args);
  declared.add(wrapped);
  return wrapped;
}

/** Impide arrancar si alguna operación no pasó por `allow` u `open`. */
export function assertAccessDeclared(root: string, fields: Record<string, unknown>): void {
  for (const [name, value] of Object.entries(fields)) {
    const resolver =
      typeof value === "object" && value && "subscribe" in value ? (value.subscribe as unknown) : value;
    if (typeof resolver !== "function" || !declared.has(resolver)) {
      throw new Error(`${root}.${name} no declara quién puede usarla (allow u open).`);
    }
  }
}
