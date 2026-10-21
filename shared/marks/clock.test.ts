import { describe, expect, it } from "vitest";
import { clockSkewSeconds, exceedsSkewLimit, skewNote } from "./clock";

describe("desviación de reloj", () => {
  it("calcula la diferencia entre el servidor y el cliente", () => {
    expect(clockSkewSeconds(1_700_000_000_000, 1_700_000_000_000)).toBe(0);
    expect(clockSkewSeconds(1_700_000_060_000, 1_700_000_000_000)).toBe(60);
  });

  it("admite desviaciones negativas cuando el reloj del cliente va adelantado", () => {
    expect(clockSkewSeconds(1_700_000_000_000, 1_700_000_030_000)).toBe(-30);
  });

  it("no hay desviación si el cliente no envió su hora", () => {
    expect(clockSkewSeconds(1_700_000_000_000, null)).toBeNull();
    expect(clockSkewSeconds(1_700_000_000_000, undefined)).toBeNull();
  });

  it("solo anota la marca cuando la desviación supera 300 s", () => {
    expect(exceedsSkewLimit(300)).toBe(false);
    expect(exceedsSkewLimit(-300)).toBe(false);
    expect(exceedsSkewLimit(301)).toBe(true);
    expect(exceedsSkewLimit(-301)).toBe(true);
    expect(exceedsSkewLimit(null)).toBe(false);
  });

  it("describe la desviación en la nota", () => {
    expect(skewNote(420)).toContain("420 s");
    expect(skewNote(-420)).toContain("420 s");
  });
});
