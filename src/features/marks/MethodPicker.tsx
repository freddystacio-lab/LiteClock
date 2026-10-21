/** Selector del método de validación de identidad. */
import type { MarkMethod } from "../../lib/api";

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
        return (
          <button
            key={method.id}
            type="button"
            role="radio"
            aria-checked={selected}
            className={`method-option${selected ? " method-option-selected" : ""}`}
            onClick={() => onChange(method.id)}
            disabled={disabled}
          >
            <span className="method-label">{method.label}</span>
            <span className="method-note">{method.note}</span>
          </button>
        );
      })}
    </div>
  );
}
