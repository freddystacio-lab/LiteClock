# Estado — LiteClock

Actualizado: 2026-10-29 11:25 -03 · Coordinador: GPT-6 Luna · `main` @ `2d7c1d1`

## Tarjetas

| Tarjeta                   | Estado                                               | Integración                   |
| ------------------------- | ---------------------------------------------------- | ----------------------------- |
| 00–12                     | Completas                                            | En `main`                     |
| 13 · Evidencia QR/PIN     | Integrada; QA=OK; PUERTA=ABIERTA                     | `2d7c1d1`                     |
| 14 · Orden docs/agentes   | Docs listos; puerta cerrada                          | `chore/14-orden-docs-agentes` |
| 15 · Fixture reports-flow | Integrada; QA=OK                                     | `1ac77e7`                     |
| 16 · Demo Cloudflare      | En curso; falta `cloudflare.name` por `VOID_DESTINO` | `feat/16-cloudflare-demo`     |
| 17 · Licencia y changelog | Autorizada; implementación pendiente                 | `feat/17-license-changelog`   |

## Trabajo activo

- Sin workers activos. WT16 y WT17 conservan contratos preparados; no hay cambios de aplicación en esas tarjetas todavía.

## Siguiente paso

- Tarjeta 16: configurar el nombre aislado de demo en `void.config.ts`, luego correr `ti-despliegue estado /home/freddy/projects/LiteClock-wt/16-cloudflare-demo`. Preguntar por Telegram solo cuando diga `LISTO_PRIMERA_DEMO`; no se requiere `void cloudflare login`.
- Tarjeta 17: crear LICENSE y CHANGELOG y actualizar README/package.json sin cambiar dependencias.
- Tarjeta 13: integrada localmente. `ti-qa` dio QA=OK; `ti-seguridad` dio 0 altos, 4 medios, 1 bajo y sin fallos; puerta crítica abierta. El informe Luna sigue como «APROBADO CON CONDICIONES»: seguimientos abiertos en WT13 `.tmp/seguridad/revision-luna.md` (deepmerge, esbuild, dos tags mutables de CI, serialize-javascript y recomendación de conservar `qr:manage` en la pantalla QR).

## Bloqueos y pendientes del usuario

- Decisión pendiente con revisión legal: ¿anonimizar trabajadores para solicitudes de eliminación?
- Pregunta técnica: confirmar qué guarda Better Auth en `user.image`; no afirmar que no almacena biometría sin comprobarlo.
- Passkey: falta validar huella/rostro con un dispositivo real.
- La primera demo requiere el «Sí» de Jorge por Telegram cuando el estado esté listo; los deploys de producción requieren autorización explícita.
- `main` está 18 commits adelante de `origin/main`. Sin push, PR ni deploy.

`METRICAS eventos=40 tarjetas=5 con_puerta=2 a_la_primera=1 desde=2026-10-26`
