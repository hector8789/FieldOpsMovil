import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { makeExecutableSchema } from "@graphql-tools/schema";
import { resolvers } from "../resolvers/index.js";
import { assertAccessDeclared } from "./access.js";

/** En desarrollo se lee el contrato compartido de docs/. El build deja una copia junto al código compilado. */
function readContract(): string {
  const candidates = ["./schema.graphql", "../../../docs/schema.graphql"].map((p) =>
    path.join(import.meta.dirname, p),
  );
  const file = candidates.find((p) => existsSync(p));
  if (!file) throw new Error("No se encontró docs/schema.graphql");
  return readFileSync(file, "utf8");
}

export function buildSchema(typeDefs = readContract()) {
  for (const root of ["Query", "Mutation", "Subscription"] as const) {
    assertAccessDeclared(root, resolvers[root]);
  }
  return makeExecutableSchema({
    typeDefs,
    resolvers,
    // Un campo del contrato sin resolver, o al revés, falla al arrancar.
    resolverValidationOptions: { requireResolversToMatchSchema: "error" },
  });
}
