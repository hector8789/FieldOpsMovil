import DataLoader from "dataloader";
import type { Viewer } from "../domain/viewer.js";
import type { Evidence, ServiceOrderEvent } from "../generated/prisma/client.js";
import type { Db } from "../infra/prisma.js";

const MAX_EVENTS = 100;
const MAX_EVIDENCE = 30;
const CLIENT_EVENTS = ["CREATED", "ASSIGNED", "STATUS_CHANGED"] as const;

/**
 * Agrupa las lecturas de una operación en una consulta por tipo y evita el problema N+1.
 * Sin caché: una suscripción vive minutos con el mismo contexto y serviría datos viejos.
 */
export function createLoaders(db: Db, viewer: Viewer | null) {
  const isClient = viewer?.role === "CLIENT";
  return {
    organization: byId((ids) => db.organization.findMany({ where: { id: { in: ids } } })),
    user: byId((ids) => db.user.findMany({ where: { id: { in: ids } } })),
    customer: byId((ids) => db.customer.findMany({ where: { id: { in: ids } } })),
    photoUpload: byId((ids) => db.photoUpload.findMany({ where: { id: { in: ids } } })),
    evidence: byOrder<Evidence>(MAX_EVIDENCE, (ids) =>
      db.evidence.findMany({
        where: { orderId: { in: ids }, ...(isClient && { visibleToClient: true }) },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      }),
    ),
    events: byOrder<ServiceOrderEvent>(MAX_EVENTS, (ids) =>
      db.serviceOrderEvent.findMany({
        where: { orderId: { in: ids }, ...(isClient && { type: { in: [...CLIENT_EVENTS] } }) },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      }),
    ),
  };
}

export type Loaders = ReturnType<typeof createLoaders>;

function byId<T extends { id: string }>(fetch: (ids: string[]) => Promise<T[]>) {
  return new DataLoader<string, T>(
    async (ids) => {
      const rows = new Map((await fetch([...new Set(ids)])).map((row) => [row.id, row]));
      return ids.map((id) => rows.get(id) ?? new Error(`Falta la fila ${id}`));
    },
    { cache: false },
  );
}

function byOrder<T extends { orderId: string }>(limit: number, fetch: (ids: string[]) => Promise<T[]>) {
  return new DataLoader<string, T[]>(
    async (ids) => {
      const groups = Map.groupBy(await fetch([...new Set(ids)]), (row) => row.orderId);
      return ids.map((id) => (groups.get(id) ?? []).slice(0, limit));
    },
    { cache: false },
  );
}
