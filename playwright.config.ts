import { defineConfig, devices } from "@playwright/test";

/**
 * Playwright del PWA del trabajador.
 *
 * El servidor de desarrollo del worktree corre en el puerto 5104 (recurso exclusivo de
 * la tarjeta 04). Las capturas se guardan en `.tmp/capturas/`.
 */
export default defineConfig({
  testDir: "./tests/e2e",
  timeout: 60_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [["list"]],
  use: {
    baseURL: "http://localhost:5104",
    locale: "es-CL",
    timezoneId: "America/Santiago",
    trace: "off",
    video: "off",
  },
  projects: [
    {
      name: "movil",
      use: { ...devices["Pixel 7"], viewport: { width: 390, height: 844 } },
    },
    {
      name: "escritorio",
      use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 800 } },
    },
  ],
  webServer: {
    command: "vp dev --port 5104",
    url: "http://localhost:5104",
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
