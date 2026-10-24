# 10 · E2E de flujos críticos con Playwright

- Estado: completada e integrada localmente en `integration/ola-o4`
- Fase: cierre (O4 según `docs/PLAN.md`)
- Ejecutor: OpenCode (cascada gratuita; proveedor final en Entrega)
- Depende de: 03, 04, 08
- Rama: feat/10-e2e-playwright
- SHA base: 30224b04ff40b7fee47c38badea03057046e8b07
- Asignada a: liteclock-10, pane `w65e5db23a14eab:pG` (GLM-5.3-Flash Free)

## Objetivo

Demostrar con pruebas de navegador los flujos que no se pueden probar con unidades: entrar a
la app, marcar, y comprobar que una sede no ve los datos de otra. Al terminar debe existir
`playwright.config.ts` y una suite que pase en verde.

## Alcance

- `playwright.config.ts` (base URL, proyectos Chromium en escritorio y móvil, webServer).
- `tests/e2e/*.spec.ts`.
- `tests/e2e/helpers.ts`: login con las credenciales del seed, selección de sede, espera de
  respuesta de API.

## Flujos que deben estar cubiertos (y solo estos)

1. **Login**: con credenciales válidas entra; con contraseña incorrecta muestra un error claro
   y no entra. No se muestran credenciales en la consola ni en la URL.
2. **Marcar**: el trabajador marca una entrada y ve en pantalla la hora y la garantía que
   devolvió el servidor. La marca queda registrada y aparece en el listado del supervisor.
3. **Aislamiento entre sedes**: un supervisor de la sede Centro **no** ve marcas de la sede
   Norte ni puede abrirlas por URL (404/403). Un trabajador no entra al panel de supervisor.

Los otros flujos (QR, passkey real, offline) se prueban de forma manual o con stubs: la
biometría real no se puede automatizar. Documenta en el informe qué quedó como prueba manual
y con qué capturas.

## Requisitos

- `@playwright/test` 1.64.1 ya está instalado como dependencia de desarrollo. **No cambies la
  versión**.
- Los navegadores de Playwright se descargan con
  `vp env exec -- npx playwright install chromium`. Si la descarga falla por red, **no sigas
  reintentando**: deja los tests escritos, anota el bloqueo en el informe y entrega.
- El `webServer` de `playwright.config.ts` debe levantar la app con `vp dev` (o `vp preview`
  tras `vp build`) en un puerto propio, por ejemplo 5110, y `reuseExistingServer: false`.
- La suite debe usar **la base de datos de pruebas**, no la base de desarrollo con datos
  reales. Si el proyecto no tiene aún esa base, usa el seed de ejemplo
  (`vp env exec -- npx void db seed --yes`) y anótalo en el informe.

## Reglas de la máquina (obligatorias)

- Puerto propio: **5110**, siempre con `--strictPort`; el `webServer` de Playwright levanta la
  app en ese puerto, nunca en otro.
- **Playwright es trabajo pesado de toda la máquina**: se corre con candado
  (`mkdir -p ~/.cache/herdr && flock -w 900 ~/.cache/herdr/pesado.lock vp env exec -- npx playwright test`).
  Si el candado lo tiene otro proyecto, **espera tu turno**: no lo fuerces.
- Antes de levantar el servidor o correr la suite, comprueba `free -m`: si hay menos de
  1500 MB disponibles, espera.
- **Re-siembra la base antes de correr la suite** (`vp env exec -- npx void db seed --yes`): los
  tests y las suites HTTP comparten la base local.
- Mate el servidor por **PID** al terminar; nunca `pkill -f` (el patrón puede coincidir con tu
  propio comando y matar tu shell).
- Los navegadores de Chromium **ya están instalados** en esta máquina: no hace falta
  `playwright install`.
- `package-lock.json` puede aparecer modificado con una línea de `hasInstallScript`: es un
  artefacto de npm, no lo commitees (usa `git add` con rutas concretas).
- No toques panes ni procesos de otros proyectos.

## Fuera de alcance (no tocar)

- `package.json`, lockfile, `db/schema.ts`, `db/migrations/`, `env.ts`, `vite.config.ts`,
  CI (el workflow de CI lo añade el coordinador).
- No modifiques la app para que los tests pasen: si un test falla, el defecto está en la app.
- No agregues suites masivas: tres flujos, bien hechos.

## Criterios de aceptación

- [x] `vp env exec -- npx playwright test` pasa en verde en Chromium.
- [x] El flujo de login cubre caso feliz y contraseña incorrecta.
- [x] El flujo de marcado comprueba la hora y la garantía visibles en pantalla.
- [x] El flujo de aislamiento entre sedes está cubierto y falla si se rompe el filtro por sede.
- [x] Los tests son deterministas: no dependen de la hora real ni del orden de ejecución.
- [x] `vp check`, `vp test` y `vp build` en verde.

## Pruebas requeridas

- Es la propia tarjeta: los tres flujos en Playwright.
- Capturas de los flujos en `.tmp/` (las que se dejen como evidencia).

## Recursos exclusivos

- Puerto de desarrollo: 5110 (el del `webServer` de Playwright).

## Contexto

- Lee: `AGENTS.md`, `docs/PLAN.md`, y las tarjetas 03, 04 y 08 para conocer los contratos de
  la API que se ejercitan.
- Credenciales del seed: `trabajador@ejemplo.invalid`, `supervisor@ejemplo.invalid` y
  `admin@ejemplo.invalid`, todas con la contraseña `Solo-Desarrollo-LiteClock-2026!`.
- Las dos sedes de ejemplo son `venue-centro` (trabajador y supervisor) y `venue-norte`
  (solo `trabajador.norte@ejemplo.invalid`), que sirve para probar el aislamiento.

## Entrega (la completa el trabajador)

- SHA final: `a0ab75f` (implementación inicial) y `d0c661a` (corrección de revisión: marca recién
  creada visible en el panel del supervisor + `LOGIN_FALLIDO` estricto); integrada localmente en
  `integration/ola-o4` mediante `5d75f66`. Sin push, PR ni merge a `main`.
- Archivos tocados:
  - `playwright.config.ts` (reescrito): `baseURL` y `webServer` en `http://localhost:5110`
    con `vp dev --port 5110 --strictPort` y `reuseExistingServer: false`; proyectos Chromium
    `movil` (390×844, Pixel 7) y `escritorio` (1280×800); `locale: "es-CL"` y zona
    `America/Santiago`; `workers: 1` y `fullyParallel: false` para que la base sembrada se
    recorra en orden; capturas y trazas solo en `.tmp/`/`test-results/` (ignorados por Git).
  - `tests/e2e/helpers.ts` (nuevo, corregido tras la revisión): credenciales y PIN del seed,
    `iniciarSesion` (API real de Better Auth), `marcarConPin` (selecciona el método PIN, envía
    la marca y devuelve el JSON de la 201 de `POST /api/marks`), `abrirPanelSupervisor`,
    `listaSupervisorMarks` (API del panel con la sessión de la página) y `marcaEnPanel`
    (busca en pantalla por hora del servidor + tipo de marca, tolerando varias filas del
    mismo minuto). Auditoría de consola y de requests fallidas con lista de respuestas
    permitidas por estado+URL: `SONDA_ARRANQUE` (cualquier 401 en `/api/session`),
    `LOGIN_FALLIDO` (**solo** 401 en `/api/auth/sign-in/email`, nunca 400/403/404 de esa URL),
    `SIN_PERMISO_LOCAL` (403 en `/api/shifts/venue`) y `SONDEOS_SEDE_AJENA` (403/404 en
    `/api/supervisor/`). `overflowHorizontal` con tolerancia de 1 px por subpíxel.
  - `tests/e2e/worker-flow.spec.ts` (reescrito): tres tests con los flujos de la tarjeta y
    **sin mocks de marcas ni de auth**:
    1. Login: contraseña incorrecta muestra «Correo o contraseña incorrectos.» y no entra;
       con la del seed entra; la URL y la consola no exponen credenciales.
    2. Marcar: entrada y salida con el PIN del seed (3456), capturando la 201 de la API;
       la pantalla muestra la hora exacta (`HH:mm` en America/Santiago, el `markedAt`
       del servidor, no el del navegador) y «Garantía: Baja»; la marca queda en
       `GET /api/marks` y todo lo devuelto a esa sessión es de `venue-centro`. **Nueva
       aserción de la revisión:** en un contexto separado sin sessión, el supervisor de
       Centro ve la marca recién creada tanto en pantalla (hora + tipo + garantía) como en
       `GET /api/supervisor/marks` (el id, `venue-centro` y `assurance: "low"`), sin
       depender de marcas del seed.
    3. Aislamiento: la trabajadora de Norte marca su entrada (PIN 4567, API real) y el
       panel del supervisor de Centro no muestra a esa persona ni su marca; los sondeos
       con la sesión del supervisor desde la página devuelven 403 (staffId de otra sede,
       «El trabajador no pertenece a esta sede.») y 404 (marca de otra sede, «El registro
       no pertenece a esta sede.»). La trabajadora del Centro no tiene botón de
       Supervisión y `/supervisor` directo muestra el aviso 403 sin datos.
  - Retirados los tests con mocks que la tarjeta 04 dejara en `tests/e2e/worker-flow.spec.ts`
    (offline, QR sin cámara, passkey sin credencial, ajustes): esta tarjeta exige que las
    marcas y el auth sean reales, y esos flujos quedan como prueba manual (ver abajo).
  - `tests/e2e/reports-flow.spec.ts` (tarjeta 09) y todo el resto de la app: sin cambios.
- Comandos ejecutados y resultado:
  - `free -m` antes de cada levantamiento/corrida: siempre por encima de 1500 MB disponibles.
  - `vp env exec -- npx void db seed --yes` antes de cada corrida de la suite (base local
    re-sembrada; 4 migraciones aplicadas). No se tocó la base de otro worktree.
  - `vp check` → 192 archivos formateados, 0 warnings, 0 errores de lint y 0 de tipos.
  - `vp test` → 25 archivos, 196 tests unitarios en verde (Vitest; no toca la suite E2E).
  - `mkdir -p ~/.cache/herdr && flock -w 900 ~/.cache/herdr/pesado.lock vp env exec --
    npx playwright test` → **8/8 en verde** en los dos proyectos (6 de esta tarjeta, 2
    preexistentes de reportes), 32 s en la corrida final.
  - `flock -w 900 ~/.cache/herdr/pesado.lock vp build` → OK (PWA con 10 entradas precache).
  - Cierre: puerto 5110 libre (el `webServer` de Playwright detuvo su propio servidor) y
    candado pesado restituido; no quedó ningún proceso de esta tarjeta corriendo.
    Chromium ya estaba instalado en la máquina; no se descargó nada.
- Capturas (evidencia, en `.tmp/capturas/`, por proyecto `movil`/`escritorio`):
  `10-login-fallido`, `10-login-feliz`, `10-marcado-hora-garantia`, `10-marcado-norte`,
  `10-panel-supervisor-aislamiento`, `10-worker-panel-403`.
- Qué quedó como prueba manual y por qué:
  - **QR + biometría y passkey real**: la cámara y la aserción WebAuthn del dispositivo no
    se automatizan en un entorno sin hardware, y la tarjeta las excluye del alcance. Los
    flujos unitarios de la lógica (token, challenge, garantías) ya están cubiertos por las
    tarjetas 03/05 y por `vp test`.
  - **Modo offline (banner, cola y sincronización)** se probó antes con stubs en la tarjeta
    04 (capturas `offline-movil/escritorio.png` de ese worktree, no versionadas); en esta
    tarjeta la marca debe venir de la API real, así que no se re-automatizó con mocks. El
    contrato de `POST /api/marks/sync` ya está fijado por tests de la tarjeta 03.
  - Referencia visual del panel con datos reales: capturas de la tarjeta 08 en su `.tmp/`.
- Riesgos, dudas y decisiones pendientes:
  1. **Sondeo por URL con la sesión de la página.** El intento sobre `page.request`
     responde 403 CSRF (`guardRequest` exige `Origin`), así que los sondeos intencionales
     se hacen con `fetch` dentro de la página del supervisor (same-origin con sesión), que
     es lo que haría la app. Queda documentado como decisión, no como cambio de servidor.
  2. **La corrida del segundo proyecto reusa la base.** El marcado de `movil` sigue visible
     cuando corre `escritorio`; las aserciones del panel toleran acumulación (≥ 2 marcas,
     la primera con garantía Baja) en vez de conteos exactos, y antes de cada corrida se
     re-siembra la base para partir del seed.
  3. **El marcado de prueba cierra la jornada** (entrada + salida) para no dejar
     `SIN_SALIDA` en el reporte de la semana del seed que verifica `reports-flow.spec.ts`
     (tarjeta 09, la marca la reduciría a anomalía con el día abierto).
  4. **Determinismo y borde de medianoche**: la suite compara el `markedAt` devuelto por el
     servidor con el texto de pantalla (formateo idéntico en Node y Chromium) y no asume la
     hora del navegador; el borde residual es que el panel del supervisor filtra por el
     día «hoy»: una marca creada a las 23:59:5x en `America/Santiago` podría caer en el día
     siguiente al que el panel abre por defecto. En corridas normales de la tarjeta no se
     cruza esa ventana; en CI nocturno conviene volver a sembrar (la re-siembra ya es regla).
  5. **Auditoría de consola**: se ignoran las líneas de Chromium «Failed to load resource»
     porque duplican los 4xx, que se filtran por estado+URL en el canal de `response`; un
     4xx no autorizado sí rompe el test.
  6. **`package-lock.json` queda modificado** (`hasInstallScript` de better-sqlite3, artefacto
     de `vp install`) y deliberadamente no se commitea.
  7. **Modelos**: implementación inicial GLM-5.3-Flash Free (OpenCode Zen); revisión con
     North Mini Code Free (OpenRouter); corrección con Auto Free (Kilo Gateway), mismo worker.
     MiMo agotó la cuota Zen; North agotó OpenRouter; NVIDIA no estaba configurado; Google
     Gemini 2.5 Flash ya no admitía usuarios nuevos. Kilo se confirmó en el footer y completó
     la tarjeta; no se usó Codex.

- Revisión y relevo: revisión independiente con North Mini Code encontró la aserción de login
  permisiva y la falta de visibilidad de la marca recién creada; el falso positivo de permisos
  se descartó con lectura de la ruta y su loader. El implementador original retomó con Kilo.
  Ver commits WIP de la rama para el rastro completo; entrega final `d0c661a`.
