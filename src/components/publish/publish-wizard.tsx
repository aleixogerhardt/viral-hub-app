"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import useSWR from "swr";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronDown,
  CircleAlert,
  Clapperboard,
  Clock,
  ExternalLink,
  Film,
  Info,
  Lock,
  Plus,
  Search,
  Send,
  Sparkles,
  Users,
  Wand2,
  X,
} from "lucide-react";
import type { AccountWithStats, Category, UserSettings, VideoWithMeta } from "@/lib/types";
import { AccountStatusBadge, Avatar, Badge, DemoBadge, EmptyState, PageHeader, Skeleton, Tabs } from "@/components/ui/primitives";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, Input, Label, Select, Switch, Textarea } from "@/components/ui/form";
import { Modal } from "@/components/ui/modal";
import { apiFetch, ApiError } from "@/lib/client-api";
import { useToast } from "@/components/providers/toast";
import { formatCompact, formatDuration } from "@/lib/format";
import { formatDateTime, formatTime, fromZonedInputValue, toZonedInputValue, todayKey } from "@/lib/time";
import { cn } from "@/lib/utils";
import { PhonePreview } from "./phone-preview";

interface VideosResponse {
  items: VideoWithMeta[];
}
interface AccountsResponse {
  accounts: AccountWithStats[];
  demoActive: boolean;
  metaConfigured: boolean;
  settings?: UserSettings;
}
interface CategoriesResponse {
  categories: (Category & { video_count: number })[];
}
interface QueueStatus {
  worker: { online: boolean };
  byStatus: Record<string, number>;
}

interface PreflightIssue {
  severity: "error" | "warning";
  code: string;
  message: string;
}
interface PreflightResult {
  ok: boolean;
  errors: PreflightIssue[];
  warnings: PreflightIssue[];
  summary: { items: number; videos: number; accounts: number; demoAccounts: number; realAccounts: number };
  perAccount: { accountId: string; username: string; items: number; limit: number; published24h: number }[];
  config: { metaConfigured: boolean; publicMedia: string; publicMediaReady: boolean };
}

interface ComposerItem {
  videoId: string;
  accountId: string;
  caption: string;
  hashtags: string;
  scheduledAt: string;
}

type Mode = "all" | "round";
type ScheduleMode = "now" | "scheduled" | "spread";

interface Override {
  enabled: boolean;
  caption: string;
  hashtags: string;
  scheduledAt: string;
}

const STEPS = [
  { n: 1, label: "Vídeos", hint: "Escolha o conteúdo" },
  { n: 2, label: "Contas", hint: "Defina o destino" },
  { n: 3, label: "Compor", hint: "Revise e publique" },
];

function nextQuarterHour(): string {
  const date = new Date(Date.now() + 60 * 60_000);
  date.setMinutes(Math.ceil(date.getMinutes() / 15) * 15, 0, 0);
  return toZonedInputValue(date.toISOString());
}

export function PublishWizard() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { toast } = useToast();
  const { data: videoData, isLoading: videosLoading } = useSWR<VideosResponse>("/api/videos?limit=300");
  const { data: accountData, isLoading: accountsLoading } = useSWR<AccountsResponse>("/api/accounts");
  const { data: categoryData } = useSWR<CategoriesResponse>("/api/categories");
  const { data: queueStatus } = useSWR<QueueStatus>("/api/queue/status", { refreshInterval: 30000 });

  const [step, setStep] = useState(1);
  const [videoIds, setVideoIds] = useState<Set<string>>(new Set());
  const [accountIds, setAccountIds] = useState<Set<string>>(new Set());
  const [videoSearch, setVideoSearch] = useState("");
  const [videoCategory, setVideoCategory] = useState("all");
  const [mode, setMode] = useState<Mode>("all");
  const [scheduleMode, setScheduleMode] = useState<ScheduleMode>("spread");
  const [startAt, setStartAt] = useState("");
  const [intervalMinutes, setIntervalMinutes] = useState(30);
  const [caption, setCaption] = useState("");
  const [hashtags, setHashtags] = useState("");
  const [overrides, setOverrides] = useState<Record<string, Override>>({});
  const [preflight, setPreflight] = useState<PreflightResult | null>(null);
  const [preflightLoading, setPreflightLoading] = useState(false);
  const [preflightError, setPreflightError] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [demoConfirmed, setDemoConfirmed] = useState(false);
  const [creating, setCreating] = useState(false);
  const [success, setSuccess] = useState<{ ids: string[]; demoCount: number } | null>(null);
  const [openOverrideId, setOpenOverrideId] = useState<string | null>(null);
  const preselected = useRef(false);
  const defaultsApplied = useRef(false);

  useEffect(() => {
    setStartAt(nextQuarterHour());
    const draft = typeof window !== "undefined" ? window.localStorage.getItem("vh_draft_caption") : null;
    if (draft) {
      setCaption(draft);
      window.localStorage.removeItem("vh_draft_caption");
    }
    const draftTags = typeof window !== "undefined" ? window.localStorage.getItem("vh_draft_hashtags") : null;
    if (draftTags) {
      setHashtags(draftTags);
      window.localStorage.removeItem("vh_draft_hashtags");
    }
  }, []);

  useEffect(() => {
    if (defaultsApplied.current || !accountData) return;
    defaultsApplied.current = true;
    const saved = accountData.settings?.default_hashtags;
    if (saved) setHashtags((current) => current || saved);
  }, [accountData]);

  const videos = videoData?.items || [];
  const accounts = accountData?.accounts || [];
  const categories = categoryData?.categories || [];

  useEffect(() => {
    if (preselected.current || !videoData || !accountData) return;
    const v = searchParams.get("videos")?.split(",").filter(Boolean) || [];
    const a = searchParams.get("accounts")?.split(",").filter(Boolean) || [];
    if (v.length) setVideoIds(new Set(v.filter((id) => videos.some((video) => video.id === id))));
    if (a.length) setAccountIds(new Set(a.filter((id) => accounts.some((account) => account.id === id))));
    preselected.current = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [videoData, accountData]);

  const filteredVideos = useMemo(() => {
    let list = videos.filter((v) => v.status === "ready");
    if (videoSearch.trim()) {
      const q = videoSearch.toLowerCase();
      list = list.filter((v) => v.title.toLowerCase().includes(q));
    }
    if (videoCategory !== "all") list = list.filter((v) => v.category_id === videoCategory);
    return list;
  }, [videos, videoSearch, videoCategory]);

  const selectedVideos = videos.filter((v) => videoIds.has(v.id));
  const selectedAccounts = accounts.filter((a) => accountIds.has(a.id));
  const demoAccounts = selectedAccounts.filter((a) => a.is_demo === 1);

  const items = useMemo<ComposerItem[]>(() => {
    if (!selectedVideos.length || !selectedAccounts.length) return [];
    let pairs: { video: VideoWithMeta; account: AccountWithStats }[] = [];
    if (mode === "all") {
      for (const video of selectedVideos) for (const account of selectedAccounts) pairs.push({ video, account });
    } else {
      const count = Math.min(selectedVideos.length, selectedAccounts.length);
      for (let i = 0; i < count; i++) pairs.push({ video: selectedVideos[i], account: selectedAccounts[i] });
    }
    const now = Date.now();
    const baseStart = startAt ? new Date(fromZonedInputValue(startAt)).getTime() : now + 3600_000;
    const byAccount = new Map<string, typeof pairs>();
    for (const pair of pairs) {
      const arr = byAccount.get(pair.account.id) || [];
      arr.push(pair);
      byAccount.set(pair.account.id, arr);
    }
    const built: ComposerItem[] = [];
    selectedAccounts.forEach((account, accountIndex) => {
      const accountPairs = byAccount.get(account.id) || [];
      const override = overrides[account.id];
      const ownStart = override?.enabled && override.scheduledAt ? new Date(fromZonedInputValue(override.scheduledAt)).getTime() : baseStart;
      accountPairs.forEach(({ video }, index) => {
        let when: number;
        if (scheduleMode === "now") when = now + accountIndex * 30_000 + index * 60_000;
        else when = ownStart + index * Math.max(5, intervalMinutes) * 60_000;
        const rawCaption = override?.enabled ? override.caption : caption;
        const rawTags = override?.enabled ? override.hashtags : hashtags;
        built.push({
          videoId: video.id,
          accountId: account.id,
          caption: rawCaption.replaceAll("{{conta}}", `@${account.username}`).replaceAll("{{video}}", video.title),
          hashtags: rawTags,
          scheduledAt: new Date(when).toISOString(),
        });
      });
    });
    return built;
  }, [selectedVideos, selectedAccounts, mode, scheduleMode, startAt, intervalMinutes, caption, hashtags, overrides]);

  const itemSignature = useMemo(
    () => JSON.stringify(items.map((i) => [i.videoId, i.accountId, i.caption, i.hashtags, i.scheduledAt])),
    [items],
  );

  const runPreflight = useCallback(async () => {
    if (!items.length) {
      setPreflight(null);
      return;
    }
    setPreflightLoading(true);
    setPreflightError(null);
    try {
      const result = await apiFetch<PreflightResult>("/api/publications/preflight", {
        method: "POST",
        body: JSON.stringify({ items }),
      });
      setPreflight(result);
    } catch (error) {
      setPreflightError(error instanceof Error ? error.message : "Falha na pré-checagem.");
      setPreflight(null);
    } finally {
      setPreflightLoading(false);
    }
  }, [items]);

  useEffect(() => {
    if (step !== 3 || !items.length) return;
    const timer = setTimeout(() => {
      void runPreflight();
    }, 600);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, itemSignature]);

  const canContinue1 = videoIds.size > 0;
  const canContinue2 = accountIds.size > 0;
  const blockingErrors = preflight?.errors || [];
  const canConfirm = items.length > 0 && !preflightLoading && blockingErrors.length === 0 && (!demoAccounts.length || demoConfirmed);
  const workerOffline = queueStatus ? !queueStatus.worker.online : false;

  function toggleVideo(id: string) {
    setVideoIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleAccount(id: string) {
    setAccountIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function setOverride(id: string, patch: Partial<Override>) {
    setOverrides((prev) => {
      const account = accounts.find((a) => a.id === id);
      const current =
        prev[id] ||
        ({
          enabled: false,
          caption: caption.replaceAll("{{conta}}", `@${account?.username || ""}`),
          hashtags,
          scheduledAt: startAt || nextQuarterHour(),
        } satisfies Override);
      return { ...prev, [id]: { ...current, ...patch } };
    });
  }

  async function create() {
    if (!items.length) return;
    setCreating(true);
    try {
      const result = await apiFetch<{ ids: string[]; skipped: number; demoCount: number; preflight: PreflightResult }>("/api/publications", {
        method: "POST",
        body: JSON.stringify({ items }),
      });
      setConfirmOpen(false);
      setSuccess({ ids: result.ids, demoCount: result.demoCount });
    } catch (error) {
      if (error instanceof ApiError && error.details) {
        const details = error.details as PreflightResult;
        if (details.errors) setPreflight(details);
        toast({ title: "Revise os conflitos", description: details.errors?.map((e) => e.message).join(" · "), variant: "error" });
      } else {
        toast({ title: "Falha ao criar publicações", description: error instanceof Error ? error.message : undefined, variant: "error" });
      }
      setCreating(false);
    }
  }

  const scheduleLabel = scheduleMode === "now" ? "publicar agora" : "agendar";
  const totalByAccount = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of items) map.set(item.accountId, (map.get(item.accountId) || 0) + 1);
    return map;
  }, [items]);

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Central de publicações"
        title="Publicar vídeos"
        description="Selecione vídeos, contas e horários. Cada combinação vira uma publicação independente, com legenda e agendamento próprios."
        actions={
          <>
            <Link href="/library">
              <Button variant="ghost" size="sm"><Clapperboard className="size-3.5" /> Biblioteca</Button>
            </Link>
            <Link href="/calendar">
              <Button variant="secondary" size="sm"><CalendarClock className="size-3.5" /> Calendário</Button>
            </Link>
          </>
        }
      />

      <div className="card overflow-hidden">
        <div className="flex items-center gap-1 border-b border-line px-3 py-2.5 sm:px-5">
          {STEPS.map((s, index) => {
            const active = step === s.n;
            const done = step > s.n;
            return (
              <div key={s.n} className="flex flex-1 items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (s.n === 1) setStep(1);
                    if (s.n === 2 && canContinue1) setStep(2);
                    if (s.n === 3 && canContinue1 && canContinue2) setStep(3);
                  }}
                  className={cn(
                    "flex min-w-0 flex-1 items-center gap-2.5 rounded-lg px-2 py-1.5 text-left transition sm:px-2.5",
                    active ? "bg-white/[0.035]" : "hover:bg-white/[0.02]",
                  )}
                >
                  <span
                    className={cn(
                      "flex size-6 shrink-0 items-center justify-center rounded-full border font-mono text-[10px]",
                      active
                        ? "border-accent/40 bg-accent/15 text-accent-strong"
                        : done
                          ? "border-success/30 bg-success/10 text-success"
                          : "border-line bg-white/[0.02] text-faint",
                    )}
                  >
                    {done ? <Check className="size-3" /> : s.n}
                  </span>
                  <span className="min-w-0 hidden sm:block">
                    <span className={cn("block truncate text-[11.5px] font-medium", active ? "text-ink" : done ? "text-muted" : "text-faint")}>{s.label}</span>
                    <span className="block truncate text-[9.5px] text-faint">{s.hint}</span>
                  </span>
                  {index < STEPS.length - 1 ? <span className="ml-auto hidden h-px w-8 bg-line sm:block" /> : null}
                </button>
              </div>
            );
          })}
        </div>

        {step === 1 ? (
          <div className="p-4 sm:p-5">
            <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-sm font-medium text-ink">Escolha os vídeos</h2>
                <p className="mt-0.5 text-[11px] text-faint">Selecione um ou vários. {videoIds.size > 0 ? `${videoIds.size} selecionado(s).` : "Nenhum selecionado."}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-faint" />
                  <Input value={videoSearch} onChange={(e) => setVideoSearch(e.target.value)} placeholder="Buscar" className="h-8.5 w-40 pl-8 text-xs" />
                </div>
                <Select value={videoCategory} onChange={(e) => setVideoCategory(e.target.value)} className="h-8.5 w-auto text-xs">
                  <option value="all">Categorias</option>
                  {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </Select>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    const allSelected = filteredVideos.length > 0 && filteredVideos.every((v) => videoIds.has(v.id));
                    setVideoIds((prev) => {
                      const next = new Set(prev);
                      if (allSelected) filteredVideos.forEach((v) => next.delete(v.id));
                      else filteredVideos.forEach((v) => next.add(v.id));
                      return next;
                    });
                  }}
                >
                  {filteredVideos.length > 0 && filteredVideos.every((v) => videoIds.has(v.id)) ? "Desmarcar todos" : "Selecionar todos"}
                </Button>
              </div>
            </div>

            {videosLoading ? (
              <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
                {Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-32 rounded-lg" />)}
              </div>
            ) : filteredVideos.length === 0 ? (
              <EmptyState
                className="mt-3"
                icon={Film}
                title={videos.length === 0 ? "Nenhum vídeo na biblioteca" : "Nenhum vídeo neste filtro"}
                description="Adicione vídeos à biblioteca para começar."
                action={<Link href="/library"><Button variant="secondary" size="sm"><Plus className="size-3.5" /> Abrir biblioteca</Button></Link>}
              />
            ) : (
              <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
                {filteredVideos.map((video) => {
                  const selected = videoIds.has(video.id);
                  return (
                    <button
                      type="button"
                      key={video.id}
                      onClick={() => toggleVideo(video.id)}
                      className={cn(
                        "group relative overflow-hidden rounded-lg border text-left transition",
                        selected ? "border-accent/60 ring-1 ring-accent/30" : "border-line hover:border-line-strong",
                      )}
                    >
                      <div className="relative aspect-[9/11] bg-[#090b0f]">
                        {video.thumb_key ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={`/api/media/thumb/${video.id}`} alt={video.title} loading="lazy" className="size-full object-cover transition duration-500 group-hover:scale-105" />
                        ) : (
                          <div className="flex size-full items-center justify-center"><Film className="size-5 text-faint" /></div>
                        )}
                        <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-black/20" />
                        <span className={cn("absolute left-1.5 top-1.5 flex size-4 items-center justify-center rounded border", selected ? "border-accent bg-accent text-white" : "border-white/50 bg-black/40 text-transparent")}>
                          <Check className="size-2.5" strokeWidth={3} />
                        </span>
                        {video.is_demo ? <span className="absolute right-1.5 top-1.5"><DemoBadge compact /></span> : null}
                        <div className="absolute inset-x-1.5 bottom-1.5">
                          <p className="truncate text-[10px] font-medium text-white">{video.title}</p>
                          <p className="mt-0.5 flex items-center gap-1.5 text-[8.5px] text-white/60">
                            {formatDuration(video.duration_sec)}
                            {video.category_name ? <><span>·</span>{video.category_name}</> : null}
                          </p>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            <div className="mt-4 flex items-center justify-between border-t border-line pt-3">
              <Link href="/library" className="text-[10.5px] text-faint hover:text-muted">Gerenciar biblioteca</Link>
              <Button variant="primary" size="sm" disabled={!canContinue1} onClick={() => setStep(2)}>
                Escolher contas <ArrowRight className="size-3.5" />
              </Button>
            </div>
          </div>
        ) : null}

        {step === 2 ? (
          <div className="p-4 sm:p-5">
            <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-sm font-medium text-ink">Escolha as contas</h2>
                <p className="mt-0.5 text-[11px] text-faint">Um vídeo pode ir para várias contas. {accountIds.size} conta(s) selecionada(s).</p>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  const connected = accounts.filter((a) => a.status === "connected");
                  const all = connected.length > 0 && connected.every((a) => accountIds.has(a.id));
                  setAccountIds((prev) => {
                    const next = new Set(prev);
                    if (all) connected.forEach((a) => next.delete(a.id));
                    else connected.forEach((a) => next.add(a.id));
                    return next;
                  });
                }}
              >
                {accounts.filter((a) => a.status === "connected").every((a) => accountIds.has(a.id)) && accountIds.size > 0 ? "Desmarcar conectadas" : "Selecionar conectadas"}
              </Button>
            </div>

            {accountsLoading ? (
              <div className="mt-4 space-y-2">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-16 rounded-lg" />)}</div>
            ) : accounts.length === 0 ? (
              <EmptyState icon={Users} title="Nenhuma conta conectada" description="Conecte uma conta profissional para começar a publicar." action={<Link href="/accounts"><Button variant="secondary" size="sm">Ir para contas</Button></Link>} />
            ) : (
              <div className="mt-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                {accounts.map((account) => {
                  const selected = accountIds.has(account.id);
                  const disabled = account.status === "disconnected";
                  return (
                    <button
                      key={account.id}
                      type="button"
                      disabled={disabled}
                      onClick={() => toggleAccount(account.id)}
                      className={cn(
                        "flex items-center gap-3 rounded-xl border p-3 text-left transition disabled:cursor-not-allowed disabled:opacity-50",
                        selected ? "border-accent/50 bg-accent/[0.06] ring-1 ring-accent/20" : "border-line bg-[#090b0f] hover:border-line-strong",
                      )}
                    >
                      <span className={cn("flex size-4 shrink-0 items-center justify-center rounded border", selected ? "border-accent bg-accent text-white" : "border-line-strong")}>
                        {selected ? <Check className="size-2.5" strokeWidth={3} /> : null}
                      </span>
                      <Avatar src={account.profile_picture_url} name={account.username} size="md" isDemo={!!account.is_demo} />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-1.5">
                          <span className="truncate text-[12px] font-medium text-ink">@{account.username}</span>
                          {account.is_demo ? <DemoBadge compact /> : null}
                        </span>
                        <span className="mt-0.5 flex items-center gap-2 text-[9.5px] text-faint">
                          <span>{formatCompact(account.followers_count)} seguidores</span>
                          <span>·</span>
                          <span>{account.published_count} pubs</span>
                        </span>
                      </span>
                      <AccountStatusBadge status={account.status} />
                    </button>
                  );
                })}
              </div>
            )}

            {demoAccounts.length > 0 ? (
              <div className="mt-3 flex items-start gap-2 rounded-lg border border-warning/20 bg-warning/[0.05] px-3 py-2 text-[10.5px] leading-relaxed text-warning">
                <Info className="mt-0.5 size-3.5 shrink-0" />
                Contas DEMO não publicam de verdade: o resultado será uma simulação claramente marcada. Contas reais exigem Meta configurada.
              </div>
            ) : null}

            <div className="mt-4 flex items-center justify-between border-t border-line pt-3">
              <Button variant="ghost" size="sm" onClick={() => setStep(1)}><ArrowLeft className="size-3.5" /> Voltar</Button>
              <Button variant="primary" size="sm" disabled={!canContinue2} onClick={() => setStep(3)}>
                Compor publicações <ArrowRight className="size-3.5" />
              </Button>
            </div>
          </div>
        ) : null}

        {step === 3 ? (
          <div className="grid gap-0 lg:grid-cols-[1fr_320px]">
            <div className="space-y-5 p-4 sm:p-5">
              <section>
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-medium text-ink">Distribuição</h2>
                  <span className="text-[10px] text-faint">{selectedVideos.length} vídeo(s) × {selectedAccounts.length} conta(s)</span>
                </div>
                <div className="mt-2 grid gap-2 sm:grid-cols-2">
                  <button type="button" onClick={() => setMode("all")} className={cn("rounded-lg border p-3 text-left transition", mode === "all" ? "border-accent/50 bg-accent/[0.06]" : "border-line bg-[#090b0f] hover:border-line-strong")}>
                    <div className="flex items-center justify-between">
                      <p className="text-[11.5px] font-medium text-ink">Todos × todas</p>
                      {mode === "all" ? <CheckCircle2 className="size-3.5 text-accent-strong" /> : null}
                    </div>
                    <p className="mt-0.5 text-[10px] leading-relaxed text-faint">Cada vídeo em cada conta selecionada.</p>
                    <p className="mt-1.5 font-mono text-[9.5px] text-accent-strong">{selectedVideos.length * selectedAccounts.length} publicações</p>
                  </button>
                  <button type="button" onClick={() => setMode("round")} className={cn("rounded-lg border p-3 text-left transition", mode === "round" ? "border-accent/50 bg-accent/[0.06]" : "border-line bg-[#090b0f] hover:border-line-strong")}>
                    <div className="flex items-center justify-between">
                      <p className="text-[11.5px] font-medium text-ink">Distribuir 1 por conta</p>
                      {mode === "round" ? <CheckCircle2 className="size-3.5 text-accent-strong" /> : null}
                    </div>
                    <p className="mt-0.5 text-[10px] leading-relaxed text-faint">Pareia vídeos e contas na ordem, sem repetir.</p>
                    <p className="mt-1.5 font-mono text-[9.5px] text-accent-strong">{Math.min(selectedVideos.length, selectedAccounts.length)} publicações</p>
                  </button>
                </div>
              </section>

              <section>
                <h2 className="text-sm font-medium text-ink">Agendamento</h2>
                <Tabs
                  className="mt-2"
                  value={scheduleMode}
                  onChange={setScheduleMode}
                  options={[
                    { value: "now", label: "Publicar agora" },
                    { value: "scheduled", label: "Data específica" },
                    { value: "spread", label: "Espalhar na agenda" },
                  ]}
                />
                <div className="mt-2.5 grid gap-2 sm:grid-cols-2">
                  {scheduleMode !== "now" ? (
                    <Field label={scheduleMode === "spread" ? "Início da distribuição" : "Data e hora"} hint="America/Sao_Paulo">
                      <Input type="datetime-local" value={startAt} onChange={(e) => setStartAt(e.target.value)} />
                    </Field>
                  ) : (
                    <div className="rounded-lg border border-line bg-[#090b0f] px-3 py-2 text-[10.5px] leading-relaxed text-faint sm:col-span-2">
                      As publicações entram na fila imediatamente. O worker espaça automaticamente cada conta conforme o intervalo mínimo configurado.
                    </div>
                  )}
                  {scheduleMode !== "now" ? (
                    <Field label="Intervalo entre vídeos da mesma conta" hint="minutos">
                      <Input type="number" min={5} max={720} value={intervalMinutes} onChange={(e) => setIntervalMinutes(Math.max(5, Number(e.target.value) || 30))} />
                    </Field>
                  ) : null}
                </div>
                {scheduleMode === "scheduled" ? (
                  <p className="mt-1.5 text-[9.5px] leading-relaxed text-faint">
                    Se houver mais de um vídeo por conta, eles serão espaçados pelo intervalo acima para respeitar as regras da API.
                  </p>
                ) : null}
              </section>

              <section>
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-medium text-ink">Legenda e hashtags</h2>
                  <span className={cn("font-mono text-[9.5px]", (caption.length + hashtags.length) > 2200 ? "text-danger" : "text-faint")}>
                    {caption.length + hashtags.length}/2200
                  </span>
                </div>
                <div className="mt-2 space-y-2.5">
                  <Field label="Legenda base" hint="use {{conta}} e {{video}} para personalizar automaticamente">
                    <Textarea value={caption} onChange={(e) => setCaption(e.target.value)} placeholder="Escreva a legenda que será usada em cada publicação…" rows={4} maxLength={2200} />
                  </Field>
                  <Field label="Hashtags" hint="separadas por espaço">
                    <Input value={hashtags} onChange={(e) => setHashtags(e.target.value)} placeholder="#conteudo #reels #entretenimento" />
                  </Field>
                  <Link href="/ai" className="inline-flex items-center gap-1.5 text-[10.5px] text-accent-strong hover:underline">
                    <Sparkles className="size-3" /> Gerar sugestões no IA Studio
                  </Link>
                </div>
              </section>

              <section>
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-sm font-medium text-ink">Personalizar por conta</h2>
                    <p className="mt-0.5 text-[10px] text-faint">Legenda, hashtags e horário independentes por conta.</p>
                  </div>
                </div>
                <div className="mt-2 space-y-1.5">
                  {selectedAccounts.map((account) => {
                    const override = overrides[account.id];
                    const enabled = !!override?.enabled;
                    const open = openOverrideId === account.id && enabled;
                    return (
                      <div key={account.id} className={cn("overflow-hidden rounded-lg border transition", enabled ? "border-accent/25 bg-accent/[0.025]" : "border-line bg-[#090b0f]")}>
                        <div className="flex items-center gap-2 px-3 py-2">
                          <Avatar src={account.profile_picture_url} name={account.username} size="xs" isDemo={!!account.is_demo} />
                          <span className="min-w-0 flex-1 truncate text-[11px] text-ink">@{account.username}</span>
                          <span className="font-mono text-[9px] text-faint">{totalByAccount.get(account.id) || 0} pub.</span>
                          <Switch
                            checked={enabled}
                            onChange={(value) => {
                              setOverride(account.id, { enabled: value });
                              setOpenOverrideId(value ? account.id : null);
                            }}
                          />
                          {enabled ? (
                            <button type="button" onClick={() => setOpenOverrideId(open ? null : account.id)} className="p-1 text-faint hover:text-muted">
                              <ChevronDown className={cn("size-3.5 transition", open && "rotate-180")} />
                            </button>
                          ) : null}
                        </div>
                        {enabled && open ? (
                          <div className="space-y-2 border-t border-accent/10 px-3 py-2.5">
                            <Textarea
                              value={override?.caption ?? ""}
                              onChange={(e) => setOverride(account.id, { caption: e.target.value })}
                              rows={3}
                              placeholder="Legenda específica para esta conta"
                            />
                            <Input value={override?.hashtags ?? ""} onChange={(e) => setOverride(account.id, { hashtags: e.target.value })} placeholder="#hashtags específicas" />
                            <Field label="Início nesta conta" hint="opcional">
                              <Input type="datetime-local" value={override?.scheduledAt ?? ""} onChange={(e) => setOverride(account.id, { scheduledAt: e.target.value })} />
                            </Field>
                          </div>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              </section>

              <div className="flex items-center justify-between border-t border-line pt-3">
                <Button variant="ghost" size="sm" onClick={() => setStep(2)}><ArrowLeft className="size-3.5" /> Voltar</Button>
                <Button variant="primary" size="sm" onClick={() => { void runPreflight(); setConfirmOpen(true); }} disabled={!items.length}>
                  <Lock className="size-3.5" /> Revisar e {scheduleLabel}
                </Button>
              </div>
            </div>

            <aside className="border-t border-line bg-[#090b0f]/70 p-4 lg:border-l lg:border-t-0">
              <div className="lg:sticky lg:top-20">
                <h3 className="text-xs font-medium text-ink">Resumo da operação</h3>
                <div className="mt-2.5 grid grid-cols-3 gap-1.5">
                  <div className="rounded-lg border border-line bg-surface px-2 py-2 text-center">
                    <p className="font-mono text-base text-ink">{items.length}</p>
                    <p className="text-[8.5px] text-faint">publicações</p>
                  </div>
                  <div className="rounded-lg border border-line bg-surface px-2 py-2 text-center">
                    <p className="font-mono text-base text-ink">{selectedAccounts.length}</p>
                    <p className="text-[8.5px] text-faint">contas</p>
                  </div>
                  <div className="rounded-lg border border-line bg-surface px-2 py-2 text-center">
                    <p className="font-mono text-base text-ink">{selectedVideos.length}</p>
                    <p className="text-[8.5px] text-faint">vídeos</p>
                  </div>
                </div>

                <div className="mt-3 rounded-lg border border-line bg-surface p-2.5">
                  <p className="flex items-center gap-1.5 text-[10px] text-muted">
                    <Clock className="size-3" />
                    {scheduleMode === "now" ? "Fila imediata" : items.length ? `${formatDateTime(items[0].scheduledAt)} — ${formatDateTime(items[items.length - 1].scheduledAt)}` : "Defina os horários"}
                  </p>
                  <p className="mt-1 text-[9px] text-faint">Todas as datas em America/Sao_Paulo</p>
                </div>

                {demoAccounts.length > 0 ? (
                  <div className="mt-2 rounded-lg border border-warning/20 bg-warning/[0.05] p-2.5 text-[9.5px] leading-relaxed text-warning">
                    {demoAccounts.length} conta(s) DEMO: publicações simuladas, sem envio à Meta.
                  </div>
                ) : null}

                {workerOffline && scheduleMode !== "now" ? (
                  <div className="mt-2 rounded-lg border border-warning/20 bg-warning/[0.05] p-2.5 text-[9.5px] leading-relaxed text-warning">
                    Worker offline. Agendamentos não serão processados até iniciar <code className="font-mono">npm run worker</code>.
                  </div>
                ) : null}

                <div className="mt-3 space-y-1.5">
                  {preflightLoading ? (
                    <p className="flex items-center gap-1.5 text-[10px] text-faint"><span className="size-2 animate-pulse rounded-full bg-accent" /> Verificando limites e permissões…</p>
                  ) : preflightError ? (
                    <p className="text-[10px] text-danger">{preflightError}</p>
                  ) : preflight ? (
                    <>
                      {preflight.errors.length > 0 ? (
                        <div className="rounded-lg border border-danger/20 bg-danger/[0.05] p-2.5">
                          <p className="text-[10px] font-medium text-danger">{preflight.errors.length} impedimento(s)</p>
                          <ul className="mt-1 space-y-1">
                            {preflight.errors.slice(0, 4).map((issue, i) => (
                              <li key={i} className="flex items-start gap-1.5 text-[9px] leading-relaxed text-danger/80">
                                <CircleAlert className="mt-0.5 size-2.5 shrink-0" /> {issue.message}
                              </li>
                            ))}
                          </ul>
                        </div>
                      ) : (
                        <p className="flex items-center gap-1.5 text-[10px] text-success"><CheckCircle2 className="size-3" /> Pré-checagem aprovada</p>
                      )}
                      {preflight.warnings.length > 0 ? (
                        <div className="rounded-lg border border-warning/15 bg-warning/[0.04] p-2.5">
                          <p className="text-[10px] font-medium text-warning">{preflight.warnings.length} aviso(s)</p>
                          <ul className="mt-1 space-y-1">
                            {preflight.warnings.slice(0, 4).map((issue, i) => (
                              <li key={i} className="flex items-start gap-1.5 text-[9px] leading-relaxed text-warning/75">
                                <AlertTriangle className="mt-0.5 size-2.5 shrink-0" /> {issue.message}
                              </li>
                            ))}
                          </ul>
                        </div>
                      ) : null}
                    </>
                  ) : (
                    <p className="text-[10px] text-faint">A pré-checagem roda ao revisar.</p>
                  )}
                </div>

                <div className="mt-4 space-y-1.5">
                  <p className="text-[9.5px] text-faint">Prévia</p>
                  <div className="scrollbar-none flex gap-2 overflow-x-auto pb-1">
                    {items.slice(0, 3).map((item, index) => {
                      const video = videos.find((v) => v.id === item.videoId);
                      const account = accounts.find((a) => a.id === item.accountId);
                      return (
                        <div key={index} className="w-[86px] shrink-0">
                          <div className="relative aspect-[9/14] overflow-hidden rounded-md border border-line bg-[#090b0f]">
                            {video?.thumb_key ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img src={`/api/media/thumb/${video.id}`} alt="" className="size-full object-cover" />
                            ) : null}
                            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent p-1">
                              <p className="truncate text-[7px] text-white">@{account?.username}</p>
                            </div>
                          </div>
                          <p className="mt-0.5 truncate text-center font-mono text-[7.5px] text-faint">{formatTime(item.scheduledAt)}</p>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </aside>
          </div>
        ) : null}
      </div>

      <Modal
        open={confirmOpen}
        onClose={() => !creating && setConfirmOpen(false)}
        title={`Confirmar ${items.length} publicação(ões)`}
        description={`Revise os detalhes antes de ${scheduleLabel}. Nada é publicado até a confirmação.`}
        size="lg"
        footer={
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <span className="text-[10px] text-faint">
              {preflight?.summary ? `${preflight.summary.accounts} contas · ${preflight.summary.videos} vídeos · ${preflight.summary.demoAccounts} DEMO` : "—"}
            </span>
            <div className="flex gap-2">
              <Button variant="ghost" onClick={() => setConfirmOpen(false)} disabled={creating}>Voltar</Button>
              <Button variant="primary" onClick={create} loading={creating} disabled={!canConfirm}>
                <Send className="size-3.5" />
                {scheduleMode === "now" ? "Confirmar e publicar" : "Confirmar agendamento"}
              </Button>
            </div>
          </div>
        }
      >
        <div className="space-y-4 px-5 py-4 sm:px-6">
          {preflightLoading ? (
            <p className="text-[11px] text-faint">Executando pré-checagem…</p>
          ) : null}
          {blockingErrors.length > 0 ? (
            <div className="rounded-lg border border-danger/20 bg-danger/[0.05] p-3">
              <p className="flex items-center gap-1.5 text-[11px] font-medium text-danger"><CircleAlert className="size-3.5" /> Resolva antes de continuar</p>
              <ul className="mt-1.5 space-y-1">
                {blockingErrors.map((issue, i) => <li key={i} className="text-[10px] leading-relaxed text-danger/80">• {issue.message}</li>)}
              </ul>
            </div>
          ) : null}
          {preflight?.warnings.length ? (
            <div className="rounded-lg border border-warning/20 bg-warning/[0.05] p-3">
              <p className="flex items-center gap-1.5 text-[11px] font-medium text-warning"><AlertTriangle className="size-3.5" /> Avisos</p>
              <ul className="mt-1.5 space-y-1">
                {preflight.warnings.map((issue, i) => <li key={i} className="text-[10px] leading-relaxed text-warning/80">• {issue.message}</li>)}
              </ul>
            </div>
          ) : null}

          <div className="rounded-lg border border-line bg-[#090b0f]">
            {selectedAccounts.map((account) => {
              const count = totalByAccount.get(account.id) || 0;
              const times = items.filter((i) => i.accountId === account.id).map((i) => i.scheduledAt);
              return (
                <div key={account.id} className="flex items-center gap-2.5 border-b border-line/60 px-3 py-2 last:border-0">
                  <Avatar src={account.profile_picture_url} name={account.username} size="xs" isDemo={!!account.is_demo} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[11px] text-ink">@{account.username} {account.is_demo ? <span className="text-warning">(DEMO)</span> : null}</p>
                    <p className="text-[9px] text-faint">{count} publicação(ões) · início {times[0] ? formatDateTime(times[0]) : "—"}</p>
                  </div>
                  <Badge tone={account.is_demo ? "demo" : "neutral"}>{count}</Badge>
                </div>
              );
            })}
          </div>

          <div className="max-h-56 overflow-y-auto rounded-lg border border-line">
            {items.map((item, index) => {
              const video = videos.find((v) => v.id === item.videoId);
              const account = accounts.find((a) => a.id === item.accountId);
              return (
                <div key={index} className="flex items-center gap-2 border-b border-line/50 px-3 py-1.5 last:border-0">
                  <span className="w-14 shrink-0 font-mono text-[9px] text-faint">{formatTime(item.scheduledAt)}</span>
                  <span className="min-w-0 flex-1 truncate text-[10px] text-muted">{video?.title}</span>
                  <span className="truncate text-[9.5px] text-faint">@{account?.username}</span>
                </div>
              );
            })}
          </div>

          {demoAccounts.length > 0 ? (
            <div className="rounded-lg border border-warning/25 bg-warning/[0.06] p-3">
              <p className="text-[10.5px] leading-relaxed text-warning">
                Esta operação inclui <strong>{demoAccounts.length} conta(s) DEMO</strong>. As publicações serão simuladas, sem qualquer envio ao Instagram.
              </p>
              <div className="mt-2">
                <Checkbox checked={demoConfirmed} onChange={setDemoConfirmed} label="Entendo que publicações DEMO são apenas simulações." />
              </div>
            </div>
          ) : null}

          <div className="rounded-lg border border-line bg-white/[0.015] p-3 text-[9.5px] leading-relaxed text-faint">
            A fila aplica limites por conta e intervalos mínimos. Se a Meta recusar uma publicação, o motivo ficará no histórico e você poderá tentar novamente. Publicações só são marcadas como concluídas após a confirmação da API.
          </div>
        </div>
      </Modal>

      <Modal
        open={!!success}
        onClose={() => { setSuccess(null); router.push("/history"); }}
        title="Operação criada"
        size="sm"
        footer={
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="secondary" onClick={() => { setSuccess(null); router.push("/calendar"); }}>Ver calendário</Button>
            <Button variant="primary" onClick={() => { setSuccess(null); router.push("/history"); }}>Ir para o histórico</Button>
          </div>
        }
      >
        <div className="px-5 py-6 text-center">
          <span className="mx-auto flex size-12 items-center justify-center rounded-full border border-success/25 bg-success/10">
            <CheckCircle2 className="size-6 text-success" />
          </span>
          <p className="mt-3 text-sm font-medium text-ink">{success?.ids.length} publicação(ões) criadas</p>
          <p className="mt-1 text-[11px] leading-relaxed text-faint">
            {success?.demoCount ? `${success.demoCount} são simulações DEMO. ` : ""}
            {scheduleMode === "now" ? "A fila começou a processar as publicações imediatas." : "As publicações foram programadas e aparecem no calendário."}
          </p>
          {scheduleMode !== "now" && workerOffline ? (
            <p className="mt-2 rounded-lg border border-warning/20 bg-warning/[0.06] p-2 text-[10px] text-warning">
              Inicie o worker para que os agendamentos sejam executados no horário.
            </p>
          ) : null}
        </div>
      </Modal>
    </div>
  );
}
