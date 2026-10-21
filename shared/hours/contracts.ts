/**
 * Contrato de las horas: qué expone la API y con qué límites.
 *
 * Los tipos son compartidos entre el servidor (`routes/api/hours/**`) y el navegador
 * (`src/lib/api.ts`). No dependen del runtime de Workers: se pueden importar en el
 * navegador y en Vitest.
 */
import type { HoursAnomaly, HoursSession } from "./calc";

/** Detalle por día de la sede (una jornada se asigna al día en que empieza). */
export type HoursDay = {
  /** Día de la sede en formato `YYYY-MM-DD`. */
  date: string;
  workedMinutes: number;
  breakMinutes: number;
  sessions: HoursSession[];
};

/** Resumen de horas de una persona en un período. */
export type HoursReport = {
  staffId: string;
  staffName: string;
  venueId: string;
  venueName: string;
  timezone: string;
  from: number;
  to: number;
  workedMinutes: number;
  regularMinutes: number;
  overtimeMinutes: number;
  breakMinutes: number;
  sessions: HoursSession[];
  anomalies: HoursAnomaly[];
  days: HoursDay[];
};

/** Resumen de una persona dentro del resumen de la sede. */
export type VenueHoursStaffEntry = {
  staffId: string;
  staffName: string;
  workedMinutes: number;
  regularMinutes: number;
  overtimeMinutes: number;
  breakMinutes: number;
  anomalyCount: number;
};

/** Resumen de horas de toda la sede en un período. */
export type VenueHoursReport = {
  venueId: string;
  venueName: string;
  timezone: string;
  from: number;
  to: number;
  workedMinutes: number;
  regularMinutes: number;
  overtimeMinutes: number;
  breakMinutes: number;
  anomalies: HoursAnomaly[];
  staff: VenueHoursStaffEntry[];
};
