# 05 · Pantalla QR dinámico del local

- Estado: pendiente
- Fase: paralela (O2)
- Ejecutor: free (OpenCode gratuito)
- Depende de: 03
- Rama: feat/05-qr-venue
- SHA base: (lo completa el coordinador al asignarla)
- Asignada a: (agente y pane de Herdr)

## Objetivo

Que un supervisor abra en cualquier pantalla del local una pantalla con un QR que cambia cada
pocos segundos. El trabajador lo escanea con su teléfono, el servidor lo consume como token de
un solo uso y queda ligado a esa sede. Al terminar debe existir la pantalla, el endpoint que
emite el token y la renovación automática.

## Contrato (obligatorio)

### `POST /api/qr/issue`

- Requiere permiso `qr:manage` en la sede activa de la sesión (supervisor o admin).
- Crea en `qr_tokens`: `venue_id` = sede de la sesión, `token_hash` = SHA-256 de un token
  aleatorio de 32 bytes en base64url, `issued_at` = ahora, `expires_at` = ahora + 60 s.
  **El token en claro se devuelve una sola vez y solo se guarda su hash.**
- Respuesta 200: `{ token: string; expiresAt: number }`.

### Pantalla del local

- Ruta: `/venue/qr` (página React). Requiere sesión con `qr:manage`.
- Pide un token nuevo a `POST /api/qr/issue` al cargar, y **cada 30 s** (la mitad de la vida
  del token), con un temporizador visible de cuenta regresiva.
- Dibuja el QR del token con `qrcode-generator` (**ya está instalado**, versión 2.0.4, sin
  dependencias): `qrcode(typeNumber, errorCorrectionLevel)` y luego `createSvgTag()` o
  `createDataURL()`. Tipo 0 y nivel de corrección M alcanzan de sobra para un token de 32 bytes.
  **No instales nada más.** Como alternativa al SVG, el texto del token en grande y agrupado
  puede mostrarse debajo como respaldo.
- Muestra la sede activa y un aviso: "Muestra en una pantalla visible del local".
- No mostrar nunca el token de otro local: el token se pide con la sesión del supervisor y la
  sede sale de la sesión.

## Fuera de alcance (no tocar)

- `package.json`, lockfile, `db/schema.ts`, `db/migrations/`, `env.ts`, `vite.config.ts`, CI.
- `auth.ts`, `shared/**`, `routes/api/marks/**` (tarjeta 03).
- La lectura del QR en el teléfono (tarjeta 04) y el consumo del token en `POST /api/marks`
  (tarjeta 03).

## Criterios de aceptación

- [ ] `POST /api/qr/issue` exige sesión y permiso `qr:manage` (401 y 403 probados).
- [ ] El token caduca a los 60 s y el hash es lo único que queda en la base.
- [ ] La pantalla renueva el token cada 30 s y muestra la cuenta regresiva.
- [ ] Un supervisor de la sede A no puede emitir tokens de la sede B.
- [ ] La pantalla es legible a 2 metros (texto grande, contraste alto) y funciona en móvil y
      escritorio sin overflow.
- [ ] `vp check`, `vp test` y `vp build` en verde.

## Pruebas requeridas

- De API: 401 sin sesión, 403 sin `qr:manage`, 200 con permiso, y que en la base solo quede
  el hash (verificable con un test de integración o una consulta manual documentada).
- Manual: pantalla abierta, token que cambia, captura en `.tmp/`.

## Recursos exclusivos

- Puerto de desarrollo: 5105.

## Contexto

- Lee: `AGENTS.md`, `docs/PLAN.md` (§7), `db/schema.ts` (tabla `qr_tokens`),
  `shared/auth/session.ts`, `shared/rbac.ts`.
- La tabla `qr_tokens` ya está creada con su check de expiración.
- Estilo: CSS por feature, sin framework. La pantalla se mira a distancia: tipografía grande,
  fondo oscuro y un único elemento protagonista.

## Entrega (la completa el trabajador)

- SHA final:
- Archivos tocados:
- Comandos ejecutados y resultado:
- Riesgos, dudas y decisiones pendientes:
