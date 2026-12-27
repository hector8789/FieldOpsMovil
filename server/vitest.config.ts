import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["tests/**/*.test.ts"],
    globalSetup: "tests/globalSetup.ts",
    testTimeout: 15_000,
    hookTimeout: 30_000,
  },
  // Vite añade la condición «development» y cargaría una segunda copia de graphql,
  // distinta de la que usan Apollo y graphql-ws. Aquí se resuelve igual que en Node.
  ssr: { resolve: { conditions: ["node", "module-sync"], externalConditions: ["node", "module-sync"] } },
});
