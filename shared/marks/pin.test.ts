import { describe, expect, it } from "vitest";
import { hashPassword } from "better-auth/crypto";
import { isPinLocked, verifyPin } from "./pin";

const now = 1_700_000_000_000;

async function credential(pin: string, failedAttempts = 0, lockedUntil: number | null = null) {
  return {
    pinHash: await hashPassword(pin),
    failedAttempts,
    lockedUntil,
  };
}

describe("PIN de terminal compartido", () => {
  it("acepta el PIN correcto y reinicia el contador de fallos", async () => {
    const row = await credential("3456", 2);
    const decision = await verifyPin("3456", row, now);
    expect(decision.ok).toBe(true);
    expect(decision.effect).toEqual({ kind: "reset_pin" });
  });

  it("rechaza el PIN incorrecto y suma el intento fallido", async () => {
    const row = await credential("3456", 2);
    const decision = await verifyPin("0000", row, now);
    expect(decision).toMatchObject({ ok: false, status: 409, code: "CONFLICT" });
    expect(decision.effect).toEqual({
      kind: "register_pin_failure",
      failedAttempts: 3,
      lockedUntil: null,
    });
  });

  it("bloquea 15 minutos en el quinto fallo", async () => {
    const row = await credential("3456", 4);
    const decision = await verifyPin("0000", row, now);
    expect(decision.ok).toBe(false);
    expect(decision.effect).toMatchObject({ kind: "register_pin_failure", failedAttempts: 5 });
    const lockedUntil = (decision.effect as { lockedUntil: number | null }).lockedUntil;
    expect(lockedUntil).toBe(now + 15 * 60 * 1000);
  });

  it("rechaza cualquier PIN mientras el bloqueo sigue vigente", async () => {
    const row = await credential("3456", 5, now + 60_000);
    expect(isPinLocked(row, now)).toBe(true);
    const decision = await verifyPin("3456", row, now);
    expect(decision).toMatchObject({ ok: false, status: 429, code: "RATE_LIMITED" });
    expect(decision.effect).toMatchObject({ kind: "register_pin_failure", failedAttempts: 5 });
  });

  it("vuelve a aceptar el PIN cuando el bloqueo expiró", async () => {
    const row = await credential("3456", 5, now - 1);
    expect(isPinLocked(row, now)).toBe(false);
    const decision = await verifyPin("3456", row, now);
    expect(decision.ok).toBe(true);
  });

  it("rechaza cuando el trabajador no tiene PIN configurado", async () => {
    const decision = await verifyPin("3456", null, now);
    expect(decision).toMatchObject({ ok: false, status: 409, code: "CONFLICT" });
  });
});
