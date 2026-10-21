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

- SHA final:
- Archivos tocados:
- Comandos ejecutados y resultado:
- Riesgos, dudas y decisiones pendientes:
