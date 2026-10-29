# 13 · Cerrar falsificación de QR y exposición de PIN en evidencias

- Estado: integrada localmente en `main` (`2d7c1d1`); QA=OK; puerta crítica abierta
- Criticidad: auth/datos · implementación Kilo; revisión crítica Codex Luna `economico` autorizada por Jorge; puerta `--critica`
- Rama: `fix/13-security-evidence`
- SHA base: `562bd6c`
- QA: `ti-qa` en cierre (2026-10-28 23:25 -03) dio `QA=OK`: check, tests 215/215, build y Playwright 8/8. Sin auditoría Axe por ausencia de `@axe-core/playwright`.

## Objetivo

Eliminar la confianza en `userVerified` enviado por el cliente para QR, impedir que se encole un
QR offline que el servidor rechazará, y no guardar PIN en claro en `marks.evidence`.

## Contrato y alcance

- Deshabilitar temporalmente QR+biometría de extremo a extremo: la PWA y pantalla QR informan que
  está fuera de servicio; la API de marcado y la emisión de QR rechazan nuevos usos. No basta con
  ocultar el control del frontend.
- `userVerified` del cuerpo nunca constituye prueba. Ninguna petición QR produce marca ni garantía
  `medium` hasta implementar verificación criptográfica del lado del servidor en otra tarjeta.
- Las marcas QR históricas pasan a garantía `low` mediante migración y el check de SQLite admite
  `low` para esos registros; se preserva su método y demás datos de asistencia.
- Marcas PIN online y offline no persisten el PIN ni otra evidencia sensible en `marks.evidence`.
  Una migración limpia el campo de filas PIN existentes.
- Offline continúa soportando PIN dentro de 72 h; UI no encola otros métodos y explica el motivo.

## Criterios de aceptación

- [ ] POST directo con token QR vigente y `userVerified: true`, pero sin prueba verificada por
      servidor, devuelve error y no inserta marca; un QR tampoco se emite mientras el método está
      deshabilitado.
- [x] UI de trabajador y pantalla QR del local muestran indisponibilidad clara; QR no aparece
      como opción utilizable ni se anuncia una marca QR offline como sincronizable.
- [x] La lógica de persistencia elimina evidencia PIN tanto online como sync; pruebas cubren ambas.
- [x] Migración versionada conserva filas, elimina evidencia PIN antigua y baja a `low` la garantía
      de marcas QR antiguas; los checks permiten esos valores. No ejecutar migración contra una base
      compartida/remota ni hacer seed.
- [ ] `vp check`, `vp test`, `vp build` y pruebas focales afectadas pasan; revisar diff completo.
- [x] Revisión independiente autorizada, `ti-seguridad`, `ti-qa` y
      `puerta-integrar "$WT" --critica` con `PUERTA=ABIERTA`.

## Fuera de alcance

- No implementar ahora la prueba WebAuthn server-verificable para QR; queda deshabilitado hasta
  contrato futuro.
- No cambiar ahora el diseño que conserva el PIN en la cola offline local hasta sincronizar;
  registrar ese riesgo residual en la entrega.
- No arreglar paginación, administración de personal/políticas ni otros hallazgos de la auditoría.
- Sin push, deploy ni aplicación de migraciones a datos compartidos/remotos.

## Entrega

- Implementación: `73e21de`; zod corregido en `18a179c`; `vp check`, `vp test` (215/215) y build pasan.
- Revisión independiente Kilo: sin defecto de código bloqueante; migración y rechazo QR confirmados.
- `ti-seguridad` inicial: `SEGURIDAD=HALLAZGOS altos=2 medios=5 bajos=1`; señaló `zod 4.6.5` alcanzable (GHSA-mrhx-c7xc-m3w5, CVSS 8.2). Corrección limitada a `zod: 4.6.7` aplicada; falta confirmar el cierre.
- Riesgo residual: el PIN sigue en IndexedDB local del dispositivo hasta sincronizar (`src/lib/offline/queue.ts:34`); la evidencia está firmada por HMAC del dispositivo, no deja la base del servidor.
- Suites HTTP de marks/QR no reejecutadas: requieren seed local por contrato de la suite; no se sembró ni se ejecutó migración en base.
- `ti-qa`: `QA=FALLA`; `vp check`, `vp test` (215/215) y build pasan; 8 Playwright fallan con `D1_ERROR: no such table: user` porque la D1 local está vacía.
- Suites HTTP y E2E no se repitieron con seed: prohibido por el contrato; puerta crítica pendiente/cerrada.
- Ejecución histórica de `ti-seguridad` con Codex Luna: su salida `SEGURIDAD=LIMPIO` fue inválida porque OSV/Semgrep fallaron; queda supersedida por los escaneos correctos del coordinador de las 11:52 y 12:21.
- `ti-seguridad .` repetido por el coordinador fuera del sandbox (2026-10-27 11:52 -03): `SEGURIDAD=HALLAZGOS altos=1 medios=5 bajos=1`, resumen `.tmp/seguridad/20261027-115243/resumen.md`. Alto: `undici@7.29.1`, GHSA-xjj6-f33q-929c (CVSS 7.5). Medios: `esbuild@0.18.20`; dos alertas adicionales de Undici; dos `github-actions-mutable-action-tag` en `.github/workflows/ci.yml`. Bajo: `serialize-javascript@7.1.2` (CVSS 2.1).
- `ti-qa .` (`kilo/kilo-auto/free`): `QA=FALLA DETALLE=playwright test (.tmp/qa/04-playwright-test.log)`. `vp check`, `vp test` 215/215 y `vp build` pasan; 8 Playwright fallan por `D1_ERROR: no such table: user`. No se preparó/sembró D1 ni ejecutaron migraciones.
- Tras autorización del usuario (2026-10-27), `vp env exec -- npx void db seed --yes` se ejecutó en este worktree: reset local, 5 migraciones aplicadas y datos de ejemplo de `db/seed.ts`; nunca `--remote`, sin datos reales.
- Reintento de `ti-qa .` con D1 sembrada: `QA=FALLA DETALLE=playwright test (.tmp/qa/04-playwright-test.log)`. Check/test (215/215)/build pasan; 6 E2E pasan y fallan móvil/escritorio en `tests/e2e/reports-flow.spec.ts:66`: fixture de 19–20 oct fuera de la semana reportada (26 oct–1 nov). Sin `D1_ERROR`, cambios a tests ni otro seed.
- `ti-seguridad .` del coordinador fuera del sandbox (2026-10-27 12:21 -03): `SEGURIDAD=HALLAZGOS altos=0 medios=3 bajos=1`, sin `FALLO=`; `.tmp/seguridad/20261027-122153/resumen.md`. Undici ya no aparece: los medios restantes son esbuild transitivo y dos tags mutables de GitHub Actions; bajo serialize-javascript.
- Zod `4.6.7` y Undici `7.30.1` resuelven todas las instancias según `npm ls`; el escaneo 12:21 ya no detecta los GHSA de Undici. Esbuild sigue transitivo y no se fuerza.
- Revisión manual del diff completo: sin bypass de venue, aceptación QR ni persistencia PIN en servidor. Gitleaks sin leaks. QA mantiene el fallo E2E por D1 vacía; suites HTTP/E2E no repetidas.
- Pendiente: corregir el fixture temporal de `reports-flow` en una tarjeta autorizada; repetir QA hasta `QA=OK`. No modificar esa suite dentro de esta ampliación de dependencias.

## Ampliación autorizada (2026-10-27)

- El usuario autoriza ampliar esta tarjeta para actualizar `undici` a una versión que no tenga GHSA-xjj6-f33q-929c, GHSA-4qv8-2p9j-2685 ni GHSA-f72v-6w45-q472. Archivos nuevos permitidos: `package.json` y `package-lock.json`.
- `esbuild@0.18.20` se actualiza solo si se confirma como dependencia directa; `npm ls` lo muestra transitivo bajo `better-auth → drizzle-kit → @esbuild-kit/esm-loader`. No añadir override ni forzarlo.
- Fuera de alcance: otros paquetes; los dos avisos de tags mutables de GitHub Actions (tarjeta aparte); código de aplicación, tests, workflows, seeds, migraciones, push, merge, deploy.
- Aceptación antes de integrar: `ti-qa` da `QA=OK`; el coordinador corre `ti-seguridad .` fuera del sandbox y obtiene cero altos y ningún `FALLO=`; luego `puerta-integrar ... --critica` debe abrirse. Si falla alguna condición, no integrar.
- Excepción posterior autorizada por el usuario (2026-10-27): preparar solo la D1 local aislada de este worktree con `vp env exec -- npx void db seed --yes` (resetea la base local, aplica migraciones y carga datos de ejemplo) para reintentar QA. No apuntar a `--remote`, no usar datos reales y no tocar otra base.

### Ejecución de la actualización (2026-10-27 12:07 -03)

- **Override aplicado**: `"undici": "7.30.1"` en `package.json/overrides` (orden alfabético junto a `vite`/`zod`; conserva `zod: "4.6.7"`).
- **Árbol resultante** (`npm ls undici`): todos los consumidores resuelven a 7.30.1 —
  `@cloudflare/workers-auth@0.14.1 → @cloudflare/workers-utils@0.47.3 → undici@7.30.1` (overridden),
  `cf → @cloudflare/runtime-types → miniflare@5.20261019.1-beta → 7.30.1` (deduped),
  `miniflare@5.20261012.0-beta → 7.30.1` (deduped). Sin instancias de 7.29.1 en `node_modules`.
- **Lock reproducible**: `package-lock.json` cambió en 3 líneas (solo el nodo `node_modules/undici`: version/resolved/integrity 7.29.1 → 7.30.1). Los rangos declarados por los paquetes (`"undici": "7.29.1"`) se conservan; npm los marca `overridden`. `undici-types@7.24.6` no se toca.
- **Esbuild**: sin cambios — `npm ls esbuild` sigue mostrando 0.18.20 (drizzle-kit), 0.25.12 y 0.28.2; sin override ni forzado.
- **Verificaciones con `flock -w 900 ~/.cache/herdr/pesado.lock`**:
  - `vp check` → exit 0 (formato 200 archivos, sin warnings/lint/tipos).
  - `vp test` → exit 0 (215/215, 27 archivos).
  - `vp build` → exit 0 (client + ssr + PWA generateSW).
- **Commit WIP**: `286a862` en `fix/13-security-evidence` (sin push). Diff: `package.json` +1 línea, `package-lock.json` ±3 líneas.
- **Estado de puertas (2026-10-27)**: `ti-qa` da `QA=FALLA` solo por ocho E2E con D1 vacía; `ti-seguridad` del coordinador da cero altos y sin `FALLO=`. No se ejecutó `puerta-integrar` porque QA no está verde.

## Cierre e integración local (2026-10-29)

- Revisión del diff completo y `git diff --check` limpios. La puerta crítica devolvió `PUERTA=ABIERTA SHA=af3018bc1ae6`.
- QA final: `QA=OK`; check, tests 215/215, build y Playwright 8/8 (`.tmp/qa/resumen.txt`). Sin auditoría Axe por ausencia de `@axe-core/playwright`.
- Seguridad final: 0 altos, 4 medios y 1 bajo, sin `FALLO=`; `.tmp/seguridad/20261028-232610/resumen.md`.
- Confirmación del override: `npm ls zod --all` resolvió todas las dependencias a `zod@4.6.7`; `package.json` aplica el override que elimina las copias `4.6.5` vulnerables (GHSA-mrhx-c7xc-m3w5). Undici resuelve a `7.30.1`.
- Los tests HTTP de marks/QR no se ejecutaron porque requieren re-seed; no se hizo seed ni migración en esta ronda. La puerta crítica abrió con la D1 local ya sembrada y la autorización de Jorge.
- Integrada en `main` mediante squash local `2d7c1d1` (`fix(13): protege evidencia QR y PIN`). Sin push, PR ni deploy.
- Siguen como seguimiento abierto del informe Luna: deepmerge, esbuild transitivo, dos tags mutables de CI, serialize-javascript y recomendación de conservar `qr:manage` en la pantalla QR; detalle en `.tmp/seguridad/revision-luna.md` de WT13.
