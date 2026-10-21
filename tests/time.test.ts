import { describe, expect, it } from "vitest";
import {
  assuranceLabel,
  assuranceTone,
  formatClockTime,
  formatDateTime,
  formatRelativeTime,
  markKindLabel,
} from "../src/lib/time";

/** 2024-03-05T14:35:00Z */
const INSTANT = Date.UTC(2024, 2, 5, 14, 35, 0);

describe("formato de hora", () => {
  it("muestra la hora en formato 24 h", () => {
    expect(formatClockTime(INSTANT, "UTC")).toBe("14:35");
    expect(formatClockTime(Date.UTC(2024, 2, 5, 9, 5, 0), "UTC")).toBe("09:05");
    expect(formatClockTime(Date.UTC(2024, 2, 5, 0, 0, 0), "UTC")).toBe("00:00");
  });

  it("muestra la fecha junto a la hora", () => {
    expect(formatDateTime(INSTANT, "UTC")).toContain("2024");
    expect(formatDateTime(INSTANT, "UTC")).toContain("14:35");
  });

  it("muestra la distancia en el tiempo", () => {
    expect(formatRelativeTime(INSTANT - 3 * 60 * 1000, INSTANT)).toContain("3");
    expect(formatRelativeTime(INSTANT - 2 * 60 * 60 * 1000, INSTANT)).toContain("2");
    expect(formatRelativeTime(INSTANT - 3 * 24 * 60 * 60 * 1000, INSTANT)).toContain("3");
  });
});

describe("garantía de la marca", () => {
  it("traduce la garantía del servidor a un texto legible", () => {
    expect(assuranceLabel("high")).toBe("Alta");
    expect(assuranceLabel("medium")).toBe("Media");
    expect(assuranceLabel("low")).toBe("Baja");
  });

  it("asocia un color a cada garantía", () => {
    expect(assuranceTone("high")).toBe("alta");
    expect(assuranceTone("medium")).toBe("media");
    expect(assuranceTone("low")).toBe("baja");
  });

  it("traduce el tipo de marca", () => {
    expect(markKindLabel("entry")).toBe("Entrada");
    expect(markKindLabel("exit")).toBe("Salida");
  });
});
