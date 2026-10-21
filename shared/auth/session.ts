import { and, eq } from "void/db";
import { getSession, type AuthState } from "void/auth";
import type { CloudContext } from "void";
import { staff, venueMembers, venues } from "../../db/schema";
import type { Permission, PublicUser, Role, VenueContext, VenueMembership } from "./contracts";
import { rolePermissions } from "./policy";
import { clearVenueCookie, readVenueCookie, writeVenueCookie } from "./venue-cookie";
import { authDatabase } from "./database";
import { fail, guardRequest } from "./http";

export const publicUser = (user: PublicUser): PublicUser => ({
  id: user.id,
  name: user.name,
  email: user.email,
});

export function authenticated(c: CloudContext): AuthState {
  guardRequest(c);
  const state = getSession();
  if (!state) fail(401, "UNAUTHENTICATED", "Inicia sesión para continuar.");
  return state;
}

/** Personal asociado al usuario, si existe. Un usuario sin personal no tiene sedes. */
export async function staffIdFor(c: CloudContext, userId: string): Promise<string | null> {
  const [row] = await authDatabase(c)
    .select({ id: staff.id })
    .from(staff)
    .where(eq(staff.userId, userId))
    .limit(1);
  return row?.id ?? null;
}

/** Sedes a las que pertenece el usuario con su rol en cada una. */
export async function memberships(
  c: CloudContext,
  userId: string,
): Promise<(VenueMembership & { staffId: string })[]> {
  const staffId = await staffIdFor(c, userId);
  if (!staffId) return [];
  return authDatabase(c)
    .select({ id: venues.id, name: venues.name, role: venueMembers.role, staffId: staff.id })
    .from(venueMembers)
    .innerJoin(venues, eq(venueMembers.venueId, venues.id))
    .innerJoin(staff, eq(venueMembers.staffId, staff.id))
    .where(
      and(
        eq(venueMembers.staffId, staffId),
        eq(venueMembers.active, true),
        eq(staff.active, true),
        eq(venues.active, true),
      ),
    )
    .orderBy(venues.name, venues.id);
}

export type SessionContext = {
  user: PublicUser | null;
  venues: (VenueMembership & { staffId: string })[];
  activeVenue: (VenueMembership & { staffId: string }) | null;
  permissions: readonly Permission[];
  needsVenueSelection: boolean;
};

export async function sessionContext(c: CloudContext): Promise<SessionContext> {
  guardRequest(c);
  const state = getSession();
  if (!state) {
    clearVenueCookie(c);
    return {
      user: null,
      venues: [],
      activeVenue: null,
      permissions: [],
      needsVenueSelection: false,
    };
  }
  const currentVenues = await memberships(c, state.user.id);
  const selected = await readVenueCookie(c, state);
  let activeVenue = currentVenues.find((venue) => venue.id === selected) ?? null;
  // Solo la ausencia de cookie permite selección automática. Una cookie inválida exige
  // selección explícita: nunca se amplía el alcance por omisión.
  if (selected === undefined && currentVenues.length === 1) {
    activeVenue = currentVenues[0];
    await writeVenueCookie(c, state, activeVenue.id);
  }
  if (selected !== undefined && !activeVenue) clearVenueCookie(c);
  return {
    user: publicUser(state.user),
    venues: currentVenues,
    activeVenue,
    permissions: activeVenue ? [...rolePermissions[activeVenue.role]] : [],
    needsVenueSelection: currentVenues.length > 0 && !activeVenue,
  };
}

/**
 * Exige sesión con sede activa. Devuelve el contexto con el que se autoriza cada
 * consulta; la sede sale de la sesión, nunca del cuerpo de la petición.
 */
export async function requireVenue(c: CloudContext): Promise<VenueContext> {
  authenticated(c);
  const context = await sessionContext(c);
  if (!context.activeVenue) {
    fail(403, "VENUE_REQUIRED", "Selecciona un local autorizado para continuar.");
  }
  return {
    user: context.user!,
    staffId: context.activeVenue.staffId,
    venueId: context.activeVenue.id,
    venueName: context.activeVenue.name,
    role: context.activeVenue.role,
    permissions: context.permissions,
  };
}

export function hasRole(role: Role, expected: readonly Role[]): boolean {
  return expected.includes(role);
}
