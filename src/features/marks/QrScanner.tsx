/**
 * Lector de QR con la cámara.
 *
 * Si el navegador no da la cámara o el permiso está denegado, se muestra un mensaje
 * claro en lugar de dejar la pantalla en blanco.
 */
import { useEffect, useRef, useState } from "react";
import { startQrScanner, type QrScannerHandle } from "../../lib/qr/scanner";

export function QrScanner({
  onToken,
  onCancel,
}: {
  onToken: (token: string) => void;
  onCancel: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const tokenHandler = useRef(onToken);
  const [error, setError] = useState<string | null>(null);

  tokenHandler.current = onToken;

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    let handle: QrScannerHandle | null = null;
    let cancelled = false;

    void startQrScanner({
      video,
      onToken: (token) => {
        if (!cancelled) tokenHandler.current(token);
      },
      onError: (message) => {
        if (!cancelled) setError(message);
      },
    })
      .then((scanner) => {
        handle = scanner;
        if (cancelled) scanner.stop();
      })
      .catch(() => {
        // El mensaje ya se mostró en `onError`.
      });

    return () => {
      cancelled = true;
      handle?.stop();
    };
  }, []);

  return (
    <div className="scanner" role="dialog" aria-label="Lector de QR">
      <video className="scanner-video" ref={videoRef} muted playsInline />
      <p className="scanner-hint">Apunta la cámara al QR que muestra el local.</p>
      {error ? (
        <p className="message message-error" role="alert">
          {error}
        </p>
      ) : null}
      <button className="button button-secondary button-block" type="button" onClick={onCancel}>
        Cancelar
      </button>
    </div>
  );
}
