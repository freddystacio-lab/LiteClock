# Estado de la sesión

Actualizado: 2026-10-21. Proyecto `LiteClock` en `/home/freddy/projects/LiteClock`.
Rama activa: `main` (solo coordinator; las tarjetas parallelas vivirán en worktrees).

## Qué es este proyecto

Aplicación para registrar entrada y salida de trabajadores, con evidencia de identidad
(passkey, QR dinámico + biometría, PIN personal), horas y extras, multi-sede y modo offline.
Plan maestro: [`PLAN.md`](PLAN.md).

## Estado real

**Fase base terminada (tarjetas 00–02).** Base técnica, esquema y auth listos y verificados.

| Tarjeta                 | Estado     | Evidencia                                                                                                                                  |
| ----------------------- | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| 00 · Andamiaje          | completada | Node 24.22.1 fijado, npm 12.2.0, Void 1.1.12 + D1, PWA (sw.js + manifest), CI en `.github/workflows/ci.yml`, hooks con `vp staged`         |
| 01 · Esquema de datos   | completada | `db/schema.ts` (15 tablas con checks, FKs e índices), migración `20261021191443_milky_franklin_richards.sql`, seed aplicado                |
| 02 · Auth y aislamiento | completada | `auth.ts` con límite público, `shared/auth/*` (sesión, cookie de sede firmada, política), `shared/rbac.ts`, tests de la matriz de permisos |

## Verificaciones ejecutadas (2026-10-21)

- `vp check` → 33 archivos formateados, 0 errores, 0 warnings de lint, 0 errores de tipos.
- `vp test` → 1 archivo, 5 tests, todos en verde (matriz de permisos por rol).
- `vp build` → OK. PWA genera `dist/client/sw.js` y `manifest.webmanifest`, 9 entradas precache.
- `vp env exec -- npx void db generate` → migración creada; `void db push` aplicado;
  `void db seed --yes` → 2 sedes, 4 personas de ejemplo, turnos, marcas y una corrección.
- `npm audit` → 6 vulnerabilidades _moderadas_, todas de la cadena `void → drizzle-kit →
  @esbuild-kit/esm-loader → esbuild<=0.24.2`, **solo tooling de desarrollo y sin fix
  disponible** upstream. Aceptado y documentado; no afecta al runtime.
- **Auth verificado en vivo** (`vp dev --port 5180` + curl contra la base sembrada): login
  válido → 200 con cookie `HttpOnly; SameSite=Lax` y respuesta saneada (`id`, `name`,
  `email`); `GET /api/auth/get-session` con la cookie → usuario; contraseña incorrecta → 401;
  POST sin cabecera `Origin` → 403 (CSRF). Servidor detenido al terminar.

## Ola O1 en curso (2 agentes, el máximo permitido)

| Trabajador | Tarjeta                                        | Worktree                                    | Rama                     | Puerto |
| ---------- | ---------------------------------------------- | ------------------------------------------- | ------------------------ | ------ |
| `m03`      | 03 · API de marcado + evidencia + sync offline | `~/projects/LiteClock-wt/03-marcado`        | `feat/03-marcado`        | 5103   |
| `m04`      | 04 · PWA del trabajador                        | `~/projects/LiteClock-wt/04-pwa-trabajador` | `feat/04-pwa-trabajador` | 5104   |

Ambos con el modelo gratuito por defecto (`opencode/minimax-m3.1-flash-free`). El coordinador
no edita sus archivos mientras corren.

## Aprobación pendiente de aplicar

- `qrcode-generator` (MIT, sin dependencias) aprobada por el usuario para **generar** el QR de
  la pantalla del local (ZXing solo lee). Se instala al abrir la tarjeta 05, porque
  `package.json` es archivo del coordinador.

## Continuidad si se agota el modelo

Regla escrita en `AGENTS.md`: cuando el modelo en curso se quede sin uso (429, "usage limit",
"rate limit" o aviso de cuota en la TUI), se cambia **en la misma sesión** para no perder el
hilo. Escalera gratuita: `mimo-v2.6-flash-free` → `deepseek-v4.1-flash-free` →
`glm-5.3-flash-free` → `longcat-2.5-preview-free` → `beam-free` → `flint-40b-free` (último
recurso). Si el fallo es del modelo y no de la cuenta:
`openrouter/minimax/minimax-m3.1-flash:free`.

- Worker: el coordinador lo cambia desde su pane con `ctrl+x m`, filtra con
  `herdr pane send-text <pane> "<nombre visible>"` y `Enter`. **Verificado en vivo** el
  2026-10-21: el modelo pasó de MiniMax a MiMo-V2.6-Flash y de vuelta **con el mismo
  `session id`**, y el worker siguió respondiendo con todo el contexto de su tarjeta (SHA
  `fddedc9` de la 04). Ojo: el buscador filtra por nombre visible ("minimax"), no por id; y el
  campo `model` de la base puede quedar desactualizado: la fuente fiable es el pie del pane
  (`Build · <modelo>`).
- Coordinador: la persona lo cambia en la TUI del coordinador con `ctrl+x m`. Si esta sesión
  muere por cuota, se retoma con
  `opencode -s ses_ea0363b06ffeCz8P241CB06dVf` en `/home/freddy/projects/LiteClock`: el estado
  real está en Git y en este documento, no en la conversación.

No hay contador de cuota expuesto por el CLI ni por el catálogo de modelos: la detección es
por error del proveedor. El consumo sí se puede medir con `opencode stats --days 1 --models
--cost` y en `~/.local/share/opencode/opencode.db` (tabla `session_v2`).

## Correcciones hechas durante la supervisión de la ola O1

Tres huecos de contrato y un defecto de seguridad detecté revisando el avance, no al final:

1. **Faltaba la API de sesión** (`GET /api/session`, `POST /api/session/venue`), que la PWA
   necesita para elegir sede. Añadida a la base (commit `1397581`) y verificada en vivo:
   elegir una sede ajena responde 404, la permitida 200, y la lista de permisos sale del rol.
2. **Faltaba el registro de passkeys**: nueva tarjeta 11 (registro, listado y revocación).
3. **Fallo real en la verificación de passkey** del worker `m03`: tomaba el `expectedChallenge`
   del propio `clientDataJSON` del cliente (comprobación vacía) y rechazaba cualquier
   autenticador con contador 0, que es justo lo que hacen iPhone y Android (el passkey nunca
   podría marcar). Corregido en la base con un challenge emitido por el servidor y firmado en
   cookie HttpOnly (`shared/auth/assertion-cookie.ts` + `POST /api/passkeys/assertion/options`,
   commit `8503e8f`), y devuelto a `m03` como lista concreta de correcciones con el contador
   corregido a la regla estándar (rechazar solo si alguno de los dos contadores es distinto de 0
   y no avanza).
4. `m04` había creado endpoints que son de otras tarjetas (`routes/api/marks/*`,
   `routes/api/passkeys.ts`): los movió a `routes/api/_stubs/` (Void ignora las carpetas con
   `_`), así no colisionan al integrar.

## Decisiones cerradas con el usuario

- Solo OpenCode gratuito; **Codex no se usa en este proyecto**.
- Máximo 2 agentes trabajando a la vez.
- Tres métodos de validación, con garantía `high` / `medium` / `low` visible.
- Offline obligatorio con ventana de 72 h.
- Reglas de horas por defecto configurables por sede.
- Dependencias aprobadas: `@simplewebauthn/server` + `/browser`, `vite-plugin-pwa`,
  `@zxing/browser`, `@playwright/test`.

## Riesgos vivos

- **Sin revisor externo del núcleo crítico**: la mitigación es contrato escrito + tests que
  fijan invariantes + revisión manual del coordinador. La tarjeta de auth/permisos debe
  revisarse con el usuario antes de integrar.
- `vite-plugin-pwa` declara peer `vite ^8` y nuestro fork es `1.3.0`: el build funciona
  (validado). `overrides: { "vite": "$vite" }` mantiene una sola copia de Vite; si aparece un
  warning de peers, es cosmético.
- Cloudflare sin conectar: `void connect --platform cloudflare` requiere sesión de navegador
  del usuario. **No hay deploy ni repo remoto hasta su OK.**

## Siguiente paso

Ola O1 **en curso**: tarjeta 03 (API de marcado) y tarjeta 04 (PWA del trabajador), cada una en
su worktree con su rama y `vp install` propio.

Al terminar cada uno: revisar diff contra el alcance, ejecutar `vp check`/`vp test`/`vp build`
**una vez**, cerrar el pane del trabajador (`/exit` + `pane close`) y actualizar este documento.
Después: integrar en `main` con autorización del usuario y abrir la ola O2 (tarjetas 05 y 06).

## Notas de entorno

- `vp env on` quedó activo (modo gestionado): los proyectos usan su propio `.node-version` y
  `devEngines.packageManager`. Afecta a todos los proyectos de Vite+ de la máquina.
- Cloudflare CLI pide `secret-tool` (keyring del SO) para el login; no está instalado y no se
  instalará sin autorización.
