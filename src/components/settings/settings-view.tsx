"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import useSWR from "swr";
import {
  AlertTriangle,
  CheckCircle2,
  Cloud,
  Database,
  ExternalLink,
  FlaskConical,
  HardDrive,
  Info,
  KeyRound,
  LockKeyhole,
  LogOut,
  Play,
  RefreshCw,
  Server,
  Settings2,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserRound,
  Video,
} from "lucide-react";
import type { SessionUser, UserSettings } from "@/lib/types";
import {
  Badge,
  CopyButton,
  EmptyState,
  PageHeader,
  SectionHeading,
  Skeleton,
  Tabs,
} from "@/components/ui/primitives";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/form";
import { ConfirmDialog } from "@/components/ui/modal";
import { apiFetch, ApiError } from "@/lib/client-api";
import { useToast } from "@/components/providers/toast";
import { formatFull } from "@/lib/time";
import { relativeTime } from "@/lib/format";
import { cn } from "@/lib/utils";

type Tab = "geral" | "perfil" | "meta" | "armazenamento" | "ia" | "demo" | "seguranca" | "sobre";

interface MeResponse {
  user: SessionUser;
  settings: UserSettings;
  unreadNotifications: number;
}

interface QueueStatus {
  worker: { online: boolean; lastSeenAt: string | null; workers: number };
  byStatus: Record<string, number>;
  next: {
    id: string;
    scheduled_at: string;
    status: string;
    video_title: string;
    account_username: string;
  }[];
  settings: UserSettings;
}

interface SystemStatus {
  app: { name: string; version: string; appUrl: string; timezone: string; maxUploadMb: number };
  meta: { configured: boolean; apiVersion: string; loginMode: "config_id" | "scope"; missing: string[]; redirectUri: string; notes: string[] };
  storage: { provider: "supabase" | "url" | "none"; ready: boolean; publicBaseConfigured: boolean; supabaseConfigured: boolean };
  security: { encryptionKeyFromEnv: boolean; localKeyFile: boolean; cronConfigured: boolean };
  ai: { configured: boolean; provider: string; model: string };
  worker: { online: boolean; lastSeenAt: string | null; workers: number };
  database: {
    persistent: boolean;
    accounts: number;
    videos: number;
    publications: number;
    demoAccounts: number;
    demoVideos: number;
  };
}

const TABS: { value: Tab; label: string; icon: typeof Settings2 }[] = [
  { value: "geral", label: "Geral", icon: Settings2 },
  { value: "perfil", label: "Perfil", icon: UserRound },
  { value: "meta", label: "Meta / Instagram", icon: Sparkles },
  { value: "armazenamento", label: "Armazenamento", icon: HardDrive },
  { value: "ia", label: "IA", icon: Sparkles },
  { value: "demo", label: "Demo", icon: FlaskConical },
  { value: "seguranca", label: "Segurança", icon: ShieldCheck },
  { value: "sobre", label: "Sobre", icon: Info },
];

const STORAGE_LABELS: Record<string, string> = {
  supabase: "Supabase Storage",
  url: "URL pública própria",
  none: "Não configurado",
};

export function SettingsView() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const tabParam = searchParams.get("tab") as Tab | null;
  const { data: me, isLoading: meLoading, mutate: mutateMe } = useSWR<MeResponse>("/api/auth/me");
  const { data: system, isLoading: systemLoading, mutate: mutateSystem } = useSWR<SystemStatus>("/api/system/status");
  const { data: queue, mutate: mutateQueue } = useSWR<QueueStatus>("/api/queue/status", { refreshInterval: 15000 });

  // A aba Demo só aparece quando ainda falta configuração real ou quando há
  // dados simulados para gerenciar. Em um workspace já configurado e limpo,
  // ela fica completamente fora da interface.
  const demoAvailable =
    !!system &&
    (!system.meta.configured ||
      !system.storage.ready ||
      system.database.accounts === 0 ||
      system.database.demoAccounts > 0 ||
      system.database.demoVideos > 0);
  const visibleTabs = TABS.filter((item) => item.value !== "demo" || demoAvailable);
  const tab: Tab = visibleTabs.some((item) => item.value === tabParam) ? (tabParam as Tab) : "geral";

  function setTab(next: Tab) {
    router.replace(`/settings?tab=${next}`, { scroll: false });
  }

  function refreshAll() {
    mutateMe();
    mutateSystem();
    mutateQueue();
    router.refresh();
  }

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Configuração"
        title="Configurações"
        description="Preferências de publicação, integração oficial com a Meta, armazenamento, IA e segurança. Credenciais sensíveis ficam apenas no servidor."
      />

      <Tabs
        value={tab}
        onChange={setTab}
        size="md"
        options={visibleTabs.map((item) => ({
          value: item.value,
          label: (
            <span className="flex items-center gap-1.5">
              <item.icon className="size-3.5" />
              {item.label}
            </span>
          ),
        }))}
      />

      {meLoading || systemLoading ? (
        <div className="space-y-3">
          <Skeleton className="h-40 rounded-xl" />
          <Skeleton className="h-56 rounded-xl" />
        </div>
      ) : !me || !system ? (
        <div className="card">
          <EmptyState icon={AlertTriangle} title="Não foi possível carregar as configurações" description="Recarregue a página e tente novamente." />
        </div>
      ) : (
        <>
          {tab === "geral" ? (
            <GeneralTab
              key={me.settings.updated_at}
              settings={me.settings}
              queue={queue}
              system={system}
              onSaved={() => {
                mutateMe();
                mutateQueue();
              }}
              onProcessed={refreshAll}
            />
          ) : null}
          {tab === "perfil" ? (
            <ProfileTab
              user={me.user}
              onSaved={() => {
                mutateMe();
                router.refresh();
              }}
            />
          ) : null}
          {tab === "meta" ? <MetaTab system={system} /> : null}
          {tab === "armazenamento" ? <StorageTab system={system} /> : null}
          {tab === "ia" ? <AiTab system={system} /> : null}
          {tab === "demo" ? (
            <DemoTab
              system={system}
              onChanged={() => {
                refreshAll();
              }}
            />
          ) : null}
          {tab === "seguranca" ? <SecurityTab system={system} /> : null}
          {tab === "sobre" ? <AboutTab system={system} /> : null}
        </>
      )}
    </div>
  );
}

/* ─── Geral ─────────────────────────────────────────────────────────────── */

function GeneralTab({
  settings,
  queue,
  system,
  onSaved,
  onProcessed,
}: {
  settings: UserSettings;
  queue?: QueueStatus;
  system: SystemStatus;
  onSaved: () => void;
  onProcessed: () => void;
}) {
  const [limit, setLimit] = useState(settings.posting_limit_24h);
  const [interval, setInterval] = useState(settings.min_interval_minutes);
  const [hashtags, setHashtags] = useState(settings.default_hashtags);
  const [saving, setSaving] = useState(false);
  const [processing, setProcessing] = useState(false);
  const { toast } = useToast();

  async function save() {
    setSaving(true);
    try {
      await apiFetch("/api/settings", {
        method: "PATCH",
        body: JSON.stringify({
          posting_limit_24h: Math.max(1, Math.min(50, limit)),
          min_interval_minutes: Math.max(5, Math.min(720, interval)),
          default_hashtags: hashtags,
        }),
      });
      toast({ title: "Preferências salvas", description: "As novas regras valem para os próximos processamentos da fila.", variant: "success" });
      onSaved();
    } catch (err) {
      toast({ title: "Não foi possível salvar", description: err instanceof Error ? err.message : undefined, variant: "error" });
    } finally {
      setSaving(false);
    }
  }

  async function processNow() {
    setProcessing(true);
    try {
      const result = await apiFetch<{ processed: number; published: number; failed: number; waiting: number; deferred: number }>("/api/queue/process", {
        method: "POST",
        body: JSON.stringify({ limit: 5 }),
      });
      toast({
        title: "Processamento executado",
        description: `${result.processed} item(ns) analisado(s) · ${result.published} publicado(s) · ${result.failed} falha(s) · ${result.waiting} aguardando.`,
        variant: result.failed > 0 ? "warning" : "success",
      });
      onProcessed();
    } catch (err) {
      toast({ title: "Não foi possível processar a fila", description: err instanceof Error ? err.message : undefined, variant: "error" });
    } finally {
      setProcessing(false);
    }
  }

  const pending = (queue?.byStatus?.scheduled || 0) + (queue?.byStatus?.queued || 0) + (queue?.byStatus?.processing || 0);
  const workerOnline = queue?.worker.online ?? system.worker.online;

  return (
    <div className="grid gap-3 lg:grid-cols-3">
      <div className="card space-y-4 p-4 sm:p-5 lg:col-span-2">
        <SectionHeading title="Preferências de publicação" hint="aplicadas pela fila" icon={Settings2} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Limite de publicações por conta" hint="a cada 24h">
            <Input type="number" min={1} max={50} value={limit} onChange={(event) => setLimit(Number(event.target.value) || 1)} />
            <p className="text-[10px] leading-relaxed text-faint">
              A Meta permite até 50 posts/24h por conta. O Viral Hub usa um limite conservador (padrão 20).
            </p>
          </Field>
          <Field label="Intervalo mínimo entre posts" hint="minutos">
            <Input type="number" min={5} max={720} value={interval} onChange={(event) => setInterval(Number(event.target.value) || 5)} />
            <p className="text-[10px] leading-relaxed text-faint">
              A fila espaça automaticamente publicações da mesma conta para evitar rajadas.
            </p>
          </Field>
        </div>
        <Field label="Hashtags padrão" hint="opcional">
          <Textarea value={hashtags} onChange={(event) => setHashtags(event.target.value)} maxLength={1000} className="min-h-20" placeholder="#reels #conteudo" />
          <div className="flex justify-end text-[9.5px] text-faint">{hashtags.length}/1000</div>
        </Field>
        <div className="flex items-center justify-between gap-3 border-t border-line pt-3">
          <div>
            <p className="text-[10px] text-faint">Fuso horário</p>
            <p className="font-mono text-[11px] text-muted">{settings.timezone}</p>
          </div>
          <Button variant="primary" size="sm" onClick={save} loading={saving}>
            Salvar preferências
          </Button>
        </div>
      </div>

      <div className="space-y-3">
        <div className={cn("card p-4 sm:p-5", workerOnline ? "border-success/15" : "border-warning/20 bg-warning/[0.025]")}>
          <div className="flex items-start justify-between gap-2">
            <SectionHeading title="Automação" hint={workerOnline ? "worker online" : "worker offline"} icon={Server} />
            <Badge tone={workerOnline ? "success" : "warning"} dot>{workerOnline ? "Ativa" : "Pausada"}</Badge>
          </div>
          <div className="mt-3 space-y-2 text-[10.5px]">
            <div className="flex items-center justify-between">
              <span className="text-faint">Último heartbeat</span>
              <span className="text-muted">{queue?.worker.lastSeenAt ? relativeTime(queue.worker.lastSeenAt) : "Nunca"}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-faint">Pendentes</span>
              <span className="font-mono text-ink">{pending}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-faint">Falhas</span>
              <span className={cn("font-mono", (queue?.byStatus?.failed || 0) > 0 ? "text-danger" : "text-muted")}>{queue?.byStatus?.failed || 0}</span>
            </div>
          </div>
          {!workerOnline ? (
            <div className="mt-3 rounded-lg border border-warning/15 bg-black/20 p-2.5 text-[10px] leading-relaxed text-warning/85">
              Inicie o worker em um terminal separado:
              <code className="mt-1 block rounded bg-black/40 px-1.5 py-1 font-mono text-[10px] text-warning">npm run worker</code>
            </div>
          ) : null}
          <Button variant="secondary" size="sm" className="mt-3 w-full" onClick={processNow} loading={processing}>
            <Play className="size-3.5" />
            Processar fila agora
          </Button>
          <p className="mt-2 text-[9.5px] leading-relaxed text-faint">
            O processamento manual também respeita limites, intervalo e estado dos containers. Para operação contínua, mantenha o worker ativo.
          </p>
        </div>

        <div className="card p-4 sm:p-5">
          <SectionHeading title="Workspace" hint="dados locais" icon={Database} />
          <div className="mt-3 grid grid-cols-2 gap-2">
            {[
              { label: "Contas", value: system.database.accounts },
              { label: "Vídeos", value: system.database.videos },
              { label: "Publicações", value: system.database.publications },
              ...(system.database.demoAccounts + system.database.demoVideos > 0
                ? [{ label: "DEMO", value: system.database.demoAccounts + system.database.demoVideos }]
                : []),
            ].map((item) => (
              <div key={item.label} className="rounded-lg border border-line bg-[#090b0f] p-2.5">
                <p className="text-[9px] text-faint">{item.label}</p>
                <p className="mt-0.5 font-mono text-sm text-ink">{item.value}</p>
              </div>
            ))}
          </div>
          <p className="mt-2 text-[9.5px] leading-relaxed text-faint">
            Banco SQLite persistente em <code className="font-mono text-muted">.data/viralhub.db</code>. Configure um volume em produção.
          </p>
        </div>
      </div>
    </div>
  );
}

/* ─── Perfil ────────────────────────────────────────────────────────────── */

function ProfileTab({ user, onSaved }: { user: SessionUser; onSaved: () => void }) {
  const [name, setName] = useState(user.name);
  const [savingName, setSavingName] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [savingPassword, setSavingPassword] = useState(false);
  const [revokeOpen, setRevokeOpen] = useState(false);
  const [revoking, setRevoking] = useState(false);
  const { toast } = useToast();
  const router = useRouter();

  async function saveName() {
    if (name.trim().length < 2) return;
    setSavingName(true);
    try {
      await apiFetch("/api/auth/me", { method: "PATCH", body: JSON.stringify({ name: name.trim() }) });
      toast({ title: "Perfil atualizado", variant: "success" });
      onSaved();
    } catch (err) {
      toast({ title: "Não foi possível atualizar", description: err instanceof Error ? err.message : undefined, variant: "error" });
    } finally {
      setSavingName(false);
    }
  }

  async function changePassword() {
    if (newPassword.length < 10) {
      toast({ title: "A nova senha precisa ter ao menos 10 caracteres", variant: "warning" });
      return;
    }
    if (newPassword !== confirmPassword) {
      toast({ title: "As senhas não coincidem", variant: "warning" });
      return;
    }
    setSavingPassword(true);
    try {
      await apiFetch("/api/auth/password", {
        method: "POST",
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      toast({ title: "Senha alterada", description: "Outras sessões foram encerradas e a atual foi renovada.", variant: "success" });
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
    } catch (err) {
      toast({ title: "Não foi possível alterar a senha", description: err instanceof Error ? err.message : undefined, variant: "error" });
    } finally {
      setSavingPassword(false);
    }
  }

  async function revokeSessions() {
    setRevoking(true);
    try {
      await apiFetch("/api/auth/password", { method: "DELETE" });
      window.location.href = "/login";
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        window.location.href = "/login";
        return;
      }
      toast({ title: "Não foi possível encerrar as sessões", description: err instanceof Error ? err.message : undefined, variant: "error" });
      setRevoking(false);
    }
  }

  async function reopenOnboarding() {
    try {
      await apiFetch("/api/auth/me", { method: "PATCH", body: JSON.stringify({ onboarding_completed: false }) });
      toast({ title: "Checklist reativado", description: "O guia de primeiros passos voltará a aparecer no dashboard.", variant: "success" });
      onSaved();
    } catch (err) {
      toast({ title: "Não foi possível reativar", description: err instanceof Error ? err.message : undefined, variant: "error" });
    }
  }

  return (
    <div className="grid gap-3 lg:grid-cols-2">
      <div className="card space-y-4 p-4 sm:p-5">
        <SectionHeading title="Dados do perfil" icon={UserRound} />
        <Field label="Nome">
          <Input value={name} onChange={(event) => setName(event.target.value)} maxLength={80} />
        </Field>
        <Field label="E-mail" description="O e-mail identifica sua conta e não pode ser alterado por aqui.">
          <Input value={user.email} disabled />
        </Field>
        <div className="grid grid-cols-2 gap-2 rounded-lg border border-line bg-[#090b0f] p-3 text-[10px]">
          <div>
            <p className="text-faint">Função</p>
            <p className="mt-0.5 text-muted">{user.role === "admin" ? "Administrador" : "Membro"}</p>
          </div>
          <div>
            <p className="text-faint">Criado em</p>
            <p className="mt-0.5 text-muted">{formatFull(user.created_at)}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
          <button type="button" onClick={reopenOnboarding} className="text-[10px] text-accent-strong hover:underline">
            Reexibir guia de primeiros passos
          </button>
          <Button variant="primary" size="sm" onClick={saveName} loading={savingName} disabled={name.trim().length < 2}>
            Salvar perfil
          </Button>
        </div>
      </div>

      <div className="card space-y-4 p-4 sm:p-5">
        <SectionHeading title="Senha e sessões" icon={LockKeyhole} />
        <Field label="Senha atual">
          <Input type="password" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} autoComplete="current-password" />
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Nova senha" hint="mín. 10">
            <Input type="password" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} autoComplete="new-password" />
          </Field>
          <Field label="Confirmar nova senha">
            <Input type="password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} autoComplete="new-password" />
          </Field>
        </div>
        <div className="flex justify-end">
          <Button variant="primary" size="sm" onClick={changePassword} loading={savingPassword} disabled={!currentPassword || newPassword.length < 10 || newPassword !== confirmPassword}>
            Alterar senha
          </Button>
        </div>
        <div className="rounded-lg border border-danger/15 bg-danger/[0.03] p-3">
          <p className="text-[10.5px] font-medium text-danger">Encerrar todas as sessões</p>
          <p className="mt-1 text-[10px] leading-relaxed text-faint">
            Remove todas as sessões ativas, incluindo este navegador. Você precisará entrar novamente.
          </p>
          <Button variant="danger" size="xs" className="mt-2" onClick={() => setRevokeOpen(true)}>
            <LogOut className="size-3" /> Sair de todos os dispositivos
          </Button>
        </div>
      </div>

      <ConfirmDialog
        open={revokeOpen}
        onClose={() => setRevokeOpen(false)}
        onConfirm={revokeSessions}
        loading={revoking}
        destructive
        title="Encerrar todas as sessões?"
        description="Você será desconectado imediatamente e precisará fazer login novamente em todos os dispositivos."
        confirmLabel="Encerrar sessões"
      />
    </div>
  );
}

/* ─── Meta ──────────────────────────────────────────────────────────────── */

function MetaTab({ system }: { system: SystemStatus }) {
  const { meta, storage } = system;
  return (
    <div className="grid gap-3 lg:grid-cols-3">
      <div className="card space-y-4 p-4 sm:p-5 lg:col-span-2">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <SectionHeading title="Integração oficial com a Meta" hint="Instagram Graph API" icon={Sparkles} />
          <Badge tone={meta.configured ? "success" : "warning"} dot>{meta.configured ? "Configurada" : "Pendente"}</Badge>
        </div>
        <p className="text-[11px] leading-relaxed text-muted">
          O Viral Hub usa somente a API oficial do Instagram para publicar Reels. Credenciais são lidas no servidor e nunca são enviadas ao navegador.
        </p>
        <dl className="grid gap-2 sm:grid-cols-2">
          <div className="rounded-lg border border-line bg-[#090b0f] p-3">
            <dt className="text-[9.5px] text-faint">Versão da API</dt>
            <dd className="mt-0.5 font-mono text-[11px] text-ink">{meta.apiVersion}</dd>
          </div>
          <div className="rounded-lg border border-line bg-[#090b0f] p-3">
            <dt className="text-[9.5px] text-faint">Modo de login</dt>
            <dd className="mt-0.5 text-[11px] text-ink">
              {meta.loginMode === "config_id" ? "Facebook Login for Business (config_id)" : "Facebook Login (scope)"}
            </dd>
          </div>
          <div className="rounded-lg border border-line bg-[#090b0f] p-3 sm:col-span-2">
            <dt className="text-[9.5px] text-faint">Variáveis ausentes</dt>
            <dd className="mt-0.5 text-[11px] text-ink">{meta.missing.length ? meta.missing.join(", ") : "Nenhuma"}</dd>
          </div>
          <div className="rounded-lg border border-line bg-[#090b0f] p-3 sm:col-span-2">
            <dt className="flex items-center justify-between gap-2 text-[9.5px] text-faint">
              Redirect URI (cadastre no app da Meta)
              <CopyButton value={meta.redirectUri} />
            </dt>
            <dd className="mt-1 break-all font-mono text-[10.5px] text-muted">{meta.redirectUri}</dd>
          </div>
        </dl>
        {meta.loginMode === "scope" ? (
          <p className="text-[10px] leading-relaxed text-faint">
            Apps criados recentemente pela Meta podem exigir <code className="font-mono">META_CONFIG_ID</code>. Se o Facebook exibir
            “Invalid Scopes”, crie uma configuração em <strong>Facebook Login for Business → Configurations</strong> e defina essa variável.
          </p>
        ) : null}
        {!meta.configured ? (
          <div className="rounded-lg border border-warning/20 bg-warning/[0.045] p-3">
            <p className="text-[10.5px] font-medium text-warning">Defina as variáveis no servidor</p>
            <pre className="mt-2 overflow-x-auto rounded bg-black/40 p-2 font-mono text-[10px] leading-relaxed text-muted">{`META_APP_ID=...\nMETA_APP_SECRET=...\nMETA_API_VERSION=${meta.apiVersion}\nAPP_URL=${system.app.appUrl}`}</pre>
            <p className="mt-2 text-[10px] leading-relaxed text-warning/80">Reinicie o servidor após alterar o .env. Por segurança, não é possível editar segredos por esta interface.</p>
          </div>
        ) : (
          <div className="flex flex-wrap gap-2">
            <a href="/api/meta/oauth/start" className="inline-flex h-8.5 items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-[linear-gradient(180deg,#8f80ff,#6d5cf0)] px-3 text-xs font-medium text-white transition hover:brightness-110">
              <ExternalLink className="size-3.5" /> Conectar conta do Instagram
            </a>
            <Link href="/accounts" className="inline-flex h-8.5 items-center justify-center gap-1.5 rounded-lg border border-line px-3 text-xs text-muted transition hover:border-line-strong hover:text-ink">
              Gerenciar contas
            </Link>
          </div>
        )}
        <div className="border-t border-line pt-3">
          <p className="mb-2 text-[10.5px] font-medium text-ink">Requisitos para publicar</p>
          <ul className="space-y-1.5">
            {meta.notes.map((note) => (
              <li key={note} className="flex items-start gap-2 text-[10px] leading-relaxed text-faint">
                <span className="mt-1 size-1 shrink-0 rounded-full bg-faint" />
                {note}
              </li>
            ))}
          </ul>
        </div>
      </div>

      <div className="space-y-3">
        <div className={cn("card p-4 sm:p-5", storage.ready ? "border-success/15" : "border-warning/20")}>
          <SectionHeading title="Entrega de mídia" hint={STORAGE_LABELS[storage.provider]} icon={Cloud} />
          <div className="mt-3 flex items-center justify-between text-[10.5px]">
            <span className="text-faint">Status</span>
            <Badge tone={storage.ready ? "success" : "warning"} dot>{storage.ready ? "Pronto" : "Não pronto"}</Badge>
          </div>
          <p className="mt-2 text-[10px] leading-relaxed text-faint">
            A Meta precisa baixar o vídeo por uma URL pública HTTPS temporária durante o processamento do Reel. Sem isso, a publicação real é bloqueada na pré-checagem.
          </p>
          <Link href="/settings?tab=armazenamento" className="mt-2 inline-block text-[10px] text-accent-strong hover:underline">
            Configurar armazenamento
          </Link>
        </div>
        <div className="card p-4 sm:p-5">
          <SectionHeading title="Contas elegíveis" icon={UserRound} />
          <p className="mt-2 text-[10px] leading-relaxed text-faint">
            Use contas profissionais (Business/Creator) vinculadas a uma Página do Facebook. Contas pessoais não oferecem publicação via API oficial.
          </p>
          <Link href="/accounts" className="mt-2 inline-block text-[10px] text-accent-strong hover:underline">
            Ver minhas contas
          </Link>
        </div>
      </div>
    </div>
  );
}

/* ─── Armazenamento ─────────────────────────────────────────────────────── */

function StorageTab({ system }: { system: SystemStatus }) {
  const { storage } = system;
  return (
    <div className="grid gap-3 lg:grid-cols-2">
      <div className="card space-y-4 p-4 sm:p-5">
        <div className="flex items-start justify-between gap-2">
          <SectionHeading title="Armazenamento público de mídia" hint="exigido pela Meta" icon={HardDrive} />
          <Badge tone={storage.ready ? "success" : "warning"} dot>{storage.ready ? "Pronto" : "Pendente"}</Badge>
        </div>
        <div className="space-y-2">
          <div className="flex items-center justify-between rounded-lg border border-line bg-[#090b0f] px-3 py-2.5">
            <span className="text-[10.5px] text-faint">Provedor ativo</span>
            <span className="text-[11px] text-ink">{STORAGE_LABELS[storage.provider]}</span>
          </div>
          <div className="flex items-center justify-between rounded-lg border border-line bg-[#090b0f] px-3 py-2.5">
            <span className="text-[10.5px] text-faint">PUBLIC_MEDIA_BASE_URL</span>
            <Badge tone={storage.publicBaseConfigured ? "success" : "neutral"}>{storage.publicBaseConfigured ? "definida" : "vazia"}</Badge>
          </div>
          <div className="flex items-center justify-between rounded-lg border border-line bg-[#090b0f] px-3 py-2.5">
            <span className="text-[10.5px] text-faint">Supabase Storage</span>
            <Badge tone={storage.supabaseConfigured ? "success" : "neutral"}>{storage.supabaseConfigured ? "configurado" : "não configurado"}</Badge>
          </div>
          <div className="flex items-center justify-between rounded-lg border border-line bg-[#090b0f] px-3 py-2.5">
            <span className="text-[10.5px] text-faint">Limite de upload</span>
            <span className="font-mono text-[11px] text-muted">{system.app.maxUploadMb} MB</span>
          </div>
        </div>
        <div className="rounded-lg border border-line bg-[#090b0f] p-3">
          <p className="text-[10px] font-medium text-muted">Como funciona</p>
          <p className="mt-1 text-[10px] leading-relaxed text-faint">
            Os arquivos ficam privados em <code className="font-mono">.data/uploads</code>. A reprodução local exige sessão autenticada. Para publicar, o servidor gera uma URL assinada temporária para a Meta buscar o vídeo.
          </p>
        </div>
        <p className="text-[10px] leading-relaxed text-faint">
          Em produção, use um volume persistente ou Supabase Storage. Plataformas serverless com disco efêmero (como Vercel) não mantêm os arquivos locais entre execuções.
        </p>
      </div>

      <div className="space-y-3">
        <div className="card space-y-3 p-4 sm:p-5">
          <SectionHeading title="Opção A · URL pública própria" hint="HTTPS" icon={Cloud} />
          <p className="text-[10px] leading-relaxed text-faint">
            Aponte um domínio HTTPS para a aplicação e defina a variável abaixo. O endpoint <code className="font-mono text-muted">/api/media/public/...</code> serve arquivos com assinatura HMAC e expiração curta.
          </p>
          <pre className="overflow-x-auto rounded-lg border border-line bg-black/40 p-2.5 font-mono text-[10px] leading-relaxed text-muted">{`PUBLIC_MEDIA_BASE_URL=https://seu-dominio.com\nAPP_URL=https://seu-dominio.com`}</pre>
          <p className="text-[10px] leading-relaxed text-faint">
            Em desenvolvimento, um túnel HTTPS (por exemplo ngrok ou Cloudflare Tunnel) pode ser usado apenas para testes.
          </p>
        </div>
        <div className="card space-y-3 p-4 sm:p-5">
          <SectionHeading title="Opção B · Supabase Storage" hint="recomendado em serverless" icon={Database} />
          <p className="text-[10px] leading-relaxed text-faint">
            Crie um bucket privado e configure as variáveis. O servidor envia o vídeo e gera uma URL assinada para a Meta; a service role nunca vai ao navegador.
          </p>
          <pre className="overflow-x-auto rounded-lg border border-line bg-black/40 p-2.5 font-mono text-[10px] leading-relaxed text-muted">{`SUPABASE_URL=https://xxxx.supabase.co\nSUPABASE_SERVICE_ROLE_KEY=...\nSUPABASE_MEDIA_BUCKET=viralhub-media`}</pre>
        </div>
      </div>
    </div>
  );
}

/* ─── IA ────────────────────────────────────────────────────────────────── */

function AiTab({ system }: { system: SystemStatus }) {
  return (
    <div className="grid gap-3 lg:grid-cols-3">
      <div className="card space-y-4 p-4 sm:p-5 lg:col-span-2">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <SectionHeading title="Provedor de IA" hint="opcional" icon={Sparkles} />
          <Badge tone={system.ai.configured ? "success" : "info"} dot>{system.ai.configured ? "Configurado" : "Templates locais"}</Badge>
        </div>
        <p className="text-[11px] leading-relaxed text-muted">
          O IA Studio pode usar um provedor compatível com a API OpenAI para gerar legendas, hashtags, títulos e variações. Sem chave configurada, ele usa modelos locais de texto e identifica isso claramente.
        </p>
        <div className="grid gap-2 sm:grid-cols-2">
          <div className="rounded-lg border border-line bg-[#090b0f] p-3">
            <p className="text-[9.5px] text-faint">Endpoint</p>
            <p className="mt-0.5 break-all font-mono text-[10.5px] text-muted">{system.ai.provider}</p>
          </div>
          <div className="rounded-lg border border-line bg-[#090b0f] p-3">
            <p className="text-[9.5px] text-faint">Modelo</p>
            <p className="mt-0.5 font-mono text-[10.5px] text-muted">{system.ai.model}</p>
          </div>
        </div>
        <pre className="overflow-x-auto rounded-lg border border-line bg-black/40 p-2.5 font-mono text-[10px] leading-relaxed text-muted">{`OPENAI_API_KEY=...\nOPENAI_BASE_URL=https://api.openai.com/v1\nOPENAI_MODEL=gpt-4.1-mini`}</pre>
        <p className="text-[10px] leading-relaxed text-faint">
          O texto do tema é enviado ao provedor apenas quando uma chave está configurada. Nunca envie dados sensíveis. A IA não publica automaticamente e não garante alcance.
        </p>
        <Link href="/ai" className="inline-flex">
          <Button variant="primary" size="sm"><Sparkles className="size-3.5" /> Abrir IA Studio</Button>
        </Link>
      </div>
      <div className="space-y-3">
        <div className="card p-4 sm:p-5">
          <SectionHeading title="Privacidade" icon={LockKeyhole} />
          <ul className="mt-2 space-y-1.5 text-[10px] leading-relaxed text-faint">
            <li>• Sem chave: nenhum dado sai do servidor.</li>
            <li>• Com chave: o tema é enviado ao provedor configurado.</li>
            <li>• Tokens da Meta nunca são enviados a provedores de IA.</li>
            <li>• Sugestões exigem revisão humana antes de publicar.</li>
          </ul>
        </div>
        <div className="card p-4 sm:p-5">
          <SectionHeading title="Boas práticas" icon={Info} />
          <p className="mt-2 text-[10px] leading-relaxed text-faint">
            Evite promessas de viralização, números inventados e clickbait enganoso. Ajuste o texto ao tom da conta e revise direitos autorais do vídeo.
          </p>
        </div>
      </div>
    </div>
  );
}

/* ─── Demo ──────────────────────────────────────────────────────────────── */

function DemoTab({ system, onChanged }: { system: SystemStatus; onChanged: () => void }) {
  const [seeding, setSeeding] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [resetting, setResetting] = useState(false);
  const { toast } = useToast();
  const hasDemo = system.database.demoAccounts > 0 || system.database.demoVideos > 0;

  async function seed() {
    setSeeding(true);
    try {
      const result = await apiFetch<{ accounts: number; videos: number; publications: number; metrics: number; alreadyExisted: boolean }>("/api/demo", {
        method: "POST",
        body: JSON.stringify({ action: "seed" }),
      });
      toast({
        title: result.alreadyExisted ? "Dados DEMO já existem" : "Dados DEMO criados",
        description: result.alreadyExisted
          ? "As contas de demonstração já estavam carregadas."
          : `${result.accounts} contas, ${result.videos} vídeos e ${result.publications} publicações simuladas. Nada foi enviado ao Instagram.`,
        variant: "success",
      });
      onChanged();
    } catch (err) {
      toast({ title: "Não foi possível criar os dados DEMO", description: err instanceof Error ? err.message : undefined, variant: "error" });
    } finally {
      setSeeding(false);
    }
  }

  async function reset() {
    setResetting(true);
    try {
      const result = await apiFetch<{ videos: number; accounts: number; publications: number }>("/api/demo", {
        method: "POST",
        body: JSON.stringify({ action: "reset" }),
      });
      toast({
        title: "Dados DEMO removidos",
        description: `${result.accounts} contas, ${result.videos} vídeos e ${result.publications} publicações de demonstração removidos.`,
        variant: "success",
      });
      setResetOpen(false);
      onChanged();
    } catch (err) {
      toast({ title: "Não foi possível remover os dados DEMO", description: err instanceof Error ? err.message : undefined, variant: "error" });
    } finally {
      setResetting(false);
    }
  }

  return (
    <div className="grid gap-3 lg:grid-cols-3">
      <div className="card space-y-4 p-4 sm:p-5 lg:col-span-2">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <SectionHeading title="Modo demonstração" hint="sandbox local" icon={FlaskConical} />
          <Badge tone={hasDemo ? "demo" : "neutral"} dot>{hasDemo ? "Ativo" : "Inativo"}</Badge>
        </div>
        <p className="text-[11px] leading-relaxed text-muted">
          Carregue contas, vídeos e publicações de exemplo para explorar o produto sem credenciais da Meta. Todos os registros são marcados com DEMO, nunca são enviados ao Instagram e as métricas são simuladas com <code className="font-mono">source=demo</code>.
        </p>
        <div className="grid grid-cols-3 gap-2">
          <div className="rounded-lg border border-line bg-[#090b0f] p-3 text-center">
            <p className="font-mono text-lg text-ink">{system.database.demoAccounts}</p>
            <p className="text-[9px] text-faint">contas DEMO</p>
          </div>
          <div className="rounded-lg border border-line bg-[#090b0f] p-3 text-center">
            <p className="font-mono text-lg text-ink">{system.database.demoVideos}</p>
            <p className="text-[9px] text-faint">vídeos DEMO</p>
          </div>
          <div className="rounded-lg border border-line bg-[#090b0f] p-3 text-center">
            <p className="font-mono text-lg text-ink">{system.database.accounts}</p>
            <p className="text-[9px] text-faint">contas no total</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" size="sm" onClick={seed} loading={seeding} disabled={hasDemo}>
            <Play className="size-3.5" />
            {hasDemo ? "Dados DEMO já carregados" : "Carregar dados DEMO"}
          </Button>
          <Button variant="danger" size="sm" onClick={() => setResetOpen(true)} disabled={!hasDemo}>
            <Trash2 className="size-3.5" />
            Remover dados DEMO
          </Button>
        </div>
        <p className="text-[10px] leading-relaxed text-faint">
          A geração cria arquivos MP4 locais e pode levar alguns segundos. Contas e vídeos reais não são afetados ao remover os dados DEMO.
        </p>
        <div className="rounded-lg border border-warning/15 bg-warning/[0.035] p-3 text-[10px] leading-relaxed text-warning/85">
          <p className="flex items-center gap-1.5 font-medium"><AlertTriangle className="size-3.5" /> Transparência acima de tudo</p>
          <p className="mt-1">
            Dados DEMO são claramente identificados na interface (selo DEMO e avisos). Não use o modo demonstração para apresentar resultados como reais a clientes.
          </p>
        </div>
      </div>
      <div className="space-y-3">
        <div className="card p-4 sm:p-5">
          <SectionHeading title="O que é criado" icon={Sparkles} />
          <ul className="mt-2 space-y-1.5 text-[10px] leading-relaxed text-faint">
            <li>• 3 contas de demonstração conectadas (simuladas).</li>
            <li>• 6 vídeos MP4 gerados localmente com miniaturas.</li>
            <li>• Publicações confirmadas, agendadas e uma falha simulada.</li>
            <li>• Métricas simuladas com fonte DEMO.</li>
            <li>• Eventos de fila e notificações explicativas.</li>
          </ul>
        </div>
        <div className="card p-4 sm:p-5">
          <SectionHeading title="Como usar" icon={Info} />
          <ol className="mt-2 list-decimal space-y-1 pl-4 text-[10px] leading-relaxed text-faint">
            <li>Carregue os dados acima.</li>
            <li>Explore dashboard, biblioteca, calendário e analytics.</li>
            <li>Teste o wizard de publicação escolhendo contas DEMO.</li>
            <li>Remova os dados quando terminar.</li>
          </ol>
        </div>
      </div>

      <ConfirmDialog
        open={resetOpen}
        onClose={() => setResetOpen(false)}
        onConfirm={reset}
        loading={resetting}
        destructive
        title="Remover todos os dados DEMO?"
        description="Contas, vídeos, publicações e métricas marcados como DEMO serão apagados. Seus dados reais permanecem intactos."
        confirmLabel="Remover dados DEMO"
      />
    </div>
  );
}

/* ─── Segurança ─────────────────────────────────────────────────────────── */

function SecurityTab({ system }: { system: SystemStatus }) {
  const { security } = system;
  const checks = [
    {
      label: "Senhas protegidas com scrypt",
      description: "Hash lento com salt individual. Nenhuma senha é armazenada em texto puro.",
      ok: true,
    },
    {
      label: "Sessão em cookie HttpOnly",
      description: "O cookie vh_session é opaco, SameSite=Lax, e não pode ser lido por JavaScript.",
      ok: true,
    },
    {
      label: "Validação de origem (CSRF)",
      description: "Requisições mutáveis validam Origin além do SameSite.",
      ok: true,
    },
    {
      label: "Limite de tentativas de login",
      description: "Proteção contra força bruta com janela de tentativas.",
      ok: true,
    },
    {
      label: "Tokens da Meta criptografados",
      description: security.encryptionKeyFromEnv
        ? "APP_ENCRYPTION_KEY definida no ambiente."
        : security.localKeyFile
          ? "Chave local gerada em .data/encryption.key (desenvolvimento)."
          : "Nenhuma chave detectada.",
      ok: security.encryptionKeyFromEnv || security.localKeyFile,
    },
    {
      label: "Endpoint de cron protegido",
      description: security.cronConfigured ? "CRON_SECRET configurado." : "CRON_SECRET ausente; endpoint externo desativado.",
      ok: security.cronConfigured,
    },
  ];
  return (
    <div className="grid gap-3 lg:grid-cols-3">
      <div className="card space-y-1 p-4 sm:p-5 lg:col-span-2">
        <SectionHeading title="Linha de base de segurança" hint="estado atual" icon={ShieldCheck} />
        <div className="mt-2 divide-y divide-line/70">
          {checks.map((check) => (
            <div key={check.label} className="flex items-start gap-3 py-2.5">
              <span className={cn("mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-md border", check.ok ? "border-success/20 bg-success/10 text-success" : "border-warning/20 bg-warning/10 text-warning")}>
                {check.ok ? <CheckCircle2 className="size-3.5" /> : <AlertTriangle className="size-3.5" />}
              </span>
              <div className="min-w-0">
                <p className="text-[11px] font-medium text-ink">{check.label}</p>
                <p className="mt-0.5 text-[10px] leading-relaxed text-faint">{check.description}</p>
              </div>
            </div>
          ))}
        </div>
        <div className="mt-2 flex flex-wrap gap-2 border-t border-line pt-3">
          <Link href="/settings?tab=perfil" className="inline-flex">
            <Button variant="secondary" size="sm"><KeyRound className="size-3.5" /> Alterar senha</Button>
          </Link>
          <Link href="/settings?tab=perfil" className="inline-flex">
            <Button variant="ghost" size="sm"><LogOut className="size-3.5" /> Sessões</Button>
          </Link>
        </div>
      </div>
      <div className="space-y-3">
        <div className="card p-4 sm:p-5">
          <SectionHeading title="Postura de produção" icon={LockKeyhole} />
          <ul className="mt-2 space-y-1.5 text-[10px] leading-relaxed text-faint">
            <li>• Use HTTPS em produção.</li>
            <li>• Defina APP_ENCRYPTION_KEY no ambiente.</li>
            <li>• Não compartilhe o arquivo .env nem o banco.</li>
            <li>• Restrinja o acesso ao painel ao seu domínio.</li>
            <li>• Faça backup do volume .data.</li>
            <li>• Rotacione segredos se houver suspeita de vazamento.</li>
          </ul>
        </div>
        <div className="card p-4 sm:p-5">
          <SectionHeading title="O que não fazemos" icon={ShieldCheck} />
          <ul className="mt-2 space-y-1.5 text-[10px] leading-relaxed text-faint">
            <li>• Não armazenamos senhas do Instagram.</li>
            <li>• Não usamos scraping ou automação de navegador.</li>
            <li>• Não usamos APIs não oficiais.</li>
            <li>• Não contornamos limites da Meta.</li>
          </ul>
        </div>
      </div>
    </div>
  );
}

/* ─── Sobre ─────────────────────────────────────────────────────────────── */

function AboutTab({ system }: { system: SystemStatus }) {
  return (
    <div className="grid gap-3 lg:grid-cols-3">
      <div className="card space-y-4 p-4 sm:p-5 lg:col-span-2">
        <div className="flex items-start gap-3">
          <span className="flex size-10 items-center justify-center rounded-xl border border-accent/25 bg-accent/10 text-accent-strong">
            <Video className="size-5" />
          </span>
          <div>
            <h2 className="text-base font-semibold text-ink">{system.app.name}</h2>
            <p className="text-[10.5px] text-faint">Versão {system.app.version} · Central de Reels multi-conta</p>
          </div>
        </div>
        <p className="text-[11px] leading-relaxed text-muted">
          Plataforma full-stack para organizar vídeos, conectar contas profissionais do Instagram pela API oficial da Meta, agendar com fila inteligente, acompanhar histórico técnico e analisar métricas reais.
        </p>
        <div className="grid gap-2 sm:grid-cols-2">
          {[
            ["Aplicação", system.app.appUrl],
            ["Fuso horário", system.app.timezone],
            ["API Meta", system.meta.apiVersion],
            ["Banco", "SQLite (persistente local)"],
            ["Upload máximo", `${system.app.maxUploadMb} MB`],
            ["Worker", system.worker.online ? "Online" : "Offline"],
          ].map(([label, value]) => (
            <div key={label} className="rounded-lg border border-line bg-[#090b0f] p-2.5">
              <p className="text-[9px] text-faint">{label}</p>
              <p className="mt-0.5 break-all font-mono text-[10px] text-muted">{value}</p>
            </div>
          ))}
        </div>
        <div className="border-t border-line pt-3">
          <p className="text-[10.5px] font-medium text-ink">Documentação</p>
          <p className="mt-1 text-[10px] leading-relaxed text-faint">
            As instruções completas de instalação, configuração da Meta, OAuth, armazenamento público, worker, cron, deploy e solução de problemas estão no arquivo <code className="font-mono text-muted">README.md</code> na raiz do projeto.
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <Badge tone="outline">Next.js 15</Badge>
          <Badge tone="outline">React 19</Badge>
          <Badge tone="outline">SQLite</Badge>
          <Badge tone="outline">Meta Graph API</Badge>
          <Badge tone="outline">Recharts</Badge>
          <Badge tone="outline">FFmpeg</Badge>
        </div>
      </div>

      <div className="space-y-3">
        <div className="card p-4 sm:p-5">
          <SectionHeading title="Limitações reais" icon={Info} />
          <ul className="mt-2 space-y-1.5 text-[10px] leading-relaxed text-faint">
            <li>• Publicação real exige app Meta aprovado, contas profissionais elegíveis e armazenamento HTTPS público.</li>
            <li>• A API não disponibiliza todas as métricas para todo conteúdo; valores ausentes aparecem como “—”.</li>
            <li>• A Meta limita até 50 posts/24h por conta; o app usa um limite configurável menor.</li>
            <li>• O worker ou cron precisa estar ativo para processar agendamentos.</li>
            <li>• Deploy serverless exige Supabase Storage e banco/volume persistente.</li>
            {system.database.demoAccounts + system.database.demoVideos > 0 ? (
              <li>• Dados DEMO são simulações identificadas, nunca resultados reais.</li>
            ) : null}
          </ul>
        </div>
        <div className="card p-4 sm:p-5">
          <SectionHeading title="Status do sistema" hint="agora" icon={Server} />
          <div className="mt-2 space-y-2 text-[10.5px]">
            <div className="flex items-center justify-between">
              <span className="text-faint">Meta</span>
              <Badge tone={system.meta.configured ? "success" : "warning"}>{system.meta.configured ? "OK" : "pendente"}</Badge>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-faint">Mídia pública</span>
              <Badge tone={system.storage.ready ? "success" : "warning"}>{system.storage.ready ? "OK" : "pendente"}</Badge>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-faint">Worker</span>
              <Badge tone={system.worker.online ? "success" : "warning"}>{system.worker.online ? "online" : "offline"}</Badge>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-faint">Criptografia</span>
              <Badge tone={system.security.encryptionKeyFromEnv || system.security.localKeyFile ? "success" : "danger"}>
                {system.security.encryptionKeyFromEnv ? "ambiente" : system.security.localKeyFile ? "local" : "ausente"}
              </Badge>
            </div>
          </div>
          <button type="button" onClick={() => window.location.reload()} className="mt-3 flex items-center gap-1.5 text-[10px] text-accent-strong hover:underline">
            <RefreshCw className="size-3" /> Recarregar diagnóstico
          </button>
        </div>
      </div>
    </div>
  );
}
