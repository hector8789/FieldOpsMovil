/** FieldOps en Cloudflare Workers: el panel como archivos estáticos y la API en un Durable Object. */
import { DurableObject } from "cloudflare:workers";
import { handleAsNodeRequest } from "cloudflare:node";
import { createServer } from "node:http";
import { PrismaPg } from "@prisma/adapter-pg";
import { type CloseCode, makeServer } from "graphql-ws";
import typeDefs from "../../docs/schema.graphql";
import { createApp } from "../src/app.js";
import { loadEnv } from "../src/config/env.js";
import { isDemoAccount, seedDemo } from "../src/demo/seedDemo.js";
import { buildSchema } from "../src/graphql/schema.js";
import { MAX_WS_MESSAGE_BYTES, subscriptionOptions } from "../src/graphql/subscriptions.js";
import type { Db } from "../src/infra/prisma.js";
import { createServices } from "../src/services/index.js";
import { PrismaClient } from "./generated/prisma/client.js";
import { R2PhotoStorage } from "./r2PhotoStorage.js";

export interface WorkerEnv {
  API: DurableObjectNamespace<FieldOpsApi>;
  PHOTOS: R2Bucket;
  DATABASE_URL: string;
  JWT_ACCESS_SECRET: string;
  UPLOAD_SIGNING_SECRET: string;
  BCRYPT_COST?: string;
  /** "true" carga los datos de demostración y los reinicia cada día. BORRA la base: solo para la demo. */
  DEMO_MODE?: string;
}

/** Puerto interno: Workers lo usa para encontrar el servidor, no abre nada en la red. */
const PORT = 4000;
const SUBPROTOCOL = "graphql-transport-ws";
const clientIp = (headers: Headers) => headers.get("cf-connecting-ip") ?? "";

/**
 * Una sola instancia atiende toda la API. Por eso el PubSub y el límite de intentos en memoria
 * funcionan igual que en el servidor de Node.
 */
export class FieldOpsApi extends DurableObject<WorkerEnv> {
  private db: Db | undefined;
  private api: ReturnType<FieldOpsApi["start"]> | undefined;

  override async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    // Si el arranque falla (por ejemplo, la base no responde), la siguiente petición lo intenta de nuevo.
    this.api ??= this.start(url.origin).catch((error: unknown) => {
      this.api = undefined;
      throw error;
    });
    const { subscriptions } = await this.api;
    if (url.pathname === "/graphql" && request.headers.get("upgrade")?.toLowerCase() === "websocket") {
      return this.openSocket(request, subscriptions);
    }
    return handleAsNodeRequest(PORT, request);
  }

  async resetDemo(): Promise<void> {
    if (this.env.DEMO_MODE !== "true") return;
    const db = this.database();
    await db.$executeRaw`TRUNCATE "Organization" CASCADE`;
    await seedDemo(db, this.config().BCRYPT_COST);
  }

  private async start(origin: string) {
    const env = this.config();
    const db = this.database();
    if (this.env.DEMO_MODE === "true") await seedDemo(db, env.BCRYPT_COST);
    const storage = new R2PhotoStorage(this.env.PHOTOS, this.ctx.storage, origin, env.UPLOAD_SIGNING_SECRET);
    const services = createServices(env, db, storage, undefined, this.env.DEMO_MODE === "true" ? isDemoAccount : undefined);
    const schema = buildSchema(typeDefs);
    const { app } = await createApp({
      env,
      db,
      storage,
      services,
      schema,
      // Cloudflare escribe esta cabecera y descarta la que mande el cliente.
      ip: (req) => req.get("cf-connecting-ip") ?? "",
    });
    createServer(app).listen(PORT);
    return {
      subscriptions: makeServer(
        subscriptionOptions({ schema, services, db, ip: ({ ip }: { socket: WebSocket; ip: string }) => ip }),
      ),
    };
  }

  private openSocket(request: Request, subscriptions: Awaited<ReturnType<FieldOpsApi["start"]>>["subscriptions"]) {
    const offered = request.headers.get("sec-websocket-protocol")?.split(",").map((p) => p.trim()) ?? [];
    if (!offered.includes(SUBPROTOCOL)) return new Response("Subprotocolo no admitido", { status: 400 });
    const { 0: client, 1: socket } = new WebSocketPair();
    socket.accept();
    let onMessage: ((data: string) => Promise<void>) | undefined;
    const closed = subscriptions.opened(
      {
        protocol: SUBPROTOCOL,
        send: (data) => socket.send(data),
        close: (code, reason) => socket.close(code, reason),
        onMessage: (handler) => void (onMessage = handler),
      },
      { socket, ip: clientIp(request.headers) },
    );
    socket.addEventListener("message", ({ data }) => {
      if (typeof data !== "string" || data.length > MAX_WS_MESSAGE_BYTES) return socket.close(1009, "Too large");
      onMessage?.(data).catch((error: unknown) => {
        console.error("Error inesperado en WebSocket", error);
        socket.close(1011 satisfies number | CloseCode, "Internal error");
      });
    });
    socket.addEventListener("close", ({ code, reason }) => {
      void closed(code, reason);
      // Sin esta respuesta el cliente no completa el cierre.
      try {
        socket.close();
      } catch {
        // Ya estaba cerrado.
      }
    });
    return new Response(null, { status: 101, webSocket: client, headers: { "sec-websocket-protocol": SUBPROTOCOL } });
  }

  private database(): Db {
    this.db ??= new PrismaClient({
      adapter: new PrismaPg({ connectionString: this.env.DATABASE_URL }),
    }) as unknown as Db;
    return this.db;
  }

  private config() {
    const { DATABASE_URL, JWT_ACCESS_SECRET, UPLOAD_SIGNING_SECRET, BCRYPT_COST } = this.env;
    return loadEnv({ NODE_ENV: "production", DATABASE_URL, JWT_ACCESS_SECRET, UPLOAD_SIGNING_SECRET, BCRYPT_COST });
  }
}

const api = (env: WorkerEnv) => env.API.get(env.API.idFromName("main"));

export default {
  fetch: (request, env) => api(env).fetch(request),
  scheduled: (_controller, env) => api(env).resetDemo(),
} satisfies ExportedHandler<WorkerEnv>;
