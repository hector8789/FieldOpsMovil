# FieldOps

SaaS para empresas que atienden órdenes de servicio en campo. El administrador reparte y sigue el trabajo desde un panel web, el técnico lo actualiza desde su teléfono, el cliente pide servicios y sigue su avance, y cada cambio de estatus aparece en el panel sin refrescar.

Proyecto de portafolio en TypeScript estricto: React Native, Node.js, GraphQL y Apollo sobre un solo contrato de API.

![Panel de administración](dashboard/docs/capturas/3-panel.png)

## Estado actual

Primera versión, 27 de diciembre de 2026. Esta tabla es la referencia de lo que ya se puede usar.

| Parte | Estado |
|---|---|
| `docs/` contrato GraphQL, modelo Prisma y matriz de transiciones | Listo |
| `server/` Apollo Server, Prisma y PostgreSQL | Funciona, con datos de prueba y pruebas propias ([detalle](server/README.md)) |
| `dashboard/` panel de administración | Funciona, comprobado contra `server/` |
| `mobile/` app del técnico y del cliente con Expo | Funciona en el navegador, comprobada contra `server/`. Las pantallas del técnico se probaron además en un emulador de Android con cámara virtual ([detalle](mobile/README.md)). Falta probarla en un teléfono físico y en iOS |

| App del técnico | Panel en el mismo momento |
|---|---|
| ![App del técnico](dashboard/docs/capturas/5-app-tecnico.png) | ![Panel con el cambio recibido](dashboard/docs/capturas/6-panel-junto-a-app.png) |

## Qué hace la app del técnico hoy

- **Sus órdenes.** Solo ve las que tiene asignadas, con búsqueda, filtros y paginación por cursor.
- **UI optimista.** El estatus cambia al tocar el botón. Si la red falla, la app reintenta, revierte el cambio y ofrece repetirlo.
- **Evidencia.** Notas y fotos desde la galería, con subida al servidor.
- **Tiempo real.** Los cambios que hace el administrador aparecen sin recargar.

## Qué hace la app del cliente hoy

| Sus órdenes | Solicitud | Evidencia compartida |
|---|---|---|
| ![Órdenes del cliente](mobile/capturas/cliente-lista.jpg) | ![Solicitud de servicio](mobile/capturas/cliente-solicitud.jpg) | ![Orden terminada con evidencia](mobile/capturas/cliente-detalle.jpg) |

- **Solo lo suyo.** Ve las órdenes de su empresa y la evidencia que el administrador marca como visible. El motivo de una pausa y las notas internas no le llegan: lo filtra el servidor, no la app.
- **Solicitudes.** Pide un servicio con su dirección habitual ya escrita y lo cancela mientras no tenga técnico.
- **Tiempo real.** Ve al momento quién lo atiende, cada cambio de estatus y la evidencia que le comparten.

## Qué hace el panel hoy

| Ficha de un cliente | Alta de un usuario |
|---|---|
| ![Edición de un cliente con su ubicación](dashboard/docs/capturas/7-clientes.png) | ![Alta de una cuenta con rol Cliente](dashboard/docs/capturas/8-usuarios.png) |

- **Cambios en vivo.** Una suscripción GraphQL por WebSocket actualiza la fila, el detalle y la actividad. Unos instantes después se recalculan las métricas y los totales.
- **Métricas.** Activas, urgentes, sin asignar, atrasadas, completadas hoy y tiempo promedio. «Hoy» se calcula en la zona horaria de la empresa.
- **Lista de órdenes.** Búsqueda por folio, título, cliente o dirección, filtros por estatus, prioridad y técnico, y paginación por cursor.
- **Mapa.** Los mismos filtros que la lista, con un pin por orden según su estatus y una marca en las urgentes. Los pines que se taparían se agrupan, y cada cambio en vivo actualiza el suyo. Muestra hasta 100 órdenes, las de cita más próxima.
- **Gestión.** Crear órdenes, asignar técnico y cambiar estatus o prioridad, con UI optimista que se revierte si el servidor rechaza el cambio.
- **Clientes.** Alta, edición y baja, con búsqueda, datos de contacto y dirección habitual con su pin. Un cliente inactivo conserva sus órdenes y no admite nuevas.
- **Usuarios.** Alta de técnicos, clientes y administradores con una contraseña inicial aleatoria que se muestra una sola vez para compartirla. Desactivar una cuenta cierra sus sesiones; el servidor lo impide si es el último administrador o un técnico con órdenes activas.
- **Evidencia para el cliente.** Cada nota o foto nace interna, y una casilla decide si el cliente la ve.
- **Cortes de conexión.** El panel avisa, se reconecta solo y recupera los cambios que ocurrieron mientras tanto.
- **Sesión.** Sigue abierta cuando vence el token o se reinicia el servidor. Access token en memoria y renovación única compartida entre peticiones simultáneas. Solo entra el rol Admin.

El fondo del mapa es de [OpenStreetMap](https://www.openstreetmap.org/copyright) y no necesita cuenta ni clave. Su servidor público [no garantiza disponibilidad](https://operations.osmfoundation.org/policies/tiles/), así que para un uso comercial se cambia de proveedor con `VITE_MAP_TILE_URL` y `VITE_MAP_ATTRIBUTION`. Si el fondo no carga, los pines siguen funcionando. Al crear una orden en una dirección distinta a la del cliente, el administrador pone el pin en el mapa. Si falta, como en las solicitudes a una dirección nueva, la orden sale en la lista, el mapa indica cuántas faltan y el pin se agrega desde el detalle. FieldOps no busca direcciones, para no enviar datos de los clientes a otro servicio.

## Arquitectura

```mermaid
flowchart LR
  subgraph Clientes
    D["Dashboard<br/>React, Vite, Apollo Client"]
    M["App del técnico y del cliente<br/>React Native, Expo, Apollo Client"]
  end
  C[["docs/schema.graphql<br/>contrato único"]]
  S["Servidor<br/>Node.js, Apollo Server, Prisma"]
  X["Servidor simulado<br/>Apollo Server, datos en memoria"]
  P[("PostgreSQL")]

  C -. genera tipos .-> D
  C -. genera tipos .-> M
  C -. define la API .-> S
  C -. define la API .-> X
  M -- "HTTP y WebSocket" --> S
  D -- "HTTP y WebSocket" --> S
  D -. "opcional, sin base de datos" .-> X
  S --> P
  F[("Fotos<br/>disco local o S3")]
  S -- "firma URLs y valida" --> F
  M -- "sube con URL firmada" --> F
```

### Flujo de un cambio de estatus

```mermaid
sequenceDiagram
  actor T as Técnico
  participant S as Apollo Server
  participant W as Suscripción (WebSocket)
  participant C as Caché de Apollo
  participant P as Panel del Admin

  P->>W: serviceOrderChanged
  T->>S: changeOrderStatus(orderId, expectedVersion, EN_ROUTE)
  S->>S: Valida rol, versión y transición, y guarda en PostgreSQL
  S-->>T: Orden actualizada
  S->>W: Publica la orden y el evento
  W-->>C: ServiceOrder con su id
  C-->>P: Cambian la fila y el detalle
  P->>S: Revalida métricas y lista, una vez por ráfaga
```

### Decisiones

| Decisión | Motivo |
|---|---|
| Caché normalizada por `id` | El evento trae la orden completa, así que la fila cambia sin pedir otra vez la lista |
| Revalidar después de cada ráfaga | La caché no puede deducir totales ni qué órdenes entran o salen de un filtro |
| `expectedVersion` en cada cambio | Si dos personas editan la misma orden, la segunda recibe un aviso en lugar de pisar el cambio |
| Reintentos de red selectivos | Solo se repiten consultas y mutaciones que el servidor puede reconocer como reintento |
| El mapa hace su propia consulta | Muestra todas las órdenes del filtro, no solo la página cargada en la lista. Ambas comparten las mismas órdenes en la caché |
| Tipos generados desde el esquema | Un cambio incompatible en el contrato rompe la compilación y no la demo |

### Carpetas

```
fieldops/
├── docs/                   contrato, ejemplos y transiciones
├── dashboard/
│   ├── src/screens/        pantallas
│   ├── src/components/     piezas visuales
│   ├── src/hooks/          datos, suscripción y mutaciones
│   ├── src/graphql/        operaciones y tipos generados
│   ├── src/lib/            cliente Apollo, caché, sesión y errores
│   ├── demo-server/        servidor simulado, para trabajar sin base de datos
│   ├── scripts/            verificación de punta a punta
│   └── tests/
├── server/
│   ├── src/domain/         transiciones, validación y errores
│   ├── src/services/       casos de uso y transacciones
│   ├── src/resolvers/      GraphQL y rol de cada operación
│   └── prisma/             modelo, migraciones y seed
└── mobile/
    ├── src/screens/        inicio de sesión, lista, detalle y solicitud
    ├── src/components/
    ├── src/hooks/
    ├── src/graphql/        operaciones y tipos generados
    └── src/apollo/         cliente, enlaces y caché
```

## Ejecutar

Necesitas Node.js 22.18 o posterior y Docker, o un PostgreSQL propio.

```bash
# Terminal 1: API en http://localhost:4000/graphql
cd server
cp .env.example .env
npm install
npm run generate
docker compose up -d --wait
npm run db:deploy
npm run db:seed
npm run dev

# Terminal 2: panel en http://localhost:5173
cd dashboard
cp .env.example .env
npm install
npm run dev

# Terminal 3: app del técnico y del cliente
cd mobile
npm install
EXPO_PUBLIC_GRAPHQL_URL=http://localhost:4000/graphql npm run web -- --port 8081
```

Para abrir la app en un teléfono, sigue [su README](mobile/README.md). Sin la variable, la app usa datos simulados.

| Cuenta del seed | Rol | Dónde entra |
|---|---|---|
| `admin@demo.fieldops.dev` | Admin | Panel |
| `tecnico@demo.fieldops.dev` | Técnico | App móvil |
| `cliente@demo.fieldops.dev` | Cliente | App móvil |

La contraseña de todas es `FieldOps-Demo-2027`. Son cuentas ficticias, solo para desarrollo.

### Solo el panel, sin base de datos

```bash
cd dashboard
npm install
npm run demo:server    # terminal 1: servidor simulado en localhost:4100
npm run dev:demo       # terminal 2: panel en http://localhost:5173
```

Entra con `admin@fieldops.test` y `fieldops-demo`. Este servidor guarda los datos en memoria, su autenticación es de juguete y solo escucha en `localhost`.

## API

El contrato documentado está en [`docs/schema.graphql`](docs/schema.graphql), los ejemplos en [`docs/operations.graphql`](docs/operations.graphql) y las reglas de estatus en [`docs/transiciones.md`](docs/transiciones.md).

```graphql
query {
  serviceOrders(first: 15, sort: PRIORITY_DESC, filter: { statuses: [ASSIGNED, EN_ROUTE], search: "hotel" }) {
    totalCount
    pageInfo { hasNextPage endCursor }
    edges { node { id code title status version } }
  }
}

mutation {
  changeOrderStatus(input: { orderId: "ID_DE_LA_ORDEN", expectedVersion: 1, status: EN_ROUTE }) { id status version }
}

subscription {
  serviceOrderChanged {
    type
    order { id code status }
    event { fromStatus toStatus actor { fullName } }
  }
}
```

## Pruebas

```bash
cd dashboard && npm test    # 29 pruebas de caché, sesión, periodo, mapa y pantallas
cd mobile && npm test       # 25 pruebas de los flujos críticos
cd server && npm test       # 58 pruebas con HTTP, WebSocket, PostgreSQL y S3 reales; usa la base fieldops_test
```

La prueba de punta a punta necesita la API y el panel en marcha, y Google Chrome:

```bash
cd dashboard
VERIFY_API=http://localhost:4000/graphql \
VERIFY_ADMIN=admin@demo.fieldops.dev \
VERIFY_TECHNICIAN=tecnico@demo.fieldops.dev \
VERIFY_PASSWORD=FieldOps-Demo-2027 \
npm run verify:live
```

Entra al panel, cambia un estatus como técnico desde fuera del navegador y falla si la página se recarga o si el cambio no aparece en 5 segundos en la lista y en el mapa. En la última ejecución local, con PostgreSQL, apareció en la lista en 48 ms. También guarda las capturas 1 a 4 de `dashboard/docs/capturas/`. Sin esas variables usa el servidor simulado.

## Guía de demo

1. Abre el panel, entra como Admin y comprueba que arriba diga **En vivo**.
2. Pon la app del técnico al lado, abre una orden asignada y toca **Voy en camino**. En el panel, mira **Actividad en vivo** y la barra **En camino**. Sin la app, `verify:live` hace el mismo cambio.
3. Busca `clínica`, filtra por técnico y pulsa una barra de **Activas por estatus**: la lista y el mapa cambian a la vez. Quita los filtros y pulsa un pin con número para ver las órdenes de esa zona.
4. Abre una orden sin asignar, elige un técnico, inicia el trabajo y pausa la orden: la nota es obligatoria.
5. En otra ventana, entra a la app como Cliente y solicita un servicio en una dirección nueva. Aparece en el panel sin recargar: ábrela, pulsa **Ubicar en el mapa** y asígnala. El cliente ve el nombre del técnico al momento.
6. En una orden con evidencia, marca **Visible para el cliente** y mírala aparecer en su app.
7. En **Clientes**, crea uno con su dirección. En **Usuarios**, créale una cuenta con rol Cliente y copia los datos: con ellos ya puede entrar a la app.
8. Vuelve a **Órdenes** y detén la API con Ctrl+C. El panel pasa a **Sin conexión, reintentando** y conserva lo que ya estaba en pantalla. Al arrancarla de nuevo se reconecta sin volver a pedir la contraseña.

## Siguientes pasos

- Probar la app en un teléfono físico, incluida la cámara, y en iOS.
- Restablecer una contraseña olvidada y cambiar la inicial desde la app. Hoy el administrador tiene que crear otra cuenta con otro correo.
