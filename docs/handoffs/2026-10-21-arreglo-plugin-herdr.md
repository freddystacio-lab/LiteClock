# Session handoff — fallo del plugin `herdr-agent-state` en OpenCode v2

Fecha: 2026-10-21
Alcance: configuración global de OpenCode y de herdr. El proyecto `LiteClock` no se modificó
(sigue sin archivos; solo se añadió este documento).

## Síntoma

```
Server plugin error
Plugin: ~/.config/opencode/plugins/herdr-agent-state.js
Status: failed
Runtime: server
Error: Plugin must export a default definition with an id and an effect or setup function.
Reference: err_77e0b7f6
```

## Causa raíz (verificada)

Entrada de log encontrada en `~/.local/share/opencode/log/opencode.log` (línea 5142):

```
timestamp=2026-10-21T18:14:35.912Z level=WARN run=7ae25a10 message="failed to load plugin"
target=/home/freddy/.config/opencode/plugins/herdr-agent-state.js ref=err_77e0b7f6
cause="Cause([Fail(PluginModule.LoadError: Plugin must export a default definition with an id
and an effect or setup function. (cause: SchemaError(Missing key at [\"default\"])))])" role=server
```

OpenCode v2.1.1 valida cada módulo de plugin contra este esquema (extraído del binario
`~/.opencode/bin/opencode`):

```js
mU = o({ default: v([o({ id: t, effect: Co(fn) }), o({ id: t, setup: Co(fn) })]) });
```

El módulo debe exportar `default` con `{ id, effect }` o `{ id, setup }`.

El archivo instalado solo tenía `export const HerdrAgentStatePlugin = async () => {...}`: la API de
plugins **V1** de OpenCode (export con nombre que devuelve un hook `event`). Sin export `default`,
la validación de esquema falla y el plugin queda marcado como `failed`.

Motivo: era la integración de OpenCode **v4** de herdr (`HERDR_INTEGRATION_VERSION=4`), solo V1.

### Descartado

- Credenciales/variables: `HERDR_ENV=1`, `HERDR_SOCKET_PATH` y `HERDR_PANE_ID` presentes; se leen
  dentro del handler, después de la validación de esquema.
- Dependencias: solo `node:net` (builtin); sin manifest ni paquetes npm.
- Configuración: `opencode.json` global sin entrada `plugins`; el fallo viene del autodescubrimiento
  de `~/.config/opencode/plugins/`.
- Proyecto: `LiteClock/` vacío, sin configuración de proyecto implicada.

### Prueba empírica

Proyecto temporal aislado (ya eliminado): un plugin con `export default { id, setup() {} }` cargó
correctamente; otro con solo export con nombre falló con el mismo `Missing key at ["default"]`.

## Impacto

- No es fatal para OpenCode: el servidor sigue funcionando, solo ese plugin queda en `failed`.
- Pérdida funcional: herdr no recibía la identidad de sesión de OpenCode, por lo que no había
  reanudación nativa de la conversación tras reiniciar herdr; el estado del pane volvía a detección
  por pantalla.
- Recurrente: se repetía en cada arranque/recarga del servidor (12 ocurrencias desde 2026-10-20).

## Cambios aplicados

1. **herdr actualizado de 0.14.0 a 0.9.5** (protocolo 12 → 22).
   - Binario descargado de `herdr.dev/latest.json` (release `v0.9.5`, `linux-x86_64`).
   - sha256 verificado: `14d9e8bc8b4a9e0118d77c32266f76d461f09b40342eb23752960bd89f59929d` ✔
   - Instalado en `~/.local/bin/herdr`.
   - Respaldo del binario anterior: `~/.local/bin/herdr.bak-0.14.0`.
   - Nota: la build instalada decía `0.14.0` pero speak protocolo 12; el canal estable publicado es
     `0.9.5`/protocolo 22. Son líneas de versionado distintas, no una newer build.
2. **Integración de OpenCode reinstalada** con `herdr integration install opencode` → v13:
   - `~/.config/opencode/plugins/herdr-agent-state.js` (v13) con export dual:
     `export default { id: "herdr.opencode", server: HerdrAgentStatePlugin, setup() {} }`
   - `~/.config/opencode/herdr-tui-session.js` (plugin TUI compartido)
   - `~/.config/opencode/herdr-opencode/tui.js` (entrypoint TUI de V2)
   - `~/.config/opencode/cli.json` → `{ "plugins": ["./herdr-opencode"] }` (TUI de V2)
   - `~/.config/opencode/tui.jsonc` → `{ "plugin": ["./herdr-tui-session.js"] }` (TUI de V1)

## Verificación

`GET /api/plugin` (location `/home/freddy/projects/LiteClock`):

```json
{
  "id": "herdr.opencode",
  "source": {
    "type": "local",
    "path": "/home/freddy/.config/opencode/plugins/herdr-agent-state.js"
  },
  "features": { "server": true },
  "state": { "status": "active" }
}
```

Plugins con estado distinto de `active`: **0**. En el log ya no aparecen entradas
`failed to load plugin` para este plugin desde las 18:32:12Z (recarga automática por el watcher
del servidor, sin necesidad de reiniciar OpenCode).

3. **Integración de codex actualizada** a v10 (`herdr integration install codex`), que el nuevo
   herdr exigía.
4. **Servidor de herdr reiniciado** con el binario 0.9.5. El traspaso en vivo
   (`herdr server live-handoff --import-exe ...`) falló entre líneas de versión y revirtió de forma
   limpia, así que se hizo el reinicio explícito (herdr advierte que esto **termina los procesos
   de los panes**). Log del reinicio:
   `~/.config/herdr/sessions/codex-pilot/restart-0.9.5.log`.

## Estado final verificado

- `herdr status server` → `version: 0.9.5`, `private_protocol: 22`, `private_protocol_compatible: yes`.
- `herdr integration status` → `opencode: current (v13)`, `codex: current (v10)`.
- `GET /api/plugin` → `herdr.opencode` con `state.status: active`; plugins no activos: **ninguno**.
- Último `failed to load plugin` en el log: 18:26:27Z (anterior al arreglo). Desde las 18:32:12Z
  el plugin carga sin fallos.
- `herdr agent list` → el pane de OpenCode reporta sesión
  `ses_ea0539808ffeInE5JXmkQLCpbC` con `source: herdr:opencode` y `screen_detection_skipped: true`
  (herdr confía en el plugin, no en la detección por pantalla). Esto es justamente la funcionalidad
  que estaba rota.

## Segundo arreglo: banner "config.toml has unknown keys"

Después de la actualización, la TUI de herdr 0.9.5 avisó de claves desconocidas en
`~/.config/herdr/config.toml`. `herdr config check` identificó 4:

| Clave                  | Causa                                     | Resolución                                                                                                       |
| ---------------------- | ----------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `keys.commander`       | La feature "commander" no existe en 0.9.5 | Remapeada a `keys.settings = "f2"` (pantalla de ajustes), conservando el atajo F2                                |
| `ui.notify_active_tab` | No existe en 0.9.5                        | Eliminada (las notificaciones se configuran con `ui.toast.*`, ya presentes)                                      |
| `[ui.pane_header]`     | La tabla completa no existe en 0.9.5      | Eliminada. La info de rama/estado Git se sigue viendo en la barra lateral vía los tokens `branch` / `git_status` |
| `worktrees.auto_land`  | No existe en 0.9.5                        | Eliminada (se conserva `worktrees.directory`)                                                                    |

`ui.agent_panel_scope` sí la acepta 0.9.5, por lo que se dejó intacta.

Verificación: `herdr config check` → `config: ok`;
`herdr server reload-config` → `{"status":"applied","diagnostics":[]}`.

Respaldo: `~/.config/herdr/config.toml.backup-20261021-154329`.

## Pendiente / conocido

- El pane del agente codex en `/home/freddy/projects/mesas` volvió como shell tras el reinicio
  (`agent_status: unknown`); ese agente debe relanzarse manualmente. El pane de OpenCode de este
  proyecto se reanudó solo con su sesión.
- Para volver atrás: `cp ~/.local/bin/herdr.bak-0.14.0 ~/.local/bin/herdr`.
- La TUI de herdr no tiene cliente corriendo; para verla:
  `HERDR_SOCKET_PATH=/home/freddy/.config/herdr/sessions/codex-pilot/herdr.sock herdr`
