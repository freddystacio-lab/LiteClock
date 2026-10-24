/**
 * Bloques del resumen de reportes (tarjeta 09).
 *
 * Toda cifra sale del motor de horas (`computeHours`, tarjeta 07): aquí solo se
 * agrupan sus resultados por persona y por día, sin repetir ningún cálculo.
 *
 * El único dato que el motor no trae por día es el extra: lo corta por semana y por
 * persona. Para el detalle por día se reparte ese mismo corte de forma secuencial: se
 * recorren las jornadas ordenadas por inicio y, dentro de cada semana de la sede, la
 * parte que pasa `weeklyOvertimeMinutes` es extra. Con ese reparto la suma por días
 * da exactamente el total de extras que fija el motor de la semana (invariante con
 * tests).
 */
import type { HoursAnomaly, HoursSession, HoursSummary } from "../hours/calc";
import { venueDayKey } from "../shifts/timezone";
import { startOfVenueWeek } from "../shifts/week";
import type { ReportDayRow, ReportStaffRow, ReportTotals } from "./contracts";

/** Persona con el resultado del motor para el período pedido. */
export type ReportPersonBlock = {
  staffId: string;
  fullName: string;
  employeeCode: string;
  /** Resumen de `computeHours` para las marcas del período (personas separadas). */
  summary: HoursSummary;
};

/** Carga de horas por día: lo trabajado y lo extra atribuido a cada día de la sede. */
type DayLoads = {
  worked: Map<string, number>;
  overtime: Map<string, number>;
};

/**
 * Reparto secuencial del extra dentro de cada semana (lunes a domingo, en la zona de
 * la sede). Devuelve lo trabajado y lo extra por día; el agregado semanal del extra da
 * la misma cifra que fija el motor (`max(0, semana - weeklyOvertimeMinutes)`).
 */
function distributeOvertimeToDays(
  sessions: readonly HoursSession[],
  timezone: string,
  weeklyOvertimeMinutes: number,
): DayLoads {
  const sorted = [...sessions].sort((left, right) => left.start - right.start);
  const weekUsed = new Map<number, number>();
  const worked = new Map<string, number>();
  const overtime = new Map<string, number>();
  for (const session of sorted) {
    if (!(session.workedMinutes > 0)) continue;
    const day = venueDayKey(session.start, timezone);
    const week = startOfVenueWeek(session.start, timezone);
    const used = weekUsed.get(week) ?? 0;
    const capacity = Math.max(0, weeklyOvertimeMinutes - used);
    const regularPart = Math.min(session.workedMinutes, capacity);
    worked.set(day, (worked.get(day) ?? 0) + session.workedMinutes);
    overtime.set(day, (overtime.get(day) ?? 0) + session.workedMinutes - regularPart);
    weekUsed.set(week, used + session.workedMinutes);
  }
  return { worked, overtime };
}

/** Días con jornadas cerradas y minutos trabajados mayores que cero. */
function workedDayCount(loads: DayLoads): number {
  let count = 0;
  for (const minutes of loads.worked.values()) {
    if (minutes > 0) count += 1;
  }
  return count;
}

/** Bloques del resumen: totales, filas por persona y filas por día, agregadas. */
export function buildReportBlock(
  timezone: string,
  weeklyOvertimeMinutes: number,
  people: readonly ReportPersonBlock[],
): { totals: ReportTotals; byStaff: ReportStaffRow[]; byDay: ReportDayRow[] } {
  const totals: ReportTotals = {
    workedMinutes: 0,
    regularMinutes: 0,
    overtimeMinutes: 0,
    anomalies: 0,
  };
  const byStaff: ReportStaffRow[] = [];
  const dayTotals = new Map<string, ReportDayRow>();

  for (const person of people) {
    const { summary } = person;
    const loads = distributeOvertimeToDays(summary.sessions, timezone, weeklyOvertimeMinutes);
    totals.workedMinutes += summary.workedMinutes;
    totals.regularMinutes += summary.regularMinutes;
    totals.overtimeMinutes += summary.overtimeMinutes;
    totals.anomalies += summary.anomalies.length;
    byStaff.push({
      staffId: person.staffId,
      fullName: person.fullName,
      employeeCode: person.employeeCode,
      workedMinutes: summary.workedMinutes,
      regularMinutes: summary.regularMinutes,
      overtimeMinutes: summary.overtimeMinutes,
      anomalies: summary.anomalies.length,
      days: workedDayCount(loads),
    });
    for (const [day, workedMinutes] of loads.worked) {
      const row = dayTotals.get(day) ?? { day, workedMinutes: 0, overtimeMinutes: 0 };
      row.workedMinutes += workedMinutes;
      row.overtimeMinutes += loads.overtime.get(day) ?? 0;
      dayTotals.set(day, row);
    }
  }

  byStaff.sort(
    (left, right) =>
      compareText(left.fullName, right.fullName) || compareText(left.staffId, right.staffId),
  );

  return { totals, byStaff, byDay: [...dayTotals.values()].sort(sortByDay) };
}

/** Una fila del CSV de horas: persona y día, con las cifras del resumen. */
export type PersonDayRow = {
  staffId: string;
  fullName: string;
  employeeCode: string;
  day: string;
  workedMinutes: number;
  regularMinutes: number;
  overtimeMinutes: number;
  anomalies: number;
};

/** Día al que apunta una anomalía según su detalle (`YYYY-MM-DD`), si el texto lo dice. */
export function anomalyDay(anomaly: HoursAnomaly): string | null {
  const match = /\d{4}-\d{2}-\d{2}/.exec(anomaly.detail);
  return match ? match[0] : null;
}

/**
 * Filas del CSV de horas: una por persona y día con actividad (jornadas cerradas con
 * minutos mayores que cero) o con anomalías del período atribuidas a ese día. Las
 * anomalías `FUERA_DE_PERIODO` apuntan por definición a días fuera del período, así
 * que no generan filas.
 */
export function buildPersonDayRows(
  timezone: string,
  weeklyOvertimeMinutes: number,
  people: readonly ReportPersonBlock[],
): PersonDayRow[] {
  const rows: PersonDayRow[] = [];
  for (const person of people) {
    const { summary } = person;
    const loads = distributeOvertimeToDays(summary.sessions, timezone, weeklyOvertimeMinutes);
    const anomaliesByDay = new Map<string, number>();
    for (const anomaly of summary.anomalies) {
      // Fuera del período es, por definición, un día que no entra en el informe: el
      // motor tampoco la cuenta para el total.
      if (anomaly.kind === "FUERA_DE_PERIODO") continue;
      const day = anomalyDay(anomaly);
      if (!day) continue;
      anomaliesByDay.set(day, (anomaliesByDay.get(day) ?? 0) + 1);
    }
    const days = new Set<string>([...loads.worked.keys(), ...anomaliesByDay.keys()]);
    for (const day of days) {
      const workedMinutes = loads.worked.get(day) ?? 0;
      const overtimeMinutes = loads.overtime.get(day) ?? 0;
      rows.push({
        staffId: person.staffId,
        fullName: person.fullName,
        employeeCode: person.employeeCode,
        day,
        workedMinutes,
        regularMinutes: workedMinutes - overtimeMinutes,
        overtimeMinutes,
        anomalies: anomaliesByDay.get(day) ?? 0,
      });
    }
  }
  return rows.sort(
    (left, right) =>
      compareText(left.fullName, right.fullName) ||
      compareText(left.day, right.day) ||
      compareText(left.staffId, right.staffId),
  );
}

function sortByDay(left: ReportDayRow, right: ReportDayRow): number {
  return compareText(left.day, right.day);
}

/** Orden por texto: puntos de código, igual que el `ORDER BY` de la base. */
function compareText(left: string, right: string): number {
  if (left === right) return 0;
  return left < right ? -1 : 1;
}
