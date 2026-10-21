/**
 * Período de cálculo de las horas.
 *
 * Si no se piden fechas, el período es la semana actual de la sede (lunes a domingo, en
 * la zona del local). Si se pide solo una de las dos, la otra se completa con una
 * semana.
 */
import { venueWeekWindows } from "../shifts/week";

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

export type HoursPeriod = {
  from: number;
  to: number;
};

/** Período pedido o, en su defecto, la semana actual de la sede. */
export function resolveHoursPeriod(
  query: { from?: number | undefined; to?: number | undefined },
  timezone: string,
  nowMs: number,
): HoursPeriod {
  const windows = venueWeekWindows(nowMs, timezone);
  // La semana actual va del lunes pasado (`previous.to`) al lunes siguiente (`next.from`).
  const currentFrom = windows.previous.to;
  const currentTo = windows.next.from;

  if (query.from === undefined && query.to === undefined) {
    return { from: currentFrom, to: currentTo };
  }
  if (query.from === undefined) {
    return { from: (query.to as number) - WEEK_MS, to: query.to as number };
  }
  if (query.to === undefined) {
    return { from: query.from, to: query.from + WEEK_MS };
  }
  return { from: query.from, to: query.to };
}
