/// <reference types="vite/client" />
import { defineAuth } from "void/auth";
import { createAuthMiddleware } from "better-auth/api";
import type { BetterAuthPlugin } from "better-auth";
import * as v from "valibot";
import { errorResponse, sameOrigin } from "./shared/auth/http.ts";
import { nativeDatabase } from "./shared/auth/native-database.ts";
import { loginSchema } from "./shared/validation/auth.ts";

export default defineAuth(({ defaults, request, env }) => {
  const path = new URL(request.url).pathname;
  const nativeMutation =
    request.method === "POST" && ["/api/auth/sign-in/email", "/api/auth/sign-out"].includes(path);
  const secureCookies = import.meta.env?.PROD ?? new URL(request.url).protocol === "https:";

  const boundary: BetterAuthPlugin = {
    id: "liteclock-public-auth-boundary",
    // Solo HTTP: el getSession interno de Void conserva el estado nativo completo.
    async onRequest(incoming) {
      // Drenar el body evita cancelar el stream de entrada al rechazar antes del router.
      const text = ["GET", "HEAD"].includes(incoming.method) ? undefined : await incoming.text();
      const allowed =
        (path === "/api/auth/get-session" && incoming.method === "GET") ||
        (["/api/auth/sign-in/email", "/api/auth/sign-out"].includes(path) &&
          incoming.method === "POST");
      if (!allowed) return { response: errorResponse(404, "NOT_FOUND", "Ruta no disponible.") };
      if (incoming.method !== "GET") {
        if (!sameOrigin(incoming)) {
          return {
            response: errorResponse(
              403,
              "CSRF_REJECTED",
              "La solicitud debe proceder de esta aplicación.",
            ),
          };
        }
        if (incoming.headers.get("content-type")?.split(";")[0] !== "application/json") {
          return { response: errorResponse(400, "INVALID_INPUT", "Envía un objeto JSON válido.") };
        }
        let body: unknown = null;
        try {
          body = JSON.parse(text ?? "null");
        } catch {
          // El esquema rechazará JSON inválido sin exponer el contenido.
        }
        const schema = path.endsWith("/sign-in/email") ? loginSchema : v.strictObject({});
        const parsed = v.safeParse(schema, body);
        if (!parsed.success) {
          return { response: errorResponse(400, "INVALID_INPUT", "Revisa los datos ingresados.") };
        }
        const headers = new Headers(incoming.headers);
        headers.delete("Content-Length");
        headers.delete("Transfer-Encoding");
        return {
          request: new Request(incoming, {
            method: "POST",
            headers,
            body: JSON.stringify(parsed.output),
          }),
        };
      }
    },
    async onResponse(response) {
      const headers = new Headers(response.headers);
      headers.set("Cache-Control", "no-store");
      headers.set("Pragma", "no-cache");
      headers.delete("Location");
      headers.delete("Content-Length");
      headers.delete("Transfer-Encoding");
      if (!response.ok) {
        const status = response.status;
        const code =
          status === 429
            ? "RATE_LIMITED"
            : status === 401
              ? "UNAUTHENTICATED"
              : status === 403
                ? "FORBIDDEN"
                : status === 404
                  ? "NOT_FOUND"
                  : status >= 500
                    ? "INTERNAL_ERROR"
                    : "INVALID_INPUT";
        const loginFailure = path.endsWith("/sign-in/email") && status === 401;
        const clean = errorResponse(
          status,
          loginFailure ? "INVALID_INPUT" : code,
          loginFailure ? "Correo o contraseña incorrectos." : "No se pudo completar la solicitud.",
        );
        headers.set("Content-Type", "application/json");
        return { response: new Response(clean.body, { status, headers }) };
      }
      const body: unknown = await response.json();
      let output: unknown = null;
      if (path.endsWith("/sign-out")) output = { success: true };
      else if (body && typeof body === "object" && "user" in body) {
        const user = body.user;
        if (user && typeof user === "object" && "id" in user && "name" in user && "email" in user) {
          output = { user: { id: user.id, name: user.name, email: user.email } };
        }
      }
      if (path !== "/api/auth/get-session") {
        headers.append(
          "Set-Cookie",
          `liteclock.venue=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax${secureCookies ? "; Secure" : ""}`,
        );
      }
      headers.set("Content-Type", "application/json");
      return {
        response: new Response(JSON.stringify(output), { status: response.status, headers }),
      };
    },
  };

  return {
    ...defaults,
    database: nativeDatabase({ defaults, env }),
    emailAndPassword: {
      ...defaults.emailAndPassword,
      enabled: true,
      // El alta de personal la hace un administrador dentro de la app, no un registro abierto.
      disableSignUp: true,
      minPasswordLength: 12,
      maxPasswordLength: 128,
    },
    advanced: { ...defaults.advanced, useSecureCookies: secureCookies },
    session: {
      ...defaults.session,
      cookieCache: { enabled: false },
      // Void resuelve getSession antes de la ruta y añade sus headers DESPUÉS.
      // La mutación nativa debe ser la única que emita su cookie definitiva.
      disableSessionRefresh: nativeMutation,
    },
    plugins: [...(defaults.plugins ?? []), boundary],
    hooks: {
      after: createAuthMiddleware(async (ctx) => {
        if (nativeMutation && ctx.path === "/get-session") {
          // Descarta borrados de una cookie expirada preparados por el middleware;
          // nunca deben sobreescribir la cookie nueva de un login.
          ctx.context.responseHeaders?.delete("set-cookie");
        }
      }),
    },
  };
});
