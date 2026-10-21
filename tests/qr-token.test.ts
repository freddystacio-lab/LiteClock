import { describe, expect, it } from "vitest";
import { extractQrToken } from "../src/lib/qr/token";

describe("token del QR del local", () => {
  it("acepta el token solo", () => {
    expect(extractQrToken("abc123")).toBe("abc123");
    expect(extractQrToken("  abc123\n")).toBe("abc123");
  });

  it("acepta un JSON con token", () => {
    expect(extractQrToken('{"qrToken":"abc123"}')).toBe("abc123");
    expect(extractQrToken('{"token":"abc123"}')).toBe("abc123");
  });

  it("acepta una URL con el token en la query", () => {
    expect(extractQrToken("https://liteclock.app/qr?token=abc123")).toBe("abc123");
    expect(extractQrToken("https://liteclock.app/qr?qrToken=abc123")).toBe("abc123");
  });

  it("rechaza lo que no es un código de LiteClock", () => {
    expect(extractQrToken("")).toBeNull();
    expect(extractQrToken("   ")).toBeNull();
    expect(extractQrToken("{}")).toBeNull();
    expect(extractQrToken('{"otro":"abc123"}')).toBeNull();
    expect(extractQrToken("https://liteclock.app/qr")).toBeNull();
  });
});
