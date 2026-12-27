import { DomainError } from "../domain/errors.js";
import { requireId } from "../domain/validation.js";
import type { Viewer } from "../domain/viewer.js";
import type { SubscriptionServiceOrderChangedArgs } from "../generated/graphql.js";
import { allow, ANY_ROLE, type ViewerContext } from "../graphql/access.js";
import type { GraphQLContext } from "../graphql/context.js";
import type { OrderChange } from "../infra/orderFeed.js";
import type { Services } from "../services/index.js";

const CLIENT_EVENTS = new Set(["CREATED", "ASSIGNED", "STATUS_CHANGED"]);

/** Mismo alcance que orderScope, más el técnico que acaba de perder la orden. */
export function canReceive(viewer: Viewer, change: OrderChange): boolean {
  if (change.organizationId !== viewer.organizationId) return false;
  switch (viewer.role) {
    case "ADMIN":
      return true;
    case "TECHNICIAN":
      return change.technicianId === viewer.id || change.previousTechnicianId === viewer.id;
    case "CLIENT":
      return change.customerId === viewer.customerId && change.visibleToClient;
  }
}

async function* relevantChanges(
  source: AsyncIterableIterator<OrderChange>,
  viewer: Viewer,
  orderId: string | null,
  services: Services,
): AsyncGenerator<OrderChange, void, undefined> {
  for await (const change of source) {
    if (orderId && change.orderId !== orderId) continue;
    if (!canReceive(viewer, change)) continue;
    // Una baja cierra también lo que ya estaba abierto.
    if (!(await services.users.isActive(viewer.id))) return;
    yield change;
  }
}

/** Relee la orden con el alcance de quien escucha: null significa que ya no tiene acceso. */
async function visibleOrder({ services, viewer }: ViewerContext, orderId: string) {
  try {
    return await services.orders.get(viewer, orderId);
  } catch (error) {
    if (error instanceof DomainError && error.code === "NOT_FOUND") return null;
    throw error;
  }
}

export const serviceOrderChanged = {
  subscribe: allow(
    ANY_ROLE,
    async (_parent: unknown, args: SubscriptionServiceOrderChangedArgs, { services, viewer }) => {
      const orderId = args.orderId ?? null;
      // Pedir una orden ajena falla al suscribirse, en vez de quedar en silencio.
      if (orderId) await services.orders.get(viewer, requireId(orderId, "la orden"));
      return relevantChanges(services.feed.listen(viewer.organizationId), viewer, orderId, services);
    },
  ),
  resolve: async (change: OrderChange, _args: unknown, context: GraphQLContext) => {
    const { viewer } = context;
    if (!viewer) return { orderId: change.orderId, type: change.type, order: null, event: null };
    const order = await visibleOrder({ ...context, viewer }, change.orderId);
    const eventVisible = viewer.role !== "CLIENT" || CLIENT_EVENTS.has(change.type);
    return { orderId: change.orderId, type: change.type, order, event: eventVisible ? change.event : null };
  },
};
