import { randomToken, encryptSecret } from "../crypto";
import { getDb, newId, nowIso } from "../db";
import { getMetaConfig, getRedirectUri } from "./config";
import { graphRequest } from "./graph";
import { META_SCOPES } from "../constants";

const DIALOG_BASE = "https://www.facebook.com";

interface TokenResponse {
  access_token: string;
  token_type?: string;
  expires_in?: number;
}

export function buildOAuthUrl(state: string): string {
  const { appId, apiVersion, loginConfigId } = getMetaConfig();
  const params = new URLSearchParams({
    client_id: appId,
    redirect_uri: getRedirectUri(),
    state,
    response_type: "code",
  });
  if (loginConfigId) {
    // Apps novos da Meta usam Unified Login / Facebook Login for Business:
    // as permissões ficam na configuração e o diálogo recebe config_id, não scope.
    params.set("config_id", loginConfigId);
    params.set("override_default_response_type", "true");
  } else {
    params.set("scope", META_SCOPES.join(","));
  }
  return `${DIALOG_BASE}/${apiVersion}/dialog/oauth?${params.toString()}`;
}

export async function createOAuthState(userId: string): Promise<string> {
  const state = randomToken(24);
  const db = getDb();
  db.prepare("INSERT INTO oauth_states (state, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)").run(
    state,
    userId,
    nowIso(),
    new Date(Date.now() + 15 * 60_000).toISOString(),
  );
  db.prepare("DELETE FROM oauth_states WHERE expires_at < ?").run(nowIso());
  return state;
}

export function consumeOAuthState(state: string, userId: string): boolean {
  const db = getDb();
  const row = db.prepare("SELECT * FROM oauth_states WHERE state = ? AND user_id = ?").get(state, userId) as
    | { expires_at: string }
    | undefined;
  db.prepare("DELETE FROM oauth_states WHERE state = ?").run(state);
  return !!row && new Date(row.expires_at).getTime() > Date.now();
}

export async function exchangeCode(code: string): Promise<TokenResponse> {
  const { appId, appSecret, apiVersion } = getMetaConfig();
  const params = new URLSearchParams({
    client_id: appId,
    client_secret: appSecret,
    redirect_uri: getRedirectUri(),
    code,
  });
  const res = await fetch(`https://graph.facebook.com/${apiVersion}/oauth/access_token?${params}`, {
    signal: AbortSignal.timeout(30_000),
    cache: "no-store",
  });
  const json = (await res.json()) as TokenResponse & { error?: { message?: string } };
  if (!res.ok || !json.access_token) throw new Error(json.error?.message || "Falha ao trocar o código OAuth.");
  return json;
}

export async function exchangeLongLivedToken(shortToken: string): Promise<TokenResponse> {
  const { appId, appSecret, apiVersion } = getMetaConfig();
  const params = new URLSearchParams({
    grant_type: "fb_exchange_token",
    client_id: appId,
    client_secret: appSecret,
    fb_exchange_token: shortToken,
  });
  const res = await fetch(`https://graph.facebook.com/${apiVersion}/oauth/access_token?${params}`, {
    signal: AbortSignal.timeout(30_000),
    cache: "no-store",
  });
  const json = (await res.json()) as TokenResponse & { error?: { message?: string } };
  if (!res.ok || !json.access_token) throw new Error(json.error?.message || "Falha ao obter token de longa duração.");
  return json;
}

export interface FacebookPage {
  id: string;
  name: string;
  access_token: string;
  instagram_business_account?: {
    id: string;
    username: string;
    name?: string;
    account_type?: string;
    profile_picture_url?: string;
  };
}

export interface AssignedInstagramAccount {
  id: string;
  username: string;
  name?: string;
  account_type?: string;
  profile_picture_url?: string;
}

export interface InstagramAsset {
  igUserId: string;
  username: string;
  displayName?: string;
  accountType?: string;
  profilePictureUrl?: string;
  pageId: string | null;
  accessToken: string;
}

export interface InstagramDiscovery {
  assets: InstagramAsset[];
  pages: FacebookPage[];
  assigned: AssignedInstagramAccount[];
  assignedError?: string;
}

async function graphList<T>(path: string, userToken: string, errorMessage: string): Promise<T[]> {
  const { apiVersion } = getMetaConfig();
  type Resp = { data?: T[]; paging?: { next?: string } };
  const separator = path.includes("?") ? "&" : "?";
  let url: string | undefined =
    `https://graph.facebook.com/${apiVersion}/${path}${separator}limit=100&access_token=${encodeURIComponent(userToken)}`;
  const items: T[] = [];
  let guard = 0;
  while (url && guard < 10) {
    const res: Response = await fetch(url, { signal: AbortSignal.timeout(30_000), cache: "no-store" });
    const json = (await res.json()) as Resp & { error?: { message?: string } };
    if (!res.ok) throw new Error(json.error?.message || errorMessage);
    items.push(...(json.data || []));
    url = json.paging?.next;
    guard++;
  }
  return items;
}

export async function getAllPages(userToken: string): Promise<FacebookPage[]> {
  return graphList<FacebookPage>(
    "me/accounts?fields=id,name,access_token,instagram_business_account{id,username,name,account_type,profile_picture_url}",
    userToken,
    "Falha ao listar Páginas do Facebook.",
  );
}

export async function getPagesWithInstagram(userToken: string): Promise<FacebookPage[]> {
  const pages = await getAllPages(userToken);
  return pages.filter((p) => !!p.instagram_business_account?.id);
}

export async function getAssignedInstagramAccounts(userToken: string): Promise<AssignedInstagramAccount[]> {
  return graphList<AssignedInstagramAccount>(
    "me/assigned_instagram_accounts?fields=id,username,name,account_type,profile_picture_url",
    userToken,
    "Falha ao listar contas do Instagram atribuídas ao usuário do sistema.",
  );
}

/**
 * Descobre contas do Instagram de duas formas:
 * 1. Facebook Login clássico / Page-linked: Páginas com instagram_business_account.
 * 2. Unified Login / Facebook Login for Business com system user: /me/assigned_instagram_accounts.
 */
export async function discoverInstagramAssets(userToken: string): Promise<InstagramDiscovery> {
  const pages = await getAllPages(userToken);
  const assets: InstagramAsset[] = [];
  for (const page of pages) {
    const ig = page.instagram_business_account;
    if (!ig?.id) continue;
    assets.push({
      igUserId: ig.id,
      username: ig.username,
      displayName: ig.name || ig.username,
      accountType: ig.account_type,
      profilePictureUrl: ig.profile_picture_url,
      pageId: page.id,
      accessToken: page.access_token,
    });
  }
  if (assets.length) return { assets, pages, assigned: [] };

  let assigned: AssignedInstagramAccount[] = [];
  let assignedError: string | undefined;
  try {
    assigned = await getAssignedInstagramAccounts(userToken);
  } catch (error) {
    assignedError = error instanceof Error ? error.message : String(error);
  }
  for (const ig of assigned) {
    assets.push({
      igUserId: ig.id,
      username: ig.username,
      displayName: ig.name || ig.username,
      accountType: ig.account_type,
      profilePictureUrl: ig.profile_picture_url,
      pageId: null,
      accessToken: userToken,
    });
  }
  return { assets, pages, assigned, assignedError };
}

export interface ConnectedAccountResult {
  igUserId: string;
  username: string;
  pageId: string | null;
}

export async function connectInstagramAccounts(
  userId: string,
  userToken: string,
  longLivedToken: TokenResponse,
  assets: InstagramAsset[],
): Promise<{ connected: ConnectedAccountResult[]; skipped: number }> {
  const db = getDb();
  const now = nowIso();
  const expiresAt = longLivedToken.expires_in
    ? new Date(Date.now() + longLivedToken.expires_in * 1000).toISOString()
    : null;
  const tokenEnc = await encryptSecret(longLivedToken.access_token);
  db.prepare(
    `INSERT INTO meta_user_tokens (user_id, access_token_encrypted, expires_at, scopes, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(user_id) DO UPDATE SET access_token_encrypted = excluded.access_token_encrypted,
       expires_at = excluded.expires_at, scopes = excluded.scopes, updated_at = excluded.updated_at`,
  ).run(userId, tokenEnc, expiresAt, META_SCOPES.join(","), now, now);

  const prepared = await Promise.all(
    assets.map(async (asset) => ({ asset, encryptedToken: await encryptSecret(asset.accessToken) })),
  );

  const connected: ConnectedAccountResult[] = [];
  const tx = db.transaction(() => {
    for (const { asset, encryptedToken } of prepared) {
      const existing = db.prepare("SELECT id FROM instagram_accounts WHERE user_id = ? AND ig_user_id = ?").get(userId, asset.igUserId) as
        | { id: string }
        | undefined;
      connected.push({ igUserId: asset.igUserId, username: asset.username, pageId: asset.pageId });
      if (existing) {
        db.prepare(
          `UPDATE instagram_accounts SET fb_page_id = ?, username = ?, display_name = ?, account_type = ?,
           profile_picture_url = ?, access_token_encrypted = ?, token_expires_at = ?, status = 'connected',
           last_error = NULL, disconnected_at = NULL, updated_at = ? WHERE id = ?`,
        ).run(asset.pageId, asset.username, asset.displayName || asset.username, asset.accountType || "BUSINESS", asset.profilePictureUrl || null, encryptedToken, expiresAt, now, existing.id);
      } else {
        db.prepare(
          `INSERT INTO instagram_accounts (id, user_id, ig_user_id, fb_page_id, username, display_name, account_type,
           profile_picture_url, access_token_encrypted, token_expires_at, scopes, status, connected_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'connected', ?, ?)`,
        ).run(
          newId(), userId, asset.igUserId, asset.pageId, asset.username, asset.displayName || asset.username, asset.accountType || "BUSINESS",
          asset.profilePictureUrl || null, encryptedToken, expiresAt, META_SCOPES.join(","), now, now,
        );
      }
    }
  });
  tx();

  return { connected, skipped: 0 };
}
