/**
 * Pertenencia a la sede.
 *
 * Un turno solo se puede asignar a alguien que es miembro activo de la sede de la
 * sesión: la membresía viva en `venue_members` y el propio personal deben estar activos.
 */

/** Mensaje que se muestra cuando el trabajador no pertenece a la sede. */
export const SHIFT_MEMBER_MESSAGE = "El trabajador no pertenece a este local.";

/** Datos de la membresía que decide si alguien puede recibir turnos. */
export type VenueMembershipCheck = {
  venueId: string;
  memberActive: boolean;
  staffActive: boolean;
};

/** `true` cuando el trabajador es miembro activo de la sede indicada. */
export function isActiveMemberOfVenue(
  check: VenueMembershipCheck | null,
  venueId: string,
): boolean {
  if (!check) return false;
  return check.venueId === venueId && check.memberActive && check.staffActive;
}
