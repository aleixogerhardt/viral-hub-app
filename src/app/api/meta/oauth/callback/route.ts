import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { consumeOAuthState, exchangeCode, exchangeLongLivedToken, discoverInstagramAssets, connectInstagramAccounts } from "@/lib/meta/oauth";
import { getMetaConfig } from "@/lib/meta/config";
import { logAction, notify } from "@/lib/activity";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const origin = new URL(request.url).origin;
  const url = new URL(request.url);
  const fail = (message: string) =>
    NextResponse.redirect(new URL(`/accounts?error=${encodeURIComponent(message)}`, origin));
  try {
    const error = url.searchParams.get("error_description") || url.searchParams.get("error");
    if (error) return fail(error);
    const code = url.searchParams.get("code");
    const state = url.searchParams.get("state");
    if (!code || !state) return fail("Resposta OAuth incompleta.");
    if (!getMetaConfig().configured) return fail("Integração Meta não configurada.");
    const user = await getSessionUser();
    if (!user) return fail("Sessão expirada durante a conexão. Entre novamente e repita o processo.");
    if (!consumeOAuthState(state, user.id)) return fail("Estado OAuth inválido ou expirado. Tente conectar novamente.");

    const shortToken = await exchangeCode(code);
    let longToken = shortToken;
    try {
      longToken = await exchangeLongLivedToken(shortToken.access_token);
    } catch (error) {
      // System-user tokens do Unified Login podem não ser trocáveis por fb_exchange_token.
      console.warn("[meta/oauth/callback] Token de longa duração indisponível; usando o token recebido.", error);
    }
    const discovery = await discoverInstagramAssets(longToken.access_token);
    if (!discovery.assets.length) {
      const pagesInfo = discovery.pages.length
        ? `Encontramos ${discovery.pages.length} Página(s) do Facebook, mas nenhuma tem uma conta profissional do Instagram vinculada.`
        : "O token não retornou nenhuma Página do Facebook.";
      const assignedInfo = discovery.assignedError
        ? ` Também não foi possível consultar contas atribuídas ao usuário do sistema: ${discovery.assignedError}`
        : "";
      return fail(
        `${pagesInfo} Verifique se a conta do Instagram é profissional, está vinculada a uma Página e se você tem acesso a essa Página.${assignedInfo}`,
      );
    }
    const result = await connectInstagramAccounts(user.id, longToken.access_token, longToken, discovery.assets);
    logAction({
      userId: user.id,
      action: "meta.connected",
      message: `${result.connected.length} conta(s) do Instagram conectada(s).`,
      entityType: "account",
      meta: { accounts: result.connected.map((c) => c.username) },
    });
    notify({
      userId: user.id,
      type: "success",
      title: "Conta conectada",
      message: `${result.connected.length} conta(s): ${result.connected.map((c) => "@" + c.username).join(", ")}`,
    });
    return NextResponse.redirect(new URL(`/accounts?connected=${result.connected.length}`, origin));
  } catch (error) {
    console.error("[meta/oauth/callback]", error);
    return fail(error instanceof Error ? error.message : "Falha ao concluir a conexão com a Meta.");
  }
}
