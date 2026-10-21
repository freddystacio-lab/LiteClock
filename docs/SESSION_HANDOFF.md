# Estado de la sesión

Actualizado: 2026-10-21. Proyecto `LiteClock` en `/home/freddy/projects/LiteClock`.
Rama activa: `main` (solo coordinator; las tarjetas parallelas vivirán en worktrees).

## Qué es este proyecto

Aplicación para registrar entrada y salida de trabajadores, con evidencia de identidad
(passkey, QR dinámico + biometría, PIN personal), horas y extras, multi-sede y modo offline.
Plan maestro: [`PLAN.md`](PLAN.md).

## Estado real

**Fase base terminada (tarjetas 00–02).** Base técnica, esquema y auth listos y verificados.

| Tarjeta                 | Estado     | Evidencia                                                                                                                                  |
| ----------------------- | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| 00 · Andamiaje          | completada | Node 24.22.1 fijado, npm 12.2.0, Void 1.1.12 + D1, PWA (sw.js + manifest), CI en `.github/workflows/ci.yml`, hooks con `vp staged`         |
| 01 · Esquema de datos   | completada | `db/schema.ts` (15 tablas con checks, FKs e índices), migración `20261021191443_milky_franklin_richards.sql`, seed aplicado                |
| 02 · Auth y aislamiento | completada | `auth.ts` con límite público, `shared/auth/*` (sesión, cookie de sede firmada, política), `shared/rbac.ts`, tests de la matriz de permisos |

## Verificaciones ejecutadas (2026-10-21)

- `vp check` → 33 archivos formateados, 0 errores, 0 warnings de lint, 0 errores de tipos.
- `vp test` → 1 archivo, 5 tests, todos en verde (matriz de permisos por rol).
- `vp build` → OK. PWA genera `dist/client/sw.js` y `manifest.webmanifest`, 9 entradas precache.
- `vp env exec -- npx void db generate` → migración creada; `void db push` aplicado;
  `void db seed --yes` → 2 sedes, 4 personas de ejemplo, turnos, marcas y una corrección.
- `npm audit` → 6 vulnerabilidades _moderadas_, todas de la cadena `void → drizzle-kit →
  @esbuild-kit/esm-loader → esbuild<=0.24.2`, **solo tooling de desarrollo y sin fix
  disponible** upstream. Aceptado y documentado; no afecta al runtime.

## Decisiones cerradas con el usuario

- Solo OpenCode gratuito; **Codex no se usa en este proyecto**.
- Máximo 2 agentes trabajando a la vez.
- Tres métodos de validación, con garantía `high` / `medium` / `low` visible.
- Offline obligatorio con ventana de 72 h.
- Reglas de horas por defecto configurables por sede.
- Dependencias aprobadas: `@simplewebauthn/server` + `/browser`, `vite-plugin-pwa`,
  `@zxing/browser`, `@playwright/test`.

## Riesgos vivos

- **Sin revisor externo del núcleo crítico**: la mitigación es contrato escrito + tests que
  fijan invariantes + revisión manual del coordinador. La tarjeta de auth/permisos debe
  revisarse con el usuario antes de integrar.
- `vite-plugin-pwa` declara peer `vite ^8` y nuestro fork es `1.3.0`: el build funciona
  (validado). `overrides: { "vite": "$vite" }` mantiene una sola copia de Vite; si aparece un
  warning de peers, es cosmético.
- Cloudflare sin conectar: `void connect --platform cloudflare` requiere sesión de navegador
  del usuario. **No hay deploy ni repo remoto hasta su OK.**

## Siguiente paso

Ola O1: abrir **dos worktrees** y lanzar dos trabajadores `free`:

1. Tarjeta 03 · API de marcado, evidencia y sincronización offline.
2. Tarjeta 04 · PWA del trabajador.

Cada uno en `~/projects/LiteClock-wt/03-marcado` y `~/projects/LiteClock-wt/04-pwa-trabajador`,
con su rama y `vp install` propio. Al terminar: revisar diff, `vp check`/`vp test`/`vp build`
una vez, cerrar el pane del trabajador y actualizar este documento.

## Notas de entorno

- `vp env on` quedó activo (modo gestionado): los proyectos usan su propio `.node-version` y
  `devEngines.packageManager`. Afecta a todos los proyectos de Vite+ de la máquina.
- Cloudflare CLI pide `secret-tool` (keyring del SO) para el login; no está instalado y no se
  instalará sin autorización.
