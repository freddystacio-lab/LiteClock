/**
 * Rango horario de un turno.
 *
 * La base lo garantiza con el check `shifts_range_check` (`ends_at > starts_at`), pero
 * el servidor lo comprueba antes de escribir para poder responder 400 con un mensaje
 * claro en vez de un error de la base.
 */

/** Mensaje que se muestra cuando el rango no es válido. */
export const SHIFT_RANGE_MESSAGE = "El turno debe terminar después de empezar.";

/** `true` cuando el turno termina después de empezar. */
export function isValidShiftRange(startsAt: number, endsAt: number): boolean {
  if (!Number.isFinite(startsAt) || !Number.isFinite(endsAt)) return false;
  return endsAt > startsAt;
}
