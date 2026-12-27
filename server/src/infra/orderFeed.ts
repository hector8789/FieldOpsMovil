import { PubSub } from "graphql-subscriptions";
import type { OrderEventType } from "../generated/graphql.js";
import type { ServiceOrderEvent } from "../generated/prisma/client.js";

/** Aviso interno de un cambio. Se publica después de confirmar la transacción. */
export interface OrderChange {
  organizationId: string;
  orderId: string;
  customerId: string;
  technicianId: string | null;
  /** Técnico antes del cambio: si perdió la orden, debe enterarse. */
  previousTechnicianId: string | null;
  type: OrderEventType;
  event: ServiceOrderEvent;
  /** Falso solo en EVIDENCE_ADDED con evidencia interna: no se entrega a CLIENT. */
  visibleToClient: boolean;
}

/** PubSub en memoria: sirve para una instancia. Con varias hace falta Redis u otro bus. */
export class OrderFeed {
  private readonly pubsub = new PubSub();

  publish = (change: OrderChange) => this.pubsub.publish(this.topic(change.organizationId), change);
  listen = (organizationId: string) => this.pubsub.asyncIterableIterator<OrderChange>(this.topic(organizationId));

  private topic = (organizationId: string) => `orders:${organizationId}`;
}
