/** Datos de demostración. No borra nada: si la empresa demo ya existe, termina sin cambios. */
import { randomUUID } from "node:crypto";
import bcrypt from "bcrypt";
import { loadEnv } from "../src/config/env.js";
import type { OrderPriority, OrderStatus, Prisma } from "../src/generated/prisma/client.js";
import { createPrisma } from "../src/infra/prisma.js";

const PASSWORD = "FieldOps-Demo-2027";
const HOUR = 3600_000;
const DAY = 24 * HOUR;

const env = loadEnv();
if (env.NODE_ENV === "production") throw new Error("El seed usa una contraseña pública: no se ejecuta en producción.");
const db = createPrisma(env.DATABASE_URL);
const now = Date.now();
const ago = (ms: number) => new Date(now - ms);

/** Clientes ficticios en calles reales. Las coordenadas son aproximadas. */
const SITES = [
  { name: "Hotel Mirador", contact: "Laura Peña", address: "Av. Paseo de la Reforma 325, Cuauhtémoc, CDMX", lat: 19.4285, lng: -99.1663 },
  { name: "Clínica Santa Elena", contact: "Dr. Iván Robles", address: "Av. Insurgentes Sur 1602, Benito Juárez, CDMX", lat: 19.3687, lng: -99.1802 },
  { name: "Restaurante La Hacienda", contact: "Marta Solís", address: "Calle Durango 200, Roma Norte, CDMX", lat: 19.4204, lng: -99.1684 },
  { name: "Logística del Valle", contact: "Óscar Núñez", address: "Calz. Vallejo 750, Azcapotzalco, CDMX", lat: 19.4883, lng: -99.1519 },
  { name: "Colegio Los Álamos", contact: "Rosa Medina", address: "Av. Toluca 540, Álvaro Obregón, CDMX", lat: 19.3489, lng: -99.2157 },
  { name: "Panadería La Espiga", contact: "Tomás Rangel", address: "Av. División del Norte 2700, Coyoacán, CDMX", lat: 19.3476, lng: -99.1486 },
  { name: "Oficinas Polanco 45", contact: "Elena Fuentes", address: "Av. Presidente Masaryk 201, Polanco, CDMX", lat: 19.4318, lng: -99.1899 },
  { name: "Farmacia San Rafael", contact: "Hugo Bernal", address: "Calle Serapio Rendón 60, San Rafael, CDMX", lat: 19.4369, lng: -99.1625 },
  { name: "Mercado Portales", contact: "Irene Castro", address: "Calz. Santa Cruz 100, Portales, CDMX", lat: 19.3703, lng: -99.1452 },
  { name: "Gimnasio Impulso", contact: "Pablo Serrano", address: "Av. Ermita Iztapalapa 1300, Iztapalapa, CDMX", lat: 19.3557, lng: -99.1002 },
  { name: "Imprenta Oriente", contact: "Nadia Flores", address: "Calz. Ignacio Zaragoza 700, Venustiano Carranza, CDMX", lat: 19.4146, lng: -99.0927 },
  { name: "Residencial Lindavista", contact: "Jorge Tapia", address: "Av. Montevideo 300, Lindavista, CDMX", lat: 19.4892, lng: -99.1309 },
] as const;

const JOBS = [
  ["Aire acondicionado sin enfriar", "El equipo enciende, pero sale aire a temperatura ambiente."],
  ["Fuga en tubería de agua", "Hay goteo constante bajo el lavabo principal."],
  ["Revisión de tablero eléctrico", "La pastilla general se bota varias veces al día."],
  ["Mantenimiento de planta de emergencia", "Servicio preventivo semestral."],
  ["Cámara de seguridad sin imagen", "La cámara del acceso norte no transmite."],
  ["Refrigerador industrial con ruido", "El compresor vibra y hace ruido al arrancar."],
  ["Cambio de luminarias", "Doce lámparas fundidas en el estacionamiento."],
  ["Puerta automática atorada", "La puerta se queda a la mitad al cerrar."],
  ["Red inalámbrica intermitente", "La señal se pierde en la planta alta."],
  ["Calentador sin agua caliente", "El piloto enciende y se apaga a los pocos minutos."],
] as const;

const STATUSES: OrderStatus[] = [
  ...Array<OrderStatus>(6).fill("NEW"),
  ...Array<OrderStatus>(8).fill("ASSIGNED"),
  ...Array<OrderStatus>(3).fill("EN_ROUTE"),
  ...Array<OrderStatus>(5).fill("IN_PROGRESS"),
  ...Array<OrderStatus>(3).fill("ON_HOLD"),
  ...Array<OrderStatus>(12).fill("COMPLETED"),
  ...Array<OrderStatus>(3).fill("CANCELLED"),
];
const PRIORITIES: OrderPriority[] = ["MEDIUM", "HIGH", "LOW", "URGENT", "MEDIUM"];

/** Estatus por los que pasó cada orden, para que su historial sea coherente. */
const PATHS: Record<OrderStatus, OrderStatus[]> = {
  NEW: [],
  ASSIGNED: ["ASSIGNED"],
  EN_ROUTE: ["ASSIGNED", "EN_ROUTE"],
  IN_PROGRESS: ["ASSIGNED", "EN_ROUTE", "IN_PROGRESS"],
  ON_HOLD: ["ASSIGNED", "EN_ROUTE", "IN_PROGRESS", "ON_HOLD"],
  COMPLETED: ["ASSIGNED", "EN_ROUTE", "IN_PROGRESS", "COMPLETED"],
  CANCELLED: ["CANCELLED"],
};
const NOTES: Partial<Record<OrderStatus, string>> = {
  ON_HOLD: "Falta una refacción. Llega mañana.",
  COMPLETED: "Trabajo terminado y probado con el cliente.",
  CANCELLED: "El cliente lo resolvió por su cuenta.",
};

type User = Prisma.UserUncheckedCreateInput;

async function main() {
  if (await db.user.findUnique({ where: { email: "admin@demo.fieldops.dev" } })) {
    console.log("La empresa demo ya existe. Para empezar de cero: npx prisma migrate reset");
    return;
  }
  const passwordHash = await bcrypt.hash(PASSWORD, env.BCRYPT_COST);

  await db.$transaction(async (tx) => {
    const org = await tx.organization.create({
      data: { name: "Servicios Demo", timezone: "America/Mexico_City", lastOrderNumber: STATUSES.length },
    });
    const addUser = (data: Pick<User, "email" | "fullName" | "role"> & Partial<User>) =>
      tx.user.create({ data: { organizationId: org.id, passwordHash, ...data } });

    const customers = [];
    for (const site of SITES) {
      customers.push(
        await tx.customer.create({
          data: {
            organizationId: org.id,
            name: site.name,
            contactName: site.contact,
            phone: "+52 55 5555 0100",
            defaultAddress: site.address,
            defaultLat: site.lat,
            defaultLng: site.lng,
          },
        }),
      );
    }
    const admin = await addUser({ email: "admin@demo.fieldops.dev", fullName: "Andrea Campos", role: "ADMIN" });
    const technicians = [
      await addUser({ email: "tecnico@demo.fieldops.dev", fullName: "Diego Ramírez", role: "TECHNICIAN", phone: "+52 55 5555 0101" }),
      await addUser({ email: "tecnico2@demo.fieldops.dev", fullName: "Sofía Luna", role: "TECHNICIAN", phone: "+52 55 5555 0102" }),
      await addUser({ email: "tecnico3@demo.fieldops.dev", fullName: "Mateo Ortiz", role: "TECHNICIAN", phone: "+52 55 5555 0103" }),
    ];
    // La Hacienda tiene órdenes en varios estatus y evidencia compartida: hay qué ver al entrar como cliente.
    await addUser({ email: "cliente@demo.fieldops.dev", fullName: "Marta Solís", role: "CLIENT", customerId: customers[2]!.id });
    await addUser({ email: "cliente2@demo.fieldops.dev", fullName: "Iván Robles", role: "CLIENT", customerId: customers[1]!.id });

    const orders: Prisma.ServiceOrderCreateManyInput[] = [];
    const events: Prisma.ServiceOrderEventCreateManyInput[] = [];
    const evidence: Prisma.EvidenceCreateManyInput[] = [];

    for (let i = 0; i < STATUSES.length; i++) {
      // 7 y 40 no comparten divisores: reparte los estatus a lo largo del tiempo.
      const status = STATUSES[(i * 7) % STATUSES.length]!;
      const site = SITES[i % SITES.length]!;
      const [title, description] = JOBS[(i * 3) % JOBS.length]!;
      const path = PATHS[status];
      const technician = path.includes("ASSIGNED") ? technicians[i % technicians.length]! : null;
      const id = randomUUID();
      const createdAt = ago((STATUSES.length - i) * 6 * HOUR);
      const at = (step: number) => new Date(createdAt.getTime() + (step + 1) * 50 * 60_000);
      const reached = (s: OrderStatus) => (path.includes(s) ? at(path.indexOf(s)) : null);

      orders.push({
        id,
        organizationId: org.id,
        number: i + 1,
        customerId: customers[i % customers.length]!.id,
        technicianId: technician?.id ?? null,
        createdById: admin.id,
        idempotencyKey: randomUUID(),
        title,
        description,
        status,
        priority: PRIORITIES[(i * 2 + Math.floor(i / 5)) % PRIORITIES.length]!,
        address: site.address,
        latitude: site.lat,
        longitude: site.lng,
        // Las activas quedan entre ayer y los próximos días; una de cada ocho no tiene cita.
        scheduledAt:
          i % 8 === 7
            ? null
            : status === "COMPLETED" || status === "CANCELLED"
              ? new Date(createdAt.getTime() + 2 * HOUR)
              : new Date(now - DAY + (i % 10) * 11 * HOUR),
        startedAt: reached("IN_PROGRESS"),
        completedAt: reached("COMPLETED"),
        version: path.length + 1,
        createdAt,
        updatedAt: path.length ? at(path.length - 1) : createdAt,
      });

      events.push({ orderId: id, actorId: admin.id, type: "CREATED", createdAt });
      path.forEach((toStatus, step) =>
        events.push({
          orderId: id,
          actorId: toStatus === "ASSIGNED" || toStatus === "CANCELLED" ? admin.id : technician!.id,
          type: toStatus === "ASSIGNED" ? "ASSIGNED" : "STATUS_CHANGED",
          fromStatus: path[step - 1] ?? "NEW",
          toStatus,
          note: NOTES[toStatus] ?? null,
          createdAt: at(step),
        }),
      );

      const started = reached("IN_PROGRESS");
      if (technician && started) {
        const capturedAt = new Date(started.getTime() + 10 * 60_000);
        evidence.push({
          orderId: id,
          createdById: technician.id,
          idempotencyKey: randomUUID(),
          kind: "NOTE",
          note: "Diagnóstico inicial hecho en sitio.",
          visibleToClient: i % 2 === 0,
          capturedAt,
          createdAt: capturedAt,
        });
        events.push({ orderId: id, actorId: technician.id, type: "EVIDENCE_ADDED", createdAt: capturedAt });
      }
    }
    await tx.serviceOrder.createMany({ data: orders });
    await tx.serviceOrderEvent.createMany({ data: events });
    await tx.evidence.createMany({ data: evidence });

    // Segunda empresa: sus datos nunca deben aparecer en la primera.
    const other = await tx.organization.create({
      data: { name: "Mantenimiento Norte", timezone: "America/Monterrey", lastOrderNumber: 1 },
    });
    const otherAdmin = await tx.user.create({
      data: { organizationId: other.id, email: "admin@norte.fieldops.dev", fullName: "Raúl Garza", role: "ADMIN", passwordHash },
    });
    const otherCustomer = await tx.customer.create({
      data: { organizationId: other.id, name: "Plaza Cumbres", defaultAddress: "Av. Paseo de los Leones 2000, Monterrey" },
    });
    await tx.serviceOrder.create({
      data: {
        organizationId: other.id,
        number: 1,
        customerId: otherCustomer.id,
        createdById: otherAdmin.id,
        idempotencyKey: randomUUID(),
        title: "Elevador detenido",
        address: "Av. Paseo de los Leones 2000, Monterrey",
        events: { create: { actorId: otherAdmin.id, type: "CREATED" } },
      },
    });
  });

  console.log(`Seed listo: ${STATUSES.length} órdenes. Contraseña de todas las cuentas: ${PASSWORD}`);
  console.log("  admin@demo.fieldops.dev · tecnico@demo.fieldops.dev · cliente@demo.fieldops.dev");
}

try {
  await main();
} finally {
  await db.$disconnect();
}
