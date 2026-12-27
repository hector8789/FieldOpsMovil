import { badInput } from "../domain/errors.js";
import { ACTIVE_STATUSES, ALL_STATUSES } from "../domain/orderStatus.js";
import type { Viewer } from "../domain/viewer.js";
import type { Db } from "../infra/prisma.js";

const MAX_PERIOD_MS = 366 * 86_400_000;

export class MetricsService {
  constructor(private readonly db: Db) {}

  async dashboard(viewer: Viewer, from: Date, to: Date) {
    if (from >= to) throw badInput("to", "to debe ser posterior a from.");
    if (to.getTime() - from.getTime() > MAX_PERIOD_MS) throw badInput("to", "El periodo máximo es de 366 días.");
    const { organizationId } = viewer;
    const active = { organizationId, status: { in: [...ACTIVE_STATUSES] } };

    const [groups, urgentActiveCount, overdueCount, [period]] = await Promise.all([
      this.db.serviceOrder.groupBy({ by: ["status"], where: { organizationId }, _count: { _all: true } }),
      this.db.serviceOrder.count({ where: { ...active, priority: "URGENT" } }),
      this.db.serviceOrder.count({ where: { ...active, scheduledAt: { lt: new Date() } } }),
      this.db.$queryRaw<{ completed: number; minutes: number | null }[]>`
        SELECT count(*)::int AS completed,
               (avg(extract(epoch FROM "completedAt" - "startedAt")) / 60)::float8 AS minutes
        FROM "ServiceOrder"
        WHERE "organizationId" = ${organizationId}::uuid AND status = 'COMPLETED'
          AND "completedAt" >= ${from}::timestamptz AND "completedAt" < ${to}::timestamptz`,
    ]);
    const counts = new Map(groups.map((g) => [g.status, g._count._all]));
    const countOf = (statuses: typeof ALL_STATUSES) => statuses.reduce((sum, s) => sum + (counts.get(s) ?? 0), 0);
    return {
      countsByStatus: ALL_STATUSES.map((status) => ({ status, count: counts.get(status) ?? 0 })),
      activeCount: countOf(ACTIVE_STATUSES),
      unassignedCount: countOf(["NEW"]),
      urgentActiveCount,
      overdueCount,
      completedInPeriod: period?.completed ?? 0,
      averageResolutionMinutes: period?.minutes ?? null,
    };
  }
}
