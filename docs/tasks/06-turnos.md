# 06 · Turnos y horarios planificados

- Estado: pendiente
- Fase: paralela (O2)
- Ejecutor: free (OpenCode gratuito)
- Depende de: 03
- Rama: feat/06-turnos
- SHA base: (lo completa el coordinador al asignarla)
- Asignada a: (agente y pane de Herdr)

## Objetivo

Que un supervisor planifique los turnos de su sede y que el trabajador vea su propio cuadro.
Al terminar debe existir la API de turnos, la pantalla de planificación y la vista del
trabajador, con los turnos siempre ligados a la sede de la sesión.

## Contrato (obligatorio)

### API (`routes/api/shifts/`)

| Método | Ruta                          | Permiso                                                                          | Reglas                                                                                                                                                                                            |
| ------ | ----------------------------- | -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GET    | `/api/shifts?from&to&staffId` | `shift:read:self` (solo los propios) o `shift:read:venue` (todos los de la sede) | `from`/`to` en epoch ms. Máximo 500 filas. Orden por `starts_at`.                                                                                                                                 |
| POST   | `/api/shifts`                 | `shift:manage`                                                                   | Cuerpo: `{ staffId: string; startsAt: number; endsAt: number; label?: string; note?: string }`. Rechaza `endsAt <= startsAt` (400) y un `staffId` que no sea miembro activo de la sede (403/404). |
| PATCH  | `/api/shifts/:id`             | `shift:manage`                                                                   | Mismos campos parciales. No permite mover un turno a otra sede.                                                                                                                                   |
| DELETE | `/api/shifts/:id`             | `shift:manage`                                                                   | Borra el turno (no las marcas relacionadas).                                                                                                                                                      |

Todos los turnos se filtran por la `venue_id` de la sesión. Un turno de otra sede responde 404
(nunca 403: no se revela su existencia).

### Pantallas

- **Planificación** (supervisor/admin): lista por día y por persona, creación y edición
  rápida, asignación a varios trabajadores en la misma fecha.
- **Mis turnos** (trabajador): sus turnos de la próxima semana y de la anterior, con horario
  de la sede y contraste claro con las marcas reales ("marcaste 8:58, tu turno empieza a las 9:00").

## Fuera de alcance (no tocar)

- `package.json`, lockfile, `db/schema.ts`, `db/migrations/`, `env.ts`, `vite.config.ts`, CI.
- `auth.ts`, `shared/auth/**`.
- Cálculo de horas y extras (tarjeta 07) y panel de supervisor (tarjeta 08).
- La tabla `shifts` ya existe con su check `shifts_range_check`.

## Criterios de aceptación

- [ ] Un trabajador ve solo sus turnos; un supervisor ve los de su sede.
- [ ] No se puede leer, crear ni borrar un turno de otra sede (404).
- [ ] Se rechaza un turno con `endsAt <= startsAt` con 400 y mensaje claro.
- [ ] Se rechaza asignar a alguien que no pertenece a la sede.
- [ ] La vista "Mis turnos" contrasta turno y marca real sin ambigüedad.
- [ ] Interfaz usable en móvil (360 px) y escritorio; sin overflow horizontal.
- [ ] `vp check`, `vp test` y `vp build` en verde.

## Pruebas requeridas

- De API: 401 sin sesión; 403 sin `shift:manage` al crear; 404 para turno de otra sede; 400
  para rango inválido; 200 con el caso feliz y verificación del filtro por sede.
- Unitarias: validación de rango y de pertenencia a la sede.
- Manual: captura de la planificación y de "Mis turnos" en `.tmp/`.

## Recursos exclusivos

- Puerto de desarrollo: 5106.

## Contexto

- Lee: `AGENTS.md`, `docs/PLAN.md`, `db/schema.ts` (tabla `shifts`), `shared/rbac.ts`,
  `shared/auth/session.ts`, `shared/validation/`.
- Patrón de rutas: el mismo de la tarjeta 03 (`routes/api/shifts/index.ts` y
  `routes/api/shifts/[id].ts` con `defineHandler` de `void`).
- Fechas: la base guarda epoch ms. La zona horaria de la sede está en `venues.timezone`
  (por defecto `America/Santiago`); **muéstralas en la zona de la sede**, no en la del
  dispositivo, y rotula cada turno con la hora local de la sede.

## Entrega (la completa el trabajador)

- SHA final:
- Archivos tocados:
- Comandos ejecutados y resultado:
- Riesgos, dudas y decisiones pendientes:
