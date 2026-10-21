import { describe, expect, it } from "vitest";
import { evaluateQrToken, hashQrToken } from "./qr";

const now = 1_700_000_000_000;

describe("token QR dinámico", () => {
  it("hashea el token de forma determinista", async () => {
    const hash = await hashQrToken("token-de-prueba");
    expect(hash).toHaveLength(64);
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(await hashQrToken("token-de-prueba")).toBe(hash);
    expect(await hashQrToken("otro-token")).not.toBe(hash);
  });

  it("acepta un token vigente de la misma sede", () => {
    const decision = evaluateQrToken(
      { id: "qr-1", venueId: "venue-a", expiresAt: now + 30_000, usedAt: null },
      "venue-a",
      now,
    );
    expect(decision.ok).toBe(true);
  });

  it("rechaza un token inexistente", () => {
    const decision = evaluateQrToken(null, "venue-a", now);
    expect(decision).toMatchObject({ ok: false, status: 409, code: "CONFLICT" });
  });

  it("rechaza un token de otra sede con 403", () => {
    const decision = evaluateQrToken(
      { id: "qr-2", venueId: "venue-b", expiresAt: now + 30_000, usedAt: null },
      "venue-a",
      now,
    );
    expect(decision).toMatchObject({ ok: false, status: 403, code: "FORBIDDEN" });
  });

  it("rechaza un token ya usado", () => {
    const decision = evaluateQrToken(
      { id: "qr-3", venueId: "venue-a", expiresAt: now + 30_000, usedAt: now - 1_000 },
      "venue-a",
      now,
    );
    expect(decision).toMatchObject({ ok: false, status: 409, code: "CONFLICT" });
  });

  it("rechaza un token expirado", () => {
    const decision = evaluateQrToken(
      { id: "qr-4", venueId: "venue-a", expiresAt: now, usedAt: null },
      "venue-a",
      now,
    );
    expect(decision).toMatchObject({ ok: false, status: 409, code: "CONFLICT" });
  });
});
