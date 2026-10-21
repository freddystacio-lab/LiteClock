/** Estado visible del último marcado: hora, garantía y pendiente de sincronizar. */
import { assuranceLabel, assuranceTone, formatClockTime, markKindLabel } from "../../lib/time";
import type { LastMarkView } from "./types";

export function LastMarkPanel({ lastMark }: { lastMark: LastMarkView | null }) {
  return (
    <section className="last-mark" aria-live="polite">
      <h2 className="section-title">Último marcado</h2>
      {lastMark === null ? (
        <p className="muted">Todavía no hay marcas en esta sesión.</p>
      ) : (
        <>
          <p className="last-mark-time">
            <span className="last-mark-clock">{formatClockTime(lastMark.markedAt)}</span>
            <span className="last-mark-kind">{markKindLabel(lastMark.kind)}</span>
          </p>
          {lastMark.pending || lastMark.assurance === null ? (
            <p className="message message-info">
              Pendiente de sincronizar. La garantía la confirma el servidor al enviar la marca.
            </p>
          ) : (
            <p className={`assurance assurance-${assuranceTone(lastMark.assurance)}`}>
              Garantía: {assuranceLabel(lastMark.assurance)}
            </p>
          )}
        </>
      )}
    </section>
  );
}
