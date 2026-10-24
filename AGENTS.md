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

1. **Usa la cascada de proveedores de cuota de abajo. Codex Luna es el octavo escalón automático**
   cuando los siete proveedores gratuitos están agotados o no configurados y la cuota de Codex
   supera el 30 %. Regístralo en la tarjeta e infórmalo al final del turno. Si la cuota es menor,
   deja la tarjeta en espera de cuota.
2. **Máximo 2 agentes trabajando al mismo tiempo.** Mientras dos tarjetas corren en paralelo,
   el coordinador solo supervisa y no edita archivos de tarjetas en curso.
3. Una tarjeta = un archivo en `docs/tasks/` = una rama = un worktree = un agente.
4. Los trabajadores **no** hacen `push`, `merge`, `deploy`, ni tocan secretos.
5. `done` o `idle` en Herdr no es éxito: solo cuentan commits, diff y pruebas verificadas.
6. Worktrees en `~/projects/LiteClock-wt/<NN-nombre>`, cada uno con su propio `vp install`.
   Temporales, logs y capturas en `<worktree>/.tmp/` (ignorado por Git), nunca en `/tmp`.

## Regla: cambio de proveedor cuando se agota la cuota

Los modelos gratuitos de OpenCode tienen cupo. **Solo** cuando el modelo en curso se esté
quedando sin uso (error 429, "usage limit" o "rate limit" del proveedor, o el aviso de cuota en
la TUI):

1. No abandones la tarea ni borres el contexto.
2. Cambia de modelo **en la misma sesión** para que la conversación y el estado del trabajo
   sigan intactos. Procedimiento verificado: `ctrl+x m` abre el selector ("Switch model" del
   paleta de comandos), se escribe el nombre del modelo para filtrar y `Enter` lo elige.
   - Para filtrar el selector desde herdr usa `herdr pane send-text <pane> "<texto>"`:
     `agent send-text` escribe en el compositor, no en el buscador del selector.
   - El buscador filtra por **nombre visible**, no por id: por ejemplo, "Kilo Auto Free";
     escribir el id completo puede dar "No results found".
   - Verifica el cambio en el pie del pane (`Build · <modelo>`) y que el `session id` sigue
     siendo el mismo. El campo `model` guardado en la base puede quedar desactualizado: el pie
     del pane es la fuente fiable.
3. Elección por rol (sección 14 de `herdr-delegation`): si existe y tiene ≤14 días,
   `~/projects/bench-modelos/resultados/ultimo.md` decide por resultados/coste/tiempo; mejor
   modelo disponible para implementar y mejor modelo de otro proveedor para revisión crítica.
   Si falta o está vencido, seguir la cascada siguiente e informar que conviene actualizarlo.
4. Respaldo por proveedor (sección 13 de `herdr-delegation`; pasar al siguiente escalón
   disponible cuando el actual se agote):
   1. OpenCode Zen gratis: modelos `opencode/*-free` (sin medición: no había cuota al correr
      el benchmark).
   2. Kilo gratis: `kilo/kilo-auto/free` (benchmark: 3/3 tareas, 18/18 tests; mejor medido).
   3. NVIDIA NIM: `nvidia/z-ai/glm-5.3` (3/3, preciso pero lento; solo si `opencode auth list`
      muestra NVIDIA).
   4. Google AI Studio: `google/gemini-3.5-flash` (rápido, pero cuota baja); solo si
      `opencode auth list` muestra Google. Nunca leer ni copiar la clave.
   5. OpenRouter gratis: `openrouter/cohere/north-mini-code:free`; OpenCode y Pi comparten
      el cupo de OpenRouter.
   6. Requesty: `requesty/nemotron-3-ultra-550b-a55b` (alternativa:
      `requesty/nemotron-3-super-120b-a12b`), solo si está disponible/configurado; omitir en
      tareas con texto español por el fallo de Nemotron con tildes.
   7. Z.ai: `zai/glm-4.7-flash`, solo si está disponible/configurado; nunca usarlo como
      implementador porque el benchmark mostró que modificó tests. Si se usa en otro rol,
      inspeccionar el diff de tests; limitar a un worker.
   8. Codex Luna: último escalón automático, solo al agotarse/no estar disponibles los gratuitos
      y si la cuota del coordinador supera el 30 %; anotar uso en la tarjeta e informarlo al final.
   - Nemotron falló con tildes: no asignar modelos Nemotron a trabajo con texto en español.
   - Si OpenCode falla como programa, Pi puede ser trabajador alternativo; sigue aplicando la
     misma escalera de proveedores y el relevo obligatorio.
   - Si falla un modelo puntual, probar otro del mismo proveedor; si se agotó la cuenta, pasar
     al proveedor siguiente. OpenCode y Pi comparten el cupo de OpenRouter.
   - Groq no sirve como trabajador OpenCode; no asignar trabajadores a ese proveedor.
   - `opencode/nemotron-3.5-super-vl-free` es multimodal: solo para trabajo con imágenes.
5. No cambies de modelo si el actual todavía responde: un cambio a mitad de tarea cambia el
   estilo de las respuestas y puede desalinear el trabajo ya hecho, salvo cuando hay que
   cambiar de proveedor por cuota.
6. **Antes de cada cambio de modelo, proveedor o trabajador**, crea un commit WIP local sin push
   y reemplaza la sección `## Relevo` de la tarjeta (máximo 15 líneas) con hecho, pendiente,
   motivo/error y comandos exactos para continuar. Reutiliza el mismo worktree y rama.

El coordinador cambia el modelo de un worker desde su pane (`ctrl+x m`, filtrar con
`herdr pane send-text <pane> "<nombre>"` y `Enter`). El modelo del propio coordinador lo cambia
la persona en la TUI del coordinador con `ctrl+x m`; si la sesión muere por cuota, se retoma
con `opencode -s <sessionId>` en el directorio del proyecto: el estado real está en Git y en
`docs/SESSION_HANDOFF.md`.

## Coordinar junto a otro proyecto (Mesas) — reglas de la máquina

Hay otro coordinador activo (Mesas). Estas reglas son de la **máquina**, no solo de este
proyecto, y aplican también a los trabajadores:

1. **Cupo global**: máximo **3 trabajadores en total** (todos los proyectos) y 1 solo
   `codex-critico`. Antes de abrir un trabajador: `agentes-abiertos` y `free -m`. Si hay menos
   de **1500 MB disponibles**, no abras trabajadores, servidores ni builds: espera.
2. **Territorio**: solo se mandan prompts, teclas, renombres o cierres a panes cuyo `cwd` esté
   dentro de `~/projects/LiteClock` o `~/projects/LiteClock-wt`. Nunca cierres agentes de otro
   proyecto.
3. **Puertos**: LiteClock usa **5100–5119** (principal 5104; worktrees 5105, 5106…). Levanta
   siempre con `--port <puerto> --strictPort`; si está ocupado, usa el siguiente del rango
   propio, nunca uno ajeno. Mesas usa 5170–5189.
4. **Trabajo pesado de a uno**: `vp build`, Playwright, `cargo` o builds de Flutter se ejecutan
   con candado en toda la máquina:
   ```bash
   mkdir -p ~/.cache/herdr && flock -w 900 ~/.cache/herdr/pesado.lock vp build
   ```
   Aplica el mismo candado a Playwright. Si no se libera en 15 minutos, mira quién lo tiene
   con `agentes-abiertos` en vez de forzarlo.
5. **Servicios globales**: no reinicies ni actualices el servidor de herdr, `opencode serve` ni
   el de Codex, ni edites `~/.config/herdr/config.toml` o la skill `herdr-delegation`. Si hace
   falta, pídelo al usuario.
6. **Nombres de pane**: prefija el proyecto, por ejemplo `lc-05`, `lc-06`, `lc-coord`.

## Comandos de verificación (obligatorios antes de entregar)

```bash
vp check     # formato + lint + tipos
vp test      # unitarios (Vitest)
vp build     # build de producción
```

Playwright solo para flujos críticos (login, marcar, permisos entre sedes):
`vp env exec -- npx playwright test`.

### Suites HTTP (`tests/api/*.http.mjs`)

El runtime de Workers no carga dentro de Vitest, así que estas suites corren contra un
servidor local con `node --test`. Reglas para que no se contaminen entre sí:

1. **Re-siembra la base antes de cada suite**: `vp env exec -- npx void db seed --yes`.
   Las suites comparten la base local y dejan datos. Sin re-sembrar, una suite contamina a
   la siguiente (la de horas dependía de las marcas del seed y fallaba si antes había
   corrido la de marcas: 995 en vez de 1020 minutos).
2. **Un puerto propio por suite**, siempre con `--strictPort` y dentro de 5100–5119.
3. **El candado de trabajo pesado cubre solo la corrida de tests**, no el dev server: si
   el servidor hereda el descriptor del `flock`, el candado queda tomado para toda la
   máquina mientras el servidor viva.
4. Al terminar, mata el servidor por su PID (no con `pkill -f`: el patrón puede coincidir
   con tu propio comando y matar el shell).

Helper listo para usar: `.tmp/run-suite.sh <puerto> <fichero>` (vive en `.tmp/`, ignorado
por Git; se recrea desde esta receta si falta).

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
