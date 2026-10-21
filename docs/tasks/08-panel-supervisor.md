# 08 · Panel de supervisor: marcas, correcciones y marcar en behalf

- Estado: pendiente
- Fase: paralela (O3)
- Ejecutor: free (OpenCode gratuito)
- Depende de: 03, 06
- Rama: feat/08-panel-supervisor
- SHA base: (lo completa el coordinador al asignarla)
- Asignada a: (agente y pane de Herdr)

## Objetivo

Que un supervisor vea las marcas de su sede, detecte las que necesitan atención (garantía
baja, marcas offline, anomalías) y corrija lo que corresponde con un motivo obligatorio. Al
terminar debe existir la API y la pantalla del panel.

## Contrato (obligatorio)

### API (`routes/api/supervisor/`)

| Método | Ruta                                                      | Permiso              | Reglas                                                                                                                                                                                                                                                     |
| ------ | --------------------------------------------------------- | -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GET    | `/api/supervisor/marks?from&to&staffId&assurance&flagged` | `mark:read:venue`    | Solo marcas de la sede de la sesión. Filtros opcionales. Máximo 500 filas.                                                                                                                                                                                 |
| POST   | `/api/supervisor/marks`                                   | `mark:create:behalf` | Cuerpo: `{ staffId: string; kind: "entry"\|"exit"; note: string }`. Crea la marca con `method: "pin"`, `assurance: "low"`, `created_by_staff_id` = supervisor de la sesión, `device_id` = `"behalf"`, `note` obligatorio. **El motivo no puede ir vacío.** |
| POST   | `/api/supervisor/corrections`                             | `correction:create`  | Cuerpo: `{ markId: string; reason: string; newValues: { markedAt?: number; kind?: "entry"\|"exit" } }`. Crea la corrección en estado `pending` con `previous_values` y `new_values` en JSON. No modifica la marca todavía.                                 |
| GET    | `/api/supervisor/corrections?status`                      | `correction:review`  | Correcciones de la sede.                                                                                                                                                                                                                                   |
| POST   | `/api/supervisor/corrections/:id/review`                  | `correction:review`  | Cuerpo: `{ decision: "approved" \| "rejected" }`. Al **aprobar**, aplica `new_values` a la marca (una sola vez) y escribe en `audit_log`.                                                                                                                  |

Reglas que no se negocian:

- Toda la API filtra por la `venue_id` de la sesión. Un registro de otra sede → 404.
- `note` y `reason` son obligatorios y no vacíos (400 con mensaje claro).
- Un supervisor no puede aprobar una corrección que él mismo pidió sobre una marca de otra sede.
- Cada corrección aprobada y cada marca en behalf deja una fila en `audit_log` con
  `venue_id`, `actor_staff_id`, `action`, `target_type`, `target_id` y `detail` en JSON.
- Marcar en behalf **nunca** supera la garantía `low` y queda visible para todos.

### Pantalla del supervisor

- Lista de marcas de la sede con filtros: fecha, persona, garantía, "solo marcadas".
- Columna "garantía" con etiqueta visible: **Alta** / **Media** / **Baja**.
- Distintivo para: marca offline, marca en behalf, marca con desviación de reloj > 5 min.
- Acción "Corregir" → formulario con motivo **obligatorio** y nueva hora o tipo de marca.
- Acción "Marcar en behalf" → elegir persona, tipo de marca y motivo.
- Lista de correcciones pendientes con aprobar/rechazar.
- Todo en móvil y escritorio, sin overflow horizontal, con foco visible.

## Fuera de alcance (no tocar)

- `package.json`, lockfile, `db/schema.ts`, `db/migrations/`, `env.ts`, `vite.config.ts`, CI.
- `auth.ts`, `shared/auth/**`.
- Cálculo de horas (tarjeta 07) y reportes CSV (tarjeta 09).
- Las tablas `corrections` y `audit_log` ya existen con sus checks.

## Criterios de aceptación

- [ ] Un supervisor solo ve y toca marcas de su sede (404 para las de otra sede).
- [ ] Un trabajador que entra a `/supervisor` recibe 403 y no ve datos.
- [ ] "Marcar en behalf" exige motivo y queda con garantía baja, marcado como tal.
- [ ] Una corrección pendiente no altera la marca; al aprobar, la altera una sola vez.
- [ ] Cada acción queda en `audit_log`.
- [ ] La lista distingue a simple vista garantía baja, offline y en behalf.
- [ ] `vp check`, `vp test` y `vp build` en verde.

## Pruebas requeridas

- De API: 401 sin sesión; 403 para un trabajador; 404 para registros de otra sede; 400 sin
  motivo; 200 en el caso feliz; la aprobación de una corrección cambia la marca y escribe
  auditoría.
- Manual: capturas del panel en `.tmp/` (móvil y escritorio).

## Recursos exclusivos

- Puerto de desarrollo: 5108.

## Contexto

- Lee: `AGENTS.md`, `docs/PLAN.md`, `db/schema.ts` (tablas `marks`, `corrections`,
  `audit_log`), `shared/rbac.ts`, `shared/auth/policy.ts` (permisos `mark:read:venue`,
  `mark:create:behalf`, `correction:create`, `correction:review`).
- Patrón de rutas: `routes/api/supervisor/marks.ts`, `routes/api/supervisor/corrections.ts`,
  `routes/api/supervisor/corrections/[id]/review.ts` con `defineHandler` de `void`.
- La columna `evidence` de `marks` guarda JSON en texto: al escribir, serializa con `JSON.stringify`.

## Entrega (la completa el trabajador)

- SHA final: `c380a1c` (HEAD de `feat/08-panel-supervisor`)
- Archivos tocados:
  - API: `routes/api/supervisor/_supervisor.ts` (persistencia), `marks.ts` (GET lista +
    POST behalf), `corrections.ts` (GET lista + POST crear), `corrections/[id]/review.ts`
    (aprobar/rechazar).
  - Lógica pura: `shared/supervisor/panel.ts` + `panel.test.ts` (distintivos, filtro
    "solo llamativas", aplicación de una corrección).
  - Validación: `shared/validation/supervisor.ts` (query de marcas, behalf, corrección,
    review; reutiliza `epochMs`/`markKind` de `validation/marks.ts`).
  - Pantalla: `src/features/supervisor/SupervisorScreen.tsx` + `styles/supervisor.css`;
    ruta directa `/supervisor` en `src/App.tsx` con `SupervisorRoute.tsx` (login y cambio
    de sede en la ruta directa); navegación "Supervisión" en `src/app/AppShell.tsx`.
  - Cliente HTTP: `src/lib/api.ts` (tipos y funciones del panel).
  - Pruebas: `tests/api/supervisor.http.mjs` (34 pruebas HTTP, patrón de las suites 03/05/06).
- Comandos ejecutados y resultado:
  - `vp env exec -- npx void db push` + `void db seed --yes` + `void prepare` → base local
    del worktree aplicada y sembrada.
  - Dev server `vp dev --port 5108 --strictPort` + `node --test tests/api/supervisor.http.mjs`
    → **34/34 en verde** (401 sin sesión; 403 trabajador y sin local activo; 404 marcas y
    correcciones de otra sede; 400 motivo vacío; 201/200 casos felices; aprobación cambia la
    marca una sola vez con 409 al re-revisar y escribe `audit_log`; la "corrección trampa"
    sobre una marca de la otra sede responde 404 y no aplica nada).
  - Verificación UI con Playwright (capturas en `.tmp/`, escritorio 1280 px y móvil 390 px):
    sin overflow horizontal (delta 0 px), garantía Alta/Media/Baja visible, distintivo "En
    behalf" visible, motivo vacío de behalf muestra el mensaje de la tarjeta, el trabajador
    entra a `/supervisor` y ve el aviso 403 sin datos. Los dos errores 401 en consola son el
    sondeo de sesión previo al login (flujo esperado en la ruta directa).
  - `vp check` → 0 errores de formato, lint y tipos. `vp test` → 135 tests en verde (20
    archivos; incluye 11 nuevos del módulo del panel). `vp build` → OK (PWA, 10 precache).
- Riesgos, dudas y decisiones pendientes:
  1. **Corrección sin cambios**: `new_values` vacío (sin hora ni tipo) responde 400. El
     contrato no lo prohibía explícitamente, pero una corrección que no cambia nada
     dejaría una revisión sin efecto; se eligió rechazarla con mensaje claro.
  2. **Auditoría**: se escribe `audit_log` en las tres acciones del supervisor (marca en
     behalf, aprobación y rechazo). El contrato exigía las dos primeras; el rechazo se
     añadió por el criterio de aceptación "Cada acción queda en audit_log". Crear la
     corrección NO escribe auditoría: la propia fila `corrections` es el registro.
  3. **Aislamiento por sede**: los `staffId` de otra sede responde 403 "no pertenece"
     (mismo mensaje que `GET /api/shifts`), no 404; las marcas y correcciones de otra
     sede sí responden 404 exacto, como pide el contrato.
  4. **Orden de la lista**: las marcas del panel van de la más reciente a la más antigua
     (elección de pantalla); el contrato no fijaba orden.
  5. Un supervisor puede aprobar una corrección que él mismo pidió sobre una marca de su
     sede (la semilla ya lo modela). La regla "no puede aprobar una corrección pedida por
     él sobre una marca de otra sede" queda garantizada por el filtro de sede en crear y
     revisar (la prueba de la trampa lo fija).
  6. `note` de behalf y `reason` de corrección: máximo 500 caracteres (mismo tope que el
     check de la base para `corrections.reason`).
