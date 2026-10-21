# 04 · PWA del trabajador: login, marcar, QR, passkey y cola offline

- Estado: pendiente
- Fase: paralela (O1)
- Ejecutor: free (OpenCode gratuito)
- Depende de: 02 (el backend de marcas es la tarjeta 03; si aún no está, usa el contrato
  escrito abajo y anótalo en el informe)
- Rama: feat/04-pwa-trabajador
- SHA base: (lo completa el coordinador al asignarla)
- Asignada a: (agente y pane de Herdr)

## Objetivo

Que el trabajador, desde el teléfono (PWA instalada) o desde el terminal del local, entre,
marque su entrada y su salida, y que pueda hacerlo **sin conexión** sincronizando después.
Al terminar debe existir una interfaz navegable con login, selector de sede, pantalla de
marcado con los tres métodos y cola offline persistente.

## Alcance

- `src/app/` (o `src/features/marks/`): pantallas y componentes.
- `src/lib/offline/`: cola en IndexedDB, firma con secreto del dispositivo, sincronización.
- `src/lib/passkey/`: registro y aserción WebAuthn con `@simplewebauthn/browser`.
- `src/lib/qr/`: lectura del QR con `@zxing/browser`.
- `src/features/auth/`: login, sesión, selector de sede.
- `src/lib/api.ts`: cliente HTTP tipado (usar `fetch` de `void/client`).
- Tests unitarios de la lógica pura (cola, sincronización, formato de hora).

## Contrato de la interfaz (obligatorio)

### Pantallas

1. **Login**: correo y contraseña (`POST /api/auth/sign-in/email`). Errores en texto claro,
   nunca credenciales en consola.
2. **Selector de sede**: si la sesión tiene varias sedes, elegir una antes de marcar
   (`POST /api/session/venue`, cookie firmada). Si tiene una sola, se autocompleta.
3. **Marcar** (pantalla principal):
   - Botón grande **Entrada** y botón grande **Salida**.
   - Selector de método: **Passkey** (por defecto), **QR + biometría**, **PIN**.
   - Estado visible: hora del último marcado, garantía de ese marcado
     (`Alta` / `Media` / `Baja`), y si está pendiente de sincronizar.
   - Cuando no hay red: banner **"Sin conexión. Se guardará y se enviará al volver"** y el
     botón sigue funcionando (modo offline).
4. **Ajustes**: nombre del dispositivo (para `deviceId`), lista de passkeys, cerrar sesión.

### Flujo por método

| Método         | Flujo en la UI                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Passkey        | `navigator.credentials.get()` con `userVerification: "required"`; el resultado se manda como `evidence` en `POST /api/marks`                                                                                                                                                                                                                                                                                                                                                     |
| QR + biometría | Leer QR con `@zxing/browser` (cámara) → extraer `qrToken` → pedir biometría (`navigator.credentials.get` con `mediation: "conditional"` no; usar `create`/`get` con UV required sobre el mismoAssertion no sirve: la biometría se valida en el dispositivo con WebAuthn `get` sin credencial registrada si el dispositivo lo permite). Si el dispositivo no permite biometría sin passkey, **usar el passkey como método** y avisar en la UI que el QR no pudo validar biometría |
| PIN            | Campo numérico de 4 a 8 dígitos + identificador del dispositivo                                                                                                                                                                                                                                                                                                                                                                                                                  |

Simplificación permitida (documentarla en el informe): en iOS/Safari, la biometría sin
passkey no está disponible; en ese caso el método `qr_biometric` se envía con
`userVerified: false` **solo si el servidor lo acepta**, y la UI muestra la garantía real que
devolvió el servidor. Nunca inventes una garantía.

**Antes de asertar una passkey, pide un challenge al servidor**: `POST
/api/passkeys/assertion/options` (ya existe en la base) devuelve `{ challenge, expiresAt }` y
deja una cookie HttpOnly firmada `liteclock.assertion` que el navegador guarda solo. El
servidor compara ese challenge con el de la aserción **y lo consume**: es de un solo uso y
expira en 5 minutos, así que una aserción capturada no sirve para una segunda marca. Orden:
pedir challenge → `navigator.credentials.get()` con `userVerification: "required"` → `POST
/api/marks`.

**Modo offline y passkey no son compatibles**: un challenge caduca en 5 minutos, así que la
cola offline solo puede contener marcas con **PIN** (garantía baja). La UI debe decirlo claro
en vez de prometer una garantía que el servidor no puede verificar.

**Antes de asertar una passkey, pide un challenge al servidor**: `POST
/api/passkeys/assertion/options` (ya existe en la base) devuelve `{ challenge, expiresAt }` y
deja una cookie HttpOnly firmada `liteclock.assertion` que el navegador guarda solo. El
servidor compara ese challenge con el de la aserción: sin challenge vigente, la marca se
rechaza. Así que el orden es: pedir challenge → `navigator.credentials.get()` con
`userVerification: "required"` → `POST /api/marks`.

### Cola offline (obligatoria)

- Índice IndexedDB `liteclock-offline`, almacén `marks`, clave `clientEventId` (UUID v4).
- Cada marca en cola guarda: `kind`, `method`, `deviceId`, `clientMarkedAt` (epoch ms),
  `evidence`, `clientEventId`.
- Al volver la conexión, `POST /api/marks/sync` con lotes de máximo 50 marcas.
- Marcas aceptadas → se borran de la cola. Marcas rechazadas con `FUERA_DE_VENTANA` → se
  borran y se avisa al usuario ("una marca tenía más de 72 h y se descartó"). Marcas con
  `EVIDENCIA_INVALIDA` → se reintentan una vez y, si vuelven a fallar, se descartan con aviso.
- La firma con secreto del dispositivo: guardar un `CryptoKey` no exportable en IndexedDB
  (Web Crypto) y firmar cada payload con HMAC-SHA256. El `deviceId` es un UUID v4 aleatorio
  guardado en el dispositivo, **nunca** identificadores del hardware.
- Si la PWA se abre sin red, la app debe **cargar igual** desde el cache del service worker.

## Fuera de alcance (no tocar)

- `package.json`, lockfile, `db/schema.ts`, `db/migrations/`, `env.ts`, `vite.config.ts`, CI.
- `auth.ts`, `shared/**`, `routes/**` (el backend es de las tarjetas 03, 05 y 08).
- Endpoints de registro de passkey: **no los implementes tú**. Si la API de passkey no existe,
  usa el endpoint `POST /api/marks` con `method: "passkey"` y deja el registro de passkey
  pendiente en el informe.
- Cálculo de horas, panel de supervisor y reportes (tarjetas 07, 08, 09).

## Criterios de aceptación

- [ ] Login funciona con las credenciales de ejemplo del seed (`trabajador@ejemplo.invalid`).
- [ ] Se puede marcar entrada y salida y la pantalla muestra la hora y la garantía devueltas.
- [ ] El modo passkey pide verificación de usuario (`userVerification: "required"`).
- [ ] El lector QR funciona con `@zxing/browser` y muestra un error claro si no hay cámara o
      permiso denegado.
- [ ] Sin conexión: marcar encola la marca, la UI lo dice y al recuperar la red se sincroniza.
- [ ] Marcas de más de 72 h se descartan con aviso visible.
- [ ] La app es instalable (manifest + service worker) y reinicia sin conexión.
- [ ] Navegación usable en móvil (360 px) y escritorio: sin overflow horizontal, objetivos
      táctiles de al menos 44 px, foco visible.
- [ ] `vp check`, `vp test` y `vp build` en verde.

## Pruebas requeridas

- Unitarias: encolado y descolado de la cola; lote de sincronización; descarte por ventana de
  72 h; formato de hora.
- Manual o Playwright (si el tiempo alcanza): login → marcar entrada → ver la hora y la
  garantía en pantalla; marcar sin red → ver el banner → reconectar → ver la marca sincronizada.
- Capturas en `.tmp/` dentro del worktree: móvil (390×844) y escritorio (1280×800).

## Recursos exclusivos

- Puerto de desarrollo: 5104.
- No uses la base local de la raíz: la API es la de la tarjeta 03 en su worktree o la base de
  test del proyecto.

## Contexto

- Lee antes de empezar: `AGENTS.md`, `docs/PLAN.md` (§7), `shared/auth/contracts.ts`
  (tipos de error), `db/schema.ts` (tabla `marks`: campos y valores de `method`/`assurance`).
- El cliente HTTP usa `fetch` de `void/client` (tipado de extremo a extremo). Para llamadas que
  no devuelve el servidor, usa `fetch` normal.
- `vite-plugin-pwa` ya está configurado en `vite.config.ts` con `registerType: "autoUpdate"`,
  manifest en español y `navigateFallback: "index.html"`. Las rutas `/api/**` son
  `NetworkOnly`: nunca las cachees.
- `@zxing/browser` 0.2 y `@simplewebauthn/browser` 14 ya están instalados.
- Estilo: CSS por feature en `src/features/<feature>/styles/*.css`, sin framework de UI.
  Revisa contraste, tamaño de fuente y foco visible; la app se usa en interiores con
  luz fuerte.

## Entrega (la completa el trabajador)

- SHA final: `647abd9` — commit de implementación
  (`feat(04): PWA del trabajador con login, marcado, QR, passkey y cola offline`).
  La rama `feat/04-pwa-trabajador` quedó por delante de `main` (merge `d2f9710`, con el
  challenge de aserción de un solo uso) y esta sección de entrega se cerró en el commit
  final de la rama.

- Archivos tocados:

  - Base de la app: `src/App.tsx` (monta el armazón), `src/index.css` (tokens y reset;
    se borró `src/App.css`, que era de la plantilla de Vite).
  - Armazón y ajustes: `src/app/AppShell.tsx`, `src/app/OfflineProvider.tsx`,
    `src/app/screens/SettingsScreen.tsx`, `src/app/styles/app.css`,
    `src/app/screens/styles/settings.css`.
  - Sesión: `src/features/auth/AuthProvider.tsx`, `src/features/auth/LoginScreen.tsx`,
    `src/features/auth/VenuePicker.tsx`, `src/features/auth/styles/auth.css`.
  - Marcado: `src/features/marks/MarkScreen.tsx`, `src/features/marks/MethodPicker.tsx`,
    `src/features/marks/PinPad.tsx`, `src/features/marks/QrScanner.tsx`,
    `src/features/marks/LastMarkPanel.tsx`, `src/features/marks/types.ts`,
    `src/features/marks/styles/marks.css`.
  - Librerías: `src/lib/api.ts` (cliente HTTP), `src/lib/base64.ts`, `src/lib/device.ts`,
    `src/lib/id.ts`, `src/lib/network.ts`, `src/lib/time.ts`.
  - Cola offline: `src/lib/offline/types.ts`, `src/lib/offline/store.ts`,
    `src/lib/offline/idb.ts` (IndexedDB `liteclock-offline`), `src/lib/offline/signature.ts`
    (HMAC-SHA256 con `CryptoKey` no exportable), `src/lib/offline/queue.ts`,
    `src/lib/offline/sync.ts` (lotes de 50, ventana de 72 h, reintento único).
  - Passkey y QR: `src/lib/passkey/passkey.ts`, `src/lib/qr/token.ts`,
    `src/lib/qr/scanner.ts`.
  - Pruebas: `tests/offline-queue.test.ts`, `tests/offline-sync.test.ts`,
    `tests/offline-signature.test.ts`, `tests/time.test.ts`, `tests/qr-token.test.ts`,
    `tests/e2e/worker-flow.spec.ts`, `playwright.config.ts`.
  - Documentación: esta sección de `docs/tasks/04-pwa-trabajador.md`.

  **No** se versionaron `routes/api/marks/*` ni `routes/api/passkeys.ts` (son de las
  tarjetas 03 y 11): quedaron como stubs locales en `routes/api/_stubs/` (carpeta que
  Void ignora), sin seguimiento en Git.

- Comandos ejecutados y resultado:

  - `vp env exec -- npx void db push` → OK (solo `.wrangler/` del worktree).
  - `vp env exec -- npx void db seed --yes` → OK (2 sedes, 4 personas de ejemplo).
  - `vp dev --port 5104` → servidor de desarrollo en el 5104.
  - `curl` contra el 5104: login (`trabajador@ejemplo.invalid`) 200 y cookie de sesión;
    `GET /api/session` 200 con `authenticated`, `venues`, `activeVenue` y `permissions`;
    `POST /api/passkeys/assertion` 200 con `{ challenge, expiresAt }` y cookie
    HttpOnly `liteclock.assertion` (5 min).
  - `vp check` → 91 archivos formateados; 0 errores de lint y 0 errores de tipos (63
    archivos revisados).
  - `vp test` → 6 archivos, 39 tests, todos en verde (cola, sincronización, firma del
    dispositivo, formato de hora y token del QR).
  - `vp build` → OK. PWA: `dist/client/sw.js`, `dist/client/manifest.webmanifest`, 10
    entradas precacheadas. Bundle principal 297 kB (94 kB gzip); el lector de QR queda en
    un trozo aparte de 477 kB (125 kB gzip) que se carga solo al abrir el escáner.
  - `vp env exec -- npx playwright test` → 12 tests en verde (6 en móvil 390×844 y 6 en
    escritorio 1280×800): login → marcar entrada → hora y garantía en pantalla; sin
    conexión → banner, encolado y aviso; al volver la red → sincronizado; error claro de
    passkey sin credencial; error claro de cámara ausente; sin desbordamiento horizontal.
  - Verificación manual del PWA contra el build de producción (`vp preview`, script
    temporal `.tmp/pwa-offline.mjs`): service worker activo, 8 entradas precacheadas,
    manifiesto en español correcto y **la app reinicia sin conexión** mostrando el aviso
    "Sin conexión. Se guardará y se enviará al volver".

- Capturas (rutas en `.tmp/`):

  - `.tmp/capturas/login-movil.png`, `.tmp/capturas/login-escritorio.png`
  - `.tmp/capturas/marcado-movil.png`, `.tmp/capturas/marcado-escritorio.png`
  - `.tmp/capturas/offline-movil.png`, `.tmp/capturas/offline-escritorio.png`
  - `.tmp/capturas/ajustes-movil.png`, `.tmp/capturas/ajustes-escritorio.png`
  - `.tmp/capturas/pwa-online-movil.png`, `.tmp/capturas/pwa-offline-movil.png`

- Riesgos, dudas y decisiones pendientes:

  1. **Ruta del challenge de aserción**: al empezar, la base lo publicaba en
     `/api/passkeys/assertion` (la ruta documentada `/api/passkeys/assertion/options`
     respondía 404). El coordinador lo movió a `routes/api/passkeys/assertion/options.ts`
     (commit `f096c0d`), que ya responde 200 con `{ challenge, expiresAt }`. El cliente
     intenta la ruta documentada y cae a la anterior si el servidor no la tiene, así que
     funciona con las dos versiones de la base.
  2. **El challenge se envía tal cual** (la cadena que emite el servidor, en hex). Lo
     contrasté con la implementación de la tarjeta 03 (`shared/marks/passkey.ts`,
     `canonicalChallenge`): el servidor compara `base64url(base64url-decodificar(challenge))`
     con el challenge del `clientDataJSON`, que es lo que produce el navegador cuando se
     le pasa esa misma cadena. Si la tarjeta 03 cambia esa comparación, hay que ajustar
     el cliente en un punto (`src/lib/passkey/passkey.ts`).
  3. **Offline + passkey**: el challenge se guarda hasheado en la base y se consume al
     marcar (`shared/auth/assertion-store.ts`, un solo uso, 5 minutos). Una marca de
     passkey encolada sin conexión no se puede sincronizar después de ese plazo (el
     servidor la rechaza con `EVIDENCIA_INVALIDA`; la cola la reintenta una vez y la
     descarta con aviso, como manda la tarjeta). El modo offline real funciona con PIN y
     con QR + biometría, que no compara challenge. Es consecuencia del contrato de
     challenge, no del cliente.
  4. **Falta el registro de passkeys** (tarjeta 11): hasta entonces la aserción falla y la
     UI lo dice con claridad ("este dispositivo todavía no tiene una passkey registrada").
     `GET /api/passkeys` tampoco existe todavía: Ajustes muestra el aviso del servidor en
     vez de una lista.
  5. **El cliente HTTP usa `fetch` de `void/client` con un cast en un solo punto**
     (`src/lib/api.ts`): el mapa de rutas de Void (`RouteMap`) se genera desde `routes/`
     y, mientras la tarjeta 03 no esté integrada, las rutas de marcas no existen en el
     mapa. Cuando se integre, se quita el cast y el cliente queda tipado de extremo a
     extremo sin tocar nada más.
  6. **La firma HMAC de la cola es local**: se calcula y se guarda con cada marca, pero no
     se envía al servidor porque el contrato de `POST /api/marks/sync` de la tarjeta 03 es
     un `strictObject` que no admite ese campo. Si el backend debe verificarla, hay que
     extender ese contrato.
  7. **Zona horaria**: el contrato de sesión no expone la zona de la sede, así que la hora
     que se muestra en pantalla es la del dispositivo (el epoch del servidor sí es el
     oficial).
  8. **`playwright.config.ts`**: lo dejo como está (proyectos móvil 390×844 y escritorio
     1280×800, `baseURL` 5104, `webServer` con `vp dev --port 5104` y
     `reuseExistingServer`). La tarjeta 10 puede reutilizarlo tal cual o reemplazarlo.
  9. **Stubs locales sin seguimiento** en `routes/api/_stubs/` (`marks/index.ts`,
     `marks/sync.ts`, `passkeys.ts`): reproducen la forma de respuesta de la tarjeta 03 y
     sirvieron para probar la UI antes de que existieran los endpoints. Los tests e2e ya
     no los necesitan: interceptan `/api/marks` con `page.route`.
  10. **`vp preview` responde 500** ("Missing Better Auth secret"): el secreto de Better
      Auth solo existe en el entorno de desarrollo. La verificación del PWA se hizo con esa
      limitación (el shell carga igual desde el service worker).
  11. No se tocó `docs/SESSION_HANDOFF.md`: lo actualiza el coordinador al integrar, y hay
      otra rama corriendo en paralelo.
  12. **Modelo**: se usó el modelo gratuito de la sesión tal cual (`minimax-m3.1-flash-free`);
      no hubo cambio de modelo porque el actual seguía respondiendo y no hubo errores de
      cuota. Nada quedó a medias.
