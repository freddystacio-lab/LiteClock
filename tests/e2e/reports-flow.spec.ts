/**
 * Flujo crítico de reportes (tarjeta 09): entrar como supervisor, leer el resumen del
 * período con los datos sembrados y descargar los dos CSV con los filtros activos.
 *
 * Corre contra la API real del servidor local (base re-sembrada antes de la corrida):
 * la trabajadora del seed suma 1020 minutos en la semana de ejemplo (dos jornadas de
 * 510 min completas, sin anomalías).
 */
/// <reference types="node" />
import { mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";

const EMAIL = "supervisor@ejemplo.invalid";
const PASSWORD = "Solo-Desarrollo-LiteClock-2026!";

const CAPTURAS = ".tmp/capturas";
const DESCARGAS = ".tmp/descargas";
const BOM = Uint8Array.of(0xef, 0xbb, 0xbf); // BOM UTF-8 que el contrato del CSV exige

/**
 * Reloj fijo del test, dentro de la semana de las marcas del seed (19–20 oct 2026).
 *
 * La pantalla de reportes (`ReportsScreen`) calcula la semana con `Date.now()` en el
 * navegador. Sin fijarlo, el reporte por defecto avanza con la fecha real y la aserción
 * de 17 h deja de ser determinista. El valor es un instante de la semana del seed: el
 * 20 de octubre a las 15:00 UTC, que en America/Santiago son las 12:00 del mismo día.
 */
const FIXED_NOW = new Date(Date.UTC(2026, 9, 20, 15, 0, 0));

/** Entra como supervisor y aterriza en la aplicación. */
async function loginSupervisor(page: Page) {
  // Auditoría de la interfaz: nada de errores de página ni de consola. La excepción
  // conocida es el 401 del arranque sin sesión: la PWA pregunta su estado antes de
  // autenticarse y el servidor responde rechazado, no es un error del flujo.
  const problemas: string[] = [];
  page.on("pageerror", (error) => problemas.push(`pageerror: ${error.message}`));
  page.on("console", (message) => {
    if (message.type() !== "error") return;
    const text = message.text();
    if (text.includes("401 (Unauthorized)")) return;
    problemas.push(`console: ${text}`);
  });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "LiteClock" })).toBeVisible();
  await page.getByLabel("Correo").fill(EMAIL);
  await page.getByLabel("Contraseña").fill(PASSWORD);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("button", { name: "Reportes" })).toBeVisible();
  return problemas;
}

/** Descarga un CSV haciendo clic en su enlace. */
async function downloadCsv(page: Page, linkName: string) {
  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("link", { name: linkName }).click();
  return downloadPromise;
}

test.describe("reportes del supervisor (tarjeta 09)", () => {
  test("el resumen muestra los totales del seed y los dos CSV descargan con BOM", async ({
    page,
  }, testInfo) => {
    const project = testInfo.project.name;
    mkdirSync(CAPTURAS, { recursive: true });
    mkdirSync(DESCARGAS, { recursive: true });

    // Fija el reloj ANTES del primer goto: `ReportsScreen` calcula la semana con
    // `Date.now()`, y sin fijarlo el reporte por defecto avanza con la fecha real.
    await page.clock.setFixedTime(FIXED_NOW);

    const problemas = await loginSupervisor(page);
    await page.getByRole("button", { name: "Reportes" }).click();

    // El resumen carga con la sede del supervisor y la semana actual del seed.
    await expect(page.getByText("Sucursal Centro (ejemplo)")).toBeVisible();
    const totals = page.locator('section[aria-label="Totales del período"]');
    await expect(totals).toBeVisible();

    // La trabajadora del seed cerró dos jornadas de 510 min: 1020 minutos → "17 h".
    await expect(totals.locator(".hours-total", { hasText: "Regulares" }).first()).toContainText(
      "17 h",
    );
    // Con el seed puro las jornadas cierran completas: ni anomalías en el período.
    await expect(totals.locator(".hours-total", { hasText: "Anomalías" })).toContainText("0");
    await expect(page.getByRole("cell", { name: "Trabajadora de ejemplo" })).toBeVisible();

    // Exportación de horas: nombre de archivo en días de la sede y BOM UTF-8 byte a byte.
    const hoursDownload = await downloadCsv(page, "Exportar CSV");
    expect(hoursDownload.suggestedFilename()).toMatch(/^liteclock-hours-\d{8}-\d{8}\.csv$/);
    const hoursPath = path.join(DESCARGAS, `horas-${project}.csv`);
    await hoursDownload.saveAs(hoursPath);
    expect(readFileSync(hoursPath).subarray(0, 3)).toEqual(BOM);

    // Exportación de marcas: mismo contrato con otro kind.
    const marksDownload = await downloadCsv(page, "Exportar marcas");
    expect(marksDownload.suggestedFilename()).toMatch(/^liteclock-marks-\d{8}-\d{8}\.csv$/);
    const marksPath = path.join(DESCARGAS, `marcas-${project}.csv`);
    await marksDownload.saveAs(marksPath);
    expect(readFileSync(marksPath).subarray(0, 3)).toEqual(BOM);

    // Sin errores de página ni de consola durante todo el flujo (auditoría de UI).
    expect(problemas).toEqual([]);

    // Evidencia de la tarjeta, con captura distinta por proyecto (movil y escritorio).
    await page.screenshot({
      path: path.join(CAPTURAS, `reports-${project}.png`),
      fullPage: true,
    });
  });
});
