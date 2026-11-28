"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { v4 as uuidv4 } from "uuid";
import { saveProject } from "@/lib/local-storage";
import { LocalStorageNotice } from "@/components/ui/LocalStorageNotice";

export default function CreateProjectPage() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");

  function create() {
    const trimmed = name.trim();
    if (!trimmed) return;
    const now = new Date().toISOString();
    const id = uuidv4();
    saveProject({
      meta: {
        id,
        name: trimmed,
        description: description.trim() || undefined,
        createdAt: now,
        updatedAt: now,
        documentCount: 0,
      },
      documents: [],
    });
    router.push(`/projects/${id}/upload`);
  }

  return (
    <div className="mx-auto max-w-xl space-y-8">
      <Link
        href="/projects"
        className="text-sm font-medium text-cyan-800 hover:underline"
      >
        ← Back to projects
      </Link>

      <header className="page-header">
        <h1 className="page-title">Create project</h1>
        <p className="page-subtitle">
          Name your delivery workspace. Data stays in this browser until you export
          a backup.
        </p>
      </header>

      <LocalStorageNotice />

      <div className="card space-y-4 p-8">
        <label className="text-sm font-semibold text-slate-800">
          Project name
        </label>
        <input
          className="input"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="e.g. Northwind Integration — Q1"
        />
        <label className="text-sm font-semibold text-slate-800">
          Description (optional)
        </label>
        <textarea
          className="input min-h-[100px]"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
        />
        <button
          type="button"
          className="btn-primary w-full"
          disabled={!name.trim()}
          onClick={create}
        >
          Create and upload documents
        </button>
      </div>
    </div>
  );
}