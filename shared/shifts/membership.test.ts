import { describe, expect, it } from "vitest";
import { isActiveMemberOfVenue, SHIFT_MEMBER_MESSAGE } from "./membership";

describe("pertenencia a la sede", () => {
  it("acepta a un miembro activo de la sede", () => {
    const membership = { venueId: "venue-centro", memberActive: true, staffActive: true };
    expect(isActiveMemberOfVenue(membership, "venue-centro")).toBe(true);
  });

  it("rechaza a quien es miembro de otra sede", () => {
    const membership = { venueId: "venue-norte", memberActive: true, staffActive: true };
    expect(isActiveMemberOfVenue(membership, "venue-centro")).toBe(false);
  });

  it("rechaza a una membresía dada de baja", () => {
    const membership = { venueId: "venue-centro", memberActive: false, staffActive: true };
    expect(isActiveMemberOfVenue(membership, "venue-centro")).toBe(false);
  });

  it("rechaza a un personal que ya no está activo", () => {
    const membership = { venueId: "venue-centro", memberActive: true, staffActive: false };
    expect(isActiveMemberOfVenue(membership, "venue-centro")).toBe(false);
  });

  it("rechaza cuando no hay membresía", () => {
    expect(isActiveMemberOfVenue(null, "venue-centro")).toBe(false);
  });

  it("el mensaje no revela datos de otras sedes", () => {
    expect(SHIFT_MEMBER_MESSAGE).toContain("no pertenece");
  });
});
