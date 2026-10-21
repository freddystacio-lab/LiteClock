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

- SHA final: `4e7e263` (implementación y pruebas) y el commit que agrega esta sección
  (notas de entrega). La base de la rama es `integration/ola-o1` con `main` integrado
  (`f6a37bc`, que trae `12c58d5`).
- Archivos tocados:
  - `shared/shifts/contracts.ts` (nuevo): tipos compartidos del turno, el límite de 500
    filas y el contexto de la sede.
  - `shared/shifts/range.ts` (nuevo): validación pura del rango (`endsAt > startsAt`) y
    el mensaje de error.
  - `shared/shifts/membership.ts` (nuevo): pertenencia activa a la sede (membresía y
    personal) y el mensaje de error.
  - `shared/shifts/timezone.ts` (nuevo): conversiones entre epoch y hora de la sede
    (`venueDateParts`, `venueEpoch`, `venueDayKey`, `venueEpochFromDayKey`,
    `venueEpochFromDayTime`, `shiftDayKey`, `venueClockInput`) y formato de hora y día
    de la sede. Ajusta el horario de verano de la sede.
  - `shared/shifts/week.ts` (nuevo): ventanas de la semana anterior y de la próxima, de
    lunes 00:00 a lunes 00:00 en la zona de la sede.
  - `shared/shifts/contrast.ts` (nuevo): empareja cada turno con sus marcas reales (solo
    de la persona del turno) y redacta el contraste ("Marcaste 08:58 (2 min antes). Tu
    turno empieza a las 09:00.").
  - `shared/shifts/*.test.ts` (nuevos): 35 pruebas unitarias (rango, pertenencia a la
    sede, fechas de la sede, ventanas de la semana y contraste con las marcas).
  - `shared/validation/shifts.ts` (nuevo): esquemas valibot del cuerpo de `POST`, del
    cuerpo parcial de `PATCH` y de la query de `GET`.
  - `routes/api/shifts/index.ts` (nuevo): `GET /api/shifts` y `POST /api/shifts`.
  - `routes/api/shifts/[id].ts` (nuevo): `PATCH /api/shifts/:id` y
    `DELETE /api/shifts/:id`.
  - `routes/api/shifts/venue.ts` (nuevo): `GET /api/shifts/venue` (datos de la sede).
  - `routes/api/shifts/_shifts.ts` (nuevo): persistencia (listar, leer, crear, editar,
    borrar, membresía y contexto de la sede) y lectura del cuerpo.
  - `src/lib/api.ts` (modificado): tipos y cliente de los turnos (`getShiftContext`,
    `listShifts`, `createShift`, `updateShift`, `deleteShift`), métodos `PATCH`/`DELETE`
    en el cliente y `ListedMark` para la lista de marcas.
  - `src/features/shifts/MyShiftsScreen.tsx` (nuevo): "Mis turnos" (semana anterior y
    próxima, hora de la sede y contraste con las marcas).
  - `src/features/shifts/PlanningScreen.tsx` (nuevo): "Planificar turnos" (día, alta
    para varias personas, edición rápida y borrado, lista por persona).
  - `src/features/shifts/styles/shifts.css` (nuevo): estilos de las dos pantallas.
  - `src/app/AppShell.tsx` (modificado): secciones "Turnos" y "Planificar" en la
    navegación (la de planificar solo aparece con `shift:manage`).
  - `src/app/styles/app.css` (modificado): la navegación pasa a flex con envoltura para
    que quepan cuatro secciones sin desbordar en 360 px.
  - `tests/api/shifts.http.mjs` (nuevo): 36 pruebas de API por HTTP contra el servidor
    de desarrollo de este worktree (`node --test`).
  - `docs/tasks/06-turnos.md`: esta sección.
  - No se tocó `db/schema.ts`, `db/migrations/`, `db/seed/**`, `package.json`,
    `package-lock.json`, `env.ts`, `vite.config.ts`, `playwright.config.ts`, CI ni
    `shared/auth/**`.
- Comandos ejecutados y resultado:
  - `git merge main --no-edit` → merge limpio (solo `package.json` y `package-lock.json`
    de `qrcode-generator`), sin conflictos. `vp install` → OK, sin cambios en el
    lockfile.
  - `vp env exec -- npx void db push` y `vp env exec -- npx void db seed --yes` → base
    D1 local del worktree (`.void/v3/d1`) con `venue-centro` y `venue-norte`.
  - `vp env exec -- npx void prepare` → tipos de Void (`.void/tsconfig.json`), necesario
    para `vp test` y `vp check` en un clon nuevo (lo hace también la CI).
  - `vp check` → 131 archivos formateados, 0 avisos, 0 errores de lint, 0 errores de
    tipos.
  - `vp test` → 18 archivos, 117 pruebas, todas en verde (82 previas + 35 nuevas de
    `shared/shifts/**`).
  - `vp build` → OK (PWA con 10 entradas precache).
  - `vp dev --port 5106 --strictPort` + `node --test tests/api/shifts.http.mjs` → 36
    pruebas de API en verde: 401 sin sesión en las cuatro rutas, 403 sin local activo,
    403 sin `shift:manage` al crear/editar/borrar, 400 por rango inválido (`endsAt <=
    startsAt`, en alta y en edición), 403 al asignar a alguien de otra sede, 404 al
    editar o borrar un turno de otra sede, 200 con el caso feliz, orden por `starts_at`,
    filtro por fecha y por persona, lista vacía para el trabajador que no pertenece a
    la sede, personal de la sede solo con `staff:read` y límite de 500 filas.
  - Verificación manual con Playwright (script en `.tmp/capturas.mjs`, sin tocar
    `playwright.config.ts`): capturas de "Mis turnos" y de la planificación en 360 px y
    en 1280 px, sin desbordamiento horizontal (`scrollWidth === innerWidth`) y sin
    errores de consola ni peticiones fallidas después de iniciar sesión. Capturas en
    `.tmp/capturas/`.
  - Flujo manual de planificación (`.tmp/flujo-planificacion.mjs`): crear un turno para
    dos personas a la vez, editarlo (10:00–16:00 → 10:00–17:00) y borrarlo. Durante
    esta verificación se detectó y corrigió un fallo: el trabajador veía los turnos de
    toda la sede (el filtro por persona no se aplicaba cuando la query no traía
    `staffId`). Ahora la lista se filtra siempre por la persona de la sesión cuando no
    hay permiso de sede, y hay una prueba que lo fija.
- Riesgos, dudas y decisiones pendientes:
  1. **Endpoint extra `GET /api/shifts/venue`.** El contrato fija cuatro rutas, pero las
     pantallas necesitan la zona horaria de la sede (para mostrar y para convertir las
     horas de los formularios) y el personal con membresía activa (para asignar). Como
     `shared/auth/**` está fuera de alcance, el contexto de sesión no puede incluir la
     zona horaria: se añadió este endpoint de solo lectura, con el mismo patrón que
     `/api/session/venue`. Devuelve `{ venue: { id, name, timezone }, staff, staffId }`;
     `staff` solo se devuelve con el permiso `staff:read` y `staffId` es la persona de
     la sesión en esa sede. Si el coordinator prefiere otra forma (por ejemplo, un
     `venue` en el contexto de sesión de la tarjeta 02/11), el cambio es local a este
     endpoint y al cliente.
  2. **Forma de la respuesta de `GET /api/shifts`.** El contrato no la fija: se devuelve
     un arreglo (igual que `GET /api/marks`) con `{ id, venueId, staffId, staffName,
     startsAt, endsAt, label, note, createdAt, updatedAt }`. `startsAt`/`endsAt` son
     epoch ms.
  3. **Filtro por fecha.** `from`/`to` filtran por `starts_at` (el turno que empieza
     dentro del rango). Un turno que empieza antes de `from` y termina dentro no sale;
     es el mismo criterio que usa `GET /api/marks` con `marked_at`.
  4. **"Mis turnos" muestra la semana anterior y la próxima, no la actual.** Se entendió
     "próxima semana" y "la anterior" como semanas naturales (lunes a domingo) en la
     zona de la sede. La semana en curso no se muestra: si la persona работа esta
     semana, su cuadro aparece vacío hasta que la semana termine. Es una decisión de
     lectura del contrato: si el coordinator quiere la semana en curso, es añadir una
     tercera sección en `MyShiftsScreen.tsx` (el cliente ya pide el rango completo).
  5. **Asignar a alguien que no pertenece a la sede devuelve 403**, no 404 (el contrato
     permitía 403 o 404). Se sigue el criterio de la API de marcas, que ya responde 403
     con "El trabajador no pertenece a este local".
  6. **`venueId` en el cuerpo se rechaza con 400** ("El turno se guarda en el local de
     tu sesión: no se puede elegir otro") en lugar de ignorarse en silencio. La sede
     sale siempre de la sesión; con esto se cumple también el "no se puede mover un
     turno a otra sede" del contrato.
  7. **`staffId` en `GET /api/shifts`.** Un trabajador que pide el `staffId` de otra
     persona recibe 403; quien tiene `shift:read:venue` puede filtrar por el personal
     de la sede (si el `staffId` no pertenece a la sede, 403).
  8. **La lista del trabajador se filtra siempre por su propia persona**, aunque tenga
     `shift:read:venue` (un supervisor también es trabajador). Por eso "Mis turnos"
     pide su turno por `staffId`: la pantalla nunca muestra turnos de otra persona.
  9. **El emparejamiento turno/marca usa una ventana de 6 h** a cada lado y solo
     considera las marcas de la persona del turno. Con turnos pegados (9:00–13:00 y
     13:00–18:00) cada turno toma la marca más cercana.
  10. **Archivos compartidos con otras tarjetas.** `src/app/AppShell.tsx`,
      `src/app/styles/app.css` y `src/lib/api.ts` también los tocan la 05 (QR del local)
      y la 04: al integrar, pueden aparecer conflictos en `AppShell.tsx` (sección de
      navegación) y en `app.css` (la navegación pasa a flex). El cambio de la
      navegación es el mínimo para que quepan cuatro secciones sin desbordar en 360 px.
  11. **Las pruebas de API no corren en `vp test`.** Como en la tarjeta 03, el runtime
      de Workers no se puede cargar en Vitest: viven en `tests/api/shifts.http.mjs` y
      se ejecutan con `node --test tests/api/shifts.http.mjs` con el servidor de
      desarrollo en el puerto 5106. La CI solo corre las pruebas unitarias.
  12. **La base no registra auditoría.** Crear, editar y borrar turnos no escribe en
      `audit_log`: la tabla existe y el permiso `audit:read` también, pero está fuera
      del contrato de esta tarjeta. Queda como tarea de la 08 o de una tarjeta de
      auditoría.
  13. **`docs/SESSION_HANDOFF.md` no se tocó**: lo actualiza el coordinador al integrar
      (las tarjetas paralelas lo comparten).
  14. **Los datos de ejemplo de la verificación manual no están en el seed.** El seed
      tiene turnos fijos del 19 y 20 de octubre (semana en curso), que no aparecen en
      "Mis turnos" (semana anterior y próxima). Para las capturas se escribieron turnos
      de ejemplo con un script en `.tmp/demo-data.mjs` (fuera del repositorio). Si se
      quiere que la demo de la PWA muestre turnos al abrirla, hay que actualizar
      `db/seed/shifts.ts` (fuera del alcance de esta tarjeta).
  15. **Sin push, merge ni deploy.** La rama `feat/06-turnos` queda lista para que el
      coordinator la revise e integre.
  16. **Modelo:** se usó el modelo en curso de la sesión (MiniMax M3.1 Flash Free de
      OpenCode) todo el tiempo; no hubo cambio de modelo ni uso de Codex.
