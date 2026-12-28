import type { Env } from "../config/env.js";
import { OrderFeed } from "../infra/orderFeed.js";
import type { PhotoStorage } from "../infra/photoStorage.js";
import type { Db } from "../infra/prisma.js";
import { RateLimiter } from "../infra/rateLimiter.js";
import { AuthService } from "./auth.js";
import { CustomerService } from "./customers.js";
import { EvidenceService } from "./evidence.js";
import { MetricsService } from "./metrics.js";
import { OrderService } from "./orders.js";
import { TokenService } from "./tokens.js";
import { UserService } from "./users.js";

const LOGIN_ATTEMPTS = 5;
const LOGIN_WINDOW_MS = 60_000;

export function createServices(
  env: Env,
  db: Db,
  storage: PhotoStorage,
  limiter = new RateLimiter(LOGIN_ATTEMPTS, LOGIN_WINDOW_MS),
  isProtectedAccount?: (email: string) => boolean,
) {
  const feed = new OrderFeed();
  const auth = new AuthService(db, new TokenService(env.JWT_ACCESS_SECRET, env.ACCESS_TOKEN_TTL_MINUTES), limiter, {
    bcryptRounds: env.BCRYPT_COST,
    refreshTtlDays: env.REFRESH_TOKEN_TTL_DAYS,
  });
  return {
    feed,
    auth,
    orders: new OrderService(db, feed),
    evidence: new EvidenceService(db, feed, storage),
    customers: new CustomerService(db),
    users: new UserService(db, auth.hashPassword, isProtectedAccount),
    metrics: new MetricsService(db),
  };
}

export type Services = ReturnType<typeof createServices>;
