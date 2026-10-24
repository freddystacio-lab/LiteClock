/**
 * Inicio y fin de día de la sede (`venueDayStartMs` y `venueDayEndMs`, tarjeta 09).
 *
 * El punto crítico es el cambio de hora: sumar 86_400_000 ms a la medianoche corta o
 * alarga el día equivocado. En America/Santiago el reloj atrasa el domingo 2026-04-05 a
 * las 00:00 (sábado 2026-04-04 de 25 horas) y adelanta el domingo 2026-09-06 a la
 * medianoche: los rótulos 00:00–00:59:59.999 de ese domingo no existen, así que la
 * medianoche de un día puede no ser un instante real.
 */
import { describe, expect, it } from "vitest";
import { venueDateParts, venueDayEndMs, venueDayStartMs } from "../shared/shifts/timezone";

const SANTIAGO = "America/Santiago";

describe("venueDayStartMs y venueDayEndMs (rango inclusivo del día de la sede)", () => {
  it("un día normal va de su medianoche a la medianoche siguiente menos 1 ms", () => {
    // UTC−3 en octubre: medianoche de 2026-10-20 sale a las 03:00 UTC.
    const start = venueDayStartMs("2026-10-20", SANTIAGO);
    expect(start).toBe(Date.UTC(2026, 9, 20, 3, 0));
    expect(venueDayEndMs("2026-10-20", SANTIAGO)).toBe(Date.UTC(2026, 9, 21, 3, 0) - 1);
    const parts = venueDateParts(venueDayEndMs("2026-10-20", SANTIAGO), SANTIAGO);
    expect(parts.year).toBe(2026);
    expect(parts.month).toBe(10);
    expect(parts.day).toBe(20);
    expect(parts.hour).toBe(23);
    expect(parts.minute).toBe(59);
    expect(parts.second).toBe(59);
  });

  it("el sábado 2026-04-04 (25 horas) incluye el 23:59:59.999 local completo", () => {
    // Chile atrasa el reloj el domingo 2026-04-05 a las 00:00: la medianoche del 05 sale
    // en UTC−4, o sea 04:00 UTC. El fin del día 04 incluye la 23:59:59.999 local de la
    // segunda pasada; sumar 86_400_000 cortaría una hora antes.
    const from = venueDayStartMs("2026-04-04", SANTIAGO);
    const to = venueDayEndMs("2026-04-04", SANTIAGO);
    expect(from).toBe(Date.UTC(2026, 3, 4, 3, 0));
    expect(to).toBe(Date.UTC(2026, 3, 5, 4, 0) - 1);

    // Ambas pasadas de 23:55 del 04 cuentan como el mismo día.
    const firstPass = Date.UTC(2026, 3, 5, 2, 55); // 23:55 local (primera pasada, UTC−3)
    const secondPass = Date.UTC(2026, 3, 5, 3, 55); // 23:55 local (segunda pasada, UTC−4)
    expect(venueDateParts(firstPass, SANTIAGO).day).toBe(4);
    expect(venueDateParts(secondPass, SANTIAGO).day).toBe(4);
    expect(firstPass).toBeGreaterThan(from);
    expect(firstPass).toBeLessThan(to);
    expect(secondPass).toBeGreaterThan(from);
    expect(secondPass).toBeLessThanOrEqual(to);

    // El fin del rango se ve como 23:59:59.999 local del mismo día 2026-04-04.
    const endParts = venueDateParts(to, SANTIAGO);
    expect(endParts.day).toBe(4);
    expect(endParts.hour).toBe(23);
    expect(endParts.minute).toBe(59);
    expect(endParts.second).toBe(59);
    expect(to % 1000).toBe(999);

    // Una marca ya a la 00:01 del 05 (UTC−4) queda fuera del día 04.
    expect(Date.UTC(2026, 3, 5, 4, 1)).toBeGreaterThan(to);
  });

  it("la noche del salto (2026-09-05) no se corta pese a que la medianoche del 06 no existe", () => {
    // El domingo 2026-09-06 el reloj adelanta una hora en la medianoche: los rótulos
    // 00:00–00:59:59.999 del domingo no existen. La medianoche estimada del 06 aterriza
    // una hora atrás y cortaría el sábado a las 22:59:59.999; el helper corrige con la
    // búsqueda del primer rótulo del domingo.
    const from = venueDayStartMs("2026-09-05", SANTIAGO);
    const to = venueDayEndMs("2026-09-05", SANTIAGO);
    expect(from).toBe(Date.UTC(2026, 8, 5, 4, 0)); // sábado completo en UTC−4
    expect(to).toBe(Date.UTC(2026, 8, 6, 4, 0) - 1); // 23:59:59.999 del sábado, no 03:00Z − 1

    // El fin del rango rotula sábado 23:59:59.999 local.
    const endParts = venueDateParts(to, SANTIAGO);
    expect(endParts.day).toBe(5);
    expect(endParts.hour).toBe(23);
    expect(endParts.minute).toBe(59);
    expect(endParts.second).toBe(59);

    // El primer instante ya rotulado domingo es 04:00 UTC y allí es la 01:00 local.
    const sundayStart = venueDayStartMs("2026-09-06", SANTIAGO);
    expect(sundayStart).toBe(Date.UTC(2026, 8, 6, 4, 0));
    expect(venueDateParts(sundayStart, SANTIAGO).hour).toBe(1);
    expect(sundayStart === to + 1).toBe(true);

    // Al quedar sin la hora borrada, el domingo 06 dura 23 horas: 04:00Z a 03:00Z del 07.
    expect(venueDayEndMs("2026-09-06", SANTIAGO)).toBe(Date.UTC(2026, 8, 7, 3, 0) - 1);

    // Una marca a las 01:01 local del domingo ya es del día 06, fuera del rango del 05.
    expect(Date.UTC(2026, 8, 6, 4, 1)).toBeGreaterThan(to);
  });
});
