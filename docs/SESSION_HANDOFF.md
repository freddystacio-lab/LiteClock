# Estado — LiteClock

Actualizado: 2026-10-28 · Coordinador: GPT-6 Luna · Rama: `main` · código @ `71b68ee`

## Tarjetas

| Tarjeta                            | Estado                                                                  | Integración                                              |
| ---------------------------------- | ----------------------------------------------------------------------- | -------------------------------------------------------- |
| 00–08                              | Completas                                                               | En `main` local antes de O4                              |
| 09–11                              | Completas                                                               | O4 en `49546f4`                                          |
| 12 · Alta de passkeys en Ajustes   | Implementada, revisada e integrada                                      | `main` @ `90a3b9f` (squash local)                        |
| 13 · Seguridad de evidencias       | QA=OK; revisión Luna APROBADO CON CONDICIONES; puerta crítica pendiente | `fix/13-security-evidence` @ `af3018b`                   |
| 14 · Orden docs/agentes            | Docs y política gratis listas; puerta cerrada                           | `chore/14-orden-docs-agentes` @ `a3b4074` (no integrada) |
| 15 · Fixture temporal reports-flow | Integrada localmente; QA=OK                                             | `main` @ `1ac77e7` (squash local)                        |

## Trabajo activo

- Tarjeta 15: integrada en `main` mediante squash `1ac77e7` tras `PUERTA=ABIERTA`. QA=OK: D1 local autorizada (reset, 4 migraciones y seed), E2E focal 2/2, suite E2E 8/8, check/tests/build. El hook parcial quedó corregido con referencia explícita a tipos Node en el spec. Aviso: no hubo auditoría de accesibilidad porque falta `@axe-core/playwright`.
- Tarjeta 13: rebaseada sobre main; `ti-qa` da `QA=OK` (check/test/build y E2E 8/8). `ti-seguridad` post-rebase: altos=0, medios=4, bajos=1, sin `FALLO=` (incluye deepmerge, esbuild transitivo, dos tags mutables y bajo serialize-javascript). Revisión independiente Codex Luna economico: APROBADO CON CONDICIONES; condiciones abiertas en WT13, .tmp/seguridad/revision-luna.md; puerta crítica pendiente.

## Siguiente paso

- Tarjeta 13: rebaseada; `ti-qa` `QA=OK` (8/8 E2E). `ti-seguridad` post-rebase: altos=0, medios=4, bajos=1, sin `FALLO=`; resumen `20261027-190046`. Revisión independiente Codex Luna: APROBADO CON CONDICIONES; condiciones abiertas en WT13, .tmp/seguridad/revision-luna.md; falta puerta crítica.
- D1 local aislada de WT13 ya estaba autorizada y sembrada: reset, 5 migraciones y datos de ejemplo; no se tocó remoto ni se usaron datos reales.
- La tarjeta 15 fijó el reloj del navegador con `page.clock.setFixedTime`, sin cambios a producción ni al seed. Se añadió la referencia de tipos Node requerida por el checker parcial.
- Hallazgos fuera del alcance autorizado: esbuild 0.18.20 es transitivo y no se forzó; dos tags mutables de GitHub Actions pasan a una tarjeta aparte. El escaneo detecta además bajo en serialize-javascript.
- Siguiente acción: ejecutar puerta-integrar "$WT" --critica; exige QA=OK, ti-seguridad sin altos ni FALLO= y revisión independiente documentada. Las condiciones abiertas están en WT13, .tmp/seguridad/revision-luna.md. Sin push/PR/deploy.
- Iniciar sesión en Cloudflare y configurar/verificar Worker y D1 separados para staging antes
  de aprovisionar o desplegar. No hacer push ni desplegar a producción.
- Desplegar solo a staging después de confirmar su identidad aislada; probar passkey desde un
  teléfono real con huella/rostro.
- El guard CSRF sí se aplica al flujo: las rutas de registro llaman `authenticated(c)`, que invoca
  `guardRequest(c)`; la alarma del revisor fue un falso positivo por no seguir el helper.

## Verificación de la tarjeta 12

- Implementación: `7056684`; correcciones tras revisor independiente NVIDIA: `5eec13f`.
- `vp check`, `vp test` (210/210), `vp build` y Playwright visual (móvil/escritorio) reportados
  en verde por el worker en el worktree. El revisor confirmó que no encontró defectos nuevos de
  seguridad en el cliente y que H2–H4 quedaron corregidos.
- El test focal independiente no llegó a ejecutar: faltaba `.void/tsconfig.json`; `void prepare`
  lo regeneró. Ninguna aserción falló. La ceremonia física sigue sin verificar.
- Revisión independiente: H2–H4 corregidos; H1 descartado al comprobar que `authenticated(c)` llama
  `guardRequest(c)` antes de la operación.
- La política de modelos manda: implementación GLM-5.3-Flash Free; revisión NVIDIA GLM-5.3.
  Sin acciones remotas.
- Integración en `main`: commit squash `90a3b9f`; `vp check`, `vp test` (210/210) y `vp build`
  pasaron en la rama integrada.
- `void cloudflare status` confirmó que no hay sesión; `void info --json` devolvió cero recursos
  y cero recursos registrados. No hay `void.lock.json` ni configuración Cloudflare existente.
- Void 1.1.12 no ofrece entornos nombrados: el Worker y el D1 de staging deben configurarse
  explícitamente y verificarse como distintos antes de cualquier aprovisionamiento/despliegue.

## Bloqueos y pendientes del usuario

- **Jorge:** falta un teléfono/dispositivo real para validar passkey con huella o rostro.
- **Decisión pendiente de Jorge, con revisión legal:** ¿anonimizar trabajadores (conservar marcas, quitar nombre/teléfono/correo) para solicitudes de eliminación? Las relaciones staff con venue_members, marks, corrections.requested_by_staff_id y shifts, y staff.user_id con user, restringen el borrado.
- **Pregunta técnica pendiente:** confirmar qué almacena user.image en Better Auth (¿foto de perfil?). No afirmar en el paquete que el servidor no almacena biometría hasta verificarlo.
- **Decisión pendiente de Jorge:** el repositorio no tiene CHANGELOG.md ni LICENSE; decidir si se requieren y qué licencia usar, porque define propiedad y uso del código ante un cliente.
- `20261027-185907-ebb0`: autorización confirmada por Jorge el 2026-10-28; Codex Luna economico completó la revisión con APROBADO CON CONDICIONES. Condiciones abiertas en WT13, .tmp/seguridad/revision-luna.md.
- Tarjeta 13 no se integra hasta tener ti-seguridad sin altos ni fallos y PUERTA=ABIERTA con --critica. La revisión independiente ya está hecha; las condiciones abiertas de APROBADO CON CONDICIONES constan en WT13, .tmp/seguridad/revision-luna.md.
- `main` local está 16 commits por delante de `origin/main`. No hubo push, PR ni
  deploy.

- Los worktrees de implementación y revisión conservan únicamente la marca automática
  `hasInstallScript` en `package-lock.json`; no se incluyó en commits. Tras autorizar la integración,
  su limpieza requiere descartar esa marca:

  ```bash
  git -C /home/freddy/projects/LiteClock-wt/12-passkey-registration-ui restore -- package-lock.json
  git -C /home/freddy/projects/LiteClock-wt/12-passkey-review restore -- package-lock.json
  git -C /home/freddy/projects/LiteClock worktree remove /home/freddy/projects/LiteClock-wt/12-passkey-review
  git -C /home/freddy/projects/LiteClock worktree remove /home/freddy/projects/LiteClock-wt/12-passkey-registration-ui
  ```

- **Jorge:** iniciar sesión en Cloudflare con este comando; abrirá el flujo de autenticación en
  el navegador:

  ```bash
  vp env exec -- npx void cloudflare login
  ```

- Tras el login, inspeccionar la configuración/resolución de Void y definir nombres/IDs propios
  para Worker y D1 de staging. No ejecutar `void deploy` hasta verificar que el destino no es
  producción.

## Métricas

`METRICAS eventos=37 tarjetas=4 con_puerta=1 a_la_primera=0 desde=2026-10-26`
