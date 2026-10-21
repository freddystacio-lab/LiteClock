import { describe, expect, it } from "vitest";
import { qrSvg } from "../src/lib/qr/draw";
import {
  QR_TOKEN_REFRESH_MS,
  QR_TOKEN_TTL_MS,
  groupToken,
  localDeadline,
  remainingSeconds,
} from "../src/lib/qr/venue";

describe("dibujo del QR del local", () => {
  it("genera un SVG con el token", () => {
    const svg = qrSvg("abc123");
    expect(svg.startsWith("<svg")).toBe(true);
    expect(svg.endsWith("</svg>")).toBe(true);
  });

  it("genera un SVG distinto para cada token", () => {
    expect(qrSvg("token-a")).not.toBe(qrSvg("token-b"));
  });

  it("rechaza un token con un formato inesperado", () => {
    expect(() => qrSvg("")).toThrow();
    expect(() => qrSvg("<script>alert(1)</script>")).toThrow();
    expect(() => qrSvg("con espacio")).toThrow();
  });

  it("dibuja la zona silenciosa de 4 módulos que pide el estándar", () => {
    // Sin zona silenciosa el escáner del teléfono no encuentra el código: el
    // margen de `createSvgTag` va en las mismas unidades que el módulo.
    const svg = qrSvg("abc123");
    const inicio = svg.match(/d="M([\d.]+),([\d.]+)/);
    expect(inicio).not.toBeNull();
    expect(Number(inicio![1])).toBeGreaterThanOrEqual(40);
    expect(Number(inicio![2])).toBeGreaterThanOrEqual(40);
  });
});

describe("reglas de la pantalla QR del local", () => {
  it("el token vive 60 s y se renueva a la mitad", () => {
    expect(QR_TOKEN_TTL_MS).toBe(60_000);
    expect(QR_TOKEN_REFRESH_MS).toBe(30_000);
    expect(QR_TOKEN_REFRESH_MS * 2).toBe(QR_TOKEN_TTL_MS);
  });

  it("la cuenta regresiva cuenta hacia atrás y nunca baja de cero", () => {
    const received = 1_000_000;
    const deadline = localDeadline(received);
    expect(deadline).toBe(received + QR_TOKEN_TTL_MS);
    expect(remainingSeconds(deadline, received)).toBe(60);
    expect(remainingSeconds(deadline, received + 30_000)).toBe(30);
    expect(remainingSeconds(deadline, received + 90_000)).toBe(0);
  });

  it("agrupa el token en bloques legibles a distancia", () => {
    expect(groupToken("abcdefghij")).toBe("abcdefgh ij");
    expect(groupToken("abc")).toBe("abc");
  });
});
