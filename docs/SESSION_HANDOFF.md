# Estado — LiteClock

Actualizado: 2026-10-25 · Coordinador: GPT-6 Luna · Rama: `main` @ `fb5d0dc`

## Tarjetas

| Tarjeta                          | Estado                                         | Integración                                   |
| -------------------------------- | ---------------------------------------------- | --------------------------------------------- |
| 00–08                            | Completas                                      | En `main` local antes de O4                   |
| 09–11                            | Completas                                      | O4 en `49546f4`                               |
| 12 · Alta de passkeys en Ajustes | Implementada y revisada; integración pendiente | `feat/12-passkey-registration-ui` @ `5eec13f` |

## Trabajo activo

- Ninguno; workers cerrados.

## Siguiente paso

- Tras autorización, integrar localmente la rama 12; no hacer push, PR ni deploy.
- Probar la ceremonia de passkey en un teléfono real con huella/rostro.
- Abrir una tarjeta separada para revisar el guard CSRF preexistente: `guardRequest` está definido,
  pero las rutas de mutación no lo invocan; queda fuera del cambio 12.

## Verificación de la tarjeta 12

- Implementación: `7056684`; correcciones tras revisor independiente NVIDIA: `5eec13f`.
- `vp check`, `vp test` (210/210), `vp build` y Playwright visual (móvil/escritorio) reportados
  en verde por el worker en el worktree. El revisor confirmó que no encontró defectos nuevos de
  seguridad en el cliente y que H2–H4 quedaron corregidos.
- El test focal independiente no llegó a ejecutar: faltaba `.void/tsconfig.json`; `void prepare`
  lo regeneró. Ninguna aserción falló. La ceremonia física sigue sin verificar.
- El revisor identificó un riesgo preexistente: `shared/auth/http.ts` define `guardRequest`, pero
  ninguna ruta de mutación lo aplica. No se amplió esta tarjeta al backend.
- La política de modelos manda: implementación GLM-5.3-Flash Free; revisión NVIDIA GLM-5.3.
  Sin acciones remotas.

## Bloqueos y pendientes del usuario

- **Jorge:** falta un teléfono/dispositivo real para validar passkey con huella o rostro.
- `main` local quedará 10 commits por delante de `origin/main` al guardar este handoff;
  `origin/main` sigue en `22a3280`. El cambio 12 está aparte en su rama.
  La integración local necesita autorización explícita:

  ```bash
  git merge --squash feat/12-passkey-registration-ui
  ```

- Los worktrees de implementación y revisión conservan únicamente la marca automática
  `hasInstallScript` en `package-lock.json`; no se incluyó en commits. Tras autorizar la integración,
  su limpieza requiere descartar esa marca:

  ```bash
  git -C /home/freddy/projects/LiteClock-wt/12-passkey-registration-ui restore -- package-lock.json
  git -C /home/freddy/projects/LiteClock-wt/12-passkey-review restore -- package-lock.json
  git -C /home/freddy/projects/LiteClock worktree remove /home/freddy/projects/LiteClock-wt/12-passkey-review
  git -C /home/freddy/projects/LiteClock worktree remove /home/freddy/projects/LiteClock-wt/12-passkey-registration-ui
  ```

- Cloudflare requiere que el usuario inicie sesión antes de cualquier deploy.
