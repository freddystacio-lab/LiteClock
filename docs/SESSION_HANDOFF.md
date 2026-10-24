# Handoff de LiteClock

Actualizado: 2026-10-24 · Rama activa: `integration/ola-o4` · Sin publicación.

## Estado actual

- La rama local de integración contiene las tarjetas 09, 11 y 10. La tarjeta 10 se integró
  desde `feat/10-e2e-playwright` en `5d75f66`; entrega del worker: `d0c661a`.
- `main` y `origin/main` no se modificaron. No hubo push, PR, merge a `main` ni deploy.
- `docs/STATUS.md` se retiró; este archivo queda como handoff actual y portable.

## Tarjeta 10 · E2E real

- Playwright verifica login válido/inválido, marcas PIN con API real, visualización de la marca
  recién creada en el panel/API del supervisor y aislamiento entre Centro y Norte.
- Revisión independiente: se corrigió el 401 permitido de login y se añadió aserción de
  visibilidad; el supuesto hueco en `GET /api/supervisor/marks` era un falso positivo. La ruta
  valida membresía y filtra por la sede de sesión.
- Relevo de modelos: Zen agotado → OpenRouter agotado → NVIDIA no configurado → Kilo Auto Free
  (confirmado en el footer y usado para completar). Google Gemini 2.5 Flash no estaba disponible
  para usuarios nuevos. No se usó Codex.
- Verificación del coordinador sobre `integration/ola-o4`: `vp check` correcto (192 archivos,
  sin warnings, lint ni errores de tipos); `vp test` 25/25 archivos y 196/196; Playwright 8/8
  (móvil/escritorio, tarjetas 09 y 10); `vp build` correcto con 10 entradas PWA. Playwright y
  build se ejecutaron bajo `~/.cache/herdr/pesado.lock`; el puerto 5110 y el candado quedaron
  libres. `git diff --check 30224b0..HEAD` no reportó errores antes de integrar.

## Ola O4 integrada localmente

- Tarjeta 09: reportes, integrada y verificada localmente (HTTP 30/30).
- Tarjeta 11: registro/revocación de passkeys, integrada y verificada localmente (HTTP 23/23).
- Tarjeta 10: E2E de flujos críticos, integrada y verificada arriba.
- Base de integración: `main` local `22a3280`; rama de trabajo `integration/ola-o4`.

## Políticas y riesgos

- La escalera de trabajadores vigente está en `AGENTS.md` y sigue la sección 13 de
  `herdr-delegation`; escoger modelos por rol según sección 14 cuando el archivo del benchmark
  exista. En esta sesión `~/projects/bench-modelos/resultados/ultimo.md` no existía, por lo que
  se usó la cascada por proveedor; conviene actualizar el benchmark.
- `docs/PLAN.md` aún contiene la regla antigua «Solo OpenCode gratuito. Codex no se usa». Se
  propone sustituirla por la cascada vigente de ocho escalones (incluye Requesty y Z.ai) y Luna
  automática al final con cuota sobre 30 %. El plan maestro no se cambió.
- Sigue pendiente una prueba manual del registro real de passkeys en un dispositivo.
- `package-lock.json` tiene cambios locales de `vp install` (`hasInstallScript`); no incluirlos
  en commits. No se modificó ni se publicó.

## Continuidad

- Seguir trabajando solo en `integration/ola-o4`; no tocar `main` ni publicar sin autorización
  explícita.
- Si se reanuda desarrollo, revisar `docs/PLAN.md`, `docs/tasks/` y este handoff. Ejecutar
  `vp check`, `vp test`, `vp build` y las suites HTTP relevantes; para Playwright usar datos de
  ejemplo, re-sembrar antes y respetar el candado de trabajo pesado.
