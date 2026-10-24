# Handoff de LiteClock

Actualizado: 2026-10-24 · Rama activa: `main` @ `462004e` · Sin publicación remota.

## Estado actual

- La ola O4 (tarjetas 09, 11 y 10) está integrada localmente en `main` por squash `49546f4`;
  `integration/ola-o4` se conserva en `99bb2f0`. Entrega de la tarjeta 10: `d0c661a`.
- `main` local avanzó desde `22a3280`; `origin/main` sigue en `22a3280`. No hubo push, PR ni deploy.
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
  libres. Tras el squash en `main`, se repitieron check, test, build y Playwright con los mismos
  resultados; `git diff --check 22a3280..49546f4` no reporta errores.

## Ola O4 integrada localmente

- Tarjeta 09: reportes, integrada y verificada localmente (HTTP 30/30).
- Tarjeta 11: registro/revocación de passkeys, integrada y verificada localmente (HTTP 23/23).
- Tarjeta 10: E2E de flujos críticos, integrada y verificada arriba.
- Base previa: `main` `22a3280`; O4 en `49546f4`; política en `15f554a`/`7e7006f`; benchmark y
  handoff actualizados en `462004e`. Rama de integración conservada `integration/ola-o4` `99bb2f0`.

## Políticas y riesgos

- La selección de modelos por rol sigue la sección 14 de `herdr-delegation`; el benchmark vigente
  `~/projects/bench-modelos/resultados/ultimo.md` fue actualizado el 2026-10-24.
- `docs/PLAN.md` y `AGENTS.md` siguen el benchmark disponible del 2026-10-24 y su cascada:
  Zen → Kilo → NVIDIA GLM-5.3 → Google → OpenRouter → Requesty → Z.ai → Luna. Kilo fue el mejor
  medido; Z.ai modificó tests y no es implementador; Nemotron falló con tildes y se omite en
  tareas con texto español. Codex Luna es automático solo tras agotar los gratuitos y con cuota
  sobre 30 %.
- Sigue pendiente una prueba manual del registro real de passkeys en un dispositivo.
- Worktree `10-e2e-playwright` retirado tras descartar su única marca automática `hasInstallScript`
  del lockfile; la rama `feat/10-e2e-playwright` se conserva. Workers cerrados.

## Continuidad

- Seguir desde `main` local. No publicar (`push`, PR o deploy) sin autorización explícita.
- Las tarjetas 00–11 del MVP están completas. La verificación real de registro de passkeys
  requiere un dispositivo; deploy requiere que el usuario inicie sesión en Cloudflare.
- Si empieza otra etapa, revisar `docs/PLAN.md`, `docs/tasks/` y este handoff. Antes de cambios,
  aplicar la cascada de modelos vigente y comprobar disponibilidad/cuota.
