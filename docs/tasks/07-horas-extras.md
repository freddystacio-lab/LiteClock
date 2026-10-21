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

- SHA final:
- Archivos tocados:
- Comandos ejecutados y resultado:
- Riesgos, dudas y decisiones pendientes:
