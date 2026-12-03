"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ArrowRight, Eye, EyeOff, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/form";
import { apiFetch, ApiError } from "@/lib/client-api";

export function LoginForm({ next }: { next: string }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setLoading(true);
    setError(null);
    try {
      await apiFetch("/api/auth/login", { method: "POST", body: JSON.stringify({ email, password }) });
      const safe = next.startsWith("/") && !next.startsWith("//") ? next : "/dashboard";
      router.replace(safe);
      router.refresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Não foi possível entrar. Tente novamente.");
      setLoading(false);
    }
  }

  return (
    <div>
      <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-accent-strong">Bem-vindo de volta</p>
      <h1 className="mt-2 text-2xl font-semibold tracking-tight text-ink">Entrar no Viral Hub</h1>
      <p className="mt-2 text-[13px] leading-relaxed text-muted">Acesse o painel da sua operação de conteúdo.</p>

      <form onSubmit={submit} className="mt-7 space-y-4">
        {error ? (
          <div className="flex items-start gap-2 rounded-lg border border-danger/20 bg-danger/[0.07] px-3 py-2.5 text-[11.5px] leading-relaxed text-danger">
            <TriangleAlert className="mt-0.5 size-3.5 shrink-0" />
            {error}
          </div>
        ) : null}
        <Field label="E-mail" htmlFor="email">
          <Input
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            required
            placeholder="voce@empresa.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </Field>
        <Field label="Senha" htmlFor="password">
          <div className="relative">
            <Input
              id="password"
              name="password"
              type={show ? "text" : "password"}
              autoComplete="current-password"
              required
              placeholder="Sua senha"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="pr-10"
            />
            <button
              type="button"
              onClick={() => setShow((v) => !v)}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-faint transition hover:text-muted"
              aria-label={show ? "Ocultar senha" : "Mostrar senha"}
            >
              {show ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
            </button>
          </div>
        </Field>
        <Button type="submit" variant="primary" size="lg" className="mt-1 w-full" loading={loading}>
          Entrar
          {!loading ? <ArrowRight className="size-4" /> : null}
        </Button>
      </form>

      <p className="mt-5 text-center text-xs text-faint">
        Ainda não tem conta?{" "}
        <Link href="/register" className="font-medium text-accent-strong hover:underline">
          Criar conta
        </Link>
      </p>

      <div className="mt-8 rounded-lg border border-line bg-white/[0.015] px-3 py-2.5 text-[10.5px] leading-relaxed text-faint">
        Sessões são protegidas com cookie HttpOnly e limites contra tentativas de login. Nunca armazenamos senhas do Instagram — apenas tokens
        OAuth criptografados.
      </div>
    </div>
  );
}
