"use client";

export function LocalStorageNotice({ compact }: { compact?: boolean }) {
  const text =
    "Data lives in this browser only (localStorage). It does not sync across devices, ports, or hosts — stay on one URL (e.g. localhost:3000 for dev).";
  if (compact) {
    return (
      <p className="rounded-lg border border-slate-200/60 bg-white/60 px-3 py-2 text-xs text-slate-500">
        {text}
      </p>
    );
  }
  return (
    <div className="rounded-2xl border border-slate-200/80 bg-white/70 px-4 py-3 text-sm text-slate-600 shadow-sm backdrop-blur-sm">
      {text}
    </div>
  );
}