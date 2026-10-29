# Estado — LiteClock

Actualizado: 2026-10-29 12:15 -03 · Coordinador: GPT-6 Luna · `main` (código @ `2d7c1d1`)

## Tarjetas

| Tarjeta                   | Estado                           | Integración                                      |
| ------------------------- | -------------------------------- | ------------------------------------------------ |
| 00–12                     | Completas                        | En `main`                                        |
| 13 · Evidencia QR/PIN     | Integrada; QA=OK; PUERTA=ABIERTA | `2d7c1d1`                                        |
| 14 · Orden docs/agentes   | Docs listos; puerta cerrada      | `chore/14-orden-docs-agentes`                    |
| 15 · Fixture reports-flow | Integrada; QA=OK                 | `1ac77e7`                                        |
| 16 · Demo Cloudflare      | En espera de ejecutor            | `feat/16-cloudflare-demo` · WIP `de0924d`        |
| 17 · Licencia y changelog | En espera de ejecutor            | `feat/17-license-changelog` · contrato `f29e9df` |

## Trabajo activo

- No hay workers activos. WT16/WT17 conservan solo la marca automática `hasInstallScript` en sus lockfiles por `vp install`; no se actualizaron dependencias.

## Siguiente paso

- Responder la pregunta Telegram `20261029-120307-f9a0`: OpenCode/Kilo no abre TUI y Pi no reconoce ese modelo; OpenRouter no está configurado. El escalón Luna requiere confirmar `/status` >30% y autorización de Jorge.
- Con ejecutor gratuito o Luna autorizado, terminar WT16: configurar `cloudflare.name` según `VOID_DESTINO`, luego correr `ti-despliegue estado /home/freddy/projects/LiteClock-wt/16-cloudflare-demo`. Preguntar por la primera demo solo con `LISTO_PRIMERA_DEMO`; no se requiere Cloudflare login.
- Luego terminar WT17: LICENSE, README, `package.json` y CHANGELOG; sin cambios de dependencias.
- Tarjeta 13 integrada: QA=OK; seguridad 0 altos, 4 medios, 1 bajo, sin fallos; puerta crítica abierta. Revisión Luna «APROBADO CON CONDICIONES»: seguimientos abiertos en WT13 `.tmp/seguridad/revision-luna.md` (deepmerge, esbuild, dos tags mutables de CI, serialize-javascript y recomendación de conservar `qr:manage` en la pantalla QR).

## Bloqueos y pendientes del usuario

- Decisión pendiente con revisión legal: ¿anonimizar trabajadores para solicitudes de eliminación?
- Pregunta técnica: confirmar qué guarda Better Auth en `user.image`; no afirmar que no almacena biometría sin comprobarlo.
- Passkey: falta validar huella/rostro con un dispositivo real.
- Sincronizar el tablero requiere que el usuario corra este comando (scope `project`):

  ```bash
  gh auth refresh -s project
  ```

- `main` quedará 21 commits adelante de `origin/main` al guardar este handoff. Sin push, PR ni deploy.

`METRICAS eventos=50 tarjetas=5 con_puerta=2 a_la_primera=1 desde=2026-10-26`
