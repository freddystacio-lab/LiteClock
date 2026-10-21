import { describe, expect, it } from "vitest";
import { fromBase64, toBase64 } from "../src/lib/base64";
import {
  canonicalize,
  createDeviceSecret,
  markPayload,
  signPayload,
  verifyPayload,
} from "../src/lib/offline/signature";

describe("secreto del dispositivo", () => {
  it("es una clave no exportable", async () => {
    const secret = await createDeviceSecret();

    expect(secret.extractable).toBe(false);
    expect(secret.type).toBe("secret");
    expect(secret.usages).toContain("sign");
  });

  it("firma el mismo payload con la misma firma", async () => {
    const secret = await createDeviceSecret();
    const payload = markPayload({
      clientEventId: "evento-1",
      kind: "entry",
      method: "pin",
      deviceId: "device-1",
      clientMarkedAt: 1_700_000_000_000,
      evidence: { pin: "1234" },
    });

    const first = await signPayload(secret, payload);
    const second = await signPayload(secret, payload);

    expect(first).toBe(second);
    expect(await verifyPayload(secret, payload, first)).toBe(true);
  });

  it("firma distinto si cambia el payload", async () => {
    const secret = await createDeviceSecret();
    const payload = markPayload({
      clientEventId: "evento-1",
      kind: "entry",
      method: "pin",
      deviceId: "device-1",
      clientMarkedAt: 1_700_000_000_000,
      evidence: { pin: "1234" },
    });
    const changed = markPayload({
      clientEventId: "evento-2",
      kind: "entry",
      method: "pin",
      deviceId: "device-1",
      clientMarkedAt: 1_700_000_000_000,
      evidence: { pin: "1234" },
    });

    expect(await signPayload(secret, changed)).not.toBe(await signPayload(secret, payload));
    expect(await verifyPayload(secret, changed, await signPayload(secret, payload))).toBe(false);
  });
});

describe("serialización canónica", () => {
  it("no depende del orden de las claves", () => {
    expect(canonicalize({ b: 1, a: 2 })).toBe(canonicalize({ a: 2, b: 1 }));
  });

  it("distingue valores distintos", () => {
    expect(canonicalize({ a: 1 })).not.toBe(canonicalize({ a: 2 }));
  });
});

describe("base64", () => {
  it("ida y vuelta de bytes", () => {
    const bytes = new Uint8Array([0, 1, 250, 255]);
    expect(fromBase64(toBase64(bytes))).toEqual(bytes);
  });
});
