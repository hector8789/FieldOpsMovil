import type { OrderStatus, Role } from "../generated/graphql.js";
import { badInput, forbidden, invalidTransition } from "./errors.js";

interface Transition {
  from: OrderStatus;
  to: OrderStatus;
  roles: readonly Role[];
  noteRequired: boolean;
}

const FIELD: readonly Role[] = ["ADMIN", "TECHNICIAN"];

/** Matriz de docs/transiciones.md. CANCELLED es final; a NEW y ASSIGNED se llega con assignTechnician. */
const TRANSITIONS: readonly Transition[] = [
  { from: "ASSIGNED", to: "EN_ROUTE", roles: FIELD, noteRequired: false },
  { from: "ASSIGNED", to: "IN_PROGRESS", roles: FIELD, noteRequired: false },
  { from: "EN_ROUTE", to: "IN_PROGRESS", roles: FIELD, noteRequired: false },
  { from: "IN_PROGRESS", to: "ON_HOLD", roles: FIELD, noteRequired: true },
  { from: "IN_PROGRESS", to: "COMPLETED", roles: FIELD, noteRequired: true },
  { from: "ON_HOLD", to: "IN_PROGRESS", roles: FIELD, noteRequired: false },
  { from: "COMPLETED", to: "IN_PROGRESS", roles: ["ADMIN"], noteRequired: true },
  { from: "NEW", to: "CANCELLED", roles: ["ADMIN", "CLIENT"], noteRequired: true },
  { from: "ASSIGNED", to: "CANCELLED", roles: ["ADMIN"], noteRequired: true },
  { from: "EN_ROUTE", to: "CANCELLED", roles: ["ADMIN"], noteRequired: true },
  { from: "IN_PROGRESS", to: "CANCELLED", roles: ["ADMIN"], noteRequired: true },
  { from: "ON_HOLD", to: "CANCELLED", roles: ["ADMIN"], noteRequired: true },
];

export const ALL_STATUSES: readonly OrderStatus[] = [
  "NEW",
  "ASSIGNED",
  "EN_ROUTE",
  "IN_PROGRESS",
  "ON_HOLD",
  "COMPLETED",
  "CANCELLED",
];
export const ACTIVE_STATUSES: readonly OrderStatus[] = ["NEW", "ASSIGNED", "EN_ROUTE", "IN_PROGRESS", "ON_HOLD"];
export const ASSIGNABLE_STATUSES: readonly OrderStatus[] = ["NEW", "ASSIGNED", "EN_ROUTE", "ON_HOLD"];

export function availableTransitions(from: OrderStatus, role: Role): OrderStatus[] {
  return TRANSITIONS.filter((t) => t.from === from && t.roles.includes(role)).map((t) => t.to);
}

export function assertTransition(from: OrderStatus, to: OrderStatus, role: Role, note: string | null): void {
  const transition = TRANSITIONS.find((t) => t.from === from && t.to === to);
  if (!transition) throw invalidTransition(`Una orden en ${from} no puede pasar a ${to}.`);
  if (!transition.roles.includes(role)) throw forbidden();
  if (transition.noteRequired && !note) throw badInput("note", "Escribe una nota para este cambio de estatus.");
}
