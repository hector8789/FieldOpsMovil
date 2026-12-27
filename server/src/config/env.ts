import { existsSync } from "node:fs";
import { z } from "zod";

const secret = z.string().min(32, "usa al menos 32 caracteres");

/** Una variable vacía en .env cuenta como no definida. */
const optional = <S extends z.ZodType>(value: S) => z.preprocess((v) => (v === "" ? undefined : v), value.optional());

const S3_REQUIRED = ["S3_BUCKET", "S3_ACCESS_KEY_ID", "S3_SECRET_ACCESS_KEY"] as const;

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
    STORAGE_DRIVER: z.enum(["local", "s3"]).default("local"),
    S3_BUCKET: optional(z.string()),
    S3_ACCESS_KEY_ID: optional(z.string()),
    S3_SECRET_ACCESS_KEY: optional(z.string()),
    S3_REGION: optional(z.string()),
    S3_ENDPOINT: optional(z.url()),
    S3_FORCE_PATH_STYLE: optional(z.stringbool()),
    STORAGE_LOCAL_DIR: z.string().default("./uploads"),
    CORS_ORIGINS: z
      .string()
      .default("")
      .transform((v) => v.split(",").map((s) => s.trim()).filter(Boolean)),
  })
  .refine(
    (e) => e.NODE_ENV !== "production" || ![e.JWT_ACCESS_SECRET, e.UPLOAD_SIGNING_SECRET].some((s) => s.startsWith("dev-only")),
    "los secretos de ejemplo no se permiten en producción",
  )
  .superRefine((e, ctx) => {
    if (e.STORAGE_DRIVER !== "s3") return;
    for (const name of S3_REQUIRED) {
      if (!e[name]) ctx.addIssue({ code: "custom", path: [name], message: "es obligatoria con STORAGE_DRIVER=s3" });
    }
  })
  .transform(
    ({ S3_BUCKET, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY, S3_REGION, S3_ENDPOINT, S3_FORCE_PATH_STYLE, ...env }) => ({
      ...env,
      /** Null si las fotos se guardan en disco. */
      s3:
        env.STORAGE_DRIVER === "s3" && S3_BUCKET && S3_ACCESS_KEY_ID && S3_SECRET_ACCESS_KEY
          ? {
              bucket: S3_BUCKET,
              accessKeyId: S3_ACCESS_KEY_ID,
              secretAccessKey: S3_SECRET_ACCESS_KEY,
              region: S3_REGION ?? "us-east-1",
              ...(S3_ENDPOINT && { endpoint: S3_ENDPOINT }),
              forcePathStyle: S3_FORCE_PATH_STYLE ?? false,
            }
          : null,
    }),
  );

export type Env = z.output<typeof schema>;
export type S3Config = NonNullable<Env["s3"]>;

export function loadEnv(source?: NodeJS.ProcessEnv): Env {
  if (!source && existsSync(".env")) process.loadEnvFile(".env");
  const result = schema.safeParse(source ?? process.env);
  if (!result.success) {
    const lines = result.error.issues.map((i) => `  - ${i.path.join(".") || "entorno"}: ${i.message}`);
    throw new Error(`Variables de entorno no válidas:\n${lines.join("\n")}`);
  }
  return result.data;
}
