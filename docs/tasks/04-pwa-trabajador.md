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

- SHA final:
- Archivos tocados:
- Comandos ejecutados y resultado:
- Capturas (rutas en `.tmp/`):
- Riesgos, dudas y decisiones pendientes:
