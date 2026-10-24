# 11 · Registro y revocación de passkeys (servidor)

- Estado: integrada y verificada en `integration/ola-o4` (local; sin publicar)
- Fase: paralela (O4)
- Ejecutor: free (OpenCode gratuito)
- Depende de: 03
- Rama: feat/11-passkeys
- SHA base: 486c844
- Asignada a: lc-11 (worker, modelo gratuito), pane `lc-11-passkeys`

## Objetivo

Permitir que un trabajador **registre** su passkey (llave física en su teléfono) y que pueda
ver y revocar las suyas. La tarjeta 03 ya verifica aserciones en el momento de marcar; esta
tarjeta cierra el ciclo: crear la credencial y administrarla.

> **Ya está en la base (no lo repitas):** `POST /api/passkeys/assertion/options` emite el
> challenge de aserción, lo guarda en la cookie firmada `liteclock.assertion` y **en la base**
> solo su hash (`assertion_challenges`), para poder consumirlo de un solo uso
> (`shared/auth/assertion-store.ts`). La tarjeta 03 lo consume al verificar la aserción.
> Esta tarjeta cubre el **registro**, el **listado** y la **revocación**.

## Contrato (obligatorio)

### `POST /api/passkeys/register/options`

- Requiere sesión (el trabajador registra **su propia** passkey; nadie más).
- Genera las opciones de registro con `generateRegistrationOptions` de
  `@simplewebauthn/server` v14.
- Guarda el challenge en una cookie firmada o en la sesión para poder verificarlo después
  (máximo 5 minutos). **No** lo guardes en la base: es un dato temporal.
- Respuesta 200: las opciones tal cual las devuelve la librería, más `expiresAt` (epoch ms).

### `POST /api/passkeys/register/verify`

- Cuerpo: `{ credential: <response de la librería>, deviceLabel: string }`.
- Verifica con `verifyRegistrationResponse` de `@simplewebauthn/server`:
  - el challenge debe coincidir con el emitido;
  - el origen (`origin`) debe ser el de esta aplicación;
  - el `rpID` debe ser el dominio actual;
  - `userVerification` debe haber sido **required** (rechaza si no).
- El usuario de la aserción debe ser el de la sesión: rechaza si no coincide.
- Guarda en `passkeys`: `credential_id`, `public_key`, `counter`, `device_type`, `backed_up`,
  `transports`, `aaguid`, `staff_id` = el de la sesión.
- Respuesta 201: `{ id, credentialId, deviceLabel, createdAt }`. Nunca devuelvas la clave
  pública ni el counter al cliente.

### `GET /api/passkeys`

- Lista las passkeys del trabajador de la sesión: `{ id, credentialId, deviceLabel, createdAt,
  lastUsedAt }`. Nunca de otras personas.
- La columna `device_label` **ya existe** (la añadió el coordinador en la migración
  `20261021235230`): guarda ahí el `deviceLabel` del cuerpo. No cambies el esquema.

### `DELETE /api/passkeys/:id`

- Revoca (borra) una passkey **del trabajador de la sesión**. Otra persona → 404.
- Si el trabajador se queda sin passkeys y sin PIN configurado, la cuenta no puede marcar:
  ese caso se comunica al usuario, no se bloquea silenciosamente.

## Fuera de alcance (no tocar)

- `package.json`, lockfile, `db/schema.ts`, `db/migrations/`, `env.ts`, `vite.config.ts`, CI.
- `auth.ts`, `shared/auth/**`, `routes/api/marks/**` (tarjeta 03).
- La verificación de aserciones al marcar (tarjeta 03) y la UI de ajustes (tarjeta 04).
- La tabla `passkeys` ya existe con su check de contador.

## Criterios de aceptación

- [x] `POST /api/passkeys/register/options` exige sesión (401 sin ella). **Verificado en vivo** (curl contra el dev server en 5111).
- [x] `POST /api/passkeys/register/verify` rechaza un challenge que no coincide, un origen
      distinto y `userVerification` ausente. **Verificado con tests unitarios** (13 casos puros).
- [x] La passkey queda en la tabla `passkeys` con su `public_key` y contador 0. **Verificado con la
      suite HTTP autorizada** (fila leída con better-sqlite3: `public_key` presente, `counter` 0,
      `device_label`, `backed_up` 0, `staff_id` del titular).
- [x] `GET /api/passkeys` solo devuelve las del trabajador de la sesión. **Verificado con la suite
      HTTP autorizada** (trabajador Centro y Norte con aislamiento cruzado).
- [x] `DELETE` sobre una passkey ajena responde 404. **Verificado con la suite HTTP autorizada**.
- [x] `vp check`, `vp test` y `vp build` en verde.

## Pruebas requeridas

- De API: 401 sin sesión; 404 al listar o borrar la passkey de otro; 400/403 con evidencia
  inválida; 201 en el caso feliz.
- La aserción WebAuthn real no se puede generar en un test automático: prueba la verificación
  con una respuesta malformada y deja el flujo real documentado como verificación manual
  (captura en `.tmp/`).

## Recursos exclusivos

- Puerto de desarrollo: 5111.

## Contexto

- Lee: `AGENTS.md`, `docs/PLAN.md` (§7), `db/schema.ts` (tabla `passkeys`),
  `shared/auth/session.ts` (para obtener `staffId` de la sesión), `shared/rbac.ts`.
- `@simplewebauthn/server` v14 ya está instalado. Usa `generateRegistrationOptions` y
  `verifyRegistrationResponse` con `rpID` y `expectedOrigin` tomados de la URL de la petición.
- Si la librería no funciona en el runtime de Workers, documéntalo en el informe y **no
  cambies dependencias**.

## Entrega (la completa el trabajador)

- SHA final: ver commit de la rama `feat/11-passkeys` de este worktree (coordinador: leer
  `git log` al fusionar).
- Archivos tocados:
  - `shared/passkeys/contracts.ts` — formas públicas (`PasskeyView`, `RegisteredPasskey`, `RegistrationDecision`).
  - `shared/passkeys/registration.ts` — lógica pura: opciones (`generateRegistrationOptions` con
    `userVerification: required`, `userID` del usuario de la sesión, `excludeCredentials` del propio
    staff) y verificación (`verifyRegistrationResponse` + binding por `userHandle` + canonización base64url).
  - `shared/passkeys/registration-challenge.ts` — cookie firmada `liteclock.passkey-reg` (TTL 5 min,
    namespace propio, clave HMAC segregada por usuario+sesión). El challenge **no** toca la base.
  - `shared/validation/passkeys.ts` — esquemas valibot (declara `id`, `rawId`, `type`,
    `clientDataJSON`, `attestationObject`, `transports?`, `userHandle?`: `v.object` descarta lo no declarado
    y la librería exige `id == rawId` y `type: "public-key"`).
  - `routes/api/passkeys/register/options.ts` y `register/verify.ts` — ceremonia de registro (403 sin
    perfil de personal; 201 con `{ id, credentialId, deviceLabel, createdAt }`; nunca clave pública ni contador).
  - `routes/api/passkeys/index.ts` (GET, solo las propias) y `[id].ts` (DELETE del propio;
    ajena → 404; la respuesta lleva `canMark` más `notice` cuando la cuenta queda sin passkey y sin PIN).
  - `routes/api/passkeys/_passkeys.ts` — persistencia (insert con 409 por `credential_id` único,
    listado, borrado por titular, `canStaffMark`).
  - `tests/support/passkey-registration.ts` — credencial de registro sintética (attestation `none`, ES256).
  - `shared/passkeys/registration.test.ts` — 13 tests puros de verificación.
  - `tests/api/passkeys.http.mjs` — suite HTTP completa (401 sin sesión, binding, challenge,
    aislamiento por staff, 404 ajena, aviso sin métodos, CSRF). **Ejecutada con autorización:
    23/23 en verde.**
- Comandos ejecutados y resultado:
  - `flock -w 900 ~/.cache/herdr/pesado.lock vp check --fix` y `vp check` → 177 archivos formateados,
    0 warnings de lint, 0 errores de tipos.
  - `flock -w 900 ~/.cache/herdr/pesado.lock vp test` → 22 archivos, **169 tests en verde** (13 nuevos de registro).
  - `flock -w 900 ~/.cache/herdr/pesado.lock vp build` → OK (PWA generateSW, 10 entradas precache).
  - Humo en vivo: `vp dev --port 5111 --strictPort` (detenido al terminar; log en `.tmp/vp-dev-5111.log`)
    → los 4 endpoints sin sesión responden **401 UNAUTHENTICATED**; ninguna operación escribió en la base.
  - Ejecución de `vp dev` aplica migraciones existentes al arrancar (no se crearon migraciones nuevas).
  - Con autorización explícita del usuario (re-siembra + suite que escribe en la base local):
    `vp env exec -- npx void db seed --yes` y `.tmp/run-suite.sh 5111 tests/api/passkeys.http.mjs`
    (helper recreado con la receta de AGENTS.md: candado `flock` SOLO en la corrida de tests,
    cierre del servidor por PID) → **23/23 en verde** (segunda corrida; la primera reveló los
    defectos de la suite que se corrigen abajo). Evidencia: `.tmp/suite-5111.log`,
    `.tmp/vp-dev-5111-suite.log`, `.tmp/debug-verify.mjs` (repro del caso feliz → 201).
  - Ajuste final: `vp check --fix` + `vp check` (177 archivos, 0 avisos), `flock vp test`
    (169/169) y `flock vp build` (OK) después de retocar la suite.
  - Correcciones hechas a la SUITE durante la corrida autorizada (solo tests, nada de producto):
    1. `seedFixtures` metía 5 parámetros en un INSERT de `account` con 6 marcadores (faltaba el
       `accountId`, obligatorio y por convención igual a `userId` para `providerId: credential`);
    2. `forgeCredential` ahora devuelve la credencial como la espera la API (`fixture.response`
       más `credentialId` para aserciones) en vez del envoltorio del fixture — el envoltorio
       entero hacía fallar valibot en todas las verificaciones y los 400 eran genéricos;
    3. la prueba de repetición espera ahora **409 CONFLICT** en vez de 400: la ceremonia vive
       solo en la cookie firmada (sin estado en base) y la repetición de la misma credencial
       cae en el `UNIQUE(credential_id)`; en navegador real el 201 borra la cookie y la
       repetición da 400 (cubierto por las pruebas sin cookie y con cookie manipulada).
- Riesgos, dudas y decisiones pendientes:
  1. **Binding del usuario en el registro**: la v14 NO incluye `userHandle` en el JSON de
     registro (`RegistrationResponseJSON`), así que la garantía principal es estructural: la
     cookie del challenge se firma con (usuario, sesión) — una ceremonia pedida por otra
     sesión no pasa la verificación — y `userID`/`userName` salen del usuario de la sesión.
     Si el cliente declara `userHandle`, se compara canónicamente y un desajuste responde 403.
     La comprobación formal de titularidad verdadera (userHandle/`row.staffId`) ocurre al
     MARCAR en la tarjeta 03. Decisión pendiente del coordinador solo si exige binding estricto
     en el registro; no inventé reglas nuevas.
  2. **Reuso de dependencia**: nada cambió en `package.json` ni lockfile; `@simplewebauthn/server`
     14.0.3 funciona completo en Workers (verificación y helpers usados en aserción y registro).
  3. **Límite de passkeys por trabajador**: el contrato no fija máximo; quedó sin tope. Sugerir
     tope (p. ej. 10) en una tarjeta futura si se quiere frenar abuso de la base.
  4. **Corrección de carrera en el insert**: el 409 sale del error UNIQUE de la base (no de una
     consulta previa), así que dos registros paralelos no clonan la credencial.
  5. **Verificado manual de navegador pendiente**: la ceremonia real (huella/rostro en un
     dispositivo) no es convertible en test automático; con la suite autorizada puede hacerse
     vía CDP Playwright (virtual authenticator) o manual del usuario; capturas a `.tmp/`.
  6. La línea `hasInstallScript` de `package-lock.json` pre-existía al trabajo y NO forma parte
     del commit (conservada tal cual en el worktree).

**Follow-ups de la revisión independiente (MiMo, 2026-10-23)** — sin bloqueos de seguridad; para
el coordinador o una tarjeta futura, no alteran este contrato:

- La cookie del challenge vale hasta 5 min y se limpia solo en el 201, no en los errores; si
  queda en el cliente tras un fallo no cambia la garantía (cookie firmada por usuario+sesión).
  Riesgo bajo; no ampliar el contrato ahora.
- Faltan pruebas unitarias directas de la expiración y de la manipulación del challenge y del
  uso de cookies de diferentes sesiones combinadas (hoy lo cubren la firma del módulo y la
  suite HTTP).
- Límite de passkeys sin definir, como explicita el riesgo 3; sin tope ahora.
- Verificación manual real en dispositivo pendiente (huella/rostro; ver riesgo 5).
