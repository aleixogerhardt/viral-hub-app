import { NextRequest, NextResponse } from "next/server";
import { ZodError, type ZodSchema } from "zod";
import type { SessionUser } from "./types";

export class HttpError extends Error {
  status: number;
  code?: string;
  details?: unknown;
  constructor(status: number, message: string, options?: { code?: string; details?: unknown }) {
    super(message);
    this.status = status;
    this.code = options?.code;
    this.details = options?.details;
  }
}

export function ok<T>(data: T, init?: ResponseInit): NextResponse {
  return NextResponse.json(data, {
    ...init,
    headers: { "Cache-Control": "no-store", ...(init?.headers || {}) },
  });
}

export function created<T>(data: T): NextResponse {
  return ok(data, { status: 201 });
}

export function apiError(error: unknown): NextResponse {
  if (error instanceof HttpError) {
    return NextResponse.json(
      { error: error.message, code: error.code, details: error.details },
      { status: error.status, headers: { "Cache-Control": "no-store" } },
    );
  }
  if (error instanceof ZodError) {
    const fieldErrors = error.flatten().fieldErrors;
    return NextResponse.json(
      { error: "Dados inválidos.", code: "validation_error", fieldErrors },
      { status: 422, headers: { "Cache-Control": "no-store" } },
    );
  }
  console.error("[api]", error);
  const message = process.env.NODE_ENV === "production" ? "Erro interno do servidor." : String((error as Error)?.message || error);
  return NextResponse.json({ error: message, code: "internal_error" }, { status: 500 });
}

export async function parseBody<T>(request: NextRequest, schema: ZodSchema<T>): Promise<T> {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    throw new HttpError(400, "Corpo JSON inválido.");
  }
  return schema.parse(raw);
}

/** Proteção CSRF: SameSite=Lax + validação de Origin em requisições mutáveis do navegador. */
export function assertSameOrigin(request: NextRequest): void {
  if (["GET", "HEAD", "OPTIONS"].includes(request.method)) return;
  const origin = request.headers.get("origin");
  if (!origin) return;
  const host = request.headers.get("x-forwarded-host") || request.headers.get("host");
  let allowed = new Set<string>();
  if (host) {
    allowed.add(host.toLowerCase());
    allowed.add(host.split(":")[0].toLowerCase());
  }
  try {
    if (process.env.APP_URL) allowed.add(new URL(process.env.APP_URL).host.toLowerCase());
  } catch {
    /* APP_URL inválida é ignorada */
  }
  try {
    const originUrl = new URL(origin);
    if (!allowed.has(originUrl.host.toLowerCase()) && !allowed.has(originUrl.hostname.toLowerCase())) {
      throw new HttpError(403, "Origem não autorizada.");
    }
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError(403, "Origem inválida.");
  }
}

export async function authRoute(
  request: NextRequest,
  handler: (user: SessionUser) => Promise<NextResponse>,
): Promise<NextResponse> {
  try {
    assertSameOrigin(request);
    const { requireUser } = await import("./auth");
    const user = await requireUser();
    return await handler(user);
  } catch (error) {
    return apiError(error);
  }
}

export function publicRoute(handler: () => Promise<NextResponse>): Promise<NextResponse> {
  return handler().catch(apiError);
}

export function clientMeta(request: NextRequest): { ip: string; userAgent: string } {
  const ip =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip") ||
    "local";
  return { ip, userAgent: (request.headers.get("user-agent") || "desconhecido").slice(0, 300) };
}
