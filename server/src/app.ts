import { ApolloServer, type ApolloServerPlugin } from "@apollo/server";
import { expressMiddleware } from "@as-integrations/express5";
import cors from "cors";
import express, { type ErrorRequestHandler, type Request } from "express";
import type { GraphQLSchema } from "graphql";
import type { Env } from "./config/env.js";
import { bearer, buildContext, type GraphQLContext } from "./graphql/context.js";
import { formatError } from "./graphql/formatError.js";
import { validationRules } from "./graphql/subscriptions.js";
import { filesRouter } from "./http/files.js";
import type { PhotoStorage } from "./infra/photoStorage.js";
import type { Db } from "./infra/prisma.js";
import { SignedPhotoStorage } from "./infra/signedPhotoStorage.js";
import type { Services } from "./services/index.js";

interface AppOptions {
  env: Pick<Env, "NODE_ENV" | "CORS_ORIGINS">;
  db: Db;
  storage: PhotoStorage;
  services: Services;
  schema: GraphQLSchema;
  plugins?: ApolloServerPlugin<GraphQLContext>[];
  /** IP de quien llama. Detrás de un proxy, `req.ip` es la del proxy. */
  ip?: (req: Request) => string;
}

/** Rutas HTTP: /graphql, /files y /health. No abre puertos ni sabe dónde corre. */
export async function createApp({ env, db, storage, services, schema, plugins = [], ip = (req) => req.ip ?? "" }: AppOptions) {
  const app = express();
  app.disable("x-powered-by");
  app.use(cors({ origin: env.CORS_ORIGINS }));

  const apollo = new ApolloServer<GraphQLContext>({
    schema,
    formatError,
    validationRules,
    introspection: env.NODE_ENV !== "production",
    maxRecursiveSelections: true,
    includeStacktraceInErrorResponses: false,
    stopOnTerminationSignals: false,
    plugins,
  });
  await apollo.start();

  app.get("/health", async (_req, res) => {
    await db.$queryRaw`SELECT 1`;
    res.json({ status: "ok" });
  });
  // Con S3 la app sube y lee directo del bucket: el servidor no recibe archivos.
  if (storage instanceof SignedPhotoStorage) app.use("/files", filesRouter(db, storage));
  app.use(
    "/graphql",
    express.json({ limit: "256kb" }),
    expressMiddleware(apollo, {
      context: ({ req }) => buildContext(services, db, { token: bearer(req.headers.authorization), ip: ip(req) }),
    }),
  );
  const onError: ErrorRequestHandler = (error, _req, res, next) => {
    if (res.headersSent) return next(error);
    const status = typeof error?.status === "number" && error.status < 500 ? error.status : 500;
    if (status === 500) console.error("Error inesperado en HTTP", error);
    res.status(status).json({ error: status === 500 ? "Algo salió mal." : "La petición no es válida." });
  };
  app.use(onError);
  return { app, apollo };
}
