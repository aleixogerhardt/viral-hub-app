"use client";

import { useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  CalendarClock,
  Check,
  CircleAlert,
  Clapperboard,
  Eye,
  RefreshCw,
  Send,
  Sparkles,
  TriangleAlert,
  Users,
} from "lucide-react";
import type { DashboardData } from "@/lib/types";
import { AccountStatusBadge, Avatar, Badge, DataSourceBadge, DemoBadge, EmptyState, PageHeader, PublicationStatusBadge, SectionHeading, StatCard } from "@/components/ui/primitives";
import { buttonClass, Button } from "@/components/ui/button";
import { formatCompact, formatNumber } from "@/lib/format";
import { formatDateTime, formatDayKey, formatLongDate, formatTime, zonedDayKey } from "@/lib/time";
import { apiFetch } from "@/lib/client-api";
import { useToast } from "@/components/providers/toast";
import { cn } from "@/lib/utils";
import { useSessionUserName } from "@/components/hooks";

function ChartSkeleton({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded-lg border border-line bg-white/[0.02]", className)} />;
}

const ViewsChart = dynamic(() => import("@/components/charts").then((module) => module.ViewsChart), {
  ssr: false,
  loading: () => <ChartSkeleton className="h-[250px]" />,
});

const PublicationsChart = dynamic(() => import("@/components/charts").then((module) => module.PublicationsChart), {
  ssr: false,
  loading: () => <ChartSkeleton className="h-[220px]" />,
});

const GrowthChart = dynamic(() => import("@/components/charts").then((module) => module.GrowthChart), {
  ssr: false,
  loading: () => <ChartSkeleton className="h-[220px]" />,
});

function greeting(nowIso: string): string {
  const hour = Number(new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", hour12: false, timeZone: "America/Sao_Paulo" }).format(new Date(nowIso)));
  if (hour < 6) return "Boa madrugada";
  if (hour < 12) return "Bom dia";
  if (hour < 18) return "Boa tarde";
  return "Boa noite";
}

export function DashboardView({ data, userName, generatedAt }: { data: DashboardData; userName: string; generatedAt: string }) {
  const router = useRouter();
  const { toast } = useToast();
  const [refreshing, setRefreshing] = useState(false);
  const [dismissing, setDismissing] = useState(false);
  const name = userName.split(" ")[0] || userName;
  const source = data.kpis.viewsSource;
  const hasViews = data.charts.viewsSeries.some((d) => d.views > 0);
  const hasPublications = data.charts.publicationsSeries.some((d) => d.published > 0 || d.failed > 0);
  const setupSteps = [
    { key: "accounts", title: "Conectar contas elegíveis", text: "Vincule contas profissionais via OAuth da Meta.", href: "/accounts", done: data.onboarding.accounts, icon: Users },
    { key: "videos", title: "Adicionar vídeos", text: "Envie arquivos MP4/MOV para a biblioteca central.", href: "/library", done: data.onboarding.videos, icon: Clapperboard },
    { key: "meta", title: "Configurar a Meta", text: "Defina as credenciais do app e o armazenamento público.", href: "/settings?tab=meta", done: data.onboarding.meta, icon: Sparkles },
    { key: "publications", title: "Programar ou publicar", text: "Escolha vídeos, contas e horários em uma operação.", href: "/publish", done: data.onboarding.publications, icon: Send },
  ];
  const setupDone = setupSteps.filter((s) => s.done).length;
  const showSetup = !data.onboarding.dismissed && setupDone < setupSteps.length;
  const upcomingCount = data.kpis.scheduled + data.kpis.pending;

  async function refresh() {
    setRefreshing(true);
    try {
      await fetch("/api/dashboard", { cache: "no-store" });
      router.refresh();
    } finally {
      setTimeout(() => setRefreshing(false), 600);
    }
  }

  async function dismissSetup() {
    setDismissing(true);
    try {
      await apiFetch("/api/auth/me", { method: "PATCH", body: JSON.stringify({ onboarding_completed: true }) });
      toast({ title: "Checklist ocultado", description: "Você pode voltar aos guias em Configurações.", variant: "success" });
      router.refresh();
    } catch {
      toast({ title: "Não foi possível ocultar", variant: "error" });
    } finally {
      setDismissing(false);
    }
  }

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow={formatLongDate(generatedAt)}
        title={
          <span>
            {greeting(generatedAt)}, {name}
          </span>
        }
        description="Visão consolidada da sua operação. Dados reais do banco local; métricas somente quando a API as disponibiliza."
        actions={
          <>
            <Button variant="secondary" size="sm" onClick={refresh} loading={refreshing}>
              <RefreshCw className="size-3.5" />
              Atualizar
            </Button>
            <Link href="/publish" className={buttonClass({ variant: "primary", size: "sm" })}>
              <Send className="size-3.5" />
              Publicar
            </Link>
          </>
        }
      />

      {showSetup ? (
        <div className="card relative overflow-hidden p-5 animate-[fade-up_0.45s_ease]">
          <div className="pointer-events-none absolute -right-16 -top-20 size-64 rounded-full bg-accent/[0.08] blur-3xl" />
          <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
            <div className="max-w-sm">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-medium text-ink">Configure seu workspace</h2>
                <Badge tone="accent">{setupDone}/{setupSteps.length}</Badge>
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-muted">
                Complete os passos essenciais para conectar contas, organizar vídeos e ativar a distribuição.
              </p>
              <div className="mt-4 h-1 w-full max-w-xs overflow-hidden rounded-full bg-white/[0.06]">
                <div className="h-full rounded-full bg-[linear-gradient(90deg,#7c6cff,#5aa9ff)] transition-all" style={{ width: `${(setupDone / setupSteps.length) * 100}%` }} />
              </div>
              <div className="mt-4 flex gap-2">
                <button type="button" onClick={dismissSetup} disabled={dismissing} className="text-[10.5px] text-faint hover:text-muted">
                  Ocultar checklist
                </button>
                <span className="text-faint">·</span>
                <Link href="/onboarding" className="text-[10.5px] text-accent-strong hover:underline">
                  Abrir guia completo
                </Link>
              </div>
            </div>
            <div className="grid flex-1 gap-1.5 sm:grid-cols-2">
              {setupSteps.map((step) => (
                <Link
                  key={step.key}
                  href={step.href}
                  className={cn(
                    "group flex items-center gap-3 rounded-lg border px-3 py-2.5 transition",
                    step.done ? "border-success/15 bg-success/[0.03]" : "border-line bg-white/[0.015] hover:border-line-strong hover:bg-white/[0.03]",
                  )}
                >
                  <span
                    className={cn(
                      "flex size-7 shrink-0 items-center justify-center rounded-md border",
                      step.done ? "border-success/20 bg-success/10 text-success" : "border-line-strong bg-white/[0.03] text-faint",
                    )}
                  >
                    {step.done ? <Check className="size-3.5" /> : <step.icon className="size-3.5" />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className={cn("block text-[11.5px] font-medium", step.done ? "text-muted line-through decoration-white/20" : "text-ink")}>{step.title}</span>
                    <span className="block truncate text-[10px] text-faint">{step.text}</span>
                  </span>
                  {!step.done ? <ArrowRight className="size-3.5 text-faint transition group-hover:translate-x-0.5 group-hover:text-muted" /> : null}
                </Link>
              ))}
            </div>
          </div>
        </div>
      ) : null}

      <div className="grid grid-cols-2 gap-2.5 md:grid-cols-3 xl:grid-cols-6">
        <StatCard
          label="Contas conectadas"
          value={formatNumber(data.kpis.accounts)}
          icon={Users}
          hint={
            <>
              {data.accountHealth.connected} conectadas
              {data.accountHealth.needs_attention > 0 ? <span className="text-warning">· {data.accountHealth.needs_attention} atenção</span> : null}
            </>
          }
        />
        <StatCard label="Vídeos" value={formatNumber(data.kpis.videos)} icon={Clapperboard} hint="biblioteca ativa" />
        <StatCard label="Publicações realizadas" value={formatNumber(data.kpis.published)} icon={Send} hint="confirmadas pela API" />
        <StatCard
          label="Agendadas"
          value={formatNumber(data.kpis.scheduled + data.kpis.pending)}
          icon={CalendarClock}
          hint={data.kpis.pending > 0 ? `${data.kpis.pending} na fila/processando` : "próximas na agenda"}
        />
        <StatCard
          label="Visualizações"
          value={data.kpis.views === null ? "—" : formatCompact(data.kpis.views)}
          icon={Eye}
          hint={
            data.kpis.views === null ? (
              <span title="A API não retornou métricas de visualização até agora">Aguardando métricas</span>
            ) : (
              <span>
                <span className={source === "api" ? "text-success" : source === "demo" ? "text-warning" : ""}>
                  {source === "api" ? "API oficial" : source === "demo" ? "Dados DEMO" : source === "mixed" ? "Fontes mistas" : "Manual"}
                </span>
              </span>
            )
          }
          unavailable={data.kpis.views === null}
        />
        <StatCard
          label="Falhas"
          value={formatNumber(data.kpis.failed)}
          icon={CircleAlert}
          tone={data.kpis.failed > 0 ? "danger" : undefined}
          hint={
            data.kpis.failed > 0 ? (
              <Link href="/history?status=failed" className="text-danger hover:underline">
                Revisar falhas
              </Link>
            ) : (
              "nenhuma pendência"
            )
          }
        />
      </div>

      <div className="grid gap-3 lg:grid-cols-3">
        <div className="card p-4 sm:p-5 lg:col-span-2">
          <SectionHeading
            title="Evolução das visualizações"
            hint="últimos 30 dias"
            action={<DataSourceBadge sources={source === "none" ? [] : source === "mixed" ? ["api", "demo"] : [source]} />}
          />
          <div className="mt-2">
            {hasViews ? (
              <ViewsChart data={data.charts.viewsSeries} />
            ) : (
              <EmptyState
                icon={Eye}
                title="Ainda não há métricas de visualização"
                description="As métricas aparecem após publicações reais serem sincronizadas com a API oficial."
                action={
                  <Link href="/analytics" className={buttonClass({ variant: "outline", size: "sm" })}>
                    Abrir analytics
                  </Link>
                }
              />
            )}
          </div>
          <div className="mt-1 flex items-center justify-between border-t border-line pt-3 text-[10.5px] text-faint">
            <span>Série acumulada por mídia, com base no último snapshot de cada dia.</span>
            <Link href="/analytics" className="hidden text-accent-strong hover:underline sm:block">
              Detalhar
            </Link>
          </div>
        </div>

        <div className="card flex flex-col p-4 sm:p-5">
          <SectionHeading
            title="Próximas publicações"
            hint={upcomingCount > 0 ? `${upcomingCount} na fila` : undefined}
            action={
              <Link href="/calendar" className="text-[10.5px] text-accent-strong hover:underline">
                Calendário
              </Link>
            }
          />
          <div className="mt-3 flex-1 space-y-1">
            {data.upcoming.length === 0 ? (
              <EmptyState
                className="py-8"
                icon={CalendarClock}
                title="Nada agendado"
                description="Programe uma publicação para vê-la aqui."
                action={
                  <Link href="/publish" className={buttonClass({ variant: "secondary", size: "xs" })}>
                    Agendar
                  </Link>
                }
              />
            ) : (
              data.upcoming.map((item) => (
                <Link
                  key={item.id}
                  href={`/history?focus=${item.id}`}
                  className="group flex items-center gap-2.5 rounded-lg border border-transparent px-2 py-2 transition hover:border-line hover:bg-white/[0.02]"
                >
                  <div className="flex w-10 shrink-0 flex-col items-center rounded-md border border-line bg-[#090b0f] py-1">
                    <span className="font-mono text-[9px] uppercase text-faint">{formatDayKey(zonedDayKey(item.scheduled_at)).split(" ")[1]}</span>
                    <span className="font-mono text-sm leading-tight text-ink">{zonedDayKey(item.scheduled_at).slice(8, 10)}</span>
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <p className="truncate text-[11.5px] font-medium text-ink">{item.video_title}</p>
                      {item.account_is_demo ? <DemoBadge compact /> : null}
                    </div>
                    <p className="truncate text-[10px] text-faint">
                      @{item.account_username} · {formatTime(item.scheduled_at)}
                    </p>
                  </div>
                  <PublicationStatusBadge status={item.status} />
                </Link>
              ))
            )}
          </div>
          <Link
            href="/publish"
            className="mt-2 flex items-center justify-center gap-1.5 rounded-lg border border-dashed border-line py-2 text-[10.5px] text-faint transition hover:border-line-strong hover:text-muted"
          >
            <Send className="size-3" />
            Nova publicação
          </Link>
        </div>
      </div>

      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        <div className="card p-4 sm:p-5">
          <SectionHeading title="Publicações por dia" hint="30 dias" />
          <div className="mt-2">
            {hasPublications ? (
              <PublicationsChart data={data.charts.publicationsSeries} />
            ) : (
              <EmptyState className="py-10" icon={Send} title="Sem publicações no período" description="As publicações confirmadas e falhas aparecem aqui." />
            )}
          </div>
          <div className="mt-1 flex gap-4 border-t border-line pt-3 text-[10px] text-faint">
            <span className="flex items-center gap-1.5">
              <span className="size-1.5 rounded-full bg-accent" /> Publicadas
            </span>
            <span className="flex items-center gap-1.5">
              <span className="size-1.5 rounded-full bg-danger" /> Falhas
            </span>
          </div>
        </div>

        <div className="card p-4 sm:p-5">
          <SectionHeading
            title="Desempenho por conta"
            action={
              <Link href="/accounts" className="text-[10.5px] text-accent-strong hover:underline">
                Contas
              </Link>
            }
          />
          <div className="mt-3 space-y-2.5">
            {data.charts.accountsPerformance.length === 0 ? (
              <EmptyState className="py-9" icon={Users} title="Nenhuma conta conectada" description="Conecte uma conta para comparar desempenho." />
            ) : (
              data.charts.accountsPerformance.slice(0, 6).map((account) => {
                const max = Math.max(...data.charts.accountsPerformance.map((a) => a.views || 0), 1);
                return (
                  <div key={account.id} className="flex items-center gap-2.5">
                    <Avatar src={account.avatar} name={account.username} size="sm" isDemo={!!account.is_demo} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="flex min-w-0 items-center gap-1.5">
                          <span className="truncate text-[11px] text-ink">@{account.username}</span>
                          {account.is_demo ? <DemoBadge compact /> : null}
                        </span>
                        <span className="shrink-0 font-mono text-[10px] text-muted">{formatCompact(account.views)}</span>
                      </div>
                      <div className="mt-1 flex items-center gap-2">
                        <div className="h-1 flex-1 overflow-hidden rounded-full bg-white/[0.05]">
                          <div
                            className="h-full rounded-full bg-[linear-gradient(90deg,#7c6cff,#5aa9ff)]"
                            style={{ width: `${Math.max(3, ((account.views || 0) / max) * 100)}%` }}
                          />
                        </div>
                        <span className="w-14 shrink-0 text-right text-[9px] text-faint">{account.published} pubs</span>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        <div className="card p-4 sm:p-5 md:col-span-2 xl:col-span-1">
          <SectionHeading title="Crescimento de seguidores" hint="snapshots reais" />
          <div className="mt-2">
            <GrowthChart data={data.charts.growthSeries} />
          </div>
          <p className="mt-1 border-t border-line pt-3 text-[10px] leading-relaxed text-faint">
            Coletado via API oficial (followers_count) a partir das contas conectadas.
          </p>
        </div>
      </div>

      <div className="grid gap-3 lg:grid-cols-3">
        <div className="card overflow-hidden lg:col-span-2">
          <div className="flex items-center justify-between border-b border-line px-4 py-3.5 sm:px-5">
            <SectionHeading title="Últimas publicações" hint="confirmadas" />
            <Link href="/history" className="text-[10.5px] text-accent-strong hover:underline">
              Ver histórico
            </Link>
          </div>
          {data.recent.length === 0 ? (
            <EmptyState icon={Send} title="Nenhuma publicação confirmada" description="Publique um vídeo para acompanhar o histórico aqui." />
          ) : (
            <div className="divide-y divide-line/70">
              {data.recent.map((item) => (
                <Link key={item.id} href={`/history?focus=${item.id}`} className="table-row-hover flex items-center gap-3 px-4 py-2.5 sm:px-5">
                  <span className="flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-md border border-line bg-[#090b0f]">
                    {item.video_thumb_key ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={`/api/media/thumb/${item.video_id}`} alt="" className="size-full object-cover" loading="lazy" />
                    ) : (
                      <Clapperboard className="size-3.5 text-faint" />
                    )}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <p className="truncate text-[11.5px] text-ink">{item.video_title}</p>
                      {item.is_demo ? <DemoBadge compact /> : null}
                    </div>
                    <p className="truncate text-[10px] text-faint">
                      @{item.account_username} · {formatDateTime(item.published_at || item.scheduled_at)}
                    </p>
                  </div>
                  <div className="hidden items-center gap-2 sm:flex">
                    <PublicationStatusBadge status={item.status} />
                    {item.permalink ? (
                      <span className="text-[9.5px] text-accent-strong">Ver no Instagram</span>
                    ) : null}
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>

        <div className="space-y-3">
          <div className="card p-4 sm:p-5">
            <SectionHeading title="Saúde das contas" />
            <div className="mt-3 flex h-1.5 overflow-hidden rounded-full bg-white/[0.05]">
              <div
                className="bg-success"
                style={{ width: `${data.kpis.accounts ? (data.accountHealth.connected / data.kpis.accounts) * 100 : 0}%` }}
              />
              <div
                className="bg-warning"
                style={{ width: `${data.kpis.accounts ? (data.accountHealth.needs_attention / data.kpis.accounts) * 100 : 0}%` }}
              />
              <div
                className="bg-white/20"
                style={{ width: `${data.kpis.accounts ? (data.accountHealth.disconnected / data.kpis.accounts) * 100 : 0}%` }}
              />
            </div>
            <div className="mt-3 grid grid-cols-3 gap-2 text-center">
              <div className="rounded-lg border border-line bg-[#090b0f] py-2">
                <p className="font-mono text-sm text-success">{data.accountHealth.connected}</p>
                <p className="mt-0.5 text-[9px] text-faint">Conectadas</p>
              </div>
              <div className="rounded-lg border border-line bg-[#090b0f] py-2">
                <p className="font-mono text-sm text-warning">{data.accountHealth.needs_attention}</p>
                <p className="mt-0.5 text-[9px] text-faint">Atenção</p>
              </div>
              <div className="rounded-lg border border-line bg-[#090b0f] py-2">
                <p className="font-mono text-sm text-muted">{data.accountHealth.disconnected}</p>
                <p className="mt-0.5 text-[9px] text-faint">Desconectadas</p>
              </div>
            </div>
            {data.accountHealth.needs_attention > 0 ? (
              <Link href="/accounts?status=attention" className="mt-3 flex items-center gap-1.5 text-[10.5px] text-warning hover:underline">
                <TriangleAlert className="size-3" /> Resolver autorizações pendentes
              </Link>
            ) : null}
          </div>

          <div className="card p-4 sm:p-5">
            <SectionHeading title="Notificações" hint={`${data.notifications.filter((n) => !n.read_at).length} não lidas`} />
            <div className="mt-2 space-y-1">
              {data.notifications.length === 0 ? (
                <p className="py-4 text-center text-[10.5px] text-faint">Nenhuma notificação importante.</p>
              ) : (
                data.notifications.slice(0, 4).map((notification) => (
                  <div key={notification.id} className="flex items-start gap-2 rounded-lg px-1 py-1.5">
                    <span
                      className={cn(
                        "mt-1 size-1.5 shrink-0 rounded-full",
                        notification.type === "error"
                          ? "bg-danger"
                          : notification.type === "warning"
                            ? "bg-warning"
                            : notification.type === "success"
                              ? "bg-success"
                              : "bg-info",
                      )}
                    />
                    <div className="min-w-0">
                      <p className="text-[10.5px] font-medium text-ink">{notification.title}</p>
                      <p className="line-clamp-2 text-[10px] leading-relaxed text-faint">{notification.message}</p>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
