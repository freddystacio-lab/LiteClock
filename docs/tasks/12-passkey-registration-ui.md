# 12 · Registro de passkeys en Ajustes

- Estado: pendiente
- Fase: paralela
- Ejecutor: free
- Depende de: 04, 11
- Rama: feat/12-passkey-registration-ui
- SHA base: pendiente
- Asignada a: pendiente

## Objetivo

Permitir que un trabajador inicie y complete el registro de su propia passkey desde Ajustes,
vea la nueva credencial en la lista y entienda los errores del navegador o del servidor.

## Alcance

- `src/app/screens/SettingsScreen.tsx`
- `src/app/screens/styles/settings.css`
- `src/lib/api.ts`
- Tests focalizados de cliente/UI donde encaje con la estructura existente.

## Contrato

- Usar `startRegistration` de la dependencia instalada `@simplewebauthn/browser`.
- Orden: `POST /api/passkeys/register/options` → `startRegistration(options)` →
  `POST /api/passkeys/register/verify` con `{ credential, deviceLabel }` → refrescar
  `GET /api/passkeys`.
- Mantener el challenge y su cookie HttpOnly bajo control del servidor; no persistirlos ni
  exponer la clave pública o la respuesta completa de credencial en UI/logs.
- La etiqueta se captura antes de empezar la ceremonia, no puede quedar vacía tras trim y debe
  respetar el límite de 100 caracteres del servidor.
- Mostrar estado de carga, éxito y error, incluida cancelación del navegador; permitir reintentar
  iniciando una ceremonia nueva. No mostrar éxito si la lista no se refresca correctamente.
- Retirar el texto obsoleto que dice que el registro está pendiente en el servidor.
- Conservar listado actual y su formato; no ampliar el alcance a revocación.

## Fuera de alcance (no tocar)

- `routes/**`, `shared/**`, `db/**`, `auth.ts`, esquema y migraciones.
- `package.json`, lockfile, dependencias, `env.ts`, `vite.config.ts` y CI.
- Flujos de marcado/passkey assertion, passkeys de otras personas o diseño nuevo fuera de Ajustes.
- No enviar datos reales ni credenciales a servicios externos.

## Criterios de aceptación

- [ ] Un trabajador con sesión puede registrar una passkey desde Ajustes y la ve en la lista.
- [ ] La UI cumple el orden del contrato y muestra etiqueta legible/validada.
- [ ] Cancelar o fallar WebAuthn/API deja un mensaje claro, conserva la lista previa y permite reintentar.
- [ ] La pantalla muestra capacidad no disponible/insecure context sin romper Ajustes.
- [ ] No hay mensajes falsos de éxito ni se imprimen credenciales/challenges en consola.
- [ ] Cobertura focalizada del flujo de éxito y error/cancelación, según patrones del proyecto.
- [ ] `vp check`, `vp test` y `vp build` pasan.

## Pruebas requeridas

- Tests de integración UI/API cliente: opciones → registro → verify → refresco; error en ceremonia
  y error de API; validar que no se llama a verify si la ceremonia se cancela.
- Revisar visualmente Ajustes en móvil y escritorio; si hay un navegador local disponible,
  probar ceremonia con autenticador virtual, sin sustituir la verificación física.

## Recursos exclusivos

- Puerto de desarrollo: 5112.
- Datos o base local propios: no aplica; no ejecutar suites HTTP ni resembrar.

## Contexto

- Leer `AGENTS.md`, `docs/PLAN.md`, `docs/tasks/04-pwa-trabajador.md` y
  `docs/tasks/11-passkeys.md`.
- Endpoints existentes: `routes/api/passkeys/register/options.ts`, `register/verify.ts` y
  `routes/api/passkeys/index.ts`; sus contratos están en la tarjeta 11.
- API de cliente existente: `listPasskeys` y tipos `PasskeySummary` en `src/lib/api.ts`.
- Límite backend de etiqueta: `MAX_DEVICE_LABEL = 100` en
  `shared/passkeys/registration.ts` (solo lectura; no modificar shared).

## Entrega

- SHA final: pendiente
- Archivos tocados: pendiente
- Comandos ejecutados y resultado: pendiente
- Riesgos, dudas y decisiones pendientes: pendiente
