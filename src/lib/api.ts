/**
 * Cliente HTTP del PWA del trabajador.
 *
 * - El transporte es el `fetch` de `void/client`: mismo cliente que usa el resto de la
 *   app, con `FetchError` y cuerpo JSON ya parseado.
 * - El mapa de rutas de Void (`RouteMap`) se genera a partir de `routes/`, y en esta
 *   rama todavía no existe (lo implementa la tarjeta 03). Por eso las rutas están en
 *   una unión cerrada y el `as never` se aplica en un único punto: cuando la tarjeta
 *   03 integre sus rutas, se quita el cast y se recupera el tipado de extremo a
 *   extremo sin tocar el resto del cliente.
 */
import { fetch as voidFetch, FetchError } from "void/client";
import { startRegistration } from "@simplewebauthn/browser";
import type {
  PublicKeyCredentialCreationOptionsJSON,
  RegistrationResponseJSON,
} from "@simplewebauthn/browser";
import type { ApiErrorBody, ErrorCode, PublicUser, Role } from "../../shared/auth/contracts";
import type { HoursReport, VenueHoursReport } from "../../shared/hours/contracts";
import type { ReportKind, ReportSummary } from "../../shared/reports/contracts";

// Los contratos de horas y reportes viven en `shared/`: el servidor y el navegador usan
// los mismos tipos, así que no pueden desincronizarse.
export type {
  HoursDay,
  HoursReport,
  VenueHoursReport,
  VenueHoursStaffEntry,
} from "../../shared/hours/contracts";
export type { HoursAnomaly, HoursSession } from "../../shared/hours/calc";
export type {
  ReportDayRow,
  ReportKind,
  ReportStaffRow,
  ReportSummary,
  ReportTotals,
} from "../../shared/reports/contracts";

/** Rutas que consume el PWA del trabajador. */
export type ApiPath =
  | "/api/auth/sign-in/email"
  | "/api/auth/sign-out"
  | "/api/auth/get-session"
  | "/api/session"
  | "/api/session/venue"
  | "/api/marks"
  | "/api/marks/sync"
  | "/api/qr/issue"
  | "/api/passkeys"
  | "/api/passkeys/assertion"
  | "/api/passkeys/assertion/options"
  | "/api/passkeys/register/options"
  | "/api/passkeys/register/verify"
  | "/api/shifts"
  | "/api/shifts/venue"
  | `/api/shifts/${string}`
  | "/api/hours"
  | "/api/hours/venue"
  | "/api/reports/summary"
  | "/api/supervisor/marks"
  | "/api/supervisor/corrections"
  | `/api/supervisor/corrections/${string}/review`;

export type MarkKind = "entry" | "exit";
export type MarkMethod = "passkey" | "qr_biometric" | "pin";
export type Assurance = "high" | "medium" | "low";

/** Evidencia de una aserción WebAuthn (base64url), según la tarjeta 03. */
export type PasskeyEvidence = {
  credentialId: string;
  clientDataJSON: string;
  authenticatorData: string;
  signature: string;
  userHandle?: string;
};

/** Evidencia del método QR + biometría, según la tarjeta 03. */
export type QrBiometricEvidence = {
  qrToken: string;
  userVerified: boolean;
  authenticatorAttachment?: string;
};

/** Evidencia del método PIN, según la tarjeta 03. */
export type PinEvidence = { pin: string };

export type MarkEvidence = PasskeyEvidence | QrBiometricEvidence | PinEvidence;

export type MarkRequest = {
  kind: MarkKind;
  method: MarkMethod;
  deviceId: string;
  clientMarkedAt?: number;
  clientEventId?: string;
  evidence: MarkEvidence;
};

/** Respuesta 201 de `POST /api/marks` y forma de cada marca en `GET /api/marks`. */
export type MarkSummary = {
  id: string;
  kind: MarkKind;
  method: MarkMethod;
  assurance: Assurance;
  markedAt: number;
  offline: boolean;
  clockSkewSeconds: number | null;
};

/** Marca de la lista de `GET /api/marks`: además dice de quién y de qué local es. */
export type ListedMark = MarkSummary & { venueId: string; staffId: string };

/** Marca que viaja en la cola offline y en `POST /api/marks/sync`. */
export type SyncMark = {
  clientEventId: string;
  kind: MarkKind;
  method: MarkMethod;
  deviceId: string;
  clientMarkedAt: number;
  evidence: MarkEvidence;
};

export type SyncAccepted = {
  clientEventId: string;
  id: string;
  markedAt: number;
  clockSkewSeconds: number | null;
};

export type SyncRejectionReason = "FUERA_DE_VENTANA" | "EVIDENCIA_INVALIDA";

export type SyncRejection = { clientEventId: string; reason: SyncRejectionReason };

export type SyncResponse = {
  accepted: SyncAccepted[];
  rejected: SyncRejection[];
};

/** Sede de la sesión. La forma replica `VenueMembership` de `shared/auth/contracts.ts`. */
export type SessionVenue = { id: string; name: string; role: Role };

/**
 * Contexto de sesión. Replica `SessionContext` de `shared/auth/session.ts`; ese módulo
 * no se importa en el navegador porque arrastra el runtime de Workers.
 */
export type SessionContext = {
  authenticated: boolean;
  user: PublicUser | null;
  venues: SessionVenue[];
  activeVenue: SessionVenue | null;
  permissions: readonly string[];
  needsVenueSelection: boolean;
};

export type PasskeySummary = {
  id: string;
  credentialId: string;
  deviceLabel: string;
  createdAt: number | null;
  lastUsedAt: number | null;
};

export type ApiErrorCode =
  | ErrorCode
  | "NETWORK_ERROR"
  | "ENDPOINT_MISSING"
  | "WEBAUTHN_CANCELED"
  | "WEBAUTHN_FAILED";

/** Challenge de aserción emitido por el servidor (cookie firmada `liteclock.assertion`). */
export type AssertionChallenge = { challenge: string; expiresAt: number };

/** Error de API con mensaje apto para mostrar en pantalla. */
export class ApiError extends Error {
  readonly status: number;
  readonly code: ApiErrorCode;

  constructor(message: string, status: number, code: ApiErrorCode) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

const MESSAGES_BY_STATUS: Record<number, string> = {
  400: "Revisa los datos ingresados.",
  401: "Inicia sesión para continuar.",
  403: "No tienes permiso para esta operación.",
  404: "El servidor no implementó este endpoint.",
  409: "La solicitud entra en conflicto con el estado actual.",
  429: "Demasiados intentos. Espera un momento y vuelve a intentarlo.",
  500: "El servidor no pudo completar la solicitud.",
};

function messageForStatus(status: number): string {
  return MESSAGES_BY_STATUS[status] ?? "No se pudo completar la solicitud.";
}

function toApiError(error: unknown): ApiError {
  if (error instanceof FetchError) {
    const status = error.status ?? 0;
    const body = error.data as Partial<ApiErrorBody> | undefined;
    const code = body?.error?.code;
    const message = body?.error?.message ?? messageForStatus(status);
    const fallback: ApiErrorCode =
      status === 0 ? "NETWORK_ERROR" : status === 404 ? "ENDPOINT_MISSING" : "INTERNAL_ERROR";
    return new ApiError(message, status, code ?? fallback);
  }
  if (error instanceof TypeError) {
    return new ApiError("No hay conexión con el servidor.", 0, "NETWORK_ERROR");
  }
  return new ApiError("No se pudo completar la solicitud.", 0, "NETWORK_ERROR");
}

type RequestOptions = {
  method?: "GET" | "POST" | "PATCH" | "DELETE";
  body?: unknown;
  query?: Record<string, string>;
};

async function request<T>(path: ApiPath, options: RequestOptions = {}): Promise<T> {
  try {
    const result = await voidFetch(
      path as never,
      {
        method: options.method ?? "GET",
        body: options.body,
        query: options.query,
      } as never,
    );
    // Una ruta que no existe en el servidor devuelve el index.html del SPA: no es JSON.
    if (typeof result === "string") {
      throw new ApiError(
        "El servidor todavía no implementa este endpoint.",
        404,
        "ENDPOINT_MISSING",
      );
    }
    return result as T;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw toApiError(error);
  }
}

/** Inicia sesión con correo y contraseña. Nunca registra las credenciales. */
export async function signIn(email: string, password: string): Promise<PublicUser> {
  const body = await request<{ user?: PublicUser }>("/api/auth/sign-in/email", {
    method: "POST",
    body: { email, password },
  });
  if (!body.user) {
    throw new ApiError("El servidor no devolvió la sesión.", 500, "INTERNAL_ERROR");
  }
  return body.user;
}

/** Cierra la sesión en el servidor. */
export async function signOut(): Promise<void> {
  await request<{ success?: boolean }>("/api/auth/sign-out", { method: "POST", body: {} });
}

/** Lee la sesión de Better Auth (sin sedes). */
export async function getAuthSession(): Promise<PublicUser | null> {
  const body = await request<{ user?: PublicUser | null }>("/api/auth/get-session");
  return body.user ?? null;
}

/**
 * Lee el contexto de sesión: usuario, sedes disponibles y sede activa.
 * La sede activa sale de la cookie firmada del servidor, nunca del cliente.
 * Sin sesión, el servidor responde 401 y aquí se devuelve el contexto vacío.
 */
export async function getSessionContext(): Promise<SessionContext> {
  try {
    return await request<SessionContext>("/api/session");
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) {
      return {
        authenticated: false,
        user: null,
        venues: [],
        activeVenue: null,
        permissions: [],
        needsVenueSelection: false,
      };
    }
    throw error;
  }
}

/** Elige la sede activa. El servidor la guarda en la cookie firmada. */
export async function selectVenue(venueId: string): Promise<SessionVenue> {
  const body = await request<{ activeVenue: SessionVenue }>("/api/session/venue", {
    method: "POST",
    body: { venueId },
  });
  return body.activeVenue;
}

/** Envía una marca y devuelve la garantía que decidió el servidor. */
export async function createMark(mark: MarkRequest): Promise<MarkSummary> {
  return request<MarkSummary>("/api/marks", { method: "POST", body: mark });
}

/** Sincroniza un lote de marcas creadas sin conexión. */
export async function syncMarks(marks: SyncMark[]): Promise<SyncResponse> {
  const body = await request<SyncResponse>("/api/marks/sync", { method: "POST", body: { marks } });
  return { accepted: body.accepted ?? [], rejected: body.rejected ?? [] };
}

/** Lista las marcas visibles para la sesión. */
export async function listMarks(
  params: { from?: number; to?: number } = {},
): Promise<ListedMark[]> {
  const query: Record<string, string> = {};
  if (params.from !== undefined) query.from = String(params.from);
  if (params.to !== undefined) query.to = String(params.to);
  const body = await request<ListedMark[]>("/api/marks", { query });
  return Array.isArray(body) ? body : [];
}

/** Token QR emitido por el servidor para la sede de la sesión. */
export type QrTokenIssue = { token: string; expiresAt: number };

/** Lista las passkeys registradas en el servidor. */
export async function listPasskeys(): Promise<PasskeySummary[]> {
  const body = await request<PasskeySummary[]>("/api/passkeys");
  return Array.isArray(body) ? body : [];
}

/**
 * Pide un token QR de un solo uso para la pantalla del local.
 *
 * El token se pide con la sesión del supervisor y la sede sale del servidor:
 * el cliente nunca elige el local del token.
 */
export async function issueQrToken(): Promise<QrTokenIssue> {
  const body = await request<QrTokenIssue>("/api/qr/issue", { method: "POST", body: {} });
  return {
    token: body.token,
    expiresAt: body.expiresAt,
  };
}

/**
 * Pide al servidor un challenge de aserción.
 *
 * La tarjeta documenta `POST /api/passkeys/assertion/options`, pero la base lo publica
 * en `routes/api/passkeys/assertion.ts` (ruta `/api/passkeys/assertion`). Se intenta la
 * ruta documentada y, si el servidor no la tiene, la implementada: el challenge lo emite
 * el servidor en ambos casos y deja la cookie firmada `liteclock.assertion`.
 */
export async function requestAssertionChallenge(): Promise<AssertionChallenge> {
  try {
    return await request<AssertionChallenge>("/api/passkeys/assertion/options", {
      method: "POST",
      body: {},
    });
  } catch (error) {
    if (error instanceof ApiError && error.code === "ENDPOINT_MISSING") {
      return request<AssertionChallenge>("/api/passkeys/assertion", { method: "POST", body: {} });
    }
    throw error;
  }
}

/* ------------------------------------------------------------------ *
 * Registro de passkeys en Ajustes (tarjeta 12)
 * ------------------------------------------------------------------ */

/**
 * Límite de la etiqueta de dispositivo que valida el servidor
 * (`MAX_DEVICE_LABEL` de `shared/passkeys/registration.ts`, solo lectura).
 */
export const DEVICE_LABEL_MAX = 100;

/** Opciones de registro del servidor: las de la librería más la caducidad del challenge. */
export type PasskeyRegistrationOptions = PublicKeyCredentialCreationOptionsJSON & {
  expiresAt: number;
};

/**
 * Por qué la etiqueta no se puede usar: un mensaje listo para mostrar; `null` si vale.
 * Se valida ANTES de pedir opciones: la ceremonia no empieza con etiqueta inválida.
 */
export function deviceLabelProblem(label: string): string | null {
  const trimmed = label.trim();
  if (trimmed.length === 0) {
    return "Ingresa un nombre para reconocer esta passkey (por ejemplo, «Teléfono de Ana»).";
  }
  if (trimmed.length > DEVICE_LABEL_MAX) {
    return `El nombre no puede pasar de ${DEVICE_LABEL_MAX} caracteres.`;
  }
  return null;
}

/**
 * Texto de la lista vacía de Ajustes. Solo cuando el registro está disponible en este
 * contexto (HTTPS o localhost) el mensaje invita a crear una; si no, es neutro: no se
 * pide una acción que este navegador no puede hacer aquí.
 */
export function emptyPasskeysCopy(canRegister: boolean): string {
  return canRegister
    ? "Todavía no tienes passkeys registradas. Crea una con un nombre que la identifique."
    : "Todavía no tienes passkeys registradas.";
}

/**
 * Paso 1 del contrato: opciones de registro del propio trabajador. El challenge y su
 * cookie HttpOnly quedan bajo control del servidor; aquí solo se pasan al navegador,
 * nunca se guardan ni se muestran.
 */
export async function fetchPasskeyRegistrationOptions(): Promise<PasskeyRegistrationOptions> {
  return request<PasskeyRegistrationOptions>("/api/passkeys/register/options", {
    method: "POST",
    body: {},
  });
}

/**
 * Paso 3 del contrato: verifica y guarda la credencial que creó el navegador. El
 * servidor exige el challenge de la cookie de esta sesión y la etiqueta recortada
 * (`v.pipe(v.trim(), …)`); se envía ya recortada para que el contrato se cumpla igual
 * aunque el servidor cambie.
 */
export async function verifyPasskeyRegistration(
  credential: RegistrationResponseJSON,
  deviceLabel: string,
): Promise<PasskeySummary> {
  return request<PasskeySummary>("/api/passkeys/register/verify", {
    method: "POST",
    body: { credential, deviceLabel },
  });
}

/**
 * Mensaje claro de lo que el navegador no pudo hacer en la ceremonia. No incluye
 * datos técnicos de la credencial ni del challenge: nada de eso va a consola o UI.
 */
export function describeWebAuthnError(error: unknown): { message: string; canceled: boolean } {
  const name = error instanceof Error ? error.name : "";
  if (name === "NotAllowedError") {
    return {
      // Lo lanza el navegador al cancelar, cerrar la ventana o agotar el tiempo.
      message:
        "El navegador cerró el registro (se canceló o se agotó el tiempo). Puedes iniciarlo de nuevo.",
      canceled: true,
    };
  }
  if (name === "InvalidStateError") {
    return {
      message:
        "Esta passkey ya está creada en el autenticador. No hace falta registrarla otra vez.",
      canceled: true,
    };
  }
  if (name === "NotSupportedError" || name === "SecurityError") {
    return {
      message:
        "Este navegador no permitió crear la passkey. Prueba con otro navegador o dispositivo.",
      canceled: false,
    };
  }
  return {
    message: "El navegador no pudo crear la passkey. Puedes reintentarlo.",
    canceled: false,
  };
}

/**
 * Puertos de la ceremonia. Por defecto el navegador y el servidor reales; en los
 * tests se reemplazan por dobles para probar orden, cancelación y errores de API
 * sin un autenticador WebAuthn.
 */
export type PasskeyRegistrationPort = {
  /** Paso 1: opciones emitidas por el servidor (challenge en su cookie). */
  declareOptions: () => Promise<PasskeyRegistrationOptions>;
  /** Paso 2: ceremonia `startRegistration` del navegador. */
  createCredential: (options: PasskeyRegistrationOptions) => Promise<RegistrationResponseJSON>;
  /** Paso 3: verify en el servidor con la credencial y la etiqueta recortada. */
  sendVerify: (
    credential: RegistrationResponseJSON,
    deviceLabel: string,
  ) => Promise<PasskeySummary>;
  /** Paso 4: refresco de la lista del servidor. */
  refreshList: () => Promise<PasskeySummary[]>;
};

export function defaultPasskeyRegistrationPort(): PasskeyRegistrationPort {
  return {
    declareOptions: fetchPasskeyRegistrationOptions,
    // El servidor envuelve las opciones de la librería con `expiresAt` (caducidad del
    // challenge, asunto del servidor); `startRegistration` espera el JSON sin esa clave,
    // así que se descarta aquí y nunca llega al navegador.
    createCredential: ({ expiresAt: _expiresAt, ...optionsJSON }) =>
      startRegistration({ optionsJSON }),
    sendVerify: verifyPasskeyRegistration,
    refreshList: listPasskeys,
  };
}

export type PasskeyRegistrationResult = {
  /** Lista del servidor ya actualizada, con la passkey nueva dentro. */
  passkeys: PasskeySummary[];
  /** Etiqueta que quedó registrada, ya recortada. */
  deviceLabel: string;
};

/**
 * Ceremonia completa de registro:
 *
 * 1. valida la etiqueta (capturada antes de empezar) y pide opciones;
 * 2. corre `startRegistration` en el navegador: si se cancela o falla, NO se
 *    llama ni a verify ni al refresco;
 * 3. envía la credencial a `/api/passkeys/register/verify`;
 * 4. refresca `GET /api/passkeys`. Sin lista nueva NO hay éxito: la UI no puede
 *    prometer una passkey que no esté en la lista del servidor.
 *
 * Los errores llegan con mensaje listo para mostrar en pantalla.
 */
export async function registerPasskey(
  label: string,
  ports: PasskeyRegistrationPort = defaultPasskeyRegistrationPort(),
): Promise<PasskeyRegistrationResult> {
  const problem = deviceLabelProblem(label);
  if (problem) {
    throw new ApiError(problem, 400, "INVALID_INPUT");
  }
  const cleanLabel = label.trim();

  // 1. Opciones: el challenge vive en la cookie del servidor, no aquí.
  const options = await ports.declareOptions();

  // 2. Ceremonia del navegador. Cancelar NO llega a verify.
  let credential: RegistrationResponseJSON;
  try {
    credential = await ports.createCredential(options);
  } catch (error: unknown) {
    const described = describeWebAuthnError(error);
    throw new ApiError(
      described.message,
      0,
      described.canceled ? "WEBAUTHN_CANCELED" : "WEBAUTHN_FAILED",
    );
  }

  // 3. Verify con la etiqueta capturada y recortada.
  const created = await ports.sendVerify(credential, cleanLabel);

  // 4. El éxito exige la lista del servidor confirmándola. Si el refresco falla o
  //    omite la credencial, la passkey SÍ quedó registrada y el mensaje lo dice:
  //    nunca un éxito falso, nunca un pánico que invite a repetir el registro.
  let list: PasskeySummary[];
  try {
    list = await ports.refreshList();
  } catch {
    throw new ApiError(
      "La passkey se registró, pero la lista no quedó actualizada. Abre Ajustes de nuevo para confirmarla.",
      0,
      "INTERNAL_ERROR",
    );
  }
  if (!list.some((passkey) => passkey.id === created.id)) {
    throw new ApiError(
      "La passkey se registró, pero la lista no quedó actualizada. Abre Ajustes de nuevo para confirmarla.",
      0,
      "INTERNAL_ERROR",
    );
  }
  return { passkeys: list, deviceLabel: cleanLabel };
}

/* ------------------------------------------------------------------ *
 * Turnos
 * ------------------------------------------------------------------ */

/** Turno de la API de turnos. Las horas son epoch en milisegundos. */
export type ShiftSummary = {
  id: string;
  venueId: string;
  staffId: string;
  staffName: string;
  startsAt: number;
  endsAt: number;
  label: string | null;
  note: string | null;
  createdAt: number;
  updatedAt: number;
};

/** Sede activa con su zona horaria: las horas se muestran en esa zona. */
export type ShiftVenue = { id: string; name: string; timezone: string };

/** Persona con membresía activa en la sede. */
export type ShiftStaff = { id: string; fullName: string; role: Role };

/** Contexto de la sede: zona horaria y personal (si el permiso alcanza). */
export type ShiftContext = { venue: ShiftVenue; staff: ShiftStaff[]; staffId: string };

/** Datos para crear o editar un turno. */
export type ShiftDraft = {
  staffId: string;
  startsAt: number;
  endsAt: number;
  label?: string;
  note?: string;
};

/**
 * Datos de la sede de la sesión: nombre, zona horaria y personal.
 * La zona horaria viene del servidor porque las horas se muestran en la hora de la sede.
 */
export async function getShiftContext(): Promise<ShiftContext> {
  const body = await request<ShiftContext>("/api/shifts/venue");
  return { venue: body.venue, staff: body.staff ?? [], staffId: body.staffId };
}

/** Lista los turnos visibles para la sesión, filtrados por fecha y persona. */
export async function listShifts(
  params: { from?: number; to?: number; staffId?: string } = {},
): Promise<ShiftSummary[]> {
  const query: Record<string, string> = {};
  if (params.from !== undefined) query.from = String(params.from);
  if (params.to !== undefined) query.to = String(params.to);
  if (params.staffId !== undefined) query.staffId = params.staffId;
  const body = await request<ShiftSummary[]>("/api/shifts", { query });
  return Array.isArray(body) ? body : [];
}

/** Crea un turno en la sede de la sesión. */
export async function createShift(draft: ShiftDraft): Promise<ShiftSummary> {
  return request<ShiftSummary>("/api/shifts", { method: "POST", body: draft });
}

/** Edita un turno de la sede de la sesión. */
export async function updateShift(id: string, draft: Partial<ShiftDraft>): Promise<ShiftSummary> {
  return request<ShiftSummary>(`/api/shifts/${id}`, { method: "PATCH", body: draft });
}

/** Borra un turno de la sede de la sesión. Las marcas no se tocan. */
export async function deleteShift(id: string): Promise<void> {
  await request<{ id: string; deleted: boolean }>(`/api/shifts/${id}`, {
    method: "DELETE",
    body: {},
  });
}

/* ------------------------------------------------------------------ *
 * Horas y extras
 * ------------------------------------------------------------------ */

/**
 * Resumen de horas de una persona.
 *
 * El servidor devuelve el período ya resuelto, la zona de la sede y el detalle por
 * día: el cliente no decide ni el período ni las reglas.
 */
export async function getHours(
  params: { from?: number; to?: number; staffId?: string } = {},
): Promise<HoursReport> {
  const query: Record<string, string> = {};
  if (params.from !== undefined) query.from = String(params.from);
  if (params.to !== undefined) query.to = String(params.to);
  if (params.staffId !== undefined) query.staffId = params.staffId;
  return request<HoursReport>("/api/hours", { query });
}

/** Resumen de horas de toda la sede, persona por persona. */
export async function getVenueHours(
  params: { from?: number; to?: number } = {},
): Promise<VenueHoursReport> {
  const query: Record<string, string> = {};
  if (params.from !== undefined) query.from = String(params.from);
  if (params.to !== undefined) query.to = String(params.to);
  return request<VenueHoursReport>("/api/hours/venue", { query });
}

/* ------------------------------------------------------------------ *
 * Reportes y CSV (tarjeta 09)
 * ------------------------------------------------------------------ */

/**
 * Resumen del período para la pantalla de reportes.
 *
 * `from` y `to` son obligatorios (contrato de la tarjeta 09): la pantalla los envía
 * siempre. Con `report:read:self` el servidor ignora a otras personas y responde con el
 * resumen propio.
 */
export async function getReportSummary(params: {
  from: number;
  to: number;
  staffId?: string;
}): Promise<ReportSummary> {
  const query: Record<string, string> = {};
  query.from = String(params.from);
  query.to = String(params.to);
  if (params.staffId) query.staffId = params.staffId;
  return request<ReportSummary>("/api/reports/summary", { query });
}

/**
 * URL de descarga del CSV con los filtros activos. Se usa como `href` de un enlace: el
 * navegador descarga el archivo con la sesión (cookie) y respeta el
 * `Content-Disposition` del servidor.
 */
export function reportCsvUrl(
  kind: ReportKind,
  params: { from: number; to: number; staffId?: string },
): string {
  const parts = [`kind=${kind}`, `from=${String(params.from)}`, `to=${String(params.to)}`];
  if (params.staffId) parts.push(`staffId=${encodeURIComponent(params.staffId)}`);
  return `/api/reports/export.csv?${parts.join("&")}`;
}

/* ------------------------------------------------------------------ *
 * Panel de supervisor (tarjeta 08)
 * ------------------------------------------------------------------ */

/** Distintivos de una marca del panel: lo que necesita atención a simple vista. */
export type MarkFlags = {
  offline: boolean;
  behalf: boolean;
  skew: boolean;
  lowAssurance: boolean;
};

/** Marca del panel de supervisor: la persona y los distintivos incluidos. */
export type SupervisorMark = {
  id: string;
  venueId: string;
  staffId: string;
  staffName: string;
  kind: MarkKind;
  method: MarkMethod;
  assurance: Assurance;
  markedAt: number;
  clientMarkedAt: number | null;
  clockSkewSeconds: number | null;
  offline: boolean;
  deviceId: string | null;
  note: string | null;
  createdByStaffId: string | null;
  flags: MarkFlags;
};

/** Cambios que puede pedir o aplicar una corrección. */
export type CorrectionValues = {
  markedAt?: number;
  kind?: "entry" | "exit";
};

export type CorrectionStatus = "pending" | "approved" | "rejected";

/** Corrección del panel. En pantalla se usa para aprobar o rechazar. */
export type SupervisorCorrection = {
  id: string;
  venueId: string;
  markId: string;
  requestedByStaffId: string;
  requestedByName: string;
  reason: string;
  previousValues: CorrectionValues | null;
  newValues: CorrectionValues | null;
  status: CorrectionStatus;
  reviewedByStaffId: string | null;
  reviewedByName: string | null;
  reviewedAt: number | null;
  createdAt: number;
};

export type SupervisorMarksFilter = {
  from?: number;
  to?: number;
  staffId?: string;
  assurance?: Assurance;
  flagged?: boolean;
};

/** Marcas de la sede para el panel (permiso `mark:read:venue`). */
export async function listSupervisorMarks(
  filter: SupervisorMarksFilter = {},
): Promise<SupervisorMark[]> {
  const query: Record<string, string> = {};
  if (filter.from !== undefined) query.from = String(filter.from);
  if (filter.to !== undefined) query.to = String(filter.to);
  if (filter.staffId !== undefined) query.staffId = filter.staffId;
  if (filter.assurance !== undefined) query.assurance = filter.assurance;
  if (filter.flagged !== undefined) query.flagged = filter.flagged ? "1" : "0";
  const body = await request<SupervisorMark[]>("/api/supervisor/marks", { query });
  return Array.isArray(body) ? body : [];
}

/** Crea una marca en behalf: motivo obligatorio, garantía baja, hora del servidor. */
export async function createBehalfMark(draft: {
  staffId: string;
  kind: MarkKind;
  note: string;
}): Promise<SupervisorMark> {
  return request<SupervisorMark>("/api/supervisor/marks", {
    method: "POST",
    body: { staffId: draft.staffId, kind: draft.kind, note: draft.note },
  });
}

/** Correcciones de la sede, filtradas por estado si se pide. */
export async function listSupervisorCorrections(
  status?: CorrectionStatus,
): Promise<SupervisorCorrection[]> {
  const query: Record<string, string> = {};
  if (status !== undefined) query.status = status;
  const body = await request<SupervisorCorrection[]>("/api/supervisor/corrections", { query });
  return Array.isArray(body) ? body : [];
}

/** Pide una corrección sobre una marca: queda `pending` hasta que se revise. */
export async function createSupervisorCorrection(draft: {
  markId: string;
  reason: string;
  newValues: CorrectionValues;
}): Promise<SupervisorCorrection> {
  return request<SupervisorCorrection>("/api/supervisor/corrections", {
    method: "POST",
    body: draft,
  });
}

/** Aprueba o rechaza una corrección pendiente. */
export async function reviewSupervisorCorrection(
  id: string,
  decision: "approved" | "rejected",
): Promise<SupervisorCorrection> {
  return request<SupervisorCorrection>(`/api/supervisor/corrections/${id}/review`, {
    method: "POST",
    body: { decision },
  });
}
