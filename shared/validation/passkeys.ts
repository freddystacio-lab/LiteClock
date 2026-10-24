// Validación de entradas de passkeys (valibot).
//
// La credencial llega tal como la entrega `@simplewebauthn/browser`. `v.object`
// descarta las claves sin esquema, así que aquí se declaran TODAS las que
// `verifyRegistrationResponse` necesita (id, rawId, type y response); el resto
// (authenticatorAttachment, clientExtensionResults, publicKey…) se pierde sin daño.
// Solo se acota el tamaño para no procesar cuerpos enormes.

import * as v from "valibot";
import { MAX_DEVICE_LABEL } from "../passkeys/registration";

/** Etiqueta que el usuario asigna al dispositivo (texto libre, acotado). */
export const deviceLabelSchema = v.pipe(v.string(), v.trim(), v.maxLength(MAX_DEVICE_LABEL));

/** Respuesta de registro WebAuthn en su forma JSON. */
export const registrationCredentialSchema = v.object({
  id: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(1024)),
  rawId: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(1024)),
  type: v.literal("public-key"),
  response: v.object({
    clientDataJSON: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(16_384)),
    attestationObject: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(32_768)),
    transports: v.optional(v.pipe(v.array(v.pipe(v.string(), v.maxLength(64))), v.maxLength(8))),
    /**
     * `userHandle` no forma parte del JSON de registro de la librería v14, pero las
     * plataformas lo entregan en la respuesta cruda. Si el cliente lo declara se usa
     * para el binding al usuario de la sesión (ver `verifyPasskeyRegistration`).
     */
    userHandle: v.optional(v.pipe(v.string(), v.trim(), v.maxLength(512))),
  }),
});

/** Cuerpo de `POST /api/passkeys/register/verify`. */
export const registerVerifySchema = v.object({
  credential: registrationCredentialSchema,
  deviceLabel: deviceLabelSchema,
});
