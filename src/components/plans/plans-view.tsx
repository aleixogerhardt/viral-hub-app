"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import useSWR from "swr";
import {
  AlertTriangle,
  CalendarClock,
  Clock,
  Eye,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
  Users,
  Video,
  Workflow,
  Zap,
} from "lucide-react";
import type { AccountWithStats, AutoPlan, Category } from "@/lib/types";
import {
  Badge,
  DemoBadge,
  EmptyState,
  PageHeader,
  SectionHeading,
  Skeleton,
} from "@/components/ui/primitives";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, Input, Select, Switch, Textarea } from "@/components/ui/form";
import { ConfirmDialog, Modal } from "@/components/ui/modal";
import { apiFetch } from "@/lib/client-api";
import { useToast } from "@/components/providers/toast";
import { todayKey, humanizeDay, formatTime, formatDayKey } from "@/lib/time";
import { WEEKDAYS_SHORT } from "@/lib/constants";
import { cn } from "@/lib/utils";

interface PlansResponse {
  plans: AutoPlan[];
  metaConfigured: boolean;
  storage: "supabase" | "url" | "none";
}

interface AccountsResponse {
  accounts: AccountWithStats[];
}

interface CategoriesResponse {
  categories: (Category & { video_count: number })[];
}

interface QueueStatus {
  worker: { online: boolean; lastSeenAt: string | null };
}

interface PlanSlot {
  scheduledAt: string;
  dayKey: string;
  time: string;
  accountId: string;
  username: string;
  videoId: string;
  videoTitle: string;
  thumbKey: string | null;
  caption: string;
  hashtags: string;
}

interface PlanPreview {
  slots: PlanSlot[];
  byDay: { dayKey: string; count: number }[];
  byAccount: { accountId: string; username: string; count: number }[];
  warnings: string[];
  videosAvailable: number;
  daysCovered: number;
}

function parseList<T>(raw: string, fallback: T[]): T[] {
  try {
    const value = JSON.parse(raw);
    return Array.isArray(value) ? (value as T[]) : fallback;
  } catch {
    return fallback;
  }
}

function weekdaysLabel(weekdays: number[]): string {
  if (weekdays.length === 7) return "Todos os dias";
  return [...weekdays].sort((a, b) => a - b).map((day) => WEEKDAYS_SHORT[day]).join(" · ");
}

export function PlansView() {
  const { data, error, isLoading, mutate } = useSWR<PlansResponse>("/api/plans");
  const { data: accountData } = useSWR<AccountsResponse>("/api/accounts");
  const { data: categoryData } = useSWR<CategoriesResponse>("/api/categories");
  const { data: queue } = useSWR<QueueStatus>("/api/queue/status", { refreshInterval: 30000 });
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<AutoPlan | null>(null);
  const [preview, setPreview] = useState<AutoPlan | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AutoPlan | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [generating, setGenerating] = useState<string | null>(null);
  const { toast } = useToast();

  const plans = data?.plans || [];
  const accounts = accountData?.accounts || [];
  const categories = categoryData?.categories || [];
  const workerOnline = queue?.worker.online ?? false;

  const accountMap = useMemo(() => new Map(accounts.map((account) => [account.id, account])), [accounts]);

  const stats = {
    active: plans.filter((plan) => plan.active === 1).length,
    accounts: new Set(plans.flatMap((plan) => parseList<string>(plan.account_ids_json, []))).size,
    generatedToday: plans.filter((plan) => plan.last_generated_date === todayKey()).length,
  };

  function openCreate() {
    setEditing(null);
    setFormOpen(true);
  }

  function openEdit(plan: AutoPlan) {
    setEditing(plan);
    setFormOpen(true);
  }

  async function togglePlan(plan: AutoPlan) {
    setBusyId(plan.id);
    try {
      await apiFetch(`/api/plans/${plan.id}`, {
        method: "PATCH",
        body: JSON.stringify({ active: plan.active !== 1 }),
      });
      toast({ title: plan.active === 1 ? "Fila pausada" : "Fila ativada", variant: "success" });
      mutate();
    } catch (err) {
      toast({ title: "Não foi possível atualizar a fila", description: err instanceof Error ? err.message : undefined, variant: "error" });
    } finally {
      setBusyId(null);
    }
  }

  async function generate(planId: string, days = 7) {
    setGenerating(planId);
    try {
      const result = await apiFetch<{ created: number; skipped: number; errors: string[] }>(`/api/plans/${planId}/generate`, {
        method: "POST",
        body: JSON.stringify({ days }),
      });
      toast({
        title: result.created > 0 ? `${result.created} publicação(ões) geradas` : "Nada novo para gerar",
        description:
          result.created > 0
            ? `${result.skipped ? `${result.skipped} já existiam. ` : ""}Elas aparecem no calendário e serão processadas pelo worker.`
            : result.errors.slice(0, 2).join(" ") || "Já existem publicações para estes horários ou não há vídeos disponíveis.",
        variant: result.created > 0 ? "success" : "warning",
      });
      mutate();
      return result;
    } catch (err) {
      toast({ title: "Não foi possível gerar a fila", description: err instanceof Error ? err.message : undefined, variant: "error" });
      return null;
    } finally {
      setGenerating(null);
    }
  }

  async function removePlan() {
    if (!deleteTarget) return;
    setBusyId(deleteTarget.id);
    try {
      await apiFetch(`/api/plans/${deleteTarget.id}`, { method: "DELETE" });
      toast({ title: "Fila automática removida", description: "As publicações já geradas permanecem no calendário.", variant: "success" });
      setDeleteTarget(null);
      mutate();
    } catch (err) {
      toast({ title: "Não foi possível remover", description: err instanceof Error ? err.message : undefined, variant: "error" });
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Automação"
        title="Filas automáticas"
        description="Distribua vídeos da biblioteca em vários dias e contas com regras de horário, dias da semana e rotação. A geração é idempotente e respeita os limites da fila."
        actions={
          <>
            <Link href="/calendar" className="hidden sm:block">
              <Button variant="secondary" size="sm">
                <CalendarClock className="size-3.5" />
                Ver calendário
              </Button>
            </Link>
            <Button variant="primary" size="sm" onClick={openCreate}>
              <Plus className="size-3.5" />
              Nova fila
            </Button>
          </>
        }
      />

      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <div className="card px-3.5 py-3">
          <p className="text-[9.5px] text-faint">Filas criadas</p>
          <p className="mt-1 font-mono text-lg text-ink">{plans.length}</p>
        </div>
        <div className="card px-3.5 py-3">
          <p className="text-[9.5px] text-faint">Filas ativas</p>
          <p className="mt-1 font-mono text-lg text-success">{stats.active}</p>
        </div>
        <div className="card px-3.5 py-3">
          <p className="text-[9.5px] text-faint">Contas cobertas</p>
          <p className="mt-1 font-mono text-lg text-ink">{stats.accounts}</p>
        </div>
        <div className="card px-3.5 py-3">
          <p className="text-[9.5px] text-faint">Geradas hoje</p>
          <p className="mt-1 font-mono text-lg text-accent-strong">{stats.generatedToday}</p>
        </div>
      </div>

      <div className="grid gap-2.5 lg:grid-cols-3">
        <div className={cn("card flex items-start gap-3 p-3.5", workerOnline ? "border-success/15" : "border-warning/20 bg-warning/[0.025]")}>
          <span className={cn("flex size-8 shrink-0 items-center justify-center rounded-lg border", workerOnline ? "border-success/20 bg-success/10 text-success" : "border-warning/20 bg-warning/10 text-warning")}>
            <Zap className="size-3.5" />
          </span>
          <div className="min-w-0">
            <p className="text-[11.5px] font-medium text-ink">{workerOnline ? "Automação ativa" : "Automação pausada"}</p>
            <p className="mt-0.5 text-[10px] leading-relaxed text-faint">
              {workerOnline
                ? "O worker está online e processa a fila a cada poucos segundos."
                : "As filas criam agendamentos, mas nada será publicado até iniciar o worker com npm run worker."}
            </p>
            <Link href="/settings?tab=geral" className="mt-1 inline-block text-[10px] text-accent-strong hover:underline">
              Entender a operação
            </Link>
          </div>
        </div>
        <div className="card flex items-start gap-3 p-3.5">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-line bg-white/[0.025] text-faint">
            <Users className="size-3.5" />
          </span>
          <div className="min-w-0">
            <p className="text-[11.5px] font-medium text-ink">Distribuição entre contas</p>
            <p className="mt-0.5 text-[10px] leading-relaxed text-faint">
              Os vídeos são revezados entre as contas selecionadas, um slot por horário.
            </p>
          </div>
        </div>
        <div className="card flex items-start gap-3 p-3.5">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-line bg-white/[0.025] text-faint">
            <Sparkles className="size-3.5" />
          </span>
          <div className="min-w-0">
            <p className="text-[11.5px] font-medium text-ink">Prévia antes de gerar</p>
            <p className="mt-0.5 text-[10px] leading-relaxed text-faint">
              Veja cada slot, avisos de conflito e o total por conta. A geração não duplica publicações já existentes.
            </p>
            {!data?.metaConfigured || data?.storage === "none" ? (
              <p className="mt-1 text-[10px] text-warning">
                {!data?.metaConfigured ? "Meta não configurada. " : ""}
                {data?.storage === "none" ? "Armazenamento público ausente." : ""}
              </p>
            ) : null}
          </div>
        </div>
      </div>

      {error ? (
        <div className="card">
          <EmptyState icon={Workflow} title="Não foi possível carregar as filas" description={error.message} />
        </div>
      ) : isLoading ? (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 3 }).map((_, index) => (
            <Skeleton key={index} className="h-64 rounded-xl" />
          ))}
        </div>
      ) : plans.length === 0 ? (
        <div className="card">
          <EmptyState
            icon={Workflow}
            title="Nenhuma fila automática ainda"
            description="Crie uma regra para publicar vários vídeos em dias e horários diferentes, alternando entre as contas conectadas. Você pode pausar e retomar quando quiser."
            action={
              <div className="flex flex-wrap justify-center gap-2">
                <Button variant="primary" size="sm" onClick={openCreate}>
                  <Plus className="size-3.5" /> Criar primeira fila
                </Button>
                <Link href="/library" className="inline-flex">
                  <Button variant="outline" size="sm">
                    <Video className="size-3.5" /> Ver biblioteca
                  </Button>
                </Link>
              </div>
            }
          />
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {plans.map((plan) => {
            const planAccounts = parseList<string>(plan.account_ids_json, []);
            const times = parseList<string>(plan.times_json, []);
            const weekdays = parseList<number>(plan.weekdays_json, []);
            const category = categories.find((item) => item.id === plan.category_id);
            const active = plan.active === 1;
            return (
              <article key={plan.id} className={cn("card flex flex-col p-4", !active && "opacity-80")}>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <h3 className="truncate text-sm font-medium text-ink">{plan.name}</h3>
                      {active ? <Badge tone="success" dot>Ativa</Badge> : <Badge tone="neutral">Pausada</Badge>}
                    </div>
                    <p className="mt-1 line-clamp-2 min-h-8 text-[10.5px] leading-relaxed text-faint">
                      {plan.base_caption || "Sem legenda base. Você pode adicionar depois na geração."}
                    </p>
                  </div>
                  <Switch checked={active} onChange={() => togglePlan(plan)} disabled={busyId === plan.id} />
                </div>

                <div className="mt-3 flex flex-wrap gap-1.5">
                  {planAccounts.slice(0, 3).map((id) => {
                    const account = accountMap.get(id);
                    return (
                      <Badge key={id} tone={account?.is_demo ? "demo" : "neutral"}>
                        @{account?.username || "conta removida"}
                      </Badge>
                    );
                  })}
                  {planAccounts.length > 3 ? <Badge tone="outline">+{planAccounts.length - 3}</Badge> : null}
                  {planAccounts.length === 0 ? <Badge tone="warning">Sem contas</Badge> : null}
                </div>

                <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 rounded-lg border border-line bg-[#090b0f] p-3 text-[10.5px]">
                  <div>
                    <dt className="text-faint">Cadência</dt>
                    <dd className="mt-0.5 text-ink">{plan.videos_per_day} vídeo(s)/dia</dd>
                  </div>
                  <div>
                    <dt className="text-faint">Horários</dt>
                    <dd className="mt-0.5 flex flex-wrap gap-1 font-mono text-[10px] text-muted">
                      {times.length ? times.map((time) => <span key={time} className="rounded bg-white/[0.05] px-1 py-0.5">{time}</span>) : "—"}
                    </dd>
                  </div>
                  <div className="col-span-2">
                    <dt className="text-faint">Dias</dt>
                    <dd className="mt-0.5 text-muted">{weekdaysLabel(weekdays)}</dd>
                  </div>
                  <div>
                    <dt className="text-faint">Categoria</dt>
                    <dd className="mt-0.5 flex items-center gap-1.5 text-muted">
                      {category ? (
                        <>
                          <span className="size-1.5 rounded-full" style={{ background: category.color }} />
                          {category.name}
                        </>
                      ) : (
                        "Todas"
                      )}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-faint">Início</dt>
                    <dd className="mt-0.5 text-muted">{formatDayKey(plan.start_date)}</dd>
                  </div>
                </dl>

                <div className="mt-3 flex items-center justify-between gap-2 text-[9.5px] text-faint">
                  <span className="flex items-center gap-1.5">
                    <Clock className="size-3" />
                    {plan.last_generated_date ? `Gerada em ${formatDayKey(plan.last_generated_date)}` : "Ainda não gerada"}
                  </span>
                  {(plan.hashtags || plan.include_used === 1) ? (
                    <span className="truncate">{plan.include_used === 1 ? "inclui usados" : plan.hashtags}</span>
                  ) : null}
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-line pt-3">
                  <Button variant="secondary" size="xs" onClick={() => setPreview(plan)}>
                    <Eye className="size-3" /> Prévia
                  </Button>
                  <Button variant="ghost" size="xs" onClick={() => generate(plan.id, 7)} loading={generating === plan.id}>
                    <Zap className="size-3" /> Gerar 7 dias
                  </Button>
                  <div className="flex-1" />
                  <button
                    type="button"
                    onClick={() => openEdit(plan)}
                    className="rounded-md p-1.5 text-faint transition hover:bg-white/5 hover:text-ink"
                    aria-label="Editar fila"
                  >
                    <Pencil className="size-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(plan)}
                    className="rounded-md p-1.5 text-faint transition hover:bg-danger/10 hover:text-danger"
                    aria-label="Excluir fila"
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {formOpen ? (
        <PlanForm
          key={editing?.id || "new"}
          plan={editing}
          accounts={accounts}
          categories={categories}
          onClose={() => setFormOpen(false)}
          onSaved={() => {
            setFormOpen(false);
            mutate();
          }}
        />
      ) : null}

      {preview ? (
        <PlanPreviewModal
          plan={preview}
          onClose={() => setPreview(null)}
          onGenerate={async (days) => generate(preview.id, days)}
          generating={generating === preview.id}
        />
      ) : null}

      <ConfirmDialog
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onConfirm={removePlan}
        loading={busyId === deleteTarget?.id}
        destructive
        title={`Excluir a fila "${deleteTarget?.name || ""}"?`}
        description="A regra será removida. As publicações já geradas continuam no calendário e no histórico e não serão canceladas."
        confirmLabel="Excluir fila"
      />
    </div>
  );
}

/* ─── Formulário ────────────────────────────────────────────────────────── */

function PlanForm({
  plan,
  accounts,
  categories,
  onClose,
  onSaved,
}: {
  plan: AutoPlan | null;
  accounts: AccountWithStats[];
  categories: (Category & { video_count: number })[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const initialAccounts = plan ? parseList<string>(plan.account_ids_json, []) : [];
  const initialTimes = plan ? parseList<string>(plan.times_json, []) : ["09:00", "18:00"];
  const initialWeekdays = plan ? parseList<number>(plan.weekdays_json, []) : [0, 1, 2, 3, 4, 5, 6];
  const [name, setName] = useState(plan?.name || "");
  const [accountIds, setAccountIds] = useState<Set<string>>(new Set(initialAccounts));
  const [categoryId, setCategoryId] = useState(plan?.category_id || "");
  const [videosPerDay, setVideosPerDay] = useState(plan?.videos_per_day || 2);
  const [times, setTimes] = useState<string[]>(initialTimes);
  const [timeInput, setTimeInput] = useState("12:00");
  const [weekdays, setWeekdays] = useState<number[]>(initialWeekdays);
  const [startDate, setStartDate] = useState(plan?.start_date || todayKey());
  const [endDate, setEndDate] = useState(plan?.end_date || "");
  const [includeUsed, setIncludeUsed] = useState(plan?.include_used === 1);
  const [baseCaption, setBaseCaption] = useState(plan?.base_caption || "");
  const [hashtags, setHashtags] = useState(plan?.hashtags || "");
  const [active, setActive] = useState(plan ? plan.active === 1 : true);
  const [saving, setSaving] = useState(false);
  const { toast } = useToast();

  function toggleAccount(id: string) {
    setAccountIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleWeekday(day: number) {
    setWeekdays((prev) => (prev.includes(day) ? prev.filter((item) => item !== day) : [...prev, day].sort((a, b) => a - b)));
  }

  function addTime() {
    if (!timeInput || times.includes(timeInput)) return;
    setTimes((prev) => [...prev, timeInput].sort());
  }

  async function submit() {
    if (name.trim().length < 2) {
      toast({ title: "Informe um nome para a fila", variant: "warning" });
      return;
    }
    if (!accountIds.size) {
      toast({ title: "Selecione ao menos uma conta", variant: "warning" });
      return;
    }
    if (!times.length || !weekdays.length) {
      toast({ title: "Defina horários e dias da semana", variant: "warning" });
      return;
    }
    setSaving(true);
    try {
      const payload = {
        name: name.trim(),
        accountIds: [...accountIds],
        categoryId: categoryId || null,
        videosPerDay,
        times,
        weekdays,
        startDate,
        endDate: endDate || null,
        includeUsed,
        baseCaption,
        hashtags,
        active,
      };
      await apiFetch(plan ? `/api/plans/${plan.id}` : "/api/plans", {
        method: plan ? "PATCH" : "POST",
        body: JSON.stringify(payload),
      });
      toast({ title: plan ? "Fila atualizada" : "Fila automática criada", variant: "success" });
      onSaved();
    } catch (err) {
      toast({ title: "Não foi possível salvar", description: err instanceof Error ? err.message : undefined, variant: "error" });
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={plan ? "Editar fila automática" : "Nova fila automática"}
      description="A geração cria publicações únicas por conta, vídeo e horário. É seguro gerar novamente: nada é duplicado."
      size="full"
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-[10px] text-faint">
            <Switch checked={active} onChange={setActive} />
            <span>{active ? "Fila ativa" : "Fila pausada"}</span>
          </div>
          <div className="flex gap-2">
            <Button variant="ghost" onClick={onClose} disabled={saving}>Cancelar</Button>
            <Button variant="primary" onClick={submit} loading={saving}>
              {plan ? "Salvar alterações" : "Criar fila"}
            </Button>
          </div>
        </div>
      }
    >
      <div className="grid gap-4 p-5 lg:grid-cols-2 lg:p-6">
        <div className="space-y-4">
          <Field label="Nome da fila">
            <Input value={name} onChange={(event) => setName(event.target.value)} placeholder="Ex.: Reels diários · Tecnologia" maxLength={60} />
          </Field>

          <Field label="Contas de destino" hint={`${accountIds.size} selecionada(s)`}>
            <div className="max-h-44 space-y-1 overflow-y-auto rounded-lg border border-line bg-[#090b0f] p-2">
              {accounts.length === 0 ? (
                <p className="p-2 text-[11px] text-faint">Nenhuma conta conectada. Conecte uma conta primeiro.</p>
              ) : (
                accounts.map((account) => (
                  <label
                    key={account.id}
                    className={cn(
                      "flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 transition hover:bg-white/[0.03]",
                      account.status === "disconnected" && "opacity-50",
                    )}
                  >
                    <Checkbox
                      checked={accountIds.has(account.id)}
                      onChange={() => toggleAccount(account.id)}
                      disabled={account.status === "disconnected"}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5 text-[11px] text-ink">
                        @{account.username}
                        {account.is_demo ? <DemoBadge compact /> : null}
                      </span>
                      <span className="block text-[9.5px] text-faint">
                        {account.status === "connected" ? "Conectada" : account.status === "needs_reauth" ? "Precisa reautorizar" : "Indisponível"}
                      </span>
                    </span>
                  </label>
                ))
              )}
            </div>
          </Field>

          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Vídeos por dia">
              <Input
                type="number"
                min={1}
                max={50}
                value={videosPerDay}
                onChange={(event) => setVideosPerDay(Math.max(1, Math.min(50, Number(event.target.value) || 1)))}
              />
            </Field>
            <Field label="Categoria" hint="opcional">
              <Select value={categoryId} onChange={(event) => setCategoryId(event.target.value)}>
                <option value="">Todas as categorias</option>
                {categories.map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.name} ({category.video_count})
                  </option>
                ))}
              </Select>
            </Field>
          </div>

          <Field label="Horários" hint="ordem crescente">
            <div className="rounded-lg border border-line bg-[#090b0f] p-2">
              <div className="flex flex-wrap gap-1.5">
                {times.length === 0 ? <span className="px-1 py-1 text-[10.5px] text-faint">Nenhum horário definido.</span> : null}
                {times.map((time) => (
                  <span key={time} className="inline-flex items-center gap-1 rounded-md border border-line-strong bg-white/[0.04] px-1.5 py-0.5 font-mono text-[10px] text-muted">
                    {time}
                    <button type="button" onClick={() => setTimes((prev) => prev.filter((value) => value !== time))} className="text-faint hover:text-danger" aria-label={`Remover ${time}`}>
                      ×
                    </button>
                  </span>
                ))}
              </div>
              <div className="mt-2 flex gap-1.5">
                <Input type="time" value={timeInput} onChange={(event) => setTimeInput(event.target.value)} className="h-8.5 flex-1 text-xs" />
                <Button variant="secondary" size="sm" onClick={addTime} disabled={!timeInput || times.includes(timeInput)}>
                  <Plus className="size-3" /> Adicionar
                </Button>
              </div>
            </div>
          </Field>

          <Field label="Dias da semana">
            <div className="flex flex-wrap gap-1.5">
              {WEEKDAYS_SHORT.map((label, day) => (
                <button
                  key={label}
                  type="button"
                  onClick={() => toggleWeekday(day)}
                  className={cn(
                    "flex h-8 min-w-10 items-center justify-center rounded-md border text-[10.5px] transition",
                    weekdays.includes(day)
                      ? "border-accent/40 bg-accent/10 text-accent-strong"
                      : "border-line text-faint hover:border-line-strong hover:text-muted",
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
          </Field>
        </div>

        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Data de início">
              <Input type="date" value={startDate} onChange={(event) => setStartDate(event.target.value)} />
            </Field>
            <Field label="Data final" hint="opcional">
              <Input type="date" value={endDate} min={startDate} onChange={(event) => setEndDate(event.target.value)} />
            </Field>
          </div>

          <Field label="Legenda base" description="Use {{conta}} e {{video}} para inserir o @ da conta e o título do vídeo automaticamente.">
            <Textarea
              value={baseCaption}
              onChange={(event) => setBaseCaption(event.target.value)}
              placeholder="Ex.: {{video}} — conteúdo novo para @{{conta}}."
              maxLength={2200}
              className="min-h-28"
            />
            <div className="flex justify-end text-[9.5px] text-faint">{baseCaption.length}/2200</div>
          </Field>

          <Field label="Hashtags padrão" hint="opcional">
            <Input value={hashtags} onChange={(event) => setHashtags(event.target.value)} placeholder="#reels #conteudo" maxLength={600} />
          </Field>

          <div className="rounded-lg border border-line bg-[#090b0f] p-3">
            <Checkbox
              checked={includeUsed}
              onChange={setIncludeUsed}
              label="Incluir vídeos já utilizados"
              description="Desativado, a fila usa apenas vídeos ainda não publicados ou agendados."
            />
          </div>

          <div className="rounded-lg border border-info/15 bg-info/[0.035] p-3 text-[10.5px] leading-relaxed text-muted">
            <p className="flex items-center gap-1.5 font-medium text-info"><Sparkles className="size-3.5" /> Como funciona</p>
            <p className="mt-1">
              Os vídeos disponíveis são distribuídos em ordem, alternando as contas a cada slot. A geração cria no máximo {videosPerDay} item(ns) por dia, nos horários definidos. Se houver menos vídeos do que slots, a fila avisa na prévia.
            </p>
          </div>
        </div>
      </div>
    </Modal>
  );
}

/* ─── Prévia ────────────────────────────────────────────────────────────── */

function PlanPreviewModal({
  plan,
  onClose,
  onGenerate,
  generating,
}: {
  plan: AutoPlan;
  onClose: () => void;
  onGenerate: (days: number) => Promise<unknown>;
  generating: boolean;
}) {
  const [days, setDays] = useState(7);
  const { data, error, isLoading } = useSWR<PlanPreview>(`/api/plans/${plan.id}/preview?days=${days}`);
  const grouped = useMemo(() => {
    const map = new Map<string, PlanSlot[]>();
    for (const slot of data?.slots || []) {
      const arr = map.get(slot.dayKey) || [];
      arr.push(slot);
      map.set(slot.dayKey, arr);
    }
    return [...map.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [data]);

  return (
    <Modal
      open
      onClose={onClose}
      title={`Prévia · ${plan.name}`}
      description="Simulação dos próximos dias com os vídeos disponíveis agora. Nada é publicado nesta etapa."
      size="full"
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="text-[10px] text-faint">Período</span>
            <Select value={String(days)} onChange={(event) => setDays(Number(event.target.value))} className="h-8 w-24 text-xs">
              <option value="7">7 dias</option>
              <option value="14">14 dias</option>
              <option value="30">30 dias</option>
            </Select>
          </div>
          <div className="flex gap-2">
            <Button variant="ghost" onClick={onClose}>Fechar</Button>
            <Button variant="primary" onClick={() => void onGenerate(days)} loading={generating} disabled={!data?.slots.length}>
              <Zap className="size-3.5" />
              Gerar {data?.slots.length || 0} publicação(ões)
            </Button>
          </div>
        </div>
      }
    >
      <div className="space-y-4 p-5 sm:p-6">
        {isLoading ? (
          <div className="space-y-2">
            <Skeleton className="h-20 rounded-lg" />
            <Skeleton className="h-40 rounded-lg" />
          </div>
        ) : error ? (
          <EmptyState icon={AlertTriangle} title="Não foi possível gerar a prévia" description={error.message} />
        ) : data ? (
          <>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <div className="rounded-lg border border-line bg-[#090b0f] p-3">
                <p className="text-[9.5px] text-faint">Slots nesta prévia</p>
                <p className="mt-1 font-mono text-lg text-ink">{data.slots.length}</p>
              </div>
              <div className="rounded-lg border border-line bg-[#090b0f] p-3">
                <p className="text-[9.5px] text-faint">Dias cobertos</p>
                <p className="mt-1 font-mono text-lg text-ink">{data.daysCovered}</p>
              </div>
              <div className="rounded-lg border border-line bg-[#090b0f] p-3">
                <p className="text-[9.5px] text-faint">Vídeos disponíveis</p>
                <p className="mt-1 font-mono text-lg text-ink">{data.videosAvailable}</p>
              </div>
              <div className="rounded-lg border border-line bg-[#090b0f] p-3">
                <p className="text-[9.5px] text-faint">Contas</p>
                <p className="mt-1 font-mono text-lg text-ink">{data.byAccount.filter((account) => account.count > 0).length}</p>
              </div>
            </div>

            {data.warnings.length ? (
              <div className="rounded-lg border border-warning/20 bg-warning/[0.045] p-3">
                <p className="flex items-center gap-1.5 text-[10.5px] font-medium text-warning"><AlertTriangle className="size-3.5" /> Avisos da prévia</p>
                <ul className="mt-1.5 space-y-1">
                  {data.warnings.map((warning) => (
                    <li key={warning} className="text-[10.5px] leading-relaxed text-warning/80">• {warning}</li>
                  ))}
                </ul>
              </div>
            ) : null}

            {data.byAccount.length ? (
              <div className="flex flex-wrap gap-1.5">
                {data.byAccount.map((account) => (
                  <span key={account.accountId} className="rounded-full border border-line bg-white/[0.025] px-2.5 py-1 text-[10px] text-muted">
                    @{account.username} · <span className="font-mono text-ink">{account.count}</span>
                  </span>
                ))}
              </div>
            ) : null}

            <div className="card overflow-hidden">
              <div className="border-b border-line px-4 py-2.5">
                <SectionHeading title="Cronograma sugerido" hint={`próximos ${days} dias`} icon={CalendarClock} />
              </div>
              {grouped.length === 0 ? (
                <EmptyState
                  icon={Video}
                  title="Nenhum slot disponível"
                  description="Não há vídeos compatíveis ou os horários restantes já passaram. Ajuste a categoria, adicione vídeos ou escolha outros horários."
                />
              ) : (
                <div className="max-h-[420px] divide-y divide-line/70 overflow-y-auto">
                  {grouped.map(([day, slots]) => (
                    <div key={day}>
                      <div className="sticky top-0 flex items-center justify-between bg-[#0b0d12]/95 px-4 py-2 backdrop-blur">
                        <p className="text-[10.5px] font-medium text-ink">{humanizeDay(day)}</p>
                        <span className="font-mono text-[9px] text-faint">{slots.length} slot(s)</span>
                      </div>
                      {slots.map((slot, index) => (
                        <div key={`${slot.scheduledAt}-${slot.videoId}-${index}`} className="flex items-center gap-3 px-4 py-2">
                          <span className="w-10 shrink-0 font-mono text-[10.5px] text-muted">{formatTime(slot.scheduledAt)}</span>
                          <span className="flex size-8 shrink-0 items-center justify-center overflow-hidden rounded border border-line bg-[#090b0f]">
                            {slot.thumbKey ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img src={`/api/media/thumb/${slot.videoId}`} alt="" loading="lazy" className="size-full object-cover" />
                            ) : (
                              <Video className="size-3 text-faint" />
                            )}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-[11px] text-ink">{slot.videoTitle}</span>
                            <span className="block truncate text-[9.5px] text-faint">@{slot.username}</span>
                          </span>
                        </div>
                      ))}
                    </div>
                  ))}
                </div>
              )}
            </div>

            <p className="text-[10px] leading-relaxed text-faint">
              Horários no passado são ignorados. A geração usa o fuso America/Sao_Paulo e é idempotente: executar de novo não duplica as mesmas combinações.
            </p>
          </>
        ) : null}
      </div>
    </Modal>
  );
}
