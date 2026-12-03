"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import useSWR from "swr";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  LayoutList,
  Plus,
  RefreshCw,
  Rows3,
  Users,
  Video,
} from "lucide-react";
import type { AccountWithStats, PublicationDetail } from "@/lib/types";
import {
  DemoBadge,
  EmptyState,
  PageHeader,
  PublicationStatusBadge,
  Skeleton,
  Tabs,
} from "@/components/ui/primitives";
import { buttonClass, Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/form";
import { ConfirmDialog, Modal } from "@/components/ui/modal";
import { apiFetch } from "@/lib/client-api";
import { useToast } from "@/components/providers/toast";
import {
  addDaysKey,
  addMonthsKey,
  formatDayKey,
  formatFull,
  formatLongDate,
  formatTime,
  fromZonedInputValue,
  monthGridKeys,
  monthLabel,
  toZonedInputValue,
  todayKey,
  weekKeys,
  zonedDayKey,
} from "@/lib/time";
import { PUBLICATION_STATUS_LABELS, WEEKDAYS_SHORT, type PublicationStatus } from "@/lib/constants";
import { cn } from "@/lib/utils";

type ViewMode = "month" | "week" | "list";

interface CalendarResponse {
  items: PublicationDetail[];
  summary: { total: number; byStatus: Record<string, number> };
  from: string;
  to: string;
}

interface AccountsResponse {
  accounts: AccountWithStats[];
}

const STATUS_CELL: Record<string, string> = {
  scheduled: "border-info/25 bg-info/[0.08] text-info hover:bg-info/[0.14]",
  queued: "border-accent/25 bg-accent/[0.08] text-accent-strong hover:bg-accent/[0.14]",
  processing: "border-warning/25 bg-warning/[0.08] text-warning hover:bg-warning/[0.14]",
  published: "border-success/25 bg-success/[0.08] text-success hover:bg-success/[0.14]",
  failed: "border-danger/25 bg-danger/[0.08] text-danger hover:bg-danger/[0.14]",
  canceled: "border-line-strong bg-white/[0.03] text-faint line-through hover:bg-white/[0.05]",
};

const STATUS_DOT: Record<string, string> = {
  scheduled: "bg-info",
  queued: "bg-accent",
  processing: "bg-warning",
  published: "bg-success",
  failed: "bg-danger",
  canceled: "bg-faint",
};

const DRAGGABLE = new Set(["scheduled", "queued", "failed"]);

export function CalendarView() {
  const [view, setView] = useState<ViewMode>("month");
  const [anchor, setAnchor] = useState(() => todayKey());
  const [accountFilter, setAccountFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [detail, setDetail] = useState<PublicationDetail | null>(null);
  const [editWhen, setEditWhen] = useState("");
  const [saving, setSaving] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [canceling, setCanceling] = useState(false);
  const [dragging, setDragging] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState<string | null>(null);
  const { toast } = useToast();

  const range = useMemo(() => {
    if (view === "week") {
      const keys = weekKeys(anchor);
      return { keys, from: keys[0], to: keys[6] };
    }
    const keys = monthGridKeys(anchor);
    return { keys, from: keys[0], to: keys[keys.length - 1] };
  }, [view, anchor]);

  const { data, error, isLoading, mutate, isValidating } = useSWR<CalendarResponse>(
    `/api/calendar?from=${range.from}&to=${range.to}`,
    { refreshInterval: 30000 },
  );
  const { data: accountData } = useSWR<AccountsResponse>("/api/accounts");

  const accounts = accountData?.accounts || [];
  const items = useMemo(() => {
    let list = data?.items || [];
    if (accountFilter !== "all") list = list.filter((item) => item.account_id === accountFilter);
    if (statusFilter !== "all") list = list.filter((item) => item.status === statusFilter);
    return list;
  }, [data, accountFilter, statusFilter]);

  const itemsByDay = useMemo(() => {
    const map = new Map<string, PublicationDetail[]>();
    for (const item of items) {
      const key = zonedDayKey(item.scheduled_at);
      const arr = map.get(key) || [];
      arr.push(item);
      map.set(key, arr);
    }
    for (const arr of map.values()) arr.sort((a, b) => a.scheduled_at.localeCompare(b.scheduled_at));
    return map;
  }, [items]);

  const grouped = useMemo(() => {
    const map = new Map<string, PublicationDetail[]>();
    for (const item of items) {
      const key = zonedDayKey(item.scheduled_at);
      const arr = map.get(key) || [];
      arr.push(item);
      map.set(key, arr);
    }
    return [...map.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([day, list]) => ({
        day,
        list: [...list].sort((a, b) => a.scheduled_at.localeCompare(b.scheduled_at)),
      }));
  }, [items]);

  const counts = data?.summary.byStatus || {};
  const totalVisible = items.length;

  function shift(direction: -1 | 1) {
    if (view === "week") setAnchor(addDaysKey(anchor, direction * 7));
    else setAnchor(addMonthsKey(anchor, direction));
  }

  function openDetail(item: PublicationDetail) {
    setDetail(item);
    setEditWhen(toZonedInputValue(item.scheduled_at));
  }

  async function saveSchedule() {
    if (!detail || !editWhen) return;
    setSaving(true);
    try {
      const next = fromZonedInputValue(editWhen);
      await apiFetch(`/api/publications/${detail.id}`, {
        method: "PATCH",
        body: JSON.stringify({ scheduledAt: next }),
      });
      toast({ title: "Horário atualizado", description: "A publicação foi reprogramada e a fila foi atualizada.", variant: "success" });
      setDetail(null);
      mutate();
    } catch (err) {
      toast({ title: "Não foi possível reagendar", description: err instanceof Error ? err.message : undefined, variant: "error" });
    } finally {
      setSaving(false);
    }
  }

  async function cancelPublication() {
    if (!detail) return;
    setCanceling(true);
    try {
      await apiFetch(`/api/publications/${detail.id}/cancel`, { method: "POST" });
      toast({ title: "Publicação cancelada", variant: "success" });
      setCancelOpen(false);
      setDetail(null);
      mutate();
    } catch (err) {
      toast({ title: "Não foi possível cancelar", description: err instanceof Error ? err.message : undefined, variant: "error" });
    } finally {
      setCanceling(false);
    }
  }

  async function moveToDay(item: PublicationDetail, targetDay: string) {
    setDragOver(null);
    if (!DRAGGABLE.has(item.status)) {
      toast({ title: "Este item não pode ser movido", description: "Somente itens agendados, na fila ou com falha podem ser reprogramados.", variant: "warning" });
      return;
    }
    const current = zonedDayKey(item.scheduled_at);
    if (current === targetDay) return;
    const time = toZonedInputValue(item.scheduled_at).slice(11);
    try {
      await apiFetch(`/api/publications/${item.id}`, {
        method: "PATCH",
        body: JSON.stringify({ scheduledAt: fromZonedInputValue(`${targetDay}T${time}`) }),
      });
      toast({
        title: "Publicação movida",
        description: `Agora em ${formatDayKey(targetDay)} às ${time}.`,
        variant: "success",
      });
      mutate();
    } catch (err) {
      toast({ title: "Não foi possível mover", description: err instanceof Error ? err.message : undefined, variant: "error" });
    }
  }

  function renderCell(day: string, compact: boolean) {
    const dayItems = itemsByDay.get(day) || [];
    const inMonth = day.slice(0, 7) === anchor.slice(0, 7);
    const isToday = day === todayKey();
    const visible = compact ? dayItems.slice(0, 3) : dayItems.slice(0, 8);
    const hidden = dayItems.length - visible.length;
    return (
      <div
        key={day}
        onDragOver={(event) => {
          if (!dragging) return;
          event.preventDefault();
          event.dataTransfer.dropEffect = "move";
          setDragOver(day);
        }}
        onDragLeave={() => setDragOver((current) => (current === day ? null : current))}
        onDrop={(event) => {
          event.preventDefault();
          const id = event.dataTransfer.getData("text/plain") || dragging;
          const item = items.find((i) => i.id === id);
          if (item) void moveToDay(item, day);
        }}
        className={cn(
          "group relative flex min-w-0 flex-col border-b border-r border-line/70 p-1.5 transition",
          compact ? "min-h-[112px]" : "min-h-[340px]",
          !inMonth && "bg-[#06070a]/60",
          dragOver === day && "bg-accent/[0.07] ring-1 ring-inset ring-accent/40",
        )}
      >
        <div className="mb-1 flex items-center justify-between px-0.5">
          <span
            className={cn(
              "flex size-5 items-center justify-center rounded-md font-mono text-[10px]",
              isToday ? "bg-accent font-semibold text-white" : inMonth ? "text-muted" : "text-faint/60",
            )}
          >
            {Number(day.slice(8, 10))}
          </span>
          {dayItems.length > 0 ? <span className="font-mono text-[8.5px] text-faint">{dayItems.length}</span> : null}
        </div>
        <div className="flex min-h-0 flex-1 flex-col gap-1">
          {visible.map((item) => (
            <button
              key={item.id}
              type="button"
              draggable={DRAGGABLE.has(item.status)}
              onDragStart={(event) => {
                event.stopPropagation();
                event.dataTransfer.setData("text/plain", item.id);
                event.dataTransfer.effectAllowed = "move";
                setDragging(item.id);
              }}
              onDragEnd={() => {
                setDragging(null);
                setDragOver(null);
              }}
              onClick={() => openDetail(item)}
              title={`${item.video_title} · @${item.account_username} · ${formatTime(item.scheduled_at)}`}
              className={cn(
                "flex w-full items-center gap-1.5 overflow-hidden rounded border px-1.5 py-1 text-left transition",
                STATUS_CELL[item.status] || STATUS_CELL.canceled,
                DRAGGABLE.has(item.status) ? "cursor-grab active:cursor-grabbing" : "cursor-pointer",
                dragging === item.id && "opacity-40",
              )}
            >
              <span className={cn("size-1.5 shrink-0 rounded-full", STATUS_DOT[item.status] || "bg-faint")} />
              <span className="shrink-0 font-mono text-[8.5px] opacity-80">{formatTime(item.scheduled_at)}</span>
              <span className="min-w-0 flex-1 truncate text-[9.5px] font-medium">{item.video_title}</span>
              {item.is_demo ? <span className="shrink-0 text-[7.5px] font-semibold opacity-80">DEMO</span> : null}
            </button>
          ))}
          {hidden > 0 ? (
            <button
              type="button"
              onClick={() => setView("list")}
              className="px-1 py-0.5 text-left text-[9px] text-faint transition hover:text-muted"
            >
              +{hidden} mais
            </button>
          ) : null}
        </div>
        {dragOver === day ? (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-accent/[0.06]">
            <span className="rounded-full border border-accent/40 bg-canvas/80 px-2 py-1 text-[9px] text-accent-strong">Soltar aqui</span>
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Agenda"
        title="Calendário de publicações"
        description="Visualize a distribuição por dia, arraste para reprogramar e acompanhe o status de cada envio. Todos os horários estão em America/Sao_Paulo."
        actions={
          <>
            <Button variant="secondary" size="sm" onClick={() => mutate()} loading={isValidating}>
              <RefreshCw className="size-3.5" />
              Atualizar
            </Button>
            <Link href="/publish" className={buttonClass({ variant: "primary", size: "sm" })}>
              <Plus className="size-3.5" />
              Nova publicação
            </Link>
          </>
        }
      />

      <div className="flex flex-col gap-3 rounded-xl border border-line bg-surface/60 p-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => shift(-1)}
              className="flex size-8 items-center justify-center rounded-lg border border-line text-muted transition hover:border-line-strong hover:text-ink"
              aria-label="Período anterior"
            >
              <ChevronLeft className="size-4" />
            </button>
            <button
              type="button"
              onClick={() => shift(1)}
              className="flex size-8 items-center justify-center rounded-lg border border-line text-muted transition hover:border-line-strong hover:text-ink"
              aria-label="Próximo período"
            >
              <ChevronRight className="size-4" />
            </button>
          </div>
          <h2 className="min-w-[130px] text-sm font-medium text-ink">
            {view === "week"
              ? `${formatDayKey(range.from)} – ${formatDayKey(range.to)}`
              : monthLabel(anchor)}
          </h2>
          <Button variant="ghost" size="xs" onClick={() => setAnchor(todayKey())}>
            Hoje
          </Button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5">
            <Users className="size-3.5 text-faint" />
            <Select value={accountFilter} onChange={(event) => setAccountFilter(event.target.value)} className="h-8.5 w-auto min-w-[150px] text-xs">
              <option value="all">Todas as contas</option>
              {accounts.map((account) => (
                <option key={account.id} value={account.id}>
                  @{account.username}
                </option>
              ))}
            </Select>
          </div>
          <Select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} className="h-8.5 w-auto min-w-[140px] text-xs">
            <option value="all">Todos os status</option>
            {(Object.keys(PUBLICATION_STATUS_LABELS) as PublicationStatus[]).map((status) => (
              <option key={status} value={status}>
                {PUBLICATION_STATUS_LABELS[status]}
              </option>
            ))}
          </Select>
          <Tabs
            value={view}
            onChange={setView}
            options={[
              { value: "month", label: <span className="flex items-center gap-1.5"><CalendarDays className="size-3" /> Mês</span> },
              { value: "week", label: <span className="flex items-center gap-1.5"><Rows3 className="size-3" /> Semana</span> },
              { value: "list", label: <span className="flex items-center gap-1.5"><LayoutList className="size-3" /> Lista</span> },
            ]}
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 text-[10.5px]">
        <span className="rounded-full border border-line bg-white/[0.025] px-2.5 py-1 text-faint">
          {totalVisible} no período
        </span>
        <span className="flex items-center gap-1.5 rounded-full border border-info/20 bg-info/[0.055] px-2.5 py-1 text-info">
          <span className="size-1.5 rounded-full bg-info" />
          {(counts.scheduled || 0) + (counts.queued || 0)} agendadas
        </span>
        <span className="flex items-center gap-1.5 rounded-full border border-success/20 bg-success/[0.055] px-2.5 py-1 text-success">
          <span className="size-1.5 rounded-full bg-success" />
          {counts.published || 0} publicadas
        </span>
        <span className="flex items-center gap-1.5 rounded-full border border-danger/20 bg-danger/[0.055] px-2.5 py-1 text-danger">
          <span className="size-1.5 rounded-full bg-danger" />
          {counts.failed || 0} falhas
        </span>
        {counts.processing ? <span className="rounded-full border border-warning/20 bg-warning/[0.055] px-2.5 py-1 text-warning">{counts.processing} processando</span> : null}
        <span className="ml-auto hidden text-faint sm:block">Arraste itens para outro dia para reagendar</span>
      </div>

      {error ? (
        <div className="card">
          <EmptyState icon={CalendarDays} title="Não foi possível carregar o calendário" description={error.message} />
        </div>
      ) : isLoading ? (
        <div className="space-y-2">
          <Skeleton className="h-10 rounded-lg" />
          <div className="grid grid-cols-7 gap-px">
            {Array.from({ length: 42 }).map((_, index) => (
              <Skeleton key={index} className="h-28 rounded-none first:rounded-tl-lg" />
            ))}
          </div>
        </div>
      ) : view === "list" ? (
        <div className="card overflow-hidden">
          {grouped.length === 0 ? (
            <EmptyState
              icon={CalendarDays}
              title="Nenhuma publicação neste período"
              description="Crie uma publicação ou ajuste os filtros."
              action={<Link href="/publish" className={buttonClass({ variant: "primary", size: "sm" })}>Agendar publicação</Link>}
            />
          ) : (
            <div className="divide-y divide-line/70">
              {grouped.map((group) => (
                <div key={group.day}>
                  <div className="sticky top-16 z-10 flex items-center justify-between border-b border-line bg-[#0a0c11]/95 px-4 py-2 backdrop-blur">
                    <p className="text-[11px] font-medium text-ink">
                      {formatLongDate(`${group.day}T12:00:00-03:00`)}
                      <span className="ml-2 font-mono text-[9.5px] text-faint">{group.day}</span>
                    </p>
                    <span className="font-mono text-[9.5px] text-faint">{group.list.length} item(ns)</span>
                  </div>
                  {group.list.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => openDetail(item)}
                      className="table-row-hover flex w-full items-center gap-3 px-4 py-2.5 text-left"
                    >
                      <span className="w-11 shrink-0 text-center font-mono text-[11px] text-muted">{formatTime(item.scheduled_at)}</span>
                      <span className="flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-md border border-line bg-[#090b0f]">
                        {item.video_thumb_key ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={`/api/media/thumb/${item.video_id}`} alt="" loading="lazy" className="size-full object-cover" />
                        ) : (
                          <Video className="size-3.5 text-faint" />
                        )}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-1.5">
                          <span className="truncate text-xs font-medium text-ink">{item.video_title}</span>
                          {item.is_demo ? <DemoBadge compact /> : null}
                        </span>
                        <span className="mt-0.5 block truncate text-[10px] text-faint">
                          @{item.account_username} · {item.caption ? item.caption.slice(0, 80) : "Sem legenda"}
                        </span>
                      </span>
                      <PublicationStatusBadge status={item.status} />
                      <ChevronRight className="hidden size-3.5 text-faint sm:block" />
                    </button>
                  ))}
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="card overflow-hidden">
          <div className="overflow-x-auto">
            <div className="min-w-[820px]">
              <div className="grid grid-cols-7 border-b border-line bg-[#090b0f]">
                {WEEKDAYS_SHORT.map((day) => (
                  <div key={day} className="border-r border-line/60 px-2 py-2 text-center text-[9.5px] font-medium uppercase tracking-[0.12em] text-faint last:border-r-0">
                    {day}
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-7">
                {range.keys.map((day) => renderCell(day, view === "month"))}
              </div>
            </div>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3 text-[10px] text-faint">
        {(Object.keys(STATUS_DOT) as string[]).map((status) => (
          <span key={status} className="flex items-center gap-1.5">
            <span className={cn("size-1.5 rounded-full", STATUS_DOT[status])} />
            {PUBLICATION_STATUS_LABELS[status as PublicationStatus] || status}
          </span>
        ))}
        <span className="ml-auto flex items-center gap-1.5">
          <Clock className="size-3" /> Fuso America/Sao_Paulo
        </span>
      </div>

      <Modal
        open={!!detail}
        onClose={() => setDetail(null)}
        title={detail?.video_title}
        description={detail ? `@${detail.account_username} · ${formatLongDate(detail.scheduled_at)}` : undefined}
        size="lg"
        footer={
          detail ? (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <PublicationStatusBadge status={detail.status} />
                {detail.is_demo ? <DemoBadge /> : null}
              </div>
              <div className="flex flex-wrap gap-2">
                {detail.status !== "published" && detail.status !== "processing" && detail.status !== "canceled" ? (
                  <Button variant="danger" size="sm" onClick={() => setCancelOpen(true)}>
                    Cancelar publicação
                  </Button>
                ) : null}
                <Link href={`/history?focus=${detail.id}`} className={buttonClass({ variant: "secondary", size: "sm" })}>
                  Abrir no histórico
                </Link>
                {detail.permalink ? (
                  <a href={detail.permalink} target="_blank" rel="noreferrer" className={buttonClass({ variant: "outline", size: "sm" })}>
                    <ExternalLink className="size-3.5" /> Instagram
                  </a>
                ) : null}
              </div>
            </div>
          ) : null
        }
      >
        {detail ? (
          <div className="grid gap-4 p-5 sm:grid-cols-[170px_1fr]">
            <div className="overflow-hidden rounded-lg border border-line bg-black">
              {detail.video_thumb_key ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={`/api/media/thumb/${detail.video_id}`} alt="" className="aspect-[9/16] w-full object-cover" />
              ) : (
                <div className="flex aspect-[9/16] items-center justify-center"><Video className="size-7 text-faint" /></div>
              )}
            </div>
            <div className="space-y-4">
              <div className="rounded-lg border border-line bg-[#090b0f] p-3">
                <p className="text-[10px] uppercase tracking-wide text-faint">Legenda</p>
                <p className="mt-1 whitespace-pre-line text-xs leading-relaxed text-muted">
                  {detail.caption || "Sem legenda."}
                </p>
                {detail.hashtags ? <p className="mt-2 text-[11px] text-accent-strong">{detail.hashtags}</p> : null}
              </div>

              <dl className="grid grid-cols-2 gap-x-4 gap-y-2 rounded-lg border border-line p-3 text-[11px]">
                <dt className="text-faint">Agendada para</dt>
                <dd className="text-right text-ink">{formatFull(detail.scheduled_at)}</dd>
                <dt className="text-faint">Conta</dt>
                <dd className="text-right text-muted">@{detail.account_username}</dd>
                <dt className="text-faint">Vídeo</dt>
                <dd className="truncate text-right text-muted">{detail.video_title}</dd>
                <dt className="text-faint">Tentativas</dt>
                <dd className="text-right font-mono text-muted">{detail.attempts}/{detail.max_attempts}</dd>
                {detail.published_at ? (
                  <>
                    <dt className="text-faint">Publicada em</dt>
                    <dd className="text-right text-success">{formatFull(detail.published_at)}</dd>
                  </>
                ) : null}
              </dl>

              {detail.status !== "published" && detail.status !== "processing" && detail.status !== "canceled" ? (
                <div className="rounded-lg border border-line bg-[#090b0f] p-3">
                  <Field label="Reprogramar" hint="horário de Brasília">
                    <div className="flex gap-2">
                      <Input
                        type="datetime-local"
                        value={editWhen}
                        onChange={(event) => setEditWhen(event.target.value)}
                        className="h-9 flex-1 text-xs"
                      />
                      <Button variant="primary" size="sm" onClick={saveSchedule} loading={saving} disabled={!editWhen || editWhen === toZonedInputValue(detail.scheduled_at)}>
                        Salvar
                      </Button>
                    </div>
                  </Field>
                  <p className="mt-2 text-[10px] leading-relaxed text-faint">
                    Se o novo horário já passou, a publicação entra imediatamente na fila. O worker precisa estar ativo para processar.
                  </p>
                </div>
              ) : null}

              {detail.last_error ? (
                <div className="rounded-lg border border-danger/20 bg-danger/[0.05] p-3">
                  <p className="text-[10px] font-medium text-danger">Último erro</p>
                  <p className="mt-1 text-[11px] leading-relaxed text-danger/85">{detail.last_error}</p>
                </div>
              ) : null}
            </div>
          </div>
        ) : null}
      </Modal>

      <ConfirmDialog
        open={cancelOpen}
        onClose={() => setCancelOpen(false)}
        onConfirm={cancelPublication}
        loading={canceling}
        destructive
        title="Cancelar esta publicação?"
        description="O agendamento será marcado como cancelado. Esta ação não remove o vídeo da biblioteca e não pode publicar nada na Meta."
        confirmLabel="Cancelar publicação"
      />
    </div>
  );
}
