import type { CloudContext } from "void";
import type { Permission, Role, VenueContext } from "./auth/contracts";
import { can, meetsRole } from "./auth/policy";
import { requireVenue } from "./auth/session";
import { fail } from "./auth/http";

export type { Permission, Role, VenueContext } from "./auth/contracts";
export { can, requireVenue };

/** Exige un permiso concreto dentro de la sede activa de la sesión. */
export async function requirePermission(
  c: CloudContext,
  permission: Permission,
): Promise<VenueContext> {
  const context = await requireVenue(c);
  if (!can(context.role, permission)) {
    fail(403, "FORBIDDEN", "No tienes permiso para realizar esta acción.");
  }
  return context;
}

/** Exige un rol mínimo dentro de la sede activa de la sesión. */
export async function requireRole(c: CloudContext, minimum: Role): Promise<VenueContext> {
  const context = await requireVenue(c);
  if (!meetsRole(context.role, minimum)) {
    fail(403, "FORBIDDEN", "No tienes permiso para realizar esta acción.");
  }
  return context;
}
