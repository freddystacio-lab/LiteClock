/**
 * Flujo de registro de passkeys del cliente (tarjeta 12).
 *
 * La ceremonia completa (`registerPasskey`) se prueba con puertos dobles: no hace
 * falta autenticador WebAuthn. Se comprueba el orden del contrato (opciones →
 * `startRegistration` → verify → refresco), que cancelar o fallar la ceremonia NO
 * llama a verify, que un error de API no consulta la lista y que no hay éxito sin
 * la lista del servidor confirmando la credencial.
 *
 * Además: el puerto por defecto (con la librería mockeada de verdad) nunca pasa
 * `expiresAt` del servidor a `startRegistration`, y el texto de lista vacía de
 * Ajustes solo invita a crear una cuando el registro está disponible.
 */
import { describe, expect, it, vi } from "vitest";
import type { RegistrationResponseJSON } from "@simplewebauthn/browser";
import {
  ApiError,
  DEVICE_LABEL_MAX,
  defaultPasskeyRegistrationPort,
  deviceLabelProblem,
  emptyPasskeysCopy,
  registerPasskey,
  type PasskeyRegistrationOptions,
  type PasskeyRegistrationPort,
  type PasskeySummary,
} from "../src/lib/api";

/** Espía del paso 2: cada test le da la implementación que necesita. */
const { startRegistrationEspia } = vi.hoisted(() => ({
  startRegistrationEspia: vi.fn(),
}));

// Mockear la librería de verdad permite probar el PUERTO POR DEFECTO: el
// `startRegistration` que `api.ts` importa es este espía y se puede asertar qué recibe.
vi.mock("@simplewebauthn/browser", () => ({
  startRegistration: startRegistrationEspia,
}));

const OPTIONS: PasskeyRegistrationOptions = {
  rp: { name: "LiteClock", id: "localhost" },
  user: {
    id: "dXNlci0x",
    name: "trabajador@ejemplo.invalid",
    displayName: "Trabajadora de ejemplo",
  },
  challenge: "Y2hhbGxlbmdl",
  pubKeyCredParams: [{ type: "public-key", alg: -7 }],
  expiresAt: 1_700_000_000_000,
};

const CREDENTIAL: RegistrationResponseJSON = {
  id: "cred-nueva",
  rawId: "cred-nueva",
  type: "public-key",
  clientExtensionResults: {},
  response: { clientDataJSON: "eyJ0eXBlIjoiY3JlYXRpb24i", attestationObject: "o2NmbXRvbm9uZQ" },
};

const NUEVA_PASSKEY: PasskeySummary = {
  id: "pk-9",
  credentialId: "cred-nueva",
  deviceLabel: "Teléfono de oficina",
  createdAt: 1_700_000_010_000,
  lastUsedAt: null,
};

const LISTA_REFRESCADA: PasskeySummary[] = [
  {
    id: "pk-1",
    credentialId: "cred-vieja",
    deviceLabel: "Llave USB",
    createdAt: null,
    lastUsedAt: null,
  },
  NUEVA_PASSKEY,
];

type PasoCeremonia = "opciones" | "crear" | "verify" | "lista";

/** Puertos dobles que registran el orden real de la ceremonia. */
function ceremoniaDePrueba(sobrescribir: Partial<PasskeyRegistrationPort> = {}) {
  const pasos: PasoCeremonia[] = [];
  const etiquetaEnviada: { valor: string | null } = { valor: null };
  const base: PasskeyRegistrationPort = {
    declareOptions: async () => {
      pasos.push("opciones");
      return OPTIONS;
    },
    createCredential: async () => {
      pasos.push("crear");
      return CREDENTIAL;
    },
    sendVerify: async (_credential, deviceLabel) => {
      pasos.push("verify");
      etiquetaEnviada.valor = deviceLabel;
      return NUEVA_PASSKEY;
    },
    refreshList: async () => {
      pasos.push("lista");
      return LISTA_REFRESCADA;
    },
  };
  return { pasos, etiquetaEnviada, ports: { ...base, ...sobrescribir } };
}

/** Devuelve el error de una promesa que debía fallar, o `null` si resolvieron. */
async function errorDe(promesa: Promise<unknown>): Promise<unknown> {
  try {
    await promesa;
    return null;
  } catch (error: unknown) {
    return error;
  }
}

describe("registro de passkeys en Ajustes", () => {
  it("el caso feliz recorta la etiqueta y recorre opciones → crear → verify → lista", async () => {
    const { pasos, etiquetaEnviada, ports } = ceremoniaDePrueba();

    const registro = await registerPasskey("  Teléfono de oficina  ", ports);

    expect(pasos).toEqual(["opciones", "crear", "verify", "lista"]);
    expect(etiquetaEnviada.valor).toBe("Teléfono de oficina");
    expect(registro.deviceLabel).toBe("Teléfono de oficina");
    expect(registro.passkeys.map((passkey) => passkey.id)).toContain(NUEVA_PASSKEY.id);
  });

  it("la etiqueta vacía tras recortar no inicia la ceremonia", async () => {
    const { pasos, ports } = ceremoniaDePrueba();

    const error = (await errorDe(registerPasskey("   ", ports))) as ApiError | null;

    expect(error).toBeInstanceOf(ApiError);
    expect(error?.message).toMatch(/nombre/i);
    expect(error?.status).toBe(400);
    expect(pasos).toEqual([]);
  });

  it("una etiqueta más larga que el límite del servidor no inicia la ceremonia", async () => {
    const { pasos, ports } = ceremoniaDePrueba();

    const error = (await errorDe(
      registerPasskey("x".repeat(DEVICE_LABEL_MAX + 1), ports),
    )) as ApiError | null;

    expect(error).toBeInstanceOf(ApiError);
    expect(error?.message).toMatch(/100/u);
    expect(error?.status).toBe(400);
    expect(pasos).toEqual([]);
    expect(deviceLabelProblem("x".repeat(DEVICE_LABEL_MAX))).toBeNull();
  });

  it("levantar un error de API al pedir opciones deja la ceremonia sin empezar", async () => {
    const rechazo = new ApiError("Inicia sesión para continuar.", 401, "UNAUTHENTICATED");
    const { pasos, ports } = ceremoniaDePrueba({
      declareOptions: async () => {
        pasos.push("opciones");
        throw rechazo;
      },
    });

    const error = await errorDe(registerPasskey("Teléfono de oficina", ports));

    expect(error).toBe(rechazo);
    expect(pasos).toEqual(["opciones"]);
  });

  it("cancelar la ceremonia del navegador no llama a verify ni refresca la lista", async () => {
    const { pasos, ports } = ceremoniaDePrueba({
      createCredential: async () => {
        pasos.push("crear");
        throw Object.assign(new Error("Se canceló."), { name: "NotAllowedError" });
      },
    });

    const error = (await errorDe(registerPasskey("Teléfono de oficina", ports))) as ApiError | null;

    expect(error).toBeInstanceOf(ApiError);
    expect(error?.code).toBe("WEBAUTHN_CANCELED");
    expect(error?.message).toMatch(/canceló|tiempo/u);
    expect(error?.message).not.toMatch(/cred-nueva|Y2hhbGxlbmdl/u);
    expect(pasos).toEqual(["opciones", "crear"]);
  });

  it("un autenticador que ya tiene la passkey recibe un mensaje claro sin verify", async () => {
    const { pasos, ports } = ceremoniaDePrueba({
      createCredential: async () => {
        pasos.push("crear");
        throw Object.assign(new Error("duplicada"), { name: "InvalidStateError" });
      },
    });

    const error = (await errorDe(registerPasskey("Teléfono de oficina", ports))) as ApiError | null;

    expect(error?.message).toMatch(/ya está creada/u);
    expect(error?.code).toBe("WEBAUTHN_CANCELED");
    expect(pasos).toEqual(["opciones", "crear"]);
  });

  it("un error desconocido del navegador da un mensaje genérico reutilizable", async () => {
    const { pasos, ports } = ceremoniaDePrueba({
      createCredential: async () => {
        pasos.push("crear");
        throw new Error("algo raro");
      },
    });

    const error = (await errorDe(registerPasskey("Teléfono de oficina", ports))) as ApiError | null;

    expect(error?.message).toMatch(/reintentarlo/u);
    expect(error?.code).toBe("WEBAUTHN_FAILED");
    expect(pasos).toEqual(["opciones", "crear"]);
  });

  it("un error del servidor en verify deja sin consultar la lista", async () => {
    const rechazo = new ApiError(
      "El challenge de la credencial no coincide con el emitido. Pide opciones nuevas.",
      400,
      "INVALID_INPUT",
    );
    const { pasos, ports } = ceremoniaDePrueba({
      sendVerify: async () => {
        pasos.push("verify");
        throw rechazo;
      },
    });

    const error = await errorDe(registerPasskey("Teléfono de oficina", ports));

    expect(error).toBe(rechazo);
    expect(pasos).toEqual(["opciones", "crear", "verify"]);
  });

  it("sin refresco confirmado no hay éxito: un refresco que falla no okifica", async () => {
    const { pasos, ports } = ceremoniaDePrueba({
      refreshList: async () => {
        pasos.push("lista");
        throw new ApiError("No hay conexión con el servidor.", 0, "NETWORK_ERROR");
      },
    });

    const error = (await errorDe(registerPasskey("Teléfono de oficina", ports))) as ApiError | null;

    expect(error).toBeInstanceOf(ApiError);
    expect(error?.message).toMatch(/no quedó actualizada/u);
    expect(pasos).toEqual(["opciones", "crear", "verify", "lista"]);
  });

  it("una lista que devuelva el servidor sin la credencial nueva tampoco okifica", async () => {
    const { pasos, ports } = ceremoniaDePrueba({
      refreshList: async () => {
        pasos.push("lista");
        return LISTA_REFRESCADA.filter((passkey) => passkey.id !== NUEVA_PASSKEY.id);
      },
    });

    const error = (await errorDe(registerPasskey("Teléfono de oficina", ports))) as ApiError | null;

    expect(error).toBeInstanceOf(ApiError);
    expect(error?.message).toMatch(/no quedó actualizada/u);
    expect(pasos).toEqual(["opciones", "crear", "verify", "lista"]);
  });

  it("reintentar tras un fallo funciona con una ceremonia nueva", async () => {
    let intento = 0;
    const { ports } = ceremoniaDePrueba({
      createCredential: async () => {
        intento += 1;
        if (intento === 1) {
          throw Object.assign(new Error("cancelada"), { name: "NotAllowedError" });
        }
        return CREDENTIAL;
      },
    });

    const primerIntento = await errorDe(registerPasskey("Teléfono de oficina", ports));
    expect(primerIntento).toBeInstanceOf(ApiError);

    const registro = await registerPasskey("Teléfono de oficina", ports);
    expect(registro.passkeys).toEqual(LISTA_REFRESCADA);
  });
});

describe("puerto por defecto de la ceremonia", () => {
  it("startRegistration recibe el JSON de la librería sin `expiresAt`", async () => {
    startRegistrationEspia.mockReset();
    startRegistrationEspia.mockResolvedValue(CREDENTIAL);
    const puerto = defaultPasskeyRegistrationPort();

    const credencial = await puerto.createCredential(OPTIONS);

    expect(credencial).toBe(CREDENTIAL);
    expect(startRegistrationEspia).toHaveBeenCalledTimes(1);
    const llamada = startRegistrationEspia.mock.calls[0]?.[0] as {
      optionsJSON: Record<string, unknown>;
    };
    expect("expiresAt" in llamada.optionsJSON).toBe(false);
    expect(llamada.optionsJSON).toEqual({
      rp: OPTIONS.rp,
      user: OPTIONS.user,
      challenge: OPTIONS.challenge,
      pubKeyCredParams: OPTIONS.pubKeyCredParams,
    });
  });
});

describe("texto de lista vacía de Ajustes", () => {
  it("invita a crear una solo cuando el registro está disponible en este contexto", () => {
    expect(emptyPasskeysCopy(true)).toMatch(/Crea una con un nombre/u);
  });

  it("es neutro cuando el navegador o la conexión no permiten registrar", () => {
    const texto = emptyPasskeysCopy(false);
    expect(texto).toMatch(/Todavía no tienes passkeys registradas/u);
    expect(texto.toLowerCase()).not.toMatch(/crea|nombre/u);
  });
});
