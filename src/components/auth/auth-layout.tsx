import type { ReactNode } from "react";
import { CalendarClock, ChartNoAxesColumn, Layers, ShieldCheck, Sparkles } from "lucide-react";
import { Brand } from "@/components/brand";

const features = [
  { icon: Layers, title: "Multi-conta", text: "Conecte todos os perfis e opere a partir de um painel." },
  { icon: CalendarClock, title: "Fila inteligente", text: "Agendamento, espaçamento e limites por conta." },
  { icon: ChartNoAxesColumn, title: "Dados reais", text: "Métricas da API oficial, sem números inventados." },
  { icon: ShieldCheck, title: "Acesso seguro", text: "OAuth da Meta. Nenhuma senha do Instagram é armazenada." },
];

const queueRows = [
  { account: "conta.principal", color: "from-indigo-400/70 to-violet-500/60", time: "09:30" },
  { account: "humor.diario", color: "from-rose-400/70 to-orange-500/60", time: "12:00" },
  { account: "curiosidades.br", color: "from-emerald-400/70 to-teal-500/60", time: "18:30" },
];

export function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="relative min-h-screen overflow-hidden bg-canvas">
      <div className="pointer-events-none absolute inset-0 grid-texture opacity-60" />
      <div className="relative mx-auto grid min-h-screen max-w-[1500px] lg:grid-cols-[1.08fr_0.92fr]">
        <section className="relative hidden flex-col justify-between overflow-hidden border-r border-line px-12 py-10 lg:flex xl:px-16">
          <div className="pointer-events-none absolute -left-32 top-1/4 size-[520px] rounded-full bg-accent/[0.09] blur-[120px]" />
          <div className="pointer-events-none absolute -bottom-40 right-0 size-[420px] rounded-full bg-info/[0.06] blur-[120px]" />
          <Brand />

          <div className="relative max-w-lg">
            <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-line-strong bg-white/[0.03] px-3 py-1 text-[10.5px] text-muted">
              <Sparkles className="size-3 text-accent-strong" />
              Distribuição de conteúdo em escala
            </div>
            <h1 className="text-[42px] font-semibold leading-[1.08] tracking-[-0.03em] text-ink xl:text-[48px]">
              Sua operação de Reels,
              <br />
              <span className="text-gradient">finalmente em um só lugar.</span>
            </h1>
            <p className="mt-5 max-w-md text-[13.5px] leading-relaxed text-muted">
              Centralize contas, vídeos, agendamentos e desempenho. Distribua um vídeo para vários perfis com uma única operação — dentro das
              regras da API oficial da Meta.
            </p>
            <div className="mt-8 grid grid-cols-2 gap-x-6 gap-y-4">
              {features.map((feature) => (
                <div key={feature.title} className="flex items-start gap-2.5">
                  <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg border border-line-strong bg-white/[0.03]">
                    <feature.icon className="size-3.5 text-accent-strong" />
                  </span>
                  <div>
                    <p className="text-xs font-medium text-ink">{feature.title}</p>
                    <p className="mt-0.5 text-[10.5px] leading-relaxed text-faint">{feature.text}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="relative mt-10 w-full max-w-lg">
            <div className="card overflow-hidden p-0">
              <div className="flex items-center justify-between border-b border-line px-4 py-3">
                <div>
                  <p className="text-[10px] font-medium uppercase tracking-[0.14em] text-faint">Exemplo de fila</p>
                  <p className="mt-0.5 text-xs text-ink">Distribuição das próximas publicações</p>
                </div>
                <span className="flex items-center gap-1.5 rounded-full border border-success/20 bg-success/[0.07] px-2 py-0.5 text-[9.5px] text-success">
                  <span className="size-1.5 rounded-full bg-success" />
                  No ar
                </span>
              </div>
              <div className="space-y-1 p-2">
                {queueRows.map((row) => (
                  <div key={row.account} className="flex items-center gap-3 rounded-lg px-2.5 py-2.5 transition hover:bg-white/[0.025]">
                    <span className={`size-7 rounded-full bg-gradient-to-br ${row.color} ring-1 ring-white/10`} />
                    <div className="min-w-0 flex-1">
                      <p className="text-[11px] font-medium text-ink">@{row.account}</p>
                      <div className="mt-1 flex items-center gap-1.5">
                        <span className="h-1 w-16 rounded-full bg-white/10" />
                        <span className="h-1 w-8 rounded-full bg-white/[0.06]" />
                      </div>
                    </div>
                    <span className="font-mono text-[10px] text-faint">{row.time}</span>
                    <span className="size-1.5 rounded-full bg-accent" />
                  </div>
                ))}
              </div>
              <div className="flex items-center justify-between border-t border-line bg-[#090b0f] px-4 py-2.5 text-[9.5px] text-faint">
                <span>3 contas · 1 vídeo · 3 publicações</span>
                <span>America/Sao_Paulo</span>
              </div>
            </div>
          </div>

          <p className="relative mt-8 text-[10px] text-faint/70">Instagram Graph API · OAuth oficial · Tokens criptografados no servidor</p>
        </section>

        <section className="relative flex min-h-screen flex-col px-6 py-8 sm:px-10 lg:px-14 xl:px-20">
          <div className="mb-10 lg:hidden">
            <Brand />
          </div>
          <div className="flex flex-1 items-center justify-center">
            <div className="w-full max-w-[380px] animate-[fade-up_0.5s_cubic-bezier(0.22,1,0.36,1)]">{children}</div>
          </div>
          <p className="mt-8 text-center text-[10px] text-faint/60">
            Ferramenta independente. Não afiliada à Meta Platforms, Inc.
          </p>
        </section>
      </div>
    </div>
  );
}
