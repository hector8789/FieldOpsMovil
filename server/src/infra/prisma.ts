import type { Prisma, PrismaClient } from "../generated/prisma/client.js";

export type Db = PrismaClient;
export type Tx = Prisma.TransactionClient;

/** Por nombre y no con instanceof: el cliente de Node y el de Cloudflare traen cada uno su clase de error. */
export const isUniqueViolation = (error: unknown) =>
  error instanceof Error && error.name === "PrismaClientKnownRequestError" && "code" in error && error.code === "P2002";
