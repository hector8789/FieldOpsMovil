import { existsSync } from "node:fs";
import { z } from "zod";

const secret = z.string().min(32, "usa al menos 32 caracteres");

const schema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    PORT: z.coerce.number().int().min(0).max(65535).default(4000),
    DATABASE_URL: z.string().min(1),
    JWT_ACCESS_SECRET: secret,
    UPLOAD_SIGNING_SECRET: secret,
    ACCESS_TOKEN_TTL_MINUTES: z.coerce.number().positive().default(15),
    REFRESH_TOKEN_TTL_DAYS: z.coerce.number().positive().default(30),
    BCRYPT_COST: z.coerce.number().int().min(4).max(15).default(12),
    PUBLIC_URL: z.url().default("http://localhost:4000"),
    STORAGE_LOCAL_DIR: z.string().default("./uploads"),
    CORS_ORIGINS: z
      .string()
      .default("")
      .transform((v) => v.split(",").map((s) => s.trim()).filter(Boolean)),
  })
  .refine(
    (e) => e.NODE_ENV !== "production" || ![e.JWT_ACCESS_SECRET, e.UPLOAD_SIGNING_SECRET].some((s) => s.startsWith("dev-only")),
    "los secretos de ejemplo no se permiten en producción",
  );

export type Env = z.output<typeof schema>;

export function loadEnv(source?: NodeJS.ProcessEnv): Env {
  if (!source && existsSync(".env")) process.loadEnvFile(".env");
  const result = schema.safeParse(source ?? process.env);
  if (!result.success) {
    const lines = result.error.issues.map((i) => `  - ${i.path.join(".") || "entorno"}: ${i.message}`);
    throw new Error(`Variables de entorno no válidas:\n${lines.join("\n")}`);
  }
  return result.data;
}
