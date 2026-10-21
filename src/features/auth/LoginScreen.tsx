/**
 * Login del trabajador: correo y contraseña.
 *
 * Las credenciales nunca se registran en la consola ni se guardan: solo viajan al
 * endpoint de inicio de sesión.
 */
import { useState, type FormEvent } from "react";
import { useOffline } from "../../app/OfflineProvider";
import { ApiError } from "../../lib/api";
import { useAuth } from "./AuthProvider";
import "./styles/auth.css";

function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error && error.message) return error.message;
  return "No se pudo iniciar sesión.";
}

export function LoginScreen() {
  const { signIn } = useAuth();
  const { online } = useOffline();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await signIn(email.trim(), password);
      setPassword("");
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-screen">
      <div className="auth-card">
        <h1 className="auth-title">LiteClock</h1>
        <p className="auth-subtitle">Marca tu entrada y tu salida desde el teléfono.</p>

        {!online ? (
          <p className="banner banner-offline" role="status">
            Sin conexión. Se guardará y se enviará al volver
          </p>
        ) : null}

        <form className="auth-form" onSubmit={handleSubmit} noValidate>
          <label className="field">
            <span className="field-label">Correo</span>
            <input
              className="field-input"
              type="email"
              name="email"
              autoComplete="username"
              inputMode="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
          </label>

          <label className="field">
            <span className="field-label">Contraseña</span>
            <input
              className="field-input"
              type="password"
              name="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
          </label>

          {error ? (
            <p className="message message-error" role="alert">
              {error}
            </p>
          ) : null}

          <button className="button button-primary button-block" type="submit" disabled={busy}>
            {busy ? "Entrando…" : "Entrar"}
          </button>
        </form>

        {import.meta.env.DEV ? (
          <p className="auth-hint">
            Datos de ejemplo: <code>trabajador@ejemplo.invalid</code> ·{" "}
            <code>Solo-Desarrollo-LiteClock-2026!</code>
          </p>
        ) : null}
      </div>
    </main>
  );
}
