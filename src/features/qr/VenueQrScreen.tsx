/**
 * Pantalla QR del local.
 *
 * El método QR + biometría está deshabilitado de extremo a extremo (tarjeta 13):
 * el servidor no emite tokens y la API de marcado rechaza su evidencia, así que
 * la pantalla informa la indisponibilidad en lugar de dibujar un código. Cuando
 * exista verificación del lado del servidor, esta pantalla vuelve a emitir y
 * dibujar el token con su cuenta regresiva.
 */
import { useAuth } from "../auth/AuthProvider";
import { LoginScreen } from "../auth/LoginScreen";
import { VenuePicker } from "../auth/VenuePicker";
import { QR_METHOD_DISABLED_MESSAGE } from "../../../shared/marks/contracts";
import "./styles/qr.css";

export function VenueQrScreen() {
  const { status, session, error: sessionError, refresh } = useAuth();

  if (status === "loading") {
    return (
      <main className="venue-qr venue-qr-state" role="status">
        Cargando…
      </main>
    );
  }

  if (status === "error") {
    return (
      <main className="venue-qr venue-qr-state">
        <h1 className="venue-qr-title">QR del local</h1>
        <p className="message message-error" role="alert">
          {sessionError ?? "No se pudo leer la sesión."}
        </p>
        <button
          className="button button-secondary button-block"
          type="button"
          onClick={() => void refresh()}
        >
          Reintentar
        </button>
      </main>
    );
  }

  if (status === "anonymous") return <LoginScreen />;
  if (session?.needsVenueSelection) return <VenuePicker />;

  return (
    <main className="venue-qr">
      <header className="venue-qr-header">
        <h1 className="venue-qr-venue">{session?.activeVenue?.name ?? "Local"}</h1>
        <p className="venue-qr-hint">Muestra en una pantalla visible del local</p>
      </header>

      <section className="venue-qr-stage">
        <p className="venue-qr-placeholder" role="status">
          {QR_METHOD_DISABLED_MESSAGE}
        </p>
      </section>

      <section className="venue-qr-status">
        <p className="venue-qr-countdown-label">
          Las personas pueden marcar con su passkey o con el PIN del terminal.
        </p>
      </section>
    </main>
  );
}
