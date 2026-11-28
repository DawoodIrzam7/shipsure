import type { AgentId } from "@/types";

export interface AgentCatalogEntry {
  agentId: AgentId;
  order: number;
  name: string;
  responsibilities: string[];
}

export const AGENT_CATALOG: AgentCatalogEntry[] = [
  {
    agentId: "extract",
    order: 1,
    name: "Commitment & Requirements Extractor",
    responsibilities: [
      "Extract client-facing commitments from uploaded documents",
      "Identify requirements, deadlines, and measurable targets",
      "Assign stable commitment IDs with source pages",
    ],
  },
  {
    agentId: "architecture",
    order: 2,
    name: "Architecture Reviewer",
    responsibilities: [
      "Check whether architecture supports each commitment",
      "Identify missing components and technical contradictions",
    ],
  },
  {
    agentId: "engineering",
    order: 3,
    name: "Engineering Estimator",
    responsibilities: [
      "Compare delivery commitments with engineering evidence",
      "Highlight unrealistic timelines without inventing new estimates",
    ],
  },
  {
    agentId: "dependencies",
    order: 4,
    name: "Dependency Investigator",
    responsibilities: [
      "Identify third-party APIs and external dependencies",
      "Flag unconfirmed access, credentials, and blockers",
    ],
  },
  {
    agentId: "audit",
    order: 5,
    name: "Adversarial Commitment Auditor",
    responsibilities: [
      "Challenge findings from agents 1–4",
      "Produce final commitment assessment and recommendations",
    ],
  },
];

export const AGENT_EXECUTION_NOTE =
  "Orchestrated on the FastAPI backend (LangGraph): extract → specialists (parallel) → adversarial audit.";