import { existsSync, readFileSync } from "node:fs";
import { makeExecutableSchema } from "@graphql-tools/schema";
import { resolvers } from "../resolvers/index.js";
import { assertAccessDeclared } from "./access.js";

/** En desarrollo se lee el contrato compartido de docs/. El build deja una copia junto al código compilado. */
const candidates = ["./schema.graphql", "../../../docs/schema.graphql"].map((p) => new URL(p, import.meta.url));

export function buildSchema() {
  const file = candidates.find((url) => existsSync(url));
  if (!file) throw new Error("No se encontró docs/schema.graphql");
  for (const root of ["Query", "Mutation", "Subscription"] as const) {
    assertAccessDeclared(root, resolvers[root]);
  }
  return makeExecutableSchema({
    typeDefs: readFileSync(file, "utf8"),
    resolvers,
    // Un campo del contrato sin resolver, o al revés, falla al arrancar.
    resolverValidationOptions: { requireResolversToMatchSchema: "error" },
  });
}
