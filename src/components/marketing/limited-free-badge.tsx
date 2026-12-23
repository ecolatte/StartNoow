"use client";

import { useLanguage } from "@/components/marketing/language-provider";
import { cn } from "@/lib/utils";

interface LimitedFreeBadgeProps {
  className?: string;
}

export function LimitedFreeBadge({ className }: LimitedFreeBadgeProps) {
  const { language } = useLanguage();
  const promoLabel = language === "cn" ? "限时免费体验" : "Limited Free Access";
  const promoDeadline = language === "cn" ? "截止 2026 年 6 月 30 日" : "Ends June 30, 2026";

  return (
    <div
      className={cn(
        "inline-flex flex-wrap items-center gap-3 rounded-full border border-cyan-300/30 bg-linear-to-r from-cyan-400/16 via-sky-400/14 to-blue-500/16 px-5 py-2 text-sm font-semibold text-slate-50 shadow-[0_0_36px_rgba(56,189,248,0.18)] ring-1 ring-inset ring-white/8 backdrop-blur-md",
        className
      )}
    >
      <span className="bg-linear-to-r from-cyan-100 via-sky-100 to-blue-100 bg-clip-text tracking-[0.18em] uppercase text-transparent">
        {promoLabel}
      </span>
      <span className="h-4 w-px bg-linear-to-b from-cyan-200/55 to-blue-200/35" />
      <span className="text-slate-100/95">{promoDeadline}</span>
    </div>
  );
}
