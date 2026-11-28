"use client";

export function canUseStorage(): boolean {
  return typeof window !== "undefined" && typeof localStorage !== "undefined";
}

export function readJson<T>(key: string, fallback: T): T {
  if (!canUseStorage()) return fallback;
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function writeJson(key: string, value: unknown): void {
  if (!canUseStorage()) return;
  try {
    const serialized = JSON.stringify(value);
    if (serialized.length > 4_500_000) {
      throw new Error("Storage quota would be exceeded. Export and trim documents.");
    }
    localStorage.setItem(key, serialized);
  } catch (e) {
    if (e instanceof DOMException && e.name === "QuotaExceededError") {
      throw new Error(
        "Browser storage quota exceeded. Remove old projects to free up space."
      );
    }
    throw e;
  }
}

/** Dev/test helper — corrupt a key to verify graceful recovery. */
export function corruptStorageKey(key: string): void {
  if (!canUseStorage()) return;
  localStorage.setItem(key, "{{not-json");
}