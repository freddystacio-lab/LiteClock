/**
 * "Horas de la sede": el resumen que ve quien administra el local.
 *
 * Muestra el total de la sede, el reparto entre regular y extra, las anomalías y el
 * detalle por persona. Cada persona se calcula por separado: el corte de extras es
 * semanal y por persona.
 */
import { useCallback, useEffect, useState } from "react";
import { venueWeekWindows } from "../../../shared/shifts/week";
import { ApiError, getVenueHours, type VenueHoursReport } from "../../lib/api";
import { ANOMALY_LABELS, formatMinutes, periodLabel } from "./MyHoursScreen";
import "./styles/hours.css";

type ScreenState = {
  status: "loading" | "ready" | "error";
  report: VenueHoursReport | null;
  error: string | null;
};

const INITIAL_STATE: ScreenState = { status: "loading", report: null, error: null };

function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error && error.message) return error.message;
  return "No se pudieron cargar las horas de la sede.";
}

export function VenueHoursScreen() {
  const [state, setState] = useState<ScreenState>(INITIAL_STATE);

  const load = useCallback(async (period?: { from: number; to: number }) => {
    setState((previous) => ({ ...previous, status: "loading", error: null }));
    try {
      const report = period ? await getVenueHours(period) : await getVenueHours();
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
        <p className="muted">Cargando las horas de la sede…</p>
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
        <h2 className="section-title">Horas de la sede</h2>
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

      <section className="hours-totals" aria-label="Totales de la sede">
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
        <h3 className="hours-block-title">Por persona</h3>
        {report.staff.length === 0 ? (
          <p className="muted">No hay personal activo en esta sede.</p>
        ) : (
          <ul className="hours-staff-list">
            {report.staff.map((person) => (
              <li key={person.staffId} className="hours-staff">
                <div className="hours-staff-head">
                  <span className="hours-staff-name">{person.staffName}</span>
                  <span className="hours-staff-total">{formatMinutes(person.workedMinutes)}</span>
                </div>
                <p className="hours-staff-detail">
                  Regular {formatMinutes(person.regularMinutes)} · Extra{" "}
                  {formatMinutes(person.overtimeMinutes)}
                  {person.anomalyCount > 0 ? ` · ${person.anomalyCount} anomalías` : ""}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
