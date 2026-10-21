import { describe, expect, it } from "vitest";
import { hashPassword } from "better-auth/crypto";
import { parseEvidence, verifyEvidence } from "./evidence";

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

  it("exige verificación biométrica en el método QR", async () => {
    const outcome = await verifyEvidence({
      ...base,
      method: "qr_biometric",
      evidence: { qrToken: "abc", userVerified: false },
    });
    expect(outcome).toMatchObject({ ok: false, status: 409, code: "CONFLICT" });
  });

  it("consume el token QR válido de la misma sede", async () => {
    const outcome = await verifyEvidence({
      ...base,
      method: "qr_biometric",
      evidence: { qrToken: "abc", userVerified: true },
      qrToken: { id: "qr-1", venueId: "venue-a", expiresAt: now + 30_000, usedAt: null },
    });
    expect(outcome).toMatchObject({ ok: true, assurance: "medium" });
    expect(outcome.effect).toEqual({ kind: "consume_qr", tokenId: "qr-1" });
  });

  it("rechaza el token QR de otra sede", async () => {
    const outcome = await verifyEvidence({
      ...base,
      method: "qr_biometric",
      evidence: { qrToken: "abc", userVerified: true },
      qrToken: { id: "qr-2", venueId: "venue-b", expiresAt: now + 30_000, usedAt: null },
    });
    expect(outcome).toMatchObject({ ok: false, status: 403, code: "FORBIDDEN" });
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
