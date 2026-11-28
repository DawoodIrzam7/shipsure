/**
 * Copy tesseract.js worker, WASM core, English data and pdf.js standard fonts into
 * public/ocr so OCR runs fully self-hosted (no CDN). Runs on postinstall / predev / prebuild.
 */
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = path.join(root, "public", "ocr");

const pkgDir = (name) => path.dirname(require.resolve(`${name}/package.json`));
const tesseract = pkgDir("tesseract.js");
const core = pkgDir("tesseract.js-core");
const eng = pkgDir("@tesseract.js-data/eng");
const fonts = path.join(pkgDir("pdfjs-dist"), "standard_fonts");

const copies = [
  ...fs.readdirSync(fonts).map((f) => [path.join(fonts, f), path.join(out, "standard_fonts", f)]),
  [path.join(tesseract, "dist", "worker.min.js"), path.join(out, "worker.min.js")],
  [path.join(eng, "4.0.0_best_int", "eng.traineddata.gz"), path.join(out, "lang", "eng.traineddata.gz")],
  ...fs
    .readdirSync(core)
    .filter((f) => /^tesseract-core-.*lstm\.wasm\.js$/.test(f))
    .map((f) => [path.join(core, f), path.join(out, "core", f)]),
];

for (const [from, to] of copies) {
  fs.mkdirSync(path.dirname(to), { recursive: true });
  const fresh =
    fs.existsSync(to) && fs.statSync(to).size === fs.statSync(from).size;
  if (!fresh) fs.copyFileSync(from, to);
}
console.log(`OCR assets ready in public/ocr (${copies.length} files).`);
