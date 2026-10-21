# 11 · Registro y revocación de passkeys (servidor)

- Estado: pendiente
- Fase: paralela (O2)
- Ejecutor: free (OpenCode gratuito)
- Depende de: 03
- Rama: feat/11-passkeys
- SHA base: (lo completa el coordinador al asignarla)
- Asignada a: (agente y pane de Herdr)

## Objetivo

Permitir que un trabajador **registre** su passkey (llave física en su teléfono) y que pueda
ver y revocar las suyas. La tarjeta 03 ya verifica aserciones en el momento de marcar; esta
tarjeta cierra el ciclo: crear la credencial y administrarla.

> **Ya está en la base (no lo repitas):** `POST /api/passkeys/assertion/options` emite el
> challenge de aserción, lo guarda en la cookie firmada `liteclock.assertion` y **en la base**
> solo su hash (`assertion_challenges`), para poder consumirlo de un solo uso
> (`shared/auth/assertion-store.ts`). La tarjeta 03 lo consume al verificar la aserción.
> Esta tarjeta cubre el **registro**, el **listado** y la **revocación**.

> **Ya está en la base (no lo repitas):** `POST /api/passkeys/assertion/options` emite el
> challenge de aserción y lo guarda en la cookie firmada `liteclock.assertion`
> (`shared/auth/assertion-cookie.ts`). La tarjeta 03 lo consume al verificar la aserción.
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
- La tabla `passkeys` no tiene columna `device_label`: **no cambies el esquema** (es del
  coordinador). Guarda la etiqueta en la evidencia o déjala pendiente en el informe.
- La tabla `passkeys` no tiene columna `device_label`: **no cambies el esquema** (es del
  coordinador). Guarda la etiqueta en la evidencia o déjala pendiente en el informe.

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

- [ ] `POST /api/passkeys/register/options` exige sesión (401 sin ella).
- [ ] `POST /api/passkeys/register/verify` rechaza un challenge que no coincide, un origen
      distinto y `userVerification` ausente.
- [ ] La passkey queda en la tabla `passkeys` con su `public_key` y contador 0.
- [ ] `GET /api/passkeys` solo devuelve las del trabajador de la sesión.
- [ ] `DELETE` sobre una passkey ajena responde 404.
- [ ] `vp check`, `vp test` y `vp build` en verde.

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

- SHA final:
- Archivos tocados:
- Comandos ejecutados y resultado:
- Riesgos, dudas y decisiones pendientes:
