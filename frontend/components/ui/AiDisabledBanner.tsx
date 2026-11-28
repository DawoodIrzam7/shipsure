"use client";

import { AI_DISABLED_MESSAGE, isAiEnabledClient } from "@/lib/feature-flags";
import { useMounted } from "@/lib/use-mounted";

export function AiDisabledBanner() {
  const mounted = useMounted();
  if (!mounted || isAiEnabledClient()) return null;
  return (
    <div
      className="flex gap-3 rounded-2xl border border-amber-200/80 bg-gradient-to-r from-amber-50 to-orange-50 px-5 py-4 text-sm text-amber-950 shadow-sm"
      role="status"
      suppressHydrationWarning
    >
      <span className="text-lg" aria-hidden>
        ◇
      </span>
      <p className="leading-relaxed">{AI_DISABLED_MESSAGE}</p>
    </div>
  );
}