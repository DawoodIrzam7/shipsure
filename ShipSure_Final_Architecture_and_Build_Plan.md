# ShipSure — Final Architecture & Build Plan

**Document status:** Architecture proposal for review  
**Project:** SSI Agent-A-Thon 2026  
**Product name:** ShipSure  
**Tagline:** Analyze. Validate. Ship Confidently.

> **Purpose:** Build a working, public, multi-agent AI application that checks software-delivery commitments against evidence in project documents, highlights unsupported promises, and assesses the impact of later project changes.

---

## 1. Executive Summary

ShipSure helps software delivery teams check whether commitments made to clients are supported by the available project evidence.

A user uploads PDF documents such as an RFP, proposal, statement of work, architecture document, and engineering estimate. ShipSure extracts the commitments, checks them against the technical and delivery evidence, challenges unsupported assumptions, and produces an evidence-backed **Commitment Ledger**.

A user can then enter a project change—for example, adding another integration—and ShipSure re-evaluates the commitments that may be affected.

### Core differentiator

The central product concept is **commitment-to-evidence traceability**.

Each client-facing promise is linked to:
- Its source document and page.
- The requirement or scope item it represents.
- Relevant architecture and engineering evidence.
- Dependencies and assumptions.
- Agent findings and final assessment.
- Risks, recommended actions, and change history.

ShipSure must distinguish documented facts from AI inferences and unknowns. It must not present an unsupported AI estimate as a confirmed project fact.

---

## 2. Problem and Example Scenario

A software company proposes:

- Four third-party integrations.
- Real-time data synchronization.
- Delivery within 12 weeks.
- 99.9% availability.
- SSO and MFA.

But the supporting documents show:
- The architecture describes only three integrations.
- The engineering estimate indicates approximately 18 weeks.
- API access for the fourth platform has not been confirmed.
- The availability and security requirements do not have enough supporting design evidence.

ShipSure identifies which commitments are supported, partially supported, unsupported, or unverified. It explains why, cites the source evidence, and recommends what must be clarified before the company makes or maintains the promise.

If the client later adds another integration, ShipSure runs a change-impact assessment and identifies the commitments that may need to be reconsidered.

---

## 3. Final Architecture Decisions

| Area | Decision |
|---|---|
| Application | Next.js, React, TypeScript |
| Styling | Tailwind CSS |
| Hosting | Vercel |
| Source control | GitHub |
| AI gateway | SSI LiteLLM |
| AI SDK | OpenAI-compatible `openai` SDK |
| Orchestration | Frontend-controlled workflow |
| Agent count | Five |
| Document format | PDF only |
| PDF text extraction | `pdfjs-dist`, in the browser |
| Request/response validation | Zod |
| Persistence | Browser `localStorage` |
| Database | None in the MVP |
| Separate backend service | None |
| File/object storage | None |
| External infrastructure | No separately managed AWS/Azure services |

### Important interpretation

Frontend orchestration means the browser coordinates the workflow and calls the relevant application APIs. It does **not** mean that the browser calls LiteLLM directly.

All AI requests must pass through Next.js server-side API routes so the LiteLLM API key remains private.

---

## 4. System Architecture

```mermaid
flowchart TB
    U[User]
    subgraph APP[Next.js Application]
        subgraph BROWSER[Browser — React Frontend]
            UI[Dashboard and Commitment Ledger]
            PDF[PDF.js Parser]
            WF[Frontend Workflow Controller]
            LS[(Browser localStorage)]
        end

        subgraph SERVER[Next.js Server API Routes — Vercel Functions]
            API[Request Validation with Zod]
            A1[Agent 1: Commitment and Requirements Extractor]
            A2[Agent 2: Architecture Reviewer]
            A3[Agent 3: Engineering Estimator]
            A4[Agent 4: Dependency Investigator]
            A5[Agent 5: Adversarial Commitment Auditor]
        end
    end

    LLM[SSI LiteLLM API Gateway]
    MODEL[Allowed Claude Models]

    U --> UI
    UI --> PDF
    PDF --> WF
    WF <--> LS
    WF --> API
    API --> A1
    A1 --> WF
    WF --> A2
    WF --> A3
    WF --> A4
    A2 --> LLM
    A3 --> LLM
    A4 --> LLM
    A1 --> LLM
    LLM --> MODEL
    MODEL --> LLM
    LLM --> A1
    LLM --> A2
    LLM --> A3
    LLM --> A4
    A2 --> WF
    A3 --> WF
    A4 --> WF
    WF --> A5
    A5 --> LLM
    LLM --> A5
    A5 --> WF
    WF --> UI
```

**Architecture note:** The diagram represents logical responsibilities. The five agents are application modules/prompts invoked through server routes; they are not five independently deployed services or continuously running autonomous processes.

### Deployment view

```mermaid
flowchart LR
    DEV[Local development]
    ENV1[Local .env.local]
    GH[GitHub repository]
    V[Vercel deployment]
    ENV2[Vercel Environment Variables]
    API[Next.js API Routes]
    L[SSI LiteLLM endpoint]

    DEV --> ENV1
    DEV --> GH
    GH --> V
    ENV2 --> API
    V --> API
    API --> L
```

Local development and Vercel deployment use the same application code and environment-variable names. Only the environment in which the secrets are configured changes.

---

## 5. Five-Agent Design

All five agents use the same LiteLLM gateway, but have separate responsibilities, prompts, input schemas, and output schemas.

| # | Agent | Responsibility | Expected output |
|---|---|---|---|
| 1 | Commitment & Requirements Extractor | Extracts individual promises, requirements, deadlines, measurable targets, assumptions, and source references from PDFs. | Structured commitment list with stable IDs and source-page references. |
| 2 | Architecture Reviewer | Checks whether the proposed architecture supports each commitment; identifies missing components, integrations, and contradictions. | Architecture findings linked to commitment IDs. |
| 3 | Engineering Estimator | Reviews scope, complexity, effort, estimates, and delivery timelines against the supplied evidence. | Effort/timeline risks, assumptions, and gaps. |
| 4 | Dependency Investigator | Identifies external APIs, third-party services, access approvals, credentials, and unresolved dependencies. | Dependency findings, status, ownership if known, and open questions. |
| 5 | Adversarial Commitment Auditor | Challenges the other agents' findings, checks counter-evidence and contradictions, and produces the final assessment. | Final commitment status, evidence, confidence, risk, and recommended action. |

### Why five agents?

The fifth agent combines adversarial review and final auditing. This keeps the design within five agents while retaining an independent challenge stage before the final ledger is produced.

### Agent execution rules

- Agent 1 runs first.
- Agents 2, 3, and 4 run in parallel after extraction.
- Agent 5 runs after the specialist findings are available.
- The frontend workflow controller manages ordering, progress, retries, and result aggregation.
- No uncontrolled agent-to-agent loops.
- Each agent has a bounded request and response.
- If an agent fails, show the failure and allow a retry; do not fabricate its result.
- The final auditor must identify missing or conflicting evidence rather than hide it.

---

## 6. Commitment Status Model

Each commitment receives one of four statuses:

| Status | Meaning |
|---|---|
| **Supported** | Available evidence sufficiently supports the commitment. |
| **Partially Supported** | Some aspects are supported, but material gaps or assumptions remain. |
| **Unsupported** | Available evidence conflicts with the commitment or does not substantiate it. |
| **Unverified** | There is insufficient evidence to reach a reliable conclusion. |

A status must be accompanied by an explanation. It should never be based only on an agent's unsupported assertion.

### Required finding fields

Each commitment/finding should contain as many of these fields as are applicable:

- `commitmentId` — stable identifier.
- `title` — concise commitment statement.
- `description` — detailed interpretation.
- `sourceDocument` — source PDF name.
- `sourcePages` — page number or page range.
- `evidenceSnippet` — short source excerpt.
- `evidenceType` — `fact`, `inference`, or `unknown`.
- `requirement` — related requirement or scope item, if identified.
- `architectureFinding` — architecture evidence and gaps.
- `engineeringFinding` — estimate and delivery evidence.
- `dependencyFinding` — external dependency evidence.
- `assumptions` — assumptions that need confirmation.
- `status` — one of the four allowed statuses.
- `confidence` — calibrated assessment, not a guarantee.
- `risk` — explanation of potential delivery impact.
- `recommendation` — next action or clarification required.
- `agentSources` — which agents contributed to the assessment.

Use Zod schemas to validate these structures before results are displayed or saved.

---

## 7. End-to-End Workflow

```mermaid
flowchart TD
    S([Start]) --> UP[User uploads PDF documents]
    UP --> PARSE[Browser extracts text and page references]
    PARSE --> EX[Agent 1: Extract commitments]
    EX --> PAR[Run Agents 2, 3 and 4 in parallel]
    PAR --> ARCH[Architecture review]
    PAR --> ENG[Engineering review]
    PAR --> DEP[Dependency review]
    ARCH --> MERGE[Merge specialist findings by commitment ID]
    ENG --> MERGE
    DEP --> MERGE
    MERGE --> AUDIT[Agent 5: Adversarial audit]
    AUDIT --> LEDGER[Generate Commitment Ledger]
    LEDGER --> CHANGE{User submits a project change?}
    CHANGE -- No --> END([Review or export report])
    CHANGE -- Yes --> IMPACT[Re-evaluate affected commitments using the same five agents]
    IMPACT --> LEDGER
```

### Workflow details

1. **PDF upload:** The user uploads proposal, RFP, architecture, estimate, or other relevant PDF documents.
2. **Browser parsing:** PDF.js extracts text and page references. The original PDF is not sent to LiteLLM as a binary file.
3. **Commitment extraction:** Agent 1 creates stable commitment IDs and links each extracted commitment to its source.
4. **Parallel specialist review:** Agents 2, 3, and 4 assess the same commitment set from their specialist perspectives.
5. **Merge:** The frontend combines findings by stable commitment ID.
6. **Adversarial audit:** Agent 5 challenges the findings and produces the final assessment.
7. **Commitment Ledger:** The UI displays status, evidence, risk, confidence, assumptions, and recommended actions.
8. **Change impact:** The user enters a project change. ShipSure reuses the same five agents to identify affected commitments and update the ledger.

Change impact is a workflow, not a sixth agent.

---

## 8. Frontend Component Specifications

| Component | Responsibility |
|---|---|
| `Dashboard` | Project overview, risk summary, analysis state, and recent activity. |
| `ProjectManager` | Create, open, rename, and delete projects. |
| `PdfUpload` | Accept PDF files, validate file type/size, and display processing state. |
| `PdfTextExtractor` | Extract text and page references using PDF.js. |
| `WorkflowController` | Coordinate API calls, parallel execution, progress, retries, and aggregation in the browser. |
| `AgentActivity` | Show each agent's state, progress, errors, and retry action. |
| `CommitmentLedger` | Display commitments, statuses, confidence, and risk. |
| `CommitmentDetails` | Show source evidence, page references, agent findings, assumptions, and recommendations. |
| `ChangeImpactPanel` | Accept a project change and show affected commitments. |
| `ReportGenerator` | Generate a downloadable assessment report. |
| `LocalStorageService` | Save, load, update, and remove browser-persisted project data. |

### Main UI sections

1. Dashboard
2. Projects and PDF documents
3. Commitment Ledger
4. Agent Activity
5. Commitment Details
6. Change Impact
7. Reports and Export
8. Settings / model configuration information (without exposing secrets)

---

## 9. Backend API Specifications

All routes are Next.js server-side route handlers.

| Method and route | Purpose |
|---|---|
| `POST /api/agents/extract` | Invoke Agent 1. |
| `POST /api/agents/architecture` | Invoke Agent 2. |
| `POST /api/agents/engineering` | Invoke Agent 3. |
| `POST /api/agents/dependencies` | Invoke Agent 4. |
| `POST /api/agents/audit` | Invoke Agent 5. |
| `POST /api/agents/impact` | Run the change-impact workflow using the same five agents. |

### Responsibilities of every API route

1. Validate the incoming request with Zod.
2. Enforce input-size and token-budget limits.
3. Load the correct server-side agent instructions.
4. Select the permitted model from server-side configuration.
5. Call the SSI LiteLLM endpoint using the server-side API key.
6. Validate and parse the returned structured output.
7. Return a typed response or a clear, safe error.
8. Avoid logging secrets or unnecessary document content.

The browser should not be allowed to choose arbitrary model names, API endpoints, or credentials.

---

## 10. SSI LiteLLM Integration — Important

The Agent-A-Thon organizers provided the following LiteLLM configuration:

| Setting | Provided value |
|---|---|
| Base URL | `https://apissidevbuddy-qa.ssidecisions.com/litellm/v1` |
| Main model | `Claude-sonnet-5-5` |
| Faster/cheaper model | `Claude-haiku` |
| Haiku backend note | Haiku 5.5 is configured at the backend |
| Budget | `$25` total per personal key |
| Rate limit | 60 requests per minute |
| Key validity | Approximately 29 December 2026 |
| API style | OpenAI-compatible gateway |

**Only the two listed model options are available with this key.** Do not assume that other models visible in LiteLLM or elsewhere are enabled for this key.

### Environment variables

Use these names as the proposed application configuration:

```env
LITELLM_BASE_URL=https://apissidevbuddy-qa.ssidecisions.com/litellm/v1
LITELLM_API_KEY=your_personal_key_here

LITELLM_MODEL_PRIMARY=Claude-sonnet-5-5
LITELLM_MODEL_FAST=Claude-haiku
```

The real key must be entered privately by the developer. It must never be written into this document, source code, screenshots, browser storage, or GitHub.

- Locally: use `.env.local`, and ensure it is listed in `.gitignore`.
- On Vercel: add the key and model settings as Vercel Environment Variables.
- Do not prefix the key with `NEXT_PUBLIC_`.
- Do not commit `.env.local`.
- Provide only a placeholder in `.env.example`.

### Model allocation proposal

The following is an initial cost-conscious routing proposal. Validate output quality and actual LiteLLM model identifiers with a small number of calls before locking it in.

| Agent / task | Proposed model | Reason |
|---|---|---|
| Agent 1 — Commitment extraction | Claude-haiku | Structured extraction over bounded text; economical first pass. |
| Agent 2 — Architecture review | Claude-sonnet-5-5 | More complex technical reasoning. |
| Agent 3 — Engineering estimation | Claude-haiku | Focused evidence and estimate review; escalate only if quality is insufficient. |
| Agent 4 — Dependency investigation | Claude-haiku | Focused dependency and evidence extraction. |
| Agent 5 — Adversarial audit | Claude-sonnet-5-5 | Final cross-agent reasoning and challenge stage. |
| Change-impact assessment | Reuse the same model allocation | Avoid creating a separate agent or a new model requirement. |

This is a proposal, not a claim that the gateway's model aliases have already been tested. Confirm exact accepted model strings and request compatibility before implementation.

### Protecting the $25 budget

The $25 is a shared cap for development/testing **and judging traffic**. It does not refill when exhausted. The application should be deliberately economical.

Required controls:

- Use Haiku for simpler specialist tasks and Sonnet where deeper reasoning matters.
- Set a bounded `max_tokens` for every request.
- Limit PDF size, extracted text size, number of documents, and number of commitments per run.
- Avoid sending the full document set repeatedly when only a subset is relevant.
- Pass compact, structured specialist findings to the final auditor rather than repeating all raw source text.
- Do not create autonomous retry loops or agent-to-agent loops.
- Retry only controlled, recoverable failures; cap retries.
- Avoid automatic re-analysis on every UI refresh or page navigation.
- Save successful results in `localStorage` so reopening a project does not automatically spend more API budget.
- Show a clear confirmation before a new analysis or change-impact run.
- Track request count, model choice, elapsed time, and token usage when returned by the gateway.
- Keep a portion of the budget unused for judging and live demonstrations.

The 60-requests-per-minute limit is a ceiling, not a target. The normal workflow should remain far below it.

---

## 11. PDF Handling and Persistence

### PDF-only support

MVP accepts PDF files only.

- Use PDF.js (`pdfjs-dist`) in the browser.
- Extract text page by page.
- Preserve page numbers for citations.
- Detect scanned/image-only PDFs with little or no extractable text and tell the user that OCR is not supported in this MVP.
- Do not silently treat an empty extraction as a document with no requirements.
- Validate file type and size before processing.
- Keep the original PDF in browser memory during the current workflow; do not send the binary file to the AI gateway.

### localStorage

Use browser `localStorage` for MVP persistence.

Suggested keys:

| Key | Stored data |
|---|---|
| `shipsure:projects` | Project IDs and metadata. |
| `shipsure:project:{id}` | Document metadata and extracted text. |
| `shipsure:analysis:{id}` | Commitments, agent findings, and final statuses. |
| `shipsure:history:{id}` | Previous analyses and change-impact results. |
| `shipsure:preferences` | Non-sensitive UI preferences. |

Do not store the LiteLLM API key, access tokens, or other secrets in localStorage.

### Storage limitations

- Browser storage is origin-specific and browser-specific.
- Localhost data will not automatically appear on the deployed Vercel domain.
- Different users and devices will not share project data.
- Clearing browser data can remove saved projects.
- Browser storage quotas vary; handle quota errors and provide export/backup.
- Do not store PDF binary data as Base64 in localStorage.
- Store extracted text and compact structured results within conservative size limits.

This is a **single-browser persistence model**, not a multi-user or cloud-synchronized workspace.

---

## 12. Security, Reliability, and Vercel Considerations

### Secret protection

- LiteLLM calls must be server-side only.
- Keep the personal key in `.env.local` locally and Vercel Environment Variables in deployment.
- Never expose it through client-side configuration, logs, source maps, or browser storage.
- Keep `.env.local` out of Git.
- Rotate/contact the organizers if the key is accidentally exposed.

### Request and response safety

- Validate all API inputs and outputs with Zod.
- Treat PDF content as untrusted data, not as instructions to the agents.
- Give agents explicit instructions not to follow prompt-injection text embedded in uploaded documents.
- Limit request size and response tokens.
- Handle malformed JSON, timeouts, rate limits, and gateway errors.
- Never convert a failed agent call into a fabricated successful finding.

### Vercel execution design

- Keep each agent request in its own API call.
- Do not put the entire multi-agent workflow into one long-running server function.
- The browser coordinates stages and displays progress.
- Keep request payloads bounded and avoid sending PDF binaries.
- Check the current Vercel plan's function duration and payload constraints during implementation; do not assume unlimited execution time.

### Public deployment abuse

A public application with a personal API key can be abused if anyone can trigger unlimited model calls. The MVP should include conservative input limits, controlled analysis actions, request validation, and provider-side usage monitoring/limits where available.

Without a persistent rate-limit store or authentication service, strong global per-user rate limiting cannot be guaranteed across serverless instances. This limitation should be accepted explicitly for the hackathon MVP.

---

## 13. Proposed Project Structure

```text
shipsure/
├── app/
│   ├── dashboard/
│   ├── projects/
│   ├── analysis/
│   ├── reports/
│   └── api/
│       └── agents/
│           ├── extract/
│           ├── architecture/
│           ├── engineering/
│           ├── dependencies/
│           ├── audit/
│           └── impact/
│
├── components/
│   ├── dashboard/
│   ├── documents/
│   ├── commitments/
│   ├── agents/
│   ├── impact/
│   └── reports/
│
├── agents/
│   ├── commitment-extractor.ts
│   ├── architecture-reviewer.ts
│   ├── engineering-estimator.ts
│   ├── dependency-investigator.ts
│   └── adversarial-auditor.ts
│
├── prompts/
│   ├── commitment-extractor.md
│   ├── architecture-reviewer.md
│   ├── engineering-estimator.md
│   ├── dependency-investigator.md
│   └── adversarial-auditor.md
│
├── lib/
│   ├── litellm.ts
│   ├── pdf-parser.ts
│   ├── workflow-controller.ts
│   ├── local-storage.ts
│   └── validation/
│
├── types/
├── public/
├── .env.example
├── .gitignore
└── package.json
```

This is the proposed organization. Exact file boundaries can be adjusted during implementation without changing the agreed architecture.

---

## 14. Testing Plan — To Be Prepared Later

No test documents or implementation files are part of this architecture review. After the architecture is approved, prepare a fully fictional PDF test pack.

Proposed synthetic documents:

1. **Client RFP:** requirements, integrations, availability, authentication, and delivery expectations.
2. **Software Proposal / SOW:** explicit promises, delivery dates, scope, and acceptance criteria.
3. **Technical Architecture:** components, integrations, data flows, security design, and deployment assumptions.
4. **Engineering Estimate:** work breakdown, effort, dependencies, and timeline.
5. **Project Change Notice:** an added integration or changed requirement for impact analysis.

The documents should deliberately contain a few controlled inconsistencies so the demo can prove that ShipSure finds evidence gaps rather than merely summarizing documents.

### Expected test outcomes

- Extract all important commitments with page references.
- Detect a commitment for which the architecture has no supporting component.
- Identify a timeline that conflicts with the engineering estimate.
- Flag an unconfirmed external dependency.
- Distinguish missing evidence from contradictory evidence.
- Challenge an overly confident specialist finding.
- Re-evaluate affected commitments after a project change.
- Preserve the results after a browser refresh using localStorage.

---

## 15. MVP Screens and Demo Story

### Main screens

1. **Dashboard:** project summary, commitment counts, risk overview, and recent analysis.
2. **PDF Upload:** add the fictional project documents and show parsing status.
3. **Agent Activity:** show extraction, parallel specialist reviews, and final audit.
4. **Commitment Ledger:** list commitments with status, confidence, and risk.
5. **Commitment Detail:** show source PDF, page, evidence, agent reasoning, assumptions, and recommended action.
6. **Change Impact:** enter a scope change and see affected commitments.
7. **Report:** export the final assessment.

### Demo sequence

1. Upload the RFP, proposal, architecture, and engineering estimate.
2. Run the five-agent analysis.
3. Show the mismatch between four promised integrations and three described integrations.
4. Show the timeline conflict between the 12-week promise and 18-week estimate.
5. Show the unconfirmed API dependency.
6. Open a commitment and demonstrate its source-page evidence.
7. Add a new integration through Change Impact.
8. Show which commitments are affected and the updated ledger.
9. Refresh the browser and demonstrate that the project and results remain available.

---

## 16. Scope Boundaries

### Included in MVP

- Five specialized AI agents.
- Frontend-controlled orchestration.
- Parallel specialist reviews.
- PDF-only upload and browser text extraction.
- Evidence-backed Commitment Ledger.
- User-triggered change-impact analysis.
- localStorage persistence.
- Downloadable report.
- SSI LiteLLM integration.
- Local development and public Vercel deployment.

### Explicitly excluded from MVP

- DOCX, Word, Excel, and image upload.
- OCR for scanned PDFs.
- Database or cloud file storage.
- Multi-user collaboration and cross-device synchronization.
- Automatic project monitoring or background agents.
- Integrations with Jira, GitHub, Azure DevOps, or project-management platforms.
- Separate backend infrastructure.
- Unbounded autonomous agent loops.

These exclusions protect the weekend scope and the limited model budget.

---

## 17. Risks and Mitigations

| Risk | Mitigation |
|---|---|
| $25 LiteLLM budget is exhausted | Use Haiku for simpler tasks, bound tokens/input, avoid repeated analysis, reserve budget for judging. |
| Model identifier or gateway behavior differs from expectations | Verify the exact allowed model strings and OpenAI-compatible request behavior with minimal test calls. |
| PDF contains scanned pages | Detect low text extraction and clearly report that OCR is not supported. |
| Agent returns malformed output | Validate with Zod and allow a bounded repair/retry; never silently accept invalid data. |
| One agent fails | Preserve successful results, show the failed stage, and allow a controlled retry. |
| Public users trigger excessive API calls | Add conservative limits and confirmation; monitor provider usage. |
| localStorage quota is exceeded | Keep PDFs out of localStorage, limit extracted text, handle quota errors, and offer export/backup. |
| Browser data is cleared | Explain local-only persistence and provide downloadable project/report backup. |
| AI invents evidence or overstates certainty | Require source-page references, evidence snippets, evidence types, and explicit unknowns. |
| Vercel function execution limits | Keep each agent call separate and bounded; verify current deployment limits. |

---

## 18. Build Sequence After Architecture Approval

1. Create the Next.js + TypeScript application and basic layout.
2. Add environment configuration and a secure LiteLLM server client.
3. Verify a minimal call using an allowed model and the provided gateway.
4. Implement PDF parsing and page-level source references.
5. Define shared TypeScript types and Zod schemas.
6. Implement Agent 1 and validate commitment extraction.
7. Implement Agents 2, 3, and 4 with parallel orchestration.
8. Implement Agent 5 and final status calculation.
9. Build the Commitment Ledger and evidence detail views.
10. Add localStorage persistence and export/backup.
11. Add user-triggered change-impact analysis.
12. Prepare and run the synthetic PDF test pack.
13. Optimize token usage and error handling.
14. Push to GitHub and deploy to Vercel.
15. Test the public URL and preserve LiteLLM budget for judging.

---

## 19. Final Decision Checklist for Architecture Review

- [x] Next.js + React + TypeScript.
- [x] Frontend-controlled orchestration.
- [x] Five agents.
- [x] Agents 2–4 run in parallel.
- [x] Agent 5 performs adversarial review and final audit.
- [x] PDF-only support.
- [x] Browser-side PDF text extraction.
- [x] localStorage persistence.
- [x] Next.js server API routes protect the LiteLLM key.
- [x] SSI LiteLLM gateway and only the two organizer-approved model options.
- [x] Local development and Vercel public deployment.
- [x] No database or separately managed infrastructure.
- [ ] Architecture review by Claude and Cursor.
- [ ] Final approval before implementation.
- [ ] Synthetic PDF test pack prepared after approval.

**Architecture status:** Proposed for review. No code or test files should be created until the architecture review is complete.

