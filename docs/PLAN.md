# Plan maestro — LiteClock

Estado: aprobado por el usuario el 2026-10-21. Versión 1.
Índice de fuentes de verdad: [`PROJECT_CONTEXT.md`](PROJECT_CONTEXT.md).
Estado de ejecución: [`SESSION_HANDOFF.md`](SESSION_HANDOFF.md).

## 1. Resultado esperado

Que un trabajador registre su **entrada y salida** desde el teléfono o desde el terminal del
local, dejando evidencia de que **quien marca es esa persona**, y que el supervisor obtenga
**horas y extras** confiables por sede.

## 2. Usuarios y problema

- **Trabajador**: marca entrada/salida varias veces al día, a veces sin señal y a veces desde
  un equipo compartido. Necesita que marcar sea rápido y que no dependa de la cobertura.
- **Supervisor**: revisa quién marcó, corrige errores justificados y necesita ver horas y
  extras de su sede.
- **Administrador**: da de alta personal, define las reglas de cálculo y administra sedes.

Problema: hoy el control de asistencia depende de la confianza y de un papel; no hay forma
objetiva de saber si una marca la hizo la persona correspondiente.

## 3. Alcance del MVP

1. Marcar entrada y salida con **tres métodos de validación** y nivel de garantía visible.
2. **Turnos y horarios planificados** por sede.
3. **Cálculo de horas y extras** con reglas configurables por sede.
4. **Panel de supervisor**: marcas de la sede, correcciones con motivo, marcar en behalf.
5. **Reportes y exportación CSV**.
6. **Multi-sede**: datos aislados y permisos por sede.
7. **Modo offline** con cola en el dispositivo y sincronización posterior.

## 4. No objetivos (MVP)

- App nativa en tiendas de aplicaciones (la PWA cubre el caso).
- Nómina, pagos, facturación, RRHH completo.
- Hardware NFC/RFID, reconocimiento facial.
- Geolocalización como control (puede quedar como dato informativo en el futuro).
- App móvil nativa con notificaciones push.

## 5. Decisiones de producto (definidas por el usuario)

| Tema           | Decisión                                                                                                   |
| -------------- | ---------------------------------------------------------------------------------------------------------- |
| Validación     | PIN personal en dispositivo compartido + QR dinámico con biometría + passkey (WebAuthn) en teléfono propio |
| Dispositivos   | Mixto: PWA en teléfono propio y terminal del local con PIN                                                 |
| Offline        | Sí, obligatorio: 72 h de ventana, marcas visibles como offline                                             |
| Supervisor     | Puede marcar en behalf y corregir, siempre con motivo y sello visible                                      |
| Horas y extras | Reglas por defecto configurables por sede (ver §7)                                                         |
| Dependencias   | Aprobadas: `@simplewebauthn/server` + `/browser`, `vite-plugin-pwa`, `@zxing/browser`, `@playwright/test`  |
| Modelos        | **Solo OpenCode gratuito. Codex no se usa en este proyecto**                                               |
| Concurrencia   | Máximo 2 agentes trabajando al mismo tiempo                                                                |

## 6. Stack

**Vite+ (`vp`) 1.3.0 + Void 1.1.12 + React 19 + D1 (SQLite) + Cloudflare Workers + PWA.**

- Node fijado en `.node-version` (24.22.1); gestor de paquetes npm 12.2.0 (`devEngines`).
- Vite es el fork `@voidzero-dev/vite-plus-core` con `overrides: { "vite": "$vite" }`: una sola
  copia de Vite en todo el árbol.
- React con `@void/react` (no `@vitejs/plugin-react`).
- Hono para rutas de API; valibot para validar entradas.
- Base: Drizzle sobre D1; esquema en `db/schema.ts`, migraciones en `db/migrations/`.

Alternativas descartadas: Supabase (SaaS, coste por usuario, control limitado del factor
biométrico) y Firebase (dependencia fuerte del proveedor).

## 7. Diseño de validación de identidad

Cada marca guarda **método + nivel de garantía + evidencia**. La hora oficial la calcula
siempre el servidor.

| Método                                    | Garantía | Evidencia                                                                 | Anti-fraude                                                             |
| ----------------------------------------- | -------- | ------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| `passkey` (WebAuthn, teléfono propio)     | `high`   | id de credencial, contador de firma, `userVerification: required`         | La clave privada no sale del teléfono                                   |
| `qr_biometric` (QR del local + biometría) | `medium` | token de un solo uso con TTL 60 s ligado a la sede + resultado biométrico | Una foto del QR caduca; prueba presencia e identidad                    |
| `pin` (terminal compartido)               | `low`    | hash del PIN, `device_id`, intentos fallidos                              | Límite de intentos y bloqueo; la marca queda visible para el supervisor |

Reglas transversales:

- El servidor **nunca** confía en el reloj del cliente: guarda `marked_at` (servidor),
  `client_marked_at` y `clock_skew_seconds`.
- Modo offline: cola en IndexedDB firmada con un secreto del dispositivo, UUID de cliente
  idempotente, ventana de 72 h, desviación de reloj > 5 min marca la marca para revisión.
- Aislamiento: toda consulta se filtra por `venue_id` derivado de la sesión.

### Reglas por defecto de horas y extras (configurables por sede)

| Parámetro             | Valor por defecto                                 |
| --------------------- | ------------------------------------------------- |
| Tolerancia de entrada | ±5 min                                            |
| Colación              | 30 min, solo se descuenta si se worked más de 5 h |
| Extras                | 50 % sobre 45 h semanales                         |
| Redondeo              | al minuto                                         |
| Corte                 | semanal                                           |

## 8. Modelo de datos (resumen)

`venues`, `venue_policies`, `staff`, `venue_members` (rol por sede), `staff_devices`,
`pin_credentials`, `passkeys`, `marks`, `corrections`, `shifts`, `qr_tokens`, `audit_log`.
Detalle y checks en [`../db/schema.ts`](../db/schema.ts).

Roles por sede: `worker` < `supervisor` < `admin`. Matriz de permisos en
[`../shared/auth/policy.ts`](../shared/auth/policy.ts).

## 9. Plan de trabajo

| #   | Tarjeta                                                      | Ejecutor    | Fase   |
| --- | ------------------------------------------------------------ | ----------- | ------ |
| 00  | Andamiaje: repo, Void + D1, PWA, CI, docs                    | coordinador | base   |
| 01  | Esquema de datos + migraciones + seed                        | coordinador | base   |
| 02  | Auth, roles, aislamiento por sede, sesión                    | coordinador | base   |
| 03  | API de marcado + evidencia + sync offline                    | free        | O1     |
| 04  | PWA del trabajador: login, marcar, QR, passkey, cola offline | free        | O1     |
| 05  | Pantalla QR dinámico del local                               | free        | O2     |
| 06  | Turnos y horarios planificados                               | free        | O2     |
| 07  | Motor de horas y extras                                      | free        | O3     |
| 08  | Panel de supervisor                                          | free        | O3     |
| 09  | Reportes y exportación CSV                                   | free        | O4     |
| 10  | E2E Playwright de flujos críticos                            | free        | O4     |
| 11  | Integración en `main` + handoff                              | coordinador | cierre |

Las tarjetas 00–02 son fase base secuencial (las hace un solo agente antes de abrir tareas
paralelas). O1–O4 corren **dos trabajadores como máximo**, nunca dos del núcleo crítico.

## 10. Riesgos

| Riesgo                                                                     | Mitigación                                                                                                                                                                                |
| -------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Alguien marca por otro desde el terminal compartido                        | Garantía `low` visible + bloqueo por intentos + el supervisor lo ve de inmediato                                                                                                          |
| Reloj del teléfono desincronizado                                          | El servidor define la hora; se guarda la desviación                                                                                                                                       |
| Duplicados al sincronizar offline                                          | UUID idempotente + ventana de 72 h                                                                                                                                                        |
| Captura de pantalla del QR                                                 | Token de un solo uso con TTL 60 s                                                                                                                                                         |
| **Sin revisor externo del núcleo crítico** (no hay Codex en este proyecto) | Contrato escrito, tests que fijan las invariantes (aislamiento, 401/403, idempotencia) y revisión manual del coordinador antes de integrar; el usuario revisa la tarjeta de auth/permisos |
| Reglas de extras mal implementadas (afecta plata)                          | Tabla de casos fijada en la tarjeta 07 + tests con esa tabla                                                                                                                              |
| `vite-plugin-pwa` pide peer `vite ^8` y el fork es `1.3.0`                 | Build validado por el coordinador; si falla, service worker propio                                                                                                                        |

## 11. Decisiones pendientes

- Publicación: repo privado en GitHub, PR y merge squash requieren OK explícito del usuario.
- Cloudflare: `void connect --platform cloudflare` requiere iniciar sesión en el navegador
  (el usuario) antes de cualquier deploy.
- Reglas de extras por sede: los valores por defecto están definidos; el usuario puede
  ajustarlos antes de cerrar la tarjeta 07.
