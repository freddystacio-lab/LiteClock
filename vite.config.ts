import { voidReact } from "@void/react/plugin";
import { defineConfig } from "vite-plus";
import { voidPlugin } from "void";
import { VitePWA } from "vite-plugin-pwa";

// Vitest no puede cargar el runtime de Workers que agrega voidPlugin().
// Los tests unitarios corren sin los plugins de Void.
const isVitest = process.env.VITEST === "true";

export default defineConfig({
  plugins: isVitest
    ? []
    : [
        voidPlugin(),
        voidReact({ react: { compiler: true } }),
        VitePWA({
          registerType: "autoUpdate",
          includeAssets: ["favicon.svg", "icons.svg"],
          manifest: {
            name: "LiteClock",
            short_name: "LiteClock",
            description: "Registro de entrada y salida de trabajadores",
            lang: "es",
            start_url: "/",
            scope: "/",
            display: "standalone",
            background_color: "#0b1120",
            theme_color: "#0b1120",
            icons: [{ src: "/icons.svg", sizes: "any", type: "image/svg+xml", purpose: "any" }],
          },
          workbox: {
            globPatterns: ["**/*.{js,css,html,svg,woff2}"],
            navigateFallback: "index.html",
            // Las rutas de API nunca se sirven desde cache: una marca offline
            // debe fallar en red, no devolver una respuesta vieja.
            navigateFallbackDenylist: [/^\/api\//],
            runtimeCaching: [
              {
                urlPattern: /\/api\/.*/,
                handler: "NetworkOnly",
              },
            ],
          },
        }),
      ],
  lint: {
    options: { typeAware: true, typeCheck: true },
  },
  staged: {
    "*.{ts,tsx,js,json,md}": "vp check --fix",
  },
  test: {
    include: ["tests/**/*.test.ts", "shared/**/*.test.ts"],
  },
});
