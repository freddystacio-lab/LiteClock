import { apiBoundary } from "../../../shared/auth/http";
import { defineHandler } from "void";
import { sessionContext } from "../../../shared/auth/session";

// GET /api/session — sesión actual, sedes disponibles y permisos de la sede activa.
// La lista de sedes viene de la membresía del usuario: el cliente nunca elige el alcance.
export const GET = defineHandler(
  apiBoundary(async (c) => {
    const context = await sessionContext(c);
    if (!context.user) {
      return c.json({ authenticated: false }, 401);
    }
    return c.json({
      authenticated: true,
      user: context.user,
      venues: context.venues.map((venue) => ({
        id: venue.id,
        name: venue.name,
        role: venue.role,
      })),
      activeVenue: context.activeVenue
        ? {
            id: context.activeVenue.id,
            name: context.activeVenue.name,
            role: context.activeVenue.role,
          }
        : null,
      permissions: context.permissions,
      needsVenueSelection: context.needsVenueSelection,
    });
  }),
);
