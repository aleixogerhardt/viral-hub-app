"use client";

import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { formatCompact, formatNumber } from "@/lib/format";
import { formatDayKey } from "@/lib/time";

const axisStyle = { fill: "#626a7c", fontSize: 10, fontFamily: "var(--font-mono)" };

function ChartTooltip({
  active,
  payload,
  label,
  formatter,
}: {
  active?: boolean;
  payload?: { name?: string; value?: number; color?: string; dataKey?: string }[];
  label?: string;
  formatter?: (value: number, name: string) => string;
}) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg border border-line-strong bg-[#0c0f15]/95 px-3 py-2 shadow-2xl backdrop-blur">
      <p className="mb-1 text-[10px] text-faint">{label && label.match(/^\d{4}-\d{2}-\d{2}$/) ? formatDayKey(label) : label}</p>
      {payload.map((item) => (
        <div key={item.dataKey} className="flex items-center justify-between gap-4 text-[11px]">
          <span className="flex items-center gap-1.5 text-muted">
            <span className="size-1.5 rounded-full" style={{ background: item.color }} />
            {item.name}
          </span>
          <span className="font-mono text-ink">{formatter ? formatter(Number(item.value || 0), String(item.dataKey)) : formatNumber(Number(item.value || 0))}</span>
        </div>
      ))}
    </div>
  );
}

export function ViewsChart({ data }: { data: { date: string; views: number }[] }) {
  return (
    <ResponsiveContainer width="100%" height={250}>
      <AreaChart data={data} margin={{ top: 8, right: 6, left: -18, bottom: 0 }}>
        <defs>
          <linearGradient id="views-gradient" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#8c7cff" stopOpacity={0.32} />
            <stop offset="100%" stopColor="#8c7cff" stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid strokeDasharray="3 3" stroke="#1b202b" vertical={false} />
        <XAxis
          dataKey="date"
          tick={axisStyle}
          axisLine={false}
          tickLine={false}
          tickFormatter={(v: string) => formatDayKey(v).replace(" ", " ")}
          minTickGap={36}
        />
        <YAxis tick={axisStyle} axisLine={false} tickLine={false} tickFormatter={formatCompact} width={48} />
        <Tooltip content={<ChartTooltip />} cursor={{ stroke: "#2a3140" }} />
        <Area type="monotone" dataKey="views" name="Visualizações" stroke="#9b8dff" strokeWidth={2} fill="url(#views-gradient)" dot={false} activeDot={{ r: 3, strokeWidth: 0 }} />
      </AreaChart>
    </ResponsiveContainer>
  );
}

export function PublicationsChart({ data }: { data: { date: string; published: number; failed: number }[] }) {
  return (
    <ResponsiveContainer width="100%" height={220}>
      <BarChart data={data} margin={{ top: 8, right: 6, left: -24, bottom: 0 }} barGap={2}>
        <CartesianGrid strokeDasharray="3 3" stroke="#1b202b" vertical={false} />
        <XAxis dataKey="date" tick={axisStyle} axisLine={false} tickLine={false} tickFormatter={(v: string) => formatDayKey(v)} minTickGap={30} />
        <YAxis tick={axisStyle} axisLine={false} tickLine={false} allowDecimals={false} width={36} />
        <Tooltip content={<ChartTooltip formatter={(v) => formatNumber(v)} />} cursor={{ fill: "rgba(255,255,255,0.025)" }} />
        <Bar dataKey="published" name="Publicadas" fill="#7c6cff" radius={[3, 3, 0, 0]} maxBarSize={10} />
        <Bar dataKey="failed" name="Falhas" fill="#fb7185" radius={[3, 3, 0, 0]} maxBarSize={10} />
      </BarChart>
    </ResponsiveContainer>
  );
}

export function GrowthChart({ data }: { data: { date: string; followers: number }[] }) {
  const has = data.some((d) => d.followers > 0);
  if (!has) {
    return <div className="grid h-[220px] place-items-center text-xs text-faint">Sem histórico de seguidores disponível.</div>;
  }
  return (
    <ResponsiveContainer width="100%" height={220}>
      <LineChart data={data} margin={{ top: 8, right: 6, left: -18, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#1b202b" vertical={false} />
        <XAxis dataKey="date" tick={axisStyle} axisLine={false} tickLine={false} tickFormatter={(v: string) => formatDayKey(v)} minTickGap={40} />
        <YAxis tick={axisStyle} axisLine={false} tickLine={false} tickFormatter={formatCompact} width={48} domain={["dataMin", "dataMax"]} />
        <Tooltip content={<ChartTooltip formatter={(v) => formatNumber(v)} />} cursor={{ stroke: "#2a3140" }} />
        <Line type="monotone" dataKey="followers" name="Seguidores" stroke="#3ddc97" strokeWidth={2} dot={false} activeDot={{ r: 3, strokeWidth: 0 }} />
      </LineChart>
    </ResponsiveContainer>
  );
}

export function EngagementChart({ data }: { data: { name: string; value: number }[] }) {
  return (
    <ResponsiveContainer width="100%" height={240}>
      <BarChart data={data} layout="vertical" margin={{ top: 4, right: 24, left: 4, bottom: 4 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#1b202b" horizontal={false} />
        <XAxis type="number" tick={axisStyle} axisLine={false} tickLine={false} tickFormatter={formatCompact} />
        <YAxis type="category" dataKey="name" tick={{ ...axisStyle, fontSize: 11 }} axisLine={false} tickLine={false} width={86} />
        <Tooltip content={<ChartTooltip />} cursor={{ fill: "rgba(255,255,255,0.025)" }} />
        <Bar dataKey="value" name="Total" fill="#7c6cff" radius={[0, 4, 4, 0]} maxBarSize={16} />
      </BarChart>
    </ResponsiveContainer>
  );
}

export function MiniSparkline({ data, color = "#8c7cff" }: { data: { value: number }[]; color?: string }) {
  return (
    <ResponsiveContainer width="100%" height={38}>
      <AreaChart data={data} margin={{ top: 2, right: 0, left: 0, bottom: 0 }}>
        <defs>
          <linearGradient id={`spark-${color.replace("#", "")}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity={0.3} />
            <stop offset="100%" stopColor={color} stopOpacity={0} />
          </linearGradient>
        </defs>
        <Area type="monotone" dataKey="value" stroke={color} strokeWidth={1.5} fill={`url(#spark-${color.replace("#", "")})`} dot={false} />
      </AreaChart>
    </ResponsiveContainer>
  );
}
