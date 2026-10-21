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

## Ola O1 completada, integrada y publicada (2026-10-21)

**`main` = `427fc85`** (squash del PR #1, CI en verde a la primera). Repo privado:
<https://github.com/freddystacio-lab/LiteClock> (`freddystacio-lab/LiteClock`, privado, SSH).

Flujo que se repetirá en cada ola: los workers entregan en su rama → el coordinador verifica e
integra en una rama de integración → se abre **PR** contra `main` → la CI corre (`vp install` →
`void prepare` → `vp check` → `vp test` → `vp build`) → squash merge con la CI en verde.
`main` no se toca sin autorización del usuario.

| Tarjeta | Worker | Commits              | Resultado                                                                                                                                                    |
| ------- | ------ | -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 03      | `m03`  | `2f6ab62`, `8bbb350` | `routes/api/marks/**`, `shared/marks/**` (evidencia, pin, qr, passkey, idempotencia, offline, reloj), `shared/validation/marks.ts`, suite HTTP de 43 pruebas |
| 04      | `m04`  | `647adb9`, `fddedc9` | `src/app/**`, `src/features/**`, `src/lib/**` (offline con firma HMAC, passkey, lector QR, cola IndexedDB), 39 tests + 12 E2E                                |

**Verificación hecha por el coordinador sobre la integración (no por los workers):**

- `vp check` → 111 archivos formateados, 0 warnings, 0 errores de lint y de tipos.
- `vp test` → 13 archivos, **81 tests** en verde.
- `vp build` → OK. PWA: `sw.js` + `manifest.webmanifest`, 10 entradas precache.
- `node --test tests/api/marks.http.mjs` (dev server en 5103, base sembrada) → **43/43**:
  idempotencia, aislamiento entre sedes, PIN con bloqueo, QR de un solo uso, passkey con
  challenge, sync offline (rechaza lo que no es PIN y lo que pasa de 72 h).
- `npx playwright test` → **12/12** E2E (móvil 390 px y escritorio 1280 px): login, marcado con
  PIN, hora y garantía visibles, cola offline y sincronización, avisos sin cámara o sin
  passkey, y sin desbordamiento horizontal a 360 px.
- CI de GitHub: verde en la primera ejecución del PR #1.

**Decisiones tomadas durante la revisión:**

1. El challenge de la passkey es de **un solo uso**: tabla `assertion_challenges` (solo hash) y
   `shared/auth/assertion-store.ts` con `consumeChallenge`. Cierra el replay que el propio worker
   señaló: una aserción robada se podía reutilizar en autenticadores sin contador.
2. La ruta del challenge es `POST /api/passkeys/assertion/options`.
3. **Offline solo con PIN**: un challenge caduca en 5 min y un token de QR en 60 s, así que una
   marca offline con passkey o QR no se puede verificar. La PWA lo dice en la interfaz.
4. Regla del contador: se rechaza si alguno de los dos lados usa contador y no avanza; si ambos
   son 0 (iPhone/Android) se acepta.
5. La hora oficial la define el servidor; el reloj del cliente solo informa y su desviación se
   guarda.

Workers de O1 cerrados (`/exit` + `pane close`) y sus worktrees eliminados; sus ramas se
conservan para trazabilidad.

## Ola O2 completada, integrada y publicada (2026-10-21)

**`main` = `eee53bf`** (squash del PR #2, CI en verde). Tarjetas 05 (pantalla QR del local) y 06
(turnos y horarios), sobre la O1 ya integrada.

| Tarjeta | Worker  | Cambios propios                                                                                                                                   | Verificación del coordinador       |
| ------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------- |
| 05      | `lc-05` | `routes/api/qr/issue.ts`, `src/features/qr/**`, `src/lib/qr/{draw,venue}.ts`, 10 pruebas HTTP + 1 unitaria                                        | 10/10 HTTP, 5/5 test, build OK     |
| 06      | `lc-06` | `routes/api/shifts/**`, `shared/shifts/**` (rango, zona, semana, pertenencia, contraste), `src/features/shifts/**`, 36 pruebas HTTP + 6 unitarias | 36/36 HTTP, 117/117 test, build OK |

**Verificación sobre la integración (por el coordinador, bajo el candado de trabajo pesado):**

- `vp check` → 0 errores de lint y de tipos.
- `vp test` → **124 tests** en verde.
- `vp build` → OK (PWA con service worker y manifest).
- Suites HTTP contra la base local: marcas **43/43**, QR **10/10**, turnos **36/36**.
- `npx playwright test` → **12/12** E2E (móvil 390 px y escritorio 1280 px).

**Prueba de integración entre tarjetas 03 y 05 (hecha por el coordinador):** un supervisor emite
un token QR → el trabajador marca con él (201, garantía `medium`) → reutilizar el token da 409
→ un token inventado da 409.

**De la base (coordinador):** `crons/cleanup.ts` borra tokens de QR y challenges caducados
(verificado: 5 filas → 4 al disparar el cron) e índice por `expires_at` para que la limpieza no
sea un escaneo. Sin esto, `qr_tokens` crecía 2 filas por minuto y por pantalla abierta.

**Flakiness detectada y descartada:** en una primera corrida encadenada fallaron 3 de 10 (QR) y
1 de 36 (turnos). Al reejecutar en el mismo orden pasaron todas: era carga de máquina, no un
defecto de integración. Desde entonces las suites se corren una a una, con `--strictPort` y
bajo el candado.

## Ola O3 en curso (tarjeta 07 integrada, 08 en curso)

Rama de integración: `integration/ola-o3`. `main` intacto en `dac0090`.

### Tarjeta 07 · Motor de horas y extras (toca dinero) — integrada

El worker encontró un error en **la tabla de casos de la tarjeta, escrita por el coordinador**, y
no inventó una regla para forzar el número: aplicó las reglas y corrigió los valores. El
coordinador lo verificó con un script propio (`.tmp/verificar-tabla.mjs`).

Correcciones hechas en el contrato (`dac0090`):

1. La fila "salida anticipada" decía 470 min: de 09:00 a 17:50 son **530**. El valor correcto
   es 520 (530 − 10 de salida anticipada).
2. La regla 4 ("colación si la sesión supera 5 h") era incompatible con las filas 3 y 4, que
   dicen "sin colación". Se adoptó la lectura que hace coherente la tabla.

**Decisión del usuario (2026-10-21):** la colación de 30 min se descuenta **solo si la jornada
coincide con el turno** (±5 min). Si hay entrada o salida anticipada fuera de tolerancia, ese
exceso ya se descontó y la colación no vuelve a descontarse. Extras: **50 % sobre 45 h
semanales**, corte de lunes a domingo, sin cambios.

Verificación del coordinador sobre la tarjeta 07: `vp check` 0 errores · `vp test` **145** ·
`vp build` OK · `node --test tests/api/hours.http.mjs` **16/16**.

### Tarjeta 08 · Panel de supervisor — en curso

La primera sesión de este worker se perdió (se reinició el TUI) y no llegó a empezar; se
relanzó en el mismo pane. Ahora corre con **GLM-5.3-Flash Free** (modelo de la escalera
aprobada), sin cambiar de modelo a mitad de trabajo.

### Estado de la O3 al 2026-10-21 (noche)

| Pieza                                    | Estado                                                                                       |
| ---------------------------------------- | -------------------------------------------------------------------------------------------- |
| Tarjeta 07 (motor de horas y extras)     | integrada en `integration/ola-o3`, verificada                                                |
| Tarjeta 08 (panel de supervisor)         | integrada en `integration/ola-o3`, verificada                                                |
| Conflictos entre 07 y 08                 | resueltos a mano en `src/app/AppShell.tsx` y `src/lib/api.ts` (se conservan ambas funciones) |
| `vp check` / `vp test` en la integración | 0 errores / **156 tests**                                                                    |
| `vp build` / Playwright                  | OK / **12/12**                                                                               |
| Suites HTTP                              | marcas 43/43 · turnos 36/36 · horas 16/16 · QR 10/10 · supervisor 34/34                      |

**Hallazgo de aislamiento (importante para futuras tarjetas):** las suites HTTP comparten
la base local y dejan datos. La suite de horas esperaba 1020 minutos y obtuvo 995 cuando
antes había corrido la de marcas: no era un bug del motor (el emparejamiento de turnos ya es
determinista: gana el de más solapamiento; a empate, el que empieza antes), sino
contaminación entre suites. Regla adoptada: **re-sembrar la base antes de cada suite** y
cubrir con el candado solo la corrida de tests, no el dev server. Documentado en
`AGENTS.md` y aplicado por el helper `.tmp/run-suite.sh`.

**Candado de la máquina:** un dev server mío quedó con el descriptor del `flock` heredado y
mantuvo el candado tomado. Se corrigió el helper (el servidor arranca fuera del candado) y
se mataron solo procesos propios. El candado lo usa ahora el proyecto Mesas: se respeta el
turno.

## Ola O3 completada, integrada y publicada (2026-10-21)

**`main` = `4e7a06e`** (squash del PR #3, CI en verde), más `486c844` (columna
`passkeys.device_label` y limpieza de las tarjetas de la O4).

| Tarjeta                    | Worker                   | Verificación del coordinador     |
| -------------------------- | ------------------------ | -------------------------------- |
| 07 motor de horas y extras | `lc-07` (MiniMax → MiMo) | 145 tests en su rama; 16/16 HTTP |
| 08 panel de supervisor     | `lc-08` (GLM-5.3-Flash)  | 135 tests en su rama; 34/34 HTTP |

**Decisión de dinero del usuario (2026-10-21):** la colación de 30 min se descuenta solo si
la jornada coincide con el turno (±5 min); si hay entrada o salida anticipada, ese exceso ya
se descontó y la colación no se vuelve a descontar. Extras: 50 % sobre 45 h semanales, corte
lunes a domingo, sin cambios.

**El worker de la 07 encontró dos errores en la tabla de casos que escribió el coordinador**
(fila "salida anticipada": 470 min cuando son 530; regla de colación incompatible con dos
filas). No forzó el número: aplicó las reglas y los valores se corrigieron en `dac0090`,
verificados con un recálculo independiente. El núcleo de la 08 (aplicar una corrección una
sola vez) se revisó a mano: `UPDATE ... WHERE status='pending'` con `returning()`.

**Verificación de la integración (por el coordinador):**

- `vp check` → 0 errores · `vp test` → **156 tests** · `vp build` → OK · Playwright **12/12**.
- Suites HTTP, cada una sobre base recién sembrada: marcas **43**, QR **10**, turnos **36**,
  horas **16**, supervisor **34** = **139** pruebas en verde.

**Lecciones de máquina (documentadas en `AGENTS.md`):**

1. Las suites HTTP comparten la base: **re-sembrar antes de cada una**. Sin eso, la de horas
   daba 995 en vez de 1020 por contaminación de la de marcas (no era el motor).
2. Un dev server que arranca dentro de un `flock` **hereda el descriptor** y deja el candado
   tomado para toda la máquina. El candado debe cubrir solo la corrida de tests.
3. Nunca `pkill -f <patrón>` si el patrón aparece en tu propio comando: mata el shell. Matar
   por PID.

## Ola O4 en curso

Worktrees `09-reportes` y `11-passkeys` sobre `486c844`, puertos 5109 y 5111.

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

1. **Pedir al usuario el OK para fusionar `integration/ola-o1` en `main`** (y decidir si se
   publica el repo privado en GitHub). `main` no se toca sin su autorización.
2. Ola O2: tarjetas **05 · pantalla QR del local** y **06 · turnos**, cada una en su worktree
   con rama propia, creadas desde `integration/ola-o1` (para no repetir lo ya integrado) y su
   `vp install` propio. `qrcode-generator` ya está en `package.json` (aprobado por el usuario).
3. Después: O3 con 07 (motor de horas, toca dinero: revisar la tabla de casos) y 08 (panel de
   supervisor), O4 con 09 (reportes CSV) y 11 (registro de passkeys), y cierre con la tarjeta
   10 (E2E de los flujos críticos con la API real, sin mocks).

## Notas de entorno

- `vp env on` quedó activo (modo gestionado): los proyectos usan su propio `.node-version` y
  `devEngines.packageManager`. Afecta a todos los proyectos de Vite+ de la máquina.
- Cloudflare CLI pide `secret-tool` (keyring del SO) para el login; no está instalado y no se
  instalará sin autorización.
