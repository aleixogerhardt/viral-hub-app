"use client";

import { useState, type ReactNode } from "react";
import { Check, Copy, Loader2, type LucideIcon } from "lucide-react";
import { cn, initials } from "@/lib/utils";
import { PUBLICATION_STATUS_LABELS, type PublicationStatus } from "@/lib/constants";
import { formatNumber } from "@/lib/format";

/* ─── Badge ─────────────────────────────────────────────────────────────── */

type BadgeTone = "neutral" | "accent" | "success" | "warning" | "danger" | "info" | "demo" | "outline";

const badgeTones: Record<BadgeTone, string> = {
  neutral: "border-line-strong bg-white/[0.04] text-muted",
  accent: "border-accent/25 bg-accent/10 text-accent-strong",
  success: "border-success/20 bg-success/10 text-success",
  warning: "border-warning/20 bg-warning/10 text-warning",
  danger: "border-danger/20 bg-danger/10 text-danger",
  info: "border-info/20 bg-info/10 text-info",
  demo: "border-dashed border-warning/35 bg-warning/[0.07] text-warning",
  outline: "border-line-strong bg-transparent text-muted",
};

export function Badge({
  children,
  tone = "neutral",
  dot,
  className,
}: {
  children: ReactNode;
  tone?: BadgeTone;
  dot?: boolean;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10.5px] font-medium leading-4 whitespace-nowrap",
        badgeTones[tone],
        className,
      )}
    >
      {dot ? <span className={cn("size-1.5 rounded-full bg-current", tone === "neutral" && "opacity-70")} /> : null}
      {children}
    </span>
  );
}

const statusTones: Record<PublicationStatus, BadgeTone> = {
  scheduled: "info",
  queued: "accent",
  processing: "warning",
  published: "success",
  failed: "danger",
  canceled: "neutral",
};

export function PublicationStatusBadge({ status, className }: { status: string; className?: string }) {
  const tone = statusTones[status as PublicationStatus] || "neutral";
  const label = PUBLICATION_STATUS_LABELS[status as PublicationStatus] || status;
  return (
    <Badge tone={tone} dot className={className}>
      {label}
    </Badge>
  );
}

export function AccountStatusBadge({ status }: { status: string }) {
  const map: Record<string, { tone: BadgeTone; label: string }> = {
    connected: { tone: "success", label: "Conectada" },
    needs_reauth: { tone: "warning", label: "Reautorizar" },
    error: { tone: "danger", label: "Com erro" },
    disconnected: { tone: "neutral", label: "Desconectada" },
  };
  const meta = map[status] || { tone: "neutral" as BadgeTone, label: status };
  return (
    <Badge tone={meta.tone} dot>
      {meta.label}
    </Badge>
  );
}

export function DemoBadge({ compact }: { compact?: boolean }) {
  return (
    <Badge tone="demo" className={compact ? "px-1.5" : undefined}>
      DEMO
    </Badge>
  );
}

/* ─── Avatar ────────────────────────────────────────────────────────────── */

const gradients = [
  "from-indigo-500/80 to-sky-500/60",
  "from-fuchsia-500/70 to-rose-500/60",
  "from-emerald-500/70 to-teal-600/60",
  "from-amber-500/70 to-orange-600/60",
  "from-sky-500/70 to-blue-600/60",
  "from-violet-500/70 to-purple-600/60",
];

export function Avatar({
  src,
  name,
  size = "md",
  isDemo,
  className,
}: {
  src?: string | null;
  name: string;
  size?: "xs" | "sm" | "md" | "lg" | "xl";
  isDemo?: boolean;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  const sizes = {
    xs: "size-6 text-[9px]",
    sm: "size-8 text-[10px]",
    md: "size-10 text-xs",
    lg: "size-12 text-sm",
    xl: "size-16 text-lg",
  };
  const hash = [...name].reduce((acc, char) => acc + char.charCodeAt(0), 0) % gradients.length;
  return (
    <span className={cn("relative inline-flex shrink-0 select-none", className)}>
      {src && !failed ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
          alt={name}
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className={cn("rounded-full border border-white/10 object-cover", sizes[size])}
        />
      ) : (
        <span
          className={cn(
            "flex items-center justify-center rounded-full border border-white/10 bg-gradient-to-br font-semibold text-white",
            gradients[hash],
            sizes[size],
          )}
        >
          {initials(name)}
        </span>
      )}
      {isDemo ? <span className="absolute -bottom-0.5 -right-0.5 size-2.5 rounded-full border-2 border-canvas bg-warning" /> : null}
    </span>
  );
}

/* ─── Structure ─────────────────────────────────────────────────────────── */

export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
  children,
}: {
  eyebrow?: string;
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="animate-[fade-up_0.4s_ease]">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          {eyebrow ? <p className="mb-1.5 text-[11px] font-medium uppercase tracking-[0.14em] text-accent-strong">{eyebrow}</p> : null}
          <h1 className="text-2xl font-semibold tracking-tight text-ink sm:text-[28px]">{title}</h1>
          {description ? <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-muted">{description}</p> : null}
        </div>
        {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
      </div>
      {children}
    </div>
  );
}

export function SectionHeading({
  title,
  hint,
  action,
  icon: Icon,
}: {
  title: string;
  hint?: string;
  action?: ReactNode;
  icon?: LucideIcon;
}) {
  return (
    <div className="flex items-center justify-between gap-4">
      <div className="flex min-w-0 items-center gap-2">
        {Icon ? <Icon className="size-4 text-faint" /> : null}
        <h2 className="truncate text-sm font-medium text-ink">{title}</h2>
        {hint ? <span className="truncate text-[11px] text-faint">· {hint}</span> : null}
      </div>
      {action}
    </div>
  );
}

export function StatCard({
  label,
  value,
  hint,
  icon: Icon,
  tone,
  footer,
  unavailable,
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  icon?: LucideIcon;
  tone?: "accent" | "success" | "warning" | "danger";
  footer?: ReactNode;
  unavailable?: boolean;
}) {
  const tones = {
    accent: "text-accent-strong bg-accent/10 border-accent/15",
    success: "text-success bg-success/10 border-success/15",
    warning: "text-warning bg-warning/10 border-warning/15",
    danger: "text-danger bg-danger/10 border-danger/15",
  };
  return (
    <div className="card group relative overflow-hidden p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <p className="text-xs font-medium text-muted">{label}</p>
        {Icon ? (
          <span className={cn("rounded-lg border p-1.5", tone ? tones[tone] : "border-line bg-white/[0.03] text-faint")}>
            <Icon className="size-3.5" />
          </span>
        ) : null}
      </div>
      <div className={cn("mt-3 text-[26px] font-semibold leading-none tracking-tight text-ink", unavailable && "text-faint")}>
        {value}
      </div>
      {hint ? <div className="mt-2 flex items-center gap-1.5 text-[11px] text-faint">{hint}</div> : null}
      {footer ? <div className="mt-3 border-t border-line pt-2.5 text-[11px] text-faint">{footer}</div> : null}
    </div>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  className,
}: {
  icon?: LucideIcon;
  title: string;
  description?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col items-center justify-center px-6 py-12 text-center", className)}>
      {Icon ? (
        <div className="mb-3 flex size-11 items-center justify-center rounded-xl border border-line-strong bg-white/[0.03] text-faint">
          <Icon className="size-5" />
        </div>
      ) : null}
      <p className="text-sm font-medium text-ink">{title}</p>
      {description ? <div className="mt-1 max-w-sm text-xs leading-relaxed text-faint">{description}</div> : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

/* ─── Misc ──────────────────────────────────────────────────────────────── */

export function Spinner({ className }: { className?: string }) {
  return <Loader2 className={cn("size-4 animate-spin text-muted", className)} />;
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("shimmer rounded-md", className)} />;
}

export function ProgressBar({ value, className }: { value: number; className?: string }) {
  return (
    <div className={cn("h-1.5 w-full overflow-hidden rounded-full bg-white/[0.06]", className)}>
      <div
        className="h-full rounded-full bg-[linear-gradient(90deg,#7c6cff,#5aa9ff)] transition-[width] duration-300"
        style={{ width: `${Math.max(0, Math.min(100, value))}%` }}
      />
    </div>
  );
}

export function Tabs<T extends string>({
  value,
  options,
  onChange,
  className,
  size = "sm",
}: {
  value: T;
  options: { value: T; label: ReactNode; count?: number }[];
  onChange: (value: T) => void;
  className?: string;
  size?: "sm" | "md";
}) {
  return (
    <div className={cn("scrollbar-none inline-flex max-w-full items-center gap-0.5 overflow-x-auto rounded-lg border border-line bg-[#090b0f] p-0.5", className)}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          onClick={() => onChange(option.value)}
          className={cn(
            "inline-flex shrink-0 items-center gap-1.5 rounded-md font-medium transition",
            size === "sm" ? "h-7 px-2.5 text-[11px]" : "h-8.5 px-3 text-xs",
            value === option.value ? "bg-white/[0.08] text-ink shadow-sm" : "text-faint hover:text-muted",
          )}
        >
          {option.label}
          {option.count !== undefined ? (
            <span className={cn("rounded px-1 py-px font-mono text-[9px]", value === option.value ? "bg-white/10 text-muted" : "text-faint")}>
              {option.count}
            </span>
          ) : null}
        </button>
      ))}
    </div>
  );
}

export function CopyButton({ value, label }: { value: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          setCopied(true);
          setTimeout(() => setCopied(false), 2000);
        } catch {
          setCopied(false);
        }
      }}
      className="inline-flex items-center gap-1.5 rounded-md border border-line px-2 py-1 text-[10px] text-muted transition hover:border-line-strong hover:text-ink"
    >
      {copied ? <Check className="size-3 text-success" /> : <Copy className="size-3" />}
      {copied ? "Copiado" : label || "Copiar"}
    </button>
  );
}

export function DataSourceBadge({ sources }: { sources: string[] }) {
  if (!sources.length) return null;
  if (sources.length > 1) return <Badge tone="warning">Fonte mista</Badge>;
  if (sources[0] === "demo") return <Badge tone="demo">Métricas DEMO</Badge>;
  if (sources[0] === "manual") return <Badge tone="info">Dados manuais</Badge>;
  return <Badge tone="success">API oficial</Badge>;
}

export function MetricValue({ value, label }: { value: number | null; label: string }) {
  if (value === null) {
    return (
      <span className="text-faint" title={`${label} não disponibilizado pela API para este conteúdo`}>
        —
      </span>
    );
  }
  return <>{formatNumber(value)}</>;
}
