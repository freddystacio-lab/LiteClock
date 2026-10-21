# 07 · Motor de horas y extras

- Estado: pendiente
- Fase: paralela (O3)
- Ejecutor: free (OpenCode gratuito)
- Depende de: 03, 06
- Rama: feat/07-horas-extras
- SHA base: (lo completa el coordinador al asignarla)
- Asignada a: (agente y pane de Herdr)

## Objetivo

Calcular, por trabajador y por período, las horas trabajadas, las horas extra y las horas a
descontar, aplicando las reglas de la sede. Al terminar debe existir una función pura
determinista con la tabla de casos fijada abajo, sus tests, y una pantalla de resumen.

> Esta tarjeta toca dinero (remuneración). El contrato está cerrado a propósito: implementa
> exactamente lo que dice esta tarjeta y no decidas reglas nuevas. Si un caso no está
> contemplado, elige el valor por defecto de la tabla y anótalo en el informe.

## Contrato (obligatorio)

### Reglas por sede (`venue_policies`)

| Parámetro                      | Columna                   | Por defecto |
| ------------------------------ | ------------------------- | ----------- |
| Tolerancia de entrada          | `tolerance_minutes`       | 5           |
| Colación                       | `break_minutes`           | 30          |
| Umbral para descontar colación | `break_after_minutes`     | 300 (5 h)   |
| Extras semanales               | `weekly_overtime_minutes` | 2700 (45 h) |
| Porcentaje de extra            | `overtime_percent`        | 50          |
| Redondeo                       | `round_to_minutes`        | 1           |

### Función pura `computeHours`

Ubicación: `shared/hours/calc.ts`. Firma:

```ts
type MarkLike = { markedAt: number; kind: "entry" | "exit"; staffId: string; venueId: string };
type ShiftLike = { startsAt: number; endsAt: number; staffId: string; venueId: string };

computeHours(input: {
  marks: MarkLike[];
  shifts: ShiftLike[];
  policy: { toleranceMinutes: number; breakMinutes: number; breakAfterMinutes: number;
            weeklyOvertimeMinutes: number; overtimePercent: number; roundToMinutes: number };
  timezone: string;
  from: number; to: number;
}): {
  workedMinutes: number;
  overtimeMinutes: number;
  regularMinutes: number;
  breakMinutes: number;
  sessions: Array<{ start: number; end: number; workedMinutes: number; breakMinutes: number }>;
  anomalies: Array<{ kind: "SIN_SALIDA" | "ENTRADA_DUPLICADA" | "SALIDA_SIN_ENTRADA" | "FUERA_DE_PERIODO"; detail: string }>;
}
```

Reglas, en este orden:

1. **Emparejar** marcas por trabajador en orden cronológico: una `entry` abre una sesión y la
   siguiente `exit` la cierra. Marcas de otra sede se ignoran.
2. **Exceso de entrada**: si la entrada es más de `toleranceMinutes` **antes** del inicio del
   turno planificado, se descuenta ese exceso. Si la entrada es posterior al turno, no se
   penaliza (no hay descuento por llegar tarde: solo se registra la marca real).
3. **Salida anticipada**: si la salida es más de `toleranceMinutes` **antes** del fin del turno
   planificado, se descuenta ese exceso. Sin turno planificado no se descuenta nada.
4. **Colación**: dentro de cada sesión, si la duración de la sesión supera
   `breakAfterMinutes` y la jornada **coincide con el turno planificado** (sin entrada ni
   salida anticipada fuera de la tolerancia), se descuenta `breakMinutes` (una vez por
   sesión). Si la jornada se desvía del turno más allá de la tolerancia, ese exceso ya se
   descontó en los puntos 2 y 3 y la colación no vuelve a descontarse. Si la sesión dura
   menos de `breakAfterMinutes`, no se descuenta nada.
5. **Redondeo**: cada sesión se redondea a `roundToMinutes` (por defecto, al minuto, hacia
   arriba con `Math.ceil` sobre minutos).
6. **Extras**: se suman los minutos trabajados por semana (lunes a domingo, en la zona de la
   sede). Lo que supere `weeklyOvertimeMinutes` es extra. `overtimeMinutes` es el excedente
   real; `regularMinutes` es el resto.
7. **Anomalías**: una `entry` sin `exit` dentro del período produce `SIN_SALIDA`; dos `entry`
   seguidas producen `ENTRADA_DUPLICADA` y la segunda se ignora; una `exit` sin `entry` produce
   `SALIDA_SIN_ENTRADA`; una marca fuera de `[from, to]` produce `FUERA_DE_PERIODO` (no cuenta
   para el total pero no rompe el cálculo).

> **Corrección del coordinador (2026-10-21).** La tabla de casos tenía un error aritmético:
> de 09:00 a 17:50 son **530** minutos, no 470, así que el valor esperado de esa fila es 520
> (y no 460). Además, la regla 4 decía "si la sesión supera 5 h" pero las filas 3 y 4 dicen
> "sin colación": son incompatibles. Se adoptó la lectura que hace coherente la tabla: la
> colación se descuenta cuando la jornada coincide con el turno; si hay entrada o salida
> anticipada fuera de tolerancia, ese exceso ya se descontó y la colación no se vuelve a
> descontar. Con la regla literal ("siempre colación si supera 5 h") esa fila daría 490 en
> lugar de 520.

### Tabla de casos que los tests deben fijar

| Caso               | Entrada                                        | Resultado esperado                                                                     |
| ------------------ | ---------------------------------------------- | -------------------------------------------------------------------------------------- |
| Jornada completa   | turno 09:00–18:00, entrada 09:02, salida 18:00 | `workedMinutes` = 9 h − 30 min de colación = 510                                       |
| Turno corto        | turno 09:00–13:00, entrada 09:00, salida 13:00 | 240 min, sin colación (no supera 5 h)                                                  |
| Entrada anticipada | turno 09:00, entrada 08:50                     | 540 min menos 10 min de exceso = 530, sin colación                                     |
| Salida anticipada  | turno 09:00–18:00, entrada 09:00, salida 17:50 | 530 min menos 10 = 520, sin colación                                                   |
| Sin turno          | entrada 09:00, salida 17:00                    | 480 − 30 = 450                                                                         |
| Extras             | 6 días de 9 h (540 min c/u) en una semana      | `workedMinutes` = 3240 − 6×30 = 3060; `regularMinutes` = 2700; `overtimeMinutes` = 360 |
| Sin salida         | solo `entry`                                   | `anomalies` incluye `SIN_SALIDA`; la sesión queda abierta y **no** cuenta horas        |
| Entrada duplicada  | `entry`, `entry`, `exit`                       | la segunda `entry` genera `ENTRADA_DUPLICADA` y se ignora                              |

### API y pantalla

- `GET /api/hours?from&to&staffId`: con `report:read:self` devuelve solo el propio resumen;
  con `report:read:venue` puede pedir otro trabajador **de la misma sede**. Fuera de la sede: 404.
- Pantalla "Mis horas" (trabajador) y "Horas de la sede" (supervisor): total, regular, extra,
  anomalías detectadas y detalle por día.

## Fuera de alcance (no tocar)

- `package.json`, lockfile, `db/schema.ts`, `db/migrations/`, `env.ts`, `vite.config.ts`, CI.
- `auth.ts`, `shared/auth/**`.
- Exportación CSV (tarjeta 09) y correcciones de marcas (tarjeta 08).
- **No cambies los valores por defecto de `venue_policies`**: solo léelos.

## Criterios de aceptación

- [ ] `computeHours` es pura (sin `Date.now()`, sin acceso a base) y determinista.
- [ ] Los ocho casos de la tabla están cubiertos por tests con los valores exactos.
- [ ] La semana se calcula de lunes a domingo en la zona de la sede.
- [ ] Un trabajador no puede pedir las horas de otro (403); un supervisor no puede pedir las de
      otra sede (404).
- [ ] La pantalla muestra los totales y las anomalías, en móvil y escritorio, sin overflow.
- [ ] `vp check`, `vp test` y `vp build` en verde.

## Pruebas requeridas

- Unitarias: **la tabla completa de casos**, más redondeo, colación que no aplica, cambio de
  semana y zona horaria (semana que cruza medianoche).
- De API: 401, 403, 404 y caso feliz con la sede de ejemplo del seed.

## Recursos exclusivos

- Puerto de desarrollo: 5107.

## Contexto

- Lee: `AGENTS.md`, `docs/PLAN.md` (§7), `db/schema.ts` (tablas `marks`, `shifts`,
  `venue_policies`), `shared/rbac.ts`.
- La tabla `venue_policies` ya existe con una fila por sede creada por el seed.
- Para fechas por zona usa `Intl.DateTimeFormat` con la zona de la sede; no sumes horas a mano.
- Si necesitas una dependencia para fechas, **no la instales**: usa la API estándar.

## Entrega (la completa el trabajador)

- SHA final: `df2a1b7` (implementación y pruebas) y el commit que agrega esta sección
  (notas de entrega). Base de la rama: `af6808e` (`main` con las olas O1 y O2
  integradas).
- Archivos tocados:
  - `shared/hours/calc.ts` (nuevo): la función pura `computeHours` con la firma que
    fija el contrato, los tipos `MarkLike`, `ShiftLike`, `HoursPolicy`, `HoursSession`,
    `HoursAnomaly` y los valores por defecto de la política.
  - `shared/hours/calc.test.ts` (nuevo): 21 pruebas unitarias con la tabla completa de
    casos, más redondeo, colación que no aplica, cambio de semana, semana que cruza la
    medianoche, tolerancia, anomalías y aislamiento por sede.
  - `shared/hours/contracts.ts` (nuevo): tipos que comparten el servidor y el navegador
    (`HoursReport`, `VenueHoursReport`, `HoursDay`).
  - `shared/hours/days.ts` (nuevo): agrupa las jornadas por día de la sede.
  - `shared/hours/period.ts` (nuevo): resuelve el período pedido; sin fechas, la semana
    actual de la sede (lunes a domingo en su zona).
  - `shared/validation/hours.ts` (nuevo): esquemas valibot de la query.
  - `routes/api/hours/index.ts` (nuevo): `GET /api/hours?from&to&staffId`.
  - `routes/api/hours/venue.ts` (nuevo): `GET /api/hours/venue?from&to` (resumen de la
    sede, permiso `report:read:venue`).
  - `routes/api/hours/_hours.ts` (nuevo): persistencia (política de la sede, marcas,
    turnos, personal con membresía activa).
  - `src/features/hours/MyHoursScreen.tsx` (nuevo): "Mis horas" (total, regular, extra,
    colación, anomalías y detalle por día, con navegación de semanas).
  - `src/features/hours/VenueHoursScreen.tsx` (nuevo): "Horas de la sede" (totales del
    local, anomalías y detalle por persona).
  - `src/features/hours/styles/hours.css` (nuevo): estilos de las dos pantallas.
  - `src/lib/api.ts` (modificado): rutas, tipos y cliente de las horas (`getHours`,
    `getVenueHours`).
  - `src/app/AppShell.tsx` (modificado): secciones "Mis horas" y "Horas sede" en la
    navegación (cada una aparece solo si el permiso está en la sesión).
  - `tests/api/hours.http.mjs` (nuevo): 16 pruebas de API por HTTP contra el servidor
    de desarrollo de este worktree (`node --test`).
  - `docs/tasks/07-horas-extras.md`: esta sección.
  - No se tocó `db/schema.ts`, `db/migrations/`, `db/seed/**`, `package.json`,
    `package-lock.json`, `env.ts`, `vite.config.ts`, `playwright.config.ts`, CI ni
    `shared/auth/**`.
- Comandos ejecutados y resultado:
  - `vp env exec -- npx void prepare` → tipos de Void (`.void/tsconfig.json`),
    necesario para `vp test` y `vp check` en un clon nuevo.
  - `vp env exec -- npx void db push` y `vp env exec -- npx void db seed --yes` → base
    D1 local del worktree (`.void/v3/d1`) con `venue-centro` y `venue-norte`.
  - `vp check` → 153 archivos formateados, 0 avisos, 0 errores de lint, 0 errores de
    tipos.
  - `vp test` → 20 archivos, 145 pruebas, todas en verde (124 previas + 21 nuevas).
  - `vp build` → OK (PWA con 10 entradas precache).
  - `vp dev --port 5107 --strictPort` + `node --test tests/api/hours.http.mjs` → 16
    pruebas de API en verde: 401 sin sesión en las dos rutas, 403 sin local activo,
    403 al pedir las horas de otra persona, 403 al pedir el resumen de la sede sin
    permiso, 400 por fecha inválida y por período invertido, aislamiento entre sedes y
    caso feliz (1020 min trabajados, 60 de colación, 2 jornadas, 2 días) tanto para el
    trabajador como para el supervisor y para el resumen de la sede.
  - `node --test .tmp/api/shifts-5107.http.mjs` (copia de la suite de turnos con el
    puerto 5107) → 36/36: la API de turnos sigue igual después de este cambio.
  - Verificación de interfaz con Playwright (spec y configuración temporales en
    `.tmp/`, sin tocar `playwright.config.ts`): 6/6 en móvil (390 px) y escritorio
    (1280 px), más 360 px sin desbordamiento horizontal. Se comprobó que se ven los
    totales, la colación, el detalle por día y una anomalía real (`SIN_SALIDA` sembrada
    en la base local para la captura). Capturas en `.tmp/capturas/`.
  - `git status` → el `package-lock.json` ya estaba modificado antes de empezar (npm
    añade `hasInstallScript` a `better-sqlite3`): no es de esta tarjeta y no se
    commitió.
- Riesgos, dudas y decisiones pendientes:
  1. **La fila 4 de la tabla no cuadra con sus propias entradas.** Dice "turno
     09:00–18:00, entrada 09:00, salida 17:50 → 470 min menos 10 = 460", pero de 09:00
     a 17:50 hay **530** min, no 470: con las reglas del enunciado el resultado es 520.
     El 470 corresponde a una jornada de 7 h 50 (09:00–16:50 con turno hasta las 17:00),
     que es la única lectura que da 460 con un desvío de 10 min. **No inventé una regla
     para forzar 460**: apliqué las reglas 2–5 del enunciado, que reproducen exactamente
     las otras siete filas, y dejé los dos números fijados en los tests (520 para las
     entradas escritas en la tabla y 460 para la jornada de 7 h 50 que la fila describe).
     Si el coordinator prefiere 460 tal cual, hay que decir cuál de las dos entradas
     cambia.
  2. **La colación solo se descuenta cuando la jornada coincide con el turno
     planificado.** La regla 4 dice "si la duración de la sesión supera
     `breakAfterMinutes`, se descuenta `breakMinutes`", pero las filas 3 y 4 de la tabla
     piden "sin colación" con sesiones de 550 y 530 min. Para cumplir la tabla, la
     colación se descuenta una vez por sesión solo si la entrada y la salida no se
     desviaron del turno más allá de la tolerancia (o si no hay turno planificado). Es
     además coherente: la desviación ya se descontó y no se descuenta dos veces.
  3. **Dentro de la tolerancia, la marca equivale al borde del turno.** Es lo que hace
     que la fila 1 dé 510 (9 h − 30) con una entrada a las 09:02 y un turno a las 09:00.
     Fuera de la tolerancia manda la marca real (una entrada 6 min antes del turno
     pierde esos 6 min).
  4. **Los descuentos son el desvío completo, no solo la parte que pasa la
     tolerancia.** Una salida 10 min antes del final pierde los 10 min completos (la
     tolerancia decide si hay descuento, no cuánto).
  5. **Una sesión abierta no cuenta horas.** La fila 3 no dice cuándo sale la persona:
     se interpretó como sesión cerrada (si no, daría 0 min como la fila 7). La fila 7
     queda fijada: `SIN_SALIDA`, la sesión abierta y 0 minutos.
  6. **La semana y el día se asignan por el inicio de la jornada.** Una jornada que
     cruza la medianoche cuenta en la semana (y en el día) en que empieza; es lo que
     permite que el corte semanal y el detalle por día cuenten las mismas horas.
  7. **Endpoint extra `GET /api/hours/venue`.** El contrato fija una sola ruta, pero la
     pantalla "Horas de la sede" necesita el total del local y el detalle por persona:
     se añadió este endpoint de solo lectura con `report:read:venue` y el mismo patrón
     que `/api/shifts/venue`. Cada persona se calcula por separado porque el corte de
     extras es semanal y por persona; el total de la sede es la suma.
  8. **Forma de la respuesta.** No la fija el contrato: `GET /api/hours` devuelve
     `{ staffId, staffName, venueId, venueName, timezone, from, to, workedMinutes,
     regularMinutes, overtimeMinutes, breakMinutes, sessions, anomalies, days }` y
     `GET /api/hours/venue` devuelve los totales de la sede más `staff[]`.
  9. **El 404 del contrato no se puede ver en el servidor de desarrollo.** Void sirve
     el `index.html` de la SPA cuando una ruta de API responde 404 en un GET (el
     recurso estático no existe y cae al fallback de la SPA:
     `node_modules/void/dist/runtime/routing.mjs`, `createAssetFallback`); en
     producción la respuesta es el 404 en JSON. La ruta responde 404 como pide el
     contrato ("Ese trabajador no pertenece a este local") y la prueba de API fija lo que
     no puede pasar en ningún caso: que la respuesta incluya datos de otra sede.
  10. **Las marcas se leen exactamente dentro del período.** Por eso la anomalía
      `FUERA_DE_PERIODO` no aparece en la API (sí en la función pura, con sus tests): una
      marca de la semana anterior no es una anomalía del cálculo de esta semana.
  11. **Límites de lectura.** 1000 marcas y 500 turnos por persona y período: con más,
      el cálculo se recorta en silencio (queda registrado como riesgo de la API).
  12. **El detalle por día no reparte regular y extra.** El corte de extras es semanal,
      no diario: el día muestra lo trabajado y la colación, y el reparto regular/extra
      vive en los totales de la semana.
  13. **`overtime_percent` se lee pero no se aplica.** El contrato de `computeHours` no
      tiene campo de dinero: el porcentaje sirve para la remuneración, que es de otra
      tarjeta. El valor sale de `venue_policies` sin modificarlo.
  14. **Los valores por defecto de `venue_policies` no se tocan**: se leen tal cual y,
      si la fila no existiera, se usarían los de la tabla de la tarjeta (5, 30, 300,
      2700, 50, 1).
  15. **Archivos compartidos con otras tarjetas.** `src/lib/api.ts` y
      `src/app/AppShell.tsx` también los tocan la 04 y la 06: al integrar pueden
      aparecer conflictos en la navegación (secciones nuevas) y en el cliente.
  16. **Las pruebas de API no corren en `vp test`**: como en las tarjetas 03, 05 y 06,
      el runtime de Workers no se puede cargar en Vitest, así que viven en
      `tests/api/hours.http.mjs` y se corren con `node --test` con el servidor de
      desarrollo en el puerto 5107. La CI solo corre las pruebas unitarias.
  17. **`docs/SESSION_HANDOFF.md` no se tocó**: lo actualiza el coordinador al integrar
      (las tarjetas paralelas lo comparten).
  18. **Sin push, merge ni deploy.** La rama `feat/07-horas-extras` queda lista para
      que el coordinador la revise e integre.
  19. **Modelo:** se usó el modelo en curso de la sesión (MiniMax M3.1 Flash Free de
      OpenCode) todo el tiempo; no hubo cambio de modelo ni uso de Codex.
