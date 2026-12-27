# FieldOps: servidor

API GraphQL de FieldOps: órdenes de servicio, técnicos en campo y clientes, con datos aislados por empresa y cambios en tiempo real.

Node.js 22 · TypeScript estricto · Apollo Server 6 · Prisma 7 · PostgreSQL 16 · graphql-ws

## Arranque

Requisitos: Node.js 22.12 o superior y Docker (o un PostgreSQL propio; en ese caso ajusta `DATABASE_URL`).

```bash
cd server
cp .env.example .env
npm install
npm run generate          # cliente de Prisma y tipos de GraphQL
docker compose up -d --wait
npm run db:deploy         # migraciones
npm run db:seed           # datos de demostración
npm run dev               # http://localhost:4000/graphql
```

Al abrir esa URL en el navegador aparece Apollo Sandbox. En `../docs/operations.graphql` hay operaciones listas para pegar.

| Cuenta del seed | Rol |
|---|---|
| `admin@demo.fieldops.dev` | Admin |
| `tecnico@demo.fieldops.dev`, `tecnico2@…`, `tecnico3@…` | Técnico |
| `cliente@demo.fieldops.dev`, `cliente2@…` | Cliente |
| `admin@norte.fieldops.dev` | Admin de otra empresa, para probar el aislamiento |

Contraseña de todas: `FieldOps-Demo-2027`. El seed no se ejecuta con `NODE_ENV=production`.

Para probar desde un teléfono, pon en `PUBLIC_URL` la IP de tu computadora: con ella se forman las URLs de las fotos.

## Fotos en S3

Por defecto las fotos se guardan en disco. Al publicar conviene un bucket, porque muchos servicios de hosting borran el disco en cada despliegue. Con `STORAGE_DRIVER=s3` la app sube y lee directo del bucket con URLs prefirmadas, sin cambios en la app ni en el contrato. Funciona con AWS S3 y con servicios compatibles; las variables están en `.env.example`.

El bucket necesita:

1. **Acceso público desactivado.** Las URLs firmadas duran 15 minutos.
2. **Una clave limitada a ese bucket**, con permiso para listar, leer, escribir y borrar objetos. Sin el de listar, una foto que aún no llega se confunde con un error de permisos.
3. **Una regla de ciclo de vida que borre el prefijo `pending/` a los 2 días.** Ahí llegan las subidas. Al registrar la foto, el servidor la copia a `org/…` y valida la copia. No uses menos de 2 días: la app puede registrar una foto hasta 24 horas después de que venza su URL.
4. **CORS solo si usas la app en el navegador:** método `PUT`, cabecera `Content-Type` y el origen de la app. El teléfono y el panel no lo necesitan.

Cambiar de `local` a `s3` no mueve las fotos que ya estaban en disco.

Para probarlo en tu computadora, `docker compose up -d --wait` ya levanta un S3 con el bucket `fieldops`: basta con `STORAGE_DRIVER=s3`.

## Pruebas

```bash
npm test            # usa la base fieldops_test
npm run typecheck
```

Las pruebas levantan el servidor real y pasan por HTTP, WebSocket y PostgreSQL. Cada una crea su propia empresa, así que corren en paralelo y no borran datos. Con otra base, define `TEST_DATABASE_URL`. Las de `tests/s3.test.ts` usan el S3 de Docker; con otro, define `TEST_S3_ENDPOINT` y las demás `TEST_S3_*`.

## Estructura

```
src/
  domain/      reglas sin infraestructura: transiciones, validación (zod), errores
  services/    casos de uso y transacciones
  resolvers/   traducen GraphQL a servicios y declaran el rol de cada operación
  graphql/     contexto, control de acceso, DataLoader, formato de errores, límite de profundidad
  infra/       Prisma, almacenamiento de fotos, PubSub, límite de intentos
  http/        subida y lectura de fotos con URL firmada (solo en disco)
prisma/        modelo, migraciones y seed
tests/
```

El contrato vive en `../docs/schema.graphql`. El servidor lo lee de ahí y `npm run build` deja una copia en `dist/`.

## Decisiones

- **Acceso:** cada operación se define con `allow(roles, …)` u `open(…)`. Si falta en alguna, el servidor no arranca. Qué órdenes ve cada rol está en un solo lugar, `services/orderScope.ts`; lo ajeno responde `NOT_FOUND`.
- **Concurrencia:** el `UPDATE` incluye la versión leída. Si alguien cambió la orden antes, responde `VERSION_CONFLICT`.
- **Reintentos seguros:** crear órdenes y evidencias lleva `idempotencyKey`, y repetir un cambio de estatus ya aplicado no crea otro evento.
- **Sesión:** access token de 15 minutos y refresh token de un solo uso, guardado como hash. Reutilizar uno cierra todas las sesiones de ese login.
- **Tiempo real:** el evento se publica después de confirmar la transacción, y la orden se vuelve a leer con los permisos de quien escucha. El WebSocket se cierra con 4403 al vencer el token.
- **Paginación:** por valor y no por posición, para que una orden nueva no repita ni salte filas.

## Límites conocidos

- El PubSub y el límite de intentos viven en memoria: sirven para un proceso. Con varios hace falta Redis.
- En disco, las subidas que nunca se registran como evidencia no se borran solas. En S3 las borra la regla de `pending/`.
- `npm audit` marca cuatro avisos altos en dependencias de la CLI de Prisma 7 (`effect` y `mysql2`), que el servidor no usa al atender peticiones.
