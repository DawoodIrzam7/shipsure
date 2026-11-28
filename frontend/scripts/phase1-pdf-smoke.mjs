/**
 * Extract text from synthetic PDFs using pdfjs (server-side smoke).
 */
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";

const dir = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "public",
  "test-pdfs"
);

async function extract(filePath) {
  const data = new Uint8Array(fs.readFileSync(filePath));
  const pdf = await pdfjs.getDocument({ data, useSystemFonts: true }).promise;
  let chars = 0;
  for (let i = 1; i <= Math.min(pdf.numPages, 3); i++) {
    const page = await pdf.getPage(i);
    const content = await page.getTextContent();
    chars += content.items
      .map((item) => item.str ?? "")
      .join(" ").length;
  }
  return { pages: pdf.numPages, chars };
}

const files = fs.readdirSync(dir).filter((f) => f.endsWith(".pdf"));
let failed = 0;
for (const f of files) {
  const full = path.join(dir, f);
  try {
    const { pages, chars } = await extract(full);
    const ok = chars > 50;
    console.log(`${ok ? "OK" : "FAIL"} ${f}: ${pages} pages, ~${chars} chars (sample)`);
    if (!ok) failed++;
  } catch (e) {
    console.log("FAIL", f, e.message);
    failed++;
  }
}

// Empty buffer → corrupt
try {
  await pdfjs.getDocument({ data: new Uint8Array(0) }).promise;
  console.log("FAIL empty PDF should throw");
  failed++;
} catch {
  console.log("OK empty/corrupt PDF rejected");
}

if (failed) process.exit(1);
console.log("\nPDF extraction smoke passed.");