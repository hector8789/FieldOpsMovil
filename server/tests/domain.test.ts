import { buildSchema, parse, specifiedRules, validate } from "graphql";
import { describe, expect, it } from "vitest";
import { loadEnv } from "../src/config/env.js";
import { ALL_STATUSES, assertTransition, availableTransitions } from "../src/domain/orderStatus.js";
import { allow, assertAccessDeclared, open } from "../src/graphql/access.js";
import { depthLimit } from "../src/graphql/depthLimit.js";

const codeOf = (run: () => void) => {
  try {
    run();
    return "OK";
  } catch (error) {
    return (error as { code: string }).code;
  }
};

describe("transiciones de estatus", () => {
  it("ofrece a cada rol solo lo que puede hacer", () => {
    expect(availableTransitions("ASSIGNED", "TECHNICIAN")).toEqual(["EN_ROUTE", "IN_PROGRESS"]);
    expect(availableTransitions("ASSIGNED", "ADMIN")).toEqual(["EN_ROUTE", "IN_PROGRESS", "CANCELLED"]);
    expect(availableTransitions("NEW", "CLIENT")).toEqual(["CANCELLED"]);
    expect(availableTransitions("ASSIGNED", "CLIENT")).toEqual([]);
    expect(availableTransitions("CANCELLED", "ADMIN")).toEqual([]);
  });

  it("acepta exactamente las transiciones que ofrece", () => {
    for (const role of ["ADMIN", "TECHNICIAN", "CLIENT"] as const) {
      for (const from of ALL_STATUSES) {
        for (const to of ALL_STATUSES) {
          const accepted = codeOf(() => assertTransition(from, to, role, "nota")) === "OK";
          expect(accepted, `${role} ${from} -> ${to}`).toBe(availableTransitions(from, role).includes(to));
        }
      }
    }
  });

  it("distingue transición inexistente, rol sin permiso y nota faltante", () => {
    expect(codeOf(() => assertTransition("NEW", "COMPLETED", "ADMIN", "x"))).toBe("INVALID_TRANSITION");
    expect(codeOf(() => assertTransition("COMPLETED", "IN_PROGRESS", "TECHNICIAN", "x"))).toBe("FORBIDDEN");
    expect(codeOf(() => assertTransition("IN_PROGRESS", "COMPLETED", "TECHNICIAN", null))).toBe("BAD_USER_INPUT");
  });
});

describe("protecciones de arranque", () => {
  it("rechaza una operación que no declara su acceso", () => {
    expect(() => assertAccessDeclared("Query", { a: open(() => 1), b: allow(["ADMIN"], () => 1) })).not.toThrow();
    expect(() => assertAccessDeclared("Query", { olvidada: () => 1 })).toThrow("Query.olvidada");
  });

  it("no arranca en producción con los secretos de ejemplo", () => {
    const env = {
      NODE_ENV: "production",
      DATABASE_URL: "postgresql://x",
      JWT_ACCESS_SECRET: "dev-only-cambia-este-secreto-de-acceso-0001",
      UPLOAD_SIGNING_SECRET: "s".repeat(40),
    };
    expect(() => loadEnv(env)).toThrow("secretos de ejemplo");
    expect(() => loadEnv({ ...env, JWT_ACCESS_SECRET: "a".repeat(40) })).not.toThrow();
  });

  it("limita la profundidad también a través de fragmentos", () => {
    const schema = buildSchema("type Query { a: Query b: Int }");
    const errors = (query: string) => validate(schema, parse(query), [...specifiedRules, depthLimit(3)]).length;
    expect(errors("{ a { a { b } } }")).toBe(0);
    expect(errors("{ a { a { a { b } } } }")).toBe(1);
    expect(errors("{ a { ...F } } fragment F on Query { a { a { b } } }")).toBe(1);
  });
});
