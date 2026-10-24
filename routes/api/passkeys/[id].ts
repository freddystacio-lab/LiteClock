import { defineHandler } from "void";
import { apiBoundary, fail } from "../../../shared/auth/http";
import { authenticated, staffIdFor } from "../../../shared/auth/session";
import { canStaffMark, deletePasskey, NO_MARKING_NOTICE } from "./_passkeys";

// DELETE /api/passkeys/:id — revoca una passkey del propio trabajador.
//
// La revocación solo toca la passkey: la marca es implícitamente personal. Si la
// cuenta se queda sin passkeys y sin PIN, ya no puede marcar: se devuelve en la
// respuesta (canMark: false + aviso) para que la UI lo comunique, no se bloquea
// en silencio ni se impide a priori la revocación.

export const DELETE = defineHandler(
  apiBoundary(async (c) => {
    const state = authenticated(c);
    const staffId = await staffIdFor(c, state.user.id);
    if (!staffId) {
      fail(403, "FORBIDDEN", "No tienes un perfil de personal.");
    }
    const id = c.req.param("id");
    if (!id) fail(404, "NOT_FOUND", "La passkey no existe.");

    const deleted = await deletePasskey(c, staffId, id);
    if (!deleted) {
      // No se revela que exista: para otra persona la passkey ajena es inexistente.
      fail(404, "NOT_FOUND", "La passkey no existe.");
    }
    const canMark = await canStaffMark(c, staffId);
    return c.json(
      canMark
        ? { id, deleted: true, canMark: true, notice: null }
        : { id, deleted: true, canMark: false, notice: NO_MARKING_NOTICE },
    );
  }),
);
