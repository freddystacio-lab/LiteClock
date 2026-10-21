/**
 * Ajustes del trabajador: dispositivo, passkeys y cierre de sesión.
 */
import { useEffect, useState } from "react";
import { useOffline } from "../../app/OfflineProvider";
import { useAuth } from "../../features/auth/AuthProvider";
import { listPasskeys, type PasskeySummary } from "../../lib/api";
import { loadDeviceProfile, saveDeviceName, type DeviceProfile } from "../../lib/device";
import { formatDateTime } from "../../lib/time";
import "./styles/settings.css";

export function SettingsScreen() {
  const { signOut } = useAuth();
  const { pending, sync, online } = useOffline();
  const [device, setDevice] = useState<DeviceProfile | null>(null);
  const [name, setName] = useState("");
  const [saved, setSaved] = useState(false);
  const [passkeys, setPasskeys] = useState<PasskeySummary[] | null>(null);
  const [passkeysError, setPasskeysError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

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

      <section className="settings-section">
        <h2 className="section-title">Passkeys</h2>
        {passkeysError ? <p className="message message-warning">{passkeysError}</p> : null}
        {passkeys === null ? (
          <p className="muted">Cargando passkeys…</p>
        ) : passkeys.length === 0 ? (
          <p className="muted">
            Este dispositivo todavía no tiene passkeys registradas. El registro de passkeys queda
            pendiente en el servidor.
          </p>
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
