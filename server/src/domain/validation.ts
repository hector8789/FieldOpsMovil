import { z } from "zod";
import { DomainError, notFound } from "./errors.js";

export const PHOTO_MAX_BYTES = 10 * 1024 * 1024;
export const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export type PhotoType = (typeof PHOTO_TYPES)[number];

export function parse<S extends z.ZodType>(schema: S, input: unknown): z.output<S> {
  const result = schema.safeParse(input);
  if (result.success) return result.data;
  const fields = result.error.issues.map((i) => ({ path: i.path.join("."), message: i.message }));
  throw new DomainError("BAD_USER_INPUT", "Revisa los datos enviados.", fields);
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (value: string) => UUID.test(value);
/** Un id con mal formato no puede existir: responde NOT_FOUND, igual que uno ajeno. */
export function requireId(id: string, what: string): string {
  if (!isUuid(id)) throw notFound(what);
  return id;
}

const text = (max: number, min = 1) =>
  z
    .string()
    .trim()
    .min(min, min > 1 ? `Escribe al menos ${min} caracteres.` : "Este campo es obligatorio.")
    .max(max, `Usa ${max} caracteres como máximo.`);
/** Texto opcional: ausente no cambia; null o vacío lo borra. */
const clearable = (max: number) =>
  text(max, 0)
    .transform((v) => v || null)
    .nullish();
const email = z.string().trim().toLowerCase().max(254).pipe(z.email("Escribe un correo válido."));
const phone = clearable(30);
const uuid = z.string().regex(UUID, "Debe ser un UUID.").toLowerCase();
const password = z
  .string()
  .refine((v) => Buffer.byteLength(v) >= 10, "Usa al menos 10 caracteres.")
  .refine((v) => Buffer.byteLength(v) <= 72, "Usa 72 bytes como máximo.");
const timezone = z.string().refine((tz) => {
  try {
    new Intl.DateTimeFormat("en", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}, "Usa una zona horaria IANA, por ejemplo America/Mexico_City.");

const location = z
  .object({
    address: text(300),
    latitude: z.number().min(-90).max(90).nullish(),
    longitude: z.number().min(-180).max(180).nullish(),
  })
  .refine((l) => (l.latitude == null) === (l.longitude == null), "latitude y longitude van juntas.");

const priority = z.enum(["LOW", "MEDIUM", "HIGH", "URGENT"]);

export const registerSchema = z.object({
  organizationName: text(120),
  timezone,
  fullName: text(120),
  email,
  password,
});
export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().max(254),
  password: z.string().max(1000),
});

export const createOrderSchema = z.object({
  idempotencyKey: uuid,
  customerId: z.string().nullish(),
  title: text(140, 3),
  description: clearable(4000),
  priority: priority.nullish(),
  scheduledAt: z.date().nullish(),
  location,
  technicianId: z.string().nullish(),
});
export const updateOrderSchema = z.object({
  orderId: z.string(),
  expectedVersion: z.number().int(),
  title: text(140, 3).optional(),
  description: clearable(4000),
  priority: priority.optional(),
  scheduledAt: z.date().nullish(),
  location: location.optional(),
});
export const statusNoteSchema = z.object({ note: clearable(2000) });

export const requestUploadSchema = z.object({
  orderId: z.string(),
  contentType: z.enum(PHOTO_TYPES, "Sube una imagen JPEG, PNG o WebP."),
  byteSize: z.number().int().min(1).max(PHOTO_MAX_BYTES, "La foto puede pesar 10 MB como máximo."),
});
const capturedAt = z
  .date()
  .refine((d) => d.getTime() <= Date.now() + 24 * 3600_000, "La fecha de captura no puede ser futura.");
export const addPhotoSchema = z.object({
  idempotencyKey: uuid,
  orderId: z.string(),
  uploadId: z.string(),
  caption: clearable(500),
  capturedAt,
  visibleToClient: z.boolean(),
});
export const addNoteSchema = z.object({
  idempotencyKey: uuid,
  orderId: z.string(),
  note: text(2000),
  capturedAt,
  visibleToClient: z.boolean(),
});

const customerEmail = z
  .union([z.literal("").transform(() => null), email])
  .nullish();
export const createCustomerSchema = z.object({
  name: text(160),
  contactName: clearable(120),
  email: customerEmail,
  phone,
  defaultLocation: location.nullish(),
});
export const updateCustomerSchema = createCustomerSchema.extend({
  customerId: z.string(),
  name: text(160).optional(),
  isActive: z.boolean().optional(),
});

export const createUserSchema = z
  .object({
    fullName: text(120),
    email,
    phone,
    role: z.enum(["ADMIN", "TECHNICIAN", "CLIENT"]),
    customerId: z.string().nullish(),
    initialPassword: password,
  })
  .refine((u) => (u.role === "CLIENT") === Boolean(u.customerId), {
    path: ["customerId"],
    message: "customerId es obligatorio para CLIENT y no se acepta en otros roles.",
  });
export const updateUserSchema = z.object({
  userId: z.string(),
  fullName: text(120).optional(),
  phone,
  isActive: z.boolean().optional(),
});

export const searchTerm = z
  .string()
  .trim()
  .max(100)
  .refine((s) => s.length === 0 || s.length >= 2, "Escribe al menos 2 caracteres.")
  .nullish();
export const pageSize = z.number().int().min(1, "first va de 1 a 100.").max(100, "first va de 1 a 100.");
