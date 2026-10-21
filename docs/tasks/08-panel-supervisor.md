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

- SHA final:
- Archivos tocados:
- Comandos ejecutados y resultado:
- Riesgos, dudas y decisiones pendientes:
