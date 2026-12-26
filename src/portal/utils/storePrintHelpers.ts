// =========================================================================
// Deterministic Code128B Barcode Encoder + High-DPI Canvas-to-A4 PDF Export
// Zero external dependencies & zero window.open usage (iFrame & mobile safe)
// =========================================================================

// Standard Code128 bar/space module patterns (107 entries: 0..106)
const CODE128_PATTERNS: readonly string[] = [
  '212222', '222122', '222221', '121223', '121322', '131222', '122213', '122312', '132212', '221213',
  '221312', '231212', '112232', '122132', '122231', '113222', '123122', '123221', '223211', '221132',
  '221231', '213212', '223112', '312131', '311222', '321122', '321221', '312212', '322112', '322211',
  '212123', '212321', '232121', '111323', '131123', '131321', '112313', '132113', '132311', '211313',
  '231113', '231311', '112133', '112331', '132131', '113123', '113321', '133121', '313121', '211331',
  '231131', '213113', '213311', '213131', '311123', '311321', '331121', '312113', '312311', '332111',
  '314111', '221411', '431111', '111224', '111422', '121124', '121421', '141122', '141221', '112214',
  '112412', '122114', '122411', '142112', '142211', '241211', '221114', '413111', '241112', '134111',
  '111242', '121142', '121241', '114212', '124112', '124211', '411212', '421112', '421211', '212141',
  '214121', '412121', '111143', '111341', '131141', '114113', '114311', '411113', '411311', '113141',
  '114131', '311141', '411131', '211412', '211214', '211232', '2331112',
];

export interface Code128Encoded {
  normalizedValue: string;
  bars: number[];
  totalModules: number;
}

export function normalizeCode128Input(raw: string): string {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[^\x20-\x7E]/g, '');
  return cleaned || 'ITEM-001';
}

export function encodeCode128B(rawValue: string): Code128Encoded {
  const normalizedValue = normalizeCode128Input(rawValue);
  const START_B = 104;
  const STOP = 106;

  const codes: number[] = [START_B];
  let checksum = START_B;

  for (let i = 0; i < normalizedValue.length; i++) {
    const ascii = normalizedValue.charCodeAt(i);
    const val = Math.max(0, Math.min(94, ascii - 32));
    codes.push(val);
    checksum += val * (i + 1);
  }
  codes.push(checksum % 103);
  codes.push(STOP);

  const bars: number[] = [];
  let totalModules = 0;
  for (const code of codes) {
    const pat = CODE128_PATTERNS[code] || CODE128_PATTERNS[0];
    for (let j = 0; j < pat.length; j++) {
      const w = Number(pat[j]);
      bars.push(w);
      totalModules += w;
    }
  }

  return { normalizedValue, bars, totalModules };
}

export function drawCode128OnCanvas(
  ctx: CanvasRenderingContext2D,
  rawValue: string,
  x: number,
  y: number,
  width: number,
  height: number
): void {
  const { bars, totalModules } = encodeCode128B(rawValue);
  const quietModules = 8;
  const fullModules = totalModules + quietModules * 2;
  const moduleW = width / fullModules;

  ctx.save();
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(x, y, width, height);

  let cursor = x + quietModules * moduleW;
  ctx.fillStyle = '#0f172a';
  for (let i = 0; i < bars.length; i++) {
    const w = bars[i] * moduleW;
    if (i % 2 === 0) {
      // Slightly crisp integer/subpixel snapping avoids blurry bar edges
      ctx.fillRect(cursor, y, Math.max(1, w), height);
    }
    cursor += w;
  }
  ctx.restore();
}

export function getCode128SvgRects(rawValue: string): {
  viewBoxWidth: number;
  rects: Array<{ x: number; w: number }>;
  normalizedValue: string;
} {
  const { bars, totalModules, normalizedValue } = encodeCode128B(rawValue);
  const quiet = 6;
  const rects: Array<{ x: number; w: number }> = [];
  let cursor = quiet;
  for (let i = 0; i < bars.length; i++) {
    const w = bars[i];
    if (i % 2 === 0) {
      rects.push({ x: cursor, w });
    }
    cursor += w;
  }
  return {
    viewBoxWidth: totalModules + quiet * 2,
    rects,
    normalizedValue,
  };
}

// =========================================================================
// Pure Multi-Page A4 PDF Builder from High-DPI Canvas Elements
// Produces genuine PDF 1.4 Blob (A4: 595.28 x 841.89 pt) with Arabic RTL support
// =========================================================================

function dataUrlToUint8Array(dataUrl: string): Uint8Array {
  const base64 = dataUrl.split(',')[1] || '';
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function buildA4PdfBlobFromCanvases(canvases: HTMLCanvasElement[]): Blob {
  if (!canvases || canvases.length === 0) {
    throw new Error('No canvas pages provided for PDF export.');
  }

  const pageWidthPt = 595.28;
  const pageHeightPt = 841.89;
  const encoder = new TextEncoder();

  // Object layout:
  // 1: Catalog
  // 2: Pages
  // For each page i (0..N-1):
  //   pageObj = 3 + i*3
  //   contentObj = 4 + i*3
  //   imageObj = 5 + i*3
  const chunks: Uint8Array[] = [];
  const offsets: number[] = [0]; // 1-indexed object byte offsets
  let byteLength = 0;

  const pushStr = (s: string) => {
    const bytes = encoder.encode(s);
    chunks.push(bytes);
    byteLength += bytes.length;
  };
  const pushBytes = (b: Uint8Array) => {
    chunks.push(b);
    byteLength += b.length;
  };

  pushStr('%PDF-1.4\n%\xFF\xFF\xFF\xFF\n');

  const pageCount = canvases.length;
  const pageRefs: string[] = [];
  for (let i = 0; i < pageCount; i++) {
    pageRefs.push(`${3 + i * 3} 0 R`);
  }

  // Obj 1: Catalog
  offsets[1] = byteLength;
  pushStr('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

  // Obj 2: Pages
  offsets[2] = byteLength;
  pushStr(`2 0 obj\n<< /Type /Pages /Kids [ ${pageRefs.join(' ')} ] /Count ${pageCount} >>\nendobj\n`);

  for (let i = 0; i < pageCount; i++) {
    const canvas = canvases[i];
    const jpegUrl = canvas.toDataURL('image/jpeg', 0.94);
    const jpegBytes = dataUrlToUint8Array(jpegUrl);

    const pageObjId = 3 + i * 3;
    const contentObjId = 4 + i * 3;
    const imgObjId = 5 + i * 3;

    // Fit canvas cleanly into A4 page maintaining aspect ratio
    const scale = Math.min(pageWidthPt / canvas.width, pageHeightPt / canvas.height);
    const drawW = (canvas.width * scale).toFixed(2);
    const drawH = (canvas.height * scale).toFixed(2);
    const drawX = ((pageWidthPt - canvas.width * scale) / 2).toFixed(2);
    const drawY = (pageHeightPt - canvas.height * scale).toFixed(2);

    const contentStream = `q\n${drawW} 0 0 ${drawH} ${drawX} ${drawY} cm\n/Im0 Do\nQ\n`;
    const contentBytes = encoder.encode(contentStream);

    // Page object
    offsets[pageObjId] = byteLength;
    pushStr(
      `${pageObjId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidthPt} ${pageHeightPt}] /Resources << /XObject << /Im0 ${imgObjId} 0 R >> >> /Contents ${contentObjId} 0 R >>\nendobj\n`
    );

    // Content stream object
    offsets[contentObjId] = byteLength;
    pushStr(`${contentObjId} 0 obj\n<< /Length ${contentBytes.length} >>\nstream\n`);
    pushBytes(contentBytes);
    pushStr('\nendstream\nendobj\n');

    // Image XObject
    offsets[imgObjId] = byteLength;
    pushStr(
      `${imgObjId} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${canvas.width} /Height ${canvas.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpegBytes.length} >>\nstream\n`
    );
    pushBytes(jpegBytes);
    pushStr('\nendstream\nendobj\n');
  }

  const xrefOffset = byteLength;
  const totalObjects = 2 + pageCount * 3;
  pushStr(`xref\n0 ${totalObjects + 1}\n`);
  pushStr('0000000000 65535 f \n');
  for (let id = 1; id <= totalObjects; id++) {
    const offStr = String(offsets[id] || 0).padStart(10, '0');
    pushStr(`${offStr} 00000 n \n`);
  }
  pushStr(`trailer\n<< /Size ${totalObjects + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`);

  const blobParts: BlobPart[] = chunks.map((u8) => {
    const copy = new Uint8Array(u8.byteLength);
    copy.set(u8);
    return copy.buffer;
  });
  return new Blob(blobParts, { type: 'application/pdf' });
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  window.setTimeout(() => {
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, 1500);
}

export async function shareBlobFileIfSupported(
  blob: Blob,
  filename: string,
  title: string
): Promise<'shared' | 'downloaded'> {
  try {
    const file = new File([blob], filename, { type: blob.type });
    if (
      typeof navigator !== 'undefined' &&
      typeof navigator.share === 'function' &&
      typeof navigator.canShare === 'function' &&
      navigator.canShare({ files: [file] })
    ) {
      await navigator.share({ title, files: [file] });
      return 'shared';
    }
  } catch {
    // User cancelled or Web Share unavailable -> fallback to clean download
  }
  triggerBlobDownload(blob, filename);
  return 'downloaded';
}

export function triggerScopedPrint(pageRuleCss: string): void {
  const existing = document.getElementById('faseeh-dynamic-print-page');
  if (existing) existing.remove();
  const styleEl = document.createElement('style');
  styleEl.id = 'faseeh-dynamic-print-page';
  styleEl.textContent = `@media print { ${pageRuleCss} }`;
  document.head.appendChild(styleEl);

  const cleanup = () => {
    const el = document.getElementById('faseeh-dynamic-print-page');
    if (el) el.remove();
    window.removeEventListener('afterprint', cleanup);
  };
  window.addEventListener('afterprint', cleanup);
  window.setTimeout(() => window.print(), 60);
}
