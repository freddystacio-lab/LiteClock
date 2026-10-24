/**
 * Pruebas de los bloques del resumen de reportes (tarjeta 09).
 *
 * Invariantes que fija:
 * 1. Las cifras agregadas salen del resumen del motor de la tarjeta 07 (`computeHours`
 *    tal cual): aquí no se recalcula nada.
 * 2. La suma por días conserva los totales (trabajadas y extras).
 * 3. El reparto secuencial del extra da, por semana, exactamente la cifra que fija el
 *    motor (`max(0, semana - weeklyOvertimeMinutes)`), también dentro de la semana.
 * 4. Las filas de persona-día del CSV parten del mismo reparto y de las anomalías del
 *    motor, sin incluir lo que quedó fuera del período.
 */
import { describe, expect, it } from "vitest";
import {
  DEFAULT_HOURS_POLICY,
  computeHours,
  type HoursAnomaly,
  type HoursSession,
  type HoursSummary,
  type MarkLike,
  type ShiftLike,
} from "../hours/calc";
import { venueEpoch } from "../shifts/timezone";
import { buildPersonDayRows, buildReportBlock } from "./summary";

const SANTIAGO = "America/Santiago";
const MONTH = 10; // octubre de 2026

/* ------------------------------------------------------------------ *
 * Ayudas: marcas, turnos y sesiones sintéticas en hora de Santiago
 * ------------------------------------------------------------------ */

function mark(
  staffId: string,
  kind: MarkLike["kind"],
  day: number,
  clock: [number, number],
): MarkLike {
  return {
    markedAt: venueEpoch(2026, MONTH, day, clock[0], clock[1], SANTIAGO),
    kind,
    staffId,
    venueId: "venue-x",
  };
}

function shift(
  staffId: string,
  day: number,
  from: [number, number],
  to: [number, number],
): ShiftLike {
  return {
    startsAt: venueEpoch(2026, MONTH, day, from[0], from[1], SANTIAGO),
    endsAt: venueEpoch(2026, MONTH, day, to[0], to[1], SANTIAGO),
    staffId,
    venueId: "venue-x",
  };
}

/** Jornada cerrada del motor: marca a la hora de inicio y salida a la hora de fin. */
function engineSummaryForSessions(
  staffId: string,
  specs: { day: number; from: [number, number]; to: [number, number] }[],
  policy = DEFAULT_HOURS_POLICY,
): HoursSummary {
  const marks: MarkLike[] = specs.flatMap((spec) => [
    mark(staffId, "entry", spec.day, spec.from),
    mark(staffId, "exit", spec.day, spec.to),
  ]);
  const shifts: ShiftLike[] = specs.map((spec) => shift(staffId, spec.day, spec.from, spec.to));
  return computeHours({
    marks,
    shifts,
    policy,
    timezone: SANTIAGO,
    from: 0,
    to: Number.MAX_SAFE_INTEGER,
  });
}

function person(staffId: string, summary: HoursSummary) {
  return {
    staffId,
    fullName: `Persona ${staffId}`,
    employeeCode: `EMP-${staffId}`,
    summary,
  };
}

function syntheticSession(day: number, workedMinutes: number): HoursSession {
  const start = venueEpoch(2026, MONTH, day, 9, 0, SANTIAGO);
  return {
    start,
    end: start + workedMinutes * 60_000,
    workedMinutes,
    breakMinutes: 0,
  };
}

function anomaly(kind: HoursAnomaly["kind"], detail: string): HoursAnomaly {
  return { kind, detail };
}

/* ------------------------------------------------------------------ *
 * El resumen y el motor de la 07: mismo dato, misma función
 * ------------------------------------------------------------------ */

describe("buildReportBlock con el motor de la tarjeta 07", () => {
  it("conserva exactamente los totales del motor y mapea las sesiones por día", () => {
    const summary = engineSummaryForSessions("s1", [
      { day: 19, from: [9, 0], to: [18, 0] },
      { day: 20, from: [9, 0], to: [18, 0] },
    ]);
    expect(summary.workedMinutes).toBe(1020);

    const block = buildReportBlock(SANTIAGO, DEFAULT_HOURS_POLICY.weeklyOvertimeMinutes, [
      person("s1", summary),
    ]);

    expect(block.totals).toEqual({
      workedMinutes: summary.workedMinutes,
      regularMinutes: summary.regularMinutes,
      overtimeMinutes: summary.overtimeMinutes,
      anomalies: summary.anomalies.length,
    });
    expect(block.byStaff).toEqual([
      {
        staffId: "s1",
        fullName: "Persona s1",
        employeeCode: "EMP-s1",
        workedMinutes: 1020,
        regularMinutes: 1020,
        overtimeMinutes: 0,
        anomalies: 0,
        days: 2,
      },
    ]);
    expect(block.byDay).toEqual([
      { day: "2026-10-19", workedMinutes: 510, overtimeMinutes: 0 },
      { day: "2026-10-20", workedMinutes: 510, overtimeMinutes: 0 },
    ]);
  });

  it("agrega varias personas por día y las lista por nombre", () => {
    const ana = engineSummaryForSessions("ana", [{ day: 21, from: [9, 0], to: [18, 0] }]);
    const bo = engineSummaryForSessions("bo", [
      { day: 21, from: [9, 0], to: [18, 0] },
      { day: 22, from: [9, 0], to: [18, 0] },
    ]);
    const sinActividad = person("cero", {
      workedMinutes: 0,
      regularMinutes: 0,
      overtimeMinutes: 0,
      breakMinutes: 0,
      sessions: [],
      anomalies: [],
    });

    const block = buildReportBlock(
      SANTIAGO,
      DEFAULT_HOURS_POLICY.weeklyOvertimeMinutes,
      // El orden de entrada no decide el orden final: `remix` baraja primero.
      [person("bo", bo), sinActividad, person("ana", ana)].reverse(),
    );

    expect(block.byStaff.map((row) => row.fullName)).toEqual([
      "Persona ana",
      "Persona bo",
      "Persona cero",
    ]);
    expect(block.byStaff[2]).toMatchObject({ workedMinutes: 0, days: 0 });
    // El 21 agregó a las dos personas; el 22 solo a Bo.
    expect(block.byDay).toEqual([
      { day: "2026-10-21", workedMinutes: 1020, overtimeMinutes: 0 },
      { day: "2026-10-22", workedMinutes: 510, overtimeMinutes: 0 },
    ]);
    expect(block.totals.workedMinutes).toBe(1530);
    expect(block.totals.anomalies).toBe(0);
  });

  it("reparte los extras por semana igual que el motor, también dentro de la semana", () => {
    // Política de ejemplo: el extra empieza a las 960 min (16 h) semanales. Tres
    // jornadas de 510 min (8 h 30) suman 1530: 570 de extra según el motor.
    const policy = { ...DEFAULT_HOURS_POLICY, weeklyOvertimeMinutes: 960 };
    const summary = engineSummaryForSessions(
      "s1",
      [
        { day: 19, from: [9, 0], to: [18, 0] },
        { day: 20, from: [9, 0], to: [18, 0] },
        { day: 21, from: [9, 0], to: [18, 0] },
      ],
      policy,
    );
    expect(summary.overtimeMinutes).toBe(570);

    const block = buildReportBlock(SANTIAGO, policy.weeklyOvertimeMinutes, [person("s1", summary)]);

    // Conservación: los días suman lo mismo que los totales, y el extra diario suma el
    // extra de la semana del motor, acentado en la jornada donde se cruza el corte.
    const dayWorked = block.byDay.reduce((total, row) => total + row.workedMinutes, 0);
    const dayOvertime = block.byDay.reduce((total, row) => total + row.overtimeMinutes, 0);
    expect(dayWorked).toBe(summary.workedMinutes);
    expect(dayOvertime).toBe(summary.overtimeMinutes);
    expect(block.byDay).toEqual([
      { day: "2026-10-19", workedMinutes: 510, overtimeMinutes: 0 },
      { day: "2026-10-20", workedMinutes: 510, overtimeMinutes: 60 },
      { day: "2026-10-21", workedMinutes: 510, overtimeMinutes: 510 },
    ]);
    expect(block.byStaff[0]).toMatchObject({
      overtimeMinutes: 570,
      regularMinutes: 960,
      days: 3,
    });
  });
});

/* ------------------------------------------------------------------ *
 * Reparto secuencial con sesiones sintéticas: el corte puede cruzarse
 * dentro de una jornada y entre semanas.
 * ------------------------------------------------------------------ */

describe("buildReportBlock con sesiones inventadas", () => {
  it("el extra de la semana sale igual aunque no toque un borde de jornada", () => {
    const summary: HoursSummary = {
      workedMinutes: 180,
      regularMinutes: 140,
      overtimeMinutes: 40,
      breakMinutes: 0,
      sessions: [
        syntheticSession(20, 60), // segunda de la semana: cruza el corte en 40 min
        syntheticSession(19, 80), // primera: sin recorte
        syntheticSession(26, 40), // semana siguiente: vuelve la cuenta a cero
      ],
      anomalies: [],
    };

    const block = buildReportBlock(SANTIAGO, 100, [person("s1", summary)]);

    expect(block.byDay).toEqual([
      { day: "2026-10-19", workedMinutes: 80, overtimeMinutes: 0 },
      { day: "2026-10-20", workedMinutes: 60, overtimeMinutes: 40 },
      { day: "2026-10-26", workedMinutes: 40, overtimeMinutes: 0 },
    ]);
    expect(block.byStaff[0]).toMatchObject({
      workedMinutes: 180,
      regularMinutes: 140,
      overtimeMinutes: 40,
      days: 3,
    });
  });
});

/* ------------------------------------------------------------------ *
 * Filas de persona-día del CSV (kind=hours)
 * ------------------------------------------------------------------ */

describe("buildPersonDayRows", () => {
  it("incluye los días con jornadas y los días con anomalías del período", () => {
    const summary: HoursSummary = {
      workedMinutes: 300,
      regularMinutes: 300,
      overtimeMinutes: 0,
      breakMinutes: 0,
      sessions: [syntheticSession(21, 300)],
      anomalies: [
        anomaly(
          "SIN_SALIDA",
          "Entrada de las 2026-10-19 09:00 (s1) sin salida en el período: la sesión queda abierta y no cuenta horas.",
        ),
        anomaly(
          "ENTRADA_DUPLICADA",
          "Segunda entrada a las 2026-10-20 10:00 (s1): se ignora y la sesión sigue abierta.",
        ),
      ],
    };

    const rows = buildPersonDayRows(SANTIAGO, DEFAULT_HOURS_POLICY.weeklyOvertimeMinutes, [
      person("s1", summary),
    ]);

    // Orden por día, con el día de la sesión y los dos días anomalos.
    expect(rows).toEqual([
      {
        staffId: "s1",
        fullName: "Persona s1",
        employeeCode: "EMP-s1",
        day: "2026-10-19",
        workedMinutes: 0,
        regularMinutes: 0,
        overtimeMinutes: 0,
        anomalies: 1,
      },
      {
        staffId: "s1",
        fullName: "Persona s1",
        employeeCode: "EMP-s1",
        day: "2026-10-20",
        workedMinutes: 0,
        regularMinutes: 0,
        overtimeMinutes: 0,
        anomalies: 1,
      },
      {
        staffId: "s1",
        fullName: "Persona s1",
        employeeCode: "EMP-s1",
        day: "2026-10-21",
        workedMinutes: 300,
        regularMinutes: 300,
        overtimeMinutes: 0,
        anomalies: 0,
      },
    ]);
  });

  it("no genera filas para anomalías fuera del período", () => {
    const summary: HoursSummary = {
      workedMinutes: 0,
      regularMinutes: 0,
      overtimeMinutes: 0,
      breakMinutes: 0,
      sessions: [],
      anomalies: [
        anomaly(
          "FUERA_DE_PERIODO",
          "Marca de 2026-10-12 09:00 (s1) queda fuera del período pedido y no cuenta para el total.",
        ),
      ],
    };

    const rows = buildPersonDayRows(SANTIAGO, DEFAULT_HOURS_POLICY.weeklyOvertimeMinutes, [
      person("s1", summary),
    ]);
    expect(rows).toEqual([]);
  });

  it("extrae el día del detalle real que produce el motor", () => {
    // Entrada duplicada el mismo día: el motor la marca como anomalía y el detalle
    // empieza con la fecha de la segunda entrada.
    const marks: MarkLike[] = [
      mark("s3", "entry", 19, [9, 2]),
      mark("s3", "entry", 19, [15, 0]),
      mark("s3", "exit", 19, [18, 5]),
    ];
    const withAnomaly = computeHours({
      marks,
      shifts: [shift("s3", 19, [9, 0], [18, 0])],
      policy: DEFAULT_HOURS_POLICY,
      timezone: SANTIAGO,
      from: 0,
      to: Number.MAX_SAFE_INTEGER,
    });
    expect(withAnomaly.anomalies.length).toBe(1);
    expect(withAnomaly.anomalies[0]?.kind).toBe("ENTRADA_DUPLICADA");

    const rows = buildPersonDayRows(SANTIAGO, DEFAULT_HOURS_POLICY.weeklyOvertimeMinutes, [
      person("s3", withAnomaly),
    ]);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ day: "2026-10-19", anomalies: 1, workedMinutes: 510 });
  });
});
