import { apiBoundary, fail, readBody } from "../../../shared/auth/http";
import { defineHandler } from "void";
import { authenticated, memberships } from "../../../shared/auth/session";
import { writeVenueCookie } from "../../../shared/auth/venue-cookie";
import { venueSelectionSchema } from "../../../shared/validation/auth";

// POST /api/session/venue — elige la sede activa de la sesión.
// Solo puede elegir una sede de la que ya es miembro: la cookie va firmada.
export const POST = defineHandler(
  apiBoundary(async (c) => {
    const state = authenticated(c);
    const body = await readBody(c, venueSelectionSchema);
    const available = await memberships(c, state.user.id);
    const target = available.find((venue) => venue.id === body.venueId);
    if (!target) fail(404, "NOT_FOUND", "No tienes acceso a ese local.");
    await writeVenueCookie(c, state, target.id);
    return c.json({
      activeVenue: { id: target.id, name: target.name, role: target.role },
    });
  }),
);
