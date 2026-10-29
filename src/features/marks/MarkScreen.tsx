/**
 * Pantalla principal del trabajador: marcar entrada y salida.
 *
 * La hora oficial la calcula el servidor. Si el dispositivo no tiene red, la marca se
 * guarda en la cola local con su firma y se envía al volver la conexión.
 */
import { useEffect, useState } from "react";
import { useOffline } from "../../app/OfflineProvider";
import {
  ApiError,
  createMark,
  listMarks,
  requestAssertionChallenge,
  type MarkEvidence,
  type MarkKind,
} from "../../lib/api";
import { loadDeviceProfile, type DeviceProfile } from "../../lib/device";
import { uuidV4 } from "../../lib/id";
import { assertPasskey } from "../../lib/passkey/passkey";
import { QR_METHOD_DISABLED_MESSAGE } from "../../../shared/marks/contracts";
import { LastMarkPanel } from "./LastMarkPanel";
import { MethodPicker, type MethodId } from "./MethodPicker";
import { PinPad } from "./PinPad";
import type { LastMarkView } from "./types";
import "./styles/marks.css";

type PendingMark = {
  kind: MarkKind;
  method: MethodId;
  deviceId: string;
  clientMarkedAt: number;
  evidence: MarkEvidence;
};

function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error && error.message) return error.message;
  return "No se pudo registrar la marca.";
}

/** `true` cuando el fallo es de red: la marca se guarda en la cola local. */
function isNetworkFailure(error: unknown): boolean {
  if (!(error instanceof ApiError)) return false;
  return error.code === "NETWORK_ERROR" || error.status >= 500;
}

/** Solo el PIN puede viajar en la cola offline (tarjeta 13). */
const OFFLINE_ONLY_PIN_MESSAGE =
  "Sin conexión solo se puede marcar con el PIN del local: la passkey y el QR necesitan validar contra el servidor.";

export function MarkScreen() {
  const { online, pending, enqueue, sync, addNotice } = useOffline();
  const [device, setDevice] = useState<DeviceProfile | null>(null);
  const [method, setMethod] = useState<MethodId>("passkey");
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastMark, setLastMark] = useState<LastMarkView | null>(null);

  useEffect(() => {
    let cancelled = false;
    void loadDeviceProfile()
      .then((profile) => {
        if (!cancelled) setDevice(profile);
      })
      .catch(() => {
        // Sin almacenamiento local no se puede firmar la cola: se avisa al marcar.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    void listMarks()
      .then((marks) => {
        if (cancelled || marks.length === 0) return;
        const last = marks[marks.length - 1];
        if (!last) return;
        setLastMark({
          kind: last.kind,
          markedAt: last.markedAt,
          assurance: last.assurance,
          pending: false,
        });
      })
      .catch(() => {
        // Sin historial del servidor se muestra el estado local.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  function handleMethodChange(next: MethodId) {
    setMethod(next);
    setError(null);
  }

  /** Junta la evidencia del método elegido. Devuelve `null` si falta algo. */
  async function collectEvidence(): Promise<MarkEvidence | null> {
    if (method === "pin") {
      if (!/^\d{4,8}$/.test(pin)) {
        setError("El PIN debe tener entre 4 y 8 dígitos.");
        return null;
      }
      return { pin };
    }

    if (method === "passkey") {
      try {
        const { challenge } = await requestAssertionChallenge();
        return await assertPasskey(challenge);
      } catch (caught) {
        setError(errorMessage(caught));
        return null;
      }
    }

    // El método QR + biometría está deshabilitado de extremo a extremo
    // (tarjeta 13): el servidor rechaza su evidencia, no se reúne.
    setError(QR_METHOD_DISABLED_MESSAGE);
    return null;
  }

  async function queueMark(mark: PendingMark) {
    await enqueue({
      kind: mark.kind,
      method: mark.method,
      deviceId: mark.deviceId,
      clientMarkedAt: mark.clientMarkedAt,
      evidence: mark.evidence,
    });
    setLastMark({
      kind: mark.kind,
      markedAt: mark.clientMarkedAt,
      assurance: null,
      pending: true,
    });
    addNotice({
      tone: "info",
      text: "Sin conexión: la marca quedó guardada y se enviará al volver.",
    });
  }

  /**
   * Guarda la marca en la cola local. Solo el PIN puede viajar offline: la
   * passkey exige un challenge del servidor y el QR está deshabilitado, así que
   * encolarlos solo aplazaría un rechazo seguro (tarjeta 13).
   */
  async function queueOfflineMark(mark: PendingMark) {
    if (mark.method !== "pin") {
      setError(OFFLINE_ONLY_PIN_MESSAGE);
      return;
    }
    await queueMark(mark);
  }

  async function handleMark(kind: MarkKind) {
    if (busy) return;
    setError(null);
    setBusy(true);
    let mark: PendingMark | null = null;
    try {
      const evidence = await collectEvidence();
      if (!evidence) return;
      if (!device) {
        setError("El dispositivo todavía no está listo. Recarga la app e inténtalo de nuevo.");
        return;
      }
      mark = {
        kind,
        method,
        deviceId: device.deviceId,
        clientMarkedAt: Date.now(),
        evidence,
      };
      if (!online) {
        await queueOfflineMark(mark);
        return;
      }
      const response = await createMark({ ...mark, clientEventId: uuidV4() });
      setLastMark({
        kind: response.kind,
        markedAt: response.markedAt,
        assurance: response.assurance,
        pending: false,
      });
      setPin("");
      if (pending > 0) void sync();
    } catch (caught) {
      if (mark && isNetworkFailure(caught)) {
        await queueOfflineMark(mark);
        return;
      }
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mark-screen">
      <LastMarkPanel lastMark={lastMark} />

      <div className="mark-actions">
        <button
          className="button button-mark button-entry"
          type="button"
          onClick={() => void handleMark("entry")}
          disabled={busy}
        >
          Entrada
        </button>
        <button
          className="button button-mark button-exit"
          type="button"
          onClick={() => void handleMark("exit")}
          disabled={busy}
        >
          Salida
        </button>
      </div>

      <section className="mark-method">
        <h2 className="section-title">Cómo validar</h2>
        <MethodPicker value={method} onChange={handleMethodChange} disabled={busy} />

        {method === "passkey" ? (
          <p className="muted">El teléfono te pedirá verificar tu identidad antes de marcar.</p>
        ) : null}

        {method === "pin" ? <PinPad value={pin} onChange={setPin} disabled={busy} /> : null}

        {method === "qr_biometric" ? (
          <p className="message message-warning" role="note">
            {QR_METHOD_DISABLED_MESSAGE}
          </p>
        ) : null}

        {error ? (
          <p className="message message-error" role="alert">
            {error}
          </p>
        ) : null}

        {pending > 0 ? (
          <p className="message message-info">
            {pending === 1
              ? "Hay 1 marca pendiente de sincronizar."
              : `Hay ${pending} marcas pendientes de sincronizar.`}
          </p>
        ) : null}
      </section>
    </div>
  );
}
