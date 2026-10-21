/**
 * "Mis turnos": el cuadro del trabajador.
 *
 * Muestra los turnos de la semana anterior y de la próxima con la hora de la sede y el
 * contraste con las marcas reales ("marcaste 08:58, tu turno empieza a las 09:00").
 * Las horas son siempre las de la sede: el dispositivo no manda.
 */
import { useCallback, useEffect, useState } from "react";
import {
  describeEntry,
  describeExit,
  matchShiftMarks,
  type MarkLike,
} from "../../../shared/shifts/contrast";
import { formatVenueDay, formatVenueRange } from "../../../shared/shifts/timezone";
import { venueWeekWindows, type WeekWindow } from "../../../shared/shifts/week";
import { ApiError, getShiftContext, listMarks, listShifts, type ShiftSummary } from "../../lib/api";
import "./styles/shifts.css";

type ShiftWeek = {
  title: string;
  window: WeekWindow;
  shifts: ShiftSummary[];
};

type ScreenState = {
  status: "loading" | "ready" | "error";
  venueName: string;
  timezone: string;
  weeks: ShiftWeek[];
  marks: MarkLike[];
  error: string | null;
};

const INITIAL_STATE: ScreenState = {
  status: "loading",
  venueName: "",
  timezone: "",
  weeks: [],
  marks: [],
  error: null,
};

function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error && error.message) return error.message;
  return "No se pudieron cargar tus turnos.";
}

/** Etiqueta del rango de la semana: `12 – 18 oct`. */
function windowLabel(window: WeekWindow, timeZone: string): string {
  return `${formatVenueDay(window.from, timeZone)} – ${formatVenueDay(window.to - 1, timeZone)}`;
}

export function MyShiftsScreen() {
  const [state, setState] = useState<ScreenState>(INITIAL_STATE);

  const load = useCallback(async () => {
    setState((previous) => ({ ...previous, status: "loading", error: null }));
    try {
      const context = await getShiftContext();
      const timeZone = context.venue.timezone;
      const windows = venueWeekWindows(Date.now(), timeZone);
      const from = windows.previous.from;
      const to = windows.next.to;

      const [shifts, marks] = await Promise.all([
        listShifts({ from, to, staffId: context.staffId }),
        listMarks({ from, to }),
      ]);

      setState({
        status: "ready",
        venueName: context.venue.name,
        timezone: timeZone,
        weeks: [
          {
            title: "Semana anterior",
            window: windows.previous,
            shifts: shifts.filter((shift) => shift.startsAt < windows.previous.to),
          },
          {
            title: "Próxima semana",
            window: windows.next,
            shifts: shifts.filter((shift) => shift.startsAt >= windows.next.from),
          },
        ],
        marks: marks.map((mark) => ({
          kind: mark.kind,
          markedAt: mark.markedAt,
          staffId: mark.staffId,
        })),
        error: null,
      });
    } catch (caught) {
      setState({
        ...INITIAL_STATE,
        status: "error",
        error: errorMessage(caught),
      });
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (state.status === "loading") {
    return (
      <div className="shifts-screen">
        <p className="muted">Cargando tus turnos…</p>
      </div>
    );
  }

  if (state.status === "error") {
    return (
      <div className="shifts-screen">
        <p className="message message-error" role="alert">
          {state.error}
        </p>
        <button
          className="button button-secondary button-block"
          type="button"
          onClick={() => void load()}
        >
          Reintentar
        </button>
      </div>
    );
  }

  return (
    <div className="shifts-screen">
      <section className="shifts-heading">
        <h2 className="section-title">Mis turnos</h2>
        <p className="shifts-zone">
          Horarios de {state.venueName || "este local"} · {state.timezone}
        </p>
      </section>

      {state.weeks.map((week) => (
        <section key={week.title} className="shift-week">
          <div className="shift-week-head">
            <h3 className="shift-week-title">{week.title}</h3>
            <p className="muted">{windowLabel(week.window, state.timezone)}</p>
          </div>

          {week.shifts.length === 0 ? (
            <p className="muted">No tienes turnos en esta semana.</p>
          ) : (
            <ul className="shift-list">
              {week.shifts.map((shift) => {
                const match = matchShiftMarks(shift, state.marks);
                const entryLate = (match.entryDeltaMinutes ?? 0) > 0;
                const exitLate = (match.exitDeltaMinutes ?? 0) > 0;
                return (
                  <li key={shift.id} className="shift-card">
                    <div className="shift-card-head">
                      <span className="shift-day">
                        {formatVenueDay(shift.startsAt, state.timezone)}
                      </span>
                      <span className="shift-range">
                        {formatVenueRange(shift.startsAt, shift.endsAt, state.timezone)}
                      </span>
                    </div>
                    {shift.label ? <p className="shift-label">{shift.label}</p> : null}
                    <div className="shift-contrast">
                      <p
                        className={`shift-contrast-line${
                          match.entry
                            ? entryLate
                              ? " shift-contrast-late"
                              : ""
                            : " shift-contrast-missing"
                        }`}
                      >
                        <span className="shift-contrast-tag">Entrada</span>
                        <span>{describeEntry(shift, match, state.timezone)}</span>
                      </p>
                      <p
                        className={`shift-contrast-line${
                          match.exit
                            ? exitLate
                              ? " shift-contrast-late"
                              : ""
                            : " shift-contrast-missing"
                        }`}
                      >
                        <span className="shift-contrast-tag">Salida</span>
                        <span>{describeExit(shift, match, state.timezone)}</span>
                      </p>
                    </div>
                    {shift.note ? <p className="shift-note">Nota: {shift.note}</p> : null}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      ))}
    </div>
  );
}
