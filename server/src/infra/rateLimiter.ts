import { DomainError } from "../domain/errors.js";

/** Ventana fija en memoria. Con varias instancias hay que moverla a Redis. */
export class RateLimiter {
  private readonly hits = new Map<string, { count: number; resetAt: number }>();

  constructor(
    private readonly max: number,
    private readonly windowMs: number,
  ) {}

  hit(key: string): void {
    const now = Date.now();
    if (this.hits.size > 10_000) {
      for (const [k, v] of this.hits) if (v.resetAt <= now) this.hits.delete(k);
    }
    const entry = this.hits.get(key);
    if (!entry || entry.resetAt <= now) {
      this.hits.set(key, { count: 1, resetAt: now + this.windowMs });
      return;
    }
    if (++entry.count > this.max) {
      throw new DomainError("RATE_LIMITED", "Demasiados intentos. Espera un minuto.");
    }
  }

  reset = (key: string) => this.hits.delete(key);
}
