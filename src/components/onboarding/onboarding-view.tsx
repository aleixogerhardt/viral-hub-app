"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import useSWR from "swr";
import {
  ArrowRight,
  CalendarClock,
  Check,
  Circle,
  Clapperboard,
  Cloud,
  FlaskConical,
  Rocket,
  Send,
  Server,
  ShieldCheck,
  Sparkles,
  Users,
} from "lucide-react";
import type { DashboardData } from "@/lib/types";
import {
  Badge,
  EmptyState,
  PageHeader,
  ProgressBar,
  SectionHeading,
  Skeleton,
} from "@/components/ui/primitives";
import { Button } from "@/components/ui/button";
import { apiFetch } from "@/lib/client-api";
import { useToast } from "@/components/providers/toast";
import { cn } from "@/lib/utils";

interface SystemStatus {
  meta: { configured: boolean };
  storage: { ready: boolean; provider: "supabase" | "url" | "none" };
  worker: { online: boolean };
  database: { accounts: number; videos: number };
}

export function OnboardingView() {
  const router = useRouter();
  const { toast } = useToast();
  const { data: dashboard, isLoading, mutate: mutateDashboard } = useSWR<DashboardData>("/api/dashboard");
  const { data: system, mutate: mutateSystem } = useSWR<SystemStatus>("/api/system/status");
  const [finishing, setFinishing] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const setupComplete = !!system?.meta.configured && !!system?.storage.ready && (system?.database.accounts ?? 0) > 0;

  const steps = [
    {
      key: "meta",
      title: "Configure o app da Meta",
      description: "Defina META_APP_ID, META_APP_SECRET, APP_URL e a URL de callback no painel da Meta. Sem isso, contas reais não podem ser conectadas.",
      done: !!system?.meta.configured,
      href: "/settings?tab=meta",
      cta: "Configurar Meta",
      icon: Sparkles,
      detail: "Obrigatório para publicação real",
    },
    {
      key: "storage",
      title: "Prepare o armazenamento público",
      description: "A Meta precisa baixar o vídeo por HTTPS. Configure PUBLIC_MEDIA_BASE_URL ou Supabase Storage para liberar a publicação real.",
      done: !!system?.storage.ready,
      href: "/settings?tab=armazenamento",
      cta: "Configurar mídia",
      icon: Cloud,
      detail: "Obrigatório para publicação real",
    },
    {
      key: "accounts",
      title: "Conecte contas profissionais",
      description: "Use o OAuth oficial para vincular contas Business/Creator ligadas a uma Página do Facebook. Nenhuma senha do Instagram é solicitada.",
      done: !!dashboard?.onboarding.accounts,
      href: "/accounts",
      cta: "Conectar contas",
      icon: Users,
      detail: "Contas pessoais não são suportadas",
    },
    {
      key: "videos",
      title: "Adicione vídeos à biblioteca",
      description: "Envie MP4/MOV H.264. A plataforma extrai duração, resolução e miniatura automaticamente, e mantém os arquivos privados.",
      done: !!dashboard?.onboarding.videos,
      href: "/library",
      cta: "Enviar vídeos",
      icon: Clapperboard,
      detail: "Até 200 MB por arquivo",
    },
    {
      key: "publications",
      title: "Agende ou publique",
      description: "Escolha vídeos, contas e horários. O preflight valida limites, intervalos, duplicidades e configuração antes de criar a fila.",
      done: !!dashboard?.onboarding.publications,
      href: "/publish",
      cta: "Criar publicação",
      icon: Send,
      detail: "Você revisa tudo antes de confirmar",
    },
    {
      key: "worker",
      title: "Mantenha a automação ativa",
      description: "O worker processa a fila a cada poucos segundos. Sem ele, os agendamentos ficam parados. Em produção, use o worker persistente ou o endpoint de cron protegido.",
      done: !!system?.worker.online,
      href: "/settings?tab=geral",
      cta: "Ver operação",
      icon: Server,
      detail: "npm run worker",
    },
  ];

  const doneCount = steps.filter((step) => step.done).length;
  const progress = Math.round((doneCount / steps.length) * 100);
  const hasAnyData = !!dashboard && (dashboard.kpis.accounts > 0 || dashboard.kpis.videos > 0);

  async function finish() {
    setFinishing(true);
    try {
      await apiFetch("/api/auth/me", { method: "PATCH", body: JSON.stringify({ onboarding_completed: true }) });
      toast({ title: "Guia concluído", description: "O checklist do dashboard foi ocultado. Você pode reexibi-lo em Configurações.", variant: "success" });
      router.push("/dashboard");
      router.refresh();
    } catch (err) {
      toast({ title: "Não foi possível concluir", description: err instanceof Error ? err.message : undefined, variant: "error" });
    } finally {
      setFinishing(false);
    }
  }

  async function loadDemo() {
    setSeeding(true);
    try {
      const result = await apiFetch<{ accounts: number; videos: number; publications: number; alreadyExisted: boolean }>("/api/demo", {
        method: "POST",
        body: JSON.stringify({ action: "seed" }),
      });
      toast({
        title: result.alreadyExisted ? "Dados DEMO já existem" : "Dados DEMO carregados",
        description: result.alreadyExisted
          ? "Você já tem contas de demonstração no workspace."
          : `${result.accounts} contas e ${result.videos} vídeos simulados criados. Todo conteúdo está marcado como DEMO.`,
        variant: "success",
      });
      mutateDashboard();
      mutateSystem();
      router.refresh();
    } catch (err) {
      toast({ title: "Não foi possível carregar a demonstração", description: err instanceof Error ? err.message : undefined, variant: "error" });
    } finally {
      setSeeding(false);
    }
  }

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-20" />
        <Skeleton className="h-48" />
        <Skeleton className="h-72" />
      </div>
    );
  }

  if (!dashboard) {
    return (
      <div className="card">
        <EmptyState icon={Rocket} title="Não foi possível carregar o guia" description="Recarregue a página e tente novamente." />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Comece aqui"
        title="Primeiros passos no Viral Hub"
        description="Um caminho guiado para conectar contas, organizar o conteúdo e ativar a distribuição com a API oficial da Meta."
        actions={
          <Button variant="primary" size="sm" onClick={finish} loading={finishing}>
            <Check className="size-3.5" />
            Concluir guia
          </Button>
        }
      />

      <div className="card relative overflow-hidden p-5 sm:p-6">
        <div className="pointer-events-none absolute -right-24 -top-24 size-72 rounded-full bg-accent/[0.09] blur-3xl" />
        <div className="pointer-events-none absolute -bottom-28 left-1/3 size-64 rounded-full bg-info/[0.05] blur-3xl" />
        <div className="relative flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="max-w-xl">
            <div className="flex items-center gap-2">
              <span className="flex size-8 items-center justify-center rounded-lg border border-accent/25 bg-accent/10 text-accent-strong">
                <Rocket className="size-4" />
              </span>
              <p className="text-sm font-medium text-ink">Seu workspace em {doneCount} de {steps.length} etapas</p>
              <Badge tone={progress === 100 ? "success" : "accent"}>{progress}%</Badge>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-muted">
              {progress === 100
                ? "Tudo pronto! Sua operação está configurada. Crie uma publicação ou uma fila automática para começar."
                : "Conclua as etapas de Meta e armazenamento para liberar a publicação real. O guia abaixo mostra exatamente o que falta."}
            </p>
            <ProgressBar value={progress} className="mt-4 h-1.5 max-w-md" />
            <div className="mt-4 flex flex-wrap gap-2">
              <Link href="/publish" className="inline-flex">
                <Button variant="primary" size="sm"><Send className="size-3.5" /> Criar publicação</Button>
              </Link>
              <Link href="/plans" className="inline-flex">
                <Button variant="secondary" size="sm"><CalendarClock className="size-3.5" /> Criar fila automática</Button>
              </Link>
            </div>
          </div>
          <div className="grid w-full max-w-sm grid-cols-2 gap-2">
            <div className="rounded-lg border border-line bg-[#090b0f]/80 p-3">
              <p className="text-[9.5px] text-faint">Contas conectadas</p>
              <p className="mt-0.5 font-mono text-lg text-ink">{dashboard.kpis.accounts}</p>
            </div>
            <div className="rounded-lg border border-line bg-[#090b0f]/80 p-3">
              <p className="text-[9.5px] text-faint">Vídeos na biblioteca</p>
              <p className="mt-0.5 font-mono text-lg text-ink">{dashboard.kpis.videos}</p>
            </div>
            <div className="rounded-lg border border-line bg-[#090b0f]/80 p-3">
              <p className="text-[9.5px] text-faint">Agendadas</p>
              <p className="mt-0.5 font-mono text-lg text-info">{dashboard.kpis.scheduled + dashboard.kpis.pending}</p>
            </div>
            <div className="rounded-lg border border-line bg-[#090b0f]/80 p-3">
              <p className="text-[9.5px] text-faint">Publicadas</p>
              <p className="mt-0.5 font-mono text-lg text-success">{dashboard.kpis.published}</p>
            </div>
          </div>
        </div>
      </div>

      <div className="grid gap-3 lg:grid-cols-3">
        <div className="space-y-2.5 lg:col-span-2">
          <SectionHeading title="Roteiro de configuração" hint="na ordem recomendada" icon={Rocket} />
          {steps.map((step, index) => (
            <div
              key={step.key}
              className={cn(
                "card flex flex-col gap-3 p-4 transition sm:flex-row sm:items-start",
                step.done ? "border-success/15 bg-success/[0.015]" : "hover:border-line-strong",
              )}
            >
              <span
                className={cn(
                  "flex size-9 shrink-0 items-center justify-center rounded-lg border",
                  step.done ? "border-success/25 bg-success/10 text-success" : "border-line-strong bg-white/[0.03] text-faint",
                )}
              >
                {step.done ? <Check className="size-4" /> : <step.icon className="size-4" />}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-[9px] text-faint">{String(index + 1).padStart(2, "0")}</span>
                  <p className="text-[12.5px] font-medium text-ink">{step.title}</p>
                  {step.done ? <Badge tone="success" dot>Concluído</Badge> : <Badge tone="neutral">Pendente</Badge>}
                  <span className="ml-auto hidden text-[9px] text-faint sm:block">{step.detail}</span>
                </div>
                <p className="mt-1 max-w-2xl text-[10.5px] leading-relaxed text-faint">{step.description}</p>
              </div>
              <Link href={step.href} className="shrink-0">
                <Button variant={step.done ? "ghost" : "secondary"} size="sm">
                  {step.done ? "Revisar" : step.cta}
                  <ArrowRight className="size-3" />
                </Button>
              </Link>
            </div>
          ))}
        </div>

        <div className="space-y-3">
          {system && !setupComplete ? (
            <div className={cn("card p-4 sm:p-5", hasAnyData ? "" : "border-warning/20")}>
              <SectionHeading title="Explorar sem credenciais" hint="modo demonstração" icon={FlaskConical} />
              <p className="mt-2 text-[10.5px] leading-relaxed text-faint">
                Crie contas, vídeos e métricas simulados localmente para conhecer o produto. Tudo fica marcado como DEMO e nunca é enviado à Meta.
              </p>
              <Button variant="secondary" size="sm" className="mt-3 w-full" onClick={loadDemo} loading={seeding} disabled={!!dashboard.demo.active}>
                {dashboard.demo.active ? "Dados DEMO já carregados" : "Carregar dados DEMO"}
              </Button>
              {dashboard.demo.active ? (
                <Link href="/settings?tab=demo" className="mt-2 block text-center text-[10px] text-accent-strong hover:underline">
                  Gerenciar dados DEMO
                </Link>
              ) : null}
            </div>
          ) : null}

          <div className="card p-4 sm:p-5">
            <SectionHeading title="Antes de publicar de verdade" icon={ShieldCheck} />
            <ul className="mt-2 space-y-2">
              {[
                { label: "App Meta configurado", ok: !!system?.meta.configured },
                { label: "Armazenamento público HTTPS", ok: !!system?.storage.ready },
                { label: "Conta profissional conectada", ok: !!system?.database.accounts && !!dashboard.onboarding.accounts },
                { label: "Worker ou cron ativo", ok: !!system?.worker.online },
              ].map((item) => (
                <li key={item.label} className="flex items-center gap-2 text-[10.5px]">
                  {item.ok ? <Check className="size-3.5 text-success" /> : <Circle className="size-3.5 text-faint" />}
                  <span className={item.ok ? "text-muted" : "text-faint"}>{item.label}</span>
                </li>
              ))}
            </ul>
            <p className="mt-3 border-t border-line pt-2.5 text-[9.5px] leading-relaxed text-faint">
              A publicação real só é liberada quando todas as etapas acima estiverem concluídas.
            </p>
          </div>

          <div className="card p-4 sm:p-5">
            <SectionHeading title="Depois da configuração" icon={Sparkles} />
            <div className="mt-2 space-y-1.5">
              {[
                { label: "Distribuir em várias contas", href: "/publish" },
                { label: "Criar filas automáticas", href: "/plans" },
                { label: "Acompanhar o calendário", href: "/calendar" },
                { label: "Analisar métricas oficiais", href: "/analytics" },
                { label: "Gerar textos com IA", href: "/ai" },
              ].map((link) => (
                <Link key={link.href} href={link.href} className="flex items-center justify-between rounded-lg px-2 py-1.5 text-[10.5px] text-muted transition hover:bg-white/[0.03] hover:text-ink">
                  {link.label}
                  <ArrowRight className="size-3 text-faint" />
                </Link>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
