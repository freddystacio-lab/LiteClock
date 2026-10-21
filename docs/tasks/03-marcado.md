# 03 · API de marcado, evidencia y sincronización offline

- Estado: pendiente
- Fase: paralela (O1)
- Ejecutor: free (OpenCode gratuito)
- Depende de: 02
- Rama: feat/03-marcado
- SHA base: (lo completa el coordinador al asignarla)
- Asignada a: (agente y pane de Herdr)

## Objetivo

Que el servidor acepte marcas de entrada y salida con evidencia verificable del método de
validación, y que acepte marcas creadas sin conexión devolviendo un resultado claro por
marca. Al terminar debe existir `POST /api/marks`, `POST /api/marks/sync` y `GET /api/marks`
con el contrato exacto de abajo, cubiertos por tests.

## Contrato (obligatorio, no se decide en la implementación)

### `POST /api/marks`

Cuerpo (valibot, `v.strictObject`):

```ts
{
  kind: "entry" | "exit";
  method: "passkey" | "qr_biometric" | "pin";
  deviceId: string;              // 8..64 chars, id del dispositivo generado por el cliente
  clientMarkedAt?: number;       // epoch ms del cliente (opcional)
  clientEventId?: string;        // UUID del cliente; idempotencia
  evidence: unknown;             // ver abajo según method
}
```

Respuesta 201:

```ts
{ id: string; kind: "entry"|"exit"; method: ...; assurance: "high"|"medium"|"low";
  markedAt: number; offline: false; clockSkewSeconds: number | null }
```

### Evidencia por método

| method         | assurance | `evidence` esperado                                                                                                               | Qué valida el servidor                                                                                                                                                                                                |
| -------------- | --------- | --------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `passkey`      | `high`    | `{ credentialId: string; clientDataJSON: string; authenticatorData: string; signature: string; userHandle?: string }` (base64url) | Firma WebAuthn contra `passkeys` (`credential_id`, `public_key`, `counter`). Rechaza si la cuenta del assertion no coincide con la sesión. Actualiza `counter` solo si es mayor.                                      |
| `qr_biometric` | `medium`  | `{ qrToken: string; userVerified: boolean; authenticatorAttachment?: string }`                                                    | Consume el token de `qr_tokens`: debe existir, no estar usado, no estar expirado y ser de la **misma sede** que la sesión. Marca `used_at` y `used_by_staff_id`. Exige `userVerified: true`.                          |
| `pin`          | `low`     | `{ pin: string }`                                                                                                                 | Verifica el PIN contra `pin_credentials.pin_hash` (scrypt, `hashPassword` de `better-auth/crypto`). Suma `failed_attempts`; a partir de 5 fallos bloquea 15 minutos (`locked_until`). En éxito, reinicia el contador. |

La correspondencia `method` ↔ `assurance` es exacta y la base tiene un `check` que la
garantiza (`marks_method_assurance_check`).

### Reglas del servidor (no negociables)

1. `marked_at` lo define el **servidor** (`Date.now()`). El cliente nunca decide la hora.
2. `clock_skew_seconds` = `marked_at - client_marked_at` (puede ser negativo). Si el valor
   absoluto supera 300 s, la marca se crea igual pero con `note` que describa la desviación.
3. La sede sale de la sesión (`requireVenue` de `shared/auth/session.ts`). **El cliente nunca
   elige la sede**; si envía `venueId` distinto al de la sesión, se ignora.
4. `staff_id` sale de la sesión. Un trabajador marca para sí mismo.
5. `mark:create` es el permiso necesario. `mark:create:behalf` **no** se resuelve en esta
   tarjeta (es la 08).
6. Idempotencia: si `clientEventId` ya existe, la API devuelve la marca existente con 200 y
   **no** crea otra fila.
7. El challenge de la passkey es **de un solo uso**: el servidor lo consume al marcar (tabla
   `assertion_challenges`). Si ya se usó, está vencido o no existe, la marca se rechaza.
8. Respuestas de error: usar `fail()` de `shared/auth/http.ts` con los códigos declarados en
   `shared/auth/contracts.ts`. Nunca filtrar stack traces ni SQL.

### `POST /api/marks/sync`

Cuerpo: `{ marks: Array<{ clientEventId: string; kind; method; deviceId; clientMarkedAt: number; evidence: unknown }> }`

Comportamiento:

- Máximo 50 marcas por llamada.
- `marked_at` = ahora (el servidor). `client_marked_at` = el enviado por el cliente.
- `offline = true` siempre en esta ruta.
- Ventana de 72 h: si `now - clientMarkedAt > 72 h`, la marca se rechaza con
  `{ clientEventId, reason: "FUERA_DE_VENTANA" }` y no se inserta.
- Idempotencia por `clientEventId`: si ya existe, responde `accepted` sin duplicar.
- **Solo se aceptan marcas offline con `method: "pin"`**: un challenge de passkey caduca en
  5 minutos y un token de QR en 60 segundos, así que sin conexión no se pueden verificar.
  Las marcas con `passkey` o `qr_biometric` se rechazan con `EVIDENCIA_INVALIDA` y motivo
  explícito; la PWA debe avisar de que offline exige PIN (garantía baja).
- Respuesta 200: `{ accepted: Array<{ clientEventId; id; markedAt; clockSkewSeconds }>;
  rejected: Array<{ clientEventId; reason: "FUERA_DE_VENTANA" | "EVIDENCIA_INVALIDA" }> }`
- Una marca inválida **no** invalida el resto del lote.

### `GET /api/marks`

Query: `from` (epoch ms, opcional), `to` (epoch ms, opcional), `staffId` (opcional).

- Sin `mark:read:venue`: devuelve **solo** las marcas del trabajador de la sesión.
  Pedir `staffId` de otro trabajador responde 403.
- Con `mark:read:venue`: devuelve las marcas de la sede de la sesión, opcionalmente filtradas
  por `staffId` (que debe pertenecer a esa sede).
- Orden ascendente por `marked_at`. Límite 500 por respuesta.

## Alcance

- `routes/api/marks/index.ts` (POST, GET) y `routes/api/marks/sync.ts` (POST).
- `shared/validation/marks.ts` (esquemas valibot).
- `shared/marks/` (lógica pura: verificación de evidencia, cálculo de desviación, idempotencia).
- `shared/marks/*.test.ts` (tests unitarios de la lógica pura).
- `tests/api/marks.test.ts` (tests de API: caso feliz, entrada inválida, sin sesión, sin permiso).

## Fuera de alcance (no tocar)

- `package.json`, lockfile, `db/schema.ts`, `db/migrations/`, `env.ts`, `vite.config.ts`, CI.
- `auth.ts` y `shared/auth/**` (ya están: solo **léelos**, no los modifiques).
- UI: la PWA del trabajador es la tarjeta 04.
- Endpoints de passkey (registro y challenge) y de QR dinámico: tarjetas 04 y 05.

## Criterios de aceptación

- [ ] `POST /api/marks` funciona con los tres métodos y devuelve la garantía correcta.
- [ ] Un `qr_biometric` con token de otra sede, expirado o ya usado → 403/409 con código claro.
- [ ] Un `passkey` con firma inválida o `counter` menor → 401/409; nunca se acepta.
- [ ] Un `pin` incorrecto incrementa `failed_attempts`; a partir del 5º fallo bloquea 15 min.
- [ ] `POST /api/marks/sync` es idempotente y rechaza marcas de más de 72 h.
- [ ] `GET /api/marks` de un trabajador sin `mark:read:venue` nunca devuelve marcas ajenas.
- [ ] Tests: caso feliz, entrada inválida, sin sesión (401) y sin permiso (403) por ruta.
- [ ] `vp check`, `vp test` y `vp build` en verde.

## Pruebas requeridas

- Unitarias (Vitest): verificación de PIN con bloqueo; validación de token QR (expirado,
  usado, otra sede); desviación de reloj; idempotencia por `clientEventId`.
- De API: 401 sin sesión; 403 con rol insuficiente; 201 con marca válida; 409 con evidencia
  inválida; sync con lote mixto (válido, vencido, duplicado).

## Recursos exclusivos

- Puerto de desarrollo: 5103.
- Base de datos local propia: no uses la base de la raíz; corre tests con la base de test que
  provea el proyecto (ver `tests/`). **No** ejecutes `void db reset` sobre la base de la raíz.

## Contexto

- Lee antes de empezar: `AGENTS.md`, `docs/PLAN.md` (§7 y §8), `db/schema.ts` (tablas
  `marks`, `qr_tokens`, `pin_credentials`, `passkeys`), `shared/auth/session.ts`,
  `shared/auth/http.ts`, `shared/rbac.ts`, `shared/auth/policy.ts`.
- `@simplewebauthn/server` v14 ya está instalado: úsalo para verificar la aserción WebAuthn
  (`verifyAuthenticationResponse`). Si no funciona en el runtime de Workers, documéntalo en el
  informe y deja la verificación con `crypto.subtle` equivalente; **no cambies dependencias**.
- Usa `hashPassword`/`verifyPassword` de `better-auth/crypto` para el PIN.
- Las rutas usan el mismo patrón que `routes/api/posts.ts` del proyecto `mesas` (proyecto del
  mismo stack): `defineHandler` de `void`, `db` de `void/db`, `apiBoundary` de
  `shared/auth/http.ts`.

## Entrega (la completa el trabajador)

- SHA final: `2f6ab62` (implementación inicial) + el commit de correcciones indicado en el mensaje
  de entrega (challenge de un solo uso en base y offline solo con PIN). La rama queda con el
  merge de `main` (`e5a8e49`) como base.
- Archivos tocados:
  - `shared/validation/marks.ts` (nuevo): esquemas valibot del cuerpo de `POST /api/marks`,
    del lote de `POST /api/marks/sync` y de la query de `GET /api/marks`.
  - `shared/marks/contracts.ts` (nuevo): métodos, garantías (misma correspondencia exacta que
    el check `marks_method_assurance_check`), límites (72 h, 50 marcas, 300 s, 5 intentos) y
    formas de evidencia.
  - `shared/marks/clock.ts` (nuevo): `clockSkewSeconds`, `exceedsSkewLimit` y `skewNote`.
  - `shared/marks/qr.ts` (nuevo): `hashQrToken` (SHA-256 hex) y `evaluateQrToken`
    (existe, misma sede, no usado, no vencido).
  - `shared/marks/pin.ts` (nuevo): `verifyPin` con suma de `failed_attempts` y bloqueo de
    15 minutos en el quinto fallo (`verifyPassword` de `better-auth/crypto`).
  - `shared/marks/passkey.ts` (nuevo): verificación de la aserción con
    `verifyAuthenticationResponse` de `@simplewebauthn/server` v14, extracción del challenge
    (`challengeFromEvidence`) y regla del contador.
  - `shared/marks/evidence.ts` (nuevo): `parseEvidence` y `verifyEvidence` (decide por método
    qué cambio debe persistir el servidor).
  - `shared/marks/idempotency.ts` (nuevo): idempotencia por `clientEventId` con verificación
    del propietario y forma exacta de la respuesta.
  - `shared/marks/offline.ts` (nuevo): ventana de 72 h.
  - `shared/marks/*.test.ts` (nuevos): 47 pruebas unitarias de la lógica pura (Vitest).
  - `routes/api/marks/index.ts` (nuevo): `POST /api/marks` y `GET /api/marks`.
  - `routes/api/marks/sync.ts` (nuevo): `POST /api/marks/sync`.
  - `routes/api/marks/_marks.ts` (nuevo): glue de persistencia de las marcas (los archivos que
    empiezan con `_` no son rutas), consumo del challenge de un solo uso y su mensaje de error.
  - `tests/api/marks.http.mjs` (nuevo): 43 pruebas de API por HTTP contra el servidor de
    desarrollo de este worktree (`node --test`).
  - `tests/support/passkey.ts` (nuevo): credencial WebAuthn sintética (ES256 real) para las
    pruebas unitarias y HTTP.
  - `docs/tasks/03-marcado.md`: esta sección.
  - Base integrada desde `main`: `1397581` (API de sesión), `13549aa` (tarjeta 11),
    `8503e8f` (cookie de challenge), `f096c0d` (tabla `assertion_challenges` y
    `shared/auth/assertion-store.ts`), `dee2d44` (contrato actualizado de esta tarjeta) y
    `e5a8e49` (merge). No se tocó `shared/auth/**`, `db/schema.ts`, `db/migrations/`,
    `package.json`, `env.ts` ni `vite.config.ts`. Las tarjetas 04 y 11 quedan como en `main`.
- Comandos ejecutados y resultado:
  - `vp check` → 74 archivos formateados, 0 warnings, 0 errores de lint, 0 errores de tipos.
  - `vp test` → 8 archivos, 47 tests, todos en verde (lógica pura de `shared/marks/**`).
  - `vp build` → OK (PWA con 9 entradas precache).
  - `vp env exec -- npx void db push` y `vp env exec -- npx void db seed --yes` → base D1 local
    de este worktree (`.void/v3/d1/...`) con la tabla `assertion_challenges`, sin tocar la base
    de la raíz.
  - `vp dev --port 5103 --strictPort` + `node --test tests/api/marks.http.mjs` → 43 tests de
    API en verde (401 sin sesión, 403 sin permiso, 201 con los tres métodos, 409 con evidencia
    inválida, 429 con PIN bloqueado, 401 de challenge no emitido/vencido/ajeno/reusado, sync
    con lote mixto y con métodos no PIN rechazados, aislamiento por sede).
  - `git status` → `package-lock.json` sin cambios (se revirtió el marcador `hasInstallScript`
    que dejó `vp install`).
- Riesgos, dudas y decisiones pendientes:
  1. **Nombre del archivo de pruebas de API.** El contrato pedía `tests/api/marks.test.ts`, pero
     el runtime de Workers no se puede cargar dentro de Vitest (por indicación del
     coordinador, las pruebas de API van por HTTP con `node:test`). Como `vite.config.ts` está
     fuera de alcance y su `include` es `tests/**/*.test.ts`, un `.test.ts` lo recogería Vitest
     y fallaría. Por eso el archivo es `tests/api/marks.http.mjs` (no lo recoge Vitest) y se
     ejecuta con `node --test tests/api/marks.http.mjs` con el dev server en el puerto 5103.
     En CI (`vp test`) solo corren las 47 pruebas unitarias: las de API requieren el servidor.
  2. **Acceso a la base.** Las rutas usan `authDatabase(c)` de `shared/auth/database.ts` (sesión
     D1 `first-primary`) en lugar del `db` de `void/db` que sugería el contrato: `void/db` parte
     en `first-unconstrained` y las decisiones de permiso y aislamiento deben ver de inmediato
     una revocación (lo dice el propio comentario de la base). Misma base y mismo esquema.
  3. **`venueId` en el cuerpo.** El esquema es `strictObject`, pero declara `venueId` opcional
     para que la regla 3 se cumpla literally: si el cliente lo envía se ignora y la sede sale
     siempre de la sesión. `staffId` no se acepta (marcar en behalf es de la tarjeta 08).
  4. **Hash del token QR.** La base solo guarda el hash y el contrato no fija el algoritmo: se
     usa SHA-256 en hexadecimal, expuesto como `hashQrToken` en `shared/marks/qr.ts`. La tarjeta
     05 (QR dinámico) debe emitir el token con ese mismo helper o la verificación fallará.
  5. **Challenge de un solo uso.** La marca con passkey consume el challenge con
     `consumeChallenge` (tabla `assertion_challenges`) **antes** de validar la firma: solo
     sigue con `ok`; `unknown`, `expired`, `used` u `other_staff` devuelven 401. El challenge
     que se pasa como `expectedChallenge` es el de la base (el que la aserción trae y que la
     base acaba de reconocer). La cookie firmada `liteclock.assertion` ya no se usa para
     decidir: la base es la fuente de verdad; el servidor la borra igual tras marcar.
  6. **Offline solo con PIN.** `POST /api/marks/sync` rechaza con `EVIDENCIA_INVALIDA` las
     marcas `passkey` y `qr_biometric`: el challenge caduca a los 5 minutos y el token de QR a
     los 60 segundos, así que sin conexión no se pueden verificar. La PWA (tarjeta 04) debe
     avisar de que offline exige PIN (garantía baja).
  7. **Origen y RP ID.** `expectedOrigin` y `expectedRPID` se toman de la URL de la petición
     (mismo criterio que la tarjeta 11). En producción, si la app se sirve bajo otro dominio
     que el de la petición, hay que revisarlo.
  8. **Respuesta de `GET /api/marks`.** El contrato no fija la forma: se devuelve la marca con
     `venueId`, `staffId`, `clientMarkedAt`, `deviceId`, `clientEventId` y `note`; nunca se
     devuelve `evidence`. El límite es de 500 filas por respuesta y el orden es ascendente por
     `marked_at`.
  9. **Contador de passkey.** Regla aplicada: si la credencial o la aserción usan contador, el
     nuevo debe ser mayor (si no, 409); si ambos son 0 (iPhone/Android) la marca se acepta y
     el contador sigue en 0.
  10. **PIN bloqueado.** Tras el quinto fallo la credencial queda bloqueada 15 minutos y las
      peticiones con PIN devuelven 429 `RATE_LIMITED` hasta que venza `locked_until`.
  11. **Códigos de error.** `EVIDENCIA_INVALIDA` es el motivo de rechazo del lote de
      sincronización; en HTTP los rechazos de evidencia usan los códigos declarados en
      `shared/auth/contracts.ts` (401 `UNAUTHENTICATED`, 403 `FORBIDDEN`, 409 `CONFLICT`), que
      no incluyen `EVIDENCIA_INVALIDA` y ese archivo está fuera de alcance.
  12. **Sin push, merge ni deploy.** La rama `feat/03-marcado` queda lista para que el
      coordinador la revise e integre.
