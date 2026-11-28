/**
 * Synthetic PDFs for extraction tests, generated in memory (nothing is written to disk).
 */
import { createRequire } from "node:module";
import path from "node:path";
import fs from "node:fs";
import { PDFDocument, StandardFonts, degrees, rgb } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import PDFKit from "pdfkit";
import { createCanvas, GlobalFonts } from "@napi-rs/canvas";

const require = createRequire(import.meta.url);
const nextDir = path.dirname(require.resolve("next/package.json"));
export const NOTO_TTF = path.join(nextDir, "dist", "compiled", "@vercel", "og", "noto-sans-v27-latin-regular.ttf");
GlobalFonts.registerFromPath(NOTO_TTF, "ShipSureTestSans");

const LETTER = [612, 792];

function textImagePng(lines, { rotate = 0 } = {}) {
  const w = 1700;
  const h = 2200;
  const canvas = rotate % 180 === 0 ? createCanvas(w, h) : createCanvas(h, w);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.save();
  if (rotate === 90) {
    ctx.translate(canvas.width, 0);
    ctx.rotate(Math.PI / 2);
  }
  ctx.fillStyle = "#111111";
  ctx.font = "56px ShipSureTestSans";
  lines.forEach((line, i) => ctx.fillText(line, 120, 220 + i * 110));
  ctx.restore();
  return canvas.toBuffer("image/png");
}

function noisePng() {
  const canvas = createCanvas(800, 1000);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, 800, 1000);
  ctx.strokeStyle = "#999999";
  for (let i = 0; i < 40; i++) {
    ctx.beginPath();
    ctx.arc(400, 500, 10 + i * 9, 0, Math.PI * 2);
    ctx.stroke();
  }
  return canvas.toBuffer("image/png");
}

async function drawText(page, font, lines, { x = 72, y = 720, size = 12 } = {}) {
  lines.forEach((line, i) => page.drawText(line, { x, y: y - i * (size + 6), size, font, color: rgb(0, 0, 0) }));
}

async function finish(doc) {
  return new Uint8Array(await doc.save());
}

export const SCAN_LINES = [
  "Delivery commitment: go live within",
  "twelve weeks of contract signature.",
  "Availability target 99.9 percent monthly.",
];

export async function digitalPdf(pageCount = 1, linesPerPage = 3) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (let p = 1; p <= pageCount; p++) {
    const page = doc.addPage(LETTER);
    const lines = Array.from({ length: linesPerPage }, (_, i) => `Page ${p} line ${i + 1}: the vendor delivers integration milestone ${p}.${i + 1}.`);
    await drawText(page, font, lines);
  }
  return finish(doc);
}

export async function twoColumnPdf() {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const page = doc.addPage(LETTER);
  await drawText(page, font, ["LEFT COLUMN scope covers Salesforce", "and SAP integrations in phase one."], { x: 50 });
  await drawText(page, font, ["RIGHT COLUMN timeline shows HubSpot", "deferred to phase two after go-live."], { x: 320 });
  return finish(doc);
}

export async function embeddedFontPdf() {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const font = await doc.embedFont(fs.readFileSync(NOTO_TTF), { subset: true });
  const page = doc.addPage(LETTER);
  await drawText(page, font, ["Embedded font clause: the supplier guarantees", "single sign-on with multi-factor authentication."]);
  return finish(doc);
}

export async function textWithImagePdf() {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const page = doc.addPage(LETTER);
  await drawText(page, font, [
    "Architecture overview with diagram below. The platform runs in a single region",
    "with manual failover. Disaster recovery testing is planned but not yet scheduled.",
    "Integration services connect Salesforce, SAP and Shopify through an API gateway.",
  ]);
  const img = await doc.embedPng(noisePng());
  page.drawImage(img, { x: 150, y: 200, width: 300, height: 375 });
  return finish(doc);
}

async function scannedPage(doc, png, { rotation = 0 } = {}) {
  const page = doc.addPage(LETTER);
  const img = await doc.embedPng(png);
  page.drawImage(img, { x: 0, y: 0, width: LETTER[0], height: LETTER[1] });
  if (rotation) page.setRotation(degrees(rotation));
  return page;
}

export async function scannedPdf() {
  const doc = await PDFDocument.create();
  await scannedPage(doc, textImagePng(SCAN_LINES));
  return finish(doc);
}

export async function sidewaysScanPdf() {
  const doc = await PDFDocument.create();
  const png = textImagePng(SCAN_LINES, { rotate: 90 });
  const page = doc.addPage([LETTER[0], LETTER[1]]);
  const img = await doc.embedPng(png);
  page.drawImage(img, { x: 0, y: 0, width: LETTER[0], height: LETTER[1] });
  return finish(doc);
}

export async function rotatedPagesPdf() {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const p1 = doc.addPage(LETTER);
  await drawText(p1, font, ["Rotated digital page: acceptance testing takes three weeks."]);
  p1.setRotation(degrees(90));
  await scannedPage(doc, textImagePng(SCAN_LINES), { rotation: 90 });
  return finish(doc);
}

export async function mixedPdf() {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const p1 = doc.addPage(LETTER);
  await drawText(p1, font, ["Digital page one: the proposal promises four integrations within twelve weeks."]);
  await scannedPage(doc, textImagePng(SCAN_LINES));
  const p3 = doc.addPage(LETTER);
  await drawText(p3, font, ["Digital page three: pricing is fixed for the first year of service."]);
  return finish(doc);
}

export async function blankScanPdf(withTextPage = false) {
  const doc = await PDFDocument.create();
  if (withTextPage) {
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const p = doc.addPage(LETTER);
    await drawText(p, font, ["Readable digital page with a real commitment about weekly status reports."]);
  }
  await scannedPage(doc, noisePng());
  return finish(doc);
}

export function passwordPdf() {
  return new Promise((resolve, reject) => {
    const doc = new PDFKit({ userPassword: "secret", ownerPassword: "owner", pdfVersion: "1.7" });
    const chunks = [];
    doc.on("data", (c) => chunks.push(c));
    doc.on("end", () => resolve(new Uint8Array(Buffer.concat(chunks))));
    doc.on("error", reject);
    doc.text("Confidential commitments.");
    doc.end();
  });
}

export function corruptPdf() {
  return new TextEncoder().encode("%PDF-1.7\nthis is definitely not a valid pdf body\n%%EOF");
}
