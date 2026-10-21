import { HTTPException } from "hono/http-exception";
import type { CloudContext } from "void";
import * as v from "valibot";
import type { ApiErrorBody, ErrorCode } from "./contracts";

export function errorResponse(status: number, code: ErrorCode, message: string): Response {
  return Response.json({ error: { code, message } } satisfies ApiErrorBody, {
    status,
    headers: { "Cache-Control": "no-store", Pragma: "no-cache" },
  });
}

export function fail(
  status: 400 | 401 | 403 | 404 | 409 | 429 | 500,
  code: ErrorCode,
  message: string,
): never {
  throw new HTTPException(status, { res: errorResponse(status, code, message) });
}

export function sameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  return (
    origin === new URL(request.url).origin &&
    !["cross-site", "same-site"].includes(request.headers.get("sec-fetch-site") ?? "")
  );
}

/** Cabeceras sin caché + protección CSRF para cualquier método que modifique datos. */
export function guardRequest(c: CloudContext): void {
  c.header("Cache-Control", "no-store");
  c.header("Pragma", "no-cache");
  if (!["GET", "HEAD", "OPTIONS"].includes(c.req.method) && !sameOrigin(c.req.raw)) {
    fail(403, "CSRF_REJECTED", "La solicitud debe proceder de esta aplicación.");
  }
}

export async function readBody<S extends v.GenericSchema>(
  c: CloudContext,
  schema: S,
): Promise<v.InferOutput<S>> {
  if (c.req.header("content-type")?.split(";")[0] !== "application/json") {
    fail(400, "INVALID_INPUT", "Envía un objeto JSON válido.");
  }
  const body: unknown = await c.req.json().catch(() => null);
  const result = v.safeParse(schema, body);
  if (!result.success) fail(400, "INVALID_INPUT", "Revisa los datos ingresados.");
  return result.output;
}

/** Conserva los errores públicos y evita que Drizzle filtre consultas o credenciales en un 500. */
export function apiBoundary<T>(handler: (c: CloudContext) => T | Promise<T>) {
  return async (c: CloudContext): Promise<T> => {
    try {
      if (!["GET", "HEAD"].includes(c.req.method)) await c.req.text();
      return await handler(c);
    } catch (error) {
      if (error instanceof HTTPException) throw error;
      fail(500, "INTERNAL_ERROR", "No se pudo completar la solicitud.");
    }
  };
}
