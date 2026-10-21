import { describe, expect, it } from "vitest";
import { isValidShiftRange, SHIFT_RANGE_MESSAGE } from "./range";

describe("rango horario del turno", () => {
  it("acepta un turno que termina después de empezar", () => {
    expect(isValidShiftRange(1_700_000_000_000, 1_700_003_600_000)).toBe(true);
  });

  it("acepta turnos de un minuto", () => {
    expect(isValidShiftRange(1_700_000_000_000, 1_700_000_060_000)).toBe(true);
  });

  it("rechaza un turno que termina exactamente cuando empieza", () => {
    expect(isValidShiftRange(1_700_000_000_000, 1_700_000_000_000)).toBe(false);
  });

  it("rechaza un turno que termina antes de empezar", () => {
    expect(isValidShiftRange(1_700_003_600_000, 1_700_000_000_000)).toBe(false);
  });

  it("rechaza instantes que no son números", () => {
    expect(isValidShiftRange(Number.NaN, 1_700_000_000_000)).toBe(false);
    expect(isValidShiftRange(1_700_000_000_000, Number.POSITIVE_INFINITY)).toBe(false);
  });

  it("el mensaje explica qué corregir", () => {
    expect(SHIFT_RANGE_MESSAGE).toContain("terminar después de empezar");
  });
});
