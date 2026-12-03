"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import useSWR from "swr";
import {
  BarChart3,
  Bell,
  CalendarDays,
  Clapperboard,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  Plus,
  Rocket,
  Send,
  Settings,
  Sparkles,
  Users,
  Workflow,
  X,
  ShieldAlert,
  ChevronRight,
} from "lucide-react";
import { cn, initials } from "@/lib/utils";
import { Brand } from "@/components/brand";
import { Avatar, Badge } from "@/components/ui/primitives";
import { buttonClass } from "@/components/ui/button";
import { apiFetch } from "@/lib/client-api";
import { useToast } from "@/components/providers/toast";
import type { Notification } from "@/lib/types";

const NAV_GROUPS = [
  {
    label: "Visão geral",
    items: [
      { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
      { href: "/analytics", label: "Analytics", icon: BarChart3 },
      { href: "/onboarding", label: "Primeiros passos", icon: Rocket },
    ],
  },
  {
    label: "Operação",
    items: [
      { href: "/accounts", label: "Minhas contas", icon: Users },
      { href: "/library", label: "Biblioteca", icon: Clapperboard },
      { href: "/publish", label: "Publicar vídeos", icon: Send },
      { href: "/calendar", label: "Calendário", icon: CalendarDays },
      { href: "/plans", label: "Filas automáticas", icon: Workflow },
      { href: "/history", label: "Histórico", icon: History },
    ],
  },
  {
    label: "Inteligência",
    items: [
      { href: "/ai", label: "IA Studio", icon: Sparkles },
      { href: "/settings", label: "Configurações", icon: Settings },
    ],
  },
];

const TITLES: Record<string, string> = {
  "/dashboard": "Dashboard",
  "/analytics": "Analytics",
  "/accounts": "Minhas contas",
  "/library": "Biblioteca de vídeos",
  "/publish": "Publicar vídeos",
  "/calendar": "Calendário",
  "/plans": "Filas automáticas",
  "/history": "Histórico",
  "/ai": "IA Studio",
  "/settings": "Configurações",
  "/onboarding": "Primeiros passos",
};

interface QueueStatusResponse {
  worker: { online: boolean; lastSeenAt: string | null };
  byStatus: Record<string, number>;
}

function QueueStatusChip() {
  const { data } = useSWR<QueueStatusResponse>("/api/queue/status", { refreshInterval: 20000 });
  if (!data) return <span className="h-7 w-28 animate-pulse rounded-md bg-white/[0.04]" />;
  const online = data.worker.online;
  return (
    <Link
      href="/settings?tab=geral"
      title={
        online
          ? `Worker ativo. Último heartbeat: ${data.worker.lastSeenAt ? new Date(data.worker.lastSeenAt).toLocaleTimeString("pt-BR") : "—"}`
          : "Worker de fila offline. Publicações agendadas não serão processadas até iniciar `npm run worker`."
      }
      className={cn(
        "hidden items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10.5px] font-medium transition md:inline-flex",
        online
          ? "border-success/20 bg-success/[0.06] text-success hover:bg-success/10"
          : "border-warning/20 bg-warning/[0.06] text-warning hover:bg-warning/10",
      )}
    >
      <span className={cn("size-1.5 rounded-full", online ? "bg-success" : "animate-pulse bg-warning")} />
      {online ? "Automação ativa" : "Automação pausada"}
    </Link>
  );
}

function NotificationsMenu({ initialUnread }: { initialUnread: number }) {
  const [open, setOpen] = useState(false);
  const [unread, setUnread] = useState(initialUnread);
  const { data, mutate } = useSWR<{ notifications: Notification[]; unread: number }>("/api/notifications", {
    refreshInterval: 60000,
  });
  useEffect(() => {
    if (data) setUnread(data.unread);
  }, [data]);

  async function markRead(ids?: string[], all?: boolean) {
    await apiFetch("/api/notifications", { method: "PATCH", body: JSON.stringify({ ids, all }) }).catch(() => undefined);
    setUnread(0);
    mutate();
  }

  const items = data?.notifications || [];

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="relative flex size-9 items-center justify-center rounded-lg text-muted transition hover:bg-white/5 hover:text-ink"
        aria-label="Notificações"
      >
        <Bell className="size-4.5" />
        {unread > 0 ? (
          <span className="absolute right-1.5 top-1.5 flex size-3.5 items-center justify-center rounded-full bg-accent text-[8px] font-bold text-white ring-2 ring-canvas">
            {unread > 9 ? "9" : unread}
          </span>
        ) : null}
      </button>
      {open ? (
        <>
          <div className="fixed inset-0 z-30" onClick={() => setOpen(false)} />
          <div className="absolute right-0 z-40 mt-2 w-[min(90vw,360px)] animate-[fade-up_0.2s_ease] overflow-hidden rounded-xl border border-line-strong bg-surface shadow-[0_30px_80px_-20px_rgba(0,0,0,0.9)]">
            <div className="flex items-center justify-between border-b border-line px-4 py-3">
              <p className="text-xs font-semibold text-ink">Notificações</p>
              {unread > 0 ? (
                <button type="button" onClick={() => markRead(undefined, true)} className="text-[10.5px] text-accent-strong hover:underline">
                  Marcar todas como lidas
                </button>
              ) : null}
            </div>
            <div className="max-h-[380px] overflow-y-auto">
              {items.length === 0 ? (
                <p className="px-4 py-10 text-center text-xs text-faint">Nenhuma notificação por enquanto.</p>
              ) : (
                items.slice(0, 12).map((item) => {
                  const tone =
                    item.type === "error"
                      ? "text-danger bg-danger/10"
                      : item.type === "warning"
                        ? "text-warning bg-warning/10"
                        : item.type === "success"
                          ? "text-success bg-success/10"
                          : "text-info bg-info/10";
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        if (!item.read_at) markRead([item.id]);
                      }}
                      className={cn(
                        "flex w-full items-start gap-3 border-b border-line/60 px-4 py-3 text-left transition hover:bg-white/[0.025]",
                        !item.read_at && "bg-white/[0.015]",
                      )}
                    >
                      <span className={cn("mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg", tone)}>
                        {item.type === "error" ? <ShieldAlert className="size-3.5" /> : <Bell className="size-3.5" />}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center justify-between gap-2">
                          <span className="truncate text-xs font-medium text-ink">{item.title}</span>
                          {!item.read_at ? <span className="size-1.5 shrink-0 rounded-full bg-accent" /> : null}
                        </span>
                        <span className="mt-0.5 line-clamp-2 block text-[11px] leading-relaxed text-faint">{item.message}</span>
                        <span className="mt-1 block text-[9.5px] text-faint/70">
                          {new Date(item.created_at).toLocaleString("pt-BR", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}
                        </span>
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}

export function AppShell({
  user,
  initialUnread,
  demoActive,
  children,
}: {
  user: { name: string; email: string };
  initialUnread: number;
  demoActive: boolean;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [demoDismissed, setDemoDismissed] = useState(false);
  const { data: queueData } = useSWR<QueueStatusResponse>("/api/queue/status", { refreshInterval: 20000 });
  const { toast } = useToast();
  const [loggingOut, setLoggingOut] = useState(false);

  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  const title = TITLES[pathname] || TITLES["/" + pathname.split("/")[1]] || "Viral Hub";
  const failed = queueData?.byStatus?.failed || 0;
  const workerOffline = queueData ? !queueData.worker.online : false;
  const scheduled = queueData?.byStatus?.scheduled || 0;

  async function logout() {
    setLoggingOut(true);
    try {
      await apiFetch("/api/auth/logout", { method: "POST" });
      window.location.href = "/login";
    } catch {
      toast({ title: "Não foi possível sair", variant: "error" });
      setLoggingOut(false);
    }
  }

  const sidebar = (
    <aside className="flex h-full w-[248px] shrink-0 flex-col border-r border-line bg-[#08090d]/95 backdrop-blur-xl">
      <div className="flex h-16 items-center px-5">
        <Link href="/dashboard" aria-label="Viral Hub">
          <Brand />
        </Link>
      </div>
      <nav className="min-h-0 flex-1 overflow-y-auto px-3 pb-4">
        {NAV_GROUPS.map((group) => (
          <div key={group.label} className="mb-5">
            <p className="px-2.5 pb-1.5 text-[9.5px] font-semibold uppercase tracking-[0.16em] text-faint/80">{group.label}</p>
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const active = pathname === item.href || pathname.startsWith(item.href + "/");
                const Icon = item.icon;
                const badge = item.href === "/history" && failed > 0 ? failed : null;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={cn(
                      "group relative flex h-8.5 items-center gap-2.5 rounded-lg px-2.5 text-[12.5px] font-medium transition",
                      active
                        ? "bg-white/[0.07] text-ink shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]"
                        : "text-muted hover:bg-white/[0.035] hover:text-ink",
                    )}
                  >
                    <Icon className={cn("size-4", active ? "text-accent-strong" : "text-faint group-hover:text-muted")} />
                    <span className="flex-1 truncate">{item.label}</span>
                    {badge ? (
                      <span className="flex h-4 min-w-4 items-center justify-center rounded bg-danger/15 px-1 font-mono text-[9px] text-danger">
                        {badge > 99 ? "99" : badge}
                      </span>
                    ) : null}
                    {active ? <span className="absolute -left-3 h-4 w-0.5 rounded-r bg-accent" /> : null}
                  </Link>
                );
              })}
            </div>
          </div>
        ))}
      </nav>
      <div className="border-t border-line p-3">
        <Link
          href="/settings?tab=perfil"
          className="flex items-center gap-2.5 rounded-lg p-2 transition hover:bg-white/[0.04]"
        >
          <Avatar name={user.name} size="sm" />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-xs font-medium text-ink">{user.name}</span>
            <span className="block truncate text-[10px] text-faint">{user.email}</span>
          </span>
          <ChevronRight className="size-3.5 text-faint" />
        </Link>
        <button
          type="button"
          onClick={logout}
          disabled={loggingOut}
          className="mt-1 flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-[11px] text-faint transition hover:bg-white/[0.04] hover:text-muted"
        >
          <LogOut className="size-3.5" />
          {loggingOut ? "Saindo…" : "Sair da conta"}
        </button>
      </div>
    </aside>
  );

  return (
    <div className="min-h-screen">
      <div className="fixed inset-y-0 left-0 z-40 hidden lg:block">{sidebar}</div>

      {mobileOpen ? (
        <div className="fixed inset-0 z-[90] lg:hidden">
          <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={() => setMobileOpen(false)} />
          <div className="absolute inset-y-0 left-0 animate-[fade-in_0.2s_ease]">{sidebar}</div>
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="absolute right-4 top-4 rounded-lg border border-line bg-surface p-2 text-muted"
            aria-label="Fechar menu"
          >
            <X className="size-4" />
          </button>
        </div>
      ) : null}

      <div className="lg:pl-[248px]">
        <header className="sticky top-0 z-30 border-b border-line bg-canvas/80 backdrop-blur-xl">
          <div className="flex h-16 items-center gap-3 px-4 sm:px-6 lg:px-8">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="flex size-9 items-center justify-center rounded-lg text-muted transition hover:bg-white/5 hover:text-ink lg:hidden"
              aria-label="Abrir menu"
            >
              <Menu className="size-4.5" />
            </button>
            <div className="flex min-w-0 items-center gap-2">
              <span className="hidden text-[11px] text-faint sm:block">Workspace</span>
              <span className="hidden text-faint/50 sm:block">/</span>
              <span className="truncate text-sm font-medium text-ink">{title}</span>
            </div>
            <div className="flex-1" />
            <QueueStatusChip />
            <Link href="/publish" className={buttonClass({ variant: "primary", size: "sm", className: "h-8 gap-1.5" })}>
              <Plus className="size-3.5" />
              <span className="hidden sm:inline">Nova publicação</span>
              <span className="sm:hidden">Publicar</span>
            </Link>
            <NotificationsMenu initialUnread={initialUnread} />
          </div>
          {demoActive && !demoDismissed ? (
            <div className="flex items-center gap-2 border-t border-warning/15 bg-warning/[0.055] px-4 py-1.5 text-[11px] text-warning sm:px-6 lg:px-8">
              <span className="font-semibold">DEMO</span>
              <span className="truncate text-warning/80">
                Dados e contas marcados como DEMO são simulações — nada é enviado ao Instagram.
              </span>
              <Link href="/settings?tab=demo" className="ml-auto hidden shrink-0 underline underline-offset-2 hover:text-warning/80 sm:block">
                Gerenciar
              </Link>
              <button type="button" onClick={() => setDemoDismissed(true)} aria-label="Ocultar aviso" className="p-0.5 hover:opacity-70">
                <X className="size-3" />
              </button>
            </div>
          ) : null}
          {workerOffline && scheduled + (queueData?.byStatus?.queued || 0) > 0 ? (
            <div className="flex items-center gap-2 border-t border-line bg-[#0a0c11] px-4 py-1.5 text-[10.5px] text-faint sm:px-6 lg:px-8">
              <span className="size-1.5 animate-pulse rounded-full bg-warning" />
              A automação está pausada: inicie o worker (<code className="font-mono text-[10px] text-muted">npm run worker</code>) para processar
              {scheduled + (queueData?.byStatus?.queued || 0)} publicação(ões).
              <Link href="/settings?tab=geral" className="ml-auto shrink-0 text-accent-strong hover:underline">
                Entender
              </Link>
            </div>
          ) : null}
        </header>

        <main className="mx-auto w-full max-w-[1440px] px-4 pb-16 pt-6 sm:px-6 lg:px-8 lg:pt-7">{children}</main>

        <footer className="mx-auto flex w-full max-w-[1440px] flex-wrap items-center justify-between gap-2 border-t border-line px-4 py-4 text-[10px] text-faint sm:px-6 lg:px-8">
          <span>Viral Hub · {new Date().getFullYear()}</span>
          <span className="flex items-center gap-3">
            <span>Fuso: America/Sao_Paulo</span>
            <Link href="/settings?tab=sobre" className="hover:text-muted">
              Sobre & limitações
            </Link>
          </span>
        </footer>
      </div>
    </div>
  );
}
