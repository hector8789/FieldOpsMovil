import { loadEnv } from "./config/env.js";
import { startServer } from "./server.js";

const server = await startServer(loadEnv());
console.log(`FieldOps API en http://localhost:${server.port}/graphql (HTTP y WebSocket)`);

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => {
    server.stop().then(
      () => process.exit(0),
      (error: unknown) => {
        console.error(error);
        process.exit(1);
      },
    );
  });
}
