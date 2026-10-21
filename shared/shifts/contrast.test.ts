import { describe, expect, it } from "vitest";
import { describeEntry, describeExit, deltaLabel, matchShiftMarks } from "./contrast";

const TZ = "America/Santiago";
const START = Date.UTC(2026, 9, 19, 12, 0); // 09:00 en Santiago
const END = Date.UTC(2026, 9, 19, 21, 0); // 18:00 en Santiago
const PERSONA = "persona-1";
const OTRA = "persona-2";
const TURNO = { startsAt: START, endsAt: END, staffId: PERSONA };

describe("contraste entre turno y marcas", () => {
  it("encuentra la entrada y la salida del turno", () => {
    const match = matchShiftMarks(TURNO, [
      { kind: "entry", markedAt: Date.UTC(2026, 9, 19, 11, 58), staffId: PERSONA },
      { kind: "exit", markedAt: Date.UTC(2026, 9, 19, 21, 2), staffId: PERSONA },
    ]);
    expect(match.entry?.markedAt).toBe(Date.UTC(2026, 9, 19, 11, 58));
    expect(match.exit?.markedAt).toBe(Date.UTC(2026, 9, 19, 21, 2));
    expect(match.entryDeltaMinutes).toBe(-2);
    expect(match.exitDeltaMinutes).toBe(2);
  });

  it("no usa las marcas de otra persona de la sede", () => {
    const match = matchShiftMarks(TURNO, [
      { kind: "entry", markedAt: Date.UTC(2026, 9, 19, 11, 58), staffId: OTRA },
      { kind: "exit", markedAt: Date.UTC(2026, 9, 19, 21, 2), staffId: OTRA },
    ]);
    expect(match.entry).toBeNull();
    expect(match.exit).toBeNull();
  });

  it("no mezcla las marcas de otro turno", () => {
    const match = matchShiftMarks(TURNO, [
      { kind: "entry", markedAt: Date.UTC(2026, 9, 18, 12, 0), staffId: PERSONA },
      { kind: "exit", markedAt: Date.UTC(2026, 9, 18, 21, 0), staffId: PERSONA },
    ]);
    expect(match.entry).toBeNull();
    expect(match.exit).toBeNull();
  });

  it("elige la marca más cercana cuando hay varias", () => {
    const match = matchShiftMarks(TURNO, [
      { kind: "entry", markedAt: Date.UTC(2026, 9, 19, 10, 0), staffId: PERSONA },
      { kind: "entry", markedAt: Date.UTC(2026, 9, 19, 12, 5), staffId: PERSONA },
    ]);
    expect(match.entry?.markedAt).toBe(Date.UTC(2026, 9, 19, 12, 5));
    expect(match.entryDeltaMinutes).toBe(5);
  });

  it("no encuentra marca de salida si el turno sigue abierto", () => {
    const match = matchShiftMarks(TURNO, [
      { kind: "entry", markedAt: Date.UTC(2026, 9, 19, 11, 58), staffId: PERSONA },
    ]);
    expect(match.exit).toBeNull();
    expect(describeExit(TURNO, match, TZ)).toBe("No hay marca de salida para este turno.");
  });

  it("describe la entrada con la hora de la sede", () => {
    const match = matchShiftMarks(TURNO, [
      { kind: "entry", markedAt: Date.UTC(2026, 9, 19, 11, 58), staffId: PERSONA },
    ]);
    expect(describeEntry(TURNO, match, TZ)).toBe(
      "Marcaste 08:58 (2 min antes). Tu turno empieza a las 09:00.",
    );
  });

  it("avisa cuando la entrada es posterior al inicio del turno", () => {
    const match = matchShiftMarks(TURNO, [
      { kind: "entry", markedAt: Date.UTC(2026, 9, 19, 12, 7), staffId: PERSONA },
    ]);
    expect(describeEntry(TURNO, match, TZ)).toBe(
      "Marcaste 09:07 (7 min tarde). Tu turno empieza a las 09:00.",
    );
  });

  it("describe la salida con la hora de la sede", () => {
    const match = matchShiftMarks(TURNO, [
      { kind: "exit", markedAt: Date.UTC(2026, 9, 19, 21, 2), staffId: PERSONA },
    ]);
    expect(describeExit(TURNO, match, TZ)).toBe(
      "Marcaste la salida 18:02 (2 min tarde). Tu turno terminaba a las 18:00.",
    );
  });

  it("explica la diferencia en minutos", () => {
    expect(deltaLabel(0)).toBe("a la hora");
    expect(deltaLabel(-1)).toBe("1 min antes");
    expect(deltaLabel(-7)).toBe("7 min antes");
    expect(deltaLabel(15)).toBe("15 min tarde");
  });
});
