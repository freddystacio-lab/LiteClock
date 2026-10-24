/**
 * Pantalla de reportes (tarjeta 09).
 *
 * Resumen del período: tarjeta de totales (trabajadas, regulares, extras, anomalías),
 * tabla por persona y barras por día dibujadas con CSS (sin librerías). Los botones de
 * exportación descargan el CSV con los filtros activos: los mismos que generaron el
 * resumen y aplicados del lado del servidor.
 */
import { useCallback, useEffect, useState } from "react";
import {
  formatVenueDay,
  shiftDayKey,
  venueDayEndMs,
  venueDayKey,
  venueDayStartMs,
  venueEpochFromDayKey,
} from "../../../shared/shifts/timezone";
import { startOfVenueWeek } from "../../../shared/shifts/week";
import type { ReportSummary } from "../../../shared/reports/contracts";
import {
  ApiError,
  getReportSummary,
  getShiftContext,
  reportCsvUrl,
  type ShiftContext,
} from "../../lib/api";
import { formatMinutes } from "../hours/MyHoursScreen";
import "./styles/reports.css";

function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error && error.message) return error.message;
  return "No se pudo generar el resumen.";
}

type Filters = { fromDay: string; toDay: string; staffId: string };

/** Día de la sede legible a partir de su clave `YYYY-MM-DD`. */
function dayLabelOf(dayKey: string, timezone: string): string {
  return formatVenueDay(venueEpochFromDayKey(dayKey, timezone), timezone);
}

export function ReportsScreen() {
  const [context, setContext] = useState<ShiftContext | null>(null);
  const [filters, setFilters] = useState<Filters | null>(null);
  const [summary, setSummary] = useState<ReportSummary | null>(null);
  const [period, setPeriod] = useState<{ from: number; to: number; staffId: string } | null>(null);
  const [denied, setDenied] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const timezone = context?.venue.timezone ?? "America/Santiago";

  // Contexto de la sede: zona horaria y personal. El permiso lo decide el servidor; un
  // 403 al pedir el resumen significa que la sesión no tiene el permiso de reportes.
  useEffect(() => {
    let cancelled = false;
    void getShiftContext()
      .then((loaded) => {
        if (cancelled) return;
        setContext(loaded);
        const from = startOfVenueWeek(Date.now(), loaded.venue.timezone);
        const fromDay = venueDayKey(from, loaded.venue.timezone);
        setFilters({
          fromDay,
          // Seis días calendario después: la propia semana llama a sumar en ms cuando
          // hay cambio de hora de por medio.
          toDay: shiftDayKey(fromDay, 6),
          staffId: "",
        });
      })
      .catch((caught: unknown) => {
        if (cancelled) return;
        if (caught instanceof ApiError && caught.status === 403) setDenied(true);
        else setError(errorMessage(caught));
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const load = useCallback(
    async (next: { fromDay: string; toDay: string; staffId: string }) => {
      const from = venueDayStartMs(next.fromDay, timezone);
      // El fin del período es el final del día inclusive: la medianoche del día
      // calendario siguiente en la zona de la sede menos un milisegundo. Sumar
      // 86_400_000 cortaría las marcas de la última noche en los días de 23 o 25 horas
      // (cambios de hora).
      const to = venueDayEndMs(next.toDay, timezone);
      setLoading(true);
      setError(null);
      try {
        const loaded = await getReportSummary({
          from,
          to,
          staffId: next.staffId || undefined,
        });
        setSummary(loaded);
        setPeriod({ from, to, staffId: next.staffId });
      } catch (caught) {
        if (caught instanceof ApiError && caught.status === 403) setDenied(true);
        else setError(errorMessage(caught));
      } finally {
        setLoading(false);
      }
    },
    [timezone],
  );

  // Al tener la sede cargada se pide la semana actual.
  useEffect(() => {
    if (!filters || denied) return;
    void load(filters);
    // `load` depende de la zona horaria, ya fijada cuando llegan los filtros.
  }, [filters, denied, load]);

  if (denied) {
    return (
      <div className="reports-screen">
        <section className="panel-card">
          <h2 className="section-title">Reportes</h2>
          <p className="message message-error" role="alert">
            No tienes permiso para ver reportes (403). Pide acceso a la persona administradora de tu
            local.
          </p>
        </section>
      </div>
    );
  }

  if (!context) {
    return (
      <div className="reports-screen">
        {error ? (
          <p className="message message-error" role="alert">
            {error}
          </p>
        ) : (
          <p className="muted">Cargando el local…</p>
        )}
      </div>
    );
  }

  const maxDayMinutes = summary ? Math.max(1, ...summary.byDay.map((row) => row.workedMinutes)) : 1;

  return (
    <div className="reports-screen">
      <section className="shifts-heading">
        <h2 className="section-title">Reportes</h2>
        <p className="shifts-zone">
          {context.venue.name} · {timezone}
        </p>
      </section>

      <form
        aria-label="Filtros del resumen"
        className="reports-filters panel-filters"
        onSubmit={(event) => {
          event.preventDefault();
          if (filters) void load(filters);
        }}
      >
        <div className="panel-filters-row">
          <label className="field">
            <span className="field-label">Desde</span>
            <input
              className="field-input"
              type="date"
              value={filters?.fromDay ?? ""}
              onChange={(event) =>
                setFilters((current) =>
                  current ? { ...current, fromDay: event.target.value } : current,
                )
              }
            />
          </label>
          <label className="field">
            <span className="field-label">Hasta</span>
            <input
              className="field-input"
              type="date"
              value={filters?.toDay ?? ""}
              onChange={(event) =>
                setFilters((current) =>
                  current ? { ...current, toDay: event.target.value } : current,
                )
              }
            />
          </label>
          <label className="field">
            <span className="field-label">Persona</span>
            <select
              className="field-input"
              value={filters?.staffId ?? ""}
              onChange={(event) =>
                setFilters((current) =>
                  current ? { ...current, staffId: event.target.value } : current,
                )
              }
            >
              <option value="">Todas</option>
              {context.staff.map((person) => (
                <option key={person.id} value={person.id}>
                  {person.fullName}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="reports-filter-actions">
          <button className="button button-primary" type="submit" disabled={loading}>
            Ver resumen
          </button>
        </div>
      </form>

      {error ? (
        <p className="message message-error" role="alert">
          {error}
        </p>
      ) : null}

      {summary ? (
        <>
          <section className="reports-totals" aria-label="Totales del período">
            <div className="hours-total">
              <span className="hours-total-label">Trabajadas</span>
              <span className="hours-total-value">
                {formatMinutes(summary.totals.workedMinutes)}
              </span>
            </div>
            <div className="hours-total">
              <span className="hours-total-label">Regulares</span>
              <span className="hours-total-value">
                {formatMinutes(summary.totals.regularMinutes)}
              </span>
            </div>
            <div className="hours-total hours-total-extra">
              <span className="hours-total-label">Extras</span>
              <span className="hours-total-value">
                {formatMinutes(summary.totals.overtimeMinutes)}
              </span>
            </div>
            <div className="hours-total reports-total-anomalies">
              <span className="hours-total-label">Anomalías</span>
              <span className="hours-total-value">{summary.totals.anomalies}</span>
            </div>
          </section>

          <section className="reports-block">
            <div className="reports-block-head">
              <h3 className="section-title">Por persona</h3>
              <div className="reports-export">
                <a
                  className="button button-secondary"
                  download
                  href={reportCsvUrl("hours", {
                    from: period?.from ?? 0,
                    to: period?.to ?? 0,
                    staffId: period?.staffId || undefined,
                  })}
                >
                  Exportar CSV
                </a>
                <a
                  className="button button-ghost"
                  download
                  href={reportCsvUrl("marks", {
                    from: period?.from ?? 0,
                    to: period?.to ?? 0,
                    staffId: period?.staffId || undefined,
                  })}
                >
                  Exportar marcas
                </a>
              </div>
            </div>
            {summary.byStaff.length === 0 ? (
              <p className="muted">No hay personal activo en esta sede.</p>
            ) : (
              <div className="reports-table-wrap">
                <table className="reports-table">
                  <thead>
                    <tr>
                      <th scope="col">Persona</th>
                      <th scope="col">Días</th>
                      <th scope="col">Trabajadas</th>
                      <th scope="col">Regulares</th>
                      <th scope="col">Extras</th>
                      <th scope="col">Anomalías</th>
                    </tr>
                  </thead>
                  <tbody>
                    {summary.byStaff.map((person) => (
                      <tr key={person.staffId}>
                        <td>{person.fullName}</td>
                        <td className="reports-num">{person.days}</td>
                        <td className="reports-num">{formatMinutes(person.workedMinutes)}</td>
                        <td className="reports-num">{formatMinutes(person.regularMinutes)}</td>
                        <td className="reports-num">{formatMinutes(person.overtimeMinutes)}</td>
                        <td className="reports-num">{person.anomalies}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="reports-block">
            <h3 className="section-title">Por día</h3>
            {summary.byDay.length === 0 ? (
              <p className="muted">No hay jornadas cerradas en este período.</p>
            ) : (
              <ul className="reports-chart">
                {summary.byDay.map((row) => (
                  <li key={row.day} className="reports-chart-row">
                    <span className="reports-chart-label">{dayLabelOf(row.day, timezone)}</span>
                    <span
                      className="reports-chart-track"
                      role="img"
                      aria-label={`${row.day}: ${formatMinutes(row.workedMinutes)} trabajadas, ${formatMinutes(row.overtimeMinutes)} extras`}
                    >
                      <span
                        className="reports-chart-bar"
                        style={{
                          width: `${Math.round((row.workedMinutes / maxDayMinutes) * 100)}%`,
                        }}
                      />
                    </span>
                    <span className="reports-chart-value">
                      {formatMinutes(row.workedMinutes)}
                      {row.overtimeMinutes > 0
                        ? ` (+${formatMinutes(row.overtimeMinutes)} extra)`
                        : ""}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      ) : loading ? (
        <p className="muted">Cargando el resumen…</p>
      ) : null}
    </div>
  );
}
