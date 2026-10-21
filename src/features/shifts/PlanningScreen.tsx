/**
 * Planificación de turnos del supervisor.
 *
 * Lista los turnos del día por persona, permite crear un turno (o el mismo turno para
 * varias personas) y editarlo o borrarlo rápido. La hora siempre es la de la sede.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { isValidShiftRange, SHIFT_RANGE_MESSAGE } from "../../../shared/shifts/range";
import {
  formatVenueDay,
  formatVenueRange,
  shiftDayKey,
  venueClockInput,
  venueDayKey,
  venueEpochFromDayKey,
  venueEpochFromDayTime,
} from "../../../shared/shifts/timezone";
import {
  ApiError,
  createShift,
  deleteShift,
  getShiftContext,
  listShifts,
  updateShift,
  type ShiftContext,
  type ShiftSummary,
} from "../../lib/api";
import "./styles/shifts.css";

type EditState = {
  id: string;
  start: string;
  end: string;
  label: string;
};

function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error && error.message) return error.message;
  return "No se pudo completar la operación.";
}

export function PlanningScreen() {
  const [context, setContext] = useState<ShiftContext | null>(null);
  const [dayKey, setDayKey] = useState("");
  const [shifts, setShifts] = useState<ShiftSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [selected, setSelected] = useState<string[]>([]);
  const [startTime, setStartTime] = useState("09:00");
  const [endTime, setEndTime] = useState("18:00");
  const [label, setLabel] = useState("");
  const [editing, setEditing] = useState<EditState | null>(null);

  const timeZone = context?.venue.timezone ?? "America/Santiago";

  useEffect(() => {
    let cancelled = false;
    void getShiftContext()
      .then((loaded) => {
        if (cancelled) return;
        setContext(loaded);
        setDayKey(venueDayKey(Date.now(), loaded.venue.timezone));
      })
      .catch((caught: unknown) => {
        if (cancelled) return;
        setError(errorMessage(caught));
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const loadDay = useCallback(async (day: string, zone: string) => {
    const from = venueEpochFromDayKey(day, zone);
    const to = venueEpochFromDayKey(shiftDayKey(day, 1), zone) - 1;
    const list = await listShifts({ from, to });
    setShifts(list);
  }, []);

  useEffect(() => {
    if (!context || !dayKey) return;
    let cancelled = false;
    setLoading(true);
    void loadDay(dayKey, context.venue.timezone)
      .catch((caught: unknown) => {
        if (!cancelled) setError(errorMessage(caught));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [context, dayKey, loadDay]);

  const roster = context?.staff ?? [];

  const byPerson = useMemo(
    () =>
      roster.map((person) => ({
        person,
        shifts: shifts.filter((shift) => shift.staffId === person.id),
      })),
    [roster, shifts],
  );

  /** Turnos de gente que ya no está en el personal activo de la sede. */
  const orphans = useMemo(
    () => shifts.filter((shift) => !roster.some((person) => person.id === shift.staffId)),
    [roster, shifts],
  );

  function togglePerson(staffId: string) {
    setSelected((current) =>
      current.includes(staffId) ? current.filter((id) => id !== staffId) : [...current, staffId],
    );
  }

  function moveDay(days: number) {
    setDayKey((current) => shiftDayKey(current, days));
  }

  async function handleCreate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !context || !dayKey) return;
    setError(null);
    setNotice(null);

    if (selected.length === 0) {
      setError("Elige al menos una persona para el turno.");
      return;
    }
    const startsAt = venueEpochFromDayTime(dayKey, startTime, timeZone);
    const endsAt = venueEpochFromDayTime(dayKey, endTime, timeZone);
    if (!isValidShiftRange(startsAt, endsAt)) {
      setError(SHIFT_RANGE_MESSAGE);
      return;
    }

    setBusy(true);
    try {
      for (const staffId of selected) {
        await createShift({ staffId, startsAt, endsAt, label: label.trim() });
      }
      setNotice(
        selected.length === 1 ? "Turno guardado." : `Se guardaron ${selected.length} turnos.`,
      );
      setSelected([]);
      setLabel("");
      await loadDay(dayKey, timeZone);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  function startEdit(shift: ShiftSummary) {
    setError(null);
    setNotice(null);
    setEditing({
      id: shift.id,
      start: venueClockInput(shift.startsAt, timeZone),
      end: venueClockInput(shift.endsAt, timeZone),
      label: shift.label ?? "",
    });
  }

  async function handleSaveEdit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !editing || !dayKey) return;
    setError(null);

    const startsAt = venueEpochFromDayTime(dayKey, editing.start, timeZone);
    const endsAt = venueEpochFromDayTime(dayKey, editing.end, timeZone);
    if (!isValidShiftRange(startsAt, endsAt)) {
      setError(SHIFT_RANGE_MESSAGE);
      return;
    }

    setBusy(true);
    try {
      await updateShift(editing.id, { startsAt, endsAt, label: editing.label.trim() });
      setEditing(null);
      setNotice("Turno actualizado.");
      await loadDay(dayKey, timeZone);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete(shift: ShiftSummary) {
    if (busy) return;
    const confirmed = window.confirm(
      `¿Borrar el turno de ${shift.staffName} (${formatVenueRange(shift.startsAt, shift.endsAt, timeZone)})?`,
    );
    if (!confirmed) return;
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      await deleteShift(shift.id);
      setNotice(`Se borró el turno de ${shift.staffName}.`);
      await loadDay(dayKey, timeZone);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  if (!context) {
    return (
      <div className="shifts-screen">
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
    <div className="shifts-screen">
      <section className="shifts-heading">
        <h2 className="section-title">Planificar turnos</h2>
        <p className="shifts-zone">
          {context.venue.name} · {timeZone}
        </p>
      </section>

      <section className="shift-day-picker">
        <button
          className="button button-secondary shift-day-step"
          type="button"
          onClick={() => moveDay(-1)}
          disabled={busy}
          aria-label="Día anterior"
        >
          ‹
        </button>
        <label className="field shift-day-field">
          <span className="field-label">Día</span>
          <input
            className="field-input"
            type="date"
            value={dayKey}
            onChange={(event) => setDayKey(event.target.value)}
            disabled={busy}
          />
        </label>
        <button
          className="button button-secondary shift-day-step"
          type="button"
          onClick={() => moveDay(1)}
          disabled={busy}
          aria-label="Día siguiente"
        >
          ›
        </button>
        <button
          className="button button-ghost shift-day-today"
          type="button"
          onClick={() => setDayKey(venueDayKey(Date.now(), timeZone))}
          disabled={busy}
        >
          Hoy
        </button>
      </section>

      {dayKey ? (
        <p className="muted">{formatVenueDay(venueEpochFromDayKey(dayKey, timeZone), timeZone)}</p>
      ) : null}

      <form className="shift-form" onSubmit={handleCreate}>
        <h3 className="section-title">Crear turno</h3>

        <div className="shift-form-times">
          <label className="field">
            <span className="field-label">Desde</span>
            <input
              className="field-input"
              type="time"
              value={startTime}
              onChange={(event) => setStartTime(event.target.value)}
              disabled={busy}
              required
            />
          </label>
          <label className="field">
            <span className="field-label">Hasta</span>
            <input
              className="field-input"
              type="time"
              value={endTime}
              onChange={(event) => setEndTime(event.target.value)}
              disabled={busy}
              required
            />
          </label>
          <label className="field">
            <span className="field-label">Etiqueta (opcional)</span>
            <input
              className="field-input"
              type="text"
              maxLength={120}
              placeholder="Mañana"
              value={label}
              onChange={(event) => setLabel(event.target.value)}
              disabled={busy}
            />
          </label>
        </div>

        <fieldset className="field shift-people-field">
          <legend className="field-label">Personas</legend>
          {roster.length === 0 ? (
            <p className="muted">No hay personal activo en este local.</p>
          ) : (
            <ul className="shift-people">
              {roster.map((person) => (
                <li key={person.id}>
                  <label className="shift-person">
                    <input
                      type="checkbox"
                      checked={selected.includes(person.id)}
                      onChange={() => togglePerson(person.id)}
                      disabled={busy}
                    />
                    <span>{person.fullName}</span>
                  </label>
                </li>
              ))}
            </ul>
          )}
        </fieldset>

        <button className="button button-primary button-block" type="submit" disabled={busy}>
          {selected.length > 1 ? `Guardar turno para ${selected.length} personas` : "Guardar turno"}
        </button>
      </form>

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

      <section className="shift-day-list">
        <h3 className="section-title">Turnos del día</h3>
        {loading ? (
          <p className="muted">Cargando turnos…</p>
        ) : shifts.length === 0 ? (
          <p className="muted">Todavía no hay turnos para este día.</p>
        ) : (
          byPerson
            .filter((group) => group.shifts.length > 0)
            .map((group) => (
              <div key={group.person.id} className="shift-person-group">
                <h4 className="shift-person-name">{group.person.fullName}</h4>
                <ul className="shift-list">
                  {group.shifts.map((shift) => (
                    <li key={shift.id} className="shift-card">
                      <div className="shift-card-head">
                        <span className="shift-range">
                          {formatVenueRange(shift.startsAt, shift.endsAt, timeZone)}
                        </span>
                        {shift.label ? <span className="shift-label">{shift.label}</span> : null}
                      </div>
                      {shift.note ? <p className="shift-note">Nota: {shift.note}</p> : null}
                      {editing?.id === shift.id ? (
                        <form className="shift-edit" onSubmit={handleSaveEdit}>
                          <div className="shift-form-times">
                            <label className="field">
                              <span className="field-label">Desde</span>
                              <input
                                className="field-input"
                                type="time"
                                value={editing.start}
                                onChange={(event) =>
                                  setEditing({ ...editing, start: event.target.value })
                                }
                                disabled={busy}
                                required
                              />
                            </label>
                            <label className="field">
                              <span className="field-label">Hasta</span>
                              <input
                                className="field-input"
                                type="time"
                                value={editing.end}
                                onChange={(event) =>
                                  setEditing({ ...editing, end: event.target.value })
                                }
                                disabled={busy}
                                required
                              />
                            </label>
                            <label className="field">
                              <span className="field-label">Etiqueta</span>
                              <input
                                className="field-input"
                                type="text"
                                maxLength={120}
                                value={editing.label}
                                onChange={(event) =>
                                  setEditing({ ...editing, label: event.target.value })
                                }
                                disabled={busy}
                              />
                            </label>
                          </div>
                          <div className="shift-edit-actions">
                            <button className="button button-primary" type="submit" disabled={busy}>
                              Guardar
                            </button>
                            <button
                              className="button button-ghost"
                              type="button"
                              onClick={() => setEditing(null)}
                              disabled={busy}
                            >
                              Cancelar
                            </button>
                          </div>
                        </form>
                      ) : (
                        <div className="shift-actions">
                          <button
                            className="button button-secondary"
                            type="button"
                            onClick={() => startEdit(shift)}
                            disabled={busy}
                          >
                            Editar
                          </button>
                          <button
                            className="button button-danger"
                            type="button"
                            onClick={() => void handleDelete(shift)}
                            disabled={busy}
                          >
                            Eliminar
                          </button>
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            ))
        )}

        {orphans.length > 0 ? (
          <div className="shift-person-group">
            <h4 className="shift-person-name">Sin personal activo</h4>
            <ul className="shift-list">
              {orphans.map((shift) => (
                <li key={shift.id} className="shift-card">
                  <div className="shift-card-head">
                    <span className="shift-range">
                      {formatVenueRange(shift.startsAt, shift.endsAt, timeZone)}
                    </span>
                    <span className="shift-label">{shift.staffName}</span>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </section>
    </div>
  );
}
