"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import useSWR from "swr";
import {
  AlertTriangle,
  ArrowRight,
  Hash,
  Heading1,
  Info,
  MessageSquareText,
  Send,
  Shuffle,
  Sparkles,
  Wand2,
} from "lucide-react";
import type { AccountWithStats, Category } from "@/lib/types";
import {
  Badge,
  CopyButton,
  EmptyState,
  PageHeader,
  SectionHeading,
} from "@/components/ui/primitives";
import { Button } from "@/components/ui/button";
import { Field, Select, Textarea } from "@/components/ui/form";
import { apiFetch } from "@/lib/client-api";
import { useToast } from "@/components/providers/toast";
import { cn } from "@/lib/utils";

type Tool = "caption" | "hashtags" | "titles" | "variations";

interface AiInfo {
  configured: boolean;
  provider: string;
  model: string;
  duplicateAlerts: { videoId: string; title: string; accounts: number; thumb_key: string | null }[];
}

interface AiResult {
  provider: "openai" | "template";
  model?: string;
  items: string[];
  notice?: string;
}

interface AccountsResponse {
  accounts: AccountWithStats[];
}

interface CategoriesResponse {
  categories: (Category & { video_count: number })[];
}

const TOOLS: { id: Tool; label: string; description: string; icon: typeof Sparkles }[] = [
  { id: "caption", label: "Legendas", description: "Gancho, contexto e CTA", icon: MessageSquareText },
  { id: "hashtags", label: "Hashtags", description: "Conjuntos relevantes", icon: Hash },
  { id: "titles", label: "Títulos", description: "Curtos para capa/legenda", icon: Heading1 },
  { id: "variations", label: "Variações", description: "Mesmo conteúdo, públicos diferentes", icon: Shuffle },
];

const TONES = ["engajador", "informativo", "divertido", "inspirador", "direto"];

export function AiStudio() {
  const router = useRouter();
  const { toast } = useToast();
  const { data: info } = useSWR<AiInfo>("/api/ai");
  const { data: accountData } = useSWR<AccountsResponse>("/api/accounts");
  const { data: categoryData } = useSWR<CategoriesResponse>("/api/categories");
  const [tool, setTool] = useState<Tool>("caption");
  const [topic, setTopic] = useState("");
  const [tone, setTone] = useState("engajador");
  const [categoryId, setCategoryId] = useState("all");
  const [accountId, setAccountId] = useState("all");
  const [count, setCount] = useState(3);
  const [result, setResult] = useState<AiResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [generating, setGenerating] = useState(false);

  const accounts = accountData?.accounts || [];
  const categories = categoryData?.categories || [];
  const selectedCategory = categories.find((category) => category.id === categoryId);
  const selectedAccount = accounts.find((account) => account.id === accountId);
  const activeTool = TOOLS.find((item) => item.id === tool) || TOOLS[0];

  const placeholder = useMemo(() => {
    switch (tool) {
      case "caption":
        return "Ex.: Reel mostrando 3 truques de produtividade para quem trabalha em casa";
      case "hashtags":
        return "Ex.: vídeo de receita rápida de café gelado para o público jovem";
      case "titles":
        return "Ex.: antes e depois de organizar uma despensa pequena";
      case "variations":
        return "Ex.: dicas de finanças pessoais para iniciantes";
    }
  }, [tool]);

  async function generate() {
    if (topic.trim().length < 2) {
      toast({ title: "Descreva o vídeo", description: "Inclua o tema ou conteúdo para gerar sugestões melhores.", variant: "warning" });
      return;
    }
    setGenerating(true);
    setError(null);
    try {
      const data = await apiFetch<AiResult>("/api/ai", {
        method: "POST",
        body: JSON.stringify({
          tool,
          topic: topic.trim(),
          tone,
          category: selectedCategory?.name,
          accountUsername: selectedAccount?.username,
          count,
        }),
      });
      setResult(data);
      if (data.provider === "template") {
        toast({ title: "Sugestões locais geradas", description: "Nenhum provedor de IA externo está configurado.", variant: "info" });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao gerar sugestões.");
      setResult(null);
    } finally {
      setGenerating(false);
    }
  }

  function useSuggestion(text: string) {
    try {
      if (tool === "hashtags") {
        window.localStorage.setItem("vh_draft_hashtags", text);
      } else {
        window.localStorage.setItem("vh_draft_caption", text);
      }
      toast({
        title: "Rascunho enviado para o compositor",
        description: tool === "hashtags" ? "As hashtags serão preenchidas no próximo agendamento." : "A legenda será preenchida no próximo agendamento.",
        variant: "success",
      });
      router.push("/publish");
    } catch {
      toast({ title: "Não foi possível abrir o compositor", variant: "error" });
    }
  }

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Conteúdo assistido"
        title="IA Studio"
        description="Crie legendas, hashtags, títulos e variações para seus Reels. Com um provedor configurado, o texto é gerado por IA; sem provedor, você vê sugestões locais claramente identificadas."
        actions={
          <Link href="/settings?tab=ia" className="inline-flex">
            <Button variant="secondary" size="sm">
              <Sparkles className="size-3.5" />
              Configurar provedor
            </Button>
          </Link>
        }
      />

      <div className={cn("card flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between", info?.configured ? "border-success/15" : "border-info/15")}>
        <div className="flex items-start gap-3">
          <span className={cn("flex size-9 shrink-0 items-center justify-center rounded-lg border", info?.configured ? "border-success/20 bg-success/10 text-success" : "border-info/20 bg-info/10 text-info")}>
            <Sparkles className="size-4" />
          </span>
          <div>
            <p className="text-xs font-medium text-ink">
              {info ? (info.configured ? "Provedor de IA conectado" : "Modo local — sem provedor de IA externo") : "Verificando provedor…"}
            </p>
            <p className="mt-0.5 max-w-2xl text-[10.5px] leading-relaxed text-faint">
              {info
                ? info.configured
                  ? `As solicitações usam o provedor compatível com OpenAI configurado (${info.model}). O tema do vídeo é enviado ao provedor para gerar o texto.`
                  : "As sugestões são geradas por modelos de texto locais a partir do seu tema. Nenhum dado é enviado a serviços externos."
                : "Carregando configuração de IA do servidor."}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <Badge tone={info?.configured ? "success" : "info"}>{info?.configured ? "IA externa ativa" : "Templates locais"}</Badge>
          {info?.configured ? <Badge tone="outline">sem promessa de viralização</Badge> : null}
        </div>
      </div>

      {info?.duplicateAlerts.length ? (
        <div className="card border-warning/20 p-4">
          <div className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" />
            <div className="min-w-0 flex-1">
              <p className="text-xs font-medium text-ink">Distribuição repetida detectada</p>
              <p className="mt-0.5 text-[10.5px] leading-relaxed text-faint">
                Estes vídeos estão em 3 ou mais contas nos últimos 30 dias. Variar o conteúdo e a legenda reduz a sensação de repetição no perfil.
              </p>
              <div className="mt-2 grid gap-1.5 sm:grid-cols-2">
                {info.duplicateAlerts.map((alert) => (
                  <div key={alert.videoId} className="flex items-center gap-2 rounded-lg border border-line bg-[#090b0f] p-2">
                    <span className="flex size-7 shrink-0 items-center justify-center overflow-hidden rounded border border-line bg-black">
                      {alert.thumb_key ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={`/api/media/thumb/${alert.videoId}`} alt="" className="size-full object-cover" />
                      ) : (
                        <AlertTriangle className="size-3 text-warning" />
                      )}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[10.5px] text-ink">{alert.title}</span>
                      <span className="block text-[9px] text-warning/80">{alert.accounts} contas</span>
                    </span>
                    <Link href={`/publish?videos=${alert.videoId}`} className="shrink-0 text-[9px] text-accent-strong hover:underline">
                      Reutilizar
                    </Link>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      ) : null}

      <div className="grid gap-3 xl:grid-cols-[minmax(340px,0.9fr)_minmax(420px,1.1fr)]">
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-1.5">
            {TOOLS.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setTool(item.id);
                  setResult(null);
                  setError(null);
                }}
                className={cn(
                  "flex items-start gap-2 rounded-xl border p-3 text-left transition",
                  tool === item.id
                    ? "border-accent/40 bg-accent/[0.07] shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]"
                    : "border-line bg-surface hover:border-line-strong hover:bg-white/[0.02]",
                )}
              >
                <span className={cn("flex size-7 shrink-0 items-center justify-center rounded-lg border", tool === item.id ? "border-accent/30 bg-accent/10 text-accent-strong" : "border-line bg-white/[0.025] text-faint")}>
                  <item.icon className="size-3.5" />
                </span>
                <span className="min-w-0">
                  <span className={cn("block text-[11.5px] font-medium", tool === item.id ? "text-ink" : "text-muted")}>{item.label}</span>
                  <span className="mt-0.5 block text-[9.5px] leading-snug text-faint">{item.description}</span>
                </span>
              </button>
            ))}
          </div>

          <div className="card space-y-4 p-4 sm:p-5">
            <SectionHeading title={`Gerar ${activeTool.label.toLowerCase()}`} hint={info?.configured ? "IA externa" : "modelo local"} icon={Wand2} />
            <Field label="Sobre o que é o vídeo?" hint={`${topic.length}/800`}>
              <Textarea
                value={topic}
                onChange={(event) => setTopic(event.target.value.slice(0, 800))}
                placeholder={placeholder}
                className="min-h-28"
                onKeyDown={(event) => {
                  if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
                    event.preventDefault();
                    void generate();
                  }
                }}
              />
            </Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Tom">
                <Select value={tone} onChange={(event) => setTone(event.target.value)}>
                  <option value="engajador">Engajador</option>
                  <option value="informativo">Informativo</option>
                  <option value="divertido">Divertido</option>
                  <option value="inspirador">Inspirador</option>
                  <option value="direto">Direto</option>
                </Select>
              </Field>
              <Field label="Quantidade">
                <Select value={String(count)} onChange={(event) => setCount(Number(event.target.value))}>
                  {[1, 2, 3, 4, 5].map((value) => (
                    <option key={value} value={value}>{value} sugestão(ões)</option>
                  ))}
                </Select>
              </Field>
              <Field label="Categoria" hint="opcional">
                <Select value={categoryId} onChange={(event) => setCategoryId(event.target.value)}>
                  <option value="all">Sem categoria</option>
                  {categories.map((category) => (
                    <option key={category.id} value={category.id}>{category.name}</option>
                  ))}
                </Select>
              </Field>
              <Field label="Conta" hint="opcional">
                <Select value={accountId} onChange={(event) => setAccountId(event.target.value)}>
                  <option value="all">Nenhuma conta</option>
                  {accounts.map((account) => (
                    <option key={account.id} value={account.id}>@{account.username}</option>
                  ))}
                </Select>
              </Field>
            </div>
            <div className="rounded-lg border border-line bg-[#090b0f] p-3">
              <p className="flex items-center gap-1.5 text-[10px] font-medium text-muted"><Info className="size-3.5 text-faint" /> Limites e transparência</p>
              <p className="mt-1 text-[10px] leading-relaxed text-faint">
                A IA não garante alcance nem viralização. Revise fatos, direitos autorais e adequação ao seu público antes de publicar. Nenhuma sugestão é publicada automaticamente.
              </p>
            </div>
            <Button variant="primary" className="w-full" onClick={generate} loading={generating} disabled={topic.trim().length < 2}>
              <Sparkles className="size-3.5" />
              {generating ? "Gerando sugestões…" : `Gerar ${activeTool.label.toLowerCase()}`}
            </Button>
            <p className="text-center text-[9px] text-faint">Ctrl + Enter para gerar</p>
          </div>
        </div>

        <div className="card flex min-h-[420px] flex-col p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <SectionHeading
              title="Sugestões"
              hint={result ? `${result.items.length} resultado(s)` : "revise antes de usar"}
              icon={Sparkles}
            />
            {result ? <Badge tone={result.provider === "openai" ? "success" : "info"}>{result.provider === "openai" ? "IA externa" : "Templates locais"}</Badge> : null}
          </div>

          {error ? (
            <EmptyState className="flex-1" icon={AlertTriangle} title="Não foi possível gerar" description={error} />
          ) : generating ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-3 py-16 text-center">
              <span className="flex size-12 items-center justify-center rounded-xl border border-accent/25 bg-accent/10">
                <Sparkles className="size-5 animate-pulse text-accent-strong" />
              </span>
              <p className="text-sm font-medium text-ink">Gerando sugestões…</p>
              <p className="max-w-xs text-[10.5px] leading-relaxed text-faint">
                {info?.configured ? "Consultando o provedor configurado. Isso pode levar alguns segundos." : "Montando opções com os modelos locais."}
              </p>
            </div>
          ) : !result ? (
            <EmptyState
              className="flex-1"
              icon={Wand2}
              title="Pronto para criar"
              description="Descreva o vídeo, escolha uma ferramenta e gere sugestões. Você pode copiar ou enviar direto para o compositor de agendamento."
            />
          ) : (
            <div className="mt-3 flex flex-1 flex-col space-y-2">
              {result.notice ? (
                <div className="flex items-start gap-2 rounded-lg border border-warning/20 bg-warning/[0.045] px-3 py-2 text-[10px] leading-relaxed text-warning/85">
                  <Info className="mt-0.5 size-3.5 shrink-0" />
                  {result.notice}
                </div>
              ) : null}
              <div className="max-h-[540px] flex-1 space-y-2 overflow-y-auto pr-0.5">
                {result.items.map((item, index) => (
                  <article key={index} className="rounded-lg border border-line bg-[#090b0f] p-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[9px] text-faint">#{String(index + 1).padStart(2, "0")}</span>
                      <CopyButton value={item} />
                    </div>
                    <p className="mt-2 whitespace-pre-wrap text-[11.5px] leading-relaxed text-muted">{item}</p>
                    <div className="mt-2.5 flex justify-end border-t border-line pt-2">
                      <button
                        type="button"
                        onClick={() => useSuggestion(item)}
                        className="inline-flex items-center gap-1.5 rounded-md border border-accent/25 bg-accent/10 px-2.5 py-1 text-[10px] font-medium text-accent-strong transition hover:bg-accent/15"
                      >
                        <Send className="size-3" />
                        {tool === "hashtags" ? "Usar no agendamento" : tool === "titles" ? "Usar como legenda" : "Usar no agendamento"}
                        <ArrowRight className="size-3" />
                      </button>
                    </div>
                  </article>
                ))}
              </div>
              <div className="flex items-center justify-between border-t border-line pt-3 text-[9.5px] text-faint">
                <span>{result.model ? `Modelo: ${result.model}` : `Provedor: ${result.provider}`}</span>
                <button type="button" onClick={generate} disabled={generating} className="text-accent-strong hover:underline">
                  Gerar novamente
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        {[
          { title: "Revise o contexto", text: "A IA não conhece o seu negócio. Ajuste nomes, ofertas, datas e tom antes de publicar." },
          { title: "Sem promessas falsas", text: "Evite prometer viralização, ganhos ou resultados garantidos — além de enganoso, vai contra as diretrizes." },
          { title: "Uma conta por vez", text: "Use variações por público/conta em vez de repetir exatamente a mesma legenda em toda a rede." },
        ].map((tip) => (
          <div key={tip.title} className="card p-4">
            <p className="flex items-center gap-1.5 text-[11px] font-medium text-ink"><Info className="size-3.5 text-accent-strong" /> {tip.title}</p>
            <p className="mt-1 text-[10px] leading-relaxed text-faint">{tip.text}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
