"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { formatBytes } from "@/lib/format";
import type { PageText, ProjectDocument } from "@/types";

export function DocumentTextViewer({
  projectId,
  document,
  initialPage,
}: {
  projectId: string;
  document: ProjectDocument;
  initialPage?: number;
}) {
  const [page, setPage] = useState(
    document.pages.some((p) => p.page === initialPage)
      ? (initialPage as number)
      : (document.pages[0]?.page ?? 1)
  );
  const current = useMemo(
    () => document.pages.find((p) => p.page === page),
    [document.pages, page]
  );

  return (
    <div className="space-y-4">
      <Link
        href={`/projects/${projectId}/documents`}
        className="text-sm text-cyan-800 hover:underline"
      >
        ← Back to document library
      </Link>

      <header>
        <h1 className="text-2xl font-bold">{document.name}</h1>
        <p className="text-sm text-slate-600">
          {formatBytes(document.fileSizeBytes)} · {document.pageCount} pages ·{" "}
          {document.charCount.toLocaleString()} characters extracted
        </p>
        {document.extractionWarnings?.length ? (
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-amber-800">
            {document.extractionWarnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        ) : (
          document.processingError && (
            <p className="mt-2 text-sm text-amber-800">{document.processingError}</p>
          )
        )}
      </header>

      <div className="card flex flex-wrap items-center gap-2 p-4">
        <label className="text-sm font-medium">Page</label>
        <select
          className="input max-w-[120px]"
          value={page}
          onChange={(e) => setPage(Number(e.target.value))}
        >
          {document.pages.map((p) => (
            <option key={p.page} value={p.page}>
              {p.page}
              {p.method === "ocr" || p.method === "text+ocr" ? " · OCR" : ""}
              {p.method === "failed" ? " · unreadable" : ""}
              {p.lowConfidence ? " · review" : ""}
            </option>
          ))}
        </select>
        {current && <PageMethodBadge page={current} />}
      </div>

      <section className="card p-5">
        <h2 className="text-sm font-semibold uppercase text-slate-500">
          Page {page} — extracted text
        </h2>
        <p className="mt-1 text-xs text-slate-500">
          Source: {document.name} · page {page}. Agents cite this page number as
          evidence.
        </p>
        {current?.lowConfidence && (
          <p className="mt-2 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">
            OCR confidence on this page is low. Compare with the original PDF
            before relying on findings that cite it.
          </p>
        )}
        <pre className="mt-4 max-h-[480px] overflow-auto whitespace-pre-wrap rounded-lg bg-slate-50 p-4 text-sm text-slate-800">
          {current?.text ||
            (current?.error
              ? `(No readable text: ${current.error})`
              : "(No text on this page)")}
        </pre>
      </section>
    </div>
  );
}

function PageMethodBadge({ page }: { page: PageText }) {
  if (page.method === "failed") {
    return <span className="rounded bg-rose-50 px-2 py-1 text-xs text-rose-800">Unreadable</span>;
  }
  if (page.method === "ocr" || page.method === "text+ocr") {
    return (
      <span
        className={`rounded px-2 py-1 text-xs ${
          page.lowConfidence ? "bg-amber-50 text-amber-900" : "bg-cyan-50 text-cyan-900"
        }`}
      >
        {page.method === "ocr" ? "OCR" : "Text + OCR"}
        {page.ocrConfidence !== undefined ? ` · ${page.ocrConfidence}% confidence` : ""}
      </span>
    );
  }
  return <span className="rounded bg-slate-100 px-2 py-1 text-xs text-slate-700">Text layer</span>;
}