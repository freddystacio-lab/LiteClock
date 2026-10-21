import { apiBoundary } from "../../../shared/auth/http";
import { defineHandler } from "void";
import { authenticated } from "../../../shared/auth/session";
import { newChallenge, writeAssertionCookie } from "../../../shared/auth/assertion-cookie";

// POST /api/passkeys/assertion/options — emite un challenge de aserción para marcar.
// El challenge se guarda en una cookie firmada y de corta duración: el servidor
// puede compararlo con el que trae la aserción, y una aserción robada no se
// puede reutilizar para una marca posterior.
export const POST = defineHandler(
  apiBoundary(async (c) => {
    const state = authenticated(c);
    const payload = await writeAssertionCookie(c, state, newChallenge());
    return c.json({ challenge: payload.challenge, expiresAt: payload.expiresAt });
  }),
);
