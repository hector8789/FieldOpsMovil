import { tmpdir } from "node:os";
import path from "node:path";
import { loadEnv } from "../src/config/env.js";

export const testEnv = loadEnv({
  NODE_ENV: "test",
  PORT: "0",
  DATABASE_URL: process.env.TEST_DATABASE_URL ?? "postgresql://fieldops:fieldops@localhost:5432/fieldops_test",
  JWT_ACCESS_SECRET: "test-only-access-secret-0123456789-abcdef",
  UPLOAD_SIGNING_SECRET: "test-only-upload-secret-0123456789-abcdef",
  BCRYPT_COST: "4",
  STORAGE_LOCAL_DIR: path.join(tmpdir(), "fieldops-test-uploads"),
});
