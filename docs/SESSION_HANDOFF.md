# Estado — LiteClock

Actualizado: 2026-10-29 · Coordinador: GPT-6 Luna · `main` (código integrado @ `2d7c1d1`)

## Tarjetas

| Tarjeta                   | Estado al pausar                                    | Integración / evidencia                                 |
| ------------------------- | --------------------------------------------------- | ------------------------------------------------------- |
| 00–12                     | Completas                                           | En `main`                                               |
| 13 · Evidencia QR/PIN     | Integrada; QA=OK; PUERTA=ABIERTA                    | `2d7c1d1`; QA 215/215 y Playwright 8/8 en WT13          |
| 14 · Orden docs/agentes   | Docs listos; puerta cerrada                         | `chore/14-orden-docs-agentes`                           |
| 15 · Fixture reports-flow | Integrada; QA=OK                                    | `1ac77e7`                                               |
| 16 · Demo Cloudflare      | Pausada; configuración parcial, sin integrar        | `feat/16-cloudflare-demo`, cambios sin commit en WT16   |
| 17 · Licencia y changelog | Pausada; contrato listo, implementación no iniciada | `feat/17-license-changelog`, contrato `f29e9df` en WT17 |

## Estado de la pausa

- No hay trabajadores LiteClock activos. El trabajador Codex Luna de WT16 terminó y su pane se cerró. Jorge autorizó el uso de Luna al confirmar cuota >30% en Telegram `20261029-120307-f9a0`; se recurrió a Luna porque no había proveedor gratuito elegible distinto de Kilo para completar la tarea.
- No se abrieron tarjetas ni trabajadores nuevos después de la pausa. No se enviaron preguntas por Telegram.
- No hubo push, PR ni deploy. No se tocaron seeds, migraciones ni bases de datos.
- La rama `main` estaba 21 commits adelante de `origin/main`; este handoff dejará `main` 22 commits adelante. Sin push.

## Tarjeta 13 · seguridad

- Integrada localmente en `main` como `2d7c1d1 fix(13): protege evidencia QR y PIN`; la puerta crítica quedó `PUERTA=ABIERTA SHA=af3018bc1ae6`.
- QA final: `QA=OK`, 215/215 pruebas y Playwright 8/8; `vp check`, `vp test` y `vp build` aprobados.
- Revisión crítica Luna: «APROBADO CON CONDICIONES», 0 altos, 4 medios, 1 bajo y sin fallos. Las condiciones siguen abiertas y están detalladas en `/home/freddy/projects/LiteClock-wt/13-security-evidence/.tmp/seguridad/revision-luna.md`: seguimiento de deepmerge, esbuild, dos tags mutables de CI, serialize-javascript y recomendación de conservar `qr:manage` en la pantalla QR.
- Verificación de dependencias: Zod 4.6.7 en todas las instancias; el override elimina el advisory `GHSA-mrhx-c7xc-m3w5`; Undici 7.30.1.
- Regla de integración: mantener revisión crítica independiente, `ti-seguridad` sin altos ni fallos y `PUERTA=ABIERTA` antes de integrar. La revisión independiente y la puerta ya se completaron; las condiciones informativas de Luna siguen registradas arriba.

## Tarjetas pausadas

### 16 · Demo Cloudflare

- Codex Luna agregó a `void.config.ts` el nombre `liteclock-demo` cuando `VOID_DESTINO === "demo"` y `liteclock` en otro caso. El cambio no está comprometido ni integrado.
- `docs/DESPLIEGUE.md` está sin seguimiento; la tarjeta y ese plan conservan cambios locales. `package-lock.json` tiene una marca automática `hasInstallScript` generada por `vp install`, sin cambio intencional de dependencias.
- Verificaciones del trabajador: `vp test` pasó (26 archivos, 210 pruebas); `vp build` pasó, con advertencia de Wrangler al no poder escribir un log en `~/.config`; `vp check` falló por formato pendiente solo en `docs/DESPLIEGUE.md`. No se corrigió durante esta ronda.
- `ti-despliegue estado /home/freddy/projects/LiteClock-wt/16-cloudflare-demo` no se ejecutó al cierre; falta revisar/formatear el plan, completar la tarjeta y volver a correr la verificación. No se creó `.void/project.json`.
- La primera demo sigue sin publicar y requerirá la autorización explícita prevista por el procedimiento. No se preguntó durante la pausa.

### 17 · Licencia y changelog

- El contrato `f29e9df docs(17): define licencia y changelog` está en WT17. No se inició implementación.
- El lockfile conserva una marca automática `hasInstallScript` de `vp install`; no se actualizaron dependencias intencionalmente.

## Pendientes y decisiones del usuario

- Decisión pendiente con revisión legal: ¿anonimizar trabajadores para solicitudes de eliminación (conservar marcas y quitar nombre, teléfono y correo)?
- Pregunta técnica pendiente: confirmar qué guarda Better Auth en `user.image`; no afirmar que el servidor no almacena biometría hasta comprobarlo.
- Passkey: falta validar huella/rostro con un dispositivo real.
- El tablero no sincroniza sin el scope `project`. La herramienta indicó que el usuario debe ejecutar `gh auth refresh -s project`; no se ejecutó.
- No existe `LICENSE` ni `CHANGELOG.md` integrado. La tarjeta 17 está pausada.
- No se autoriza push por este handoff. `main` queda 22 commits adelante de `origin/main` tras este commit.

`METRICAS eventos=50 tarjetas=5 con_puerta=2 a_la_primera=1 desde=2026-10-26`
