import { cn } from "@/lib/utils";

export function Brand({ size = "md", className }: { size?: "sm" | "md"; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <span
        className={cn(
          "relative grid place-items-center overflow-hidden rounded-[10px] border border-white/15 bg-[linear-gradient(145deg,#8f80ff,#5b4bd8_55%,#3527a8)] shadow-[0_6px_20px_-8px_rgba(124,108,255,0.9)]",
          size === "sm" ? "size-7" : "size-8",
        )}
      >
        <svg viewBox="0 0 24 24" fill="none" className={size === "sm" ? "size-4" : "size-4.5"}>
          <path d="M9 6.6 17.4 12 9 17.4V6.6Z" fill="white" fillOpacity="0.95" />
          <circle cx="18.4" cy="5.6" r="1.6" fill="white" fillOpacity="0.55" />
        </svg>
        <span className="absolute inset-x-0 top-0 h-px bg-white/40" />
      </span>
      <span className={cn("font-semibold tracking-tight text-ink", size === "sm" ? "text-sm" : "text-[15px]")}>
        Viral <span className="text-muted">Hub</span>
      </span>
    </span>
  );
}
