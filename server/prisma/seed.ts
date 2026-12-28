/** Carga los datos de demostración. No borra nada: si la empresa demo ya existe, termina sin cambios. */
import { loadEnv } from "../src/config/env.js";
import { DEMO_PASSWORD, seedDemo } from "../src/demo/seedDemo.js";
import { createPrisma } from "../src/infra/createPrisma.js";

const env = loadEnv();
if (env.NODE_ENV === "production") throw new Error("El seed usa una contraseña pública: no se ejecuta en producción.");
const db = createPrisma(env.DATABASE_URL);

try {
  if (await seedDemo(db, env.BCRYPT_COST)) {
    console.log(`Seed listo. Contraseña de todas las cuentas: ${DEMO_PASSWORD}`);
    console.log("  admin@demo.fieldops.dev · tecnico@demo.fieldops.dev · cliente@demo.fieldops.dev");
  } else {
    console.log("La empresa demo ya existe. Para empezar de cero: npx prisma migrate reset");
  }
} finally {
  await db.$disconnect();
}
