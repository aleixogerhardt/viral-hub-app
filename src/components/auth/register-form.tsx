"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { ArrowRight, Check, Eye, EyeOff, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/form";
import { apiFetch, ApiError } from "@/lib/client-api";

export function RegisterForm() {
  const router = useRouter();
  const [form, setForm] = useState({ name: "", email: "", password: "", confirm: "" });
  const [show, setShow] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const rules = useMemo(
    () => [
      { label: "Mínimo de 10 caracteres", ok: form.password.length >= 10 },
      { label: "Ao menos uma letra", ok: /[A-Za-zÀ-ÿ]/.test(form.password) },
      { label: "Ao menos um número", ok: /\d/.test(form.password) },
      { label: "Senhas coincidem", ok: form.password.length > 0 && form.password === form.confirm },
    ],
    [form.password, form.confirm],
  );

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!rules.every((r) => r.ok)) {
      setError("Revise os requisitos da senha.");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      await apiFetch("/api/auth/register", {
        method: "POST",
        body: JSON.stringify({ name: form.name, email: form.email, password: form.password }),
      });
      router.replace("/onboarding");
      router.refresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Não foi possível criar a conta.");
      setLoading(false);
    }
  }

  return (
    <div>
      <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-accent-strong">Comece agora</p>
      <h1 className="mt-2 text-2xl font-semibold tracking-tight text-ink">Criar sua conta</h1>
      <p className="mt-2 text-[13px] leading-relaxed text-muted">Configure o workspace da sua operação em poucos minutos.</p>

      <form onSubmit={submit} className="mt-7 space-y-4">
        {error ? (
          <div className="flex items-start gap-2 rounded-lg border border-danger/20 bg-danger/[0.07] px-3 py-2.5 text-[11.5px] leading-relaxed text-danger">
            <TriangleAlert className="mt-0.5 size-3.5 shrink-0" />
            {error}
          </div>
        ) : null}
        <Field label="Nome" htmlFor="name">
          <Input
            id="name"
            autoComplete="name"
            required
            placeholder="Seu nome"
            value={form.name}
            onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
          />
        </Field>
        <Field label="E-mail" htmlFor="email">
          <Input
            id="email"
            type="email"
            autoComplete="email"
            required
            placeholder="voce@empresa.com"
            value={form.email}
            onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
          />
        </Field>
        <Field label="Senha" htmlFor="password">
          <div className="relative">
            <Input
              id="password"
              type={show ? "text" : "password"}
              autoComplete="new-password"
              required
              placeholder="Crie uma senha forte"
              value={form.password}
              onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))}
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
        <Field label="Confirmar senha" htmlFor="confirm">
          <Input
            id="confirm"
            type={show ? "text" : "password"}
            autoComplete="new-password"
            required
            placeholder="Repita a senha"
            value={form.confirm}
            onChange={(e) => setForm((f) => ({ ...f, confirm: e.target.value }))}
          />
        </Field>

        <div className="grid grid-cols-2 gap-1.5 rounded-lg border border-line bg-[#090b0f] p-2.5">
          {rules.map((rule) => (
            <span key={rule.label} className={`flex items-center gap-1.5 text-[10px] ${rule.ok ? "text-success" : "text-faint"}`}>
              <Check className={`size-2.5 ${rule.ok ? "opacity-100" : "opacity-30"}`} />
              {rule.label}
            </span>
          ))}
        </div>

        <Button type="submit" variant="primary" size="lg" className="mt-1 w-full" loading={loading}>
          Criar conta
          {!loading ? <ArrowRight className="size-4" /> : null}
        </Button>
      </form>

      <p className="mt-5 text-center text-xs text-faint">
        Já tem conta?{" "}
        <Link href="/login" className="font-medium text-accent-strong hover:underline">
          Entrar
        </Link>
      </p>
      <p className="mt-6 text-center text-[9.5px] leading-relaxed text-faint/70">
        Ao criar a conta você concorda em usar apenas contas elegíveis e respeitar as políticas da Meta e do Instagram.
      </p>
    </div>
  );
}
