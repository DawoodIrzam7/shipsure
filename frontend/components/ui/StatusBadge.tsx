import type { CommitmentStatus } from "@/types";

const styles: Record<CommitmentStatus, string> = {
  Supported: "bg-emerald-500/10 text-emerald-800 ring-emerald-500/20",
  "Partially Supported": "bg-amber-500/10 text-amber-900 ring-amber-500/20",
  Unsupported: "bg-rose-500/10 text-rose-800 ring-rose-500/20",
  Unverified: "bg-slate-500/10 text-slate-700 ring-slate-400/20",
};

export function StatusBadge({ status }: { status: CommitmentStatus }) {
  return (
    <span
      className={`badge-soft ring-1 ring-inset ${styles[status]}`}
    >
      {status}
    </span>
  );
}