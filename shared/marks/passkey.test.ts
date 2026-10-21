import { describe, expect, it } from "vitest";
import { createPasskeyFixture } from "../../tests/support/passkey";
import { canonicalChallenge, challengeFromEvidence, verifyPasskeyAssertion } from "./passkey";

const origin = "http://localhost:5103";
const rpId = "localhost";
const challenge = "Y2hhbGVuZ2UtdGVzdC1jaGFsbGVuZ2UtdGVzdC0xMjM0NTY3ODkw";

describe("aserción de passkey", () => {
  it("acepta una firma válida y devuelve el contador nuevo", async () => {
    const fixture = await createPasskeyFixture();
    const assertion = await fixture.assertion({ challenge, origin, rpId, counter: 7 });
    const decision = await verifyPasskeyAssertion({
      row: {
        id: "passkey-1",
        staffId: "staff-1",
        credentialId: fixture.credentialId,
        publicKey: fixture.publicKey,
        counter: 3,
      },
      evidence: { credentialId: fixture.credentialId, ...assertion },
      staffId: "staff-1",
      expectedOrigin: origin,
      expectedRpId: rpId,
      expectedChallenge: challenge,
    });
    expect(decision.ok).toBe(true);
    expect(decision.effect).toEqual({
      kind: "advance_counter",
      passkeyId: "passkey-1",
      newCounter: 7,
    });
  });

  it("acepta el contador 0 en la credencial y en la aserción sin avanzar el contador", async () => {
    const fixture = await createPasskeyFixture();
    const assertion = await fixture.assertion({ challenge, origin, rpId, counter: 0 });
    const decision = await verifyPasskeyAssertion({
      row: {
        id: "passkey-1",
        staffId: "staff-1",
        credentialId: fixture.credentialId,
        publicKey: fixture.publicKey,
        counter: 0,
      },
      evidence: { credentialId: fixture.credentialId, ...assertion },
      staffId: "staff-1",
      expectedOrigin: origin,
      expectedRpId: rpId,
      expectedChallenge: challenge,
    });
    expect(decision.ok).toBe(true);
    expect(decision.effect).toEqual({ kind: "none" });
  });

  it("rechaza una firma manipulada", async () => {
    const fixture = await createPasskeyFixture();
    const assertion = await fixture.assertion({ challenge, origin, rpId, counter: 1 });
    const decision = await verifyPasskeyAssertion({
      row: {
        id: "passkey-1",
        staffId: "staff-1",
        credentialId: fixture.credentialId,
        publicKey: fixture.publicKey,
        counter: 0,
      },
      evidence: {
        credentialId: fixture.credentialId,
        ...assertion,
        signature: `${assertion.signature.slice(0, -6)}AAAAAA`,
      },
      staffId: "staff-1",
      expectedOrigin: origin,
      expectedRpId: rpId,
      expectedChallenge: challenge,
    });
    expect(decision).toMatchObject({ ok: false, status: 401, code: "UNAUTHENTICATED" });
  });

  it("rechaza un contador que retrocede", async () => {
    const fixture = await createPasskeyFixture();
    const assertion = await fixture.assertion({ challenge, origin, rpId, counter: 2 });
    const decision = await verifyPasskeyAssertion({
      row: {
        id: "passkey-1",
        staffId: "staff-1",
        credentialId: fixture.credentialId,
        publicKey: fixture.publicKey,
        counter: 5,
      },
      evidence: { credentialId: fixture.credentialId, ...assertion },
      staffId: "staff-1",
      expectedOrigin: origin,
      expectedRpId: rpId,
      expectedChallenge: challenge,
    });
    expect(decision).toMatchObject({ ok: false, status: 409, code: "CONFLICT" });
  });

  it("rechaza una credencial de otra persona", async () => {
    const fixture = await createPasskeyFixture();
    const assertion = await fixture.assertion({ challenge, origin, rpId, counter: 1 });
    const decision = await verifyPasskeyAssertion({
      row: {
        id: "passkey-1",
        staffId: "staff-1",
        credentialId: fixture.credentialId,
        publicKey: fixture.publicKey,
        counter: 0,
      },
      evidence: { credentialId: fixture.credentialId, ...assertion },
      staffId: "staff-2",
      expectedOrigin: origin,
      expectedRpId: rpId,
      expectedChallenge: challenge,
    });
    expect(decision).toMatchObject({ ok: false, status: 401, code: "UNAUTHENTICATED" });
  });

  it("rechaza una credencial no registrada", async () => {
    const fixture = await createPasskeyFixture();
    const assertion = await fixture.assertion({ challenge, origin, rpId, counter: 1 });
    const decision = await verifyPasskeyAssertion({
      row: null,
      evidence: { credentialId: fixture.credentialId, ...assertion },
      staffId: "staff-1",
      expectedOrigin: origin,
      expectedRpId: rpId,
      expectedChallenge: challenge,
    });
    expect(decision).toMatchObject({ ok: false, status: 401, code: "UNAUTHENTICATED" });
  });

  it("rechaza una aserción de otro origen", async () => {
    const fixture = await createPasskeyFixture();
    const assertion = await fixture.assertion({
      challenge,
      origin: "https://sitio-malicioso.invalid",
      rpId,
      counter: 1,
    });
    const decision = await verifyPasskeyAssertion({
      row: {
        id: "passkey-1",
        staffId: "staff-1",
        credentialId: fixture.credentialId,
        publicKey: fixture.publicKey,
        counter: 0,
      },
      evidence: { credentialId: fixture.credentialId, ...assertion },
      staffId: "staff-1",
      expectedOrigin: origin,
      expectedRpId: rpId,
      expectedChallenge: challenge,
    });
    expect(decision).toMatchObject({ ok: false, status: 401, code: "UNAUTHENTICATED" });
  });

  it("rechaza un challenge distinto del emitido por el servidor", async () => {
    const fixture = await createPasskeyFixture();
    const assertion = await fixture.assertion({ challenge, origin, rpId, counter: 1 });
    const decision = await verifyPasskeyAssertion({
      row: {
        id: "passkey-1",
        staffId: "staff-1",
        credentialId: fixture.credentialId,
        publicKey: fixture.publicKey,
        counter: 0,
      },
      evidence: { credentialId: fixture.credentialId, ...assertion },
      staffId: "staff-1",
      expectedOrigin: origin,
      expectedRpId: rpId,
      expectedChallenge: "challenge-que-no-emitio-el-servidor",
    });
    expect(decision).toMatchObject({ ok: false, status: 401, code: "UNAUTHENTICATED" });
  });

  it("rechaza una aserción sin challenge", async () => {
    const fixture = await createPasskeyFixture();
    const assertion = await fixture.assertion({ challenge: "", origin, rpId, counter: 1 });
    const decision = await verifyPasskeyAssertion({
      row: {
        id: "passkey-1",
        staffId: "staff-1",
        credentialId: fixture.credentialId,
        publicKey: fixture.publicKey,
        counter: 0,
      },
      evidence: { credentialId: fixture.credentialId, ...assertion },
      staffId: "staff-1",
      expectedOrigin: origin,
      expectedRpId: rpId,
      expectedChallenge: challenge,
    });
    expect(decision).toMatchObject({ ok: false, status: 401, code: "UNAUTHENTICATED" });
  });

  it("canonicaliza el challenge emitido en base64url", () => {
    expect(canonicalChallenge(challenge)).toBe(challenge);
    expect(canonicalChallenge("a".repeat(64))).toBe("a".repeat(64));
  });

  it("extrae el challenge de la evidencia y devuelve null si no lo tiene", async () => {
    const fixture = await createPasskeyFixture();
    const assertion = await fixture.assertion({ challenge, origin, rpId, counter: 1 });
    expect(challengeFromEvidence({ credentialId: fixture.credentialId, ...assertion })).toBe(
      challenge,
    );
    expect(
      challengeFromEvidence({
        credentialId: fixture.credentialId,
        ...assertion,
        clientDataJSON: "no-es-json",
      }),
    ).toBeNull();
  });
});
