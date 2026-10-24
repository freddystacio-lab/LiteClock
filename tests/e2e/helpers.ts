/**
 * Ayudantes de la suite E2E de la tarjeta 10.
 *
 * Login y marcas con la API real del servidor local: nada de mocks. Las credenciales y
 * los PIN son los del seed de ejemplo (`db/seed/auth.ts`, contraseña común
 * `Solo-Desarrollo-LiteClock-2026!`); son datos de prueba, no de personas reales.
 */
import { expect, type Page } from "@playwright/test";

/** Contraseña común del seed (solo desarrollo). */
export const PASSWORD = "Solo-Desarrollo-LiteClock-2026!";

/** Zona horaria de las sedes del seed: las horas del panel se muestran en ella. */
export const ZONA_SEDE = "America/Santiago";

/** Hora corta `HH:mm` tal como la formatea la app (es-CL, 24 h) en la zona de la sede. */
export function hhmm(epochMs: number): string {
  return new Intl.DateTimeFormat("es-CL", {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone: ZONA_SEDE,
  }).format(new Date(epochMs));
}

/** Credenciales del seed: correo, nombre visible en la app y PIN personal. */
export const TRABAJADOR_CENTRO = {
  email: "trabajador@ejemplo.invalid",
  nombre: "Trabajadora de ejemplo",
  pin: "3456",
} as const;

export const TRABAJADOR_NORTE = {
  email: "trabajador.norte@ejemplo.invalid",
  nombre: "Trabajadora de la sede Norte",
  pin: "4567",
} as const;

export const SUPERVISOR = {
  email: "supervisor@ejemplo.invalid",
  nombre: "Supervisor de ejemplo",
} as const;

/** La ID del staff del seed (`db/seed/auth.ts`): sirve para sondear la API por URL. */
export const STAFF_NORTE_ID = "dev-staff-norte";

/** Credenciales válidas en forma, equivocadas en contenido (≥ 12 caracteres). */
export const PASSWORD_INVALIDA = "No-es-la-contrasena-2026!";

/** Respuesta 201 de `POST /api/marks` (contrato de la tarjeta 03). */
export type MarcaServidor = {
  id: string;
  kind: "entry" | "exit";
  method: "passkey" | "qr_biometric" | "pin";
  assurance: "high" | "medium" | "low";
  markedAt: number;
  offline: boolean;
  clockSkewSeconds: number | null;
};

/**
 * Casos de consola/request fallida que corresponden a la parte del flujo bajo prueba
 * (la app pregunta la sesión al arranque; los sondeos intencionales producen 4xx).
 * Se autorizan por `status` + `url`, nunca por texto suelto.
 */
export type RespuestaPermitida = (status: number, url: string) => boolean;

export const SONDA_ARRANQUE: RespuestaPermitida = (_status, url) => url.endsWith("/api/session");

/** El intento fallido de login solo se permite si es 401 y la URL es /api/auth/sign-in/email. */
export const LOGIN_FALLIDO: RespuestaPermitida = (status, url) =>
  status === 401 && url.endsWith("/api/auth/sign-in/email");

/** Pone la pantalla lista para auditar consola y respuestas fallidas. */
export type Auditoria = { problemas: string[] };

export function abrirAuditoria(
  page: Page,
  permitidas: RespuestaPermitida[] = [SONDA_ARRANQUE],
): Auditoria {
  const problemas: string[] = [];
  page.on("pageerror", (error) => problemas.push(`pageerror: ${error.message}`));
  page.on("console", (message) => {
    // Chromium repite cada respuesta 4xx como "Failed to load resource": el filtro
    // de respuestas decide si ese recurso está permitido; aquí solo queda lo demás.
    if (message.type() !== "error") return;
    if (message.text().startsWith("Failed to load resource")) return;
    problemas.push(`console: ${message.text()}`);
  });
  page.on("requestfailed", (request) => {
    problemas.push(`requestfailed: ${request.url()} — ${request.failure()?.errorText}`);
  });
  page.on("response", (response) => {
    if (response.status() < 400) return;
    if (permitidas.some((permitir) => permitir(response.status(), response.url()))) return;
    problemas.push(`response: ${response.status()} ${response.url()}`);
  });
  return { problemas };
}

/** Falla el test si la auditoría dejó algo que no es ruido permitido. */
export function exigirAuditoriaLimpia(auditoria: Auditoria): void {
  expect(
    auditoria.problemas,
    "No deben quedar errores de consola, requests fallidas ni pageerror fuera de lo autorizado",
  ).toEqual([]);
}

/**
 * Entra como una de las personas del seed y espera la pantalla principal
 * (el botón de Entrada). Devuelve la sesión ya activa.
 */
export async function iniciarSesion(
  page: Page,
  persona: { email: string; password?: string } = { email: TRABAJADOR_CENTRO.email },
): Promise<void> {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "LiteClock" })).toBeVisible();
  await page.getByLabel("Correo").fill(persona.email);
  await page.getByLabel("Contraseña").fill(persona.password ?? PASSWORD);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("button", { name: "Entrada" })).toBeVisible();
}

/**
 * Marca (entrada o salida) con el método PIN y devuelve la respuesta del servidor:
 * la garantía y la hora decididas por él, no las que inventa el navegador.
 */
export async function marcarConPin(
  page: Page,
  pin: string,
  kind: "entry" | "exit",
): Promise<MarcaServidor> {
  await page.getByRole("radio", { name: /^PIN/ }).click();
  await page.getByLabel(/PIN personal/).fill(pin);
  const respuestaPromesa = page.waitForResponse(
    (response) =>
      response.request().method() === "POST" && new URL(response.url()).pathname === "/api/marks",
  );
  await page.getByRole("button", { name: kind === "entry" ? "Entrada" : "Salida" }).click();
  const response = await respuestaPromesa;
  expect(response.status(), "POST /api/marks debe responder 201").toBe(201);
  const marca = (await response.json()) as MarcaServidor;
  expect(marca.kind).toBe(kind);
  expect(marca.offline).toBe(false);
  return marca;
}

/** Abre el panel de supervisión tras entrar como supervisor de la sede. */
export async function abrirPanelSupervisor(page: Page): Promise<void> {
  await iniciarSesion(page, { email: SUPERVISOR.email });
  await page.getByRole("button", { name: "Supervisión" }).click();
  await expect(page.getByRole("region", { name: "Marcas del día" })).toBeVisible();
}

/**
 * Localiza, en el panel del supervisor, las filas de una marca concreta.
 *
 * La UI no expone el id de la marca: se identifica por la hora que el servidor
 * le asignó (`markedAt`, formateada en la zona de la sede) y por el tipo de
 * marca. Como los dos proyectos del runner (móvil y escritorio) comparten la
 * misma base y pueden crear marcas en el mismo minuto, el resultado puede ser
 * más de una fila: la prueba usa `.first()` y un conteo mínimo, y la identidad
 * exacta se fija por separado con la API del supervisor (ver `listaSupervisorMarks`).
 */
export function marcaEnPanel(page: Page, marca: MarcaServidor): ReturnType<typeof page.getByText> {
  const region = page.getByRole("region", { name: "Marcas del día" });
  return region
    .locator(".panel-mark")
    .filter({ hasText: hhmm(marca.markedAt) })
    .filter({ hasText: marca.kind === "entry" ? "Entrada" : "Salida" });
}

/** Lista real de marcas del supervisor (API, con la sesión de la página). */
export async function listaSupervisorMarks(
  page: Page,
): Promise<{ id: string; venueId: string; assurance: string }[]> {
  const response = await page.request.get("/api/supervisor/marks");
  expect(response.status(), "GET /api/supervisor/marks debe ser 200").toBe(200);
  return (await response.json()) as { id: string; venueId: string; assurance: string }[];
}

/**
 * Desbordamiento horizontal (px). La interfaz debe medir exacto: tolerancia 1 px
 * por redondeo de subpíxel (mismo criterio de las tarjetas 04 y 08).
 */
export async function overflowHorizontal(page: Page): Promise<number> {
  return page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
}
