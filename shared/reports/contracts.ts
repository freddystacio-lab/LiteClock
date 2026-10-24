/**
 * Contrato de los reportes (tarjeta 09): qué devuelve la API y qué exporta el CSV.
 *
 * Los tipos son compartidos entre el servidor (`routes/api/reports/**`) y el navegador
 * (`src/lib/api.ts`). No dependen del runtime de Workers: se pueden importar en el
 * navegador y en Vitest.
 */

/** Tipo de exportación CSV: una fila por marca o una fila por trabajador y día. */
export type ReportKind = "marks" | "hours";

/** Card de totales del resumen: la medida sale del motor de la tarjeta 07. */
export type ReportTotals = {
  workedMinutes: number;
  regularMinutes: number;
  overtimeMinutes: number;
  anomalies: number;
};

/** Fila de `byStaff`: una por persona de la sede (dentro del filtro pedido). */
export type ReportStaffRow = {
  staffId: string;
  fullName: string;
  employeeCode: string;
  workedMinutes: number;
  regularMinutes: number;
  overtimeMinutes: number;
  anomalies: number;
  /** Días con jornadas cerradas y minutos mayores que cero en el período. */
  days: number;
};

/** Fila de `byDay`: agregado de todas las personas incluidas en el resumen. */
export type ReportDayRow = {
  /** Día de la sede (`venues.timezone`), en formato `YYYY-MM-DD`. */
  day: string;
  workedMinutes: number;
  overtimeMinutes: number;
};

/** Respuesta de `GET /api/reports/summary`. */
export type ReportSummary = {
  from: number;
  to: number;
  totals: ReportTotals;
  byStaff: ReportStaffRow[];
  byDay: ReportDayRow[];
};
