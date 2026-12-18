import * as pdfjsLib from 'pdfjs-dist';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export interface LoadedPdfDocument {
  doc: PDFDocumentProxy;
  numPages: number;
  aspectRatio: number; // width / height of page 1
}

export async function loadPdfFromBytes(bytes: Uint8Array): Promise<LoadedPdfDocument> {
  // Clone bytes so pdfjs transferring buffer to worker does not detach caller's copy
  const copy = new Uint8Array(bytes);
  const loadingTask = pdfjsLib.getDocument({ data: copy });
  const doc = await loadingTask.promise;
  const firstPage = await doc.getPage(1);
  const viewport = firstPage.getViewport({ scale: 1 });
  const aspectRatio = viewport.width / viewport.height || 0.707;
  return {
    doc,
    numPages: doc.numPages,
    aspectRatio,
  };
}

export async function renderPdfPageToImage(
  doc: PDFDocumentProxy,
  pageNumber: number,
  targetWidth = 960
): Promise<string> {
  const page = await doc.getPage(pageNumber);
  const baseViewport = page.getViewport({ scale: 1 });
  const scale = Math.max(1.2, targetWidth / baseViewport.width);
  const viewport = page.getViewport({ scale });

  const canvas = document.createElement('canvas');
  canvas.width = Math.round(viewport.width);
  canvas.height = Math.round(viewport.height);

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize 2D canvas context');
  }

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  await page.render({
    canvas,
    canvasContext: ctx,
    viewport,
  }).promise;

  return canvas.toDataURL('image/jpeg', 0.92);
}
