/**
 * Environment-agnostic PDF text extraction with per-page OCR fallback.
 * No local imports: Node tests import this file directly (type stripping only).
 */
import type * as PdfJs from "pdfjs-dist";
import type { PDFDocumentProxy, PDFPageProxy } from "pdfjs-dist";

export type PageMethod = "text" | "ocr" | "text+ocr" | "failed";

export interface ExtractedPage {
  page: number;
  text: string;
  method: PageMethod;
  ocrConfidence?: number;
  lowConfidence?: boolean;
  rotationApplied?: number;
  error?: string;
}

export interface ExtractionLimits {
  maxPages: number;
  maxOcrPages: number;
  maxCharsPerDoc: number;
  maxCharsPerPage: number;
  minCharsPerPage: number;
  imagePageTextThreshold: number;
  ocrMinConfidence: number;
  ocrPageTimeoutMs: number;
}

export interface OcrBackend {
  render(page: PDFPageProxy, extraRotation: number): Promise<unknown>;
  recognize(image: unknown): Promise<{ text: string; confidence: number }>;
  /** Called after a timeout so a stuck engine can be replaced. */
  reset?(): Promise<void>;
}

export interface ExtractionProgress {
  page: number;
  total: number;
  stage: "text" | "ocr";
}

export interface ExtractionResult {
  numPages: number;
  pages: ExtractedPage[];
  ocrPages: number[];
  failedPages: number[];
  lowConfidencePages: number[];
  omittedPages: number[];
  warnings: string[];
}

export type ExtractionErrorCode = "password" | "encrypted" | "corrupt" | "no_text" | "aborted";

export class PdfExtractionError extends Error {
  code: ExtractionErrorCode;
  constructor(code: ExtractionErrorCode, message: string) {
    super(message);
    this.name = "PdfExtractionError";
    this.code = code;
  }
}

class OcrTimeoutError extends Error {}

export function pageRanges(pages: number[]): string {
  if (pages.length === 0) return "";
  const spans: string[] = [];
  let start = pages[0];
  let prev = pages[0];
  for (const p of [...pages.slice(1), Number.NaN]) {
    if (p === prev + 1) {
      prev = p;
      continue;
    }
    spans.push(start === prev ? `${start}` : `${start}–${prev}`);
    start = p;
    prev = p;
  }
  return (pages.length === 1 ? "page " : "pages ") + spans.join(", ");
}

type TextItemLike = { str?: string; hasEOL?: boolean };

export function joinTextItems(items: TextItemLike[]): string {
  let out = "";
  for (const item of items) {
    if (typeof item.str !== "string") continue;
    out += item.str;
    out += item.hasEOL ? "\n" : " ";
  }
  return out
    .split("\n")
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join("\n");
}

function visibleLength(text: string): number {
  return text.replace(/\s+/g, "").length;
}

async function pageHasImages(page: PDFPageProxy, ops: typeof PdfJs.OPS): Promise<boolean> {
  const list = await page.getOperatorList();
  const imageOps = new Set<number>([
    ops.paintImageXObject,
    ops.paintInlineImageXObject,
    ops.paintImageMaskXObject,
  ]);
  return list.fnArray.some((fn) => imageOps.has(fn));
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new OcrTimeoutError()), ms);
    promise.then(
      (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      (e) => {
        clearTimeout(timer);
        reject(e);
      }
    );
  });
}

async function ocrPage(
  page: PDFPageProxy,
  ocr: OcrBackend,
  limits: ExtractionLimits
): Promise<{ text: string; confidence: number; rotation: number }> {
  let best = { text: "", confidence: -1, rotation: 0 };
  for (const rotation of [0, 90, 180, 270]) {
    const image = await ocr.render(page, rotation);
    const result = await ocr.recognize(image);
    const text = result.text.replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
    const score = visibleLength(text) >= limits.minCharsPerPage ? result.confidence : -1;
    if (score > best.confidence) best = { text, confidence: result.confidence, rotation };
    if (best.confidence >= limits.ocrMinConfidence) break;
  }
  return best;
}

function openErrorFor(error: unknown): PdfExtractionError {
  const name = (error as { name?: string })?.name ?? "";
  const message = error instanceof Error ? error.message : String(error);
  if (name === "PasswordException" || /password/i.test(message)) {
    return new PdfExtractionError(
      "password",
      "This PDF is password-protected. Remove the password (e.g. print to a new PDF) and upload it again."
    );
  }
  if (/encrypt/i.test(message)) {
    return new PdfExtractionError(
      "encrypted",
      "This PDF uses an encryption method that cannot be opened in the browser. Save an unencrypted copy and try again."
    );
  }
  return new PdfExtractionError(
    "corrupt",
    "This file could not be read as a PDF. It may be damaged or incomplete — try re-exporting or re-downloading it."
  );
}

export async function extractPdf(
  data: Uint8Array,
  options: {
    pdfjs: typeof PdfJs;
    limits: ExtractionLimits;
    ocr?: OcrBackend;
    onProgress?: (progress: ExtractionProgress) => void;
    signal?: AbortSignal;
    /** Base URL (trailing slash) of pdf.js standard fonts; needed to render standard-font pages for OCR. */
    standardFontDataUrl?: string;
  }
): Promise<ExtractionResult> {
  const { pdfjs, limits, ocr, onProgress, signal, standardFontDataUrl } = options;
  const task = pdfjs.getDocument({ data, standardFontDataUrl });
  let pdf: PDFDocumentProxy;
  try {
    pdf = await task.promise;
  } catch (e) {
    await task.destroy().catch(() => undefined);
    throw openErrorFor(e);
  }

  const result: ExtractionResult = {
    numPages: pdf.numPages,
    pages: [],
    ocrPages: [],
    failedPages: [],
    lowConfidencePages: [],
    omittedPages: [],
    warnings: [],
  };
  const truncatedPages: number[] = [];
  const ocrSkippedPages: number[] = [];
  let usedChars = 0;
  let ocrCount = 0;
  const lastPage = Math.min(pdf.numPages, limits.maxPages);

  try {
    for (let i = 1; i <= lastPage; i++) {
      if (signal?.aborted) throw new PdfExtractionError("aborted", "Extraction was cancelled.");
      if (usedChars >= limits.maxCharsPerDoc) {
        result.omittedPages.push(i);
        continue;
      }
      onProgress?.({ page: i, total: lastPage, stage: "text" });
      let entry: ExtractedPage;
      try {
        const page = await pdf.getPage(i);
        const content = await page.getTextContent();
        const text = joinTextItems(content.items as TextItemLike[]);
        let needsOcr = visibleLength(text) < limits.minCharsPerPage;
        if (!needsOcr && ocr && visibleLength(text) < limits.imagePageTextThreshold) {
          needsOcr = await pageHasImages(page, pdfjs.OPS);
        }
        entry = { page: i, text, method: "text" };
        if (needsOcr) {
          if (!ocr) {
            if (visibleLength(text) < limits.minCharsPerPage) {
              entry = { page: i, text, method: "failed", error: "No text layer and OCR is unavailable" };
            }
          } else if (ocrCount >= limits.maxOcrPages) {
            ocrSkippedPages.push(i);
            if (visibleLength(text) < limits.minCharsPerPage) {
              entry = { page: i, text, method: "failed", error: "OCR page limit reached" };
            }
          } else {
            ocrCount++;
            onProgress?.({ page: i, total: lastPage, stage: "ocr" });
            try {
              const best = await withTimeout(ocrPage(page, ocr, limits), limits.ocrPageTimeoutMs);
              const ocrText = visibleLength(best.text) >= limits.minCharsPerPage ? best.text : "";
              if (!ocrText && visibleLength(text) < limits.minCharsPerPage) {
                entry = { page: i, text: "", method: "failed", error: "OCR found no readable text" };
              } else if (ocrText) {
                const merged = visibleLength(text) > 0 && !ocrText.includes(text.slice(0, 40));
                entry = {
                  page: i,
                  text: merged ? `${text}\n${ocrText}` : ocrText,
                  method: merged ? "text+ocr" : "ocr",
                  ocrConfidence: Math.round(best.confidence),
                  lowConfidence: best.confidence < limits.ocrMinConfidence,
                  rotationApplied: best.rotation || undefined,
                };
              }
            } catch (e) {
              if (e instanceof OcrTimeoutError) await ocr.reset?.();
              const reason =
                e instanceof OcrTimeoutError
                  ? `OCR timed out after ${Math.round(limits.ocrPageTimeoutMs / 1000)}s`
                  : "OCR failed on this page";
              if (visibleLength(text) < limits.minCharsPerPage) {
                entry = { page: i, text: "", method: "failed", error: reason };
              }
            }
          }
        }
        page.cleanup();
      } catch (e) {
        if (e instanceof PdfExtractionError) throw e;
        entry = { page: i, text: "", method: "failed", error: "This page could not be read" };
      }

      if (entry.text.length > limits.maxCharsPerPage) {
        entry.text = entry.text.slice(0, limits.maxCharsPerPage);
        truncatedPages.push(i);
      }
      if (usedChars + entry.text.length > limits.maxCharsPerDoc) {
        result.omittedPages.push(i);
        usedChars = limits.maxCharsPerDoc;
        continue;
      }
      usedChars += entry.text.length;
      result.pages.push(entry);
      if (entry.method === "ocr" || entry.method === "text+ocr") result.ocrPages.push(i);
      if (entry.method === "failed") result.failedPages.push(i);
      if (entry.lowConfidence) result.lowConfidencePages.push(i);
    }
  } finally {
    await task.destroy();
  }

  for (let i = lastPage + 1; i <= pdf.numPages; i++) result.omittedPages.push(i);
  const w = result.warnings;
  if (pdf.numPages > limits.maxPages) {
    w.push(`Only the first ${limits.maxPages} of ${pdf.numPages} pages were processed (page limit).`);
  }
  if (result.omittedPages.length && usedChars >= limits.maxCharsPerDoc) {
    w.push(
      `${pageRanges(result.omittedPages)} not included: the ${limits.maxCharsPerDoc.toLocaleString()}-character limit per document was reached. Split the document to analyse the rest.`
    );
  }
  if (ocrSkippedPages.length) {
    w.push(`OCR skipped on ${pageRanges(ocrSkippedPages)}: the ${limits.maxOcrPages}-page OCR limit was reached.`);
  }
  if (result.ocrPages.length) w.push(`Text on ${pageRanges(result.ocrPages)} was recognised with OCR.`);
  if (result.lowConfidencePages.length) {
    w.push(
      `OCR confidence is low on ${pageRanges(result.lowConfidencePages)} (below ${limits.ocrMinConfidence}%). Review the extracted text before relying on it.`
    );
  }
  if (result.failedPages.length) {
    w.push(`No readable text on ${pageRanges(result.failedPages)}; these pages are excluded from analysis.`);
  }
  if (truncatedPages.length) {
    w.push(`${pageRanges(truncatedPages)} exceeded ${limits.maxCharsPerPage.toLocaleString()} characters and were shortened.`);
  }

  if (!result.pages.some((p) => p.method !== "failed" && visibleLength(p.text) > 0)) {
    throw new PdfExtractionError(
      "no_text",
      "No readable text was found, even with OCR. The document may be blank, handwritten, or too low-resolution — try a clearer scan (300 DPI) or a digital original."
    );
  }
  return result;
}
