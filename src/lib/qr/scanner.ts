/**
 * Lector de QR con `@zxing/browser`.
 *
 * La cámara es del dispositivo: el video se muestra en un `<video>` y el lector entrega
 * el texto decodificado. Los errores de cámara (permiso denegado, sin cámara) se
 * traducen a un mensaje claro para la persona usuaria.
 */
import { extractQrToken } from "./token";

/** Error del lector de QR con mensaje apto para mostrar en pantalla. */
export class QrScannerError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "QrScannerError";
  }
}

export type QrScannerHandle = { stop: () => void };

export type QrScannerOptions = {
  video: HTMLVideoElement;
  /** Se llama una sola vez con el token leído. */
  onToken: (token: string) => void;
  /** Se llama con un mensaje legible cuando la cámara no está disponible. */
  onError: (message: string) => void;
};

function cameraErrorMessage(error: unknown): string {
  const name = error instanceof Error ? error.name : "";
  switch (name) {
    case "NotAllowedError":
    case "PermissionDeniedError":
      return "No se pudo acceder a la cámara. Permite el uso de la cámara y vuelve a intentarlo.";
    case "NotFoundError":
    case "DevicesNotFoundError":
    case "OverconstrainedError":
      return "No se encontró ninguna cámara disponible en este dispositivo.";
    case "NotReadableError":
    case "TrackStartError":
      return "La cámara está siendo usada por otra aplicación. Ciérrala e inténtalo de nuevo.";
    default:
      return "No se pudo iniciar el lector de QR con la cámara.";
  }
}

/** Arranca el lector de QR sobre el `<video>` indicado. */
export async function startQrScanner(options: QrScannerOptions): Promise<QrScannerHandle> {
  if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
    const message = "Este dispositivo no permite usar la cámara.";
    options.onError(message);
    throw new QrScannerError(message);
  }

  // El lector se carga solo cuando se usa: pesa y no hace falta para el resto de la app.
  const { BrowserQRCodeReader } = await import("@zxing/browser");
  const reader = new BrowserQRCodeReader(undefined, {
    delayBetweenScanSuccess: 500,
    delayBetweenScanAttempts: 120,
  });
  let stopped = false;
  let controls: { stop: () => void } | undefined;

  try {
    controls = await reader.decodeFromVideoDevice(undefined, options.video, (result) => {
      if (stopped || !result) return;
      const token = extractQrToken(result.getText());
      if (!token) {
        options.onError("El código escaneado no es un QR de LiteClock.");
        return;
      }
      stopped = true;
      controls?.stop();
      options.onToken(token);
    });
  } catch (error) {
    const message = cameraErrorMessage(error);
    options.onError(message);
    throw new QrScannerError(message);
  }

  return {
    stop: () => {
      stopped = true;
      controls?.stop();
    },
  };
}
