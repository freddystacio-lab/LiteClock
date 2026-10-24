import { defineHandler } from "void";
import { apiBoundary, fail, readBody } from "../../../../shared/auth/http";
import { authenticated, staffIdFor } from "../../../../shared/auth/session";
import { registerVerifySchema } from "../../../../shared/validation/passkeys";
import {
  verifyPasskeyRegistration,
  webAuthnUserRef,
} from "../../../../shared/passkeys/registration";
import {
  clearRegistrationCookie,
  readRegistrationCookie,
} from "../../../../shared/passkeys/registration-challenge";
import { insertPasskey } from "../_passkeys";

// POST /api/passkeys/register/verify — cierra el registro con la respuesta del navegador.
//
// Verifica contra el challenge de la cookie (5 min), el origen y el rpID de esta
// petición, y exige verificación de usuario. Guarda solo los datos del contrato:
// la clave pública y el contador nunca vuelven al cliente.

export const POST = defineHandler(
  apiBoundary(async (c) => {
    const state = authenticated(c);
    const staffId = await staffIdFor(c, state.user.id);
    if (!staffId) {
      fail(403, "FORBIDDEN", "No tienes un perfil de personal.");
    }

    const body = await readBody(c, registerVerifySchema);

    // Sin ceremonia activa no hay verificación posible: el challenge depende de
    // opciones pedidas por ESTA sesión (la cookie lo firmó así).
    const issued = await readRegistrationCookie(c, state);
    if (!issued) {
      fail(400, "INVALID_INPUT", "El registro no tiene un challenge válido: pide opciones nuevas.");
    }

    const requestUrl = new URL(c.req.url);
    const outcome = await verifyPasskeyRegistration({
      credential: body.credential,
      expectedChallenge: issued.challenge,
      expectedOrigin: requestUrl.origin,
      expectedRpId: requestUrl.hostname,
      sessionUserRef: webAuthnUserRef(state.user.id),
    });
    if (!outcome.ok) {
      fail(outcome.status, outcome.code, outcome.message);
    }

    const inserted = await insertPasskey(c, {
      staffId,
      deviceLabel: body.deviceLabel,
      registered: outcome.passkey,
    });
    if (inserted.kind === "conflict") {
      fail(409, "CONFLICT", "Esta passkey ya está registrada.");
    }

    // El challenge es de un solo uso: al quedar registrada la credencial, la
    // ceremonia ya no puede repetirse con él.
    clearRegistrationCookie(c);
    return c.json(inserted.view, 201);
  }),
);
