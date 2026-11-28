"use client";

import { AGENT_CATALOG, AGENT_EXECUTION_NOTE } from "@/lib/agents/catalog";

/** Collapsed reference: what each of the five agents does. */
export function AgentCatalogView() {
  return (
    <details className="card group p-5">
      <summary className="cursor-pointer list-none text-lg font-semibold">
        <span className="mr-2 inline-block text-slate-400 transition group-open:rotate-90">
          ▸
        </span>
        How the five agents work
      </summary>
      <p className="mt-2 text-sm text-slate-600">{AGENT_EXECUTION_NOTE}</p>
      <ul className="mt-4 grid gap-4 lg:grid-cols-2">
        {AGENT_CATALOG.map((agent) => (
          <li key={agent.agentId} className="rounded-xl border border-slate-100 p-4">
            <p className="text-xs font-bold uppercase text-cyan-600">
              Agent {agent.order}
            </p>
            <h4 className="mt-1 font-semibold">{agent.name}</h4>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-600">
              {agent.responsibilities.map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
    </details>
  );
}
