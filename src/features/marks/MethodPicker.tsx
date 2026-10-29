/** Selector del método de validación de identidad. */
import type { MarkMethod } from "../../lib/api";
import { QR_METHOD_DISABLED } from "../../../shared/marks/contracts";

export type MethodId = MarkMethod;

type MethodOption = {
  id: MethodId;
  label: string;
  note: string;
};

export const MARK_METHODS: MethodOption[] = [
  { id: "passkey", label: "Passkey", note: "Verificación con el teléfono" },
  { id: "qr_biometric", label: "QR + biometría", note: "Escanea el QR del local" },
  { id: "pin", label: "PIN", note: "Terminal del local" },
];

/**
 * Métodos que la app no ofrece porque el servidor los rechaza (tarjeta 13: el
 * `userVerified` del QR nunca fue prueba verificable). Se muestran como no
 * utilizables, no se ocultan.
 */
const UNAVAILABLE_METHODS: Record<MethodId, boolean> = {
  passkey: false,
  qr_biometric: QR_METHOD_DISABLED,
  pin: false,
};

export function MethodPicker({
  value,
  onChange,
  disabled,
}: {
  value: MethodId;
  onChange: (method: MethodId) => void;
  disabled?: boolean;
}) {
  return (
    <div className="method-picker" role="radiogroup" aria-label="Método de validación">
      {MARK_METHODS.map((method) => {
        const selected = method.id === value;
        const unavailable = UNAVAILABLE_METHODS[method.id];
        return (
          <button
            key={method.id}
            type="button"
            role="radio"
            aria-checked={selected}
            className={`method-option${selected ? " method-option-selected" : ""}`}
            onClick={() => onChange(method.id)}
            disabled={disabled || unavailable}
          >
            <span className="method-label">{method.label}</span>
            <span className="method-note">{unavailable ? "Fuera de servicio" : method.note}</span>
          </button>
        );
      })}
    </div>
  );
}
