/**
 * Phase 1 functional test PDF pack (fictional content only).
 * Run: node scripts/generate-phase1-test-pdfs.mjs
 */
import fs from "fs";
import path from "path";
import PDFDocument from "pdfkit";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.join(__dirname, "..", "public", "test-pdfs", "phase1");
fs.mkdirSync(outDir, { recursive: true });

function writeTextPdf(fileName, pages) {
  return new Promise((resolve, reject) => {
    const filePath = path.join(outDir, fileName);
    const doc = new PDFDocument({ margin: 50 });
    const stream = fs.createWriteStream(filePath);
    doc.pipe(stream);
    pages.forEach((text, idx) => {
      if (idx > 0) doc.addPage();
      doc.fontSize(11).text(text, { align: "left" });
    });
    doc.end();
    stream.on("finish", () => resolve(filePath));
    stream.on("error", reject);
  });
}

function writeBlankPdf(fileName, pageCount = 1) {
  return new Promise((resolve, reject) => {
    const filePath = path.join(outDir, fileName);
    const doc = new PDFDocument({ margin: 50 });
    const stream = fs.createWriteStream(filePath);
    doc.pipe(stream);
    for (let i = 1; i < pageCount; i++) doc.addPage();
    doc.end();
    stream.on("finish", () => resolve(filePath));
    stream.on("error", reject);
  });
}

/** Image-only page: no text operators (simulates scan). */
function writeImageOnlyPdf(fileName) {
  return new Promise((resolve, reject) => {
    const filePath = path.join(outDir, fileName);
    const doc = new PDFDocument({ margin: 0, size: "LETTER" });
    const stream = fs.createWriteStream(filePath);
    doc.pipe(stream);
    doc.rect(40, 40, 500, 700).fill("#cccccc");
    doc.end();
    stream.on("finish", () => resolve(filePath));
    stream.on("error", reject);
  });
}

await writeTextPdf("sample-proposal.pdf", [
  "Fictional Software Proposal — Orion Analytics Platform\n\nClient: ExampleCo (fictional)\n\nScope:\n- Delivery Commitment: production MVP by week 10\n- Integrate billing API and SSO\n- Provide weekly status reports\n\nSuccess criteria:\n- UAT sign-off by week 9\n- Go-live checklist completed before week 10",
]);

await writeTextPdf("technical-architecture.pdf", [
  "Technical Architecture — Orion Platform v0.3\n\nIntegration layer:\n- REST gateway for billing\n- Event bus for audit logs\n- IdP via SAML for SSO\n\nInfrastructure:\n- Kubernetes in single region\n- Postgres for transactional data\n- Redis cache for session tokens",
  "Security controls:\n- TLS 1.2+ everywhere\n- Secrets in vault\n- WAF on public endpoints\n\nGaps:\n- Multi-region DR not in phase 1\n- HubSpot connector deferred",
  "Deployment pipeline:\n- GitHub Actions CI (fictional)\n- Staging per PR\n- Production approval gate\n\nObservability:\n- Metrics, traces, structured logs",
]);

await writeTextPdf("engineering-estimate.pdf", [
  "Engineering Estimate (Fictional)\n\nTotal: 14 engineering-weeks\n- Backend services: 6 weeks\n- Frontend portal: 4 weeks\n- SSO integration: 2 weeks\n- Hardening & docs: 2 weeks\n\nCommitment: team staffed by week 1, first demo week 6.",
]);

await writeTextPdf("multi-page-test.pdf", [
  "MULTI_PAGE_MARKER_1 — This is page one of the multi-page test document.",
  "MULTI_PAGE_MARKER_2 — Page two contains different content for boundary checks.",
  "MULTI_PAGE_MARKER_3 — Page three verifies per-page extraction in ShipSure.",
]);

await writeBlankPdf("empty.pdf", 1);
await writeImageOnlyPdf("scanned-test.pdf");

fs.writeFileSync(
  path.join(outDir, "corrupted.pdf"),
  "%PDF-1.4\n%corrupt trailer not valid <<>>"
);
fs.writeFileSync(
  path.join(outDir, "invalid-file.txt"),
  "This is not a PDF. Fictional test file for upload rejection."
);

console.log("Phase 1 test files written to public/test-pdfs/phase1/");
console.log(
  [
    "sample-proposal.pdf",
    "technical-architecture.pdf",
    "engineering-estimate.pdf",
    "multi-page-test.pdf",
    "empty.pdf",
    "corrupted.pdf",
    "scanned-test.pdf",
    "invalid-file.txt",
  ].join("\n")
);