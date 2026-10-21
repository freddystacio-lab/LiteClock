# AGENTS.md — LiteClock

Reglas **de este proyecto**. Las reglas universales viven en `~/.agents/skills` y en el
`AGENTS.md` global del usuario; este archivo solo describe el proyecto.

## Qué es LiteClock

Aplicación para registrar **entrada y salida** de trabajadores en locales, con evidencia de
que quien marca es esa persona, y cálculo de **horas y extras**.

Plan maestro: [`docs/PLAN.md`](docs/PLAN.md). Estado actual:
[`docs/SESSION_HANDOFF.md`](docs/SESSION_HANDOFF.md). Índice de fuentes de verdad:
[`docs/PROJECT_CONTEXT.md`](docs/PROJECT_CONTEXT.md).

## Stack (no cambiar sin acuerdo)

- **Vite+ (`vp`)** 1.3.0 con Node fijado en `.node-version` (24.22.1). Comandos: `vp dev`,
  `vp check`, `vp test`, `vp build`, `vp install`. Sin prefijo `vp env exec --` para esos.
- **Void** 1.1.12 (backend en Cloudflare Workers + base de datos nativa). Comandos de Void:
  `vp env exec -- npx void <comando>`.
- **React 19** con `@void/react` (no `@vitejs/plugin-react`).
- **PWA instalable** (`vite-plugin-pwa`) para el teléfono del trabajador; terminal del local con PIN.
- **Hono** para rutas de API (`routes/api/**`), **valibot** para validar entradas.
- Multi-sede: cada usuario pertenece a una o más sedes; todo acceso se filtra por sede.

## Reglas de delegación (específicas de este proyecto)

1. **Solo modelos gratuitos de OpenCode. Codex no se usa en este proyecto.** Si una tarea
   parece necesitar un modelo más potente, no la ejecutes con Codex: acota el alcance, escribe
   el contrato en la tarjeta y pide revisión al usuario.
2. **Máximo 2 agentes trabajando al mismo tiempo.** Mientras dos tarjetas corren en paralelo,
   el coordinador solo supervisa y no edita archivos de tarjetas en curso.
3. Una tarjeta = un archivo en `docs/tasks/` = una rama = un worktree = un agente.
4. Los trabajadores **no** hacen `push`, `merge`, `deploy`, ni tocan secretos.
5. `done` o `idle` en Herdr no es éxito: solo cuentan commits, diff y pruebas verificadas.
6. Worktrees en `~/projects/LiteClock-wt/<NN-nombre>`, cada uno con su propio `vp install`.
   Temporales, logs y capturas en `<worktree>/.tmp/` (ignorado por Git), nunca en `/tmp`.

## Comandos de verificación (obligatorios antes de entregar)

```bash
vp check     # formato + lint + tipos
vp test      # unitarios (Vitest)
vp build     # build de producción
```

Playwright solo para flujos críticos (login, marcar, permisos entre sedes):
`vp env exec -- npx playwright test`.

## Seguridad y datos

- Auth **integrada de Void** (better-auth). Nunca auth propia.
- Una marca guarda **método + nivel de garantía + evidencia**; el servidor recalcula la hora y
  nunca confía en el reloj del cliente.
- Todo acceso a datos filtra por `venue_id` derivado de la sesión. Nada de filtrar por sede
  desde el cliente.
- Secretos: `void secret put <NOMBRE>`. Nunca en el repo, ni en `.env` versionado, ni en el chat.
- Sin datos personales reales ni secretos de producción hacia modelos gratuitos: solo datos
  de ejemplo.

<!--injected-by-void-v1.1.12-->

## Void

- This project uses [Void](https://void.cloud), a full-stack Vite framework for Cloudflare Workers with file-based API routing, server-rendered pages, and typed backend services.
- Use Void's CLI and typed APIs. Before working with Void, read the relevant Markdown docs in `node_modules/void/docs/`; start with `guide/quickstart.md` for setup and `reference/cli.md` for commands.

<!--/injected-by-void-->
