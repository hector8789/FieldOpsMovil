import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { ApolloServer } from "@apollo/server";
import { ApolloServerPluginDrainHttpServer } from "@apollo/server/plugin/drainHttpServer";
import { expressMiddleware } from "@as-integrations/express5";
import cors from "cors";
import express, { type ErrorRequestHandler } from "express";
import { GraphQLError, specifiedRules, validate } from "graphql";
import { useServer } from "graphql-ws/use/ws";
import { WebSocketServer } from "ws";
import type { Env } from "./config/env.js";
import { bearer, buildContext, type GraphQLContext } from "./graphql/context.js";
import { depthLimit } from "./graphql/depthLimit.js";
import { formatError } from "./graphql/formatError.js";
import { buildSchema } from "./graphql/schema.js";
import { filesRouter } from "./http/files.js";
import { LocalPhotoStorage } from "./infra/localPhotoStorage.js";
import { createPrisma } from "./infra/prisma.js";
import type { RateLimiter } from "./infra/rateLimiter.js";
import { S3PhotoStorage } from "./infra/s3PhotoStorage.js";
import { createServices } from "./services/index.js";

/** 4403 y no 4401: graphql-ws reintenta con 4403, y así la app reconecta con un token nuevo. */
const WS_FORBIDDEN = 4403;

const MAX_DEPTH = 8;

const wsToken = (params: Readonly<Record<string, unknown>> | undefined) =>
  typeof params?.accessToken === "string" ? params.accessToken : null;

export async function startServer(env: Env, overrides: { limiter?: RateLimiter } = {}) {
  const db = createPrisma(env.DATABASE_URL);
  await db.$queryRaw`SELECT 1`;
  const storage = env.s3
    ? await S3PhotoStorage.connect(env.s3)
    : new LocalPhotoStorage(env.STORAGE_LOCAL_DIR, env.PUBLIC_URL, env.UPLOAD_SIGNING_SECRET);
  const services = createServices(env, db, storage, overrides.limiter);
  const schema = buildSchema();

  const app = express();
  app.disable("x-powered-by");
  app.use(cors({ origin: env.CORS_ORIGINS }));
  const httpServer = createServer(app);

  const wsServer = new WebSocketServer({ server: httpServer, path: "/graphql", maxPayload: 256 * 1024 });
  const expiryTimers = new WeakMap<object, NodeJS.Timeout>();
  const validationRules = [depthLimit(MAX_DEPTH)];
  const wsCleanup = useServer<Record<string, unknown>>(
    {
      schema,
      validate: (target, document) => validate(target, document, [...specifiedRules, ...validationRules]),
      onConnect: async ({ connectionParams, extra }) => {
        const token = wsToken(connectionParams);
        if (!token) return false;
        try {
          const { expiresAt } = await services.auth.authenticate(token);
          // La conexión no dura más que el token con el que se abrió.
          const timer = setTimeout(
            () => extra.socket.close(WS_FORBIDDEN, "Forbidden"),
            expiresAt.getTime() - Date.now(),
          );
          expiryTimers.set(extra.socket, timer);
          return true;
        } catch {
          return false;
        }
      },
      onClose: ({ extra }) => clearTimeout(expiryTimers.get(extra.socket)),
      context: ({ connectionParams, extra }) =>
        buildContext(services, db, {
          token: wsToken(connectionParams),
          ip: extra.request.socket.remoteAddress ?? "",
        }),
      onError: (_ctx, _id, _payload, errors) =>
        errors.map((e) => formatError(e instanceof GraphQLError ? e.toJSON() : e, e)),
      onNext: (_ctx, _id, _payload, _args, { data, errors }) =>
        errors && {
          ...(data !== undefined && { data }),
          errors: errors.map((e) => formatError(e instanceof GraphQLError ? e.toJSON() : e, e)),
        },
    },
    wsServer,
  );

  const apollo = new ApolloServer<GraphQLContext>({
    schema,
    formatError,
    validationRules,
    introspection: env.NODE_ENV !== "production",
    maxRecursiveSelections: true,
    includeStacktraceInErrorResponses: false,
    stopOnTerminationSignals: false,
    plugins: [
      ApolloServerPluginDrainHttpServer({ httpServer }),
      { serverWillStart: async () => ({ drainServer: async () => void (await wsCleanup.dispose()) }) },
    ],
  });
  await apollo.start();

  app.get("/health", async (_req, res) => {
    await db.$queryRaw`SELECT 1`;
    res.json({ status: "ok" });
  });
  // Con S3 la app sube y lee directo del bucket: el servidor no recibe archivos.
  if (storage instanceof LocalPhotoStorage) app.use("/files", filesRouter(db, storage));
  app.use(
    "/graphql",
    express.json({ limit: "256kb" }),
    expressMiddleware(apollo, {
      context: ({ req }) =>
        buildContext(services, db, { token: bearer(req.headers.authorization), ip: req.ip ?? "" }),
    }),
  );
  const onError: ErrorRequestHandler = (error, _req, res, next) => {
    if (res.headersSent) return next(error);
    const status = typeof error?.status === "number" && error.status < 500 ? error.status : 500;
    if (status === 500) console.error("Error inesperado en HTTP", error);
    res.status(status).json({ error: status === 500 ? "Algo salió mal." : "La petición no es válida." });
  };
  app.use(onError);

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
