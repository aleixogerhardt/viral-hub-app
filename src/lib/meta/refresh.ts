import { getDb, nowIso } from "../db";
import { decryptSecret, encryptSecret } from "../crypto";
import { exchangeLongLivedToken, discoverInstagramAssets, connectInstagramAccounts } from "./oauth";
import { logAction, notify } from "../activity";

/**
 * Renova tokens de usuário de longa duração que estão perto de expirar e
 * reimporta os tokens de Página/Instagram vinculados. Tokens expirados exigem
 * nova autorização do usuário — não tentamos contornar isso.
 */
export async function refreshExpiringMetaTokens(daysAhead = 10): Promise<{ refreshed: number; failed: number; reauth: number }> {
  const db = getDb();
  const result = { refreshed: 0, failed: 0, reauth: 0 };
  const rows = db
    .prepare("SELECT * FROM meta_user_tokens WHERE expires_at IS NOT NULL AND expires_at < ?")
    .all(new Date(Date.now() + daysAhead * 86400_000).toISOString()) as {
    user_id: string;
    access_token_encrypted: string;
    expires_at: string;
  }[];
  for (const row of rows) {
    if (new Date(row.expires_at).getTime() < Date.now()) {
      db.prepare("UPDATE instagram_accounts SET status = 'needs_reauth', last_error = ?, updated_at = ? WHERE user_id = ? AND is_demo = 0 AND status <> 'disconnected'").run(
        "Autorização da Meta expirada. Reconecte suas contas.",
        nowIso(),
        row.user_id,
      );
      notify({
        userId: row.user_id,
        type: "error",
        title: "Autorização da Meta expirada",
        message: "Reconecte suas contas do Instagram para retomar a publicação.",
        dedupeMinutes: 240,
      });
      result.reauth++;
      continue;
    }
    try {
      const current = await decryptSecret(row.access_token_encrypted);
      const renewed = await exchangeLongLivedToken(current);
      const discovery = await discoverInstagramAssets(renewed.access_token);
      const connected = await connectInstagramAccounts(row.user_id, renewed.access_token, renewed, discovery.assets);
      db.prepare("UPDATE meta_user_tokens SET access_token_encrypted = ?, expires_at = ?, updated_at = ? WHERE user_id = ?").run(
        await encryptSecret(renewed.access_token),
        renewed.expires_in ? new Date(Date.now() + renewed.expires_in * 1000).toISOString() : null,
        nowIso(),
        row.user_id,
      );
      logAction({
        userId: row.user_id,
        action: "meta.token_refreshed",
        message: `Autorização renovada; ${connected.connected.length} conta(s) atualizadas.`,
        entityType: "meta",
      });
      result.refreshed++;
    } catch (error) {
      result.failed++;
      const message = error instanceof Error ? error.message : "Falha ao renovar autorização.";
      db.prepare("UPDATE instagram_accounts SET status = 'needs_reauth', last_error = ?, updated_at = ? WHERE user_id = ? AND is_demo = 0 AND status <> 'disconnected'").run(
        message,
        nowIso(),
        row.user_id,
      );
      notify({
        userId: row.user_id,
        type: "error",
        title: "Falha ao renovar autorização da Meta",
        message: `${message} Reconecte as contas se o problema persistir.`,
        dedupeMinutes: 240,
      });
    }
  }
  return result;
}
