/**
 * Phase 1 PDF extraction + FastAPI validation (no browser, no LLM).
 * Mirrors frontend pdf-parser logic and upload validation rules.
 * Run: node scripts/phase1-functional-pdf.mjs [--api-base=http://localhost:8000]
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const pdfDir = path.join(__dirname, "..", "public", "test-pdfs", "phase1");

const SCANNED_MSG =
  "This PDF does not contain extractable text. OCR is not supported in the current version.";
const MIN_CHARS_PER_PAGE = 30;
const maxPdfBytes = 5 * 1024 * 1024;
const maxExtractedCharsPerDoc = 80_000;

const apiArg = process.argv.find((a) => a.startsWith("--api-base="));
const apiBase = (apiArg?.split("=")[1] ?? "http://localhost:8000").replace(
  /\/$/,
  ""
);

function validatePdfFile(name, size, type) {
  if (size === 0) throw new Error("This file is empty.");
  const isPdf =
    type === "application/pdf" || name.toLowerCase().endsWith(".pdf");
  if (!isPdf) throw new Error("Only PDF files are supported.");
  if (size > maxPdfBytes) {
    throw new Error(`PDF exceeds ${maxPdfBytes / (1024 * 1024)}MB limit.`);
  }
}

async function extractPdfText(filePath) {
  const name = path.basename(filePath);
  const buffer = fs.readFileSync(filePath);
  validatePdfFile(name, buffer.length, "application/pdf");

  let pdf;
  try {
    pdf = await pdfjs.getDocument({
      data: new Uint8Array(buffer),
      disableWorker: true,
      verbosity: 0,
    }).promise;
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (/password/i.test(msg)) {
      throw new Error(
        "This PDF is password-protected. Remove the password and try again."
      );
    }
    throw new Error(
      "This PDF could not be read. It may be corrupt or not a valid PDF."
    );
  }

  const pages = [];
  let totalChars = 0;
  let sparsePages = 0;

  for (let i = 1; i <= pdf.numPages; i++) {
    if (totalChars >= maxExtractedCharsPerDoc) break;
    const page = await pdf.getPage(i);
    const content = await page.getTextContent();
    const text = content.items
      .map((item) => ("str" in item ? item.str : ""))
      .join(" ")
      .replace(/\s+/g, " ")
      .trim();
    if (text.length < MIN_CHARS_PER_PAGE) sparsePages++;
    const slice = text.slice(0, maxExtractedCharsPerDoc - totalChars);
    pages.push({ page: i, text: slice });
    totalChars += slice.length;
  }

  const lowTextWarning =
    pages.length > 0 && sparsePages / pages.length > 0.6;

  return { pages, lowTextWarning, numPages: pdf.numPages };
}

async function fileToDocument(filePath) {
  const { pages, lowTextWarning, numPages } = await extractPdfText(filePath);
  const charCount = pages.reduce((n, p) => n + p.text.length, 0);
  const noText = pages.length === 0 || pages.every((p) => p.text.length === 0);
  if (noText) throw new Error(SCANNED_MSG);
  return {
    name: path.basename(filePath),
    pageCount: numPages,
    charCount,
    pages,
    lowTextWarning,
    processingStatus: lowTextWarning ? "warning" : "ready",
  };
}

function uniqueDocumentName(name, existingNames) {
  if (!existingNames.includes(name)) return name;
  const base = name.replace(/\.pdf$/i, "");
  let n = 2;
  while (existingNames.includes(`${base} (${n}).pdf`)) n++;
  return `${base} (${n}).pdf`;
}

const results = { passed: [], failed: [] };
function pass(name) {
  results.passed.push(name);
  console.log(`  ✓ ${name}`);
}
function fail(name, err) {
  results.failed.push({ name, err: String(err) });
  console.error(`  ✗ ${name}: ${err}`);
}

console.log("\n=== PDF extraction (pdfjs, same rules as UI) ===\n");

const multi = await fileToDocument(
  path.join(pdfDir, "multi-page-test.pdf")
);
assert.equal(multi.pageCount, 3);
assert.equal(multi.pages.length, 3);
assert.ok(multi.pages[0].text.includes("MULTI_PAGE_MARKER_1"));
assert.ok(multi.pages[1].text.includes("MULTI_PAGE_MARKER_2"));
assert.ok(multi.pages[2].text.includes("MULTI_PAGE_MARKER_3"));
assert.notEqual(
  multi.pages[0].text,
  multi.pages[1].text,
  "pages must not merge"
);
pass("multi-page-test.pdf page boundaries and markers");

const proposal = await fileToDocument(
  path.join(pdfDir, "sample-proposal.pdf")
);
assert.ok(proposal.pages[0].text.includes("week 10"));
pass("sample-proposal.pdf commitments text");

const arch = await fileToDocument(
  path.join(pdfDir, "technical-architecture.pdf")
);
assert.equal(arch.pageCount, 3);
assert.ok(arch.pages[0].text.includes("Kubernetes"));
pass("technical-architecture.pdf multi-page");

const est = await fileToDocument(
  path.join(pdfDir, "engineering-estimate.pdf")
);
assert.ok(est.pages[0].text.includes("14 engineering-weeks"));
pass("engineering-estimate.pdf");

const dupName = uniqueDocumentName("sample-proposal.pdf", [
  "sample-proposal.pdf",
]);
assert.equal(dupName, "sample-proposal (2).pdf");
pass("duplicate filename renaming");

for (const [label, file, expectMsg] of [
  ["empty.pdf", "empty.pdf", SCANNED_MSG],
  ["scanned-test.pdf", "scanned-test.pdf", SCANNED_MSG],
  ["corrupted.pdf", "corrupted.pdf", "could not be read"],
]) {
  try {
    await fileToDocument(path.join(pdfDir, file));
    fail(label, "expected error");
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (!msg.includes(expectMsg.split(" ")[0]) && !msg.includes(expectMsg)) {
      fail(label, `wrong message: ${msg}`);
    } else pass(`${label} rejected: ${msg.slice(0, 60)}…`);
  }
}

try {
  const txt = path.join(pdfDir, "invalid-file.txt");
  validatePdfFile(
    "invalid-file.txt",
    fs.statSync(txt).size,
    "text/plain"
  );
  fail("invalid-file.txt", "expected type rejection");
} catch (e) {
  pass(`invalid-file.txt rejected: ${e.message}`);
}

console.log("\n=== FastAPI validate-documents ===\n");

async function api(method, urlPath, body) {
  const res = await fetch(`${apiBase}${urlPath}`, {
    method,
    headers: body ? { "Content-Type": "application/json" } : { Accept: "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  let data;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  return { status: res.status, data };
}

let aiEnabled = true;
try {
  const health = await api("GET", "/api/health");
  assert.equal(health.status, 200);
  assert.equal(health.data?.ok, true);
  aiEnabled = health.data?.ai_enabled !== false;
  pass(`GET /api/health (ai_enabled=${aiEnabled})`);
} catch (e) {
  fail("GET /api/health", e.message);
}

const validPayload = {
  project_id: "test-project-phase1",
  documents: [
    {
      name: proposal.name,
      pages: proposal.pages,
    },
    {
      name: arch.name,
      pages: arch.pages,
    },
  ],
};
try {
  const r = await api("POST", "/api/projects/validate-documents", validPayload);
  assert.equal(r.status, 200);
  assert.equal(r.data?.ok, true);
  assert.equal(r.data?.document_count, 2);
  pass("POST validate-documents valid multi-doc");
} catch (e) {
  fail("POST validate-documents valid", e.message);
}

try {
  const r = await api("POST", "/api/projects/validate-documents", {
    documents: [{ name: "x.pdf", pages: [] }],
  });
  assert.equal(r.status, 422);
  pass("POST validate-documents empty pages → 422");
} catch (e) {
  fail("POST validate-documents empty pages", e.message);
}

try {
  const r = await api("POST", "/api/projects/validate-documents", {
    documents: [],
  });
  assert.equal(r.status, 422);
  pass("POST validate-documents empty list → 422");
} catch (e) {
  fail("POST validate-documents empty list", e.message);
}

// Never POST /analyze against an AI-enabled backend: it would make real, billed LLM calls.
if (aiEnabled) {
  console.log("  - POST analyze 503 skipped (backend has AI enabled; would spend LLM credits)");
} else {
  try {
    const r = await api("POST", "/api/projects/analyze", {
      project_id: "p1",
      documents: validPayload.documents.slice(0, 1),
    });
    assert.equal(r.status, 503);
    pass("POST analyze blocked (503, no LLM)");
  } catch (e) {
    fail("POST analyze 503", e.message);
  }
}

const serialized = JSON.stringify({
  meta: { id: "phase1", name: "Test" },
  documents: [proposal, arch],
});
assert.ok(
  !/data:application\/pdf;base64/i.test(serialized),
  "localStorage must not store PDF binary"
);
assert.ok(
  !/"fileBytes"/i.test(serialized),
  "no raw file payload in persisted shape"
);
pass("persistence payload has text only (no base64)");

console.log("\n=== Summary ===");
console.log(`Passed: ${results.passed.length}`);
console.log(`Failed: ${results.failed.length}`);
if (results.failed.length) {
  console.error(results.failed);
  process.exit(1);
}
console.log("\nPhase 1 functional PDF + API checks passed.\n");