import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it } from "vitest";
import { isDemoAccount } from "../src/demo/seedDemo.js";
import { createPrisma } from "../src/infra/createPrisma.js";
import { UserService } from "../src/services/users.js";
import { testEnv } from "./env.js";

const db = createPrisma(testEnv.DATABASE_URL);
let organizationId: string;
beforeAll(async () => {
  organizationId = (await db.organization.create({ data: { name: "Demo", timezone: "America/Mexico_City" } })).id;
});
afterAll(() => db.$disconnect());

it("en la demo no se dan de baja las cuentas compartidas, pero sí las que crean los visitantes", async () => {
  const add = (email: string) =>
    db.user.create({ data: { organizationId, role: "ADMIN", fullName: "Admin", email, passwordHash: "x" } });
  const shared = await add(`${randomUUID()}@demo.fieldops.dev`);
  const visitor = await add(`${randomUUID()}@test.dev`);
  const users = new UserService(db, async () => "x", isDemoAccount);
  const viewer = { id: visitor.id, organizationId, role: "ADMIN" as const, customerId: null };

  await expect(users.update(viewer, { userId: shared.id, isActive: false })).rejects.toThrow("cuentas de la demo");
  expect((await users.update({ ...viewer, id: shared.id }, { userId: visitor.id, isActive: false })).isActive).toBe(false);
});
