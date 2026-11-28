"use client";

import { AnalysisNotices } from "@/components/agents/AnalysisNotices";
import { CommitmentLedger } from "@/components/commitments/CommitmentLedger";
import { useProject } from "@/components/projects/ProjectProvider";

export default function CommitmentLedgerPage() {
  const { projectId, analysis } = useProject();
  return (
    <div className="space-y-4">
      <AnalysisNotices analysis={analysis} />
      <CommitmentLedger
        projectId={projectId}
        items={analysis?.ledger ?? []}
      />
    </div>
  );
}
