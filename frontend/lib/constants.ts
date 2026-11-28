export const LIMITS = {
  /** PDFs are parsed in the browser and never uploaded, so this bounds browser memory only. */
  maxPdfBytes: 25 * 1024 * 1024,
  maxPdfsPerProject: 10,
  maxPagesPerDoc: 300,
  maxOcrPagesPerDoc: 50,
  maxExtractedCharsPerDoc: 80_000,
  /** Must match the backend's max_chars_total (one analysis request). */
  maxExtractedCharsTotal: 200_000,
  /** Must match the backend's PageText.text max_length. */
  maxCharsPerPage: 20_000,
  minCharsPerPage: 30,
  imagePageTextThreshold: 200,
  ocrMinConfidence: 60,
  ocrPageTimeoutMs: 60_000,
  maxChangeDescriptionChars: 2_000,
  /** Slightly above the backend's 270s workflow limit so its 504 arrives first. */
  analysisTimeoutMs: 285_000,
} as const;

export const STORAGE_KEYS = {
  projects: "shipsure:projects",
  project: (id: string) => `shipsure:project:${id}`,
  analysis: (id: string) => `shipsure:analysis:${id}`,
  history: (id: string) => `shipsure:history:${id}`,
  impacts: (id: string) => `shipsure:impacts:${id}`,
  recommendations: (id: string) => `shipsure:recommendations:${id}`,
  preferences: "shipsure:preferences",
} as const;
