import { describe, expect, it } from "vitest";
import {
  formatVenueClock,
  formatVenueDay,
  formatVenueRange,
  venueDateParts,
  venueDayKey,
  venueEpoch,
  venueEpochFromDayKey,
  venueEpochFromDayTime,
} from "./timezone";

const TZ = "America/Santiago";

describe("fechas en la zona de la sede", () => {
  it("descompone un instante en la hora local de la sede", () => {
    const parts = venueDateParts(Date.UTC(2026, 9, 21, 15, 30), TZ);
    expect(parts).toMatchObject({
      year: 2026,
      month: 10,
      day: 21,
      hour: 12,
      minute: 30,
      weekday: 3,
    });
  });

  it("usa el horario de verano de la sede", () => {
    // Enero en Santiago es UTC-3: las 09:00 locales son las 12:00 UTC.
    expect(venueEpoch(2026, 1, 15, 9, 0, TZ)).toBe(Date.UTC(2026, 0, 15, 12, 0, 0));
  });

  it("usa el horario de invierno de la sede", () => {
    // Junio en Santiago es UTC-4: las 09:00 locales son las 13:00 UTC.
    expect(venueEpoch(2026, 6, 15, 9, 0, TZ)).toBe(Date.UTC(2026, 5, 15, 13, 0, 0));
  });

  it("convierte la hora de pared de la sede en epoch", () => {
    const epoch = venueEpoch(2026, 10, 21, 9, 0, TZ);
    expect(venueDateParts(epoch, TZ)).toMatchObject({
      year: 2026,
      month: 10,
      day: 21,
      hour: 9,
      minute: 0,
    });
  });

  it("devuelve la clave del día en la sede", () => {
    // Las 23:00 del 20 oct en Santiago todavía son el 20 oct.
    expect(venueDayKey(Date.UTC(2026, 9, 21, 2, 0), TZ)).toBe("2026-10-20");
    expect(venueDayKey(Date.UTC(2026, 9, 21, 3, 0), TZ)).toBe("2026-10-21");
  });

  it("convierte un día y una hora de la sede en epoch", () => {
    expect(venueEpochFromDayTime("2026-10-21", "09:00", TZ)).toBe(Date.UTC(2026, 9, 21, 12, 0, 0));
  });

  it("convierte la medianoche de un día de la sede en epoch", () => {
    expect(venueEpochFromDayKey("2026-10-21", TZ)).toBe(Date.UTC(2026, 9, 21, 3, 0, 0));
  });

  it("formatea la hora de la sede en 24 h", () => {
    expect(formatVenueClock(Date.UTC(2026, 9, 21, 12, 58), TZ)).toBe("09:58");
    expect(formatVenueClock(Date.UTC(2026, 9, 21, 0, 5), TZ)).toBe("21:05");
  });

  it("formatea el día de la sede", () => {
    expect(formatVenueDay(Date.UTC(2026, 9, 19, 15, 0), TZ)).toBe("lun 19 oct");
  });

  it("formatea el rango horario de la sede", () => {
    const start = Date.UTC(2026, 9, 19, 12, 0);
    const end = Date.UTC(2026, 9, 19, 21, 0);
    expect(formatVenueRange(start, end, TZ)).toBe("09:00 – 18:00");
  });
});
