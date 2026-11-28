"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { StatusBadge } from "@/components/ui/StatusBadge";
import type { CommitmentStatus, LedgerCommitment } from "@/types";

export function CommitmentLedger({
  projectId,
  items,
}: {
  projectId: string;
  items: LedgerCommitment[];
}) {
  const [filter, setFilter] = useState<CommitmentStatus | "All">("All");
  const filtered = useMemo(
    () =>
      filter === "All" ? items : items.filter((i) => i.status === filter),
    [filter, items]
  );

  return (
    <div className="card overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-3">
        <h3 className="text-lg font-semibold">Commitment Ledger</h3>
        <select
          className="input max-w-[220px]"
          value={filter}
          onChange={(e) => setFilter(e.target.value as CommitmentStatus | "All")}
        >
          <option value="All">All statuses</option>
          <option value="Supported">Supported</option>
          <option value="Partially Supported">Partially Supported</option>
          <option value="Unsupported">Unsupported</option>
          <option value="Unverified">Unverified</option>
        </select>
      </div>
      {filtered.length === 0 ? (
        <div className="space-y-2 p-5 text-sm text-slate-600">
          <p>No commitments in the ledger yet.</p>
          <p>
            Commitments appear here after a successful five-agent analysis. In
            Phase 1, upload and validate documents only — no fabricated
            commitments are shown.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="min-w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">ID</th>
                <th className="px-4 py-3">Commitment</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Confidence</th>
                <th className="px-4 py-3">Risk</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((item) => (
                <tr key={item.commitmentId} className="hover:bg-slate-50/80">
                  <td className="px-4 py-3 font-mono text-xs">{item.commitmentId}</td>
                  <td className="px-4 py-3">
                    <Link
                      href={`/projects/${projectId}/commitments/${encodeURIComponent(item.commitmentId)}`}
                      className="font-medium text-cyan-800 hover:underline"
                    >
                      {item.title}
                    </Link>
                    <p className="mt-0.5 line-clamp-2 text-xs text-slate-500">
                      {item.sourceDocument} · p. {item.sourcePages.join(", ")}
                    </p>
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge status={item.status} />
                  </td>
                  <td className="px-4 py-3 capitalize">{item.confidence}</td>
                  <td className="max-w-xs px-4 py-3 text-xs text-slate-600">
                    {item.risk}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}