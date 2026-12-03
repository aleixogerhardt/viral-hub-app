import { NextRequest } from "next/server";
import { apiError, authRoute, ok } from "@/lib/http";
import { disconnectAccount, getAccount, listAccountSnapshots, recentAccountPublications, requireAccount } from "@/lib/accounts";
import { getDb, nowIso } from "@/lib/db";
import { logAction } from "@/lib/activity";

export const runtime = "nodejs";

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    return await authRoute(request, async (user) => {
      const account = requireAccount(user.id, id);
      const { access_token_encrypted: _secret, ...safe } = account;
      return ok({
        account: safe,
        publications: recentAccountPublications(id, 20),
        snapshots: listAccountSnapshots(id, 90),
        stats: {
          lastError: account.last_error,
          tokenExpiresAt: account.token_expires_at,
          connectedAt: account.connected_at,
        },
      });
    });
  } catch (error) {
    return apiError(error);
  }
}

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    return await authRoute(request, async (user) => {
      const account = getAccount(user.id, id);
      disconnectAccount(user.id, id);
      logAction({ userId: user.id, action: "account.disconnected", message: `Conta @${account?.username || id} desconectada.`, entityType: "account", entityId: id });
      return ok({ success: true });
    });
  } catch (error) {
    return apiError(error);
  }
}

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    return await authRoute(request, async (user) => {
      const account = requireAccount(user.id, id);
      const body = (await request.json().catch(() => ({}))) as { display_name?: string };
      const name = body.display_name?.trim();
      if (name) {
        getDb().prepare("UPDATE instagram_accounts SET display_name = ?, updated_at = ? WHERE id = ? AND user_id = ?").run(name.slice(0, 80), nowIso(), account.id, user.id);
      }
      const fresh = requireAccount(user.id, id);
      const { access_token_encrypted: _secret, ...safe } = fresh;
      return ok({ account: safe });
    });
  } catch (error) {
    return apiError(error);
  }
}
