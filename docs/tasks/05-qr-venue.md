# 05 · Pantalla QR dinámico del local

- Estado: pendiente
- Fase: paralela (O2)
- Ejecutor: free (OpenCode gratuito)
- Depende de: 03
- Rama: feat/05-qr-venue
- SHA base: (lo completa el coordinador al asignarla)
- Asignada a: (agente y pane de Herdr)

## Objetivo

Que un supervisor abra en cualquier pantalla del local una pantalla con un QR que cambia cada
pocos segundos. El trabajador lo escanea con su teléfono, el servidor lo consume como token de
un solo uso y queda ligado a esa sede. Al terminar debe existir la pantalla, el endpoint que
emite el token y la renovación automática.

## Contrato (obligatorio)

### `POST /api/qr/issue`

- Requiere permiso `qr:manage` en la sede activa de la sesión (supervisor o admin).
- Crea en `qr_tokens`: `venue_id` = sede de la sesión, `token_hash` = SHA-256 de un token
  aleatorio de 32 bytes en base64url, `issued_at` = ahora, `expires_at` = ahora + 60 s.
  **El token en claro se devuelve una sola vez y solo se guarda su hash.**
- Respuesta 200: `{ token: string; expiresAt: number }`.

### Pantalla del local

- Ruta: `/venue/qr` (página React). Requiere sesión con `qr:manage`.
- Pide un token nuevo a `POST /api/qr/issue` al cargar, y **cada 30 s** (la mitad de la vida
  del token), con un temporizador visible de cuenta regresiva.
- Dibuja el QR del token con `qrcode-generator` (**ya está instalado**, versión 2.0.4, sin
  dependencias): `qrcode(typeNumber, errorCorrectionLevel)` y luego `createSvgTag()` o
  `createDataURL()`. Tipo 0 y nivel de corrección M alcanzan de sobra para un token de 32 bytes.
  **No instales nada más.** Como alternativa al SVG, el texto del token en grande y agrupado
  puede mostrarse debajo como respaldo.
- Muestra la sede activa y un aviso: "Muestra en una pantalla visible del local".
- No mostrar nunca el token de otro local: el token se pide con la sesión del supervisor y la
  sede sale de la sesión.

## Fuera de alcance (no tocar)

- `package.json`, lockfile, `db/schema.ts`, `db/migrations/`, `env.ts`, `vite.config.ts`, CI.
- `auth.ts`, `shared/**`, `routes/api/marks/**` (tarjeta 03).
- La lectura del QR en el teléfono (tarjeta 04) y el consumo del token en `POST /api/marks`
  (tarjeta 03).

## Criterios de aceptación

- [ ] `POST /api/qr/issue` exige sesión y permiso `qr:manage` (401 y 403 probados).
- [ ] El token caduca a los 60 s y el hash es lo único que queda en la base.
- [ ] La pantalla renueva el token cada 30 s y muestra la cuenta regresiva.
- [ ] Un supervisor de la sede A no puede emitir tokens de la sede B.
- [ ] La pantalla es legible a 2 metros (texto grande, contraste alto) y funciona en móvil y
      escritorio sin overflow.
- [ ] `vp check`, `vp test` y `vp build` en verde.

## Pruebas requeridas

- De API: 401 sin sesión, 403 sin `qr:manage`, 200 con permiso, y que en la base solo quede
  el hash (verificable con un test de integración o una consulta manual documentada).
- Manual: pantalla abierta, token que cambia, captura en `.tmp/`.

## Recursos exclusivos

- Puerto de desarrollo: 5105.

## Contexto

- Lee: `AGENTS.md`, `docs/PLAN.md` (§7), `db/schema.ts` (tabla `qr_tokens`),
  `shared/auth/session.ts`, `shared/rbac.ts`.
- La tabla `qr_tokens` ya está creada con su check de expiración.
- Estilo: CSS por feature, sin framework. La pantalla se mira a distancia: tipografía grande,
  fondo oscuro y un único elemento protagonista.

## Entrega (la completa el trabajador)

- Estado: hecho
- SHA final: `8a78dae` — commit de implementación
  (`feat(qr): pantalla QR dinámico del local con token de un solo uso`). La sección de
  entrega se cerró en `dc2a446` y la rama quedó con el merge del `main` actual en
  `9528ee1` (trae `qrcode-generator` 2.0.4 y la ola O1 ya integrada). Con ese merge, la
  diferencia de la rama contra `main` es exactamente esta tarjeta.

- Archivos tocados:

  - `routes/api/qr/issue.ts` (nuevo): `POST /api/qr/issue`. Exige `qr:manage` con
    `requirePermission`, así que responde 401 sin sesión, 403 `FORBIDDEN` sin permiso y
    403 `VENUE_REQUIRED` sin sede activa. Inserta en `qr_tokens` con `venue_id` de la
    sesión, `token_hash` = `hashQrToken(token)` (SHA-256 en hexadecimal, el mismo helper
    que consume la tarjeta 03), `issued_at` = ahora y `expires_at` = ahora + 60 s. El
    token en claro son 32 bytes aleatorios en base64url y se devuelve una sola vez: en la
    base solo queda su hash.
  - `src/lib/qr/venue.ts` (nuevo): ruta `/venue/qr`, vida del token (60 s), renovación
    (30 s) y las cuentas puras de la cuenta regresiva y del token agrupado.
  - `src/lib/qr/draw.ts` (nuevo): QR con `qrcode-generator` 2.0.4 (`qrcode(0, "M")` y
    `createSvgTag`). Valida que el token sea base64url antes de convertirlo en marcado.
  - `src/features/qr/VenueQrScreen.tsx` (nuevo): la pantalla. Pide token al cargar y cada
    30 s, muestra la cuenta regresiva, la sede activa, el aviso "Muestra en una pantalla
    visible del local" y el token en grande agrupado como respaldo. Sin `qr:manage`
    avisa y no emite token; sin sesión muestra el login y con varias sedes, el selector.
  - `src/features/qr/styles/qr.css` (nuevo): estilos por feature, tipografía grande y
    fondo oscuro para leerlo a 2 metros.
  - `src/App.tsx` (modificado): elige la pantalla QR cuando la ruta es `/venue/qr`.
  - `src/lib/api.ts` (modificado): ruta `/api/qr/issue` en la unión de `ApiPath` y
    `issueQrToken()`.
  - `tests/qr-venue.test.ts` (nuevo): unitarios del dibujo del QR (incluye la zona
    silenciosa de 4 módulos) y de las reglas de la cuenta regresiva.
  - `tests/api/qr.http.mjs` (nuevo): pruebas HTTP del endpoint contra el servidor local.
  - `docs/tasks/05-qr-venue.md` (modificado): esta entrega.
  - `package.json` y `package-lock.json`: los tocó solo el merge de `main` (commit
    `12c58d5`, que agrega `qrcode-generator` 2.0.4); la tarjeta no los modifica.

- Comandos ejecutados y resultado:

  - `git merge main --no-edit` (dos veces: al empezar y otra vez al final, porque `main`
    ya traía la ola O1 integrada) → sin conflictos en el primero; en el segundo hubo
    tres conflictos triviales resueltos así: `src/App.tsx` y `src/lib/api.ts` se
    quedaron con la versión de la rama (que es un superconjunto de la de `main`) y
    `docs/SESSION_HANDOFF.md` con la de `main` (esta tarjeta no lo toca). Commit
    `9528ee1`.
  - `vp install` → `added 1 package`. Versión verificada: 2.0.4.
  - `vp env exec -- npx void prepare`, `vp env exec -- npx void db push` y
    `vp env exec -- npx void db seed --yes` → base local lista (2 sedes, 4 personas de
    ejemplo).
  - `vp check` → verde: 118 archivos formateados, 88 sin errores de lint ni de tipos.
  - `vp test` → verde: 14 archivos, 88 pruebas.
  - `vp build` → verde: cliente y SSR, PWA generada (`dist/client/sw.js`, 10 entradas
    precacheadas).
  - `vp dev --port 5105` + `node --test tests/api/qr.http.mjs` → 10/10 en verde: 401 sin
    sesión; 403 `FORBIDDEN` sin `qr:manage` (trabajador de centro y de norte); 403
    `VENUE_REQUIRED` sin sede activa; 200 con `{ token, expiresAt }`; token de 43
    caracteres base64url; tokens distintos en cada emisión; en la base solo queda el hash
    (`token_hash` = SHA-256 del token, `expires_at - issued_at` = 60 000 ms, `used_at`
    nulo y el token en claro no aparece en ninguna columna de `qr_tokens`); la sede sale
    de la sesión (un `venueId` en el cuerpo se ignora) y el token se guarda en la sede
    activa, que cambia al cambiar de sede.
  - Verificación visual con navegador (`.tmp/qr-venue-visual.mjs`): escritorio 1440×900 y
    móvil 390×844 sin desbordamiento horizontal (`scrollWidth` = `innerWidth` en ambos),
    cuenta regresiva que baja de 60 s, token distinto tras la renovación de 30 s, sede y
    aviso visibles, y el trabajador sin permiso ve "Tu rol en Sucursal Centro (ejemplo)
    no permite emitir el QR del local."
  - Verificación de escaneo (`.tmp/qr-scan-screen.mjs`): el QR de la pantalla, rasterizado
    por el navegador, lo lee `@zxing/library` (el mismo lector que el teléfono en la
    tarjeta 04) y devuelve exactamente el token emitido.
  - Interoperabilidad con la tarjeta 03 (`.tmp/qr-consume-check.mjs`): el token emitido
    por `POST /api/qr/issue` se consume en `POST /api/marks` con 201 y garantía `medium`,
    y su reuso responde 409 `CONFLICT`.
  - El servidor de desarrollo quedó detenido; no se hizo push, merge ni deploy.

- Capturas (rutas en `.tmp/`):

  - `.tmp/capturas/qr-venue-escritorio-1.png`, `.tmp/capturas/qr-venue-escritorio-2.png`
  - `.tmp/capturas/qr-venue-movil-1.png`, `.tmp/capturas/qr-venue-movil-2.png`
  - `.tmp/capturas/qr-venue-sin-permiso.png`

- Riesgos, dudas y decisiones pendientes:

  1. **Zona silenciosa del QR (corregido en esta tarjeta):** el margen de `createSvgTag`
     va en las mismas unidades que el módulo, no en módulos. Con `margin: 4` el código
     quedaba sin zona silenciosa y `@zxing/library` no lo leía. Ahora se usa
     `margin = cellSize * 4` (4 módulos) y hay un test de regresión en
     `tests/qr-venue.test.ts`.
  2. **La cuenta regresiva usa el reloj del navegador**, no el `expiresAt` del servidor:
     el del teléfono puede estar desfasado y el token caduca igual en el servidor (60 s
     desde que se emitió). La respuesta del servidor solo lleva `token` y `expiresAt`
     (contrato cerrado), así que el cliente deriva el TTL de `QR_TOKEN_TTL_MS`: si
     cambia el TTL del servidor hay que tocar `src/lib/qr/venue.ts` o ampliar el
     contrato de la respuesta.
  3. **Ruta `/venue/qr` dentro del mismo PWA del trabajador:** la app es una SPA sin
     router, así que `src/App.tsx` decide por `window.location.pathname`. No hay enlace
     a la pantalla desde la navegación del trabajador porque la tarjeta no lo pide: el
     supervisor abre `/venue/qr` directamente en la pantalla del local.
  4. **Tokens caducados acumulados:** cada renovación deja una fila en `qr_tokens` (2
     filas por minuto y por pantalla abierta). Nada borra los expirados: la tabla solo
     los marca como usados al consumirse. Una pantalla abierta muchas horas hace crecer
     la tabla. Queda para una tarjeta de mantenimiento.
  5. **Sin límite de emisiones:** `POST /api/qr/issue` no tiene tope por sesión. El
     permiso `qr:manage` ya limita quién emite, pero un supervisor puede pedir tokens sin
     límite. No se añadió porque el contrato no lo pide.
  6. **`qr_tokens` no tiene índice por `issued_at`** (solo por `(venue_id, expires_at)`):
     las consultas de limpieza futureñas no tendrían índice propio.
  7. **El SVG del QR se inserta con `dangerouslySetInnerHTML`**: es el único camino que
     ofrece `qrcode-generator` (`createSvgTag`), y el token se valida como base64url
     antes de convertirlo, así que no puede inyectar marcado.
  8. **No se tocó `docs/SESSION_HANDOFF.md`:** lo actualiza el coordinador al integrar,
     y hay otra rama corriendo en paralelo.
  9. **Modelo:** se usó el modelo gratuito de la sesión tal cual
     (`minimax-m3.1-flash-free`); no hubo cambio de modelo porque el actual seguía
     respondiendo y no hubo errores de cuota. Nada quedó a medias.
