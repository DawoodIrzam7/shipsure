"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { formatBytes } from "@/lib/format";
import type { ProjectDocument } from "@/types";

export function DocumentLibrary({
  projectId,
  documents,
  onRemove,
  onReplace,
}: {
  projectId: string;
  documents: ProjectDocument[];
  onRemove: (id: string) => void;
  onReplace: (id: string, file: File) => Promise<void>;
}) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<"all" | "ready" | "warning" | "error">(
    "all"
  );

  const filtered = useMemo(() => {
    return documents.filter((d) => {
      if (filter !== "all" && d.processingStatus !== filter) return false;
      if (!query.trim()) return true;
      return d.name.toLowerCase().includes(query.toLowerCase());
    });
  }, [documents, filter, query]);

  return (
    <div className="space-y-4">
      <div className="card flex flex-col gap-3 p-4 sm:flex-row sm:items-end">
        <div className="flex-1">
          <label className="text-sm font-medium">Search documents</label>
          <input
            className="input mt-1"
            placeholder="Filter by file name"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <div>
          <label className="text-sm font-medium">Status</label>
          <select
            className="input mt-1"
            value={filter}
            onChange={(e) => setFilter(e.target.value as typeof filter)}
          >
            <option value="all">All</option>
            <option value="ready">Ready</option>
            <option value="warning">Warning</option>
            <option value="error">Error</option>
          </select>
        </div>
      </div>

      <h3 className="text-lg font-semibold">Uploaded documents</h3>
      <p className="text-sm text-slate-600">
        Real content is shown below from your uploads. ShipSure does not inject
        sample commitment data in this phase.
      </p>

      <div className="card overflow-hidden">
        {filtered.length === 0 ? (
          <p className="p-5 text-sm text-slate-500">
            {documents.length === 0
              ? "No documents yet. Upload PDFs from the PDF Upload screen."
              : "No documents match your search."}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Name</th>
                  <th className="px-4 py-3">Size</th>
                  <th className="px-4 py-3">Pages</th>
                  <th className="px-4 py-3">Chars</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((d) => (
                  <tr key={d.id} className="hover:bg-slate-50/80">
                    <td className="px-4 py-3 font-medium">
                      <Link
                        href={`/projects/${projectId}/documents/${d.id}`}
                        className="text-cyan-800 hover:underline"
                      >
                        {d.name}
                      </Link>
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      {formatBytes(d.fileSizeBytes)}
                    </td>
                    <td className="px-4 py-3">{d.pageCount}</td>
                    <td className="px-4 py-3">
                      {d.charCount.toLocaleString()}
                    </td>
                    <td className="px-4 py-3">
                      <span className="capitalize">{d.processingStatus}</span>
                      {d.ocrPages?.length ? (
                        <span className="block text-xs text-slate-500">
                          OCR: {d.ocrPages.length} page(s)
                          {d.lowConfidencePages?.length
                            ? ` · ${d.lowConfidencePages.length} to review`
                            : ""}
                        </span>
                      ) : null}
                      {d.failedPages?.length ? (
                        <span className="block text-xs text-rose-700">
                          {d.failedPages.length} unreadable page(s)
                        </span>
                      ) : null}
                      {d.omittedPages?.length ? (
                        <span className="block text-xs text-amber-700">
                          {d.omittedPages.length} page(s) over limit
                        </span>
                      ) : null}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-2">
                        <label className="btn-secondary cursor-pointer text-xs">
                          Replace
                          <input
                            type="file"
                            accept="application/pdf"
                            className="sr-only"
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              if (f) void onReplace(d.id, f);
                              e.target.value = "";
                            }}
                          />
                        </label>
                        <button
                          type="button"
                          className="btn-secondary text-xs"
                          onClick={() => onRemove(d.id)}
                        >
                          Remove
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}