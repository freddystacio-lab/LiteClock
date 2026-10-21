/**
 * "Mis horas": el resumen del trabajador.
 *
 * Muestra el total, lo regular, lo extra, las anomalías detectadas y el detalle por
 * día. El período, la política y la zona los decide el servidor: el cliente solo
 * pide otras semanas.
 */
import { useCallback, useEffect, useState } from "react";
import type { HoursAnomaly } from "../../../shared/hours/calc";
import { formatVenueClock, formatVenueDay } from "../../../shared/shifts/timezone";
import { venueWeekWindows } from "../../../shared/shifts/week";
import { ApiError, getHours, type HoursReport } from "../../lib/api";
import "./styles/hours.css";

type ScreenState = {
  status: "loading" | "ready" | "error";
  report: HoursReport | null;
  error: string | null;
};

const INITIAL_STATE: ScreenState = { status: "loading", report: null, error: null };

/** Texto corto de cada anomalía para la lista de la pantalla. */
export const ANOMALY_LABELS: Record<HoursAnomaly["kind"], string> = {
  SIN_SALIDA: "Falta la salida",
  ENTRADA_DUPLICADA: "Entrada duplicada",
  SALIDA_SIN_ENTRADA: "Salida sin entrada",
  FUERA_DE_PERIODO: "Marca fuera del período",
};

/** Minutos como los ve la persona: `8 h 30 min`. */
export function formatMinutes(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${rest} min`;
  if (rest === 0) return `${hours} h`;
  return `${hours} h ${rest} min`;
}

/** Rango del período en la hora de la sede: `2 – 8 nov`. */
export function periodLabel(report: { from: number; to: number; timezone: string }): string {
  return `${formatVenueDay(report.from, report.timezone)} – ${formatVenueDay(
    report.to - 1,
    report.timezone,
  )}`;
}

function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error && error.message) return error.message;
  return "No se pudieron cargar tus horas.";
}

export function MyHoursScreen() {
  const [state, setState] = useState<ScreenState>(INITIAL_STATE);

  const load = useCallback(async (period?: { from: number; to: number }) => {
    setState((previous) => ({ ...previous, status: "loading", error: null }));
    try {
      // Sin fechas, el servidor responde con la semana actual de la sede.
      const report = period ? await getHours(period) : await getHours();
      setState({ status: "ready", report, error: null });
    } catch (caught) {
      setState((previous) => ({
        ...previous,
        status: "error",
        error: errorMessage(caught),
      }));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (state.status === "loading" && !state.report) {
    return (
      <div className="hours-screen">
        <p className="muted">Cargando tus horas…</p>
      </div>
    );
  }

  if (state.status === "error" && !state.report) {
    return (
      <div className="hours-screen">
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

  const report = state.report;
  if (!report) return null;

  const windows = venueWeekWindows(report.from, report.timezone);

  return (
    <div className="hours-screen">
      <section className="hours-heading">
        <h2 className="section-title">Mis horas</h2>
        <p className="hours-zone">
          {report.venueName || "Este local"} · {report.timezone}
        </p>
      </section>

      <div className="hours-period">
        <span className="hours-period-label">{periodLabel(report)}</span>
        <button
          className="button button-secondary hours-period-step"
          type="button"
          onClick={() => void load({ from: windows.previous.from, to: windows.previous.to })}
        >
          ← Anterior
        </button>
        <button
          className="button button-secondary hours-period-step"
          type="button"
          onClick={() => void load({ from: windows.next.from, to: windows.next.to })}
        >
          Siguiente →
        </button>
      </div>

      <section className="hours-totals" aria-label="Totales">
        <div className="hours-total">
          <span className="hours-total-label">Total</span>
          <span className="hours-total-value">{formatMinutes(report.workedMinutes)}</span>
        </div>
        <div className="hours-total">
          <span className="hours-total-label">Regular</span>
          <span className="hours-total-value">{formatMinutes(report.regularMinutes)}</span>
        </div>
        <div className="hours-total hours-total-extra">
          <span className="hours-total-label">Extra</span>
          <span className="hours-total-value">{formatMinutes(report.overtimeMinutes)}</span>
        </div>
      </section>

      <section className="hours-block">
        <h3 className="hours-block-title">Colación descontada</h3>
        <p className="muted">{formatMinutes(report.breakMinutes)}</p>
      </section>

      <section className="hours-block">
        <h3 className="hours-block-title">Anomalías ({report.anomalies.length})</h3>
        {report.anomalies.length === 0 ? (
          <p className="muted">Sin anomalías en esta semana.</p>
        ) : (
          <ul className="hours-anomaly-list">
            {report.anomalies.map((anomaly, index) => (
              <li key={`${anomaly.kind}-${index}`} className="hours-anomaly">
                <span className="hours-anomaly-kind">{ANOMALY_LABELS[anomaly.kind]}</span>
                <span className="hours-anomaly-detail">{anomaly.detail}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="hours-block">
        <h3 className="hours-block-title">Detalle por día</h3>
        {report.days.length === 0 ? (
          <p className="muted">No hay jornadas registradas en esta semana.</p>
        ) : (
          <ul className="hours-day-list">
            {report.days.map((day) => (
              <li key={day.date} className="hours-day">
                <div className="hours-day-head">
                  <span className="hours-day-date">{day.date}</span>
                  <span className="hours-day-total">{formatMinutes(day.workedMinutes)}</span>
                </div>
                {day.sessions.map((session, index) => (
                  <p key={`${session.start}-${index}`} className="hours-day-session">
                    {formatVenueClock(session.start, report.timezone)} –{" "}
                    {formatVenueClock(session.end, report.timezone)}
                    {session.breakMinutes > 0
                      ? ` · colación ${formatMinutes(session.breakMinutes)}`
                      : ""}
                  </p>
                ))}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
