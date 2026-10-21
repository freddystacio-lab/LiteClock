/**
 * Pantalla QR del local.
 *
 * Un supervisor abre `/venue/qr` en la pantalla del local. El servidor emite un
 * token de un solo uso cada 30 s y aquí se dibuja como QR, con la cuenta
 * regresiva de su caducidad. La sede sale de la sesión: la pantalla nunca
 * muestra el token de otro local.
 */
import { useEffect, useMemo, useState } from "react";
import { useAuth } from "../auth/AuthProvider";
import { LoginScreen } from "../auth/LoginScreen";
import { VenuePicker } from "../auth/VenuePicker";
import { ApiError, issueQrToken } from "../../lib/api";
import { qrSvg } from "../../lib/qr/draw";
import {
  QR_TOKEN_REFRESH_MS,
  groupToken,
  localDeadline,
  remainingSeconds,
} from "../../lib/qr/venue";
import "./styles/qr.css";

function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error && error.message) return error.message;
  return "No se pudo emitir el código QR del local.";
}

export function VenueQrScreen() {
  const { status, session, error: sessionError, refresh } = useAuth();
  const [token, setToken] = useState<string | null>(null);
  const [deadline, setDeadline] = useState<number | null>(null);
  const [remaining, setRemaining] = useState(0);
  const [issueError, setIssueError] = useState<string | null>(null);

  const canManage = session?.permissions.includes("qr:manage") ?? false;

  // Token nuevo al cargar y cada 30 s (la mitad de la vida del token).
  useEffect(() => {
    if (!canManage) return;
    let cancelled = false;
    let timer: number | undefined;

    const request = async () => {
      try {
        const issued = await issueQrToken();
        if (cancelled) return;
        setToken(issued.token);
        setDeadline(localDeadline(Date.now()));
        setIssueError(null);
      } catch (caught) {
        if (cancelled) return;
        setIssueError(errorMessage(caught));
      }
      if (!cancelled) {
        timer = window.setTimeout(() => void request(), QR_TOKEN_REFRESH_MS);
      }
    };

    void request();
    return () => {
      cancelled = true;
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [canManage]);

  // Cuenta regresiva visible: cuánto falta para que el código cambie.
  useEffect(() => {
    if (deadline === null) return;
    const tick = () => setRemaining(remainingSeconds(deadline, Date.now()));
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [deadline]);

  const svg = useMemo(() => {
    if (!token) return null;
    try {
      return qrSvg(token);
    } catch {
      return null;
    }
  }, [token]);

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

  if (!canManage) {
    return (
      <main className="venue-qr venue-qr-state">
        <h1 className="venue-qr-title">QR del local</h1>
        <p className="message message-error" role="alert">
          {session?.activeVenue
            ? `Tu rol en ${session.activeVenue.name} no permite emitir el QR del local.`
            : "Tu rol no permite emitir el QR del local."}
        </p>
      </main>
    );
  }

  return (
    <main className="venue-qr">
      <header className="venue-qr-header">
        <h1 className="venue-qr-venue">{session?.activeVenue?.name ?? "Local"}</h1>
        <p className="venue-qr-hint">Muestra en una pantalla visible del local</p>
      </header>

      <section className="venue-qr-stage">
        {svg ? (
          <div
            className="venue-qr-code"
            role="img"
            aria-label="Código QR del local"
            dangerouslySetInnerHTML={{ __html: svg }}
          />
        ) : (
          <p className="venue-qr-placeholder" role="status">
            Preparando el código…
          </p>
        )}
      </section>

      <section className="venue-qr-status">
        <p
          className="venue-qr-countdown"
          role="timer"
          aria-label="Segundos para que el código cambie"
        >
          <span className="venue-qr-countdown-value">{remaining}</span>
          <span className="venue-qr-countdown-unit">s</span>
        </p>
        <p className="venue-qr-countdown-label">El código cambia en {remaining} s</p>
      </section>

      {token ? <p className="venue-qr-token">{groupToken(token)}</p> : null}

      {issueError ? (
        <p className="message message-error" role="alert">
          {issueError}
        </p>
      ) : null}
    </main>
  );
}
