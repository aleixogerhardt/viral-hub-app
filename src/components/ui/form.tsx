"use client";

import { forwardRef, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from "react";
import { Check, ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

const fieldBase =
  "w-full rounded-lg border border-line bg-[#0a0c11] px-3 text-sm text-ink placeholder:text-faint transition focus:border-accent/60 focus:bg-[#0c0f15] focus:outline-none focus:ring-2 focus:ring-accent/15 disabled:cursor-not-allowed disabled:opacity-60";

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function Input(
  { className, ...props },
  ref,
) {
  return <input ref={ref} className={cn(fieldBase, "h-10", className)} {...props} />;
});

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(function Textarea(
  { className, ...props },
  ref,
) {
  return <textarea ref={ref} className={cn(fieldBase, "min-h-24 resize-y py-2.5 leading-relaxed", className)} {...props} />;
});

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(function Select(
  { className, children, ...props },
  ref,
) {
  return (
    <div className="relative">
      <select ref={ref} className={cn(fieldBase, "h-10 appearance-none pr-9", className)} {...props}>
        {children}
      </select>
      <ChevronDown className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-faint" />
    </div>
  );
});

export function Label({ children, className, htmlFor, hint }: { children: ReactNode; className?: string; htmlFor?: string; hint?: string }) {
  return (
    <label htmlFor={htmlFor} className={cn("flex items-center justify-between gap-3 text-xs font-medium text-muted", className)}>
      <span>{children}</span>
      {hint ? <span className="font-normal text-faint">{hint}</span> : null}
    </label>
  );
}

export function Field({
  label,
  hint,
  error,
  htmlFor,
  children,
  className,
  description,
}: {
  label?: ReactNode;
  hint?: string;
  error?: string;
  htmlFor?: string;
  children: ReactNode;
  className?: string;
  description?: string;
}) {
  return (
    <div className={cn("space-y-1.5", className)}>
      {label ? (
        <Label htmlFor={htmlFor} hint={hint}>
          {label}
        </Label>
      ) : null}
      {children}
      {description && !error ? <p className="text-[11px] leading-relaxed text-faint">{description}</p> : null}
      {error ? <p className="text-[11px] text-danger">{error}</p> : null}
    </div>
  );
}

export function Checkbox({
  checked,
  onChange,
  label,
  description,
  disabled,
  className,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label?: ReactNode;
  description?: string;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <label className={cn("group flex cursor-pointer items-start gap-2.5", disabled && "cursor-not-allowed opacity-50", className)}>
      <span
        onClick={(event) => {
          if (disabled) return;
          event.preventDefault();
          onChange(!checked);
        }}
        onKeyDown={(event) => {
          if (disabled) return;
          if (event.key === " " || event.key === "Enter") {
            event.preventDefault();
            onChange(!checked);
          }
        }}
        role="checkbox"
        aria-checked={checked}
        tabIndex={0}
        className={cn(
          "mt-0.5 flex size-4.5 shrink-0 items-center justify-center rounded-[5px] border transition",
          checked ? "border-accent bg-accent text-white" : "border-line-strong bg-[#0a0c11] group-hover:border-faint",
        )}
      >
        {checked ? <Check className="size-3" strokeWidth={3} /> : null}
      </span>
      {label || description ? (
        <span className="min-w-0">
          {label ? <span className="block text-xs leading-5 text-ink">{label}</span> : null}
          {description ? <span className="block text-[11px] leading-4 text-faint">{description}</span> : null}
        </span>
      ) : null}
    </label>
  );
}

export function Switch({
  checked,
  onChange,
  disabled,
  label,
  description,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  label?: string;
  description?: string;
}) {
  return (
    <div className="flex items-center justify-between gap-4">
      {label ? (
        <div>
          <p className="text-sm text-ink">{label}</p>
          {description ? <p className="mt-0.5 text-xs text-faint">{description}</p> : null}
        </div>
      ) : null}
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cn(
          "relative h-5.5 w-9.5 shrink-0 rounded-full border transition disabled:opacity-50",
          checked ? "border-accent/50 bg-accent" : "border-line-strong bg-white/10",
        )}
      >
        <span
          className={cn(
            "absolute top-0.5 size-4 rounded-full bg-white shadow transition-transform",
            checked ? "translate-x-4.5" : "translate-x-0.5",
          )}
        />
      </button>
    </div>
  );
}
