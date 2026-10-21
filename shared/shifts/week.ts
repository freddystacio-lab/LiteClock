/**
 * Semanas de la sede.
 *
 * "Mis turnos" muestra la semana anterior y la próxima. Los límites se calculan en la
 * zona de la sede (lunes a las 00:00 local), no en la del dispositivo.
 */
import { venueDateParts, venueEpoch } from "./timezone";

export type WeekWindow = {
  /** Epoch ms del inicio de la semana (lunes 00:00 en la zona de la sede). */
  from: number;
  /** Epoch ms del final de la semana (lunes 00:00 de la semana siguiente). */
  to: number;
};

export type WeekWindows = {
  previous: WeekWindow;
  next: WeekWindow;
};

const DAY_MS = 86_400_000;

/** Fecha (sin hora) del lunes de la semana a la que pertenece el instante. */
function mondayCalendarDate(
  epochMs: number,
  timeZone: string,
): {
  year: number;
  month: number;
  day: number;
} {
  const parts = venueDateParts(epochMs, timeZone);
  // `parts.weekday` va de 1 (lunes) a 7 (domingo).
  const calendar = Date.UTC(parts.year, parts.month - 1, parts.day) - (parts.weekday - 1) * DAY_MS;
  const monday = new Date(calendar);
  return {
    year: monday.getUTCFullYear(),
    month: monday.getUTCMonth() + 1,
    day: monday.getUTCDate(),
  };
}

function addDays(
  date: { year: number; month: number; day: number },
  days: number,
): { year: number; month: number; day: number } {
  const shifted = new Date(Date.UTC(date.year, date.month - 1, date.day) + days * DAY_MS);
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
  };
}

/** Inicio de la semana (lunes 00:00 en la zona de la sede) del instante dado. */
export function startOfVenueWeek(epochMs: number, timeZone: string): number {
  const monday = mondayCalendarDate(epochMs, timeZone);
  return venueEpoch(monday.year, monday.month, monday.day, 0, 0, timeZone);
}

/**
 * Ventanas de la semana anterior y de la próxima, en la zona de la sede.
 * La ventana va de lunes 00:00 (inclusive) al lunes siguiente 00:00 (excluido).
 */
export function venueWeekWindows(nowMs: number, timeZone: string): WeekWindows {
  const monday = mondayCalendarDate(nowMs, timeZone);
  const previousMonday = addDays(monday, -7);
  const nextMonday = addDays(monday, 7);
  const mondayAfterNext = addDays(monday, 14);

  const currentStart = venueEpoch(monday.year, monday.month, monday.day, 0, 0, timeZone);
  const previousStart = venueEpoch(
    previousMonday.year,
    previousMonday.month,
    previousMonday.day,
    0,
    0,
    timeZone,
  );
  const nextStart = venueEpoch(nextMonday.year, nextMonday.month, nextMonday.day, 0, 0, timeZone);
  const afterNextStart = venueEpoch(
    mondayAfterNext.year,
    mondayAfterNext.month,
    mondayAfterNext.day,
    0,
    0,
    timeZone,
  );

  return {
    previous: { from: previousStart, to: currentStart },
    next: { from: nextStart, to: afterNextStart },
  };
}
