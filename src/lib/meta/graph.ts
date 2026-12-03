import { createHmac } from "node:crypto";
import { getMetaConfig } from "./config";

export class MetaApiError extends Error {
  status: number;
  code?: number;
  subcode?: number;
  type?: string;
  traceId?: string;
  userMessage: string;
  constructor(message: string, options: { status: number; code?: number; subcode?: number; type?: string; traceId?: string }) {
    super(message);
    this.name = "MetaApiError";
    this.status = options.status;
    this.code = options.code;
    this.subcode = options.subcode;
    this.type = options.type;
    this.traceId = options.traceId;
    this.userMessage = friendlyMetaError(message, options.code, options.subcode);
  }
}

function friendlyMetaError(message: string, code?: number, subcode?: number): string {
  if (code === 190) return "A autorização da Meta expirou ou foi revogada. Reconecte a conta.";
  if (code === 4 || code === 17 || code === 32 || code === 613) return "Limite de chamadas da Meta atingido. A operação será tentada novamente mais tarde.";
  if (code === 9007) return "A Meta não conseguiu baixar o vídeo. Verifique se a URL pública HTTPS está acessível.";
  if (subcode === 2207026) return "Formato de vídeo não aceito pelo Instagram. Use MP4 (H.264/AAC).";
  if (code === 10 || code === 200) return "Permissão insuficiente no app da Meta. Verifique as permissões e o App Review.";
  return message || "A Meta recusou a operação.";
}

export interface GraphRequestOptions {
  token: string;
  method?: "GET" | "POST" | "DELETE";
  body?: Record<string, unknown>;
  timeoutMs?: number;
}

export async function graphRequest<T>(path: string, options: GraphRequestOptions): Promise<T> {
  const { apiVersion, appSecret } = getMetaConfig();
  if (!apiVersion) throw new Error("META_API_VERSION ausente.");
  const version = apiVersion.startsWith("v") ? apiVersion : `v${apiVersion}`;
  const url = new URL(`https://graph.facebook.com/${version}/${path.replace(/^\//, "")}`);
  const params = new URLSearchParams();
  params.set("access_token", options.token);
  if (appSecret) params.set("appsecret_proof", createHmac("sha256", appSecret).update(options.token).digest("hex"));

  let body: URLSearchParams | undefined;
  if (options.method === "POST") {
    body = new URLSearchParams();
    for (const [key, value] of Object.entries(options.body || {})) {
      if (value === undefined || value === null) continue;
      body.set(key, typeof value === "boolean" ? String(value) : String(value));
    }
  } else {
    for (const [key, value] of Object.entries(options.body || {})) {
      if (value === undefined || value === null) continue;
      params.set(key, String(value));
    }
  }
  url.search = params.toString();

  let response: Response;
  try {
    response = await fetch(url, {
      method: options.method || "GET",
      body,
      headers: body ? { "Content-Type": "application/x-www-form-urlencoded" } : undefined,
      signal: AbortSignal.timeout(options.timeoutMs ?? 30_000),
      cache: "no-store",
    });
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    throw new MetaApiError(`Falha de rede ao chamar a Meta: ${msg}`, { status: 502 });
  }

  const text = await response.text();
  let json: unknown;
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    throw new MetaApiError(`Resposta inválida da Meta (HTTP ${response.status}).`, { status: 502 });
  }
  if (!response.ok) {
    const err = (json as { error?: { message?: string; code?: number; error_subcode?: number; type?: string; fbtrace_id?: string } }).error;
    throw new MetaApiError(err?.message || `Erro HTTP ${response.status} da Meta.`, {
      status: response.status,
      code: err?.code,
      subcode: err?.error_subcode,
      type: err?.type,
      traceId: err?.fbtrace_id,
    });
  }
  return json as T;
}

export function metaErrorInfo(error: unknown): { message: string; code: string; retryable: boolean; requiresReauth: boolean } {
  if (error instanceof MetaApiError) {
    const retryable = [1, 2, 4, 17, 32, 341, 613].includes(error.code || -1) || error.status >= 500;
    return {
      message: `${error.userMessage}${error.traceId ? ` (trace ${error.traceId})` : ""}`,
      code: error.code ? `meta_${error.code}${error.subcode ? `_${error.subcode}` : ""}` : "meta_error",
      retryable,
      requiresReauth: error.code === 190,
    };
  }
  return { message: error instanceof Error ? error.message : "Erro desconhecido", code: "meta_error", retryable: false, requiresReauth: false };
}
