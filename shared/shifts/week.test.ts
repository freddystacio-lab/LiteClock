import { describe, expect, it } from "vitest";
import { venueDateParts } from "./timezone";
import { startOfVenueWeek, venueWeekWindows } from "./week";

const TZ = "America/Santiago";

describe("semanas de la sede", () => {
  it("la semana empieza el lunes a las 00:00 de la sede", () => {
    // Miércoles 21 oct 2026, 12:30 en Santiago.
    const start = startOfVenueWeek(Date.UTC(2026, 9, 21, 15, 30), TZ);
    expect(start).toBe(Date.UTC(2026, 9, 19, 3, 0, 0));
    expect(venueDateParts(start, TZ)).toMatchObject({ hour: 0, minute: 0, weekday: 1 });
  });

  it("el domingo sigue en la semana que empezó el lunes", () => {
    // Domingo 25 oct 2026, 10:00 en Santiago.
    const start = startOfVenueWeek(Date.UTC(2026, 9, 25, 13, 0), TZ);
    expect(start).toBe(Date.UTC(2026, 9, 19, 3, 0, 0));
  });

  it("la semana anterior y la próxima no se pisan", () => {
    const windows = venueWeekWindows(Date.UTC(2026, 9, 21, 15, 30), TZ);
    expect(windows.previous).toEqual({
      from: Date.UTC(2026, 9, 12, 3, 0, 0),
      to: Date.UTC(2026, 9, 19, 3, 0, 0),
    });
    expect(windows.next).toEqual({
      from: Date.UTC(2026, 9, 26, 3, 0, 0),
      to: Date.UTC(2026, 10, 2, 3, 0, 0),
    });
  });

  it("las ventanas empiezan y acaban a medianoche de la sede", () => {
    const windows = venueWeekWindows(Date.UTC(2026, 9, 21, 15, 30), TZ);
    for (const window of [windows.previous, windows.next]) {
      expect(venueDateParts(window.from, TZ)).toMatchObject({ hour: 0, minute: 0, weekday: 1 });
      expect(venueDateParts(window.to, TZ)).toMatchObject({ hour: 0, minute: 0, weekday: 1 });
      expect(window.to).toBeGreaterThan(window.from);
    }
  });

  it("respeta el cambio de horario de la sede", () => {
    // Entre abril y septiembre Santiago está en UTC-4: el lunes 00:00 local es 04:00 UTC.
    const windows = venueWeekWindows(Date.UTC(2026, 5, 17, 15, 30), TZ);
    expect(windows.previous.from).toBe(Date.UTC(2026, 5, 8, 4, 0, 0));
    expect(windows.next.from).toBe(Date.UTC(2026, 5, 22, 4, 0, 0));
  });
});
