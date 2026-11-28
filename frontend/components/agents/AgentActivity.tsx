"use client";

import type { AgentId, AgentStepState } from "@/types";

export function AgentActivity({
  steps,
  onRetry,
  aiEnabled = false,
  running = false,
}: {
  steps: AgentStepState[];
  onRetry?: (agentId: AgentId) => void;
  aiEnabled?: boolean;
  running?: boolean;
}) {
  return (
    <div className="card overflow-hidden">
      <div className="border-b border-slate-100 px-5 py-3">
        <h3 className="text-lg font-semibold">Agent activity</h3>
        <p className="text-sm text-slate-500">
          Extract → parallel specialists → adversarial audit
          {!aiEnabled && " · turn AI on to run the agents"}
        </p>
      </div>
      <ol className="divide-y divide-slate-100">
        {steps.map((step, index) => (
          <li
            key={step.agentId}
            className={`flex items-start gap-4 px-5 py-4 transition-colors ${
              step.status === "running" ? "bg-sky-50/60" : ""
            }`}
          >
            <StepBadge index={index} status={step.status} />
            <div className="flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <p className="font-medium text-slate-900">{step.label}</p>
                <StatusPill status={step.status} running={running} />
                {step.model && (
                  <span className="text-xs text-slate-500">{step.model}</span>
                )}
              </div>
              {step.error && (
                <p className="mt-1 text-sm text-rose-600">{step.error}</p>
              )}
              {(step.usage?.totalTokens != null || step.durationMs != null) && (
                <p className="mt-1 text-xs text-slate-500">
                  {[
                    step.usage?.totalTokens != null &&
                      `${step.usage.totalTokens.toLocaleString()} tokens`,
                    step.llmCalls != null &&
                      `${step.llmCalls} model call${step.llmCalls === 1 ? "" : "s"}`,
                    step.durationMs != null && `${(step.durationMs / 1000).toFixed(1)}s`,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              )}
            </div>
            {aiEnabled && step.status === "failed" && onRetry && (
              <button
                type="button"
                className="btn-secondary text-xs"
                onClick={() => onRetry(step.agentId)}
              >
                Retry
              </button>
            )}
          </li>
        ))}
      </ol>
    </div>
  );
}

function Spinner({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg
      className={`animate-spin ${className}`}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
    >
      <circle
        className="opacity-25"
        cx="12"
        cy="12"
        r="10"
        stroke="currentColor"
        strokeWidth="4"
      />
      <path
        className="opacity-90"
        fill="currentColor"
        d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z"
      />
    </svg>
  );
}

function StepBadge({
  index,
  status,
}: {
  index: number;
  status: AgentStepState["status"];
}) {
  if (status === "running") {
    return (
      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-sky-100 text-sky-700">
        <Spinner />
      </div>
    );
  }
  if (status === "completed") {
    return (
      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-sm font-bold text-emerald-700">
        ✓
      </div>
    );
  }
  if (status === "failed") {
    return (
      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-rose-100 text-sm font-bold text-rose-700">
        !
      </div>
    );
  }
  return (
    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-100 text-xs font-bold text-slate-600">
      {index + 1}
    </div>
  );
}

function StatusPill({
  status,
  running,
}: {
  status: AgentStepState["status"];
  running: boolean;
}) {
  const map = {
    pending: "bg-slate-100 text-slate-600",
    running: "bg-sky-100 text-sky-800",
    completed: "bg-emerald-100 text-emerald-800",
    failed: "bg-rose-100 text-rose-800",
    skipped: "bg-slate-100 text-slate-500",
  };
  const label = status === "running" && running ? "Working…" : status;
  return (
    <span
      className={`rounded-full px-2 py-0.5 text-xs font-semibold capitalize ${map[status]} ${
        status === "running" ? "animate-pulse" : ""
      }`}
    >
      {label}
    </span>
  );
}
