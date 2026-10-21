/**
 * Formato de hora para la interfaz del trabajador.
 *
 * La hora oficial de una marca la calcula el servidor. Aquí solo se formatea el epoch
 * que devuelve el servidor, usando la zona horaria del dispositivo (la zona de la sede
 * no viene en el contrato de sesión).
 */
import type { Assurance } from "./api";

const DEFAULT_TIME_ZONE: string | undefined = undefined;

function formatter(
  options: Intl.DateTimeFormatOptions,
  timeZone: string | undefined,
): Intl.DateTimeFormat {
  return new Intl.DateTimeFormat("es-CL", { ...options, timeZone });
}

/** Hora corta en formato 24 h, por ejemplo `14:35`. */
export function formatClockTime(
  epochMs: number,
  timeZone: string | undefined = DEFAULT_TIME_ZONE,
): string {
  return formatter({ hour: "2-digit", minute: "2-digit", hourCycle: "h23" }, timeZone).format(
    new Date(epochMs),
  );
}

/** Fecha y hora, por ejemplo `21 oct 2026, 14:35`. */
export function formatDateTime(
  epochMs: number,
  timeZone: string | undefined = DEFAULT_TIME_ZONE,
): string {
  return formatter(
    {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    },
    timeZone,
  ).format(new Date(epochMs));
}

/** Distancia en el tiempo, por ejemplo `hace 3 min` o `en 2 h`. */
export function formatRelativeTime(epochMs: number, nowMs: number = Date.now()): string {
  const diffMs = nowMs - epochMs;
  const abs = Math.abs(diffMs);
  const units: [Intl.RelativeTimeFormatUnit, number][] = [
    ["day", 86_400_000],
    ["hour", 3_600_000],
    ["minute", 60_000],
  ];
  const formatterRelative = new Intl.RelativeTimeFormat("es-CL", { numeric: "auto" });
  for (const [unit, size] of units) {
    if (abs >= size) {
      return formatterRelative.format(Math.round(diffMs / size), unit);
    }
  }
  return formatterRelative.format(Math.round(diffMs / 1000), "second");
}

/** Etiqueta legible de la garantía que devuelve el servidor. */
export function assuranceLabel(assurance: Assurance): string {
  switch (assurance) {
    case "high":
      return "Alta";
    case "medium":
      return "Media";
    case "low":
      return "Baja";
  }
}

/** Clase CSS asociada a la garantía, para el color del aviso. */
export function assuranceTone(assurance: Assurance): "alta" | "media" | "baja" {
  switch (assurance) {
    case "high":
      return "alta";
    case "medium":
      return "media";
    case "low":
      return "baja";
  }
}

/** Etiqueta legible del tipo de marca. */
export function markKindLabel(kind: "entry" | "exit"): string {
  return kind === "entry" ? "Entrada" : "Salida";
}
