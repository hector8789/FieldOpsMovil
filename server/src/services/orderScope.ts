import { notFound } from "../domain/errors.js";
import { requireId } from "../domain/validation.js";
import type { Viewer } from "../domain/viewer.js";
import type { Prisma, ServiceOrder } from "../generated/prisma/client.js";
import type { Tx } from "../infra/prisma.js";

/** Única definición de qué órdenes ve cada rol. Toda lectura y escritura de órdenes pasa por aquí. */
export function orderScope(viewer: Viewer): Prisma.ServiceOrderWhereInput {
  const { organizationId } = viewer;
  switch (viewer.role) {
    case "ADMIN":
      return { organizationId };
    case "TECHNICIAN":
      return { organizationId, technicianId: viewer.id };
    case "CLIENT":
      // Un CLIENT sin customer no debería existir; si existe, no ve nada.
      return viewer.customerId ? { organizationId, customerId: viewer.customerId } : { id: { in: [] } };
  }
}

export async function findVisibleOrder(db: Tx, viewer: Viewer, id: string): Promise<ServiceOrder> {
  const order = await db.serviceOrder.findFirst({
    where: { AND: [{ id: requireId(id, "la orden") }, orderScope(viewer)] },
  });
  if (!order) throw notFound("la orden");
  return order;
}
