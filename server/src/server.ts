import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { ApolloServerPluginDrainHttpServer } from "@apollo/server/plugin/drainHttpServer";
import { useServer } from "graphql-ws/use/ws";
import { WebSocketServer } from "ws";
import { createApp } from "./app.js";
import type { Env } from "./config/env.js";
import { buildSchema } from "./graphql/schema.js";
import { MAX_WS_MESSAGE_BYTES, subscriptionOptions } from "./graphql/subscriptions.js";
import { LocalPhotoStorage } from "./infra/localPhotoStorage.js";
import { createPrisma } from "./infra/createPrisma.js";
import type { RateLimiter } from "./infra/rateLimiter.js";
import { S3PhotoStorage } from "./infra/s3PhotoStorage.js";
import { createServices } from "./services/index.js";

/** Servidor de Node. En Cloudflare el arranque es otro (worker/index.ts), con la misma aplicación. */
export async function startServer(env: Env, overrides: { limiter?: RateLimiter } = {}) {
  const db = createPrisma(env.DATABASE_URL);
  await db.$queryRaw`SELECT 1`;
  const storage = env.s3
    ? await S3PhotoStorage.connect(env.s3)
    : new LocalPhotoStorage(env.STORAGE_LOCAL_DIR, env.PUBLIC_URL, env.UPLOAD_SIGNING_SECRET);
  const services = createServices(env, db, storage, overrides.limiter);
  const schema = buildSchema();

  const httpServer = createServer();
  const wsServer = new WebSocketServer({ server: httpServer, path: "/graphql", maxPayload: MAX_WS_MESSAGE_BYTES });
  const wsCleanup = useServer(
    subscriptionOptions({
      schema,
      services,
      db,
      ip: ({ request }: { request: { socket: { remoteAddress?: string | undefined } } }) =>
        request.socket.remoteAddress ?? "",
    }),
    wsServer,
  );
  const { app, apollo } = await createApp({
    env,
    db,
    storage,
    services,
    schema,
    plugins: [
      ApolloServerPluginDrainHttpServer({ httpServer }),
      { serverWillStart: async () => ({ drainServer: async () => void (await wsCleanup.dispose()) }) },
    ],
  });
  httpServer.on("request", app);

  await new Promise<void>((resolve, reject) => {
    httpServer.once("error", reject);
    httpServer.listen(env.PORT, resolve);
  });
  const { port } = httpServer.address() as AddressInfo;

  return {
    port,
    db,
    schema,
    services,
    stop: async () => {
      await apollo.stop();
      await db.$disconnect();
    },
  };
}
