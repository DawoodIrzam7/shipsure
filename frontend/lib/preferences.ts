"use client";

import { STORAGE_KEYS } from "@/lib/constants";
import { readJson, writeJson } from "@/lib/storage-utils";

export interface UserPreferences {
  acknowledgedLocalStorage: boolean;
  compactTables: boolean;
}

const DEFAULT_PREFERENCES: UserPreferences = {
  acknowledgedLocalStorage: false,
  compactTables: false,
};

export function loadPreferences(): UserPreferences {
  return readJson(STORAGE_KEYS.preferences, DEFAULT_PREFERENCES);
}

export function savePreferences(prefs: UserPreferences): void {
  writeJson(STORAGE_KEYS.preferences, prefs);
}