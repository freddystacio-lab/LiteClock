# 15 · Hacer determinista la semana de reports-flow

- Estado: QA OK · PUERTA=ABIERTA · squash listo para commit local
- Fase: paralela
- Ejecutor: free
- Depende de: ninguna
- Rama: `fix/15-reports-flow-fixture`
- SHA base: `562bd6c`
- Asignada a: Kilo implementó; pane `w65e5db23a14eab:p1A` cerrado

## Objetivo

Evitar que `reports-flow.spec.ts` dependa de la semana real del reloj: el seed contiene marcas
del 19–20 de octubre de 2026, pero el reporte por defecto avanza con la fecha actual.

## Alcance

- `tests/e2e/reports-flow.spec.ts` únicamente.
- Fijar el reloj del navegador o el período consultado desde el test para que el reporte use la
  semana de las marcas del seed y la aserción `17 h` sea determinista.

## Fuera de alcance (no tocar)

- Código de la aplicación/reporte, seed compartido, esquema/migraciones, otros tests, workflows,
  dependencias o configuración.
- No usar bases compartidas/remotas ni datos reales. Seed/migración solo en D1 local tras autorización explícita.

## Criterios de aceptación

- [x] El test fija el reloj antes del primer `goto` al 20 oct 2026, 15:00 UTC, dentro de la semana seed.
- [x] `reports-flow.spec.ts` verifica las 17 h y pasa sin depender de la fecha real.
- [x] No cambia la lógica de producción ni el seed compartido.
- [x] `vp check`, `vp test` y `vp build` pasan.
- [x] E2E focal y `ti-qa` con `QA=OK` tras autorización y preparación de la D1 local de este worktree.

## Autorización D1 local

- El usuario autorizó el 2026-10-27 preparar exclusivamente la D1 local de este worktree mediante `vp env exec -- npx void db seed --yes` y ejecutar el E2E focal/`ti-qa`. Void documenta que este comando resetea la base local, aplica migraciones y carga el seed; no usar `--remote`.

## Pruebas requeridas

- Caso de reporte semanal con el reloj fijo dentro de la semana del seed y la aserción de 17 h.
- Verificación `ti-qa` completa antes de integrar; no ocultar ni omitir suites fallidas.

## Recursos exclusivos

- Worktree y D1 local propios; puerto de desarrollo `5108 --strictPort`.
- No compartir base, puerto ni servidor con otra tarjeta.

## Contexto

- `docs/tasks/13-evidence-security.md`: `QA=FALLA` por los dos casos móvil/escritorio en
  `reports-flow.spec.ts:66`; el resto de los seis E2E de esa corrida pasó.
- El seed trae marcas de 2026-10-19/20; el reporte por defecto consulta la semana actual
  (2026-10-26 a 2026-11-01).

## Entrega

- SHA implementación: `1a8a7f2`; registro de autorización: `c3733c3` (base `2581b14` fue un WIP interno con parche global
  que no cumple).
- Archivos tocados: `tests/e2e/reports-flow.spec.ts` (único). `package-lock.json` solo tiene
  la marca automática `hasInstallScript` generada por `vp install`, no incluida en commits.
- Comandos ejecutados y resultado:
  - `vp check` → pass: 198 files formateados, **0 advertencias**, 0 errores, 0 type errors
    (en la primera versión quedó `eslint(no-global-assign)` por `Date = patched`; se
    reemplazó por `page.clock.setFixedTime` y quedó limpio).
  - `vp test` → 26 archivos / **210 tests pasados** (0 fallidos).
  - `flock -w 900 ~/.cache/herdr/pesado.lock vp build` → built in 392ms (client) + SSR
    previa + PWA generateSW, 0 errores.
  - Antes de autorización no se ejecutaron E2E ni seed. Luego el usuario autorizó el scope local y `vp env exec -- npx void db seed --yes` reportó reset, 4 migraciones aplicadas y seed de ejemplo; sin `--remote`.
  - E2E focal: 2/2 (`reports-flow`, móvil y escritorio). `ti-qa`: QA=OK, check/test/build y 8/8 E2E.
  - Aviso residual: `ti-qa` reporta que E2E corrió sin `@axe-core/playwright`, por lo que no hubo auditoría de accesibilidad.
  - La lógica del rango se verificó con `npx tsx` contra
    `shared/shifts/week.ts` + `shared/shifts/timezone.ts`: con `FIXED_NOW = 2026-10-20T15:00Z`
    la semana queda `2026-10-19T03:00Z → 2026-10-26T02:59:59.999Z`, que cubre las cuatro
    marcas del seed (12:02Z, 21:01Z, 12:00Z, 21:30Z) → 1020 min → "17 h".
- Riesgos, dudas y decisiones pendientes:
  - Puerta abierta para `807ccdd53edf`. El hook parcial inicialmente falló al no resolver tipos Node; se añadió `/// <reference types="node" />` al spec (sin dependencia nueva), `vp check` focal y `vp staged` pasan.
  - `page.clock.setFixedTime` solo fija el reloj del navegador; no toca producción, seed, DB ni otros tests.
  - Se llama antes del primer `goto` porque `ReportsScreen` lee `Date.now()` al montar.

## Relevo

- De → a: worker `impl` Kilo → coordinador · pane `w65e5db23a14eab:p1A` cerrado · 2026-10-27.
- Hecho: `page.clock.setFixedTime` fija el navegador en `2026-10-20T15:00Z` antes del primer `goto`; elimina el parche global. SHA `1a8a7f2`.
- Verificado: `vp check` con 0 warnings, `vp test` 210/210 y build con candado pasan. Diff de producto limitado al spec permitido.
- Verificado después del seed local autorizado: reset + 4 migraciones + seed de ejemplo; E2E focal 2/2 y `ti-qa` `QA=OK` (8/8 E2E).
- Puerta `PUERTA=ABIERTA`; `vp staged` pasa con la referencia explícita a tipos Node. Commit squash local pendiente; sin push/PR/deploy. Aviso residual de accesibilidad por ausencia de `@axe-core/playwright`.
- Sin cambios a app, seed compartido, base, otros tests, dependencias ni workflows.
