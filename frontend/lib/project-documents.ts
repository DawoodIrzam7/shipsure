"use client";

import { LIMITS } from "@/lib/constants";
import {
  fileToDocument,
  uniqueDocumentName,
} from "@/lib/pdf-parser";
import type { ProjectData, ProjectDocument } from "@/types";

export function addDocumentToProject(
  project: ProjectData,
  doc: ProjectDocument
): ProjectData {
  if (project.documents.length >= LIMITS.maxPdfsPerProject) {
    throw new Error(`Maximum ${LIMITS.maxPdfsPerProject} PDFs per project.`);
  }
  const names = project.documents.map((d) => d.name);
  doc.name = uniqueDocumentName(doc.name, names);
  return {
    ...project,
    documents: [...project.documents, doc],
  };
}

export async function replaceDocument(
  project: ProjectData,
  documentId: string,
  file: File
): Promise<ProjectData> {
  const idx = project.documents.findIndex((d) => d.id === documentId);
  if (idx < 0) throw new Error("Document not found");
  const doc = await fileToDocument(file);
  const names = project.documents
    .filter((d) => d.id !== documentId)
    .map((d) => d.name);
  doc.name = uniqueDocumentName(file.name, names);
  const documents = [...project.documents];
  documents[idx] = { ...doc, id: documentId };
  return { ...project, documents };
}

export function removeDocumentFromProject(
  project: ProjectData,
  documentId: string
): ProjectData {
  return {
    ...project,
    documents: project.documents.filter((d) => d.id !== documentId),
  };
}