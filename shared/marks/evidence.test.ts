import { describe, expect, it } from "vitest";
import { hashPassword } from "better-auth/crypto";
import { parseEvidence, verifyEvidence, evidenceForStorage } from "./evidence";
import { QR_METHOD_DISABLED, QR_METHOD_DISABLED_MESSAGE } from "./contracts";

const now = 1_700_000_000_000;
const base = {
  staffId: "staff-1",
  venueId: "venue-a",
  now,
  expectedOrigin: "http://localhost:5103",
  expectedRpId: "localhost",
  expectedChallenge: "challenge-emitido",
  passkey: null,
  qrToken: null,
  pinCredential: null,
};

describe("evidencia de la marca", () => {
  it("valida la forma de la evidencia según el método", () => {
    expect(parseEvidence("pin", { pin: "3456" })).toEqual({ pin: "3456" });
    expect(parseEvidence("pin", { pin: "3456", extra: true })).toBeNull();
    expect(parseEvidence("qr_biometric", { qrToken: "abc", userVerified: true })).toEqual({
      qrToken: "abc",
      userVerified: true,
    });
    expect(parseEvidence("qr_biometric", { qrToken: "abc" })).toBeNull();
    expect(parseEvidence("passkey", { credentialId: "c" })).toBeNull();
  });

  it("rechaza el QR sin verificación biométrica con el método deshabilitado", async () => {
    // Con el método deshabilitado, `userVerified: false` recibe el mismo
    // rechazo: ninguna combinación de campos del cliente abre la marca.
    const outcome = await verifyEvidence({
      ...base,
      method: "qr_biometric",
      evidence: { qrToken: "abc", userVerified: false },
    });
    expect(outcome).toMatchObject({
      ok: false,
      status: 409,
      code: "CONFLICT",
      message: QR_METHOD_DISABLED_MESSAGE,
      effect: { kind: "none" },
    });
  });

  it("rechaza el QR con token válido y userVerified=true mientras el método está deshabilitado", async () => {
    // Tarjeta 13: `userVerified` viene del cliente y nunca constituye prueba,
    // así que la garantía `medium` no se otorga aunque el token sea vigente.
    expect(QR_METHOD_DISABLED).toBe(true);
    const outcome = await verifyEvidence({
      ...base,
      method: "qr_biometric",
      evidence: { qrToken: "abc", userVerified: true },
      qrToken: { id: "qr-1", venueId: "venue-a", expiresAt: now + 30_000, usedAt: null },
    });
    expect(outcome).toMatchObject({
      ok: false,
      status: 409,
      code: "CONFLICT",
      message: QR_METHOD_DISABLED_MESSAGE,
    });
    expect(outcome).toMatchObject({ effect: { kind: "none" } });
  });

  it("no evalúa el token cuando el método QR está deshabilitado", async () => {
    // El rechazo ocurre antes de mirar la fila del token: tampoco se revela su
    // estado (vigente, usado, de otra sede o inexistente).
    for (const qrToken of [
      { id: "qr-2", venueId: "venue-b", expiresAt: now + 30_000, usedAt: null },
      { id: "qr-3", venueId: "venue-a", expiresAt: now + 30_000, usedAt: now },
      null,
    ]) {
      const outcome = await verifyEvidence({
        ...base,
        method: "qr_biometric",
        evidence: { qrToken: "abc", userVerified: true },
        qrToken,
      });
      expect(outcome).toMatchObject({
        ok: false,
        status: 409,
        code: "CONFLICT",
        message: QR_METHOD_DISABLED_MESSAGE,
        effect: { kind: "none" },
      });
    }
  });

  it("rechaza el PIN incorrecto y deja el fallo registrado", async () => {
    const outcome = await verifyEvidence({
      ...base,
      method: "pin",
      evidence: { pin: "0000" },
      pinCredential: {
        pinHash: await hashPassword("3456"),
        failedAttempts: 0,
        lockedUntil: null,
      },
    });
    expect(outcome).toMatchObject({ ok: false, status: 409, code: "CONFLICT" });
    expect(outcome.effect).toMatchObject({
      kind: "register_pin_failure",
      failedAttempts: 1,
      lockedUntil: null,
    });
  });

  it("acepta el PIN correcto con garantía baja", async () => {
    const outcome = await verifyEvidence({
      ...base,
      method: "pin",
      evidence: { pin: "3456" },
      pinCredential: {
        pinHash: await hashPassword("3456"),
        failedAttempts: 3,
        lockedUntil: null,
      },
    });
    expect(outcome).toMatchObject({ ok: true, assurance: "low" });
    expect(outcome.effect).toEqual({ kind: "reset_pin" });
  });
});

describe("evidencia que se persiste en la base", () => {
  it("el PIN nunca se guarda, ni en la marca online ni en la sincronizada", () => {
    // Tarjeta 13: la verificación ocurrió en memoria; `marks.evidence` no lleva
    // el PIN de las filas de ese método.
    expect(evidenceForStorage("pin", { pin: "3456" })).toBeNull();
  });

  it("la aserción de la passkey se conserva: no guarda secretos", () => {
    const evidence = {
      credentialId: "cred-1",
      clientDataJSON: "client-data",
      authenticatorData: "auth-data",
      signature: "firma",
    };
    expect(evidenceForStorage("passkey", evidence)).toBe(evidence);
  });

  it("el método QR deshabilitado no persiste evidencia", () => {
    expect(evidenceForStorage("qr_biometric", { qrToken: "abc", userVerified: true })).toBeNull();
  });
});
