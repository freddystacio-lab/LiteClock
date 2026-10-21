import { describe, expect, it } from "vitest";
import { isIdempotentReplay, isSameOwner, markResponse } from "./idempotency";
import type { MarkView } from "./contracts";

const mark: MarkView = {
  id: "mark-1",
  venueId: "venue-a",
  staffId: "staff-1",
  kind: "entry",
  method: "pin",
  assurance: "low",
  markedAt: 1_700_000_000_000,
  clientMarkedAt: 1_699_999_990_000,
  clockSkewSeconds: 10,
  offline: false,
  clientEventId: "event-1",
  deviceId: "device-1",
  note: null,
};

describe("idempotencia por clientEventId", () => {
  it("detecta la marca existente", () => {
    expect(isIdempotentReplay(mark)).toBe(true);
    expect(isIdempotentReplay(null)).toBe(false);
    expect(isIdempotentReplay(undefined)).toBe(false);
  });

  it("solo devuelve la marca a quien la creó", () => {
    expect(isSameOwner(mark, "staff-1", "venue-a")).toBe(true);
    expect(isSameOwner(mark, "staff-2", "venue-a")).toBe(false);
    expect(isSameOwner(mark, "staff-1", "venue-b")).toBe(false);
  });

  it("expone la respuesta con la forma exacta del contrato", () => {
    expect(markResponse(mark)).toEqual({
      id: "mark-1",
      kind: "entry",
      method: "pin",
      assurance: "low",
      markedAt: 1_700_000_000_000,
      offline: false,
      clockSkewSeconds: 10,
    });
  });
});
