# 12 · Registro de passkeys en Ajustes

- Estado: implementada en el worktree (pendiente de integración por el coordinador)
- Fase: paralela
- Ejecutor: free
- Depende de: 04, 11
- Rama: feat/12-passkey-registration-ui
- SHA base: fb5d0dc
- Asignada a: lc-12 (worker, OpenCode Zen gratuito; pie confirmado: GLM-5.3-Flash Free)

## Objetivo

Permitir que un trabajador inicie y complete el registro de su propia passkey desde Ajustes,
vea la nueva credencial en la lista y entienda los errores del navegador o del servidor.

## Alcance

- `src/app/screens/SettingsScreen.tsx`
- `src/app/screens/styles/settings.css`
- `src/lib/api.ts`
- Tests focalizados de cliente/UI donde encaje con la estructura existente.

## Contrato

- Usar `startRegistration` de la dependencia instalada `@simplewebauthn/browser`.
- Orden: `POST /api/passkeys/register/options` → `startRegistration(options)` →
  `POST /api/passkeys/register/verify` con `{ credential, deviceLabel }` → refrescar
  `GET /api/passkeys`.
- Mantener el challenge y su cookie HttpOnly bajo control del servidor; no persistirlos ni
  exponer la clave pública o la respuesta completa de credencial en UI/logs.
- La etiqueta se captura antes de empezar la ceremonia, no puede quedar vacía tras trim y debe
  respetar el límite de 100 caracteres del servidor.
- Mostrar estado de carga, éxito y error, incluida cancelación del navegador; permitir reintentar
  iniciando una ceremonia nueva. No mostrar éxito si la lista no se refresca correctamente.
- Retirar el texto obsoleto que dice que el registro está pendiente en el servidor.
- Conservar listado actual y su formato; no ampliar el alcance a revocación.

## Fuera de alcance (no tocar)

- `routes/**`, `shared/**`, `db/**`, `auth.ts`, esquema y migraciones.
- `package.json`, lockfile, dependencias, `env.ts`, `vite.config.ts` y CI.
- Flujos de marcado/passkey assertion, passkeys de otras personas o diseño nuevo fuera de Ajustes.
- No enviar datos reales ni credenciales a servicios externos.

## Criterios de aceptación

- [x] Un trabajador con sesión puede registrar una passkey desde Ajustes y la ve en la lista.
      **Con ceremonia simulada en navegador real** (Chromium vía Playwright; sin base con
      usuarios en este worktree ni re-sembrar por instrucción): estado de éxito con mensaje
      «Passkey «Teléfono de oficina» registrada.» y fila nueva en la lista
      (`.tmp/ajustes-exito.png`). El flujo con autenticador físico queda como verificación
      manual (mismo pendiente ya anotado en la tarjeta 11).
- [x] La UI cumple el orden del contrato y muestra etiqueta legible/validada. **11 tests
      focalizados** (`tests/passkey-registration-flow.test.ts`): opciones → crear → verify →
      refresco, etiqueta recortada y validada antes de la ceremonia (vacía y >100 sin iniciar).
- [x] Cancelar o fallar WebAuthn/API deja un mensaje claro, conserva la lista previa y permite
      reintentar. **Tests** (cancelación no llama verify; error de API no consulta lista) y
      **visual** (`.tmp/ajustes-cancelado.png`, `.tmp/ajustes-conflicto.png`); reintentar
      probado por test con ceremonia nueva.
- [x] La pantalla muestra capacidad no disponible/insecure context sin romper Ajustes.
      **Visual** (`.tmp/ajustes-inseguro.png`, `isSecureContext` forzado a false), la lista
      y el resto de Ajustes siguen operando.
- [x] No hay mensajes falsos de éxito ni se imprimen credenciales/challenges en consola.
      **Tests** (refresco fallido y lista sin la credencial nueva → error, no éxito) y
      **auditoría de consola limpia** en las 7 capturas.
- [x] Cobertura focalizada del flujo de éxito y error/cancelación: suite nueva Vitest con
      puertos dobles (11 tests; total del proyecto 26 archivos / 207 tests).
- [x] `vp check`, `vp test` y `vp build` pasan (194 archivos; 207/207; PWA 10 entradas).

## Pruebas requeridas

- Tests de integración UI/API cliente: opciones → registro → verify → refresco; error en ceremonia
  y error de API; validar que no se llama a verify si la ceremonia se cancela.
- Revisar visualmente Ajustes en móvil y escritorio; si hay un navegador local disponible,
  probar ceremonia con autenticador virtual, sin sustituir la verificación física.

## Recursos exclusivos

- Puerto de desarrollo: 5112 (usar `--strictPort`).
- Datos o base local propios: no aplica; no ejecutar suites HTTP ni resembrar.

## Contexto

- Leer `AGENTS.md`, `docs/PLAN.md`, `docs/tasks/04-pwa-trabajador.md` y
  `docs/tasks/11-passkeys.md`.
- Endpoints existentes: `routes/api/passkeys/register/options.ts`, `register/verify.ts` y
  `routes/api/passkeys/index.ts`; sus contratos están en la tarjeta 11.
- API de cliente existente: `listPasskeys` y tipos `PasskeySummary` en `src/lib/api.ts`.
- Límite backend de etiqueta: `MAX_DEVICE_LABEL = 100` en
  `shared/passkeys/registration.ts` (solo lectura; no modificar shared).

## Entrega

- SHA final: commit de esta rama `feat/12-passkey-registration-ui` (coordinador: leer
  `git log -1` al integrar; el SHA no puede firmarse en el propio archivo).
- Archivos tocados:
  - `src/lib/api.ts` — ceremonia de registro del cliente: `DEVICE_LABEL_MAX` (leído del
    límite del servidor), `deviceLabelProblem`, `fetchPasskeyRegistrationOptions`
    (`POST /api/passkeys/register/options`), `verifyPasskeyRegistration`
    (`POST /api/passkeys/register/verify` con `{ credential, deviceLabel }`),
    `describeWebAuthnError` (mensajes claros de cancelación/limite/notSupported), puerta
    de puertos inyectables `PasskeyRegistrationPort` + `defaultPasskeyRegistrationPort`
    (`startRegistration` de `@simplewebauthn/browser`; en ronda 2 ese paso descarta
    `expiresAt` del envelope del servidor para que a la librería solo llegue el JSON sin
    esa clave) y `emptyPasskeysCopy(canRegister)` (texto de lista vacía según el
    contexto); `registerPasskey`: opciones → crear → verify → refresco; la cancelación
    del navegador NO llega a verify; sin refresco confirmado NO hay éxito; códigos
    nuevos `WEBAUTHN_CANCELED` / `WEBAUTHN_FAILED` de solo cliente y rutas nuevas en
    `ApiPath`.
  - `src/app/screens/SettingsScreen.tsx` — formulario de registro en la sección Passkeys
    (etiqueta capturada y validada antes de empezar, `maxLength=100`, campo deshabilitado
    durante la ceremonia), sección con `aria-busy` mientras corre la ceremonia y región
    viva `<div aria-live="polite" aria-atomic="true">` SIEMPRE montada que contiene el
    progreso («Esperando el autenticador…», solo durante la espera) y el resultado
    (`message-ok` solo tras refresco confirmado, advertencia de cancelación/capacidad y
    `message-error`); el botón mantiene el texto constante «Registrar passkey»; aviso de
    «no disponible» cuando falta `isSecureContext` o WebAuthn, y lista vacía con
    `emptyPasskeysCopy(canRegister)`: invita a crear una solo si el registro está
    disponible aquí. Importa `browserSupportsWebAuthn` y `ApiError` de la API existente;
    no toca otros flujos.
  - `tests/passkey-registration-flow.test.ts` — suite Vitest nueva (14 tests) con
    puertos dobles: orden del contrato, etiqueta inválida (vacía y larga), error de API
    en opciones, cancelación de navegador (sin verify ni refresco), passkey duplicada en
    el autenticador, error desconocido del navegador, error de server en verify (sin
    refresco), refresco fallido → sin éxito, lista sin la credencial nueva → sin éxito,
    y reintentar con ceremonia nueva. En ronda 2 se añadió el mock real de
    `@simplewebauthn/browser` para probar el PUERTO POR DEFECTO: a `startRegistration`
    no le llega `expiresAt`; y las dos ramas de `emptyPasskeysCopy` (invita a crear una
    solo cuando el registro está disponible).
  - `src/app/screens/styles/settings.css` — SIN cambios: el formulario reutiliza las
    clases globales ya existentes (`.settings-form`, `.field*`, `.button-primary`,
    `.message-*`).
- Comandos ejecutados y resultado (todo el trabajo pesado bajo
  `flock ~/.cache/herdr/pesado.lock`):
  - `vp check --fix` + `vp check` → 194 archivos formateados, 0 avisos de lint, 0 errores
    de tipos (una misma errata de firma corregida y una variable `setCanRegister` sin
    uso eliminada durante la pasada).
  - `vp test` → 26 archivos, **207/207 tests** en verde (11 nuevos).
  - `vp build` → OK (PWA generateSW, 10 entradas de precache).
  - Preparación del worktree: `vp install` (no tocó dependencias) y
    `vp env exec -- npx void prepare` para regenerar `.void/` (artefacto gitignored que
    faltaba en este worktree nuevo).
  - Puerto 5112 (`--strictPort`): servidor de desarrollo levantado para la verificación
    visual y **detenido por PID** al terminar (puerto y candado libres; los endpoints
    sin sesión respondieron 403, ninguna escritura en base).
  - Playwright bajo candado (`.tmp/ajustes-visual.mjs`): la base local de este worktree
    no tiene usuarios y el seed quedó prohibido, así que la sesión y los endpoints de
    passkeys se SIMULARON con datos de ejemplo inventados; el HTML/CSS/React visible es
    el real. Capturas en `.tmp/`: escritorio, validación, cancelación, éxito, conflicto,
    inseguro y móvil (Pixel 7), todas con auditoría de consola limpia y sin
    desbordamiento horizontal en móvil (>1 px).
  - **Ronda 2 (correcciones H2/H3/H4, mismo worktree):**
    - `vp check --fix` + `vp check` → 0 avisos de lint y 0 errores de tipos (157
      archivos).
    - `vp test` → **210/210 tests** en verde (14 de esta tarjeta: +3, ver más abajo).
    - `flock -w 900 ~/.cache/herdr/pesado.lock vp build` → OK (PWA generateSW, 10
      entradas de precache).
    - Playwright bajo candado, guion extendido: escenario nuevo «ceremonia en curso»
      (autenticador colgado) aserta `section[aria-busy="true"]`, «Esperando el
      autenticador…» dentro de `div[aria-live="polite"]` y texto del botón constante
      (captura `ajustes-ceremonia.png`); contexto inseguro con lista VACÍA asertando la
      copia neutra exacta sin «Crea una» (captura `ajustes-inseguro.png` regenerada);
      auditoría de consola limpia y móvil sin desbordes.
    - Servidor del puerto 5112 (`--strictPort`) levantado solo para la verificación
      visual y **detenido por PID** al terminar.
- Riesgos, dudas y decisiones pendientes:
  1. **Flujo real pendiente de dispositivo**: la ceremonia con huella/rostro/llave física
     contra el servidor (y el 409 real de credencial duplicada) no es alcanzable en
     Chromium headless sin autenticador; queda para la verificación manual ya anotada en
     la tarjeta 11. Solo se cambió el transporte, no el código de producción.
  2. **Éxito condicionado al refresco**: si verify responde pero `GET /api/passkeys`
     falla u omite la credencial, la UI muestra «La passkey se registró, pero la lista
     no quedó actualizada…» en tono error (decisión: preferí nunca afirmar éxito sin
     confirmación del servidor, aunque la passkey ya exista; un reintento cae en el 409
     CONFLICT honesto).
  3. **Css sin tocar**: si el coordinador quiere más aire entre formulario y lista,
     tocar solo `settings.css`.
  4. `package-lock.json` conserva la línea `hasInstallScript` preexistente (tarjeta 10):
     NO forma parte de este commit, igual que en la entrega de la tarjeta 11.
  5. Sin `push` ni `merge` (política del proyecto): la rama local queda lista para
     squash del coordinador.
  6. **H1 de la revisión descartado tras verificar el flujo**: las rutas de registro llaman
     `authenticated(c)`, que invoca `guardRequest(c)` en `shared/auth/session.ts:17-20`.
     El revisor buscó llamadas directas en rutas y no siguió este helper; no queda un
     hallazgo CSRF para el flujo de esta tarjeta.

## Relevo

- De → a: `lc-12` / GLM-5.3-Flash Free → coordinador (integración, squash y escribir el SHA definitivo en Entrega) · ronda 2, correcciones de la revisión · 2026-10-25.
- Hecho: ronda 1 = commit `7056684`; ronda 2 H2/H3/H4 en este commit — H2: sección Passkeys con `aria-busy` y región viva `<div aria-live="polite" aria-atomic="true">` siempre montada con progreso «Esperando el autenticador…» y botón de texto constante. H3: `emptyPasskeysCopy(canRegister)` en `src/lib/api.ts`, copia neutra si no se puede registrar. H4: `createCredential` descarta `expiresAt` (rest) y `startRegistration` recibe el JSON de la librería. Tests: 3 nuevos (mock real de `@simplewebauthn/browser` para el puerto por defecto; dos ramas de la copia), 210/210.
- Pendiente: integración del coordinador y verificación manual con autenticador físico real (herencia). H1 CSRF fue un falso positivo: `authenticated(c)` llama `guardRequest(c)` antes de la operación.
- Último error: ninguno en esta ronda; `vp check`, `vp test`, `vp build` y Playwright en verde al primer intento.
- Decisiones: el estado de la ceremonia se anuncia en el contenedor vivo (no cambiando el texto del botón); lista vacía neutral solo cuando `canRegister=false`; sin backend, sin dependencias, sin suites HTTP ni seed.
- Cómo verificar: `vp check`; `vp test` (210/210, 14 de esta tarjeta); `vp env exec -- npx void prepare` si falta `.void/`; `flock -w 900 ~/.cache/herdr/pesado.lock vp build`; visual opcional: `vp dev --port 5112 --strictPort` + `node .tmp/ajustes-visual.mjs` (escenario «ceremonia en curso» e inseguro con lista vacía).
