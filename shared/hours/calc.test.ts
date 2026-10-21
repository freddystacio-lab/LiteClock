import { describe, expect, it } from "vitest";
import {
  computeHours,
  DEFAULT_HOURS_POLICY,
  type HoursPolicy,
  type MarkLike,
  type ShiftLike,
} from "./calc";

/**
 * Fixtures de la tabla de casos de la tarjeta 07.
 *
 * America/Santiago está en UTC-3 en noviembre de 2026, así que las 09:00 de la sede
 * son las 12:00 UTC. La semana de referencia es la del lunes 2 al domingo 8 de
 * noviembre de 2026.
 */
const TZ = "America/Santiago";

/** Epoch de una hora de pared de la sede (UTC-3 en noviembre de 2026). */
const at = (day: number, hour: number, minute = 0) => Date.UTC(2026, 10, day, hour + 3, minute);

const WEEK_FROM = at(2, 0, 0);
const WEEK_TO = at(9, 0, 0);

/** Lunes 2 de noviembre. */
const LUN = {
  ocho: at(2, 8, 0),
  ochoCincuenta: at(2, 8, 50),
  ochoCincuentaYUno: at(2, 8, 51),
  nueve: at(2, 9, 0),
  nueveDos: at(2, 9, 2),
  nueveCinco: at(2, 9, 5),
  trece: at(2, 13, 0),
  treceCincuentaYNueve: at(2, 13, 59),
  diecisiete: at(2, 17, 0),
  diecisieteCincuenta: at(2, 17, 50),
  diecisieteCincuentaYSiete: at(2, 17, 57),
  dieciocho: at(2, 18, 0),
};

const STAFF = "dev-staff-trabajador";
const VENUE = "venue-centro";

const mark = (
  kind: "entry" | "exit",
  markedAt: number,
  staffId = STAFF,
  venueId = VENUE,
): MarkLike => ({ kind, markedAt, staffId, venueId });

const shift = (startsAt: number, endsAt: number, staffId = STAFF, venueId = VENUE): ShiftLike => ({
  startsAt,
  endsAt,
  staffId,
  venueId,
});

const policy = (overrides: Partial<HoursPolicy> = {}): HoursPolicy => ({
  ...DEFAULT_HOURS_POLICY,
  ...overrides,
});

const base = {
  policy: policy(),
  timezone: TZ,
  from: WEEK_FROM,
  to: WEEK_TO,
};

describe("motor de horas y extras: tabla de casos de la tarjeta 07", () => {
  it("caso 1 · jornada completa: 9 h menos 30 min de colación son 510 min", () => {
    const result = computeHours({
      ...base,
      marks: [mark("entry", LUN.nueveDos), mark("exit", LUN.dieciocho)],
      shifts: [shift(LUN.nueve, LUN.dieciocho)],
    });

    expect(result.workedMinutes).toBe(510);
    expect(result.breakMinutes).toBe(30);
    expect(result.regularMinutes).toBe(510);
    expect(result.overtimeMinutes).toBe(0);
    expect(result.sessions).toHaveLength(1);
    expect(result.anomalies).toEqual([]);
  });

  it("caso 2 · turno corto: 240 min y sin colación", () => {
    const result = computeHours({
      ...base,
      marks: [mark("entry", LUN.nueve), mark("exit", LUN.trece)],
      shifts: [shift(LUN.nueve, LUN.trece)],
    });

    expect(result.workedMinutes).toBe(240);
    expect(result.breakMinutes).toBe(0);
    expect(result.sessions).toHaveLength(1);
  });

  it("caso 3 · entrada anticipada: 540 min menos 10 de exceso son 530, sin colación", () => {
    const result = computeHours({
      ...base,
      marks: [mark("entry", LUN.ochoCincuenta), mark("exit", LUN.dieciocho)],
      shifts: [shift(LUN.nueve, LUN.dieciocho)],
    });

    expect(result.workedMinutes).toBe(530);
    expect(result.breakMinutes).toBe(0);
  });

  it("caso 4 · salida anticipada: la jornada real son 530 min y el resultado 520", () => {
    // La fila 4 de la tabla dice "470 min menos 10 = 460", pero con sus propias
    // entradas (turno 09:00–18:00, entrada 09:00, salida 17:50) la jornada real va de
    // 09:00 a 17:50, o sea 530 min: el turno menos los 10 min de salida anticipada dan
    // 520. El 460 de la tabla corresponde a una jornada de 7 h 50 min (09:00–16:50),
    // que se fija en el caso siguiente.
    const result = computeHours({
      ...base,
      marks: [mark("entry", LUN.nueve), mark("exit", LUN.diecisieteCincuenta)],
      shifts: [shift(LUN.nueve, LUN.dieciocho)],
    });

    expect(result.workedMinutes).toBe(520);
    expect(result.breakMinutes).toBe(0);
    expect(result.sessions).toHaveLength(1);
    expect(result.sessions[0]?.workedMinutes).toBe(520);
  });

  it("caso 4 (variante de la tabla) · 7 h 50 min con 10 min de salida anticipada: 460", () => {
    // Mismo desvío de 10 min que la fila 4, con la jornada que la tabla describe:
    // 470 min de marca real menos 10 min de salida anticipada.
    const result = computeHours({
      ...base,
      marks: [mark("entry", at(2, 9, 0)), mark("exit", at(2, 16, 50))],
      shifts: [shift(at(2, 9, 0), at(2, 17, 0))],
    });

    expect(result.workedMinutes).toBe(460);
    expect(result.breakMinutes).toBe(0);
  });

  it("caso 5 · sin turno planificado: 480 min menos 30 de colación son 450", () => {
    const result = computeHours({
      ...base,
      marks: [mark("entry", LUN.nueve), mark("exit", LUN.diecisiete)],
      shifts: [],
    });

    expect(result.workedMinutes).toBe(450);
    expect(result.breakMinutes).toBe(30);
  });

  it("caso 6 · extras: 6 días de 9 h dan 3060 min, 2700 regulares y 360 de extra", () => {
    const marks: MarkLike[] = [];
    const shifts: ShiftLike[] = [];
    for (let day = 2; day <= 7; day += 1) {
      const start = at(day, 9, 0);
      const end = at(day, 18, 0);
      marks.push(mark("entry", start), mark("exit", end));
      shifts.push(shift(start, end));
    }

    const result = computeHours({ ...base, marks, shifts });

    expect(result.workedMinutes).toBe(3060);
    expect(result.breakMinutes).toBe(180);
    expect(result.regularMinutes).toBe(2700);
    expect(result.overtimeMinutes).toBe(360);
    expect(result.sessions).toHaveLength(6);
  });

  it("caso 7 · sin salida: la sesión queda abierta y no cuenta horas", () => {
    const result = computeHours({
      ...base,
      marks: [mark("entry", LUN.nueve)],
      shifts: [shift(LUN.nueve, LUN.dieciocho)],
    });

    expect(result.workedMinutes).toBe(0);
    expect(result.sessions).toEqual([]);
    expect(result.anomalies.map((anomaly) => anomaly.kind)).toContain("SIN_SALIDA");
  });

  it("caso 8 · entrada duplicada: la segunda entrada se ignora", () => {
    const result = computeHours({
      ...base,
      marks: [
        mark("entry", LUN.nueve),
        mark("entry", LUN.nueveCinco),
        mark("exit", LUN.diecisieteCincuenta),
      ],
      shifts: [shift(LUN.nueve, LUN.dieciocho)],
    });

    expect(result.anomalies.map((anomaly) => anomaly.kind)).toContain("ENTRADA_DUPLICADA");
    expect(result.sessions).toHaveLength(1);
    expect(result.sessions[0]?.start).toBe(LUN.nueve);
    expect(result.sessions[0]?.end).toBe(LUN.diecisieteCincuenta);
    expect(result.workedMinutes).toBe(520);
  });
});

describe("motor de horas y extras: reglas del contrato", () => {
  it("la salida sin entrada es una anomalía y no cuenta para el total", () => {
    const result = computeHours({
      ...base,
      marks: [mark("exit", LUN.dieciocho)],
      shifts: [],
    });

    expect(result.workedMinutes).toBe(0);
    expect(result.anomalies.map((anomaly) => anomaly.kind)).toEqual(["SALIDA_SIN_ENTRADA"]);
  });

  it("una marca fuera del período no cuenta para el total y se reporta", () => {
    const result = computeHours({
      ...base,
      marks: [mark("entry", WEEK_FROM - 60_000), mark("entry", LUN.nueve), mark("exit", LUN.trece)],
      shifts: [],
    });

    expect(result.anomalies.map((anomaly) => anomaly.kind)).toEqual(["FUERA_DE_PERIODO"]);
    expect(result.workedMinutes).toBe(240);
  });

  it("la colación no se descuenta si la sesión no supera el umbral", () => {
    const result = computeHours({
      ...base,
      marks: [mark("entry", LUN.nueve), mark("exit", LUN.treceCincuentaYNueve)],
      shifts: [],
    });

    expect(result.workedMinutes).toBe(299);
    expect(result.breakMinutes).toBe(0);
  });

  it("la colación se descuenta una sola vez por sesión", () => {
    const result = computeHours({
      ...base,
      marks: [mark("entry", LUN.nueve), mark("exit", LUN.dieciocho)],
      shifts: [],
    });

    expect(result.breakMinutes).toBe(30);
    expect(result.workedMinutes).toBe(510);
  });

  it("cada sesión se redondea hacia arriba a los minutos de la política", () => {
    const result = computeHours({
      ...base,
      policy: policy({ roundToMinutes: 15 }),
      marks: [mark("entry", LUN.nueve), mark("exit", at(2, 9, 7))],
      shifts: [],
    });

    expect(result.workedMinutes).toBe(15);
  });

  it("la tolerancia protege una entrada o salida casi a tiempo", () => {
    const result = computeHours({
      ...base,
      marks: [mark("entry", LUN.nueve), mark("exit", LUN.diecisieteCincuentaYSiete)],
      shifts: [shift(LUN.nueve, LUN.dieciocho)],
    });

    // 3 min antes de la salida: dentro de la tolerancia, no se descuenta nada.
    expect(result.workedMinutes).toBe(510);
    expect(result.breakMinutes).toBe(30);
  });

  it("el exceso de entrada se descuenta cuando supera la tolerancia", () => {
    const result = computeHours({
      ...base,
      marks: [mark("entry", LUN.ochoCincuentaYUno), mark("exit", LUN.dieciocho)],
      shifts: [shift(LUN.nueve, LUN.dieciocho)],
    });

    // 9 min antes del turno: el exceso completo se descuenta.
    expect(result.workedMinutes).toBe(531);
    expect(result.breakMinutes).toBe(0);
  });

  it("las marcas de otra sede se ignoran: no se emparejan con los turnos de esta sede", () => {
    const result = computeHours({
      ...base,
      marks: [
        mark("entry", LUN.nueve, STAFF, "venue-norte"),
        mark("exit", LUN.dieciocho, STAFF, "venue-norte"),
      ],
      shifts: [shift(LUN.nueve, LUN.dieciocho)],
    });

    // El turno es de la sede Centro y la marca de la sede Norte: al no haber turno en
    // esa sede, sus marcas no cuentan.
    expect(result.workedMinutes).toBe(0);
    expect(result.sessions).toEqual([]);
  });
});

describe("motor de horas y extras: semanas y zona horaria", () => {
  it("cada semana tiene su propio umbral de extras", () => {
    const result = computeHours({
      ...base,
      policy: policy({ weeklyOvertimeMinutes: 500 }),
      from: Date.UTC(2026, 9, 26, 3, 0),
      to: WEEK_TO,
      marks: [
        // Semana del 26 de octubre: 510 min.
        mark("entry", Date.UTC(2026, 9, 26, 12, 0)),
        mark("exit", Date.UTC(2026, 9, 26, 21, 0)),
        // Semana del 2 de noviembre: otros 510 min.
        mark("entry", LUN.nueve),
        mark("exit", LUN.dieciocho),
      ],
      shifts: [],
    });

    // Cada semana pasa de 500 min por su cuenta: 10 min de extra en cada una.
    expect(result.workedMinutes).toBe(1020);
    expect(result.overtimeMinutes).toBe(20);
    expect(result.regularMinutes).toBe(1000);
  });

  it("el extra se calcula solo con lo que pasa del umbral de la semana", () => {
    const result = computeHours({
      ...base,
      marks: [
        mark("entry", LUN.nueve),
        mark("exit", LUN.dieciocho),
        mark("entry", at(3, 9, 0)),
        mark("exit", at(3, 18, 0)),
      ],
      shifts: [],
    });

    // 510 + 510 = 1020 min: por debajo de 2700 no hay extra.
    expect(result.workedMinutes).toBe(1020);
    expect(result.overtimeMinutes).toBe(0);
  });

  it("una jornada que cruza la medianoche cuenta en la semana en que empieza", () => {
    // Domingo 8 de noviembre, 23:00 → lunes 9 de noviembre, 01:00 (zona de la sede).
    const domingo23 = at(8, 23, 0);
    const lunes01 = at(9, 1, 0);
    const result = computeHours({
      ...base,
      from: WEEK_FROM,
      to: at(16, 0, 0),
      marks: [mark("entry", domingo23), mark("exit", lunes01)],
      shifts: [],
    });

    expect(result.workedMinutes).toBe(120);
    expect(result.sessions).toHaveLength(1);
    expect(result.sessions[0]?.start).toBe(domingo23);
    expect(result.sessions[0]?.end).toBe(lunes01);
  });

  it("la semana se cuenta de lunes a domingo en la zona de la sede", () => {
    // Domingo 8 de noviembre de 2026 es el último día de la semana del lunes 2.
    const result = computeHours({
      ...base,
      marks: [mark("entry", at(8, 10, 0)), mark("exit", at(8, 19, 0))],
      shifts: [],
    });

    expect(result.workedMinutes).toBe(510);
    expect(result.anomalies).toEqual([]);
  });
});
