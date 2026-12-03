"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import useSWR from "swr";
import {
  AlertTriangle,
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  ExternalLink,
  History,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  ShieldAlert,
  Video,
} from "lucide-react";
import type { AccountWithStats, PublicationDetail } from "@/lib/types";
import {
  Badge,
  CopyButton,
  DemoBadge,
  EmptyState,
  PageHeader,
  PublicationStatusBadge,
  Skeleton,
  Tabs,
} from "@/components/ui/primitives";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/form";
import { ConfirmDialog, Modal } from "@/components/ui/modal";
import { apiFetch, ApiError } from "@/lib/client-api";
import { useToast } from "@/components/providers/toast";
import {
  addDaysKey,
  dayEndUtc,
  dayStartUtc,
  formatDateTime,
  formatFull,
  fromZonedInputValue,
  toZonedInputValue,
  todayKey,
} from "@/lib/time";
import { relativeTime } from "@/lib/format";
import { cn } from "@/lib/utils";

interface PublicationsResponse {
  items: PublicationDetail[];
  total: number;
  page: number;
  pages: number;
}

interface AccountsResponse {
  accounts: AccountWithStats[];
}

interface QueueStatus {
  worker: { online: boolean; lastSeenAt: string | null };
  byStatus: Record<string, number>;
}

interface EventEntry {
  id: string;
  level: string;
  message: string;
  created_at: string;
  meta_json: string | null;
}

interface DetailResponse {
  publication: PublicationDetail;
  events: EventEntry[];
}

type Period = "all" | "7d" | "30d";

const STATUS_TABS: { value: string; label: string }[] = [
  { value: "all", label: "Todos" },
  { value: "scheduled", label: "Agendadas" },
  { value: "queued", label: "Na fila" },
  { value: "processing", label: "Processando" },
  { value: "published", label: "Publicadas" },
  { value: "failed", label: "Falhas" },
  { value: "canceled", label: "Canceladas" },
];

export function HistoryView() {
  const searchParams = useSearchParams();
  const initialStatus = searchParams.get("status") || "all";
  const [statusFilter, setStatusFilter] = useState(STATUS_TABS.some((tab) => tab.value === initialStatus) ? initialStatus : "all");
  const [accountFilter, setAccountFilter] = useState("all");
  const [period, setPeriod] = useState<Period>("all");
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [page, setPage] = useState(1);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [focusInitialized, setFocusInitialized] = useState(false);
  const { toast } = useToast();

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search.trim()), 350);
    return () => clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    if (focusInitialized) return;
    const focus = searchParams.get("focus");
    if (focus) setDetailId(focus);
    setFocusInitialized(true);
  }, [searchParams, focusInitialized]);

  const { from, to } = useMemo(() => {
    if (period === "7d") return { from: dayStartUtc(addDaysKey(todayKey(), -6)), to: dayEndUtc(todayKey()) };
    if (period === "30d") return { from: dayStartUtc(addDaysKey(todayKey(), -29)), to: dayEndUtc(todayKey()) };
    return { from: "", to: "" };
  }, [period]);

  const queryKey = useMemo(() => {
    const params = new URLSearchParams();
    if (statusFilter !== "all") params.set("status", statusFilter);
    if (accountFilter !== "all") params.set("account", accountFilter);
    if (from) params.set("from", from);
    if (to) params.set("to", to);
    if (debouncedSearch) params.set("q", debouncedSearch);
    params.set("page", String(page));
    params.set("limit", "25");
    return `/api/publications?${params.toString()}`;
  }, [statusFilter, accountFilter, from, to, debouncedSearch, page]);

  const { data, error, isLoading, isValidating, mutate } = useSWR<PublicationsResponse>(queryKey, { refreshInterval: 60000 });
  const { data: accountData } = useSWR<AccountsResponse>("/api/accounts");
  const { data: queue, mutate: mutateQueue } = useSWR<QueueStatus>("/api/queue/status", { refreshInterval: 20000 });

  const items = data?.items || [];
  const accounts = accountData?.accounts || [];
  const counts = queue?.byStatus || {};
  const totalCount = Object.values(counts).reduce((acc, value) => acc + value, 0);
  const workerOffline = queue ? !queue.worker.online : false;

  function changeStatus(value: string) {
    setStatusFilter(value);
    setPage(1);
  }

  function changeAccount(value: string) {
    setAccountFilter(value);
    setPage(1);
  }

  function changePeriod(value: Period) {
    setPeriod(value);
    setPage(1);
  }

  function refreshAll() {
    mutate();
    mutateQueue();
  }

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Auditoria"
        title="Histórico de publicações"
        description="Cada envio, tentativa e erro fica registrado. Reenvie, reagende ou cancele com segurança — nada é marcado como publicado sem a confirmação da Meta."
        actions={
          <>
            <Button variant="secondary" size="sm" onClick={refreshAll} loading={isValidating}>
              <RefreshCw className="size-3.5" />
              Atualizar
            </Button>
            <Link href="/publish" className="inline-flex">
              <Button variant="primary" size="sm">
                <Send className="size-3.5" />
                Publicar
              </Button>
            </Link>
          </>
        }
      />

      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-6">
        {[
          { label: "Total", value: totalCount, tone: "text-ink" },
          { label: "Agendadas", value: counts.scheduled || 0, tone: "text-info" },
          { label: "Na fila", value: counts.queued || 0, tone: "text-accent-strong" },
          { label: "Publicadas", value: counts.published || 0, tone: "text-success" },
          { label: "Falhas", value: counts.failed || 0, tone: "text-danger" },
          { label: "Processando", value: counts.processing || 0, tone: "text-warning" },
        ].map((stat) => (
          <div key={stat.label} className="card px-3 py-2.5">
            <p className="text-[9px] text-faint">{stat.label}</p>
            <p className={cn("mt-0.5 font-mono text-base", stat.tone)}>{stat.value}</p>
          </div>
        ))}
      </div>

      {workerOffline ? (
        <div className="flex items-start gap-2 rounded-lg border border-warning/20 bg-warning/[0.045] px-3 py-2.5 text-[10.5px] text-warning">
          <ShieldAlert className="mt-0.5 size-3.5 shrink-0" />
          <p className="leading-relaxed">
            A automação está pausada. Itens agendados não serão processados até iniciar o worker (<code className="rounded bg-black/30 px-1 font-mono text-[10px]">npm run worker</code>).{" "}
            <Link href="/settings?tab=geral" className="underline underline-offset-2">Ver instruções</Link>.
          </p>
        </div>
      ) : null}

      <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[200px] flex-1 sm:w-56 sm:flex-none">
            <Search className="absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-faint" />
            <Input
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setPage(1);
              }}
              placeholder="Buscar legenda, vídeo ou @conta"
              className="h-8.5 pl-8 text-xs"
            />
          </div>
          <Select
            value={accountFilter}
            onChange={(event) => changeAccount(event.target.value)}
            className="h-8.5 w-auto min-w-[150px] text-xs"
          >
            <option value="all">Todas as contas</option>
            {accounts.map((account) => (
              <option key={account.id} value={account.id}>
                @{account.username}
              </option>
            ))}
          </Select>
          <Select value={period} onChange={(event) => changePeriod(event.target.value as Period)} className="h-8.5 w-auto min-w-[130px] text-xs">
            <option value="all">Todo o período</option>
            <option value="7d">Últimos 7 dias</option>
            <option value="30d">Últimos 30 dias</option>
          </Select>
        </div>
        <Tabs
          value={statusFilter}
          onChange={changeStatus}
          options={STATUS_TABS.map((tab) => ({
            value: tab.value,
            label: tab.label,
            count: tab.value === "all" ? totalCount : counts[tab.value] || 0,
          }))}
        />
      </div>

      {error ? (
        <div className="card">
          <EmptyState icon={AlertTriangle} title="Não foi possível carregar o histórico" description={error.message} />
        </div>
      ) : isLoading ? (
        <div className="card space-y-2 p-4">
          {Array.from({ length: 8 }).map((_, index) => (
            <Skeleton key={index} className="h-14 rounded-lg" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="card">
          <EmptyState
            icon={History}
            title={statusFilter === "failed" ? "Nenhuma falha encontrada" : "Nenhuma publicação encontrada"}
            description={
              statusFilter === "failed"
                ? "Ótimo sinal: não há erros no período ou filtro selecionado."
                : "Ajuste os filtros ou crie sua primeira publicação."
            }
            action={
              <div className="flex flex-wrap justify-center gap-2">
                <Link href="/publish" className="inline-flex">
                  <Button variant="primary" size="sm"><Send className="size-3.5" /> Publicar vídeo</Button>
                </Link>
                <Link href="/calendar" className="inline-flex">
                  <Button variant="outline" size="sm"><CalendarClock className="size-3.5" /> Ver calendário</Button>
                </Link>
              </div>
            }
          />
        </div>
      ) : (
        <>
          <div className="card overflow-hidden">
            <div className="hidden grid-cols-[minmax(220px,1.6fr)_minmax(130px,0.8fr)_150px_120px_100px] gap-3 border-b border-line bg-[#090b0f] px-4 py-2.5 text-[9.5px] font-medium uppercase tracking-[0.1em] text-faint lg:grid">
              <span>Vídeo / legenda</span>
              <span>Conta</span>
              <span>Agendamento</span>
              <span>Status</span>
              <span className="text-right">Ações</span>
            </div>
            <div className="divide-y divide-line/70">
              {items.map((item) => (
                <div
                  key={item.id}
                  className="table-row-hover grid cursor-pointer grid-cols-[1fr_auto] items-center gap-3 px-4 py-3 lg:grid-cols-[minmax(220px,1.6fr)_minmax(130px,0.8fr)_150px_120px_100px]"
                  onClick={() => setDetailId(item.id)}
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-md border border-line bg-[#090b0f]">
                      {item.video_thumb_key ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={`/api/media/thumb/${item.video_id}`} alt="" loading="lazy" className="size-full object-cover" />
                      ) : (
                        <Video className="size-4 text-faint" />
                      )}
                    </span>
                    <span className="min-w-0">
                      <span className="flex items-center gap-1.5">
                        <span className="truncate text-[11.5px] font-medium text-ink">{item.video_title}</span>
                        {item.is_demo ? <DemoBadge compact /> : null}
                      </span>
                      <span className="mt-0.5 block truncate text-[10px] text-faint">
                        {item.last_error ? (
                          <span className="text-danger/80">{item.last_error}</span>
                        ) : (
                          item.caption || "Sem legenda"
                        )}
                      </span>
                    </span>
                  </div>
                  <div className="hidden min-w-0 sm:block">
                    <p className="truncate text-[11px] text-muted">@{item.account_username}</p>
                    <p className="truncate text-[9.5px] text-faint">
                      {item.published_at ? `Publicada ${relativeTime(item.published_at)}` : `Criada ${relativeTime(item.created_at)}`}
                    </p>
                  </div>
                  <div className="hidden lg:block">
                    <p className="text-[10.5px] text-muted">{formatDateTime(item.scheduled_at)}</p>
                    {item.attempts > 0 ? <p className="font-mono text-[9px] text-faint">{item.attempts} tentativa(s)</p> : null}
                  </div>
                  <div className="flex justify-end lg:justify-start">
                    <PublicationStatusBadge status={item.status} />
                  </div>
                  <div className="hidden items-center justify-end gap-1 lg:flex" onClick={(event) => event.stopPropagation()}>
                    {item.permalink ? (
                      <a
                        href={item.permalink}
                        target="_blank"
                        rel="noreferrer"
                        className="rounded-md p-1.5 text-faint transition hover:bg-white/5 hover:text-accent-strong"
                        aria-label="Abrir no Instagram"
                      >
                        <ExternalLink className="size-3.5" />
                      </a>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => setDetailId(item.id)}
                      className="rounded-md border border-line px-2 py-1 text-[10px] text-muted transition hover:border-line-strong hover:text-ink"
                    >
                      Detalhes
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-[10.5px] text-faint">
            <span>
              Página <span className="font-mono text-muted">{data?.page || 1}</span> de{" "}
              <span className="font-mono text-muted">{data?.pages || 1}</span> · {data?.total || 0} resultado(s)
            </span>
            <div className="flex items-center gap-1.5">
              <Button variant="outline" size="xs" disabled={(data?.page || 1) <= 1} onClick={() => setPage((value) => Math.max(1, value - 1))}>
                <ChevronLeft className="size-3" /> Anterior
              </Button>
              <Button
                variant="outline"
                size="xs"
                disabled={(data?.page || 1) >= (data?.pages || 1)}
                onClick={() => setPage((value) => value + 1)}
              >
                Próxima <ChevronRight className="size-3" />
              </Button>
            </div>
          </div>
        </>
      )}

      {detailId ? (
        <PublicationDetailModal
          key={detailId}
          id={detailId}
          onClose={() => setDetailId(null)}
          onChanged={refreshAll}
        />
      ) : null}
    </div>
  );
}

/* ─── Detalhe técnico ───────────────────────────────────────────────────── */

function PublicationDetailModal({
  id,
  onClose,
  onChanged,
}: {
  id: string;
  onClose: () => void;
  onChanged: () => void;
}) {
  const { data, error, mutate } = useSWR<DetailResponse>(`/api/publications/${id}`);
  const [scheduleValue, setScheduleValue] = useState("");
  const [scheduleInitialized, setScheduleInitialized] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<"requeue" | "cancel" | null>(null);
  const [forceVisible, setForceVisible] = useState(false);
  const { toast } = useToast();
  const publication = data?.publication;

  useEffect(() => {
    if (publication && !scheduleInitialized) {
      setScheduleValue(toZonedInputValue(publication.scheduled_at));
      setScheduleInitialized(true);
    }
  }, [publication, scheduleInitialized]);

  async function runAction(action: "retry" | "requeue" | "cancel") {
    if (!publication) return;
    setBusy(action);
    try {
      if (action === "cancel") {
        await apiFetch(`/api/publications/${publication.id}/cancel`, { method: "POST" });
        toast({ title: "Publicação cancelada", variant: "success" });
      } else {
        await apiFetch(`/api/publications/${publication.id}/retry`, {
          method: "POST",
          body: JSON.stringify({ mode: action }),
        });
        toast({
          title: action === "retry" ? "Nova tentativa solicitada" : "Publicação reenfileirada",
          description: "O worker processará o item conforme os limites da conta.",
          variant: "success",
        });
      }
      setConfirmAction(null);
      setForceVisible(false);
      mutate();
      onChanged();
    } catch (err) {
      if (err instanceof ApiError && err.code === "requires_review") {
        setForceVisible(true);
        toast({ title: "Confirmação necessária", description: err.message, variant: "warning" });
      } else {
        toast({ title: "Não foi possível concluir", description: err instanceof Error ? err.message : undefined, variant: "error" });
      }
    } finally {
      setBusy(null);
    }
  }

  async function saveSchedule() {
    if (!publication || !scheduleValue) return;
    setBusy("schedule");
    try {
      await apiFetch(`/api/publications/${publication.id}`, {
        method: "PATCH",
        body: JSON.stringify({ scheduledAt: fromZonedInputValue(scheduleValue) }),
      });
      toast({ title: "Horário atualizado", variant: "success" });
      mutate();
      onChanged();
    } catch (err) {
      toast({ title: "Não foi possível reagendar", description: err instanceof Error ? err.message : undefined, variant: "error" });
    } finally {
      setBusy(null);
    }
  }

  const canEditSchedule = publication && !["published", "processing"].includes(publication.status);
  const canCancel = publication && !["published", "processing", "canceled"].includes(publication.status);
  const canRetry = publication && ["failed", "canceled", "scheduled", "queued"].includes(publication.status);
  const requiresReview = !!publication?.requires_review;

  return (
    <>
      <Modal
        open
        onClose={onClose}
        title={publication?.video_title || "Detalhes da publicação"}
        description={publication ? `@${publication.account_username} · ${formatFull(publication.scheduled_at)}` : undefined}
        size="xl"
      >
        {error ? (
          <EmptyState icon={CircleAlert} title="Não foi possível carregar o detalhe" description={error.message} />
        ) : !publication ? (
          <div className="space-y-2 p-5">
            <Skeleton className="h-8 w-1/2" />
            <Skeleton className="h-32" />
          </div>
        ) : (
          <div className="grid gap-4 p-5 lg:grid-cols-[180px_1fr] lg:p-6">
            <div className="space-y-3">
              <div className="overflow-hidden rounded-lg border border-line bg-black">
                {publication.video_thumb_key ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={`/api/media/thumb/${publication.video_id}`} alt="" className="aspect-[9/16] w-full object-cover" />
                ) : (
                  <div className="flex aspect-[9/16] items-center justify-center"><Video className="size-8 text-faint" /></div>
                )}
              </div>
              <div className="flex flex-wrap gap-1.5">
                <PublicationStatusBadge status={publication.status} />
                {publication.is_demo ? <DemoBadge /> : null}
                {publication.requires_review ? <Badge tone="warning">Revisão necessária</Badge> : null}
              </div>
              {publication.permalink ? (
                <a href={publication.permalink} target="_blank" rel="noreferrer" className="flex items-center justify-center gap-1.5 rounded-lg border border-line py-1.5 text-[10.5px] text-accent-strong transition hover:border-line-strong">
                  <ExternalLink className="size-3" /> Ver no Instagram
                </a>
              ) : null}
            </div>

            <div className="space-y-4">
              {requiresReview ? (
                <div className="rounded-lg border border-warning/25 bg-warning/[0.055] p-3">
                  <p className="flex items-center gap-1.5 text-[11px] font-medium text-warning"><ShieldAlert className="size-3.5" /> Verifique antes de reenviar</p>
                  <p className="mt-1 text-[10.5px] leading-relaxed text-warning/85">
                    A tentativa anterior pode ter sido concluída na Meta sem confirmação local. Confira o perfil do Instagram antes de forçar um novo envio para evitar duplicidade.
                  </p>
                </div>
              ) : null}

              <div className="rounded-lg border border-line bg-[#090b0f] p-3">
                <p className="text-[10px] uppercase tracking-wide text-faint">Legenda</p>
                <p className="mt-1 whitespace-pre-line text-xs leading-relaxed text-muted">{publication.caption || "Sem legenda."}</p>
                {publication.hashtags ? <p className="mt-2 text-[11px] text-accent-strong">{publication.hashtags}</p> : null}
              </div>

              <div className="grid gap-2 sm:grid-cols-2">
                <div className="rounded-lg border border-line p-3">
                  <p className="text-[9.5px] text-faint">Agendada para</p>
                  <p className="mt-0.5 text-[11px] text-ink">{formatFull(publication.scheduled_at)}</p>
                </div>
                <div className="rounded-lg border border-line p-3">
                  <p className="text-[9.5px] text-faint">Publicada em</p>
                  <p className="mt-0.5 text-[11px] text-ink">{publication.published_at ? formatFull(publication.published_at) : "—"}</p>
                </div>
                <div className="rounded-lg border border-line p-3">
                  <p className="text-[9.5px] text-faint">Tentativas</p>
                  <p className="mt-0.5 font-mono text-[11px] text-ink">{publication.attempts} / {publication.max_attempts}</p>
                </div>
                <div className="rounded-lg border border-line p-3">
                  <p className="text-[9.5px] text-faint">Próxima tentativa</p>
                  <p className="mt-0.5 text-[11px] text-ink">{publication.next_attempt_at ? formatFull(publication.next_attempt_at) : "—"}</p>
                </div>
              </div>

              {publication.last_error ? (
                <div className="rounded-lg border border-danger/20 bg-danger/[0.05] p-3">
                  <p className="flex items-center gap-1.5 text-[10px] font-medium text-danger"><CircleAlert className="size-3.5" /> Último erro {publication.error_code ? <code className="rounded bg-black/30 px-1 font-mono text-[9px]">{publication.error_code}</code> : null}</p>
                  <p className="mt-1 whitespace-pre-line text-[11px] leading-relaxed text-danger/85">{publication.last_error}</p>
                </div>
              ) : null}

              <div className="rounded-lg border border-line bg-[#090b0f] p-3">
                <p className="mb-2 text-[10px] uppercase tracking-wide text-faint">Técnico</p>
                <dl className="grid grid-cols-[110px_1fr] gap-y-1.5 text-[10.5px]">
                  <dt className="text-faint">Container ID</dt>
                  <dd className="flex min-w-0 items-center gap-1.5 text-muted">
                    {publication.container_id ? (
                      <>
                        <span className="truncate font-mono">{publication.container_id}</span>
                        <CopyButton value={publication.container_id} label="" />
                      </>
                    ) : "—"}
                  </dd>
                  <dt className="text-faint">Media ID</dt>
                  <dd className="flex min-w-0 items-center gap-1.5 text-muted">
                    {publication.remote_media_id ? (
                      <>
                        <span className="truncate font-mono">{publication.remote_media_id}</span>
                        <CopyButton value={publication.remote_media_id} label="" />
                      </>
                    ) : "—"}
                  </dd>
                  <dt className="text-faint">Idempotência</dt>
                  <dd className="truncate font-mono text-muted" title={publication.idempotency_key}>{publication.idempotency_key}</dd>
                  <dt className="text-faint">Criada em</dt>
                  <dd className="text-muted">{formatFull(publication.created_at)}</dd>
                  <dt className="text-faint">Atualizada em</dt>
                  <dd className="text-muted">{formatFull(publication.updated_at)}</dd>
                  <dt className="text-faint">Fuso</dt>
                  <dd className="text-muted">{publication.timezone}</dd>
                </dl>
              </div>

              {canEditSchedule ? (
                <div className="rounded-lg border border-line bg-[#090b0f] p-3">
                  <Field label="Reagendar" hint="horário de Brasília">
                    <div className="flex flex-col gap-2 sm:flex-row">
                      <Input
                        type="datetime-local"
                        value={scheduleValue}
                        onChange={(event) => setScheduleValue(event.target.value)}
                        className="h-9 flex-1 text-xs"
                      />
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={saveSchedule}
                        loading={busy === "schedule"}
                        disabled={!scheduleValue || scheduleValue === toZonedInputValue(publication.scheduled_at)}
                      >
                        Salvar horário
                      </Button>
                    </div>
                  </Field>
                </div>
              ) : null}

              <div className="flex flex-wrap gap-2">
                {publication.status === "failed" || forceVisible ? (
                  <Button variant="primary" size="sm" onClick={() => runAction("retry")} loading={busy === "retry"} disabled={forceVisible || requiresReview}>
                    <RotateCcw className="size-3.5" /> Tentar novamente
                  </Button>
                ) : null}
                {canRetry ? (
                  <Button variant="secondary" size="sm" onClick={() => setConfirmAction("requeue")} disabled={busy !== null}>
                    <RefreshCw className="size-3.5" /> Reenfileirar agora
                  </Button>
                ) : null}
                {canCancel ? (
                  <Button variant="danger" size="sm" onClick={() => setConfirmAction("cancel")} disabled={busy !== null}>
                    Cancelar publicação
                  </Button>
                ) : null}
                <Link href={`/calendar`} className="inline-flex">
                  <Button variant="ghost" size="sm"><CalendarClock className="size-3.5" /> Calendário</Button>
                </Link>
              </div>
              {requiresReview || forceVisible ? (
                <button
                  type="button"
                  onClick={() => setConfirmAction("requeue")}
                  className="text-[10px] text-warning underline underline-offset-2 hover:text-warning/80"
                >
                  Já conferi na Meta — forçar reenvio mesmo assim
                </button>
              ) : null}
            </div>
          </div>
        )}

        {publication ? (
          <div className="border-t border-line bg-[#090b0f] px-5 py-4 sm:px-6">
            <p className="mb-3 flex items-center gap-1.5 text-[11px] font-medium text-ink"><History className="size-3.5 text-faint" /> Linha do tempo</p>
            {data?.events.length ? (
              <div className="space-y-3">
                {data.events.map((event) => (
                  <div key={event.id} className="flex gap-2.5">
                    <span
                      className={cn(
                        "mt-1.5 size-1.5 shrink-0 rounded-full",
                        event.level === "error" ? "bg-danger" : event.level === "warn" ? "bg-warning" : "bg-info",
                      )}
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-[10.5px] leading-relaxed text-muted">{event.message}</p>
                      <p className="mt-0.5 font-mono text-[9px] text-faint">{formatDateTime(event.created_at)} · {relativeTime(event.created_at)}</p>
                      {event.meta_json ? (
                        <details className="mt-1">
                          <summary className="cursor-pointer text-[9px] text-faint hover:text-muted">Detalhes técnicos</summary>
                          <pre className="mt-1 max-h-40 overflow-auto rounded border border-line bg-black/40 p-2 font-mono text-[9px] leading-relaxed text-faint">
                            {formatJson(event.meta_json)}
                          </pre>
                        </details>
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-[10.5px] text-faint">Nenhum evento registrado para esta publicação.</p>
            )}
          </div>
        ) : null}
      </Modal>

      <ConfirmDialog
        open={confirmAction !== null}
        onClose={() => setConfirmAction(null)}
        onConfirm={() => confirmAction && runAction(confirmAction)}
        loading={busy !== null}
        destructive={confirmAction === "cancel" || requiresReview}
        title={confirmAction === "cancel" ? "Cancelar publicação?" : requiresReview ? "Forçar reenvio?" : "Reenfileirar agora?"}
        description={
          confirmAction === "cancel"
            ? "A publicação será marcada como cancelada e não será enviada à Meta. Esta ação preserva o histórico."
            : requiresReview
              ? "Confirme que você verificou o perfil do Instagram. Se a mídia já foi publicada pela Meta, forçar o reenvio pode criar uma duplicata."
              : "A publicação será colocada na fila imediatamente. O worker aplicará os limites e intervalos configurados antes de publicar."
        }
        confirmLabel={confirmAction === "cancel" ? "Cancelar publicação" : requiresReview ? "Forçar reenvio" : "Reenfileirar"}
      />
    </>
  );
}

function formatJson(value: string): string {
  try {
    return JSON.stringify(JSON.parse(value), null, 2);
  } catch {
    return value;
  }
}
