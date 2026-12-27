import { copyFileSync } from "node:fs";

copyFileSync(new URL("../../docs/schema.graphql", import.meta.url), new URL("../dist/graphql/schema.graphql", import.meta.url));
