export const APP_NAME = "Viral Hub";
export const APP_TIMEZONE = "America/Sao_Paulo";
export const SESSION_COOKIE = "vh_session";
export const SESSION_TTL_DAYS = 30;

export const DEFAULT_MAX_POSTS_24H = 20;
export const DEFAULT_MIN_INTERVAL_MINUTES = 15;
export const PUBLICATION_MAX_ATTEMPTS = 3;
export const MAX_UPLOAD_MB = Number(process.env.MAX_UPLOAD_MB || 200);

export const PUBLICATION_STATUSES = [
  "scheduled",
  "queued",
  "processing",
  "published",
  "failed",
  "canceled",
] as const;

export type PublicationStatus = (typeof PUBLICATION_STATUSES)[number];

export const PUBLICATION_STATUS_LABELS: Record<PublicationStatus, string> = {
  scheduled: "Agendada",
  queued: "Na fila",
  processing: "Processando",
  published: "Publicada",
  failed: "Falhou",
  canceled: "Cancelada",
};

export const ACCOUNT_STATUS_LABELS: Record<string, string> = {
  connected: "Conectada",
  needs_reauth: "Reautorizar",
  error: "Com erro",
  disconnected: "Desconectada",
};

export const SYSTEM_CATEGORIES = [
  { name: "Humor", color: "#f59e0b" },
  { name: "Curiosidades", color: "#8b5cf6" },
  { name: "Entretenimento", color: "#ec4899" },
  { name: "Motivação", color: "#22c55e" },
  { name: "Animais", color: "#14b8a6" },
  { name: "Tecnologia", color: "#3b82f6" },
  { name: "Notícias", color: "#ef4444" },
  { name: "Outros", color: "#94a3b8" },
] as const;

export const META_SCOPES = [
  "instagram_basic",
  "instagram_content_publish",
  "instagram_manage_insights",
  "pages_show_list",
  "pages_read_engagement",
];

export const WEEKDAYS_SHORT = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
export const MONTHS_SHORT = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

export const DEMO_BANNER =
  "Modo demonstração ativo. Contas, vídeos e métricas marcados como DEMO são simulados e nunca são enviados à Meta.";
