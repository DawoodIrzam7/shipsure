/**
 * PDF extraction + OCR tests on synthetic PDFs. Offline: local tesseract data, no network, no LLM.
 * Run: npm run test:pdf
 */
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { createRequire } from "node:module";
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import { createCanvas } from "@napi-rs/canvas";
import { createWorker, OEM } from "tesseract.js";
import { extractPdf, joinTextItems, pageRanges, PdfExtractionError } from "../lib/pdf-extract-core.ts";
import * as fx from "./fixtures/make-pdfs.mjs";

const require = createRequire(import.meta.url);
const LANG_DIR = path.join(path.dirname(require.resolve("@tesseract.js-data/eng/package.json")), "4.0.0_best_int");
const FONTS_DIR = path.join(path.dirname(require.resolve("pdfjs-dist/package.json")), "standard_fonts").replaceAll("\\", "/") + "/";

const LIMITS = {
  maxPages: 300,
  maxOcrPages: 50,
  maxCharsPerDoc: 80_000,
  maxCharsPerPage: 20_000,
  minCharsPerPage: 30,
  imagePageTextThreshold: 200,
  ocrMinConfidence: 60,
  ocrPageTimeoutMs: 60_000,
};

let worker;
let recognitions = 0;
const nodeOcr = {
  async render(page, extraRotation) {
    const viewport = page.getViewport({ scale: 2, rotation: (page.rotate + extraRotation) % 360 });
    const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
    const context = canvas.getContext("2d");
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvas, canvasContext: context, viewport }).promise;
    return canvas.toBuffer("image/png");
  },
  async recognize(image) {
    recognitions++;
    const { data } = await worker.recognize(image);
    return { text: data.text, confidence: data.confidence };
  },
};

before(async () => {
  worker = await createWorker("eng", OEM.LSTM_ONLY, { langPath: LANG_DIR, gzip: true, cacheMethod: "none" });
});
after(async () => {
  await worker?.terminate();
});

const run = (data, { limits = {}, ...extra } = {}) =>
  extractPdf(data, { pdfjs, ocr: nodeOcr, standardFontDataUrl: FONTS_DIR, ...extra, limits: { ...LIMITS, ...limits } });

const words = (s) => s.toLowerCase().replace(/[^a-z0-9. ]/g, " ");

test("standard digital PDF uses the text layer, no OCR", async () => {
  recognitions = 0;
  const r = await run(await fx.digitalPdf(1));
  assert.equal(r.pages[0].method, "text");
  assert.match(r.pages[0].text, /Page 1 line 1: the vendor delivers integration milestone 1\.1\./);
  assert.equal(recognitions, 0);
  assert.deepEqual(r.ocrPages, []);
});

test("multi-page PDF preserves page numbers and line breaks", async () => {
  const r = await run(await fx.digitalPdf(5, 2));
  assert.deepEqual(r.pages.map((p) => p.page), [1, 2, 3, 4, 5]);
  assert.match(r.pages[3].text, /^Page 4 line 1.*\nPage 4 line 2/s);
});

test("two-column layout keeps both columns", async () => {
  const r = await run(await fx.twoColumnPdf());
  const t = r.pages[0].text;
  assert.ok(t.includes("LEFT COLUMN scope covers Salesforce") && t.includes("RIGHT COLUMN timeline shows HubSpot"));
});

test("embedded TrueType font text is extracted", async () => {
  const r = await run(await fx.embeddedFontPdf());
  assert.match(r.pages[0].text, /single sign-on with multi-factor authentication/);
  assert.equal(r.pages[0].method, "text");
});

test("selectable text with an image keeps the text layer", async () => {
  const r = await run(await fx.textWithImagePdf());
  assert.equal(r.pages[0].method, "text");
  assert.match(r.pages[0].text, /single region/);
});

test("scanned page is OCR'd with confidence recorded", async () => {
  const r = await run(await fx.scannedPdf());
  const p = r.pages[0];
  assert.equal(p.method, "ocr");
  assert.ok(typeof p.ocrConfidence === "number" && p.ocrConfidence > 0);
  assert.match(words(p.text), /twelve weeks of contract signature/);
  assert.deepEqual(r.ocrPages, [1]);
  assert.ok(r.warnings.some((w) => /recognised with OCR/.test(w)));
});

test("sideways scan is recovered by rotation retry", async () => {
  const r = await run(await fx.sidewaysScanPdf());
  const p = r.pages[0];
  assert.equal(p.method, "ocr");
  assert.ok(p.rotationApplied, "a rotation should have been applied");
  assert.match(words(p.text), /availability target 99.9 percent/);
});

test("rotated pages: digital text and /Rotate scans", async () => {
  const r = await run(await fx.rotatedPagesPdf());
  assert.equal(r.pages[0].method, "text");
  assert.match(r.pages[0].text, /acceptance testing takes three weeks/);
  assert.equal(r.pages[1].method, "ocr");
  assert.match(words(r.pages[1].text), /contract signature/);
});

test("mixed PDF OCRs only the scanned page", async () => {
  recognitions = 0;
  const r = await run(await fx.mixedPdf());
  assert.deepEqual(r.pages.map((p) => p.method), ["text", "ocr", "text"]);
  assert.deepEqual(r.ocrPages, [2]);
  assert.ok(recognitions >= 1 && recognitions <= 4);
});

test("empty OCR result is a failed page, never a success", async () => {
  const r = await run(await fx.blankScanPdf(true));
  assert.equal(r.pages[1].method, "failed");
  assert.equal(r.pages[1].text, "");
  assert.deepEqual(r.failedPages, [2]);
  assert.ok(r.warnings.some((w) => /No readable text on page 2/.test(w)));
});

test("document with no readable text at all is rejected with guidance", async () => {
  await assert.rejects(run(await fx.blankScanPdf(false)), (e) => e instanceof PdfExtractionError && e.code === "no_text" && /300 DPI/.test(e.message));
});

test("password-protected PDF gives an actionable error", async () => {
  await assert.rejects(run(await fx.passwordPdf()), (e) => e.code === "password" && /password-protected/.test(e.message));
});

test("corrupt PDF gives an actionable error", async () => {
  await assert.rejects(run(fx.corruptPdf()), (e) => e.code === "corrupt" && /damaged or incomplete/.test(e.message));
});

test("page limit: extra pages are listed, not silently dropped", async () => {
  const r = await run(await fx.digitalPdf(12, 1), { limits: { maxPages: 8 } });
  assert.equal(r.pages.length, 8);
  assert.deepEqual(r.omittedPages, [9, 10, 11, 12]);
  assert.ok(r.warnings.some((w) => /first 8 of 12 pages/.test(w)));
});

test("character limit: omitted pages are reported", async () => {
  const r = await run(await fx.digitalPdf(6, 3), { limits: { maxCharsPerDoc: 500 } });
  assert.ok(r.omittedPages.length > 0);
  assert.equal(r.pages.length + r.omittedPages.length, 6);
  assert.ok(r.warnings.some((w) => /character limit per document/.test(w)));
});

test("OCR page limit is enforced and reported", async () => {
  const r = await run(await fx.mixedPdf(), { limits: { maxOcrPages: 0 } });
  assert.equal(r.pages[1].method, "failed");
  assert.ok(r.warnings.some((w) => /OCR limit was reached/.test(w)));
});

test("OCR timeout fails the page, resets the engine, and continues", async () => {
  let resets = 0;
  const stuck = { render: async () => null, recognize: () => new Promise(() => {}), reset: async () => void resets++ };
  const r = await extractPdf(await fx.mixedPdf(), { pdfjs, limits: { ...LIMITS, ocrPageTimeoutMs: 150 }, ocr: stuck });
  assert.equal(r.pages[1].method, "failed");
  assert.match(r.pages[1].error, /timed out/);
  assert.equal(resets, 1);
  assert.equal(r.pages[2].method, "text");
});

test("low-confidence OCR is flagged for review", async () => {
  const shaky = { render: async () => null, recognize: async () => ({ text: "Possibly the delivery is twelve weeks after signature", confidence: 41 }) };
  const r = await extractPdf(await fx.scannedPdf(), { pdfjs, limits: LIMITS, ocr: shaky });
  assert.equal(r.pages[0].lowConfidence, true);
  assert.deepEqual(r.lowConfidencePages, [1]);
  assert.ok(r.warnings.some((w) => /confidence is low/.test(w)));
});

test("cancellation stops extraction", async () => {
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(extractPdf(await fx.digitalPdf(2), { pdfjs, limits: LIMITS, signal: controller.signal }), (e) => e.code === "aborted");
});

test("helpers: line joining and page ranges", () => {
  assert.equal(joinTextItems([{ str: "a  b", hasEOL: true }, { str: "c" }]), "a b\nc");
  assert.equal(pageRanges([1, 2, 3, 7]), "pages 1–3, 7");
  assert.equal(pageRanges([4]), "page 4");
});
