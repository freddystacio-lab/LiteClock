import { defineHandler } from "void";
import { apiBoundary, fail } from "../../../shared/auth/http";
import { authenticated, staffIdFor } from "../../../shared/auth/session";
import { listPasskeys } from "./_passkeys";

// GET /api/passkeys — passkeys del propio trabajador.
//
// El alcance es la sesión: solo su `staff_id`. Otra persona no obtiene nada ni puede
// insinuarse aquí (a nivel HTTP solo puede listar las suyas, y sin perfil de personal
// no llega ni a eso).

export const GET = defineHandler(
  apiBoundary(async (c) => {
    const state = authenticated(c);
    const staffId = await staffIdFor(c, state.user.id);
    if (!staffId) {
      fail(403, "FORBIDDEN", "No tienes un perfil de personal.");
    }
    return c.json(await listPasskeys(c, staffId));
  }),
);
