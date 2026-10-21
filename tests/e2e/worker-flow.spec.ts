/**
 * Flujo crítico del trabajador: entrar, marcar y volver la conexión.
 *
 * El login y la sede usan la API real de la base (tarjetas 00–02). Las marcas se
 * interceptan con la forma de respuesta que define la tarjeta 03, que todavía no está
 * integrada: así el test no depende de esa tarjeta.
 */
import { expect, test, type Page } from "@playwright/test";

const EMAIL = "trabajador@ejemplo.invalid";
const PASSWORD = "Solo-Desarrollo-LiteClock-2026!";

const assuranceByMethod = {
  passkey: "high",
  qr_biometric: "medium",
  pin: "low",
} as const;

/** Intercepta `/api/marks` y `/api/marks/sync` con el contrato de la tarjeta 03. */
async function mockMarkApi(page: Page) {
  await page.route(/\/api\/marks(\/sync)?$/, async (route) => {
    const request = route.request();
    const url = new URL(request.url());

    if (url.pathname.endsWith("/sync")) {
      const body = request.postDataJSON() as {
        marks: { clientEventId: string }[];
      };
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          accepted: (body.marks ?? []).map((mark) => ({
            clientEventId: mark.clientEventId,
            id: mark.clientEventId,
            markedAt: Date.now(),
            clockSkewSeconds: 0,
          })),
          rejected: [],
        }),
      });
      return;
    }

    if (request.method() === "POST") {
      const body = request.postDataJSON() as {
        kind: string;
        method: keyof typeof assuranceByMethod;
      };
      await route.fulfill({
        status: 201,
        contentType: "application/json",
        body: JSON.stringify({
          id: "marca-local",
          kind: body.kind,
          method: body.method,
          assurance: assuranceByMethod[body.method] ?? "low",
          markedAt: Date.now(),
          offline: false,
          clockSkewSeconds: 0,
        }),
      });
      return;
    }

    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify([]),
    });
  });
}

async function login(page: Page) {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "LiteClock" })).toBeVisible();
  await page.getByLabel("Correo").fill(EMAIL);
  await page.getByLabel("Contraseña").fill(PASSWORD);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("button", { name: "Entrada" })).toBeVisible();
}

test("entra, marca una entrada con PIN y ve la hora y la garantía", async ({ page }, testInfo) => {
  await mockMarkApi(page);
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "LiteClock" })).toBeVisible();
  await page.screenshot({
    path: `.tmp/capturas/login-${testInfo.project.name}.png`,
    fullPage: true,
  });

  await login(page);

  await expect(page.getByRole("radio", { name: /^PIN/ })).toBeVisible();
  await page.getByRole("radio", { name: /^PIN/ }).click();
  await page.getByLabel(/PIN personal/).fill("3456");
  await page.getByRole("button", { name: "Entrada" }).click();

  await expect(page.getByText(/Garantía: /)).toBeVisible();
  await expect(page.getByText("Último marcado")).toBeVisible();

  await page.screenshot({
    path: `.tmp/capturas/marcado-${testInfo.project.name}.png`,
    fullPage: true,
  });
});

test("los ajustes muestran el dispositivo y el estado de las passkeys", async ({
  page,
}, testInfo) => {
  await mockMarkApi(page);
  await login(page);

  await page.getByRole("button", { name: "Ajustes" }).click();
  await expect(page.getByRole("heading", { name: "Este dispositivo" })).toBeVisible();
  await expect(page.getByText(/Identificador del dispositivo/)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Passkeys" })).toBeVisible();

  await page.screenshot({
    path: `.tmp/capturas/ajustes-${testInfo.project.name}.png`,
    fullPage: true,
  });
});

test("sin conexión encola la marca y al volver la red se sincroniza", async ({
  page,
  context,
}, testInfo) => {
  await mockMarkApi(page);
  await login(page);

  await context.setOffline(true);
  await page.getByRole("radio", { name: /^PIN/ }).click();
  await page.getByLabel(/PIN personal/).fill("3456");
  await page.getByRole("button", { name: "Salida" }).click();

  await expect(page.getByText("Sin conexión. Se guardará y se enviará al volver")).toBeVisible();
  await expect(page.getByText("Pendiente de sincronizar").first()).toBeVisible();
  await expect(page.getByText(/marca pendiente de sincronizar/)).toBeVisible();

  await page.screenshot({
    path: `.tmp/capturas/offline-${testInfo.project.name}.png`,
    fullPage: true,
  });

  await context.setOffline(false);
  await expect(page.getByText(/marca[s]? pendiente[s]? de sincronizar/)).toBeHidden({
    timeout: 20_000,
  });
});

test("el método passkey avisa cuando el dispositivo no tiene passkey registrada", async ({
  page,
}) => {
  await mockMarkApi(page);
  await login(page);

  await page.getByRole("radio", { name: /^Passkey/ }).click();
  await page.getByRole("button", { name: "Entrada" }).click();

  await expect(page.getByRole("alert")).toContainText(/passkey|identidad/i);
});

test("el lector de QR avisa con claridad cuando no hay cámara", async ({ page }) => {
  await mockMarkApi(page);
  await login(page);

  await page.getByRole("radio", { name: /^QR/ }).click();
  await page.getByRole("button", { name: "Escanear QR del local" }).click();

  await expect(page.getByRole("alert")).toContainText(/cámara/i);
});

test("no hay desbordamiento horizontal en 360 px", async ({ page }) => {
  await mockMarkApi(page);
  await login(page);

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(1);
});
