/**
 * Contraste entre el turno planificado y las marcas reales.
 *
 * Responde a la pregunta que se hace la persona que trabaja: "¿entré a la hora que me
 * dijeron?". La lógica es pura para poder probarla sin navegador ni base de datos.
 */
import { formatVenueClock } from "./timezone";

/** Ventana alrededor del turno en la que se busca la marca que lo explica. */
export const SHIFT_MARK_WINDOW_MS = 6 * 3_600_000;

export type MarkKindLike = "entry" | "exit";

export type MarkLike = {
  kind: MarkKindLike;
  markedAt: number;
  /** Persona que hizo la marca: una marca de otra persona nunca explica un turno. */
  staffId: string;
};

export type ShiftLike = {
  startsAt: number;
  endsAt: number;
  /** Persona a la que está asignado el turno. */
  staffId: string;
};

export type ShiftMarkMatch = {
  entry: MarkLike | null;
  exit: MarkLike | null;
  /** Minutos entre la marca y el inicio del turno (negativo = antes). */
  entryDeltaMinutes: number | null;
  /** Minutos entre la marca y el fin del turno (negativo = antes). */
  exitDeltaMinutes: number | null;
};

function closestByDistance(candidates: MarkLike[], target: number): MarkLike | null {
  let best: MarkLike | null = null;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const candidate of candidates) {
    const distance = Math.abs(candidate.markedAt - target);
    if (distance < bestDistance) {
      best = candidate;
      bestDistance = distance;
    }
  }
  return best;
}

/**
 * Busca la marca de entrada y la de salida que corresponden al turno.
 *
 * Solo se consideran las marcas de la persona del turno: en una sede con varias
 * personas, la marca de otra persona nunca explica este turno.
 *
 * La entrada se busca entre las marcas de entrada próximas al inicio (hasta el final
 * del turno); la salida, entre las de salida posteriores al inicio y próximas al fin.
 */
export function matchShiftMarks(shift: ShiftLike, marks: MarkLike[]): ShiftMarkMatch {
  const propias = marks.filter((mark) => mark.staffId === shift.staffId);
  const entryCandidates = propias.filter(
    (mark) =>
      mark.kind === "entry" &&
      mark.markedAt >= shift.startsAt - SHIFT_MARK_WINDOW_MS &&
      mark.markedAt <= shift.endsAt,
  );
  const exitCandidates = propias.filter(
    (mark) =>
      mark.kind === "exit" &&
      mark.markedAt >= shift.startsAt &&
      mark.markedAt <= shift.endsAt + SHIFT_MARK_WINDOW_MS,
  );

  const entry = closestByDistance(entryCandidates, shift.startsAt);
  const exit = closestByDistance(exitCandidates, shift.endsAt);

  return {
    entry,
    exit,
    entryDeltaMinutes: entry ? Math.round((entry.markedAt - shift.startsAt) / 60_000) : null,
    exitDeltaMinutes: exit ? Math.round((exit.markedAt - shift.endsAt) / 60_000) : null,
  };
}

/** `2 min antes`, `2 min tarde` o `a la hora`. */
export function deltaLabel(deltaMinutes: number): string {
  if (deltaMinutes === 0) return "a la hora";
  const magnitude = Math.abs(deltaMinutes);
  const unit = magnitude === 1 ? "1 min" : `${magnitude} min`;
  return deltaMinutes < 0 ? `${unit} antes` : `${unit} tarde`;
}

/** Frase de la entrada: qué se marcaste y a qué hora empezaba el turno. */
export function describeEntry(shift: ShiftLike, match: ShiftMarkMatch, timeZone: string): string {
  if (!match.entry) return "No hay marca de entrada para este turno.";
  const marked = formatVenueClock(match.entry.markedAt, timeZone);
  const planned = formatVenueClock(shift.startsAt, timeZone);
  const delta = match.entryDeltaMinutes ?? 0;
  if (delta === 0) return `Marcaste ${marked}. Tu turno empieza a las ${planned}.`;
  return `Marcaste ${marked} (${deltaLabel(delta)}). Tu turno empieza a las ${planned}.`;
}

/** Frase de la salida: qué se marcaste y a qué hora terminaba el turno. */
export function describeExit(shift: ShiftLike, match: ShiftMarkMatch, timeZone: string): string {
  if (!match.exit) return "No hay marca de salida para este turno.";
  const marked = formatVenueClock(match.exit.markedAt, timeZone);
  const planned = formatVenueClock(shift.endsAt, timeZone);
  const delta = match.exitDeltaMinutes ?? 0;
  if (delta === 0) return `Marcaste la salida ${marked}. Tu turno terminaba a las ${planned}.`;
  return `Marcaste la salida ${marked} (${deltaLabel(delta)}). Tu turno terminaba a las ${planned}.`;
}
