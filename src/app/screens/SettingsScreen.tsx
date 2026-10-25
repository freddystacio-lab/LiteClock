/**
 * Ajustes del trabajador: dispositivo, passkeys y cierre de sesión.
 */
import { useEffect, useState } from "react";
import { browserSupportsWebAuthn } from "@simplewebauthn/browser";
import { useOffline } from "../../app/OfflineProvider";
import { useAuth } from "../../features/auth/AuthProvider";
import {
  ApiError,
  DEVICE_LABEL_MAX,
  deviceLabelProblem,
  emptyPasskeysCopy,
  listPasskeys,
  registerPasskey,
  type PasskeySummary,
} from "../../lib/api";
import { loadDeviceProfile, saveDeviceName, type DeviceProfile } from "../../lib/device";
import { formatDateTime } from "../../lib/time";
import "./styles/settings.css";

/** Aviso que deja la ceremonia de registro en pantalla. */
type RegisterMessage = { tone: "ok" | "warning" | "error"; text: string };

export function SettingsScreen() {
  const { signOut } = useAuth();
  const { pending, sync, online } = useOffline();
  const [device, setDevice] = useState<DeviceProfile | null>(null);
  const [name, setName] = useState("");
  const [saved, setSaved] = useState(false);
  const [passkeys, setPasskeys] = useState<PasskeySummary[] | null>(null);
  const [passkeysError, setPasskeysError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // La ceremonia existe solo con contexto seguro (https o localhost) y WebAuthn:
  // sin eso Ajustes sigue funcionando en modo lectura. Una evaluación al montar:
  // la capacidad del navegador no cambia durante la sesión.
  const [canRegister] = useState(
    () =>
      typeof window !== "undefined" && window.isSecureContext === true && browserSupportsWebAuthn(),
  );

  // Registro de passkeys: etiqueta capturada antes de la ceremonia y estados claros.
  const [label, setLabel] = useState("");
  const [labelProblem, setLabelProblem] = useState<string | null>(null);
  const [registering, setRegistering] = useState(false);
  const [registerMessage, setRegisterMessage] = useState<RegisterMessage | null>(null);

  useEffect(() => {
    let cancelled = false;
    void loadDeviceProfile()
      .then((profile) => {
        if (cancelled) return;
        setDevice(profile);
        setName(profile.deviceName);
      })
      .catch(() => {
        // Sin almacenamiento local no hay ajustes que mostrar.
      });
    void listPasskeys()
      .then((list) => {
        if (!cancelled) setPasskeys(list);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setPasskeys([]);
        setPasskeysError(
          error instanceof Error && error.message
            ? error.message
            : "No se pudieron leer las passkeys del servidor.",
        );
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleSave(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      const profile = await saveDeviceName(name);
      setDevice(profile);
      setSaved(true);
    } catch {
      setSaved(false);
    } finally {
      setBusy(false);
    }
  }

  async function handleRegister(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (registering) return;
    // La etiqueta se captura y valida antes de empezar la ceremonia.
    const problem = deviceLabelProblem(label);
    if (problem) {
      setLabelProblem(problem);
      return;
    }
    setLabelProblem(null);
    setRegisterMessage(null);
    setRegistering(true);
    try {
      const registration = await registerPasskey(label);
      // Éxito real: la lista del servidor ya incluye la passkey nueva.
      setPasskeys(registration.passkeys);
      setPasskeysError(null);
      setLabel("");
      setRegisterMessage({
        tone: "ok",
        text: `Passkey «${registration.deviceLabel}» registrada.`,
      });
    } catch (error: unknown) {
      const message =
        error instanceof Error && error.message
          ? error.message
          : "No se pudo registrar la passkey.";
      const canceled = error instanceof ApiError && error.code === "WEBAUTHN_CANCELED";
      // La lista previa queda intacta y el mensaje invita a reintentar; nada se
      // imprime en consola con datos de la credencial o del challenge.
      setRegisterMessage({ tone: canceled ? "warning" : "error", text: message });
    } finally {
      setRegistering(false);
    }
  }

  return (
    <div className="settings-screen">
      <section className="settings-section">
        <h2 className="section-title">Este dispositivo</h2>
        <form className="settings-form" onSubmit={handleSave}>
          <label className="field">
            <span className="field-label">Nombre del dispositivo</span>
            <input
              className="field-input"
              type="text"
              maxLength={40}
              value={name}
              onChange={(event) => {
                setName(event.target.value);
                setSaved(false);
              }}
            />
          </label>
          <p className="muted">
            Identificador del dispositivo:{" "}
            <code className="device-id">{device?.deviceId ?? "—"}</code>
          </p>
          <button className="button button-secondary" type="submit" disabled={busy}>
            Guardar nombre
          </button>
          {saved ? (
            <p className="message message-ok">Nombre guardado en este dispositivo.</p>
          ) : null}
        </form>
      </section>

      <section className="settings-section" aria-busy={registering}>
        <h2 className="section-title">Passkeys</h2>
        {passkeysError ? <p className="message message-warning">{passkeysError}</p> : null}
        {canRegister ? (
          <form className="settings-form" onSubmit={handleRegister}>
            <label className="field">
              <span className="field-label">Nombre de la nueva passkey</span>
              <input
                className="field-input"
                type="text"
                maxLength={DEVICE_LABEL_MAX}
                value={label}
                onChange={(event) => {
                  setLabel(event.target.value);
                  setLabelProblem(null);
                }}
                placeholder="Teléfono de Ana"
                disabled={registering}
              />
            </label>
            {labelProblem ? (
              <p className="message message-error" role="alert">
                {labelProblem}
              </p>
            ) : null}
            <button className="button button-primary" type="submit" disabled={registering}>
              Registrar passkey
            </button>
          </form>
        ) : (
          <p className="message message-warning">
            Este navegador o conexión no permite crear passkeys (necesita HTTPS o localhost).
          </p>
        )}
        {/* Región viva siempre montada: el lector de pantalla anuncia el arranque de la
            ceremonia («Esperando el autenticador…») y su resultado sin remontar el nodo. */}
        <div aria-live="polite" aria-atomic="true">
          {registering ? <p className="muted">Esperando el autenticador…</p> : null}
          {registerMessage ? (
            <p
              className={`message message-${registerMessage.tone}`}
              role={registerMessage.tone === "ok" ? "status" : "alert"}
            >
              {registerMessage.text}
            </p>
          ) : null}
        </div>
        {passkeys === null ? (
          <p className="muted">Cargando passkeys…</p>
        ) : passkeys.length === 0 ? (
          <p className="muted">{emptyPasskeysCopy(canRegister)}</p>
        ) : (
          <ul className="passkey-list">
            {passkeys.map((passkey) => (
              <li key={passkey.id} className="passkey-item">
                <span className="passkey-name">{passkey.deviceLabel}</span>
                <span className="passkey-meta">
                  {passkey.lastUsedAt
                    ? `Último uso: ${formatDateTime(passkey.lastUsedAt)}`
                    : "Sin uso"}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="settings-section">
        <h2 className="section-title">Marcas pendientes</h2>
        <p className="muted">
          {pending === 0
            ? "No hay marcas esperando por enviarse."
            : `Hay ${pending} marcas esperando por enviarse.`}
        </p>
        <button
          className="button button-secondary"
          type="button"
          onClick={() => void sync()}
          disabled={!online || pending === 0}
        >
          Sincronizar ahora
        </button>
      </section>

      <section className="settings-section">
        <h2 className="section-title">Sesión</h2>
        <button className="button button-danger" type="button" onClick={() => void signOut()}>
          Cerrar sesión
        </button>
      </section>
    </div>
  );
}
