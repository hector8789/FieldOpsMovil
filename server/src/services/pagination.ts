import { z } from "zod";
import { badInput } from "../domain/errors.js";
import { pageSize, parse } from "../domain/validation.js";

export interface Page<T> {
  edges: { cursor: string; node: T }[];
  pageInfo: { hasNextPage: boolean; endCursor: string | null };
  totalCount: number;
}

/** Cursor opaco: el orden usado, el valor de la última fila en ese orden y su id para desempatar. */
export interface CursorKey {
  sort: string;
  value: string | null;
  id: string;
}

const cursorSchema = z.object({ sort: z.string(), value: z.string().nullable(), id: z.uuid() });

const encode = (key: CursorKey) => Buffer.from(JSON.stringify(key)).toString("base64url");

export function decodeCursor(cursor: string | null | undefined, sort: string): CursorKey | null {
  if (!cursor) return null;
  try {
    const key = cursorSchema.parse(JSON.parse(Buffer.from(cursor, "base64url").toString("utf8")));
    if (key.sort === sort) return key;
  } catch {
    // Se responde igual que con un cursor de otro orden.
  }
  throw badInput("after", "El cursor no es válido para este orden.");
}

export const escapeLike = (term: string) => term.replace(/[\\%_]/g, "\\$&");

/** Pide una fila de más para saber si hay página siguiente sin otra consulta. */
export async function paginate<T>(
  first: number,
  fetch: (take: number) => Promise<T[]>,
  count: () => Promise<number>,
  keyOf: (row: T) => CursorKey,
): Promise<Page<T>> {
  const size = parse(pageSize, first);
  const [rows, totalCount] = await Promise.all([fetch(size + 1), count()]);
  const edges = rows.slice(0, size).map((node) => ({ cursor: encode(keyOf(node)), node }));
  return {
    edges,
    pageInfo: { hasNextPage: rows.length > size, endCursor: edges.at(-1)?.cursor ?? null },
    totalCount,
  };
}
