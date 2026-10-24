/**
 * Fechas de la sede.
 *
 * La base guarda epoch en milisegundos (UTC). Las horas que ve la persona son las de la
 * sede (`venues.timezone`), no las del dispositivo: aquí se hacen las dos conversiones
 * sin depender de la zona del navegador.
 *
 * Todo es puro y usa `Intl`, que existe igual en el navegador, en Node y en Workers.
 */

export type VenueDateParts = {
  year: number;
  /** 1 (enero) a 12 (diciembre). */
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
  /** 1 (lunes) a 7 (domingo). */
  weekday: number;
};

const formatterCache = new Map<string, Intl.DateTimeFormat>();

function partsFormatter(timeZone: string): Intl.DateTimeFormat {
  const cached = formatterCache.get(timeZone);
  if (cached) return cached;
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });
  formatterCache.set(timeZone, formatter);
  return formatter;
}

/** Descompone un instante en la hora local de la sede. */
export function venueDateParts(epochMs: number, timeZone: string): VenueDateParts {
  const parts = partsFormatter(timeZone).formatToParts(new Date(epochMs));
  const read = (type: Intl.DateTimeFormatPartTypes): number => {
    const found = parts.find((part) => part.type === type);
    return found ? Number(found.value) : 0;
  };
  const year = read("year");
  const month = read("month");
  const day = read("day");
  // 0 = domingo en `getUTCDay`. Se convierte a 1 = lunes ... 7 = domingo.
  const weekday = ((new Date(Date.UTC(year, month - 1, day)).getUTCDay() + 6) % 7) + 1;
  return {
    year,
    month,
    day,
    hour: read("hour"),
    minute: read("minute"),
    second: read("second"),
    weekday,
  };
}

/** Desplazamiento de la zona respecto de UTC, en milisegundos, en ese instante. */
function zoneOffsetMs(epochMs: number, timeZone: string): number {
  const parts = venueDateParts(epochMs, timeZone);
  const asUtc = Date.UTC(
    parts.year,
    parts.month - 1,
    parts.day,
    parts.hour,
    parts.minute,
    parts.second,
  );
  // `asUtc` pierde los milisegundos: secorrige con el resto del instante.
  return asUtc - (epochMs - (epochMs % 1000));
}

/**
 * Epoch de una hora de pared de la sede (por ejemplo, las 09:00 del 21 oct 2026 en
 * America/Santiago). Ajusta el horario de verano con una segunda pasada.
 */
export function venueEpoch(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  timeZone: string,
): number {
  const naive = Date.UTC(year, month - 1, day, hour, minute, 0);
  const firstGuess = naive - zoneOffsetMs(naive, timeZone);
  const refined = naive - zoneOffsetMs(firstGuess, timeZone);
  return refined;
}

/** Hora `HH:MM` de la sede, para los campos de hora de los formularios. */
export function venueClockInput(epochMs: number, timeZone: string): string {
  const parts = venueDateParts(epochMs, timeZone);
  return `${String(parts.hour).padStart(2, "0")}:${String(parts.minute).padStart(2, "0")}`;
}

/** Clave de día en la zona de la sede, por ejemplo `2026-10-21`. */
export function venueDayKey(epochMs: number, timeZone: string): string {
  const parts = venueDateParts(epochMs, timeZone);
  return `${String(parts.year).padStart(4, "0")}-${String(parts.month).padStart(2, "0")}-${String(
    parts.day,
  ).padStart(2, "0")}`;
}

/** Epoch de la medianoche local de un día `YYYY-MM-DD` en la zona de la sede. */
export function venueEpochFromDayKey(dayKey: string, timeZone: string): number {
  const [year, month, day] = dayKey.split("-").map((part) => Number(part));
  return venueEpoch(year, month, day, 0, 0, timeZone);
}

/**
 * Epoch del primer milisegundo con el rótulo local del día `YYYY-MM-DD` en la sede.
 *
 * La medianoche estimada de dos pasadas hace de arranque, pero cuando la medianoche
 * consultada no existe (el reloj de la sede salta justo en la medianoche, como America/
 * Santiago al entrar al horario de verano el 2026-09-06) aterriza una hora atrás y el
 * rótulo local sigue siendo el del día anterior. Se avanza en pasos de una hora hasta
 * caer dentro del día y se retrocede por segundos hasta el primer instante del día.
 */
export function venueDayStartMs(dayKey: string, timeZone: string): number {
  const probe = venueEpochFromDayKey(dayKey, timeZone);
  let inside = probe;
  for (let step = 0; venueDayKey(inside, timeZone) !== dayKey; step += 1) {
    if (step >= 48) throw new Error(`No se encontró el inicio de ${dayKey} en ${timeZone}`);
    inside += 3_600_000;
  }
  while (venueDayKey(inside - 1000, timeZone) === dayKey) inside -= 1000;
  return inside;
}

/**
 * Epoch del último milisegundo inclusive del día `YYYY-MM-DD` de la sede: el primer
 * instante con el rótulo del día calendario siguiente menos un milisegundo.
 *
 * Sumar 86_400_000 a la medianoche corta las marcas de la última noche en los días de
 * 23 h (salto de verano) o las alarga en los de 25 h, y la medianoche estimada del día
 * siguiente también queda una hora atrás cuando esa medianoche no existe. Con el par
 * `venueDayStartMs` + `venueDayEndMs` un rango `from…to` cubre siempre el rótulo local
 * completo del día.
 */
export function venueDayEndMs(dayKey: string, timeZone: string): number {
  return venueDayStartMs(shiftDayKey(dayKey, 1), timeZone) - 1;
}

/** Epoch de una hora `HH:MM` de un día `YYYY-MM-DD` en la zona de la sede. */
export function venueEpochFromDayTime(dayKey: string, time: string, timeZone: string): number {
  const [year, month, day] = dayKey.split("-").map((part) => Number(part));
  const [hour, minute] = time.split(":").map((part) => Number(part));
  return venueEpoch(year, month, day, hour, minute, timeZone);
}

/** Mueve un día de la sede `YYYY-MM-DD` los días indicados (puede ser negativo). */
export function shiftDayKey(dayKey: string, days: number): string {
  const [year, month, day] = dayKey.split("-").map((part) => Number(part));
  const shifted = new Date(Date.UTC(year, month - 1, day) + days * 86_400_000);
  const shiftedKey = `${String(shifted.getUTCFullYear()).padStart(4, "0")}-${String(
    shifted.getUTCMonth() + 1,
  ).padStart(2, "0")}-${String(shifted.getUTCDate()).padStart(2, "0")}`;
  return shiftedKey;
}

/** Hora corta de la sede, por ejemplo `08:58`. */
export function formatVenueClock(epochMs: number, timeZone: string): string {
  return new Intl.DateTimeFormat("es-CL", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date(epochMs));
}

const dayLabelFormatter = new Map<string, Intl.DateTimeFormat>();

function dayLabel(timeZone: string): Intl.DateTimeFormat {
  const cached = dayLabelFormatter.get(timeZone);
  if (cached) return cached;
  const formatter = new Intl.DateTimeFormat("es-CL", {
    timeZone,
    weekday: "short",
    day: "2-digit",
    month: "short",
  });
  dayLabelFormatter.set(timeZone, formatter);
  return formatter;
}

/** Día de la sede, por ejemplo `lun, 12 oct`. */
export function formatVenueDay(epochMs: number, timeZone: string): string {
  return dayLabel(timeZone).format(new Date(epochMs)).replace(",", "").replace(/\s+/g, " ").trim();
}

/** Rango horario de la sede, por ejemplo `09:00 – 18:00`. */
export function formatVenueRange(startsAt: number, endsAt: number, timeZone: string): string {
  return `${formatVenueClock(startsAt, timeZone)} – ${formatVenueClock(endsAt, timeZone)}`;
}
