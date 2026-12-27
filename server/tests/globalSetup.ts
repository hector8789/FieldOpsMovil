import { execFileSync } from "node:child_process";
import { testEnv } from "./env.js";

/** Aplica las migraciones a la base de pruebas. Cada prueba crea su propia empresa, así que no se borra nada. */
export default function setup() {
  execFileSync("npx", ["prisma", "migrate", "deploy"], {
    env: { ...process.env, DATABASE_URL: testEnv.DATABASE_URL },
    stdio: "pipe",
  });
}
