"use client";

import { forwardRef, type ButtonHTMLAttributes } from "react";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

type Variant = "primary" | "secondary" | "outline" | "ghost" | "danger" | "success";
type Size = "xs" | "sm" | "md" | "lg" | "icon";

const variants: Record<Variant, string> = {
  primary:
    "border border-white/10 bg-[linear-gradient(180deg,#8f80ff,#6d5cf0)] text-white shadow-[0_10px_30px_-12px_rgba(124,108,255,0.85)] hover:brightness-110 active:brightness-95",
  secondary: "border border-line-strong bg-white/[0.055] text-ink hover:bg-white/[0.085] active:bg-white/[0.06]",
  outline: "border border-line text-muted hover:border-line-strong hover:text-ink hover:bg-white/[0.03]",
  ghost: "border border-transparent text-muted hover:bg-white/[0.05] hover:text-ink",
  danger: "border border-danger/25 bg-danger/10 text-danger hover:bg-danger/15",
  success: "border border-success/25 bg-success/10 text-success hover:bg-success/15",
};

const sizes: Record<Size, string> = {
  xs: "h-7 px-2.5 text-[11px] gap-1.5 rounded-md",
  sm: "h-8.5 px-3 text-xs gap-1.5 rounded-lg",
  md: "h-10 px-4 text-sm gap-2 rounded-lg",
  lg: "h-11 px-5 text-sm gap-2 rounded-xl",
  icon: "size-9 rounded-lg",
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  loading?: boolean;
}

export function buttonClass(options: { variant?: Variant; size?: Size; className?: string } = {}): string {
  return cn(
    "inline-flex select-none items-center justify-center whitespace-nowrap font-medium transition-[background,color,border-color,filter,transform] duration-150 disabled:pointer-events-none disabled:opacity-50",
    variants[options.variant || "secondary"],
    sizes[options.size || "md"],
    options.className,
  );
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = "secondary", size = "md", className, loading, disabled, children, ...props },
  ref,
) {
  return (
    <button ref={ref} className={buttonClass({ variant, size, className })} disabled={disabled || loading} {...props}>
      {loading ? <Loader2 className="size-3.5 animate-spin" /> : null}
      {children}
    </button>
  );
});
