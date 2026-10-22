# 10 · E2E de flujos críticos con Playwright

- Estado: pendiente
- Fase: cierre (O5, arranca cuando se libere un slot de worker)
- Ejecutor: free (OpenCode gratuito)
- Depende de: 03, 04, 08
- Rama: feat/10-e2e-playwright
- SHA base: (lo completa el coordinador al asignarla)
- Asignada a: (agente y pane de Herdr)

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

- [ ] `vp env exec -- npx playwright test` pasa en verde en Chromium.
- [ ] El flujo de login cubre caso feliz y contraseña incorrecta.
- [ ] El flujo de marcado comprueba la hora y la garantía visibles en pantalla.
- [ ] El flujo de aislamiento entre sedes está cubierto y falla si se rompe el filtro por sede.
- [ ] Los tests son deterministas: no dependen de la hora real ni del orden de ejecución.
- [ ] `vp check`, `vp test` y `vp build` en verde.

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

- SHA final:
- Archivos tocados:
- Comandos ejecutados y resultado:
- Qué quedó como prueba manual y por qué:
- Riesgos, dudas y decisiones pendientes:
