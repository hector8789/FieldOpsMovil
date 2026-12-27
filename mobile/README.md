# FieldOps: app móvil del técnico y del cliente

El técnico ve sus órdenes, cambia su estatus y deja evidencia con fotos y notas. El cliente solicita servicios y sigue los suyos. Cada cambio se ve al instante y se revierte solo si el servidor no lo acepta.

Expo SDK 58 · React Native 0.88 · TypeScript estricto · Apollo Client 4 · React Navigation 7

| Lista | Cambio optimista | Sin conexión |
|---|---|---|
| ![Lista de órdenes](capturas/lista.jpg) | ![Estatus cambiado mientras se guarda](capturas/cambio-optimista.jpg) | ![Cambio revertido con opción de reintentar](capturas/sin-conexion.jpg) |

## Arranque

```bash
cd mobile
npm install
npm start          # abre en iOS, Android o web desde el menú de Expo
```

Sin configurar nada, la app usa un servidor simulado en memoria y lo avisa abajo con «Datos simulados». Desde ahí se puede cortar la red para ver los reintentos. Entra con «Entrar como técnico» o «Entrar como cliente».

Para usar el backend real, levántalo con [su README](../server/README.md) y luego:

```bash
cp .env.example .env
# EXPO_PUBLIC_GRAPHQL_URL=http://localhost:4000/graphql
npm start -- --clear
```

Cuentas del seed: `tecnico@demo.fieldops.dev` y `cliente@demo.fieldops.dev`, contraseña `FieldOps-Demo-2027`. `localhost` cambia según dónde corre la app. Usa la misma dirección aquí y en `PUBLIC_URL` del servidor, que forma las URLs de las fotos:

| Dónde corre la app | Dirección |
|---|---|
| Web o simulador de iOS | `http://localhost:4000` |
| Emulador de Android | `http://10.0.2.2:4000` |
| Teléfono físico | `http://<IP de tu computadora>:4000` |

Una compilación *release* de Android bloquea `http`: publica el servidor con `https`.

| Comando | Qué hace |
|---|---|
| `npm test` | Pruebas de los flujos críticos |
| `npm run typecheck` / `npm run lint` | TypeScript y ESLint |
| `npm run codegen` | Regenera los tipos y el esquema simulado desde `../docs/schema.graphql` |

## Estructura

```
src/
  screens/      Login, lista de órdenes, detalle, solicitud de servicio
  components/   piezas de interfaz, sin acceso directo a la red
  hooks/        useAssignedOrders, useChangeOrderStatus, useAddEvidence, useCreateRequest, useOrderUpdates
  graphql/      operaciones .graphql y tipos generados
  apollo/       cliente, enlaces, caché y persistencia
  auth/         sesión y almacenamiento seguro
  services/     armado de dependencias y fotos
  mocks/        servidor simulado sobre el mismo esquema
  navigation/   React Navigation
```

## Decisiones

- **UI optimista:** `useChangeOrderStatus` escribe el estatus en la orden normalizada, así que lista y detalle cambian juntos. Si el cambio falla, Apollo descarta esa capa y vuelve el valor real. Los botones siguientes salen de `availableTransitions`: las reglas viven solo en el servidor.
- **Roles:** técnico y cliente comparten lista y detalle. El rol solo cambia lo que se ofrece (`useViewer`); qué órdenes, evidencias y transiciones recibe cada uno lo decide el servidor.
- **Conflictos:** cada cambio envía `expectedVersion`. Si otra persona movió la orden, la app la recarga y lo explica.
- **Reintentos:** hasta 4 intentos con espera creciente, solo ante fallos de red o 5xx. Las mutaciones se reintentan solo si el esquema garantiza que repetirlas es seguro.
- **Sesión:** los tokens viven en Keychain o Keystore. El refresh token es de un solo uso, así que las peticiones simultáneas comparten una renovación. Quedarse sin señal no cierra la sesión.
- **Caché:** listas y detalle usan `cache-and-network` y luego `cache-first`; iniciar sesión usa `no-cache` y recargar tras un conflicto, `network-only`. Hay una lista por filtro, con páginas unidas por cursor. La caché confirmada se guarda en disco y se borra al salir. La persistencia es propia porque `apollo3-cache-persist` no declara compatibilidad con Apollo Client 4.
- **Tiempo real:** una suscripción actualiza las órdenes y quita las reasignadas. Al reconectar el WebSocket se vuelven a pedir las consultas activas.
- **Fotos:** se reducen a 1600 px y se convierten a JPEG antes de subir. Si el envío falla, el borrador se conserva con la misma clave para no duplicarlo. Si Android cierra la app con la cámara abierta, al volver se recuperan la foto y el texto en su orden.
- **Teclado:** Android dibuja de borde a borde y no encoge la ventana, así que un solo `KeyboardAvoidingView` en `App.tsx` cubre todas las pantallas.

## Límites conocidos

- Las pantallas del cliente se probaron en el navegador. En Android solo se han recorrido las del técnico.
- Un cambio hecho sin señal se reintenta unos segundos y luego se revierte. No hay cola que sobreviva a cerrar la app.
- Si Android mata la app con la galería abierta, hay que volver a elegir la foto. Con la cámara se recupera.
- La caché en disco no va cifrada. Los tokens sí.
- En web la sesión no se conserva al recargar. La web es solo para demostración.
