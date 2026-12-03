export interface MetaConfig {
  appId: string;
  appSecret: string;
  apiVersion: string;
  /** Configuration ID do Facebook Login for Business (apps novos/Unified Login). */
  loginConfigId: string;
  configured: boolean;
  missing: string[];
}

export function getAppUrl(): string {
  return (process.env.APP_URL || "http://localhost:3000").replace(/\/$/, "");
}

export function getMetaConfig(): MetaConfig {
  const appId = (process.env.META_APP_ID || "").trim();
  const appSecret = (process.env.META_APP_SECRET || "").trim();
  const apiVersion = (process.env.META_API_VERSION || "v23.0").trim();
  const loginConfigId = (process.env.META_CONFIG_ID || "").trim();
  const missing: string[] = [];
  if (!appId) missing.push("META_APP_ID");
  if (!appSecret) missing.push("META_APP_SECRET");
  return { appId, appSecret, apiVersion, loginConfigId, configured: missing.length === 0, missing };
}

export function getRedirectUri(): string {
  return (process.env.META_REDIRECT_URI || `${getAppUrl()}/api/meta/oauth/callback`).trim();
}

export function isMetaConfigured(): boolean {
  return getMetaConfig().configured;
}

export function hasPublicMediaBase(): boolean {
  const base = process.env.PUBLIC_MEDIA_BASE_URL?.trim();
  if (!base) return false;
  try {
    const url = new URL(base);
    if (url.protocol === "https:") return true;
    return ["localhost", "127.0.0.1"].includes(url.hostname) && process.env.NODE_ENV !== "production";
  } catch {
    return false;
  }
}

export const META_ELIGIBILITY_NOTES = [
  "A conta do Instagram precisa ser profissional (Business ou Creator) e estar vinculada a uma Página do Facebook.",
  "Contas pessoais não podem publicar via API oficial — o Instagram não oferece esse caminho.",
  "O app da Meta precisa das permissões instagram_basic, instagram_content_publish, instagram_manage_insights, pages_show_list e pages_read_engagement.",
  "Para uso por terceiros em produção, a Meta exige App Review e, conforme o caso, verificação do negócio. Em modo de desenvolvimento, apenas administradores/testadores do app podem autorizar.",
  "A API limita publicações por conta (até 50 posts em 24h). O Viral Hub aplica limites mais conservadores configuráveis.",
  "Reels exigem um vídeo publicamente acessível por HTTPS durante o processamento. Configure PUBLIC_MEDIA_BASE_URL ou Supabase Storage.",
];
