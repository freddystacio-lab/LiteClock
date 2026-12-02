# LiteClock

Registro de **entrada y salida** de trabajadores en locales, con evidencia de que quien marca
es esa persona, y cálculo de **horas y extras** por sede.

## Qué hace

- Tres formas de validar la identidad al marcar: **passkey** (biometría del teléfono propio),
  **QR dinámico + biometría** (pantalla del local) y **PIN personal** (terminal compartido).
  Cada marca guarda su **método, nivel de garantía y evidencia**.
- **Turnos** planificados, **cálculo de horas y extras** con reglas configurables por sede.
- **Panel de supervisor** para revisar marcas, corregir con motivo y marcar en behalf.
- **Reportes** por sede y trabajador, con exportación CSV.
- **Multi-sede** con aislamiento de datos y permisos por rol.
- **Modo offline**: se marca sin conexión y se sincroniza después (ventana de 72 h).

## Capturas

Pantalla de marcación en **escritorio** (1280 × 800):

![Pantalla de marcación en escritorio](docs/screenshots/app-desktop.png)

La misma pantalla en el **teléfono** (390 × 844):

![Pantalla de marcación en el teléfono](docs/screenshots/app-mobile.png)

Se ven los tres métodos de validación (passkey, QR con biometría y PIN), el último
marcado con su nivel de garantía y la navegación entre _Marcar_, _Turnos_, _Mis horas_
y _Ajustes_.

## Stack

Vite+ (`vp`) · Void 1.1.12 (Cloudflare Workers + D1) · React 19 · PWA instalable · Hono ·
valibot · WebAuthn (`@simplewebauthn`) · ZXing (lector QR).

## Puesta en marcha

```bash
vp install                     # instala dependencias (Node 24.22.1 vía .node-version)
vp env exec -- npx void db seed --yes   # base local con datos de ejemplo
vp dev                         # servidor de desarrollo
```

Verificación antes de entregar:

```bash
vp check      # formato, lint y tipos
vp test       # tests unitarios
vp build      # build de producción
```

## Documentación

| Documento                                            | Para qué                                                             |
| ---------------------------------------------------- | -------------------------------------------------------------------- |
| [`docs/PLAN.md`](docs/PLAN.md)                       | Plan maestro: alcance, diseño de validación, tarjetas y riesgos      |
| [`docs/PROJECT_CONTEXT.md`](docs/PROJECT_CONTEXT.md) | Índice de fuentes de verdad del proyecto                             |
| [`docs/SESSION_HANDOFF.md`](docs/SESSION_HANDOFF.md) | Estado actual, verificaciones y siguiente paso                       |
| [`docs/tasks/`](docs/tasks/)                         | Una tarjeta por trabajo, con su contrato y criterios                 |
| [`AGENTS.md`](AGENTS.md)                             | Reglas del proyecto (incluye la de delegar solo a modelos gratuitos) |

## Datos de ejemplo

`void db seed` crea dos sedes de ejemplo y cuatro personas con credenciales de desarrollo
(correos `@ejemplo.invalid`). **No sirven en producción**: están en el código solo para
desarrollo local.

## Cómo se desarrolló este proyecto

El desarrollo siguió un flujo **asistido por IA con especificación previa**: cada cambio
se definía como una tarjeta con contrato y criterios de aceptación antes de escribir
código, y toda entrega se verificaba con `vp check`, `vp test` y `vp build` antes de
aceptarse.

**Herramientas utilizadas:** Codex y OpenCode (modelos gratuitos) como motores de
implementación, Gemini como apoyo puntual, y Herdr para coordinar y delegar tareas
en paralelo. Las reglas duraderas del proyecto están en [`AGENTS.md`](AGENTS.md) y el
estado de cada sesión en [`docs/SESSION_HANDOFF.md`](docs/SESSION_HANDOFF.md).

**Mi rol:** definir el modelo de datos, las reglas de negocio y las decisiones de
seguridad (passkeys, evidencia de cada marca, aislamiento por sede), revisar cada diff
y validar las pruebas antes de aprobar un cambio.
