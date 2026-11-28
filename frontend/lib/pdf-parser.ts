"use client";

import { LIMITS } from "@/lib/constants";
import { browserOcr } from "@/lib/ocr-browser";
import {
  extractPdf,
  type ExtractionLimits,
  type ExtractionProgress,
  type ExtractionResult,
} from "@/lib/pdf-extract-core";
import type { ProjectDocument } from "@/types";
import { v4 as uuidv4 } from "uuid";

export const EXTRACTION_LIMITS: ExtractionLimits = {
  maxPages: LIMITS.maxPagesPerDoc,
  maxOcrPages: LIMITS.maxOcrPagesPerDoc,
  maxCharsPerDoc: LIMITS.maxExtractedCharsPerDoc,
  maxCharsPerPage: LIMITS.maxCharsPerPage,
  minCharsPerPage: LIMITS.minCharsPerPage,
  imagePageTextThreshold: LIMITS.imagePageTextThreshold,
  ocrMinConfidence: LIMITS.ocrMinConfidence,
  ocrPageTimeoutMs: LIMITS.ocrPageTimeoutMs,
};

export function validatePdfFile(file: File): void {
  if (file.size === 0) {
    throw new Error("This file is empty.");
  }
  const isPdf =
    file.type === "application/pdf" ||
    file.name.toLowerCase().endsWith(".pdf");
  if (!isPdf) {
    throw new Error("Only PDF files are supported.");
  }
  if (file.size > LIMITS.maxPdfBytes) {
    throw new Error(
      `This PDF is ${(file.size / (1024 * 1024)).toFixed(1)} MB; the limit is ${
        LIMITS.maxPdfBytes / (1024 * 1024)
      } MB. Compress it or split it into smaller files.`
    );
  }
}

export async function extractPdfText(
  file: File,
  onProgress?: (p: ExtractionProgress) => void,
  signal?: AbortSignal
): Promise<ExtractionResult> {
  validatePdfFile(file);
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL(
    "pdfjs-dist/build/pdf.worker.min.mjs",
    import.meta.url
  ).toString();
  const data = new Uint8Array(await file.arrayBuffer());
  return extractPdf(data, {
    pdfjs,
    limits: EXTRACTION_LIMITS,
    ocr: browserOcr,
    standardFontDataUrl: "/ocr/standard_fonts/",
    onProgress,
    signal,
  });
}

export async function fileToDocument(
  file: File,
  onProgress?: (p: ExtractionProgress) => void,
  signal?: AbortSignal
): Promise<ProjectDocument> {
  const result = await extractPdfText(file, onProgress, signal);
  const pages = result.pages.map((p) => ({
    page: p.page,
    text: p.text,
    method: p.method,
    ocrConfidence: p.ocrConfidence,
    lowConfidence: p.lowConfidence,
    error: p.error,
  }));
  const charCount = pages.reduce((n, p) => n + p.text.length, 0);
  const needsReview =
    result.failedPages.length > 0 ||
    result.lowConfidencePages.length > 0 ||
    result.omittedPages.length > 0;

  return {
    id: uuidv4(),
    name: file.name,
    uploadedAt: new Date().toISOString(),
    fileSizeBytes: file.size,
    pageCount: result.numPages,
    charCount,
    pages,
    lowTextWarning: result.lowConfidencePages.length > 0,
    ocrPages: result.ocrPages,
    failedPages: result.failedPages,
    lowConfidencePages: result.lowConfidencePages,
    omittedPages: result.omittedPages,
    extractionWarnings: result.warnings,
    processingStatus: needsReview ? "warning" : "ready",
    processingError: needsReview ? result.warnings.join(" ") : undefined,
  };
}

export function uniqueDocumentName(
  name: string,
  existingNames: string[]
): string {
  if (!existingNames.includes(name)) return name;
  const base = name.replace(/\.pdf$/i, "");
  let n = 2;
  while (existingNames.includes(`${base} (${n}).pdf`)) n++;
  return `${base} (${n}).pdf`;
}
