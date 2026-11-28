"use client";

import { useCallback, useRef, useState } from "react";
import { LIMITS } from "@/lib/constants";
import { fileToDocument, uniqueDocumentName } from "@/lib/pdf-parser";
import type { ProjectDocument } from "@/types";

type FileProgress = {
  name: string;
  state: "pending" | "processing" | "done" | "error";
  message?: string;
  warning?: boolean;
};

export function PdfUpload({
  onAdd,
  existingNames,
  disabled,
}: {
  onAdd: (doc: ProjectDocument) => void;
  existingNames: string[];
  disabled?: boolean;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragOver, setDragOver] = useState(false);
  const [queue, setQueue] = useState<FileProgress[]>([]);

  const processFiles = useCallback(
    async (files: File[]) => {
      const initial: FileProgress[] = files.map((f) => ({
        name: f.name,
        state: "pending",
      }));
      setQueue(initial);

      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        setQueue((q) =>
          q.map((item, idx) =>
            idx === i ? { ...item, state: "processing" } : item
          )
        );
        try {
          const doc = await fileToDocument(file, ({ page, total, stage }) =>
            setQueue((q) =>
              q.map((item, idx) =>
                idx === i
                  ? {
                      ...item,
                      message:
                        stage === "ocr"
                          ? `Page ${page}/${total} · running OCR…`
                          : `Page ${page}/${total} · reading text…`,
                    }
                  : item
              )
            )
          );
          const names = [...existingNames];
          doc.name = uniqueDocumentName(doc.name, names);
          onAdd(doc);
          setQueue((q) =>
            q.map((item, idx) =>
              idx === i
                ? {
                    ...item,
                    state: "done",
                    message: doc.extractionWarnings?.length
                      ? doc.extractionWarnings.join(" ")
                      : undefined,
                    warning: doc.processingStatus === "warning",
                  }
                : item
            )
          );
        } catch (e) {
          const message = e instanceof Error ? e.message : "Upload failed";
          setQueue((q) =>
            q.map((item, idx) =>
              idx === i ? { ...item, state: "error", message } : item
            )
          );
        }
      }
    },
    [existingNames, onAdd]
  );

  async function handleFiles(fileList: FileList | null) {
    if (!fileList?.length) return;
    await processFiles(Array.from(fileList));
    if (inputRef.current) inputRef.current.value = "";
  }

  const busy = queue.some(
    (q) => q.state === "pending" || q.state === "processing"
  );

  return (
    <div className="card p-6">
      <h3 className="text-lg font-bold text-slate-900">PDF Upload</h3>
      <p className="mt-1 text-sm text-slate-600">
        PDF only · max {LIMITS.maxPdfBytes / (1024 * 1024)}MB per file · up to{" "}
        {LIMITS.maxPdfsPerProject} per project · drag and drop supported
      </p>
      <details className="mt-2 text-xs text-slate-500">
        <summary className="cursor-pointer">Limits and scanned documents</summary>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          <li>
            Files are read in your browser; the PDF itself is never uploaded.
          </li>
          <li>
            Up to {LIMITS.maxPagesPerDoc} pages and{" "}
            {LIMITS.maxExtractedCharsPerDoc.toLocaleString()} characters per
            document; one analysis accepts{" "}
            {LIMITS.maxExtractedCharsTotal.toLocaleString()} characters in total.
            Anything beyond a limit is listed, never silently dropped.
          </li>
          <li>
            Pages without a text layer (scans) are read with OCR — up to{" "}
            {LIMITS.maxOcrPagesPerDoc} pages per document,{" "}
            {LIMITS.ocrPageTimeoutMs / 1000}s per page. The first OCR page
            downloads about 3 MB of language data.
          </li>
          <li>
            OCR results below {LIMITS.ocrMinConfidence}% confidence are flagged
            for review. Handwriting, very low-resolution or damaged scans may not
            be readable.
          </li>
        </ul>
      </details>

      <div
        className={`drop-zone mt-5 flex min-h-[160px] cursor-pointer flex-col items-center justify-center px-4 py-10 text-center ${
          dragOver ? "drop-zone-active" : "hover:border-cyan-300 hover:shadow-sm"
        } ${disabled || busy ? "pointer-events-none opacity-60" : ""}`}
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          if (disabled || busy) return;
          void handleFiles(e.dataTransfer.files);
        }}
        onClick={() => inputRef.current?.click()}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") inputRef.current?.click();
        }}
      >
        <p className="text-base font-semibold text-slate-800">
          Drop PDFs here or click to browse
        </p>
        <p className="mt-1 text-xs text-slate-500">
          Duplicate file names are auto-renamed
        </p>
      </div>

      <input
        ref={inputRef}
        type="file"
        accept="application/pdf,.pdf"
        multiple
        className="sr-only"
        disabled={disabled || busy}
        onChange={(e) => void handleFiles(e.target.files)}
      />

      {queue.length > 0 && (
        <ul className="mt-4 space-y-2" aria-live="polite">
          {queue.map((item) => (
            <li
              key={`${item.name}-${item.state}`}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-100 px-3 py-2 text-sm"
            >
              <span className="font-medium">{item.name}</span>
              <span
                className={
                  item.state === "error"
                    ? "text-rose-600"
                    : item.state === "done"
                      ? item.warning
                        ? "text-amber-700"
                        : "text-emerald-700"
                      : "text-slate-600"
                }
              >
                {item.state === "processing" &&
                  (item.message ?? "Extracting text…")}
                {item.state === "done" &&
                  (item.warning ? "Ready — review needed" : "Ready")}
                {item.state === "error" && (item.message ?? "Failed")}
                {item.state === "pending" && "Queued"}
              </span>
              {item.state === "done" && item.message && (
                <span className="w-full text-xs text-slate-600">
                  {item.message}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}