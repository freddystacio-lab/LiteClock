# PROJECT_CONTEXT — LiteClock

Índice de fuentes de verdad. Si dos documentos se contradicen, manda el orden de esta tabla.

| Prioridad | Fuente                                                       | Contenido                                                                         |
| --------- | ------------------------------------------------------------ | --------------------------------------------------------------------------------- |
| 1         | [`PLAN.md`](PLAN.md)                                         | Alcance aprobado, stack, diseño de validación, reglas de horas, tarjetas, riesgos |
| 2         | [`SESSION_HANDOFF.md`](SESSION_HANDOFF.md)                   | Estado actual, qué se verificó, riesgos y continuidad                             |
| 3         | [`../AGENTS.md`](../AGENTS.md)                               | Reglas del proyecto: stack, cascada de proveedores, delegación y verificación     |
| 4         | [`tasks/`](tasks/)                                           | Contratos de trabajo: una tarjeta por agente, con alcance y criterios             |
| 5         | [`../db/schema.ts`](../db/schema.ts)                         | Esquema de datos y checks (fuente de verdad de la base)                           |
| 6         | [`../shared/auth/policy.ts`](../shared/auth/policy.ts)       | Matriz de permisos por rol                                                        |
| 7         | [`../shared/auth/contracts.ts`](../shared/auth/contracts.ts) | Tipos de contexto, roles y códigos de error                                       |
| 8         | `node_modules/void/docs/`                                    | Documentación de Void 1.1.12 (installed, manda sobre la memoria)                  |

## Mapa del código

| Ruta                     | Responsabilidad                                                                  |
| ------------------------ | -------------------------------------------------------------------------------- |
| `auth.ts`                | Auth de Better Auth dentro de Void: límite público, cookies, respuestas saneadas |
| `db/schema.ts`           | Esquema Drizzle completo (tablas de auth + de la app) y checks                   |
| `db/migrations/`         | Migraciones SQL versionadas; se revisan antes de desplegar                       |
| `db/seed.ts`, `db/seed/` | Datos de ejemplo para la base local                                              |
| `shared/auth/`           | Sesión, membresías por sede, cookie de sede, política de permisos                |
| `shared/rbac.ts`         | `requirePermission` y `requireRole` sobre la sede activa                         |
| `shared/validation/`     | Esquemas valibot de entrada                                                      |
| `routes/api/`            | Rutas de API (Hono sobre Void)                                                   |
| `src/`                   | Frontend React + PWA                                                             |
| `tests/`                 | Pruebas de integración y E2E (Playwright)                                        |

## Decisiones que no se negocian

1. La sede activa sale de la **sesión**, nunca del cuerpo de la petición.
2. La hora oficial de una marca la define el **servidor**.
3. El nivel de garantía de una marca se guarda siempre y se muestra al supervisor.
4. En el núcleo crítico, contratos y tests fijan invariantes; la revisión independiente usa
   otro proveedor. La escalera gratuita y el eventual Codex Luna siguen `AGENTS.md`.
5. Máximo dos agentes trabajando a la vez.
