/**
 * Selector de sede.
 *
 * Aparece cuando la sesión tiene más de una sede. La elección se envía al servidor,
 * que la guarda en la cookie firmada: el cliente nunca elige la sede de una marca.
 */
import { useState } from "react";
import { ApiError } from "../../lib/api";
import { useAuth } from "./AuthProvider";
import "./styles/auth.css";

function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error && error.message) return error.message;
  return "No se pudo elegir la sede.";
}

export function VenuePicker() {
  const { session, selectVenue } = useAuth();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const venues = session?.venues ?? [];

  async function choose(venueId: string) {
    if (busy) return;
    setBusy(venueId);
    setError(null);
    try {
      await selectVenue(venueId);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(null);
    }
  }

  return (
    <main className="auth-screen">
      <div className="auth-card">
        <h1 className="auth-title">Elige el local</h1>
        <p className="auth-subtitle">Las marcas se guardan en el local que selecciones ahora.</p>

        <ul className="venue-list">
          {venues.map((venue) => (
            <li key={venue.id}>
              <button
                className="button button-secondary button-block venue-button"
                type="button"
                onClick={() => void choose(venue.id)}
                disabled={busy !== null}
              >
                <span className="venue-name">{venue.name}</span>
                <span className="venue-role">{venue.role}</span>
              </button>
            </li>
          ))}
        </ul>

        {error ? (
          <p className="message message-error" role="alert">
            {error}
          </p>
        ) : null}
      </div>
    </main>
  );
}
