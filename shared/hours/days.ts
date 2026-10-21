/**
 * Detalle por día de un resumen de horas.
 *
 * Una jornada se asigna al día de la sede en que empieza: es la misma regla que usa
 * el corte semanal (lunes a domingo), así que el detalle por día y el extra semanal
 * cuentan las mismas horas.
 */
import { venueDayKey } from "../shifts/timezone";
import type { HoursSession } from "./calc";
import type { HoursDay } from "./contracts";

/** Agrupa las jornadas por día de la sede y suma lo trabajado en cada uno. */
export function buildDayBreakdown(sessions: HoursSession[], timezone: string): HoursDay[] {
  const days = new Map<string, HoursDay>();
  for (const session of sessions) {
    const date = venueDayKey(session.start, timezone);
    const day = days.get(date);
    if (day) {
      day.workedMinutes += session.workedMinutes;
      day.breakMinutes += session.breakMinutes;
      day.sessions.push(session);
      continue;
    }
    days.set(date, {
      date,
      workedMinutes: session.workedMinutes,
      breakMinutes: session.breakMinutes,
      sessions: [session],
    });
  }
  return [...days.values()].sort((left, right) => (left.date < right.date ? -1 : 1));
}
