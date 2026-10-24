/**
 * E2E de los flujos críticos de la tarjeta 10, contra la app y la API reales del
 * servidor local (base sembrada, sin mocks de marcas ni de autenticación).
 *
 * Cubre solo los tres flujos de la tarjeta:
 *   1. Login: caso feliz y contraseña incorrecta (sin credenciales en consola ni URL).
 *   2. Marcar: el trabajador marca con el método PIN del terminal y la pantalla
 *      muestra la hora y la garantía que devolvió el servidor.
 *   3. Aislamiento entre sedes: el panel del Centro no muestra ni deja abrir marcas
 *      de Norte (403/404) y un trabajador no entra al panel (403).
 *
 * Los flujos de QR, passkey real y offline quedan como prueba manual o con stubs:
 * la biometría y la cámara no se automatizan (documentado en la entrega de la tarjeta).
 */
import { mkdirSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import {
  PASSWORD,
  PASSWORD_INVALIDA,
  STAFF_NORTE_ID,
  SONDA_ARRANQUE,
  TRABAJADOR_CENTRO,
  TRABAJADOR_NORTE,
  abrirPanelSupervisor,
  abrirAuditoria,
  exigirAuditoriaLimpia,
  hhmm,
  iniciarSesion,
  listaSupervisorMarks,
  marcaEnPanel,
  marcarConPin,
  overflowHorizontal,
  type RespuestaPermitida,
} from "./helpers";

const CAPTURAS = ".tmp/capturas";

/** El 401 del intento de login fallido es parte del caso probado. */
const LOGIN_FALLIDO: RespuestaPermitida = (status, url) =>
  status === 401 && url.endsWith("/api/auth/sign-in/email");

/** El panel sin permiso responde 403 al pedir el contexto del local. */
const SIN_PERMISO_LOCAL: RespuestaPermitida = (status, url) =>
  status === 403 && url.includes("/api/shifts/venue");

/**
 * Los sondeos intencionales de la prueba: un `staffId` de otra sede (403) y un
 * registro de otra sede (404) dentro de la API del supervisor.
 */
const SONDEOS_SEDE_AJENA: RespuestaPermitida = (status, url) =>
  (status === 403 || status === 404) && url.includes("/api/supervisor/");

async function capturar(page: Page, proyecto: string, nombre: string): Promise<void> {
  await page.screenshot({ path: `${CAPTURAS}/10-${nombre}-${proyecto}.png`, fullPage: true });
}

test.describe("flujos críticos de LiteClock (tarjeta 10)", () => {
  test("el login rechaza la contraseña incorrecta y entra con la del seed", async ({
    page,
  }, testInfo) => {
    mkdirSync(CAPTURAS, { recursive: true });
    const auditoria = abrirAuditoria(page, [SONDA_ARRANQUE, LOGIN_FALLIDO]);

    await page.goto("/");
    await expect(page.getByRole("heading", { name: "LiteClock" })).toBeVisible();

    // Caso fallido: error claro en pantalla y sin entrar a la app.
    await page.getByLabel("Correo").fill(TRABAJADOR_CENTRO.email);
    await page.getByLabel("Contraseña").fill(PASSWORD_INVALIDA);
    await page.getByRole("button", { name: "Entrar" }).click();
    await expect(page.getByRole("alert")).toContainText("Correo o contraseña incorrectos.");
    await expect(page.getByRole("button", { name: "Entrar" })).toBeVisible();
    await capturar(page, testInfo.project.name, "login-fallido");

    // Las credenciales nunca quedan en la URL de la página ni en la consola.
    const urlTrasFallo = decodeURIComponent(page.url());
    expect(urlTrasFallo).not.toContain(PASSWORD_INVALIDA);
    expect(urlTrasFallo).not.toContain(TRABAJADOR_CENTRO.email);
    expect(auditoria.problemas.join("\n")).not.toContain(PASSWORD_INVALIDA);

    // Caso feliz: las credenciales del seed entran a la pantalla de marcar.
    await page.getByLabel("Contraseña").fill(PASSWORD);
    await page.getByRole("button", { name: "Entrar" }).click();
    await expect(page.getByRole("button", { name: "Entrada" })).toBeVisible();
    expect(page.url()).not.toContain(PASSWORD);
    await capturar(page, testInfo.project.name, "login-feliz");

    exigirAuditoriaLimpia(auditoria);
  });

  test("la trabajadora marca con PIN y la pantalla muestra la hora y la garantía del servidor", async ({
    page,
    browser,
  }, testInfo) => {
    mkdirSync(CAPTURAS, { recursive: true });
    const auditoria = abrirAuditoria(page, [SONDA_ARRANQUE]);

    await iniciarSesion(page);
    await expect(page.locator(".app-venue")).toHaveText("Sucursal Centro (ejemplo)");

    // Entrada con el PIN del terminal del local (seed: 3456).
    const entrada = await marcarConPin(page, TRABAJADOR_CENTRO.pin, "entry");
    expect(entrada.method).toBe("pin");
    expect(entrada.assurance).toBe("low");
    // La hora es del servidor: casi el instante del clic, no la del navegador.
    expect(Date.now() - entrada.markedAt).toBeGreaterThanOrEqual(0);
    expect(Date.now() - entrada.markedAt).toBeLessThan(60_000);
    // La pantalla muestra exactamente la hora y la garantía que devolvió el servidor.
    await expect(page.locator(".last-mark .last-mark-clock")).toHaveText(hhmm(entrada.markedAt));
    await expect(page.locator(".last-mark .last-mark-kind")).toHaveText("Entrada");
    await expect(page.locator(".last-mark .assurance")).toHaveText("Garantía: Baja");

    // La marca quedó registrada: la lista del trabajador la devuelve el servidor.
    const respuestaLista = await page.request.get("/api/marks");
    expect(respuestaLista.status()).toBe(200);
    const lista = (await respuestaLista.json()) as {
      id: string;
      venueId: string;
      assurance: string;
    }[];
    const registrada = lista.find((marca) => marca.id === entrada.id);
    expect(registrada).toMatchObject({ venueId: "venue-centro", assurance: "low" });
    // Todo lo que ve esta sesión de sede es de la sede de la sesión.
    for (const marca of lista) expect(marca.venueId).toBe("venue-centro");

    // Salida con el mismo método: la jornada del día queda cerrada en el registro.
    const salida = await marcarConPin(page, TRABAJADOR_CENTRO.pin, "exit");
    await expect(page.locator(".last-mark .last-mark-clock")).toHaveText(hhmm(salida.markedAt));
    await expect(page.locator(".last-mark .last-mark-kind")).toHaveText("Salida");
    await expect(page.locator(".last-mark .assurance")).toHaveText("Garantía: Baja");

    // La marca recién creada aparece en el listado REAL del supervisor (no se
    // depende de marcas del seed): se busca en pantalla por la hora que el
    // servidor le asignó y por el tipo de marca, y se fija su identidad exacta
    // con la API del supervisor (el id, la sede y la garantía). Como los dos
    // proyectos del runner comparten la misma base, pueden haber varias filas
    // con la misma hora: la prueba pide al menos una y usa la API para el id.
    // Contexto separado: arranca sin sesión, como lo haría un navegador nuevo.
    const panelContext = await browser.newContext();
    const panel = await panelContext.newPage();
    await abrirPanelSupervisor(panel);
    const filaEntrada = marcaEnPanel(panel, entrada);
    await expect(filaEntrada.first()).toBeVisible();
    await expect(filaEntrada.first().locator(".panel-mark-kind")).toHaveText("Entrada");
    await expect(filaEntrada.first().locator(".assurance")).toHaveText("Garantía: Baja");
    const filaSalida = marcaEnPanel(panel, salida);
    await expect(filaSalida.first()).toBeVisible();
    await expect(filaSalida.first().locator(".panel-mark-kind")).toHaveText("Salida");
    await expect(filaSalida.first().locator(".assurance")).toHaveText("Garantía: Baja");
    // Identidad exacta de la marca recién creada, desde el panel (misma sede).
    const marcasSupervisor = await listaSupervisorMarks(panel);
    const entradaSupervisor = marcasSupervisor.find((m) => m.id === entrada.id);
    expect(entradaSupervisor).toMatchObject({
      venueId: "venue-centro",
      assurance: "low",
    });
    const salidaSupervisor = marcasSupervisor.find((m) => m.id === salida.id);
    expect(salidaSupervisor).toMatchObject({ venueId: "venue-centro", assurance: "low" });
    // El panel solo muestra marcas de la sede de la sessión (Centro), nunca de Norte.
    await expect(panel.getByText(TRABAJADOR_NORTE.nombre)).toHaveCount(0);
    await panel.close();
    await panelContext.close();

    expect(await overflowHorizontal(page)).toBeLessThanOrEqual(1);
    await capturar(page, testInfo.project.name, "marcado-hora-garantia");
    exigirAuditoriaLimpia(auditoria);
  });

  test("el panel del Centro no muestra ni permite abrir marcas de Norte y rechaza a la trabajadora", async ({
    browser,
  }, testInfo) => {
    mkdirSync(CAPTURAS, { recursive: true });

    // 1) La trabajadora de Norte marca su entrada con la API real (PIN del seed).
    const sedeNorte = await browser.newContext();
    const paginaNorte = await sedeNorte.newPage();
    const auditoriaNorte = abrirAuditoria(paginaNorte, [SONDA_ARRANQUE]);
    await iniciarSesion(paginaNorte, { email: TRABAJADOR_NORTE.email });
    // Con una sola sede se autocompleta: el equipo activo es Norte y lo decide el
    // servidor (cookie firmada), no el cliente.
    await expect(paginaNorte.locator(".app-venue")).toHaveText("Sucursal Norte (ejemplo)");
    const marcaNorte = await marcarConPin(paginaNorte, TRABAJADOR_NORTE.pin, "entry");
    expect(marcaNorte.assurance).toBe("low");
    await expect(paginaNorte.locator(".last-mark .last-mark-kind")).toHaveText("Entrada");
    expect(await overflowHorizontal(paginaNorte)).toBeLessThanOrEqual(1);
    await capturar(paginaNorte, testInfo.project.name, "marcado-norte");

    // 2) La supervisión del Centro abre su panel contra la misma base.
    const sedeCentro = await browser.newContext();
    const paginaPanel = await sedeCentro.newPage();
    const auditoriaPanel = abrirAuditoria(paginaPanel, [SONDA_ARRANQUE, SONDEOS_SEDE_AJENA]);
    await abrirPanelSupervisor(paginaPanel);
    await expect(paginaPanel.locator(".app-venue")).toHaveText("Sucursal Centro (ejemplo)");

    // Ve las marcas de su sede (creadas en el flujo anterior) con su garantía.
    const marcasDelDia = paginaPanel.getByRole("region", { name: "Marcas del día" });
    await expect(marcasDelDia.locator(".panel-mark").first()).toBeVisible();
    await expect(marcasDelDia.locator(".panel-mark").first().locator(".assurance")).toHaveText(
      "Garantía: Baja",
    );
    await expect(marcasDelDia.getByText(TRABAJADOR_CENTRO.nombre).first()).toBeVisible();
    const cantidadMarcas = await marcasDelDia.locator(".panel-mark").count();
    expect(cantidadMarcas).toBeGreaterThanOrEqual(2);

    // No ve la marca ni a la persona de la otra sede en ningún punto del panel.
    await expect(paginaPanel.getByText(TRABAJADOR_NORTE.nombre)).toHaveCount(0);

    // Tampoco puede abrir marcas de la otra sede por URL de la API: el staffId
    // ajeno responde 403 y el registro ajeno, 404. Los sondeos se hacen desde la
    // propia página (fetch con la sesión del Centro), como lo haría la app.
    const [
      { status: statusStaff, cuerpo: cuerpoStaff },
      { status: statusMarca, cuerpo: cuerpoMarca },
    ] = await paginaPanel.evaluate(
      async ([rutaStaff, rutaCorrecciones, marcaAjena]) => {
        const respuestaStaff = await fetch(rutaStaff);
        const respuestaMarca = await fetch(rutaCorrecciones, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            markId: marcaAjena,
            reason: "Sondeo E2E: esta marca no pertenece a esta sede",
            newValues: { markedAt: Date.now() },
          }),
        });
        return [
          { status: respuestaStaff.status, cuerpo: (await respuestaStaff.json()) as unknown },
          { status: respuestaMarca.status, cuerpo: (await respuestaMarca.json()) as unknown },
        ];
      },
      [
        `/api/supervisor/marks?staffId=${STAFF_NORTE_ID}`,
        "/api/supervisor/corrections",
        marcaNorte.id,
      ],
    );
    expect(statusStaff).toBe(403);
    expect(cuerpoStaff).toMatchObject({
      error: { code: "FORBIDDEN", message: "El trabajador no pertenece a esta sede." },
    });
    expect(statusMarca).toBe(404);
    expect(cuerpoMarca).toMatchObject({
      error: { code: "NOT_FOUND", message: "El registro no pertenece a esta sede." },
    });

    expect(await overflowHorizontal(paginaPanel)).toBeLessThanOrEqual(1);
    await capturar(paginaPanel, testInfo.project.name, "panel-supervisor-aislamiento");

    // 3) La trabajadora del Centro no entra al panel: la navegación no le ofrece el
    //    botón y la ruta directa despliega el aviso 403 sin datos.
    const sesionTrabajadora = await browser.newContext();
    const paginaTrabajadora = await sesionTrabajadora.newPage();
    const auditoriaTrabajadora = abrirAuditoria(paginaTrabajadora, [
      SONDA_ARRANQUE,
      SIN_PERMISO_LOCAL,
    ]);
    await iniciarSesion(paginaTrabajadora);
    await expect(paginaTrabajadora.getByRole("button", { name: "Supervisión" })).toHaveCount(0);
    await paginaTrabajadora.goto("/supervisor");
    await expect(paginaTrabajadora.getByRole("alert")).toContainText(
      "No tienes permiso para usar el panel de supervisión (403).",
    );
    await expect(paginaTrabajadora.getByRole("region", { name: "Marcas del día" })).toHaveCount(0);
    expect(await overflowHorizontal(paginaTrabajadora)).toBeLessThanOrEqual(1);
    await capturar(paginaTrabajadora, testInfo.project.name, "worker-panel-403");

    exigirAuditoriaLimpia(auditoriaNorte);
    exigirAuditoriaLimpia(auditoriaPanel);
    exigirAuditoriaLimpia(auditoriaTrabajadora);
    await sedeNorte.close();
    await sedeCentro.close();
    await sesionTrabajadora.close();
  });
});
