import { apiBoundary } from "../../../../shared/auth/http";
import { defineHandler } from "void";
import { authenticated, staffIdFor } from "../../../../shared/auth/session";
import { newChallenge, writeAssertionCookie } from "../../../../shared/auth/assertion-cookie";
import { issueChallenge } from "../../../../shared/auth/assertion-store";

// POST /api/passkeys/assertion/options — emite un challenge de aserción para marcar.
//
// El challenge viaja al cliente en el cuerpo y en una cookie firmada; en la base solo
// queda su hash. Al marcar, el servidor lo consume: es de un solo uso, expira en 5
// minutos y solo lo puede gastar su propio titular. Así una aserción capturada no
// sirve para una segunda marca, ni siquiera en autenticadores sin contador.
export const POST = defineHandler(
  apiBoundary(async (c) => {
    const state = authenticated(c);
    const staffId = await staffIdFor(c, state.user.id);
    if (!staffId) {
      return c.json(
        { error: { code: "FORBIDDEN", message: "No tienes un perfil de personal." } },
        403,
      );
    }
    const challenge = newChallenge();
    const expiresAt = await issueChallenge(c, staffId, challenge, crypto.randomUUID());
    await writeAssertionCookie(c, state, challenge);
    return c.json({ challenge, expiresAt });
  }),
);
