import { defineHandler } from "void";
import { eq } from "void/db";
import { apiBoundary, fail } from "../../../../shared/auth/http";
import { authenticated, staffIdFor } from "../../../../shared/auth/session";
import { passkeys } from "../../../../db/schema";
import { authDatabase } from "../../../../shared/auth/database";
import {
  buildRegistrationOptions,
  newRegistrationChallenge,
} from "../../../../shared/passkeys/registration";
import { writeRegistrationCookie } from "../../../../shared/passkeys/registration-challenge";

// POST /api/passkeys/register/options — opciones de registro WebAuthn del propio trabajador.
//
// Requiere sesión: nadie registra una passkey para otra persona. El challenge va al
// cliente en el cuerpo y en una cookie firmada que ancla (usuario, sesión); la base
// no lo guarda: es temporal y caduca en 5 minutos igual que la cookie.

export const POST = defineHandler(
  apiBoundary(async (c) => {
    const state = authenticated(c);
    const staffId = await staffIdFor(c, state.user.id);
    if (!staffId) {
      fail(403, "FORBIDDEN", "No tienes un perfil de personal.");
    }

    // El navegador ya no reintentará una credencial que el backend ya conoce.
    const db = authDatabase(c);
    const known = await db
      .select({ id: passkeys.credentialId })
      .from(passkeys)
      .where(eq(passkeys.staffId, staffId));

    const requestUrl = new URL(c.req.url);
    const options = await buildRegistrationOptions({
      rpId: requestUrl.hostname,
      userId: state.user.id,
      userName: state.user.email,
      userDisplayName: state.user.name,
      challenge: newRegistrationChallenge(),
      excludeCredentials: known,
    });

    const issued = await writeRegistrationCookie(c, state, options.challenge);
    return c.json({ ...options, expiresAt: issued.expiresAt });
  }),
);
