import { defineHandler } from "void";
import { apiBoundary } from "../../../shared/auth/http";
import { requireVenue } from "../../../shared/rbac";
import { loadShiftContext } from "./_shifts";

// GET /api/shifts/venue — datos de la sede de la sesión: nombre, zona horaria, la
// persona de la sesión y el personal con membresía activa. La zona horaria es la de la
// sede: las horas de los turnos se muestran en esa hora, no en la del dispositivo.
// El personal solo se devuelve con el permiso `staff:read`.

export const GET = defineHandler(
  apiBoundary(async (c) => {
    const context = await requireVenue(c);
    const canReadStaff = context.permissions.includes("staff:read");
    const shiftContext = await loadShiftContext(c, context.venueId, canReadStaff, context.staffId);
    return c.json(shiftContext);
  }),
);
