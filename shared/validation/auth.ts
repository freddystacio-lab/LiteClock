import * as v from "valibot";

export const loginSchema = v.strictObject({
  email: v.pipe(v.string(), v.trim(), v.email("Escribe un correo válido.")),
  password: v.pipe(v.string(), v.minLength(1), v.maxLength(128)),
});

export const pinSchema = v.strictObject({
  pin: v.pipe(v.string(), v.regex(/^\d{4,8}$/, "El PIN debe tener entre 4 y 8 dígitos.")),
  deviceId: v.pipe(v.string(), v.trim(), v.minLength(8), v.maxLength(64)),
});

export const venueSelectionSchema = v.strictObject({
  venueId: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(64)),
});

export const staffCodeSchema = v.strictObject({
  employeeCode: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(32)),
});
