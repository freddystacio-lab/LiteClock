// Verificación del REGISTRO de passkeys: como es lógica pura sobre la respuesta del
// navegador, se prueba aquí sin base ni servidor. La ceremonia WebAuthn real no se
// puede producir automáticamente: el flujo con navegador queda como verificación
// manual (captura en `.tmp/`) y los casos HTTP como suite `tests/api/passkeys.http.mjs`.

import { describe, expect, it } from "vitest";
import { isoBase64URL } from "@simplewebauthn/server/helpers";
import { createRegistrationFixture } from "../../tests/support/passkey-registration";
import {
  buildRegistrationOptions,
  canonicalBase64Url,
  verifyPasskeyRegistration,
  webAuthnUserRef,
} from "./registration";
import type { PasskeyRegistrationInput } from "./registration";

const ORIGIN = "https://liteclock.midominio.com";
const RP_ID = "liteclock.midominio.com";
const USER = "dev-user-trabajador";
const USER_REF = webAuthnUserRef(USER);

type FixtureInput = {
  challenge?: string;
  origin?: string;
  rpId?: string;
  userHandle?: string;
  flags?: number;
  counter?: number;
};

/** Credencial de registro sintética con los valores correctos por defecto. */
async function credential(overrides: FixtureInput = {}) {
  return createRegistrationFixture({
    challenge: "ch-bueno",
    origin: ORIGIN,
    rpId: RP_ID,
    userHandle: USER_REF,
    ...overrides,
  });
}

/** Verificación con la sesión y dominio correctos, con posibilidad de una desficiente. */
function verify(
  fixture: { response: unknown },
  input: Partial<PasskeyRegistrationInput> = {},
): ReturnType<typeof verifyPasskeyRegistration> {
  return verifyPasskeyRegistration({
    credential: fixture.response,
    expectedChallenge: "ch-bueno",
    expectedOrigin: ORIGIN,
    expectedRpId: RP_ID,
    sessionUserRef: USER_REF,
    ...input,
  });
}

/** Alinea la decisión con `fail()`: corta el tipo para las aserciones siguientes. */
function expectRejected(outcome: Awaited<ReturnType<typeof verifyPasskeyRegistration>>) {
  if (outcome.ok) throw new Error("el escenario debió rechazarse");
  return outcome;
}

describe("opciones de registro", () => {
  it("exige userVerification required y residentKey preferred", async () => {
    const options = await buildRegistrationOptions({
      rpId: RP_ID,
      userId: USER,
      userName: "trabajador@ejemplo.invalid",
      userDisplayName: "Trabajadora",
      challenge: "ch-bueno",
      excludeCredentials: [],
    });
    expect(options.authenticatorSelection?.userVerification).toBe("required");
    expect(options.authenticatorSelection?.residentKey).toBe("preferred");
    expect(options.rp.name).toBe("LiteClock");
    expect(options.rp.id).toBe(RP_ID);
    expect(options.timeout).toBe(60_000);
  });

  it("ata el userID al usuario de la sesión y lista las credenciales conocidas", async () => {
    const options = await buildRegistrationOptions({
      rpId: RP_ID,
      userId: USER,
      userName: "trabajador@ejemplo.invalid",
      userDisplayName: "Trabajadora",
      challenge: "ch-bueno",
      excludeCredentials: [{ id: "cred-conocida" }],
    });
    expect(options.user.id).toBe(USER_REF);
    expect(options.user.name).toBe("trabajador@ejemplo.invalid");
    expect(options.user.displayName).toBe("Trabajadora");
    // La librería canónica el challenge (UTF-8 → base64url sin padding): es el valor
    // exacto que el navegador devolverá en `clientDataJSON`.
    expect(options.challenge).toBe(isoBase64URL.fromBuffer(new TextEncoder().encode("ch-bueno")));
    expect(options.attestation).toBe("none");
    expect(options.excludeCredentials).toEqual([{ id: "cred-conocida", type: "public-key" }]);
    expect(options.pubKeyCredParams?.map((param) => param.alg)).toEqual(
      expect.arrayContaining([-8, -7, -257]),
    );
  });
});

describe("identificador de usuario y base64url", () => {
  it("canoniza en base64url el id del usuario de la sesión", () => {
    const expected = isoBase64URL.fromBuffer(new TextEncoder().encode(USER));
    expect(webAuthnUserRef(USER)).toBe(expected);
  });

  it("quita el padding y deja canónicos los valores válidos", () => {
    expect(canonicalBase64Url("abc")).toBe("abc");
    // La librería es tolerante con caracteres ajenos a base64url ('@', '/', '='):
    // la comparación de binding usa la forma canónica de ambos lados, así que dos
    // escrituras de los mismos bytes comparan iguales y el padding no rompe nada.
    expect(canonicalBase64Url("Y2gtYnVlbm8=")).toBe("Y2gtYnVlbm8");
    expect(canonicalBase64Url("YQ==")).toBe("YQ");
  });
});

describe("registro feliz", () => {
  it("acepta la credencial correcta con contador 0", async () => {
    const fixture = await credential({ counter: 0 });
    const outcome = await verify(fixture);
    if (!outcome.ok) throw new Error("el registro correcto debió aceptarse");
    expect(outcome.passkey.credentialId).toBe(fixture.credentialId);
    expect(outcome.passkey.counter).toBe(0);
    // La clave pública se entrega al servidor para la base, no al cliente: la
    // respuesta 201 sale de `PasskeyView`, que no la incluye.
    expect(outcome.passkey.publicKey.length).toBeGreaterThan(0);
    expect(outcome.passkey.deviceType).toBe("singleDevice");
    expect(outcome.passkey.backedUp).toBe(false);
    expect(outcome.passkey.transports).toEqual(["internal", "hybrid"]);
    expect(outcome.passkey.aaguid).toBe("00000000-0000-0000-0000-000000000000");
  });

  it("acepta una credencial con respaldo y contador distinto de cero", async () => {
    const fixture = await credential({ flags: 0x5d, counter: 2 });
    const outcome = await verify(fixture);
    if (!outcome.ok) throw new Error("el registro con respaldo debió aceptarse");
    expect(outcome.passkey.deviceType).toBe("multiDevice");
    expect(outcome.passkey.backedUp).toBe(true);
    expect(outcome.passkey.counter).toBe(2);
  });
});

describe("rechazos del registro", () => {
  it("rechaza un challenge que no coincide", async () => {
    const fixture = await credential({ challenge: "ch-de-otra-ceremonia" });
    const outcome = expectRejected(await verify(fixture, { expectedChallenge: "ch-bueno" }));
    expect(outcome.status).toBe(400);
    expect(outcome.code).toBe("INVALID_INPUT");
    expect(outcome.message).toMatch(/challenge/);
  });

  it("rechaza un origen distinto del de esta aplicación", async () => {
    const fixture = await credential({ origin: "https://atacante.example" });
    const outcome = expectRejected(await verify(fixture));
    expect(outcome.status).toBe(400);
    expect(outcome.code).toBe("INVALID_INPUT");
    expect(outcome.message).toMatch(/aplicación/);
  });

  it("rechaza un rpID que no es el dominio actual", async () => {
    const fixture = await credential({ rpId: "atacante.example" });
    const outcome = expectRejected(await verify(fixture));
    expect(outcome.status).toBe(400);
    expect(outcome.code).toBe("INVALID_INPUT");
    expect(outcome.message).toMatch(/dominio/);
  });

  it("rechaza una credencial sin verificación de usuario", async () => {
    const fixture = await credential({ flags: 0x41 });
    const outcome = expectRejected(await verify(fixture));
    expect(outcome.status).toBe(400);
    expect(outcome.message).toMatch(/verificar la identidad/);
  });

  it("rechaza una credencial sin presencia del usuario", async () => {
    const fixture = await credential({ flags: 0x44 });
    const outcome = expectRejected(await verify(fixture));
    expect(outcome.status).toBe(400);
    expect(outcome.message).toMatch(/presencia/);
  });

  it("rechaza un userHandle de otro usuario (403)", async () => {
    const fixture = await credential({
      userHandle: webAuthnUserRef("dev-user-otro"),
    });
    const outcome = expectRejected(await verify(fixture));
    expect(outcome.status).toBe(403);
    expect(outcome.code).toBe("FORBIDDEN");
    expect(outcome.message).toMatch(/otro usuario/);
  });

  it("rechaza una respuesta sin forma de credencial (400)", async () => {
    const outcome = expectRejected(await verify({ response: "no-es-objeto" }));
    expect(outcome.status).toBe(400);
    expect(outcome.message).toMatch(/formato/);
  });
});
