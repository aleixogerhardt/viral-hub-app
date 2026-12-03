"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import useSWR from "swr";
import {
  CircleAlert,
  ExternalLink,
  Eye,
  Link2,
  MoreHorizontal,
  Plus,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Unplug,
  Users,
  X,
  CheckCircle2,
} from "lucide-react";
import type { AccountWithStats, PublicationDetail } from "@/lib/types";
import { Avatar, AccountStatusBadge, Badge, DemoBadge, EmptyState, PageHeader, PublicationStatusBadge, SectionHeading, Skeleton, Tabs } from "@/components/ui/primitives";
import { Button } from "@/components/ui/button";
import { Input, Field, Checkbox } from "@/components/ui/form";
import { Modal, ConfirmDialog } from "@/components/ui/modal";
import { GrowthChart } from "@/components/charts";
import { apiFetch } from "@/lib/client-api";
import { useToast } from "@/components/providers/toast";
import { formatCompact, relativeTime } from "@/lib/format";
import { formatDateTime } from "@/lib/time";
import { cn } from "@/lib/utils";

interface AccountsResponse {
  accounts: AccountWithStats[];
  demoActive: boolean;
  metaConfigured: boolean;
}

interface MetaStatus {
  meta: {
    configured: boolean;
    apiVersion: string;
    redirectUri: string;
    missing: string[];
    notes: string[];
  };
  storage: { provider: string; ready: boolean };
}

type Filter = "all" | "connected" | "attention" | "disconnected";
type Sort = "recent" | "name" | "followers";

const TYPE_LABELS: Record<string, string> = {
  BUSINESS: "Empresa",
  MEDIA_CREATOR: "Criador de mídia",
  CREATOR: "Criador",
  PERSONAL: "Pessoal",
};

function formatLastSeen(iso: string | null): string {
  if (!iso) return "Nunca";
  return relativeTime(iso);
}

export function AccountsView() {
  const { data, error, isLoading, mutate } = useSWR<AccountsResponse>("/api/accounts");
  const { data: metaStatus } = useSWR<MetaStatus>("/api/meta/status");
  const [filter, setFilter] = useState<Filter>("all");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<Sort>("recent");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [connectOpen, setConnectOpen] = useState(false);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [menuId, setMenuId] = useState<string | null>(null);
  const [disconnectId, setDisconnectId] = useState<string | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const { toast } = useToast();
  const router = useRouter();
  const searchParams = useSearchParams();

  useEffect(() => {
    const initial = searchParams.get("status");
    if (initial === "attention") setFilter("attention");
    const connected = searchParams.get("connected");
    const oauthError = searchParams.get("error");
    if (connected) {
      toast({ title: `${connected} conta(s) conectada(s)`, description: "A autorização foi salva com segurança.", variant: "success" });
      router.replace("/accounts");
    } else if (oauthError) {
      toast({ title: "Não foi possível conectar", description: oauthError, variant: "error" });
      router.replace("/accounts");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const accounts = data?.accounts || [];
  const filtered = useMemo(() => {
    let list = accounts;
    if (filter === "connected") list = list.filter((a) => a.status === "connected");
    if (filter === "attention") list = list.filter((a) => a.status === "needs_reauth" || a.status === "error");
    if (filter === "disconnected") list = list.filter((a) => a.status === "disconnected");
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      list = list.filter((a) => a.username.toLowerCase().includes(q) || (a.display_name || "").toLowerCase().includes(q) || a.ig_user_id.includes(q));
    }
    return [...list].sort((a, b) => {
      if (sort === "name") return a.username.localeCompare(b.username);
      if (sort === "followers") return (b.followers_count || 0) - (a.followers_count || 0);
      return (b.last_published_at || "").localeCompare(a.last_published_at || "");
    });
  }, [accounts, filter, search, sort]);

  const counts = {
    all: accounts.length,
    connected: accounts.filter((a) => a.status === "connected").length,
    attention: accounts.filter((a) => a.status === "needs_reauth" || a.status === "error").length,
    disconnected: accounts.filter((a) => a.status === "disconnected").length,
  };
  const detail = accounts.find((a) => a.id === detailId) || null;
  const disconnectTarget = accounts.find((a) => a.id === disconnectId) || null;
  const allSelected = filtered.length > 0 && filtered.every((a) => selected.has(a.id));
  const selectedAccounts = accounts.filter((a) => selected.has(a.id));

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleAll() {
    setSelected((prev) => {
      const next = new Set(prev);
      if (allSelected) filtered.forEach((a) => next.delete(a.id));
      else filtered.forEach((a) => next.add(a.id));
      return next;
    });
  }

  async function startOAuth() {
    setConnecting(true);
    window.location.href = "/api/meta/oauth/start";
  }

  async function syncAccount(account: AccountWithStats) {
    setBusyId(account.id);
    setMenuId(null);
    try {
      const result = await apiFetch<{ synced: number; errors: string[] }>(`/api/accounts/${account.id}/sync`, { method: "POST" });
      toast({
        title: result.errors.length ? "Sincronização parcial" : "Conta sincronizada",
        description: result.errors.length ? result.errors.join(" · ") : `@${account.username} atualizada.`,
        variant: result.errors.length ? "warning" : "success",
      });
      mutate();
    } catch (error) {
      toast({ title: "Falha ao sincronizar", description: error instanceof Error ? error.message : undefined, variant: "error" });
    } finally {
      setBusyId(null);
    }
  }

  async function disconnect() {
    if (!disconnectTarget) return;
    setBusyId(disconnectTarget.id);
    try {
      await apiFetch(`/api/accounts/${disconnectTarget.id}`, { method: "DELETE" });
      toast({ title: "Conta desconectada", description: "O histórico foi preservado.", variant: "success" });
      setDisconnectId(null);
      setDetailId(null);
      mutate();
    } catch (error) {
      toast({ title: "Falha ao desconectar", description: error instanceof Error ? error.message : undefined, variant: "error" });
    } finally {
      setBusyId(null);
    }
  }

  const configKnown = !!metaStatus || !!data;
  const isConfigured = metaStatus?.meta.configured ?? data?.metaConfigured ?? false;

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Minhas contas"
        title="Contas do Instagram"
        description="Gerencie todas as contas profissionais em um só lugar. A conexão usa OAuth e a API oficial da Meta; senhas nunca são armazenadas."
        actions={
          <>
            <Button variant="secondary" size="sm" onClick={() => mutate()} loading={isLoading}>
              <RefreshCw className="size-3.5" />
              Atualizar
            </Button>
            <Button variant="primary" size="sm" onClick={() => setConnectOpen(true)}>
              <Plus className="size-3.5" />
              Conectar conta
            </Button>
          </>
        }
      />

      {configKnown && !isConfigured ? (
        <div className="flex flex-col gap-3 rounded-xl border border-warning/20 bg-warning/[0.055] p-4 sm:flex-row sm:items-center">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-warning/20 bg-warning/10 text-warning">
            <CircleAlert className="size-4" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-medium text-warning">Integração Meta ainda não configurada</p>
            <p className="mt-0.5 text-[11px] leading-relaxed text-warning/75">
              Você pode explorar a plataforma com dados DEMO. Para conectar contas reais, configure META_APP_ID e META_APP_SECRET.
            </p>
          </div>
          <Link href="/settings?tab=meta">
            <Button variant="secondary" size="sm">
              Configurar Meta
              <ExternalLink className="size-3" />
            </Button>
          </Link>
        </div>
      ) : null}

      <div className="flex flex-col gap-2.5 xl:flex-row xl:items-center xl:justify-between">
        <Tabs
          value={filter}
          onChange={(value) => setFilter(value)}
          options={[
            { value: "all", label: "Todas", count: counts.all },
            { value: "connected", label: "Conectadas", count: counts.connected },
            { value: "attention", label: "Atenção", count: counts.attention },
            { value: "disconnected", label: "Desconectadas", count: counts.disconnected },
          ]}
        />
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[200px] flex-1 sm:flex-none">
            <Search className="absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-faint" />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar por nome ou ID" className="h-8.5 pl-8 text-xs" />
          </div>
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value as Sort)}
            className="h-8.5 rounded-lg border border-line bg-[#0a0c11] px-2.5 text-[11px] text-muted focus:outline-none"
          >
            <option value="recent">Última publicação</option>
            <option value="name">Nome</option>
            <option value="followers">Seguidores</option>
          </select>
          {filtered.length > 0 ? (
            <button type="button" onClick={toggleAll} className="flex h-8.5 items-center gap-1.5 rounded-lg border border-line px-2.5 text-[10.5px] text-muted transition hover:border-line-strong hover:text-ink">
              {allSelected ? <X className="size-3" /> : <CheckCircle2 className="size-3" />}
              {allSelected ? "Limpar" : "Selecionar"}
            </button>
          ) : null}
        </div>
      </div>

      {isLoading ? (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-[210px] rounded-xl" />
          ))}
        </div>
      ) : error ? (
        <EmptyState icon={CircleAlert} title="Não foi possível carregar as contas" description={error.message} />
      ) : filtered.length === 0 ? (
        <div className="card overflow-hidden">
          <EmptyState
            icon={Users}
            title={accounts.length === 0 ? "Nenhuma conta conectada" : "Nenhuma conta neste filtro"}
            description={
              accounts.length === 0
                ? "Conecte uma conta profissional do Instagram vinculada a uma Página do Facebook. Contas pessoais não podem publicar via API oficial."
                : "Ajuste a busca ou selecione outro status."
            }
            action={
              accounts.length === 0 ? (
                <Button variant="primary" size="sm" onClick={() => setConnectOpen(true)}>
                  <Link2 className="size-3.5" /> Conectar conta
                </Button>
              ) : (
                <Button variant="outline" size="sm" onClick={() => { setFilter("all"); setSearch(""); }}>
                  Limpar filtros
                </Button>
              )
            }
          />
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((account) => (
            <article
              key={account.id}
              className={cn(
                "card card-hover group relative cursor-pointer overflow-visible p-4 transition",
                selected.has(account.id) && "border-accent/40 ring-1 ring-accent/20",
                account.status === "needs_reauth" && "border-warning/25",
              )}
              onClick={() => setDetailId(account.id)}
            >
              <div className="flex items-start justify-between gap-3">
                <div onClick={(e) => e.stopPropagation()}>
                  <Checkbox checked={selected.has(account.id)} onChange={() => toggle(account.id)} />
                </div>
                <div className="flex items-center gap-1.5">
                  {account.is_demo ? <DemoBadge /> : null}
                  <AccountStatusBadge status={account.status} />
                  <div className="relative" onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      onClick={() => setMenuId(menuId === account.id ? null : account.id)}
                      className="rounded-md p-1 text-faint transition hover:bg-white/5 hover:text-muted"
                      aria-label="Ações da conta"
                    >
                      <MoreHorizontal className="size-4" />
                    </button>
                    {menuId === account.id ? (
                      <>
                        <div className="fixed inset-0 z-30" onClick={() => setMenuId(null)} />
                        <div className="absolute right-0 z-40 mt-1 w-44 rounded-lg border border-line-strong bg-overlay py-1 shadow-2xl">
                          <button
                            type="button"
                            onClick={() => { setDetailId(account.id); setMenuId(null); }}
                            className="flex w-full items-center gap-2 px-3 py-2 text-left text-[11px] text-muted hover:bg-white/5 hover:text-ink"
                          >
                            Ver detalhes
                          </button>
                          <button
                            type="button"
                            disabled={!!account.is_demo || account.status === "disconnected" || busyId === account.id}
                            onClick={() => syncAccount(account)}
                            className="flex w-full items-center gap-2 px-3 py-2 text-left text-[11px] text-muted enabled:hover:bg-white/5 enabled:hover:text-ink disabled:opacity-40"
                          >
                            <RefreshCw className={cn("size-3", busyId === account.id && "animate-spin")} /> Sincronizar métricas
                          </button>
                          <button
                            type="button"
                            disabled={!!account.is_demo}
                            onClick={() => { setMenuId(null); setConnectOpen(true); }}
                            className="flex w-full items-center gap-2 px-3 py-2 text-left text-[11px] text-muted enabled:hover:bg-white/5 enabled:hover:text-ink disabled:opacity-40"
                          >
                            <Link2 className="size-3" /> Reautorizar
                          </button>
                          <div className="my-1 h-px bg-line" />
                          <button
                            type="button"
                            onClick={() => { setDisconnectId(account.id); setMenuId(null); }}
                            className="flex w-full items-center gap-2 px-3 py-2 text-left text-[11px] text-danger hover:bg-danger/10"
                          >
                            <Unplug className="size-3" /> Desconectar
                          </button>
                        </div>
                      </>
                    ) : null}
                  </div>
                </div>
              </div>

              <div className="mt-2 flex items-center gap-3">
                <Avatar src={account.profile_picture_url} name={account.username} size="lg" isDemo={!!account.is_demo} />
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-ink">@{account.username}</p>
                  <p className="truncate text-[10.5px] text-faint">
                    {account.display_name || TYPE_LABELS[account.account_type || ""] || "Conta do Instagram"}
                    {" · "}
                    {TYPE_LABELS[account.account_type || ""] || account.account_type || "—"}
                  </p>
                </div>
              </div>

              {account.last_error && (account.status === "needs_reauth" || account.status === "error") ? (
                <p className="mt-2.5 line-clamp-2 rounded-md border border-warning/15 bg-warning/[0.04] px-2 py-1.5 text-[10px] leading-relaxed text-warning/90">
                  {account.last_error}
                </p>
              ) : null}

              <div className="mt-3 grid grid-cols-3 divide-x divide-line rounded-lg border border-line bg-[#090b0f]">
                <div className="px-2 py-2">
                  <p className="text-[9px] text-faint">Seguidores</p>
                  <p className="mt-0.5 font-mono text-xs text-ink">{formatCompact(account.followers_count)}</p>
                </div>
                <div className="px-2 py-2">
                  <p className="text-[9px] text-faint">Publicações</p>
                  <p className="mt-0.5 font-mono text-xs text-ink">{formatCompact(account.published_count)}</p>
                </div>
                <div className="px-2 py-2">
                  <p className="text-[9px] text-faint">Views</p>
                  <p className="mt-0.5 font-mono text-xs text-ink" title={account.total_views === null ? "Sem métricas disponíveis" : undefined}>
                    {account.total_views === null ? "—" : formatCompact(account.total_views)}
                  </p>
                </div>
              </div>

              <div className="mt-2.5 flex items-center justify-between text-[9.5px] text-faint">
                <span className="flex items-center gap-1">
                  <Send className="size-2.5" />
                  {account.last_published_at ? `Última ${formatLastSeen(account.last_published_at)}` : "Sem publicações"}
                </span>
                <span className="flex items-center gap-1">
                  {account.status === "connected" ? (
                    <>
                      <ShieldCheck className="size-2.5 text-success/70" />
                      Autorizada
                    </>
                  ) : (
                    <>
                      <CircleAlert className="size-2.5 text-warning/80" />
                      Ação necessária
                    </>
                  )}
                </span>
              </div>
              {account.scheduled_count > 0 ? (
                <div className="mt-2 flex items-center gap-1.5 rounded-md bg-accent/[0.06] px-2 py-1 text-[9.5px] text-accent-strong">
                  <Send className="size-2.5" /> {account.scheduled_count} agendada(s)
                </div>
              ) : null}
            </article>
          ))}
        </div>
      )}

      {selectedAccounts.length > 0 ? (
        <div className="fixed inset-x-0 bottom-4 z-40 flex justify-center px-4">
          <div className="flex w-full max-w-2xl flex-col gap-2 rounded-xl border border-line-strong bg-overlay/95 p-2.5 shadow-[0_20px_60px_-15px_rgba(0,0,0,0.9)] backdrop-blur-xl sm:flex-row sm:items-center sm:gap-3">
            <span className="px-1 text-xs text-muted">
              <strong className="text-ink">{selectedAccounts.length}</strong> conta(s) selecionada(s)
            </span>
            <div className="flex flex-1 items-center justify-end gap-2">
              <button type="button" onClick={() => setSelected(new Set())} className="text-[10.5px] text-faint hover:text-muted">
                Limpar
              </button>
              <Link href={`/publish?accounts=${selectedAccounts.map((a) => a.id).join(",")}`}>
                <Button variant="primary" size="sm">
                  <Send className="size-3.5" />
                  Publicar com selecionadas
                </Button>
              </Link>
            </div>
          </div>
        </div>
      ) : null}

      <ConnectModal
        open={connectOpen}
        onClose={() => setConnectOpen(false)}
        configured={isConfigured}
        status={metaStatus}
        onConnect={startOAuth}
        connecting={connecting}
      />

      <AccountDetail
        account={detail}
        onClose={() => setDetailId(null)}
        onSync={(account) => syncAccount(account)}
        onDisconnect={(id) => setDisconnectId(id)}
        onReconnect={() => setConnectOpen(true)}
        busy={busyId === detail?.id}
      />

      <ConfirmDialog
        open={!!disconnectTarget}
        onClose={() => setDisconnectId(null)}
        onConfirm={disconnect}
        loading={busyId === disconnectTarget?.id}
        title={`Desconectar @${disconnectTarget?.username || ""}?`}
        destructive
        confirmLabel="Desconectar"
        description={
          <div className="space-y-2">
            <p>O token de acesso será apagado do servidor e as publicações agendadas desta conta falharão.</p>
            <p>O histórico de publicações e métricas é preservado. Você pode reconectar a qualquer momento.</p>
          </div>
        }
      />
    </div>
  );
}

function ConnectModal({
  open,
  onClose,
  configured,
  status,
  onConnect,
  connecting,
}: {
  open: boolean;
  onClose: () => void;
  configured: boolean;
  status: MetaStatus | undefined;
  onConnect: () => void;
  connecting: boolean;
}) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Conectar conta do Instagram"
      description="Fluxo OAuth oficial da Meta. Nenhuma senha do Instagram é solicitada ou armazenada."
      size="md"
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>Cancelar</Button>
          {configured ? (
            <Button variant="primary" onClick={onConnect} loading={connecting}>
              <ExternalLink className="size-3.5" />
              Continuar com Facebook
            </Button>
          ) : (
            <Link href="/settings?tab=meta">
              <Button variant="primary">Configurar integração</Button>
            </Link>
          )}
        </div>
      }
    >
      <div className="space-y-4 px-5 py-4 sm:px-6">
        {!configured ? (
          <div className="rounded-lg border border-warning/20 bg-warning/[0.05] p-3 text-[11.5px] leading-relaxed text-warning">
            <p className="font-medium">Credenciais Meta ausentes</p>
            <p className="mt-1 text-warning/80">
              Defina <code className="font-mono">META_APP_ID</code> e <code className="font-mono">META_APP_SECRET</code> no arquivo{" "}
              <code className="font-mono">.env.local</code> e reinicie o servidor. As instruções completas estão em Configurações → Meta.
            </p>
            {status?.meta.missing?.length ? (
              <p className="mt-1.5 font-mono text-[10px]">Faltando: {status.meta.missing.join(", ")}</p>
            ) : null}
          </div>
        ) : (
          <div className="rounded-lg border border-line bg-[#090b0f] p-3">
            <p className="text-[10px] uppercase tracking-[0.12em] text-faint">Redirect URI registrada</p>
            <p className="mt-1 break-all font-mono text-[10.5px] text-muted">{status?.meta.redirectUri}</p>
          </div>
        )}
        <div>
          <p className="text-xs font-medium text-ink">Requisitos de elegibilidade</p>
          <ul className="mt-2 space-y-1.5">
            {(status?.meta.notes || [
              "Conta profissional (Business ou Creator) vinculada a uma Página do Facebook.",
              "Permissões de publicação e insights aprovadas no app da Meta.",
              "Vídeo publicamente acessível via HTTPS para a Meta baixar.",
            ]).map((note) => (
              <li key={note} className="flex items-start gap-2 text-[11px] leading-relaxed text-muted">
                <CheckCircle2 className="mt-0.5 size-3 shrink-0 text-success/80" />
                {note}
              </li>
            ))}
          </ul>
        </div>
        <div className="rounded-lg border border-line bg-white/[0.015] p-3 text-[10.5px] leading-relaxed text-faint">
          Ao continuar, você será redirecionado para o Facebook para autorizar o acesso. O Viral Hub recebe apenas as permissões listadas e
          criptografa os tokens no servidor.
        </div>
      </div>
    </Modal>
  );
}

function AccountDetail({
  account,
  onClose,
  onSync,
  onDisconnect,
  onReconnect,
  busy,
}: {
  account: AccountWithStats | null;
  onClose: () => void;
  onSync: (account: AccountWithStats) => void;
  onDisconnect: (id: string) => void;
  onReconnect: () => void;
  busy: boolean;
}) {
  const { data } = useSWR<{ publications: PublicationDetail[]; snapshots: { captured_at: string; followers_count: number | null }[] }>(
    account ? `/api/accounts/${account.id}` : null,
  );
  const growth = (data?.snapshots || [])
    .filter((s) => s.followers_count !== null)
    .sort((a, b) => a.captured_at.localeCompare(b.captured_at))
    .map((s) => ({ date: s.captured_at.slice(0, 10), followers: s.followers_count || 0 }));

  return (
    <Modal
      open={!!account}
      onClose={onClose}
      title={
        account ? (
          <span className="flex items-center gap-2">
            @{account.username} {account.is_demo ? <DemoBadge /> : null}
          </span>
        ) : (
          "Detalhes da conta"
        )
      }
      description={account ? `${TYPE_LABELS[account.account_type || ""] || account.account_type || "Conta"} · ID ${account.ig_user_id}` : undefined}
      size="lg"
      footer={
        account ? (
          <div className="flex flex-wrap justify-end gap-2">
            {account.is_demo ? (
              <span className="mr-auto self-center text-[10px] text-warning">Conta DEMO — sem conexão real com a Meta.</span>
            ) : (
              <>
                <Button variant="danger" size="sm" onClick={() => onDisconnect(account.id)}>
                  <Unplug className="size-3.5" /> Desconectar
                </Button>
                <Button variant="secondary" size="sm" onClick={onReconnect}>
                  <Link2 className="size-3.5" /> Reautorizar
                </Button>
                <Button variant="primary" size="sm" onClick={() => onSync(account)} loading={busy}>
                  <RefreshCw className="size-3.5" /> Sincronizar
                </Button>
              </>
            )}
          </div>
        ) : undefined
      }
    >
      {account ? (
        <div className="space-y-4 px-5 py-4 sm:px-6">
          <div className="flex items-center gap-3">
            <Avatar src={account.profile_picture_url} name={account.username} size="xl" isDemo={!!account.is_demo} />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-ink">{account.display_name || account.username}</p>
              <div className="mt-1 flex flex-wrap items-center gap-1.5">
                <AccountStatusBadge status={account.status} />
                <Badge tone="neutral">{account.published_count} publicadas</Badge>
                {account.scheduled_count > 0 ? <Badge tone="accent">{account.scheduled_count} agendadas</Badge> : null}
                {account.failed_count > 0 ? <Badge tone="danger">{account.failed_count} falhas</Badge> : null}
              </div>
            </div>
          </div>

          {account.last_error ? (
            <div className="rounded-lg border border-warning/20 bg-warning/[0.05] px-3 py-2 text-[11px] leading-relaxed text-warning">{account.last_error}</div>
          ) : null}

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {[
              { label: "Seguidores", value: formatCompact(account.followers_count) },
              { label: "Publicações", value: formatCompact(account.media_count) },
              { label: "Views totais", value: account.total_views === null ? "—" : formatCompact(account.total_views) },
              { label: "Última publicação", value: account.last_published_at ? relativeTime(account.last_published_at) : "—" },
            ].map((stat) => (
              <div key={stat.label} className="rounded-lg border border-line bg-[#090b0f] px-2.5 py-2">
                <p className="text-[9px] text-faint">{stat.label}</p>
                <p className="mt-0.5 font-mono text-xs text-ink">{stat.value}</p>
              </div>
            ))}
          </div>

          {growth.length > 1 ? (
            <div className="rounded-lg border border-line bg-[#090b0f] p-2">
              <div className="flex items-center justify-between px-2 pt-1">
                <p className="text-[10px] text-muted">Evolução de seguidores</p>
                <Badge tone={account.is_demo ? "demo" : "success"}>{account.is_demo ? "DEMO" : "API"}</Badge>
              </div>
              <GrowthChart data={growth} />
            </div>
          ) : null}

          {!account.is_demo ? (
            <div className="grid gap-2 text-[10.5px] sm:grid-cols-2">
              <div className="rounded-lg border border-line bg-[#090b0f] p-3">
                <p className="text-faint">Autorização</p>
                <p className="mt-1 text-ink">
                  {account.token_expires_at
                    ? `Token expira em ${relativeTime(account.token_expires_at)}`
                    : "Token de Página de longa duração"}
                </p>
                <p className="mt-1 text-[9.5px] text-faint">Conectada {formatDateTime(account.connected_at)}</p>
              </div>
              <div className="rounded-lg border border-line bg-[#090b0f] p-3">
                <p className="text-faint">Permissões concedidas</p>
                <div className="mt-1 flex flex-wrap gap-1">
                  {(account.scopes || "").split(",").filter(Boolean).slice(0, 6).map((scope) => (
                    <span key={scope} className="rounded border border-line bg-white/[0.02] px-1 py-0.5 font-mono text-[8.5px] text-faint">
                      {scope}
                    </span>
                  ))}
                  {!account.scopes ? <span className="text-faint">Não informadas</span> : null}
                </div>
              </div>
            </div>
          ) : null}

          <div>
            <SectionHeading title="Publicações recentes" hint={data ? `${data.publications.length}` : undefined} />
            <div className="mt-2 divide-y divide-line/60 rounded-lg border border-line bg-[#090b0f]">
              {!data ? (
                <div className="space-y-2 p-3">
                  <Skeleton className="h-8" />
                  <Skeleton className="h-8" />
                </div>
              ) : data.publications.length === 0 ? (
                <p className="px-3 py-6 text-center text-[11px] text-faint">Nenhuma publicação para esta conta.</p>
              ) : (
                data.publications.slice(0, 8).map((pub) => (
                  <div key={pub.id} className="flex items-center gap-2.5 px-3 py-2">
                    <span className="flex size-7 shrink-0 items-center justify-center overflow-hidden rounded border border-line">
                      {pub.video_thumb_key ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={`/api/media/thumb/${pub.video_id}`} alt="" className="size-full object-cover" />
                      ) : (
                        <Eye className="size-3 text-faint" />
                      )}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[10.5px] text-ink">{pub.video_title}</p>
                      <p className="text-[9px] text-faint">{formatDateTime(pub.scheduled_at)}</p>
                    </div>
                    <PublicationStatusBadge status={pub.status} />
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      ) : null}
    </Modal>
  );
}
