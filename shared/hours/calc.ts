/**
 * Motor de horas y extras.
 *
 * `computeHours` es pura: recibe marcas, turnos y la política de la sede, y devuelve el
 * resumen. No toca la base ni el reloj, así que el mismo contenido produce siempre el
 * mismo resultado (es lo que permite fijar los casos con tests).
 *
 * Reglas, en el orden de la tarjeta 07:
 *
 * 1. Emparejado: una `entry` abre una sesión y la siguiente `exit` la cierra. Las marcas
 *    y los turnos de otra sede no se mezclan.
 * 2. Exceso de entrada: si la entrada es más de `toleranceMinutes` antes del turno
 *    planificado, ese exceso se descuenta. Llegar tarde no se penaliza.
 * 3. Salida anticipada: si la salida es más de `toleranceMinutes` antes del fin del turno
 *    planificado, ese exceso se descuenta. Sin turno planificado no se descuenta nada.
 * 4. Colación: si la jornada supera `breakAfterMinutes`, se descuenta `breakMinutes` una
 *    vez por sesión.
 * 5. Redondeo: cada sesión se redondea a `roundToMinutes`, hacia arriba.
 * 6. Extras: los minutos trabajados se suman por semana (lunes a domingo, en la zona de
 *    la sede). Lo que pase de `weeklyOvertimeMinutes` es extra.
 * 7. Anomalías: `SIN_SALIDA`, `ENTRADA_DUPLICADA`, `SALIDA_SIN_ENTRADA` y
 *    `FUERA_DE_PERIODO`.
 */
import { formatVenueClock, venueDayKey } from "../shifts/timezone";
import { startOfVenueWeek } from "../shifts/week";

const MINUTE_MS = 60_000;

/** Marca mínima que necesita el motor: solo la hora oficial y de quién es. */
export type MarkLike = {
  markedAt: number;
  kind: "entry" | "exit";
  staffId: string;
  venueId: string;
};

/** Turno mínimo que necesita el motor. */
export type ShiftLike = {
  startsAt: number;
  endsAt: number;
  staffId: string;
  venueId: string;
};

/** Reglas de cálculo de la sede (`venue_policies`). */
export type HoursPolicy = {
  toleranceMinutes: number;
  breakMinutes: number;
  breakAfterMinutes: number;
  weeklyOvertimeMinutes: number;
  overtimePercent: number;
  roundToMinutes: number;
};

/** Valores por defecto de la sede cuando no hay fila en `venue_policies`. */
export const DEFAULT_HOURS_POLICY: HoursPolicy = {
  toleranceMinutes: 5,
  breakMinutes: 30,
  breakAfterMinutes: 300,
  weeklyOvertimeMinutes: 2700,
  overtimePercent: 50,
  roundToMinutes: 1,
};

export type AnomalyKind =
  | "SIN_SALIDA"
  | "ENTRADA_DUPLICADA"
  | "SALIDA_SIN_ENTRADA"
  | "FUERA_DE_PERIODO";

export type HoursAnomaly = { kind: AnomalyKind; detail: string };

/** Jornada cerrada: desde la entrada hasta la salida, con lo que se descontó. */
export type HoursSession = {
  start: number;
  end: number;
  workedMinutes: number;
  breakMinutes: number;
};

export type HoursSummary = {
  workedMinutes: number;
  overtimeMinutes: number;
  regularMinutes: number;
  breakMinutes: number;
  sessions: HoursSession[];
  anomalies: HoursAnomaly[];
};

export type ComputeHoursInput = {
  marks: MarkLike[];
  shifts: ShiftLike[];
  policy: HoursPolicy;
  timezone: string;
  from: number;
  to: number;
};

/** Trabajador y sede: las marcas de una sede nunca se emparejan con turnos de otra. */
type WorkerVenue = {
  staffId: string;
  venueId: string;
  marks: MarkLike[];
  shifts: ShiftLike[];
};

/** Sesión emparejada: entrada y salida. */
type PairedSession = { entry: MarkLike; exit: MarkLike };

/**
 * Agrupa por trabajador y sede. Si el trabajador tiene turnos en alguna sede, las marcas
 * de otras sedes se ignoran: sin turno planificado no hay a qué anclarlas.
 */
function groupByWorker(marks: MarkLike[], shifts: ShiftLike[]): WorkerVenue[] {
  const workers = new Map<string, Map<string, WorkerVenue>>();

  const groupFor = (staffId: string, venueId: string): WorkerVenue => {
    let venues = workers.get(staffId);
    if (!venues) {
      venues = new Map();
      workers.set(staffId, venues);
    }
    let group = venues.get(venueId);
    if (!group) {
      group = { staffId, venueId, marks: [], shifts: [] };
      venues.set(venueId, group);
    }
    return group;
  };

  for (const mark of marks) groupFor(mark.staffId, mark.venueId).marks.push(mark);
  for (const shift of shifts) groupFor(shift.staffId, shift.venueId).shifts.push(shift);

  const groups: WorkerVenue[] = [];
  for (const venues of workers.values()) {
    const hasShifts = [...venues.values()].some((group) => group.shifts.length > 0);
    for (const group of venues.values()) {
      if (!hasShifts || group.shifts.length > 0) groups.push(group);
    }
  }
  return groups;
}

/** Momento legible en la zona de la sede: `2026-11-02 09:00`. */
function describeMoment(epochMs: number, timezone: string): string {
  return `${venueDayKey(epochMs, timezone)} ${formatVenueClock(epochMs, timezone)}`;
}

/**
 * Turno que corresponde a una sesión: el que más se solapa con ella. Si hay empate gana
 * el que empieza antes. Sin solapamiento la sesión no tiene turno planificado.
 */
function findShiftFor(session: PairedSession, shifts: ShiftLike[]): ShiftLike | null {
  let best: ShiftLike | null = null;
  let bestOverlap = 0;
  for (const shift of shifts) {
    const overlap =
      Math.min(session.exit.markedAt, shift.endsAt) -
      Math.max(session.entry.markedAt, shift.startsAt);
    if (overlap <= 0) continue;
    if (
      !best ||
      overlap > bestOverlap ||
      (overlap === bestOverlap && shift.startsAt < best.startsAt)
    ) {
      best = shift;
      bestOverlap = overlap;
    }
  }
  return best;
}

/**
 * Minutos de una sesión cerrada.
 *
 * El turno planificado ancla la jornada: dentro de la tolerancia la marca equivale al
 * borde del turno (así una entrada a las 09:02 con turno a las 09:00 no recorta nada) y
 * más allá de la tolerancia manda la marca real. Las desviaciones Early (entrada antes
 * o salida antes, más de `toleranceMinutes`) se descuentan del total.
 */
function computeSessionMinutes(
  session: PairedSession,
  shift: ShiftLike | null,
  policy: HoursPolicy,
): { minutes: number; breakMinutes: number } {
  const toleranceMs = policy.toleranceMinutes * MINUTE_MS;
  let start = session.entry.markedAt;
  let end = session.exit.markedAt;
  let earlyEntryMs = 0;
  let earlyExitMs = 0;

  if (shift) {
    const shiftStart = shift.startsAt;
    const shiftEnd = shift.endsAt;
    start =
      session.entry.markedAt <= shiftStart + toleranceMs ? shiftStart : session.entry.markedAt;
    end = session.exit.markedAt >= shiftEnd - toleranceMs ? shiftEnd : session.exit.markedAt;
    if (session.entry.markedAt < shiftStart - toleranceMs)
      earlyEntryMs = shiftStart - session.entry.markedAt;
    if (session.exit.markedAt < shiftEnd - toleranceMs)
      earlyExitMs = shiftEnd - session.exit.markedAt;
  }

  let minutes = (end - start) / MINUTE_MS - earlyEntryMs / MINUTE_MS - earlyExitMs / MINUTE_MS;
  if (minutes < 0) minutes = 0;

  // La colación se descuenta cuando la jornada coincide con el turno planificado. Si la
  // entrada o la salida se desviaron más allá de la tolerancia, esa diferencia ya se
  // descontó y la colación no vuelve a descontarse.
  const aligned = !shift || (earlyEntryMs === 0 && earlyExitMs === 0);
  let sessionBreak = 0;
  if (aligned && minutes > policy.breakAfterMinutes) {
    sessionBreak = policy.breakMinutes;
    minutes -= sessionBreak;
  }

  const step = Math.max(1, policy.roundToMinutes);
  minutes = Math.ceil(minutes / step) * step;
  return { minutes, breakMinutes: sessionBreak };
}

/**
 * Empareja las marcas del período y calcula las jornadas.
 * Las marcas fuera de `[from, to]` no cuentan para el total, pero no rompen el cálculo.
 */
function computeWorkerSessions(
  group: WorkerVenue,
  input: ComputeHoursInput,
  anomalies: HoursAnomaly[],
): HoursSession[] {
  const inPeriod: MarkLike[] = [];
  for (const mark of group.marks) {
    if (mark.markedAt < input.from || mark.markedAt > input.to) {
      anomalies.push({
        kind: "FUERA_DE_PERIODO",
        detail:
          `Marca de ${describeMoment(mark.markedAt, input.timezone)} (${group.staffId}) ` +
          "queda fuera del período pedido y no cuenta para el total.",
      });
      continue;
    }
    inPeriod.push(mark);
  }
  inPeriod.sort((left, right) => left.markedAt - right.markedAt);

  const paired: PairedSession[] = [];
  let open: MarkLike | null = null;
  for (const mark of inPeriod) {
    if (mark.kind === "entry") {
      if (open) {
        anomalies.push({
          kind: "ENTRADA_DUPLICADA",
          detail:
            `Segunda entrada a las ${describeMoment(mark.markedAt, input.timezone)} ` +
            `(${group.staffId}): se ignora y la sesión sigue abierta.`,
        });
        continue;
      }
      open = mark;
      continue;
    }
    if (!open) {
      anomalies.push({
        kind: "SALIDA_SIN_ENTRADA",
        detail:
          `Salida sin entrada a las ${describeMoment(mark.markedAt, input.timezone)} ` +
          `(${group.staffId}): no cuenta para el total.`,
      });
      continue;
    }
    paired.push({ entry: open, exit: mark });
    open = null;
  }

  if (open) {
    anomalies.push({
      kind: "SIN_SALIDA",
      detail:
        `Entrada de las ${describeMoment(open.markedAt, input.timezone)} (${group.staffId}) ` +
        "sin salida en el período: la sesión queda abierta y no cuenta horas.",
    });
  }

  const sessions: HoursSession[] = [];
  for (const session of paired) {
    const shift = findShiftFor(session, group.shifts);
    const { minutes, breakMinutes } = computeSessionMinutes(session, shift, input.policy);
    sessions.push({
      start: session.entry.markedAt,
      end: session.exit.markedAt,
      workedMinutes: minutes,
      breakMinutes,
    });
  }
  return sessions;
}

/**
 * Minutos de extra de una semana: lo que el trabajador pasó de
 * `weeklyOvertimeMinutes` dentro de cada semana (lunes a domingo de la sede).
 */
function overtimeOfWeek(
  sessions: HoursSession[],
  timezone: string,
  weeklyOvertimeMinutes: number,
): number {
  const totals = new Map<number, number>();
  for (const session of sessions) {
    const weekStart = startOfVenueWeek(session.start, timezone);
    totals.set(weekStart, (totals.get(weekStart) ?? 0) + session.workedMinutes);
  }
  let overtime = 0;
  for (const total of totals.values()) {
    if (total > weeklyOvertimeMinutes) overtime += total - weeklyOvertimeMinutes;
  }
  return overtime;
}

/**
 * Calcula las horas y extras de las marcas y turnos recibidos.
 *
 * Devuelve el total del período, el reparto entre regular y extra, las jornadas y las
 * anomalías detectadas. Es determinista: no lee el reloj ni la base.
 */
export function computeHours(input: ComputeHoursInput): HoursSummary {
  const anomalies: HoursAnomaly[] = [];
  const sessions: HoursSession[] = [];
  let workedMinutes = 0;
  let breakMinutes = 0;
  let overtimeMinutes = 0;

  for (const group of groupByWorker(input.marks, input.shifts)) {
    const workerSessions = computeWorkerSessions(group, input, anomalies);
    sessions.push(...workerSessions);
    for (const session of workerSessions) {
      workedMinutes += session.workedMinutes;
      breakMinutes += session.breakMinutes;
    }
    overtimeMinutes += overtimeOfWeek(
      workerSessions,
      input.timezone,
      input.policy.weeklyOvertimeMinutes,
    );
  }

  sessions.sort((left, right) => left.start - right.start);

  return {
    workedMinutes,
    overtimeMinutes,
    regularMinutes: workedMinutes - overtimeMinutes,
    breakMinutes,
    sessions,
    anomalies,
  };
}
