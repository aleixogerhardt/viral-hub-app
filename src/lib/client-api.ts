export class ApiError extends Error {
  status: number;
  fieldErrors?: Record<string, string[]>;
  details?: unknown;
  code?: string;
  constructor(message: string, options: { status: number; fieldErrors?: Record<string, string[]>; details?: unknown; code?: string }) {
    super(message);
    this.name = "ApiError";
    this.status = options.status;
    this.fieldErrors = options.fieldErrors;
    this.details = options.details;
    this.code = options.code;
  }
}

export async function apiFetch<T>(url: string, options: RequestInit = {}): Promise<T> {
  const hasBody = options.body !== undefined && options.body !== null;
  const headers = new Headers(options.headers || {});
  if (hasBody && !(options.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  const response = await fetch(url, { ...options, headers, credentials: "same-origin" });
  const text = await response.text();
  let data: unknown = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { error: text.slice(0, 300) || `HTTP ${response.status}` };
  }
  if (!response.ok) {
    const payload = data as { error?: string; fieldErrors?: Record<string, string[]>; details?: unknown; code?: string };
    throw new ApiError(payload.error || `Erro HTTP ${response.status}`, {
      status: response.status,
      fieldErrors: payload.fieldErrors,
      details: payload.details,
      code: payload.code,
    });
  }
  return data as T;
}

export function swrFetcher<T>(url: string): Promise<T> {
  return apiFetch<T>(url);
}

export interface UploadResult {
  video: { id: string; title: string };
  warnings: string[];
}

export interface ThumbnailUploadResult {
  video: { id: string; thumb_key: string | null };
}

export function uploadVideoThumbnail(videoId: string, file: File): Promise<ThumbnailUploadResult> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `/api/videos/${videoId}/thumbnail`);
    xhr.setRequestHeader("Content-Type", file.type || "application/octet-stream");
    xhr.onload = () => {
      try {
        const json = JSON.parse(xhr.responseText || "{}") as ThumbnailUploadResult & { error?: string };
        if (xhr.status >= 200 && xhr.status < 300) resolve(json);
        else reject(new ApiError(json.error || "Falha ao enviar a capa.", { status: xhr.status }));
      } catch {
        reject(new ApiError("Resposta inválida do servidor.", { status: xhr.status }));
      }
    };
    xhr.onerror = () => reject(new ApiError("Falha de rede durante o envio da capa.", { status: 0 }));
    xhr.send(file);
  });
}

export function uploadVideo(
  file: File,
  options: { categoryId?: string | null; title?: string; onProgress?: (percent: number) => void; signal?: AbortSignal },
): Promise<UploadResult> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/api/videos");
    xhr.setRequestHeader("Content-Type", file.type || "application/octet-stream");
    xhr.setRequestHeader("X-File-Name", encodeURIComponent(file.name));
    if (options.categoryId) xhr.setRequestHeader("X-Category-Id", options.categoryId);
    if (options.title) xhr.setRequestHeader("X-Video-Title", encodeURIComponent(options.title));
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && options.onProgress) options.onProgress(Math.round((event.loaded / event.total) * 100));
    };
    xhr.onload = () => {
      try {
        const json = JSON.parse(xhr.responseText || "{}") as UploadResult & { error?: string };
        if (xhr.status >= 200 && xhr.status < 300) resolve(json);
        else reject(new ApiError(json.error || "Falha no upload.", { status: xhr.status }));
      } catch {
        reject(new ApiError("Resposta inválida do servidor.", { status: xhr.status }));
      }
    };
    xhr.onerror = () => reject(new ApiError("Falha de rede durante o upload.", { status: 0 }));
    xhr.onabort = () => reject(new ApiError("Upload cancelado.", { status: 0 }));
    options.signal?.addEventListener("abort", () => xhr.abort());
    xhr.send(file);
  });
}
