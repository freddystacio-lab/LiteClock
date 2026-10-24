import { defineConfig, devices } from "@playwright/test";

/**
 * Playwright de LiteClock (tarjeta 10): E2E de los flujos críticos contra la app y la
 * API reales del servidor local, sin mocks de marcas ni de autenticación.
 *
 * - Puerto propio 5110 (recurso exclusivo de la tarjeta) con `--strictPort`.
 * - `reuseExistingServer: false`: la suite siempre levanta su propio servidor.
 * - Antes de correr la suite hay que re-sembrar la base local
 *   (`vp env exec -- npx void db seed --yes`), regla de la tarjeta y de `AGENTS.md`.
 * - La corrida del comando es trabajo pesado de la máquina: se ejecuta bajo candado
 *   `flock ~/.cache/herdr/pesado.lock` (no dentro del config, en la invocación).
 */
export default defineConfig({
  testDir: "./tests/e2e",
  timeout: 60_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [["list"]],
  use: {
    baseURL: "http://localhost:5110",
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
    command: "vp dev --port 5110 --strictPort",
    url: "http://localhost:5110",
    reuseExistingServer: false,
    timeout: 180_000,
  },
});
