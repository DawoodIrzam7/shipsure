"use client";

import type { PDFPageProxy } from "pdfjs-dist";
import type { Worker as TesseractWorker } from "tesseract.js";
import type { OcrBackend } from "@/lib/pdf-extract-core";

/** Assets are copied to /public/ocr by scripts/copy-ocr-assets.mjs (no CDN at runtime). */
const OCR_ASSETS = {
  workerPath: "/ocr/worker.min.js",
  corePath: "/ocr/core",
  langPath: "/ocr/lang",
};

const MAX_RENDER_PX = 3500;

let workerPromise: Promise<TesseractWorker> | null = null;

async function getWorker(): Promise<TesseractWorker> {
  if (!workerPromise) {
    workerPromise = import("tesseract.js").then(({ createWorker, OEM }) =>
      createWorker("eng", OEM.LSTM_ONLY, {
        ...OCR_ASSETS,
        gzip: true,
        workerBlobURL: false,
      })
    );
    workerPromise.catch(() => {
      workerPromise = null;
    });
  }
  return workerPromise;
}

export const browserOcr: OcrBackend = {
  async render(page: PDFPageProxy, extraRotation: number) {
    const base = page.getViewport({ scale: 1, rotation: (page.rotate + extraRotation) % 360 });
    const scale = Math.min(3, MAX_RENDER_PX / Math.max(base.width, base.height));
    const viewport = page.getViewport({ scale, rotation: (page.rotate + extraRotation) % 360 });
    const canvas = document.createElement("canvas");
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Canvas is not available for OCR");
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvas, canvasContext: context, viewport }).promise;
    return canvas;
  },
  async recognize(image) {
    const worker = await getWorker();
    const { data } = await worker.recognize(image as HTMLCanvasElement);
    return { text: data.text ?? "", confidence: data.confidence ?? 0 };
  },
  async reset() {
    const pending = workerPromise;
    workerPromise = null;
    if (pending) await pending.then((w) => w.terminate()).catch(() => undefined);
  },
};
