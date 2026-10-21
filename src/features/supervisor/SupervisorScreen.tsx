/**
 * Panel de supervisor: marcas de la sede, correcciones y marcar en behalf.
 *
 * - Todos los datos salen de la API, que filtra por la sede de la sesión.
 * - Garantía siempre visible (Alta/Media/Baja) y distintivos de atención:
 *   offline, en behalf y desviación de reloj mayor a 5 minutos.
 * - Corregir y marcar en behalf exigen motivo y no pueden ir vacíos.
 */
import { useCallback, useEffect, useState } from "react";
import {
  formatVenueClock,
  formatVenueDay,
  venueDayKey,
  venueEpochFromDayKey,
  venueEpochFromDayTime,
} from "../../../shared/shifts/timezone";
import {
  ApiError,
  createBehalfMark,
  createSupervisorCorrection,
  getShiftContext,
  listSupervisorCorrections,
  listSupervisorMarks,
  reviewSupervisorCorrection,
  type Assurance,
  type MarkKind,
  type ShiftContext,
  type SupervisorCorrection,
  type SupervisorMark,
} from "../../lib/api";
import { useAuth } from "../auth/AuthProvider";
import "./styles/supervisor.css";

const ASSURANCE_OPTIONS: { value: Assurance | ""; label: string }[] = [
  { value: "", label: "Todas las garantías" },
  { value: "high", label: "Alta" },
  { value: "medium", label: "Media" },
  { value: "low", label: "Baja" },
];

function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error && error.message) return error.message;
  return "No se pudo completar la operación.";
}

type CorrectionForm = {
  id: string;
  time: string;
  kind: "" | MarkKind;
  reason: string;
};

type BehalfForm = {
  staffId: string;
  kind: MarkKind;
  reason: string;
};

export function SupervisorScreen() {
  const { session } = useAuth();
  const [context, setContext] = useState<ShiftContext | null>(null);
  const [denied, setDenied] = useState(false);
  const [dayKey, setDayKey] = useState("");
  const [staffFilter, setStaffFilter] = useState("");
  const [assuranceFilter, setAssuranceFilter] = useState<Assurance | "">("");
  const [flaggedOnly, setFlaggedOnly] = useState(false);
  const [marks, setMarks] = useState<SupervisorMark[]>([]);
  const [corrections, setCorrections] = useState<SupervisorCorrection[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [correctionForm, setCorrectionForm] = useState<CorrectionForm | null>(null);
  const [behalfOpen, setBehalfOpen] = useState(false);
  const [behalf, setBehalf] = useState<BehalfForm>({ staffId: "", kind: "entry", reason: "" });

  const timeZone = context?.venue.timezone ?? "America/Santiago";
  const roster = context?.staff ?? [];

  useEffect(() => {
    let cancelled = false;
    void getShiftContext()
      .then((loaded) => {
        if (cancelled) return;
        setContext(loaded);
        setDayKey(venueDayKey(Date.now(), loaded.venue.timezone));
        if (!session?.permissions.includes("mark:read:venue")) setDenied(true);
        if (loaded.staff.length > 0) {
          setBehalf((current) =>
            current.staffId ? current : { ...current, staffId: loaded.staff[0]!.id },
          );
        }
      })
      .catch((caught: unknown) => {
        if (cancelled) return;
        if (caught instanceof ApiError && caught.status === 403) {
          setDenied(true);
        } else {
          setError(errorMessage(caught));
        }
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // El permiso solo se comprueba al abrir el panel: la sesión no cambia aquí.
  }, []);

  const dayRange = useCallback((day: string, zone: string) => {
    const from = venueEpochFromDayKey(day, zone);
    const to = from + 86_400_000 - 1;
    return { from, to };
  }, []);

  const refresh = useCallback(
    async (day: string, zone: string) => {
      const { from, to } = dayRange(day, zone);
      const [markList, pending] = await Promise.all([
        listSupervisorMarks({
          from,
          to,
          staffId: staffFilter || undefined,
          assurance: assuranceFilter || undefined,
          flagged: flaggedOnly || undefined,
        }),
        listSupervisorCorrections("pending"),
      ]);
      setMarks(markList);
      setCorrections(pending);
    },
    [flaggedOnly, assuranceFilter, staffFilter, dayRange],
  );

  useEffect(() => {
    if (!context || !dayKey || denied) return;
    let cancelled = false;
    setLoading(true);
    void refresh(dayKey, context.venue.timezone)
      .catch((caught: unknown) => {
        if (!cancelled) setError(errorMessage(caught));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [context, dayKey, denied, refresh]);

  const hasPermission = session?.permissions.includes("mark:read:venue") ?? false;

  function toggleBehalf() {
    setError(null);
    setNotice(null);
    setBehalfOpen((open) => !open);
    setBehalf((current) => ({
      ...current,
      staffId: current.staffId || roster[0]?.id || "",
      reason: "",
    }));
  }

  function startCorrection(mark: SupervisorMark) {
    setError(null);
    setNotice(null);
    setCorrectionForm({ id: mark.id, time: "", kind: "", reason: "" });
  }

  async function handleCorrectionSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !correctionForm) return;
    const reason = correctionForm.reason.trim();
    if (!reason) {
      setError("El motivo de la corrección no puede ir vacío.");
      return;
    }
    if (!correctionForm.time && !correctionForm.kind) {
      setError("Indica la nueva hora o el nuevo tipo de marca.");
      return;
    }
    const newValues: { markedAt?: number; kind?: MarkKind } = {};
    if (correctionForm.time) {
      newValues.markedAt = venueEpochFromDayTime(dayKey, correctionForm.time, timeZone);
    }
    if (correctionForm.kind) newValues.kind = correctionForm.kind;

    setBusy(true);
    try {
      await createSupervisorCorrection({
        markId: correctionForm.id,
        reason,
        newValues,
      });
      setCorrectionForm(null);
      setNotice("Corrección enviada: queda pendiente de revisión.");
      await refresh(dayKey, timeZone);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  async function handleBehalfSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const reason = behalf.reason.trim();
    if (!reason) {
      setError("El motivo de la marca en behalf no puede ir vacío.");
      return;
    }
    if (!behalf.staffId) {
      setError("Elige a la persona para la que marcas.");
      return;
    }
    setBusy(true);
    try {
      const created = await createBehalfMark({
        staffId: behalf.staffId,
        kind: behalf.kind,
        note: reason,
      });
      setNotice(`Marca registrada para ${created.staffName} con garantía Baja (marca en behalf).`);
      setBehalf((current) => ({ ...current, reason: "" }));
      setBehalfOpen(false);
      await refresh(dayKey, timeZone);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  async function handleReview(id: string, decision: "approved" | "rejected") {
    if (busy) return;
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const reviewed = await reviewSupervisorCorrection(id, decision);
      setNotice(
        decision === "approved"
          ? "Corrección aprobada y aplicada a la marca."
          : `Corrección rechazada: la marca quedó como estaba. (${reviewed.status})`,
      );
      await refresh(dayKey, timeZone);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  const withoutPermission = denied || !hasPermission;
  if (withoutPermission) {
    return (
      <div className="supervisor-screen">
        <section className="panel-card">
          <h2 className="section-title">Supervisión</h2>
          <p className="message message-error" role="alert">
            No tienes permiso para usar el panel de supervisión (403). Pide acceso a la persona
            administradora de tu local.
          </p>
        </section>
      </div>
    );
  }

  if (!context) {
    return (
      <div className="supervisor-screen">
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

  return (
    <div className="supervisor-screen">
      <section className="shifts-heading">
        <h2 className="section-title">Supervisión</h2>
        <p className="shifts-zone">
          {context.venue.name} · {timeZone}
        </p>
      </section>

      <section aria-label="Filtros del panel" className="panel-filters">
        <div className="panel-filters-row">
          <label className="field">
            <span className="field-label">Día</span>
            <input
              className="field-input"
              type="date"
              value={dayKey}
              onChange={(event) => setDayKey(event.target.value)}
              disabled={busy}
            />
          </label>
          <label className="field">
            <span className="field-label">Persona</span>
            <select
              className="field-input"
              value={staffFilter}
              onChange={(event) => setStaffFilter(event.target.value)}
              disabled={busy}
            >
              <option value="">Todas</option>
              {roster.map((person) => (
                <option key={person.id} value={person.id}>
                  {person.fullName}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span className="field-label">Garantía</span>
            <select
              className="field-input"
              value={assuranceFilter}
              onChange={(event) => setAssuranceFilter(event.target.value as Assurance | "")}
              disabled={busy}
            >
              {ASSURANCE_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label className="panel-flagged">
          <input
            type="checkbox"
            checked={flaggedOnly}
            onChange={(event) => setFlaggedOnly(event.target.checked)}
            disabled={busy}
          />
          <span>Solo llamativas (garantía baja, offline, en behalf o reloj desviado)</span>
        </label>
      </section>

      <section className="panel-behalf">
        {behalfOpen ? (
          <form className="panel-card" onSubmit={handleBehalfSubmit}>
            <h3 className="section-title">Marcar en behalf</h3>
            <p className="muted">
              La marca queda con garantía Baja, dispositivo «behalf» y tu motivo visible para la
              persona.
            </p>
            <div className="panel-form-grid">
              <label className="field">
                <span className="field-label">Persona</span>
                <select
                  className="field-input"
                  value={behalf.staffId}
                  onChange={(event) => setBehalf({ ...behalf, staffId: event.target.value })}
                  disabled={busy}
                  required
                >
                  {roster.length === 0 ? <option value="">Sin personal activo</option> : null}
                  {roster.map((person) => (
                    <option key={person.id} value={person.id}>
                      {person.fullName}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span className="field-label">Tipo de marca</span>
                <select
                  className="field-input"
                  value={behalf.kind}
                  onChange={(event) =>
                    setBehalf({ ...behalf, kind: event.target.value as MarkKind })
                  }
                  disabled={busy}
                >
                  <option value="entry">Entrada</option>
                  <option value="exit">Salida</option>
                </select>
              </label>
            </div>
            <label className="field">
              <span className="field-label">Motivo (obligatorio)</span>
              <textarea
                className="field-input panel-note"
                value={behalf.reason}
                onChange={(event) => setBehalf({ ...behalf, reason: event.target.value })}
                maxLength={500}
                required
                disabled={busy}
                placeholder="Motivo, por ejemplo: la persona olvidó marcar y avisó por teléfono."
              />
            </label>
            <div className="panel-form-actions">
              <button className="button button-primary" type="submit" disabled={busy}>
                Registrar marca
              </button>
              <button
                className="button button-ghost"
                type="button"
                onClick={toggleBehalf}
                disabled={busy}
              >
                Cancelar
              </button>
            </div>
          </form>
        ) : (
          <button
            className="button button-secondary button-block"
            type="button"
            onClick={toggleBehalf}
          >
            Marcar en behalf
          </button>
        )}
      </section>

      {error ? (
        <p className="message message-error" role="alert">
          {error}
        </p>
      ) : null}
      {notice ? (
        <p className="message message-ok" role="status">
          {notice}
        </p>
      ) : null}

      <section aria-label="Marcas del día">
        <h3 className="section-title">Marcas del día</h3>
        {loading ? (
          <p className="muted">Cargando marcas…</p>
        ) : marks.length === 0 ? (
          <p className="muted">No hay marcas para este día con esos filtros.</p>
        ) : (
          <ul className="panel-marks">
            {marks.map((mark) => (
              <li key={mark.id} className="panel-card panel-mark">
                <div className="panel-mark-head">
                  <span className="panel-mark-person">{mark.staffName}</span>
                  <span className="panel-mark-kind">
                    {mark.kind === "entry" ? "Entrada" : "Salida"}
                  </span>
                  <span className="panel-mark-time">
                    {formatVenueDay(mark.markedAt, timeZone)}{" "}
                    {formatVenueClock(mark.markedAt, timeZone)}
                  </span>
                </div>
                <div className="panel-mark-badges">
                  <span className={`assurance assurance-${markAssuranceTone(mark.assurance)}`}>
                    Garantía: {markAssuranceLabel(mark.assurance)}
                  </span>
                  {mark.flags.offline ? <span className="panel-badge">Offline</span> : null}
                  {mark.flags.behalf ? <span className="panel-badge">En behalf</span> : null}
                  {mark.flags.skew ? (
                    <span className="panel-badge">Desviación de reloj</span>
                  ) : null}
                </div>
                {mark.note ? <p className="panel-mark-note">{mark.note}</p> : null}
                <div className="panel-mark-actions">
                  <button
                    className="button button-secondary"
                    type="button"
                    onClick={() => startCorrection(mark)}
                    disabled={busy}
                  >
                    Corregir
                  </button>
                </div>
                {correctionForm?.id === mark.id ? (
                  <form className="panel-correction-form" onSubmit={handleCorrectionSubmit}>
                    <div className="panel-form-grid">
                      <label className="field">
                        <span className="field-label">Nueva hora (opcional)</span>
                        <input
                          className="field-input"
                          type="time"
                          value={correctionForm.time}
                          onChange={(event) =>
                            setCorrectionForm({ ...correctionForm, time: event.target.value })
                          }
                          disabled={busy}
                        />
                      </label>
                      <label className="field">
                        <span className="field-label">Tipo de marca (opcional)</span>
                        <select
                          className="field-input"
                          value={correctionForm.kind}
                          onChange={(event) =>
                            setCorrectionForm({
                              ...correctionForm,
                              kind: event.target.value as CorrectionForm["kind"],
                            })
                          }
                          disabled={busy}
                        >
                          <option value="">Sin cambio</option>
                          <option value="entry">Entrada</option>
                          <option value="exit">Salida</option>
                        </select>
                      </label>
                    </div>
                    <label className="field">
                      <span className="field-label">Motivo (obligatorio)</span>
                      <textarea
                        className="field-input panel-note"
                        value={correctionForm.reason}
                        onChange={(event) =>
                          setCorrectionForm({ ...correctionForm, reason: event.target.value })
                        }
                        maxLength={500}
                        required
                        disabled={busy}
                        placeholder="Qué pasó y por qué la marca está mal."
                      />
                    </label>
                    <p className="muted">
                      La corrección queda pendiente: la marca no cambia hasta que alguien con
                      permiso la apruebe.
                    </p>
                    <div className="panel-form-actions">
                      <button className="button button-primary" type="submit" disabled={busy}>
                        Enviar corrección
                      </button>
                      <button
                        className="button button-ghost"
                        type="button"
                        onClick={() => setCorrectionForm(null)}
                        disabled={busy}
                      >
                        Cancelar
                      </button>
                    </div>
                  </form>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-label="Correcciones pendientes">
        <h3 className="section-title">Correcciones pendientes</h3>
        {corrections.length === 0 ? (
          <p className="muted">No hay correcciones pendientes en este local.</p>
        ) : (
          <ul className="panel-corrections">
            {corrections.map((correction) => (
              <li key={correction.id} className="panel-card panel-correction">
                <p className="panel-correction-reason">Motivo: {correction.reason}</p>
                <p className="muted">
                  Pedida por {correction.requestedByName || "otra persona"} del{" "}
                  {formatVenueDay(correction.createdAt, timeZone)}.
                </p>
                <p className="panel-correction-changes">
                  {describeCorrectionChanges(correction, timeZone)}
                </p>
                <div className="panel-form-actions">
                  <button
                    className="button button-primary"
                    type="button"
                    onClick={() => void handleReview(correction.id, "approved")}
                    disabled={busy}
                  >
                    Aprobar
                  </button>
                  <button
                    className="button button-danger"
                    type="button"
                    onClick={() => void handleReview(correction.id, "rejected")}
                    disabled={busy}
                  >
                    Rechazar
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function markAssuranceLabel(assurance: Assurance): string {
  if (assurance === "high") return "Alta";
  if (assurance === "medium") return "Media";
  return "Baja";
}

function markAssuranceTone(assurance: Assurance): "alta" | "media" | "baja" {
  if (assurance === "high") return "alta";
  if (assurance === "medium") return "media";
  return "baja";
}

function describeCorrection(
  value: { markedAt?: number; kind?: "entry" | "exit" } | null,
  timeZone: string,
): string {
  if (!value) return "sin cambios";
  const parts: string[] = [];
  if (value.kind) parts.push(`tipo ${value.kind === "entry" ? "Entrada" : "Salida"}`);
  if (value.markedAt !== undefined)
    parts.push(`hora ${formatVenueClock(value.markedAt, timeZone)}`);
  return parts.join(", ");
}

function describeCorrectionChanges(correction: SupervisorCorrection, timeZone: string): string {
  const previous = describeCorrection(correction.previousValues, timeZone);
  const next = describeCorrection(correction.newValues, timeZone);
  return `Cambio pedido: ${previous} → ${next}`;
}
