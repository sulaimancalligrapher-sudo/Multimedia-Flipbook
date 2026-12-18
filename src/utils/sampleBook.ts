import { PDFDocument } from 'pdf-lib';
import type { FlipbookConfig } from '../types/flipbook';

const COVER_IMAGE_PATH = '/src/assets/images/book_cover_calligraphy_1797409055368.jpg';
const STROKE_IMAGE_PATH = '/src/assets/images/calligraphy_stroke_detail_1797409056215.jpg';

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function createPageCanvas(width = 900, height = 1260): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#FCFBF7';
  ctx.fillRect(0, 0, width, height);
  return [canvas, ctx];
}

function drawPageHeader(
  ctx: CanvasRenderingContext2D,
  pageNumber: number,
  chapterTitle: string,
  width = 900
) {
  ctx.save();
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(64, 92);
  ctx.lineTo(width - 64, 92);
  ctx.stroke();

  ctx.fillStyle = '#64748B';
  ctx.font = '600 20px "Cairo", sans-serif';
  ctx.textAlign = 'right';
  ctx.direction = 'rtl';
  ctx.fillText(chapterTitle, width - 64, 72);

  ctx.font = '500 20px "IBM Plex Mono", monospace';
  ctx.textAlign = 'left';
  ctx.direction = 'ltr';
  ctx.fillText(`0${pageNumber}`, 64, 72);
  ctx.restore();
}

function drawPageFooter(ctx: CanvasRenderingContext2D, pageNumber: number, width = 900, height = 1260) {
  ctx.save();
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(64, height - 76);
  ctx.lineTo(width - 64, height - 76);
  ctx.stroke();

  ctx.fillStyle = '#94A3B8';
  ctx.font = '500 18px "Cairo", sans-serif';
  ctx.textAlign = 'center';
  ctx.direction = 'rtl';
  ctx.fillText(`صفحة ${pageNumber} — كتاب أصول الخط العربي التفاعلي`, width / 2, height - 42);
  ctx.restore();
}

function drawWrappedArabicText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number
): number {
  const words = text.split(' ');
  let line = '';
  let currY = y;
  ctx.textAlign = 'right';
  ctx.direction = 'rtl';

  for (let i = 0; i < words.length; i++) {
    const testLine = line + words[i] + ' ';
    const metrics = ctx.measureText(testLine);
    if (metrics.width > maxWidth && i > 0) {
      ctx.fillText(line.trim(), x, currY);
      line = words[i] + ' ';
      currY += lineHeight;
    } else {
      line = testLine;
    }
  }
  if (line.trim()) {
    ctx.fillText(line.trim(), x, currY);
    currY += lineHeight;
  }
  return currY;
}

export async function generateSamplePdfBytes(): Promise<Uint8Array> {
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    await document.fonts.ready;
  }

  const [coverImg, strokeImg] = await Promise.all([
    loadImage(COVER_IMAGE_PATH),
    loadImage(STROKE_IMAGE_PATH),
  ]);

  const W = 900;
  const H = 1260;
  const pageDataUrls: string[] = [];

  // PAGE 1: Cover
  {
    const [canvas, ctx] = createPageCanvas(W, H);
    if (coverImg) {
      ctx.drawImage(coverImg, 0, 0, W, H);
      const grad = ctx.createLinearGradient(0, H * 0.65, 0, H);
      grad.addColorStop(0, 'rgba(15, 23, 42, 0)');
      grad.addColorStop(1, 'rgba(15, 23, 42, 0.88)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, H * 0.65, W, H * 0.35);

      ctx.fillStyle = '#F8FAFC';
      ctx.font = '700 34px "Cairo", sans-serif';
      ctx.textAlign = 'center';
      ctx.direction = 'rtl';
      ctx.fillText('النسخة التفاعلية التعليمية — نموذج تطبيقي', W / 2, H - 96);
      ctx.fillStyle = '#CBD5E1';
      ctx.font = '500 22px "Cairo", sans-serif';
      ctx.fillText('انقر لتقليب الصفحات ثم جرّب الضغط على الصور التفاعلية بالداخل', W / 2, H - 52);
    } else {
      ctx.fillStyle = '#1E293B';
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = '#F8FAFC';
      ctx.font = '700 54px "Amiri", serif';
      ctx.textAlign = 'center';
      ctx.direction = 'rtl';
      ctx.fillText('فن الخط العربي', W / 2, 420);
      ctx.font = '500 28px "Cairo", sans-serif';
      ctx.fillStyle = '#CBD5E1';
      ctx.fillText('الكتاب التعليمي التفاعلي — نموذج تجريبي', W / 2, 500);
    }
    pageDataUrls.push(canvas.toDataURL('image/jpeg', 0.9));
  }

  // PAGE 2: Lesson 1 — Qalam Preparation & 35° Angle
  {
    const [canvas, ctx] = createPageCanvas(W, H);
    drawPageHeader(ctx, 2, 'الدرس الأول: تهيئة القلم وزاوية القطّة', W);

    ctx.fillStyle = '#0F172A';
    ctx.font = '700 42px "Amiri", serif';
    ctx.textAlign = 'right';
    ctx.direction = 'rtl';
    ctx.fillText('أولاً: قطّة القلم وزاوية المسك الصحيحة', W - 64, 168);

    ctx.fillStyle = '#334155';
    ctx.font = '400 24px "Cairo", sans-serif';
    const nextY = drawWrappedArabicText(
      ctx,
      'تُعدّ زاوية قطّ سنّ القلم (بين ٣٠ إلى ٤٠ درجة) حجر الأساس في ضبط سُمك الحروف وتوازنها في خط النسخ. انقر على الرسم التوضيحي أدناه لتكبير التفاصيل وسماع الشرح الصوتي.',
      W - 64,
      225,
      W - 128,
      40
    );

    // Interactive diagram box (Hotspot sits around y: 29%..62%)
    const boxX = 72;
    const boxY = Math.max(nextY + 24, 370);
    const boxW = W - 144;
    const boxH = 420;

    drawRoundedRect(ctx, boxX, boxY, boxW, boxH, 16);
    ctx.fillStyle = '#F1F5F9';
    ctx.fill();
    ctx.strokeStyle = '#CBD5E1';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Draw clean bamboo Qalam illustration
    ctx.save();
    // Baseline & Angle grid
    ctx.strokeStyle = '#CBD5E1';
    ctx.setLineDash([8, 8]);
    ctx.beginPath();
    ctx.moveTo(boxX + 60, boxY + 290);
    ctx.lineTo(boxX + boxW - 60, boxY + 290);
    ctx.stroke();
    ctx.setLineDash([]);

    // Qalam shaft tilted
    ctx.translate(boxX + 370, boxY + 210);
    ctx.rotate(-0.48);
    ctx.fillStyle = '#D9A05B';
    drawRoundedRect(ctx, -120, -28, 360, 56, 8);
    ctx.fill();
    ctx.strokeStyle = '#92400E';
    ctx.lineWidth = 3;
    ctx.stroke();

    // Nib cut at ~35 deg
    ctx.fillStyle = '#78350F';
    ctx.beginPath();
    ctx.moveTo(-120, -28);
    ctx.lineTo(-210, 6);
    ctx.lineTo(-185, 28);
    ctx.lineTo(-120, 28);
    ctx.closePath();
    ctx.fill();

    // Slit in nib
    ctx.strokeStyle = '#FEF3C7';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(-195, 16);
    ctx.lineTo(-120, 0);
    ctx.stroke();
    ctx.restore();

    // Angle arc indicator
    ctx.save();
    ctx.strokeStyle = '#0284C7';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(boxX + 195, boxY + 290, 82, -0.62, 0);
    ctx.stroke();

    ctx.fillStyle = '#0284C7';
    ctx.font = '700 24px "IBM Plex Mono", monospace';
    ctx.textAlign = 'left';
    ctx.fillText('35°', boxX + 286, boxY + 266);

    ctx.fillStyle = '#0F172A';
    ctx.font = '700 22px "Cairo", sans-serif';
    ctx.textAlign = 'right';
    ctx.direction = 'rtl';
    ctx.fillText('زاوية القطّ المثالية لخط النسخ (٣٥ درجة)', boxX + boxW - 36, boxY + 56);
    ctx.fillStyle = '#475569';
    ctx.font = '500 18px "Cairo", sans-serif';
    ctx.fillText('عرض السَّن (القلم) يحدد قياس النقطة المعيارية', boxX + boxW - 36, boxY + 92);
    ctx.restore();

    // Lower callout note
    drawRoundedRect(ctx, 72, boxY + boxH + 34, W - 144, 240, 14);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#0F172A';
    ctx.font = '700 24px "Cairo", sans-serif';
    ctx.textAlign = 'right';
    ctx.direction = 'rtl';
    ctx.fillText('ملاحظات عملية قبل البدء بالكتابة:', W - 104, boxY + boxH + 86);

    ctx.fillStyle = '#475569';
    ctx.font = '400 21px "Cairo", sans-serif';
    ctx.fillText('١. اغمس سنّ القلم في المحبرة ببطء وتخلص من الحبر الزائد على حافة الليقة.', W - 104, boxY + boxH + 136);
    ctx.fillText('٢. حافظ على ثبات زاوية القلم أثناء النزول العمودي لرسم حرف الألف.', W - 104, boxY + boxH + 180);
    ctx.fillText('٣. استخدم ورقاً مصقولاً (مقهراً) لمنع تشرّب الحبر وظهور الشعيرات.', W - 104, boxY + boxH + 224);

    drawPageFooter(ctx, 2, W, H);
    pageDataUrls.push(canvas.toDataURL('image/jpeg', 0.9));
  }

  // PAGE 3: Macro Stroke Proportions (with generated photograph!)
  {
    const [canvas, ctx] = createPageCanvas(W, H);
    drawPageHeader(ctx, 3, 'الدرس الثاني: ميزان النقطة والضربة الأساسية', W);

    ctx.fillStyle = '#0F172A';
    ctx.font = '700 40px "Amiri", serif';
    ctx.textAlign = 'right';
    ctx.direction = 'rtl';
    ctx.fillText('تشريح الضربة القلمية وميزان النقاط', W - 64, 165);

    ctx.fillStyle = '#334155';
    ctx.font = '400 23px "Cairo", sans-serif';
    drawWrappedArabicText(
      ctx,
      'تُقاس أطوال الحروف في الخط العربي بمربع النقطة الناتجة عن ضغطة سنّ القلم نفسه. انقر على الصورة المقرّبة أدناه لمشاهدتها بالحجم الكامل مع الفيديو التطبيقي والتمرين.',
      W - 64,
      218,
      W - 128,
      38
    );

    const imgX = 72;
    const imgY = 340;
    const imgW = W - 144;
    const imgH = 540;

    if (strokeImg) {
      ctx.save();
      drawRoundedRect(ctx, imgX, imgY, imgW, imgH, 16);
      ctx.clip();
      ctx.drawImage(strokeImg, imgX, imgY, imgW, imgH);
      ctx.restore();

      drawRoundedRect(ctx, imgX, imgY, imgW, imgH, 16);
      ctx.strokeStyle = '#CBD5E1';
      ctx.lineWidth = 2;
      ctx.stroke();
    } else {
      drawRoundedRect(ctx, imgX, imgY, imgW, imgH, 16);
      ctx.fillStyle = '#F1F5F9';
      ctx.fill();
    }

    // Bottom comparison notes
    ctx.fillStyle = '#0F172A';
    ctx.font = '700 24px "Cairo", sans-serif';
    ctx.textAlign = 'right';
    ctx.direction = 'rtl';
    ctx.fillText('عناصر الضربة الثلاثة:', W - 64, 945);

    ctx.fillStyle = '#334155';
    ctx.font = '400 22px "Cairo", sans-serif';
    ctx.fillText('• التهيئة (Entry Taper): دخول مائل بزاوية القلم بمقدار ١.٥ نقطة.', W - 64, 995);
    ctx.fillText('• الجسد (Primary Stroke): نزول متزن بعرض سن القلم الكامل.', W - 64, 1040);
    ctx.fillText('• الفَرْك والختام (Exit Serif): استدارة رشيقة برفع طرف القلم الأيمن.', W - 64, 1085);

    drawPageFooter(ctx, 3, W, H);
    pageDataUrls.push(canvas.toDataURL('image/jpeg', 0.9));
  }

  // PAGE 4: Letter Alif & Ba Proportions
  {
    const [canvas, ctx] = createPageCanvas(W, H);
    drawPageHeader(ctx, 4, 'الدرس الثالث: رسم حرفَي الألف والباء', W);

    ctx.fillStyle = '#0F172A';
    ctx.font = '700 40px "Amiri", serif';
    ctx.textAlign = 'right';
    ctx.direction = 'rtl';
    ctx.fillText('النسب الهندسية لحرف الألف وحرف الباء', W - 64, 165);

    // Draw geometric proportion grid box
    const gx = 72;
    const gy = 220;
    const gw = W - 144;
    const gh = 560;
    drawRoundedRect(ctx, gx, gy, gw, gh, 16);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.strokeStyle = '#CBD5E1';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Grid lines
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 1;
    for (let y = gy + 70; y < gy + gh - 40; y += 56) {
      ctx.beginPath();
      ctx.moveTo(gx + 36, y);
      ctx.lineTo(gx + gw - 36, y);
      ctx.stroke();
    }

    // Baseline
    ctx.strokeStyle = '#DC2626';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(gx + 36, gy + 450);
    ctx.lineTo(gx + gw - 36, gy + 450);
    ctx.stroke();

    // Draw Alif on right
    ctx.fillStyle = '#0F172A';
    ctx.font = '700 280px "Amiri", serif';
    ctx.textAlign = 'center';
    ctx.fillText('ا', gx + gw - 180, gy + 445);

    // Draw 5 dots next to Alif
    ctx.fillStyle = '#0284C7';
    for (let d = 0; d < 5; d++) {
      ctx.save();
      ctx.translate(gx + gw - 270, gy + 210 + d * 52);
      ctx.rotate(Math.PI / 4);
      ctx.fillRect(-10, -10, 20, 20);
      ctx.restore();
    }

    // Draw Ba on left
    ctx.fillStyle = '#0F172A';
    ctx.font = '700 240px "Amiri", serif';
    ctx.fillText('ب', gx + 230, gy + 440);

    // Labels
    ctx.fillStyle = '#0284C7';
    ctx.font = '700 20px "Cairo", sans-serif';
    ctx.textAlign = 'center';
    ctx.direction = 'rtl';
    ctx.fillText('ارتفاع الألف = ٥ نقاط في خط النسخ', gx + gw - 210, gy + 515);
    ctx.fillText('اتساع الباء الداخلي = ٤ إلى ٥ نقاط', gx + 230, gy + 515);

    ctx.fillStyle = '#334155';
    ctx.font = '400 23px "Cairo", sans-serif';
    drawWrappedArabicText(
      ctx,
      'يُعدّ حرف الألف الميزان الذي تُقاس به بقية الحروف العمودية كاللام والكاف، بينما يرسّخ حرف الباء فهم الاستقرار على السطر والانسيابية الأفقية. اضغط على لوحة الميزان أعلاه لسماع التوجيه الصوتي ومشاهدة التطبيق العملي.',
      W - 64,
      850,
      W - 128,
      40
    );

    drawPageFooter(ctx, 4, W, H);
    pageDataUrls.push(canvas.toDataURL('image/jpeg', 0.9));
  }

  // PAGE 5: Common Mistakes Comparison
  {
    const [canvas, ctx] = createPageCanvas(W, H);
    drawPageHeader(ctx, 5, 'الدرس الرابع: تشخيص الأخطاء الشائعة وتصحيحها', W);

    ctx.fillStyle = '#0F172A';
    ctx.font = '700 40px "Amiri", serif';
    ctx.textAlign = 'right';
    ctx.direction = 'rtl';
    ctx.fillText('مقارنة الأداء: الصحيح مقابل الأخطاء الشائعة', W - 64, 165);

    // Two comparison cards
    const cardW = (W - 168) / 2;
    const cardY = 230;
    const cardH = 480;

    // Right card (Correct)
    drawRoundedRect(ctx, W - 64 - cardW, cardY, cardW, cardH, 16);
    ctx.fillStyle = '#ECFDF5';
    ctx.fill();
    ctx.strokeStyle = '#6EE7B7';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#047857';
    ctx.font = '700 24px "Cairo", sans-serif';
    ctx.textAlign = 'center';
    ctx.direction = 'rtl';
    ctx.fillText('الأداء السليم', W - 64 - cardW / 2, cardY + 52);

    ctx.fillStyle = '#0F172A';
    ctx.font = '700 180px "Amiri", serif';
    ctx.fillText('ن', W - 64 - cardW / 2, cardY + 260);
    ctx.font = '400 20px "Cairo", sans-serif';
    ctx.fillStyle = '#065F46';
    ctx.fillText('استدارة ناعمة وتوازن مع السطر', W - 64 - cardW / 2, cardY + 410);

    // Left card (Incorrect)
    drawRoundedRect(ctx, 64, cardY, cardW, cardH, 16);
    ctx.fillStyle = '#FEF2F2';
    ctx.fill();
    ctx.strokeStyle = '#FCA5A5';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#B91C1C';
    ctx.font = '700 24px "Cairo", sans-serif';
    ctx.fillText('خطأ شائع: انكسار القلم', 64 + cardW / 2, cardY + 52);

    ctx.fillStyle = '#0F172A';
    ctx.save();
    ctx.translate(64 + cardW / 2, cardY + 250);
    ctx.scale(1.25, 0.72);
    ctx.font = '700 180px "Amiri", serif';
    ctx.fillText('ن', 0, 0);
    ctx.restore();

    ctx.font = '400 20px "Cairo", sans-serif';
    ctx.fillStyle = '#991B1B';
    ctx.fillText('تغيّر مفاجئ في زاوية السنّ', 64 + cardW / 2, cardY + 410);

    ctx.fillStyle = '#334155';
    ctx.font = '400 23px "Cairo", sans-serif';
    drawWrappedArabicText(
      ctx,
      'اضغط على بطاقتَي المقارنة أعلاه لتكبير الفروق الدقيقة وسماع نصيحة المعلم حول كيفية تفادي ارتجاف اليد عند رسم الكاسات.',
      W - 64,
      780,
      W - 128,
      40
    );

    drawPageFooter(ctx, 5, W, H);
    pageDataUrls.push(canvas.toDataURL('image/jpeg', 0.9));
  }

  // PAGE 6: Practice & Integration with spoke-2
  {
    const [canvas, ctx] = createPageCanvas(W, H);
    drawPageHeader(ctx, 6, 'التطبيق العملي والربط مع منصة spoke-2', W);

    ctx.fillStyle = '#0F172A';
    ctx.font = '700 42px "Amiri", serif';
    ctx.textAlign = 'right';
    ctx.direction = 'rtl';
    ctx.fillText('الخطوة التالية: التطبيق العملي المباشر', W - 64, 175);

    ctx.fillStyle = '#334155';
    ctx.font = '400 24px "Cairo", sans-serif';
    drawWrappedArabicText(
      ctx,
      'بعد استيعاب القواعد النظرية ومشاهدة الفيديوهات التوضيحية في الصفحات السابقة، يمكن للطالب الانتقال بنقرة واحدة إلى التمرين التفاعلي داخل منصة spoke-2 لتطبيق الحرف على السبورة الذكية وتصحيح مسار اليد.',
      W - 64,
      245,
      W - 128,
      42
    );

    // Interactive CTA card area on page
    const ctaX = 92;
    const ctaY = 470;
    const ctaW = W - 184;
    const ctaH = 340;
    drawRoundedRect(ctx, ctaX, ctaY, ctaW, ctaH, 20);
    ctx.fillStyle = '#0F172A';
    ctx.fill();

    ctx.fillStyle = '#38BDF8';
    ctx.font = '600 22px "Cairo", sans-serif';
    ctx.textAlign = 'center';
    ctx.direction = 'rtl';
    ctx.fillText('منطقة الربط مع تمارين المنصة التعليمية', W / 2, ctaY + 86);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 36px "Amiri", serif';
    ctx.fillText('تمرين كتابة الألف والباء — المستوى التمهيدي', W / 2, ctaY + 158);

    drawRoundedRect(ctx, W / 2 - 170, ctaY + 210, 340, 74, 12);
    ctx.fillStyle = '#0284C7';
    ctx.fill();

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 24px "Cairo", sans-serif';
    ctx.fillText('ابدأ التمرين التفاعلي الآن', W / 2, ctaY + 256);

    drawPageFooter(ctx, 6, W, H);
    pageDataUrls.push(canvas.toDataURL('image/jpeg', 0.9));
  }

  // Pack all 6 canvases into a real PDF document using pdf-lib
  const pdfDoc = await PDFDocument.create();
  for (const dataUrl of pageDataUrls) {
    const base64 = dataUrl.split(',')[1];
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    const jpg = await pdfDoc.embedJpg(bytes);
    const page = pdfDoc.addPage([W, H]);
    page.drawImage(jpg, { x: 0, y: 0, width: W, height: H });
  }

  return pdfDoc.save();
}

/**
 * Generates a gentle, warm harmonic WAV Blob URL locally so sample audio hotspots
 * always play real, crisp audio without external network failures.
 */
export function createSampleAudioBlobUrl(variant: 'warm' | 'cadence' = 'warm'): string {
  const sampleRate = 22050;
  const durationSec = 2.6;
  const numSamples = Math.floor(sampleRate * durationSec);
  const buffer = new ArrayBuffer(44 + numSamples * 2);
  const view = new DataView(buffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + numSamples * 2, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, numSamples * 2, true);

  const freqs = variant === 'warm' ? [293.66, 369.99, 440, 587.33] : [329.63, 392.0, 493.88, 659.25];
  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    const noteIdx = Math.min(freqs.length - 1, Math.floor(t / 0.6));
    const localT = t - noteIdx * 0.6;
    const env = Math.exp(-localT * 3.2) * (localT < 0.02 ? localT / 0.02 : 1);
    const f = freqs[noteIdx];
    const sample = (Math.sin(2 * Math.PI * f * t) * 0.55 + Math.sin(2 * Math.PI * f * 1.5 * t) * 0.15) * env;
    const clamped = Math.max(-1, Math.min(1, sample));
    view.setInt16(44 + i * 2, clamped * 32767, true);
  }

  const blob = new Blob([buffer], { type: 'audio/wav' });
  return URL.createObjectURL(blob);
}

export function buildSampleBookConfig(sampleAudioWarm: string, sampleAudioCadence: string): FlipbookConfig {
  return {
    id: 'sample-arabic-calligraphy-book',
    title: 'أصول الخط العربي التفاعلي',
    subtitle: 'نموذج تطبيقي تفاعلي (PDF + وسائط متعددة + تمارين)',
    author: 'منصة تعليم الخط العربي',
    direction: 'rtl',
    pdfSourceType: 'sample',
    pdfFileName: 'arabic-calligraphy-sample.pdf',
    updatedAt: new Date().toISOString(),
    hotspots: [
      {
        id: 'hs-p2-qalam',
        pageNumber: 2,
        x: 8,
        y: 29,
        width: 84,
        height: 34,
        title: 'تهيئة سنّ القلم بزاوية ٣٥ درجة',
        badgeLabel: 'شرح + صوت + تكبير',
        kind: 'rich',
        indicatorStyle: 'badge',
        description:
          'تحديد زاوية قطّ القلم بدقة هو العامل الأهم للحصول على حدّ واضح في بدايات الحروف ونهاياتها. يمكنك استعراض الصورة المقربة للضربة القلمية أو الاستماع للتوجيه الصوتي.',
        images: [
          {
            url: STROKE_IMAGE_PATH,
            caption: 'أثر زاوية ٣٥ درجة في تكوين النقطة المعيارية والضربة الأولى',
          },
        ],
        audioUrl: sampleAudioWarm,
      },
      {
        id: 'hs-p3-macro',
        pageNumber: 3,
        x: 8,
        y: 27,
        width: 84,
        height: 43,
        title: 'تشريح الضربة القلمية وميزان النقاط',
        badgeLabel: 'تكبير + فيديو + تمرين',
        kind: 'rich',
        indicatorStyle: 'badge',
        description:
          'انقر بين علامات القياس لملاحظة التهيئة (1.5 نقطة) وعرض الضغط (3 نقاط) والختام (4.5 نقطة). هذا النموذج يوضح كيف تتحول صورة الكتاب الثابتة إلى بطاقة تعليمية متكاملة.',
        images: [
          {
            url: STROKE_IMAGE_PATH,
            caption: 'صورة مقربة لميزان النقاط وزاوية السنّ ٤٥°',
          },
          {
            url: COVER_IMAGE_PATH,
            caption: 'مرجع التشكيل الكلي في الصفحة الافتتاحية',
          },
        ],
        audioUrl: sampleAudioCadence,
        exercise: {
          label: 'انتقل إلى تمرين الضربة القلمية في spoke-2',
          exerciseType: 'arWriting',
          lessonId: 'lesson-stroke-01',
        },
      },
      {
        id: 'hs-p4-alif-ba',
        pageNumber: 4,
        x: 8,
        y: 17,
        width: 84,
        height: 45,
        title: 'ميزان الألف (٥ نقاط) واستقرار الباء',
        badgeLabel: 'شاهد الشرح الصوتي',
        kind: 'audio',
        indicatorStyle: 'badge',
        description:
          'عند كتابة الألف، يبدأ القلم بترويسة لطيفة ثم ينزل عمودياً بميل طفيف نحو اليسار بمقدار نصف نقطة عند القاعدة.',
        audioUrl: sampleAudioWarm,
        images: [
          {
            url: STROKE_IMAGE_PATH,
            caption: 'تفصيل بداية الألف وحركة الختام',
          },
        ],
        exercise: {
          label: 'تطبيق حرفي الألف والباء في spoke-2',
          exerciseType: 'arWriting',
          lessonId: 'lesson-alif-ba',
        },
      },
      {
        id: 'hs-p5-mistakes',
        pageNumber: 5,
        x: 7,
        y: 18,
        width: 86,
        height: 39,
        title: 'مقارنة: كيف تتجنب انكسار الكاسة؟',
        badgeLabel: 'مقارنة + نصيحة صوتية',
        kind: 'image',
        indicatorStyle: 'badge',
        description:
          'انكسار قوس النون يحدث غالباً بسبب تدوير المعصم بسرعة أو تغيير زاوية مسك القلم أثناء الصعود النهائي.',
        images: [
          {
            url: STROKE_IMAGE_PATH,
            caption: 'زاوية السن الصحيحة تحافظ على نعومة الاستدارة',
          },
        ],
        audioUrl: sampleAudioCadence,
      },
      {
        id: 'hs-p6-exercise',
        pageNumber: 6,
        x: 10,
        y: 37,
        width: 80,
        height: 27,
        title: 'التطبيق العملي المباشر في منصة spoke-2',
        badgeLabel: 'فتح التمرين التفاعلي',
        kind: 'exercise',
        indicatorStyle: 'subtle',
        description:
          'هذه النقطة تمثل الزر الختامي الذي ينقل المشترك من قراءة الكتاب إلى شاشة التمرين التفاعلي داخل منصتك (WritingArena / DictationArena) بعد الدمج.',
        exercise: {
          label: 'ابدأ تمرين الألف والباء في spoke-2',
          exerciseType: 'arWriting',
          lessonId: 'lesson-01-practice',
        },
      },
    ],
  };
}
