/**
 * Fictional SSI proposal rendered as several PDF variants for manual OCR testing.
 * Output: public/test-pdfs/ocr/  (download from http://localhost:3000/test-pdfs/ocr/<file>)
 * Run: node scripts/generate-ssi-ocr-pdfs.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { PDFDocument, StandardFonts, degrees, rgb } from "pdf-lib";
import PDFKit from "pdfkit";
import { createCanvas, GlobalFonts } from "@napi-rs/canvas";

const require = createRequire(import.meta.url);
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = path.join(root, "public", "test-pdfs", "ocr");
fs.mkdirSync(out, { recursive: true });

const noto = path.join(path.dirname(require.resolve("next/package.json")), "dist", "compiled", "@vercel", "og", "noto-sans-v27-latin-regular.ttf");
GlobalFonts.registerFromPath(noto, "SsiSans");

const LETTER = [612, 792];

const PAGES = [
  {
    title: "SSI Digital Services - Proposal to Northwind Retail (FICTIONAL TEST DOCUMENT)",
    lines: [
      "Proposal reference: SSI-NW-2026-014. Submitted in response to the Northwind Commerce Integration RFP.",
      "1. Executive Summary",
      "SSI Digital Services will deliver a unified integration platform connecting Salesforce, SAP S/4HANA, Shopify and the Northwind warehouse system.",
      "SSI commits to go live within 12 weeks of contract signature, with a fixed price of USD 480,000 for the initial scope.",
      "All four integrations will be delivered in Phase 1. No integration is deferred to a later phase.",
    ],
  },
  {
    title: "2. Scope and Timeline",
    lines: [
      "Weeks 1-2: discovery and solution design. Weeks 3-8: build of all four integrations.",
      "Weeks 9-10: system integration testing. Weeks 11-12: user acceptance testing and go-live.",
      "SSI will provide a dedicated team of six engineers, one solution architect and one delivery manager.",
      "Weekly status reports will be sent every Friday, and a steering committee will meet every two weeks.",
      "Data migration of up to 2 million customer records is included in the fixed price.",
    ],
  },
  {
    title: "3. Service Levels and Security",
    lines: [
      "The platform will be available 99.9 percent of each calendar month, excluding agreed maintenance windows.",
      "Disaster recovery: recovery point objective of 15 minutes and recovery time objective of 4 hours.",
      "The solution will run active-active across two cloud regions with automatic failover.",
      "All users will sign in with single sign-on and multi-factor authentication.",
      "Data will be encrypted at rest with AES-256 and in transit with TLS 1.2 or higher.",
    ],
  },
  {
    title: "4. Support and Commercial Terms",
    lines: [
      "SSI will provide 24x7 support with a 30-minute response time for priority one incidents.",
      "Hypercare support will run for 30 days after go-live at no additional cost.",
      "Pricing is fixed for the first 12 months; annual support is USD 96,000 per year.",
      "Change requests will be estimated within five business days.",
      "This proposal is valid for 60 days. All names and figures are fictional and for testing only.",
    ],
  },
];

function wrap(text, maxWidth, measure) {
  const words = text.split(" ");
  const lines = [];
  let line = "";
  for (const w of words) {
    const next = line ? `${line} ${w}` : w;
    if (measure(next) > maxWidth && line) {
      lines.push(line);
      line = w;
    } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

async function digitalPage(doc, fonts, page, { x = 60, width = 492, top = 730, size = 11 } = {}) {
  const p = doc.addPage(LETTER);
  drawBlock(p, fonts, page, { x, width, top, size });
  return p;
}

function drawBlock(p, fonts, page, { x, width, top, size }) {
  let y = top;
  for (const t of wrap(page.title, width, (s) => fonts.bold.widthOfTextAtSize(s, size + 2))) {
    p.drawText(t, { x, y, size: size + 2, font: fonts.bold, color: rgb(0.05, 0.15, 0.35) });
    y -= size + 8;
  }
  y -= 6;
  for (const para of page.lines) {
    for (const t of wrap(para, width, (s) => fonts.reg.widthOfTextAtSize(s, size))) {
      p.drawText(t, { x, y, size, font: fonts.reg });
      y -= size + 5;
    }
    y -= 6;
  }
}

function scanImage(page, { dpi = 200, skewDeg = 0, noise = 0, rotate = 0, jpegQuality = 0 } = {}) {
  const w = Math.round(8.5 * dpi);
  const h = Math.round(11 * dpi);
  const canvas = rotate ? createCanvas(h, w) : createCanvas(w, h);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#fbfaf6";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.save();
  if (rotate) {
    ctx.translate(canvas.width, 0);
    ctx.rotate(Math.PI / 2);
  }
  ctx.rotate((skewDeg * Math.PI) / 180);
  const margin = dpi * 0.8;
  const size = Math.round(dpi * 0.155);
  const maxW = w - margin * 2;
  let y = margin + size;
  ctx.fillStyle = "#14213d";
  ctx.font = `${Math.round(size * 1.2)}px SsiSans`;
  for (const t of wrap(page.title, maxW, (s) => ctx.measureText(s).width)) {
    ctx.fillText(t, margin, y);
    y += size * 1.7;
  }
  y += size * 0.6;
  ctx.fillStyle = "#1a1a1a";
  ctx.font = `${size}px SsiSans`;
  for (const para of page.lines) {
    for (const t of wrap(para, maxW, (s) => ctx.measureText(s).width)) {
      ctx.fillText(t, margin, y);
      y += size * 1.45;
    }
    y += size * 0.6;
  }
  ctx.restore();
  if (noise) {
    for (let i = 0; i < noise; i++) {
      const g = Math.floor(Math.random() * 120);
      ctx.fillStyle = `rgb(${g},${g},${g})`;
      ctx.fillRect(Math.random() * canvas.width, Math.random() * canvas.height, 1 + Math.random() * 2, 1 + Math.random() * 2);
    }
  }
  return jpegQuality
    ? { bytes: canvas.toBuffer("image/jpeg", jpegQuality), jpg: true }
    : { bytes: canvas.toBuffer("image/png"), jpg: false };
}

async function scannedPage(doc, page, opts = {}, rotation = 0) {
  const img = scanImage(page, opts);
  const embedded = img.jpg ? await doc.embedJpg(img.bytes) : await doc.embedPng(img.bytes);
  const p = doc.addPage(LETTER);
  p.drawImage(embedded, { x: 0, y: 0, width: LETTER[0], height: LETTER[1] });
  if (rotation) p.setRotation(degrees(rotation));
  return p;
}

async function newDoc(title) {
  const doc = await PDFDocument.create();
  doc.setTitle(title);
  doc.setAuthor("SSI Digital Services (fictional)");
  doc.setProducer("ShipSure test generator");
  return {
    doc,
    fonts: { reg: await doc.embedFont(StandardFonts.Helvetica), bold: await doc.embedFont(StandardFonts.HelveticaBold) },
  };
}

async function save(doc, name) {
  const bytes = await doc.save();
  fs.writeFileSync(path.join(out, name), bytes);
  console.log(`  ${name.padEnd(40)} ${(bytes.length / 1024).toFixed(0).padStart(6)} KB`);
}

const variants = {
  async "SSI-Proposal-01-digital.pdf"() {
    const { doc, fonts } = await newDoc("SSI Proposal - digital");
    for (const p of PAGES) await digitalPage(doc, fonts, p);
    return doc;
  },
  async "SSI-Proposal-02-scanned.pdf"() {
    const { doc } = await newDoc("SSI Proposal - scanned");
    for (const p of PAGES) await scannedPage(doc, p, { dpi: 200, jpegQuality: 85, noise: 400 });
    return doc;
  },
  async "SSI-Proposal-03-mixed.pdf"() {
    const { doc, fonts } = await newDoc("SSI Proposal - mixed");
    for (const [i, p] of PAGES.entries()) {
      if (i % 2 === 0) await digitalPage(doc, fonts, p);
      else await scannedPage(doc, p, { dpi: 200, jpegQuality: 85 });
    }
    return doc;
  },
  async "SSI-Proposal-04-rotated.pdf"() {
    const { doc, fonts } = await newDoc("SSI Proposal - rotated");
    const p1 = await digitalPage(doc, fonts, PAGES[0]);
    p1.setRotation(degrees(90));
    await scannedPage(doc, PAGES[1], { dpi: 200 }, 90);
    await scannedPage(doc, PAGES[2], { dpi: 200, rotate: 90 });
    await scannedPage(doc, PAGES[3], { dpi: 200 }, 180);
    return doc;
  },
  async "SSI-Proposal-05-low-quality-scan.pdf"() {
    const { doc } = await newDoc("SSI Proposal - low quality scan");
    for (const p of PAGES) await scannedPage(doc, p, { dpi: 90, skewDeg: 1.5, noise: 6000, jpegQuality: 35 });
    return doc;
  },
  async "SSI-Proposal-06-two-column.pdf"() {
    const { doc, fonts } = await newDoc("SSI Proposal - two column");
    for (let i = 0; i < PAGES.length; i += 2) {
      const p = doc.addPage(LETTER);
      drawBlock(p, fonts, PAGES[i], { x: 45, width: 245, top: 740, size: 10 });
      drawBlock(p, fonts, PAGES[i + 1], { x: 322, width: 245, top: 740, size: 10 });
    }
    return doc;
  },
};

console.log(`Writing to ${out}`);
for (const [name, build] of Object.entries(variants)) await save(await build(), name);

await new Promise((resolve, reject) => {
  const pdf = new PDFKit({ userPassword: "ssi2026", ownerPassword: "ssi-owner", pdfVersion: "1.7", size: "LETTER" });
  const chunks = [];
  pdf.on("data", (c) => chunks.push(c));
  pdf.on("error", reject);
  pdf.on("end", () => {
    const bytes = Buffer.concat(chunks);
    fs.writeFileSync(path.join(out, "SSI-Proposal-07-password.pdf"), bytes);
    console.log(`  ${"SSI-Proposal-07-password.pdf".padEnd(40)} ${(bytes.length / 1024).toFixed(0).padStart(6)} KB  (password: ssi2026)`);
    resolve();
  });
  PAGES.forEach((p, i) => {
    if (i) pdf.addPage();
    pdf.fontSize(13).text(p.title).moveDown();
    pdf.fontSize(11);
    p.lines.forEach((l) => pdf.text(l).moveDown(0.5));
  });
  pdf.end();
});
