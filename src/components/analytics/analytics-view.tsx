"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import useSWR from "swr";
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Bookmark,
  Eye,
  Heart,
  MessageCircle,
  RefreshCw,
  Send,
  Share2,
  Sparkles,
  TrendingUp,
  Users,
} from "lucide-react";
import type { AccountWithStats, Category, VideoWithMeta } from "@/lib/types";
import {
  Avatar,
  Badge,
  DataSourceBadge,
  DemoBadge,
  EmptyState,
  PageHeader,
  SectionHeading,
  Skeleton,
  StatCard,
} from "@/components/ui/primitives";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/form";
import { GrowthChart, PublicationsChart, ViewsChart } from "@/components/charts";
import { apiFetch } from "@/lib/client-api";
import { useToast } from "@/components/providers/toast";
import { formatCompact, formatNumber, percentage } from "@/lib/format";
import { formatDayKey, lastNDayKeys, todayKey } from "@/lib/time";
import { cn } from "@/lib/utils";

interface AnalyticsResponse {
  totals: {
    views: number | null;
    reach: number | null;
    likes: number | null;
    comments: number | null;
    shares: number | null;
    saved: number | null;
    interactions: number | null;
    publications: number;
    published: number;
  };
  series: { date: string; views: number; published: number; failed: number }[];
  topVideos: {
    id: string;
    title: string;
    thumb_key: string | null;
    category: string | null;
    is_demo: number;
    views: number | null;
    reach: number | null;
    likes: number | null;
    comments: number | null;
    interactions: number | null;
    publications: number;
  }[];
  accounts: {
    id: string;
    username: string;
    avatar: string | null;
    is_demo: number;
    followers: number | null;
    views: number | null;
    reach: number | null;
    likes: number | null;
    comments: number | null;
    interactions: number | null;
    published: number;
  }[];
  sources: string[];
  followersSeries: { date: string; followers: number }[];
  period: { from: string; to: string };
  hasData: boolean;
  duplicateAlerts: { videoId: string; title: string; accounts: number; thumb_key: string | null }[];
}

interface AccountsResponse {
  accounts: AccountWithStats[];
}

interface CategoriesResponse {
  categories: (Category & { video_count: number })[];
}

interface VideosResponse {
  items: VideoWithMeta[];
}

type SyncResult = { accounts?: number; synced: number; errors?: number } | { synced: number; demo?: boolean; message?: string };

export function AnalyticsView() {
  const [from, setFrom] = useState(() => lastNDayKeys(30)[0]);
  const [to, setTo] = useState(() => todayKey());
  const [accountId, setAccountId] = useState("all");
  const [categoryId, setCategoryId] = useState("all");
  const [videoId, setVideoId] = useState("all");
  const [syncing, setSyncing] = useState(false);
  const { toast } = useToast();

  const { data: accountData } = useSWR<AccountsResponse>("/api/accounts");
  const { data: categoryData } = useSWR<CategoriesResponse>("/api/categories");
  const { data: videoData } = useSWR<VideosResponse>("/api/videos?limit=300");

  const queryKey = useMemo(() => {
    const params = new URLSearchParams();
    params.set("from", from);
    params.set("to", to);
    if (accountId !== "all") params.set("account", accountId);
    if (categoryId !== "all") params.set("category", categoryId);
    if (videoId !== "all") params.set("video", videoId);
    return `/api/analytics?${params.toString()}`;
  }, [from, to, accountId, categoryId, videoId]);

  const { data, error, isLoading, isValidating, mutate } = useSWR<AnalyticsResponse>(queryKey, { refreshInterval: 90000 });
  const accounts = accountData?.accounts || [];
  const categories = categoryData?.categories || [];
  const videos = videoData?.items || [];
  const totals = data?.totals;
  const hasViews = !!data?.series.some((point) => point.views > 0);
  const hasPublications = !!data?.series.some((point) => point.published > 0 || point.failed > 0);
  const hasAccountsMetrics = !!data?.accounts.length;
  const source = data?.sources || [];

  function setPreset(days: number) {
    setFrom(lastNDayKeys(days)[0]);
    setTo(todayKey());
  }

  function clearFilters() {
    setAccountId("all");
    setCategoryId("all");
    setVideoId("all");
    setPreset(30);
  }

  async function syncMetrics() {
    setSyncing(true);
    try {
      const result = await apiFetch<SyncResult>("/api/analytics/sync", { method: "POST", body: JSON.stringify({}) });
      if ("demo" in result && result.demo) {
        toast({ title: "Contas DEMO não sincronizam", description: result.message, variant: "info" });
      } else {
        const accountsSynced = "accounts" in result ? result.accounts ?? 0 : 0;
        toast({
          title: "Sincronização concluída",
          description: `${accountsSynced} conta(s) consultada(s), ${result.synced} nova(s) métrica(s)${"errors" in result && result.errors ? `, ${result.errors} erro(s)` : ""}.`,
          variant: "success",
        });
      }
      mutate();
    } catch (err) {
      toast({ title: "Não foi possível sincronizar", description: err instanceof Error ? err.message : undefined, variant: "error" });
    } finally {
      setSyncing(false);
    }
  }

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Desempenho"
        title="Analytics"
        description="Métricas oficiais do Instagram quando a API as disponibiliza, com comparação por conta, categoria e vídeo."
        actions={
          <>
            <Button variant="secondary" size="sm" onClick={() => mutate()} loading={isValidating}>
              <RefreshCw className="size-3.5" />
              Atualizar
            </Button>
            <Button variant="primary" size="sm" onClick={syncMetrics} loading={syncing}>
              <Activity className="size-3.5" />
              Sincronizar métricas
            </Button>
          </>
        }
      />

      <div className="card p-3.5">
        <div className="flex flex-col gap-3 xl:flex-row xl:items-end xl:justify-between">
          <div className="grid flex-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="De">
              <Input type="date" value={from} max={to} onChange={(event) => setFrom(event.target.value)} className="h-9 text-xs" />
            </Field>
            <Field label="Até">
              <Input type="date" value={to} min={from} max={todayKey()} onChange={(event) => setTo(event.target.value)} className="h-9 text-xs" />
            </Field>
            <Field label="Conta">
              <Select value={accountId} onChange={(event) => setAccountId(event.target.value)} className="h-9 text-xs">
                <option value="all">Todas as contas</option>
                {accounts.map((account) => (
                  <option key={account.id} value={account.id}>@{account.username}</option>
                ))}
              </Select>
            </Field>
            <Field label="Categoria">
              <Select value={categoryId} onChange={(event) => setCategoryId(event.target.value)} className="h-9 text-xs">
                <option value="all">Todas as categorias</option>
                {categories.map((category) => (
                  <option key={category.id} value={category.id}>{category.name}</option>
                ))}
              </Select>
            </Field>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <Button variant={from === lastNDayKeys(7)[0] && to === todayKey() ? "secondary" : "outline"} size="xs" onClick={() => setPreset(7)}>7 dias</Button>
            <Button variant={from === lastNDayKeys(30)[0] && to === todayKey() ? "secondary" : "outline"} size="xs" onClick={() => setPreset(30)}>30 dias</Button>
            <Button variant={from === lastNDayKeys(90)[0] && to === todayKey() ? "secondary" : "outline"} size="xs" onClick={() => setPreset(90)}>90 dias</Button>
            <Button variant="ghost" size="xs" onClick={clearFilters}>Limpar</Button>
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-end gap-2 border-t border-line pt-3">
          <Field label="Vídeo específico" className="min-w-[220px] flex-1 sm:max-w-sm">
            <Select value={videoId} onChange={(event) => setVideoId(event.target.value)} className="h-9 text-xs">
              <option value="all">Todos os vídeos</option>
              {videos.map((video) => (
                <option key={video.id} value={video.id}>{video.title}</option>
              ))}
            </Select>
          </Field>
          <div className="ml-auto flex items-center gap-2 pb-0.5">
            <span className="text-[10px] text-faint">Período aplicado:</span>
            <span className="font-mono text-[10.5px] text-muted">
              {formatDayKey(from)} → {formatDayKey(to)}
            </span>
            <DataSourceBadge sources={source} />
          </div>
        </div>
      </div>

      {error ? (
        <div className="card">
          <EmptyState icon={AlertTriangle} title="Não foi possível carregar as métricas" description={error.message} />
        </div>
      ) : isLoading ? (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2.5 md:grid-cols-3 xl:grid-cols-6">
            {Array.from({ length: 6 }).map((_, index) => <Skeleton key={index} className="h-28 rounded-xl" />)}
          </div>
          <Skeleton className="h-72 rounded-xl" />
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2.5 md:grid-cols-3 xl:grid-cols-6">
            <StatCard
              label="Visualizações"
              value={totals?.views === null ? "—" : formatCompact(totals?.views)}
              icon={Eye}
              unavailable={totals?.views === null}
              hint={totals?.views === null ? "API ainda não retornou" : "soma do último snapshot por mídia"}
            />
            <StatCard
              label="Alcance"
              value={totals?.reach === null ? "—" : formatCompact(totals?.reach)}
              icon={Users}
              unavailable={totals?.reach === null}
              hint={totals?.reach === null ? "métrica indisponível" : "contas únicas alcançadas"}
            />
            <StatCard
              label="Interações"
              value={totals?.interactions === null ? "—" : formatCompact(totals?.interactions)}
              icon={Sparkles}
              hint={
                totals?.interactions === null
                  ? "métrica indisponível"
                  : `${formatCompact(totals?.likes ?? 0)} curtidas · ${formatCompact(totals?.comments ?? 0)} comentários`
              }
              unavailable={totals?.interactions === null}
            />
            <StatCard
              label="Curtidas"
              value={totals?.likes === null ? "—" : formatCompact(totals?.likes)}
              icon={Heart}
              hint="métrica oficial"
              unavailable={totals?.likes === null}
            />
            <StatCard
              label="Comentários"
              value={totals?.comments === null ? "—" : formatCompact(totals?.comments)}
              icon={MessageCircle}
              hint="métrica oficial"
              unavailable={totals?.comments === null}
            />
            <StatCard
              label="Publicações"
              value={formatNumber(totals?.published)}
              icon={Send}
              tone="accent"
              hint={`${formatNumber(totals?.publications)} publicadas + falhas no período`}
            />
          </div>

          {!data?.hasData ? (
            <div className="rounded-lg border border-info/15 bg-info/[0.035] px-3.5 py-2.5 text-[10.5px] leading-relaxed text-muted">
              Ainda não há métricas para este período. As métricas são coletadas pela API oficial após publicações reais.
            </div>
          ) : null}

          <div className="grid gap-3 lg:grid-cols-3">
            <div className="card p-4 sm:p-5 lg:col-span-2">
              <SectionHeading
                title="Evolução de visualizações"
                hint="série acumulada por mídia"
                action={<DataSourceBadge sources={source} />}
              />
              <div className="mt-2">
                {hasViews ? (
                  <ViewsChart data={data?.series.map((point) => ({ date: point.date, views: point.views })) || []} />
                ) : (
                  <EmptyState
                    icon={Eye}
                    title="Sem visualizações no período"
                    description="Sincronize as métricas oficiais das contas conectadas. A API não disponibiliza todas as métricas para todos os formatos."
                  />
                )}
              </div>
            </div>
            <div className="card p-4 sm:p-5">
              <SectionHeading title="Publicações por dia" hint="confirmadas e falhas" />
              <div className="mt-2">
                {hasPublications ? (
                  <PublicationsChart data={data?.series || []} />
                ) : (
                  <EmptyState icon={Send} title="Sem publicações no período" description="Publique ou ajuste o intervalo de datas." />
                )}
              </div>
            </div>
          </div>

          <div className="grid gap-3 lg:grid-cols-3">
            <div className="card p-4 sm:p-5 lg:col-span-2">
              <SectionHeading title="Top vídeos" hint="por visualizações" icon={TrendingUp} />
              {data?.topVideos.length ? (
                <div className="mt-3 -mx-1 overflow-x-auto">
                  <table className="w-full min-w-[620px] text-left">
                    <thead>
                      <tr className="border-b border-line text-[9px] uppercase tracking-[0.1em] text-faint">
                        <th className="pb-2 pl-1 font-medium">Vídeo</th>
                        <th className="pb-2 text-right font-medium">Views</th>
                        <th className="pb-2 text-right font-medium">Alcance</th>
                        <th className="pb-2 text-right font-medium">Curtidas</th>
                        <th className="pb-2 text-right font-medium">Interações</th>
                        <th className="pb-2 text-right font-medium">Publicações</th>
                        <th className="pb-2 pr-1 text-right font-medium"> </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line/60">
                      {data.topVideos.map((video) => (
                        <tr key={video.id} className="table-row-hover">
                          <td className="max-w-[220px] py-2 pl-1">
                            <div className="flex items-center gap-2">
                              <span className="flex size-8 shrink-0 items-center justify-center overflow-hidden rounded border border-line bg-[#090b0f]">
                                {video.thumb_key ? (
                                  // eslint-disable-next-line @next/next/no-img-element
                                  <img src={`/api/media/thumb/${video.id}`} alt="" loading="lazy" className="size-full object-cover" />
                                ) : (
                                  <BarChart3 className="size-3 text-faint" />
                                )}
                              </span>
                              <div className="min-w-0">
                                <p className="truncate text-[11px] text-ink">{video.title}</p>
                                <div className="mt-0.5 flex items-center gap-1">
                                  {video.category ? <span className="text-[9px] text-faint">{video.category}</span> : null}
                                  {video.is_demo ? <DemoBadge compact /> : null}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td className="py-2 text-right font-mono text-[10.5px] text-muted">{video.views === null ? "—" : formatCompact(video.views)}</td>
                          <td className="py-2 text-right font-mono text-[10.5px] text-muted">{video.reach === null ? "—" : formatCompact(video.reach)}</td>
                          <td className="py-2 text-right font-mono text-[10.5px] text-muted">{video.likes === null ? "—" : formatCompact(video.likes)}</td>
                          <td className="py-2 text-right font-mono text-[10.5px] text-muted">{video.interactions === null ? "—" : formatCompact(video.interactions)}</td>
                          <td className="py-2 text-right font-mono text-[10.5px] text-muted">{video.publications}</td>
                          <td className="py-2 pr-1 text-right">
                            <Link href={`/publish?videos=${video.id}`} className="text-[9.5px] text-accent-strong hover:underline">
                              Reutilizar
                            </Link>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <EmptyState icon={BarChart3} title="Sem ranking de vídeos" description="Os vídeos aparecem quando há métricas ou publicações no período." />
              )}
            </div>

            <div className="space-y-3">
              <div className="card p-4 sm:p-5">
                <SectionHeading title="Crescimento" hint="seguidores" />
                <div className="mt-2">
                  <GrowthChart data={data?.followersSeries || []} />
                </div>
                <p className="mt-2 border-t border-line pt-2.5 text-[9.5px] leading-relaxed text-faint">
                  Série baseada em snapshots de followers_count coletados pela API oficial.
                </p>
              </div>
              <div className="card p-4 sm:p-5">
                <SectionHeading title="Fontes dos dados" />
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {source.length ? source.map((item) => <Badge key={item} tone={item === "api" ? "success" : item === "demo" ? "demo" : "info"}>{item === "api" ? "API oficial" : item === "demo" ? "DEMO" : "Manual"}</Badge>) : <Badge tone="neutral">Sem métricas</Badge>}
                </div>
                <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-lg border border-line bg-[#090b0f] py-2">
                    <p className="font-mono text-xs text-muted">{totals?.shares === null ? "—" : formatCompact(totals?.shares)}</p>
                    <p className="mt-0.5 flex items-center justify-center gap-1 text-[8.5px] text-faint"><Share2 className="size-2.5" /> Shares</p>
                  </div>
                  <div className="rounded-lg border border-line bg-[#090b0f] py-2">
                    <p className="font-mono text-xs text-muted">{totals?.saved === null ? "—" : formatCompact(totals?.saved)}</p>
                    <p className="mt-0.5 flex items-center justify-center gap-1 text-[8.5px] text-faint"><Bookmark className="size-2.5" /> Saves</p>
                  </div>
                  <div className="rounded-lg border border-line bg-[#090b0f] py-2">
                    <p className="font-mono text-xs text-muted">{percentage(totals?.interactions ?? null, totals?.reach ?? null)}</p>
                    <p className="mt-0.5 text-[8.5px] text-faint">Interação</p>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="grid gap-3 lg:grid-cols-3">
            <div className="card overflow-hidden lg:col-span-2">
              <div className="flex items-center justify-between border-b border-line px-4 py-3.5 sm:px-5">
                <SectionHeading title="Desempenho por conta" hint="no período" icon={Users} />
                <Link href="/accounts" className="text-[10px] text-accent-strong hover:underline">Gerenciar contas</Link>
              </div>
              {hasAccountsMetrics ? (
                <div className="divide-y divide-line/70">
                  {data?.accounts.map((account) => {
                    const max = Math.max(...(data?.accounts.map((item) => item.views || 0) || [1]), 1);
                    return (
                      <div key={account.id} className="flex items-center gap-3 px-4 py-2.5 sm:px-5">
                        <Avatar src={account.avatar} name={account.username} size="sm" isDemo={!!account.is_demo} />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="flex min-w-0 items-center gap-1.5">
                              <span className="truncate text-[11px] text-ink">@{account.username}</span>
                              {account.is_demo ? <DemoBadge compact /> : null}
                            </span>
                            <span className="shrink-0 font-mono text-[10px] text-muted">{account.views === null ? "—" : formatCompact(account.views)}</span>
                          </div>
                          <div className="mt-1 flex items-center gap-2">
                            <div className="h-1 flex-1 overflow-hidden rounded-full bg-white/[0.05]">
                              <div className="h-full rounded-full bg-[linear-gradient(90deg,#7c6cff,#5aa9ff)]" style={{ width: `${Math.max(3, ((account.views || 0) / max) * 100)}%` }} />
                            </div>
                            <span className="w-24 shrink-0 text-right text-[9px] text-faint">
                              {formatCompact(account.followers)} seg. · {account.published} pubs
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <EmptyState icon={Users} title="Sem dados por conta" description="Conecte contas reais e sincronize as métricas." />
              )}
            </div>

            <div className={cn("card p-4 sm:p-5", data?.duplicateAlerts.length ? "border-warning/20" : "")}>
              <SectionHeading title="Distribuição repetida" hint="alerta de saturação" icon={AlertTriangle} />
              {data?.duplicateAlerts.length ? (
                <>
                  <p className="mt-2 text-[10px] leading-relaxed text-faint">
                    Estes vídeos estão em 3 ou mais contas nos últimos 30 dias. Considere variar o conteúdo para reduzir repetição.
                  </p>
                  <div className="mt-3 space-y-1.5">
                    {data.duplicateAlerts.map((alert) => (
                      <div key={alert.videoId} className="flex items-center gap-2 rounded-lg border border-warning/15 bg-warning/[0.03] p-2">
                        <span className="flex size-7 shrink-0 items-center justify-center overflow-hidden rounded border border-line bg-[#090b0f]">
                          {alert.thumb_key ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={`/api/media/thumb/${alert.videoId}`} alt="" className="size-full object-cover" />
                          ) : (
                            <AlertTriangle className="size-3 text-warning" />
                          )}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[10.5px] text-ink">{alert.title}</p>
                          <p className="text-[9px] text-warning/80">{alert.accounts} contas</p>
                        </div>
                        <Link href={`/publish?videos=${alert.videoId}`} className="shrink-0 text-[9px] text-accent-strong hover:underline">Reutilizar</Link>
                      </div>
                    ))}
                  </div>
                </>
              ) : (
                <EmptyState className="py-6" icon={Sparkles} title="Distribuição saudável" description="Nenhum vídeo está sendo repetido em 3 ou mais contas no período recente." />
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
