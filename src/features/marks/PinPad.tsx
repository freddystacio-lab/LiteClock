/**
 * Campo del PIN personal (terminal del local).
 *
 * El PIN viaja al servidor y nunca se guarda en el dispositivo.
 */
export function PinPad({
  value,
  onChange,
  disabled,
}: {
  value: string;
  onChange: (pin: string) => void;
  disabled?: boolean;
}) {
  return (
    <label className="field">
      <span className="field-label">PIN personal (4 a 8 dígitos)</span>
      <input
        className="field-input field-input-pin"
        type="password"
        inputMode="numeric"
        pattern="[0-9]*"
        maxLength={8}
        autoComplete="off"
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value.replace(/\D/g, ""))}
      />
    </label>
  );
}
