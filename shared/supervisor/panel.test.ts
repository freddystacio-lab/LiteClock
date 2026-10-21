import { describe, expect, it } from "vitest";
import {
  BEHALF_ASSURANCE,
  BEHALF_DEVICE_ID,
  hasPendingChange,
  isFlagged,
  markFlags,
  previousValuesFor,
  valuesToApply,
} from "./panel";

const baseMark = {
  offline: false,
  clockSkewSeconds: 0,
  createdByStaffId: null,
  deviceId: "dev-device-1",
  assurance: "high" as const,
};

describe("distintivos del panel de supervisor", () => {
  it("una marca limpia no necesita atención", () => {
    const flags = markFlags(baseMark);
    expect(isFlagged(flags)).toBe(false);
    expect(flags).toEqual({ offline: false, behalf: false, skew: false, lowAssurance: false });
  });

  it("la marca offline queda llamativa", () => {
    expect(markFlags({ ...baseMark, offline: true }).offline).toBe(true);
    expect(isFlagged(markFlags({ ...baseMark, offline: true }))).toBe(true);
  });

  it("la marca en behalf queda llamativa por creador o device_id", () => {
    expect(markFlags({ ...baseMark, createdByStaffId: "dev-staff-supervisor" }).behalf).toBe(true);
    expect(
      markFlags({ ...baseMark, deviceId: BEHALF_DEVICE_ID, createdByStaffId: null }).behalf,
    ).toBe(true);
    expect(isFlagged(markFlags({ ...baseMark, deviceId: BEHALF_DEVICE_ID }))).toBe(true);
  });

  it("la desviación de reloj es llamativa sobre 5 minutos, con signo o sin él", () => {
    expect(markFlags({ ...baseMark, clockSkewSeconds: 301 }).skew).toBe(true);
    expect(markFlags({ ...baseMark, clockSkewSeconds: -301 }).skew).toBe(true);
    expect(markFlags({ ...baseMark, clockSkewSeconds: 300 }).skew).toBe(false);
    expect(markFlags({ ...baseMark, clockSkewSeconds: null }).skew).toBe(false);
  });

  it("la garantía baja es llamativa", () => {
    const flags = markFlags({ ...baseMark, assurance: "low" });
    expect(flags.lowAssurance).toBe(true);
    expect(isFlagged(flags)).toBe(true);
    expect(markFlags({ ...baseMark, assurance: "medium" }).lowAssurance).toBe(false);
  });
});

describe("aplicación de una corrección", () => {
  const marca = { markedAt: 1_000, kind: "entry" as const };

  it("una corrección que no cambia nada no es aplicable", () => {
    expect(hasPendingChange({})).toBe(false);
    expect(hasPendingChange({ markedAt: undefined, kind: undefined })).toBe(false);
    expect(valuesToApply(marca, {})).toBeNull();
  });

  it("aplica la nueva hora y deja el resto igual", () => {
    expect(valuesToApply(marca, { markedAt: 2_000 })).toEqual({ markedAt: 2_000 });
  });

  it("aplica el nuevo tipo y deja la hora", () => {
    expect(valuesToApply(marca, { kind: "exit" })).toEqual({ kind: "exit" });
  });

  it("aplica hora y tipo juntos", () => {
    expect(valuesToApply(marca, { markedAt: 2_000, kind: "exit" })).toEqual({
      markedAt: 2_000,
      kind: "exit",
    });
  });

  it("los valores previos solo incluyen lo que la corrección cambia", () => {
    expect(previousValuesFor(marca, { markedAt: 2_000 })).toEqual({ markedAt: 1_000 });
    expect(previousValuesFor(marca, { kind: "exit" })).toEqual({ kind: "entry" });
    expect(previousValuesFor(marca, { markedAt: 2_000, kind: "exit" })).toEqual({
      markedAt: 1_000,
      kind: "entry",
    });
  });

  it("la garantía de una marca en behalf nunca supera la baja", () => {
    expect(BEHALF_ASSURANCE).toBe("low");
  });
});
