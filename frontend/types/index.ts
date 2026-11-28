export type CommitmentStatus =
  | "Supported"
  | "Partially Supported"
  | "Unsupported"
  | "Unverified";

export type EvidenceType = "fact" | "inference" | "unknown";

export type AgentId =
  | "extract"
  | "architecture"
  | "engineering"
  | "dependencies"
  | "audit";

export type AgentRunStatus =
  | "pending"
  | "running"
  | "completed"
  | "failed"
  | "skipped";

export type PageExtractionMethod = "text" | "ocr" | "text+ocr" | "failed";

export interface PageText {
  page: number;
  text: string;
  method?: PageExtractionMethod;
  ocrConfidence?: number;
  lowConfidence?: boolean;
  error?: string;
}

export type DocumentProcessingStatus =
  | "ready"
  | "no_text"
  | "error"
  | "warning";

export interface ProjectDocument {
  id: string;
  name: string;
  uploadedAt: string;
  fileSizeBytes: number;
  pageCount: number;
  charCount: number;
  pages: PageText[];
  lowTextWarning?: boolean;
  ocrPages?: number[];
  failedPages?: number[];
  lowConfidencePages?: number[];
  omittedPages?: number[];
  extractionWarnings?: string[];
  processingStatus: DocumentProcessingStatus;
  processingError?: string;
}

export interface ProjectMeta {
  id: string;
  name: string;
  description?: string;
  createdAt: string;
  updatedAt: string;
  documentCount: number;
  lastAnalysisAt?: string;
}

export interface ProjectData {
  meta: ProjectMeta;
  documents: ProjectDocument[];
}

export type Grounding =
  | "verified"
  | "approximate"
  | "not_found"
  | "invalid_reference"
  | "missing";

export interface ExtractedCommitment {
  commitmentId: string;
  title: string;
  description: string;
  category?: string;
  sourceDocument: string;
  sourcePages: number[];
  evidenceSnippet: string;
  evidenceType: EvidenceType;
  requirement?: string;
  assumptions?: string[];
}

export interface ArchitectureFinding {
  commitmentId: string;
  /** null = documents don't allow a determination (or support is only partial). */
  supportsCommitment: boolean | null;
  summary: string;
  gaps: string[];
  contradictions: string[];
  evidenceRefs: string[];
  sourceDocument?: string;
  sourcePages?: number[];
  missingEvidence?: string[];
  risk?: string;
  recommendation?: string;
}

export interface EngineeringFinding {
  commitmentId: string;
  timelineRisk: "low" | "medium" | "high" | "unknown";
  summary: string;
  estimateConflicts: string[];
  scopeGaps: string[];
  evidenceRefs: string[];
  disclaimer: string;
  sourceDocument?: string;
  sourcePages?: number[];
  risks?: string[];
  recommendations?: string[];
}

export interface DependencyFinding {
  commitmentId: string;
  dependencies: {
    name: string;
    status: "confirmed" | "unconfirmed" | "assumed" | "unknown";
    blockerRisk: "low" | "medium" | "high";
    notes: string;
    sourceDocument?: string;
    sourcePages?: number[];
    missingInformation?: string[];
    recommendedAction?: string;
  }[];
  summary: string;
  openQuestions: string[];
}

export interface LedgerCommitment {
  commitmentId: string;
  title: string;
  description: string;
  sourceDocument: string;
  sourcePages: number[];
  evidenceSnippet: string;
  evidenceType: EvidenceType;
  requirement?: string;
  architectureFinding?: ArchitectureFinding;
  engineeringFinding?: EngineeringFinding;
  dependencyFinding?: DependencyFinding;
  assumptions: string[];
  status: CommitmentStatus;
  confidence: "low" | "medium" | "high";
  risk: string;
  recommendation: string;
  agentSources: AgentId[];
  auditNotes?: string;
  explanation?: string;
  contradictoryEvidence?: string[];
  grounding?: Grounding;
  groundingNote?: string;
  stableKey?: string;
}

export interface AgentStepState {
  agentId: AgentId;
  label: string;
  status: AgentRunStatus;
  startedAt?: string;
  completedAt?: string;
  error?: string;
  model?: string;
  usage?: { promptTokens?: number; completionTokens?: number; totalTokens?: number };
  durationMs?: number;
  llmCalls?: number;
}

export interface QualityFlag {
  code: string;
  message: string;
  agentId?: string;
  commitmentId?: string;
}

export interface AnalysisResult {
  id: string;
  projectId: string;
  createdAt: string;
  commitments: ExtractedCommitment[];
  architecture: ArchitectureFinding[];
  engineering: EngineeringFinding[];
  dependencies: DependencyFinding[];
  ledger: LedgerCommitment[];
  agentSteps: AgentStepState[];
  documentNames: string[];
  runId?: string;
  partial?: boolean;
  failedAgents?: string[];
  warnings?: string[];
  qualityFlags?: QualityFlag[];
}

export type RecommendationPriority = "Critical" | "High" | "Medium" | "Low";

export type PlanPhase =
  | "before_commitment"
  | "planning"
  | "implementation"
  | "before_delivery"
  | "monitor";

export interface EvidenceLink {
  sourceDocument: string;
  sourcePages: number[];
  evidenceSnippet: string;
  citedBy: "audit" | "architecture" | "engineering" | "dependencies";
  /** True only when the quote was matched against the extracted page text. */
  verified: boolean;
  grounding?: Grounding;
}

export interface RemediationIssue {
  issueId: string;
  commitmentId: string;
  source: EvidenceLink["citedBy"];
  summary: string;
  details: string[];
  evidence: EvidenceLink[];
}

export interface Recommendation {
  recommendationId: string;
  priority: RecommendationPriority;
  priorityReasons: string[];
  planPhase: PlanPhase;
  commitmentIds: string[];
  issueIds: string[];
  sourceDocuments: string[];
  evidence: EvidenceLink[];
  relatedRisks: string[];
  relatedDependencies: string[];
  title: string;
  issue: string;
  whyItMatters: string;
  action: string;
  rationale: string;
  alternatives: { option: string; tradeoffs: string }[];
  openQuestions: string[];
  dependencies: string[];
  consequenceIfUnresolved: string;
  roles: string[];
  assumptions: string[];
}

export interface ReadinessSummary {
  verdict: "not_ready" | "proceed_with_caution" | "no_blocking_issues_identified";
  headline: string;
  statusCounts: Record<string, number>;
  priorityCounts: Record<string, number>;
  openRisks: number;
  resolvedRisks: number;
  resolutionNote: string;
  criticalCommitments: {
    commitmentId: string;
    title: string;
    status: CommitmentStatus;
    priority: RecommendationPriority;
  }[];
  topActions: string[];
  blockingDependencies: {
    name: string;
    commitmentId: string;
    status: string;
    blockerRisk: string;
    missingInformation: string[];
  }[];
  assumptionsToConfirm: string[];
  resolveBeforeProceeding: string[];
}

export interface RecommendationSet {
  id: string;
  projectId: string;
  /** AnalysisResult.id this set was generated from (used to detect a stale set). */
  analysisId: string;
  createdAt: string;
  runId?: string;
  recommendations: Recommendation[];
  issues: RemediationIssue[];
  plan: { phase: PlanPhase; label: string; recommendationIds: string[] }[];
  readiness: ReadinessSummary;
  uncoveredCommitmentIds: string[];
  partial: boolean;
  warnings: string[];
  totalTokens?: number;
}

export interface ImpactEvidence {
  sourceDocument: string;
  sourcePages: number[];
  evidenceSnippet: string;
  grounding?: Grounding;
}

export interface ImpactDelta {
  commitmentId: string;
  title: string;
  status: CommitmentStatus;
  evidence: ImpactEvidence;
  reason?: string;
}

export interface ChangeImpactEntry {
  id: string;
  projectId: string;
  createdAt: string;
  changeDescription: string;
  affectedCommitmentIds: string[];
  statusChanges: {
    commitmentId: string;
    title: string;
    previousStatus: CommitmentStatus;
    newStatus: CommitmentStatus;
    reason: string;
    previousCommitmentId?: string;
    match?: "stable_key" | "similar";
    previousEvidence?: ImpactEvidence;
    newEvidence?: ImpactEvidence;
  }[];
  added?: ImpactDelta[];
  removed?: ImpactDelta[];
  unchangedCount?: number;
  previousAnalysisId: string;
  newAnalysisId: string;
  /** Re-run result; kept beside the baseline until the user adopts it. Dropped from older entries. */
  analysis?: AnalysisResult;
  adoptedAt?: string;
}

export interface UsageLogEntry {
  at: string;
  agentId: AgentId;
  model: string;
  totalTokens?: number;
}