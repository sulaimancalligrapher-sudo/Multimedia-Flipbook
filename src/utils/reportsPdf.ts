import { PDFDocument } from 'pdf-lib';
import QRCode from 'qrcode';
import type {
  CatchHistoryItem,
  DictationHistoryItem,
  MatchingHistoryItem,
  PronunciationHistoryItem,
  SubscriberRegistrant,
  VideoStudentSubmissionRow,
  WritingHistoryItem,
} from '../types/flipbook';

export type CertificateTheme = 'emerald' | 'royal' | 'gold';

export interface CertificateConfig {
  institutionName: string;
  certificateTitle: string;
  subtitle: string;
  bodyTemplate: string;
  signerName: string;
  signerRole: string;
  logoUrl: string;
  theme: CertificateTheme;
  minScoreForCert: number;
  showQr: boolean;
  showModulesBreakdown: boolean;
  showDate: boolean;
}

const CERT_CONFIG_KEY = 'flipbook_certificate_config_v1';

export const DEFAULT_CERTIFICATE_CONFIG: CertificateConfig = {
  institutionName: 'منصة الكتب والتمارين التفاعلية',
  certificateTitle: 'شهادة إتمام وإنجاز',
  subtitle: 'تقديراً للجهد المتميز والالتزام بالأنشطة التعليمية',
  bodyTemplate: 'تشهد الإدارة بأن المتعلّم/ـة {name} قد أتمّ/ت متطلبات البرنامج ({program}) بنجاح بمعدل عام {score}%',
  signerName: 'إدارة البرنامج التعليمي',
  signerRole: 'الاعتماد والإشراف',
  logoUrl: '',
  theme: 'emerald',
  minScoreForCert: 60,
  showQr: true,
  showModulesBreakdown: true,
  showDate: true,
};

export function loadCertificateConfig(defaultTitle?: string): CertificateConfig {
  try {
    const raw = localStorage.getItem(CERT_CONFIG_KEY);
    if (!raw) {
      return {
        ...DEFAULT_CERTIFICATE_CONFIG,
        institutionName: defaultTitle?.trim() || DEFAULT_CERTIFICATE_CONFIG.institutionName,
      };
    }
    const parsed = JSON.parse(raw) as Partial<CertificateConfig>;
    return {
      ...DEFAULT_CERTIFICATE_CONFIG,
      ...parsed,
      institutionName:
        parsed.institutionName?.trim() ||
        defaultTitle?.trim() ||
        DEFAULT_CERTIFICATE_CONFIG.institutionName,
      minScoreForCert: Math.max(0, Math.min(100, Number(parsed.minScoreForCert ?? 60))),
    };
  } catch {
    return { ...DEFAULT_CERTIFICATE_CONFIG };
  }
}

export function saveCertificateConfig(cfg: CertificateConfig): void {
  try {
    localStorage.setItem(CERT_CONFIG_KEY, JSON.stringify(cfg));
  } catch {
    // ignore storage quota errors
  }
}

export type ModuleKey =
  | 'video'
  | 'matching'
  | 'dictation'
  | 'pronunciation'
  | 'catch'
  | 'writing';

export interface ModuleReportItem {
  label: string;
  detail: string;
  score: number;
  status: string;
  updatedAt?: string;
}

export interface ModuleReportSummary {
  key: ModuleKey;
  title: string;
  count: number;
  avgScore: number;
  items: ModuleReportItem[];
}

export interface StudentUnifiedReport {
  studentId: string;
  studentName: string;
  programId: string;
  classroomId: string;
  status: string;
  email?: string;
  photoUrl?: string;
  handwrittenNameUrl?: string;
  preferredLang: 'ar' | 'th' | 'en';
  totalActivities: number;
  overallScore: number;
  gradeLabel: string;
  lastActivityAt: string;
  verificationCode: string;
  modules: Record<ModuleKey, ModuleReportSummary>;
}

export const MODULE_TITLES: Record<ModuleKey, string> = {
  video: 'الفيديو التفاعلي',
  matching: 'مطابقة الكلمات',
  dictation: 'الإملاء والترتيب',
  pronunciation: 'النطق والمفردات',
  catch: 'تحدي الصيد',
  writing: 'الكتابة AR',
};

function normKey(v?: string): string {
  return String(v || '').trim().toLowerCase();
}

function avg(nums: number[]): number {
  if (nums.length === 0) return 0;
  return Math.round(nums.reduce((a, b) => a + b, 0) / nums.length);
}

export function getGradeLabel(score: number): string {
  if (score >= 90) return 'ممتاز';
  if (score >= 80) return 'جيد جداً';
  if (score >= 70) return 'جيد';
  if (score >= 60) return 'مقبول';
  if (score > 0) return 'يحتاج تحسين';
  return '—';
}

function makeVerificationCode(studentId: string, score: number): string {
  const clean = (studentId || 'STD').replace(/[^a-zA-Z0-9]/g, '').slice(-6).toUpperCase() || 'STD';
  const sum = Array.from(`${studentId}:${score}`).reduce((acc, ch) => (acc * 31 + ch.charCodeAt(0)) % 9999, 137);
  return `CERT-${clean}-${String(sum).padStart(4, '0')}`;
}

export function buildUnifiedStudentReports(params: {
  registrants: SubscriberRegistrant[];
  videoSubmissions: VideoStudentSubmissionRow[];
  matchingHistory: MatchingHistoryItem[];
  dictationHistory: DictationHistoryItem[];
  pronunciationHistory: PronunciationHistoryItem[];
  catchHistory: CatchHistoryItem[];
  writingHistory: WritingHistoryItem[];
}): StudentUnifiedReport[] {
  const map = new Map<string, StudentUnifiedReport>();

  const makeEmptyModules = (): Record<ModuleKey, ModuleReportSummary> => ({
    video: { key: 'video', title: MODULE_TITLES.video, count: 0, avgScore: 0, items: [] },
    matching: { key: 'matching', title: MODULE_TITLES.matching, count: 0, avgScore: 0, items: [] },
    dictation: { key: 'dictation', title: MODULE_TITLES.dictation, count: 0, avgScore: 0, items: [] },
    pronunciation: { key: 'pronunciation', title: MODULE_TITLES.pronunciation, count: 0, avgScore: 0, items: [] },
    catch: { key: 'catch', title: MODULE_TITLES.catch, count: 0, avgScore: 0, items: [] },
    writing: { key: 'writing', title: MODULE_TITLES.writing, count: 0, avgScore: 0, items: [] },
  });

  const ensureStudent = (studentId: string, studentName: string): StudentUnifiedReport => {
    const idKey = normKey(studentId) || normKey(studentName) || 'unknown';
    const existing = map.get(idKey);
    if (existing) return existing;
    const created: StudentUnifiedReport = {
      studentId: studentId || studentName,
      studentName: studentName || studentId || 'مشترك',
      programId: '',
      classroomId: '',
      status: 'مفعّل',
      preferredLang: 'ar',
      totalActivities: 0,
      overallScore: 0,
      gradeLabel: '—',
      lastActivityAt: '',
      verificationCode: '',
      modules: makeEmptyModules(),
    };
    map.set(idKey, created);
    return created;
  };

  const trackDate = (rep: StudentUnifiedReport, rawDate?: string) => {
    if (!rawDate) return;
    if (!rep.lastActivityAt || rawDate > rep.lastActivityAt) {
      rep.lastActivityAt = rawDate;
    }
  };

  for (const r of params.registrants) {
    const rep = ensureStudent(r.id, r.name);
    rep.studentId = r.id;
    rep.studentName = r.name || r.id;
    rep.programId = r.programId || '';
    rep.classroomId = r.classroomId || '';
    rep.status = r.status || 'مفعّل';
    rep.email = r.email;
    rep.photoUrl = r.photoUrl;
    rep.handwrittenNameUrl = r.handwrittenNameUrl;
    rep.preferredLang = r.preferredLang || 'ar';
  }

  for (const v of params.videoSubmissions) {
    const rep = ensureStudent(v.studentId, v.studentName);
    const score = Math.max(0, Math.min(100, Number(v.videoScore ?? v.explainAudioScore ?? 0)));
    rep.modules.video.items.push({
      label: v.title || v.topic || v.lessonId,
      detail: v.topic || '',
      score,
      status: v.completed || 'مسجّل',
      updatedAt: v.updatedAt,
    });
    trackDate(rep, v.updatedAt);
  }

  for (const m of params.matchingHistory) {
    const rep = ensureStudent(m.studentId, m.studentName);
    const score = Math.max(0, Math.min(100, Number(m.percentage) || 0));
    rep.modules.matching.items.push({
      label: `${m.subjectName} — تمرين #${m.exerciseNumber}`,
      detail: m.formulaString || '',
      score,
      status: m.completionStatus || 'مكتمل',
      updatedAt: m.updatedAt,
    });
    trackDate(rep, m.updatedAt);
  }

  for (const d of params.dictationHistory) {
    const rep = ensureStudent(d.studentId, d.studentName);
    const score = Math.max(0, Math.min(100, Number(d.percentage) || 0));
    rep.modules.dictation.items.push({
      label: `${d.subjectName} — تمرين #${d.exerciseNumber}`,
      detail: d.formulaString || d.studentAnswer || '',
      score,
      status: d.completionStatus || 'مكتمل',
      updatedAt: d.updatedAt,
    });
    trackDate(rep, d.updatedAt);
  }

  for (const p of params.pronunciationHistory) {
    const rep = ensureStudent(p.studentId, p.studentName);
    const score = Math.max(0, Math.min(100, Number(p.selfScore) || 0));
    rep.modules.pronunciation.items.push({
      label: `${p.subjectName} — بطاقة #${p.cardNumber} (${p.word})`,
      detail: p.grade || p.spokenText || '',
      score,
      status: p.status || 'مكتمل',
      updatedAt: p.updatedAt,
    });
    trackDate(rep, p.updatedAt);
  }

  for (const c of params.catchHistory) {
    const rep = ensureStudent(c.studentId, c.studentName);
    const score = Math.max(0, Math.min(100, Number(c.percentage) || 0));
    rep.modules.catch.items.push({
      label: `${c.subjectName} — تمرين #${c.exerciseNumber}`,
      detail: c.formulaString || c.studentAnswer || '',
      score,
      status: c.completionStatus || 'مكتمل',
      updatedAt: c.updatedAt,
    });
    trackDate(rep, c.updatedAt);
  }

  for (const w of params.writingHistory) {
    const rep = ensureStudent(w.studentId, w.studentName);
    const score = Math.max(0, Math.min(100, Number(w.score) || 0));
    rep.modules.writing.items.push({
      label: `${w.subjectName} — درس #${w.lessonNumber}`,
      detail: w.details || w.text || '',
      score,
      status: w.status || 'مكتمل',
      updatedAt: w.updatedAt,
    });
    trackDate(rep, w.updatedAt);
  }

  const list = Array.from(map.values()).map((rep) => {
    const activeScores: number[] = [];
    let totalCount = 0;
    (Object.keys(rep.modules) as ModuleKey[]).forEach((k) => {
      const m = rep.modules[k];
      m.count = m.items.length;
      m.avgScore = avg(m.items.map((x) => x.score));
      totalCount += m.count;
      if (m.count > 0) activeScores.push(m.avgScore);
    });
    rep.totalActivities = totalCount;
    rep.overallScore = avg(activeScores);
    rep.gradeLabel = totalCount > 0 ? getGradeLabel(rep.overallScore) : '—';
    rep.verificationCode = makeVerificationCode(rep.studentId, rep.overallScore);
    return rep;
  });

  return list.sort((a, b) => b.overallScore - a.overallScore || b.totalActivities - a.totalActivities);
}

const THEME_PALETTES: Record<
  CertificateTheme,
  { primary: string; secondary: string; accent: string; bg: string; border: string; badgeBg: string }
> = {
  emerald: {
    primary: '#065f46',
    secondary: '#047857',
    accent: '#d97706',
    bg: '#f0fdf4',
    border: '#065f46',
    badgeBg: '#d1fae5',
  },
  royal: {
    primary: '#1e3a8a',
    secondary: '#1d4ed8',
    accent: '#ca8a04',
    bg: '#eff6ff',
    border: '#1e3a8a',
    badgeBg: '#dbeafe',
  },
  gold: {
    primary: '#78350f',
    secondary: '#92400e',
    accent: '#b45309',
    bg: '#fffbeb',
    border: '#92400e',
    badgeBg: '#fef3c7',
  },
};

export function formatArabicToday(): string {
  try {
    return new Intl.DateTimeFormat('ar-SA', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

export function interpolateCertBody(template: string, rep: StudentUnifiedReport, dateStr: string): string {
  return template
    .replace(/\{name\}/g, rep.studentName)
    .replace(/\{id\}/g, rep.studentId)
    .replace(/\{score\}/g, String(rep.overallScore))
    .replace(/\{grade\}/g, rep.gradeLabel)
    .replace(/\{program\}/g, rep.programId || 'البرنامج التفاعلي')
    .replace(/\{date\}/g, dateStr);
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = '';
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = w;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  return lines;
}

async function loadImageSafe(url?: string): Promise<HTMLImageElement | null> {
  if (!url?.trim()) return null;
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url.trim();
  });
}

async function renderCertificateCanvas(
  rep: StudentUnifiedReport,
  cfg: CertificateConfig
): Promise<HTMLCanvasElement> {
  const W = 1684; // A4 landscape @ ~144dpi crisp output
  const H = 1190;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');

  const pal = THEME_PALETTES[cfg.theme] || THEME_PALETTES.emerald;
  const dateStr = formatArabicToday();

  // Wait for custom web fonts if available
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    await document.fonts.ready.catch(() => {});
  }

  ctx.direction = 'rtl';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // Background gradient
  const bgGrad = ctx.createLinearGradient(0, 0, W, H);
  bgGrad.addColorStop(0, '#ffffff');
  bgGrad.addColorStop(1, pal.bg);
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, W, H);

  // Outer decorative double frame
  ctx.strokeStyle = pal.border;
  ctx.lineWidth = 14;
  ctx.strokeRect(36, 36, W - 72, H - 72);
  ctx.strokeStyle = pal.accent;
  ctx.lineWidth = 4;
  ctx.strokeRect(58, 58, W - 116, H - 116);

  // Corner accents
  const corners = [
    [66, 66],
    [W - 66, 66],
    [66, H - 66],
    [W - 66, H - 66],
  ];
  ctx.fillStyle = pal.accent;
  for (const [cx, cy] of corners) {
    ctx.beginPath();
    ctx.arc(cx, cy, 10, 0, Math.PI * 2);
    ctx.fill();
  }

  // Optional logo at top
  let topY = 140;
  const logoImg = await loadImageSafe(cfg.logoUrl);
  if (logoImg) {
    const ratio = Math.min(110 / logoImg.width, 110 / logoImg.height);
    const lw = logoImg.width * ratio;
    const lh = logoImg.height * ratio;
    ctx.drawImage(logoImg, (W - lw) / 2, 85, lw, lh);
    topY = 230;
  }

  // Institution Name
  ctx.fillStyle = pal.primary;
  ctx.font = 'bold 34px "Cairo", "Tajawal", "Segoe UI", Arial, sans-serif';
  ctx.fillText(cfg.institutionName, W / 2, topY);

  // Certificate Title
  ctx.fillStyle = pal.accent;
  ctx.font = 'bold 74px "Amiri", "Cairo", "Segoe UI", Arial, sans-serif';
  ctx.fillText(cfg.certificateTitle, W / 2, topY + 95);

  // Decorative divider
  ctx.strokeStyle = pal.accent;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(W / 2 - 220, topY + 150);
  ctx.lineTo(W / 2 + 220, topY + 150);
  ctx.stroke();

  // Subtitle
  ctx.fillStyle = '#475569';
  ctx.font = '600 28px "Cairo", "Segoe UI", Arial, sans-serif';
  ctx.fillText(cfg.subtitle, W / 2, topY + 195);

  // Student Name highlight box
  const nameY = topY + 295;
  ctx.fillStyle = pal.primary;
  ctx.font = 'bold 62px "Cairo", "Amiri", "Segoe UI", Arial, sans-serif';
  ctx.fillText(rep.studentName, W / 2, nameY);

  ctx.strokeStyle = pal.border;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(W / 2 - 300, nameY + 46);
  ctx.lineTo(W / 2 + 300, nameY + 46);
  ctx.stroke();

  // Body Text
  ctx.fillStyle = '#1e293b';
  ctx.font = '600 30px "Cairo", "Segoe UI", Arial, sans-serif';
  const body = interpolateCertBody(cfg.bodyTemplate, rep, dateStr);
  const bodyLines = wrapCanvasText(ctx, body, W - 320);
  let curY = nameY + 105;
  for (const ln of bodyLines.slice(0, 3)) {
    ctx.fillText(ln, W / 2, curY);
    curY += 46;
  }

  // Score & Grade badge
  const badgeY = curY + 28;
  ctx.fillStyle = pal.badgeBg;
  ctx.strokeStyle = pal.secondary;
  ctx.lineWidth = 2;
  const bw = 460;
  const bh = 74;
  ctx.beginPath();
  ctx.roundRect((W - bw) / 2, badgeY - bh / 2, bw, bh, 20);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = pal.primary;
  ctx.font = 'bold 32px "Cairo", "Segoe UI", Arial, sans-serif';
  ctx.fillText(`المعدل العام: ${rep.overallScore}%  •  التقدير: ${rep.gradeLabel}`, W / 2, badgeY);

  // Optional module breakdown pills
  if (cfg.showModulesBreakdown) {
    const activeMods = (Object.values(rep.modules) as ModuleReportSummary[]).filter((m) => m.count > 0);
    if (activeMods.length > 0) {
      const modY = badgeY + 76;
      const gap = 18;
      const pillW = 215;
      const totalW = activeMods.length * pillW + (activeMods.length - 1) * gap;
      let startX = (W - totalW) / 2;
      ctx.font = 'bold 21px "Cairo", "Segoe UI", Arial, sans-serif';
      for (const m of activeMods) {
        ctx.fillStyle = '#ffffff';
        ctx.strokeStyle = '#cbd5e1';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.roundRect(startX, modY - 26, pillW, 52, 12);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#0f172a';
        ctx.fillText(`${m.title}: ${m.avgScore}%`, startX + pillW / 2, modY);
        startX += pillW + gap;
      }
    }
  }

  // Footer: Date (right), Signer (left), QR (center)
  const footY = H - 155;
  ctx.textAlign = 'center';

  if (cfg.showDate) {
    ctx.fillStyle = '#475569';
    ctx.font = '600 22px "Cairo", "Segoe UI", Arial, sans-serif';
    ctx.fillText('تاريخ الإصدار', W - 290, footY - 22);
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 26px "Cairo", "Segoe UI", Arial, sans-serif';
    ctx.fillText(dateStr, W - 290, footY + 18);
  }

  ctx.fillStyle = '#475569';
  ctx.font = '600 22px "Cairo", "Segoe UI", Arial, sans-serif';
  ctx.fillText(cfg.signerRole, 290, footY - 22);
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 26px "Cairo", "Segoe UI", Arial, sans-serif';
  ctx.fillText(cfg.signerName, 290, footY + 18);
  ctx.strokeStyle = pal.border;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(150, footY + 46);
  ctx.lineTo(430, footY + 46);
  ctx.stroke();

  if (cfg.showQr) {
    try {
      const qrData = `${rep.verificationCode} | ${rep.studentName} | ${rep.overallScore}%`;
      const qrUrl = await QRCode.toDataURL(qrData, { margin: 1, width: 140 });
      const qrImg = await loadImageSafe(qrUrl);
      if (qrImg) {
        ctx.drawImage(qrImg, W / 2 - 58, footY - 58, 116, 116);
      }
      ctx.fillStyle = '#64748b';
      ctx.font = 'bold 16px monospace';
      ctx.fillText(rep.verificationCode, W / 2, footY + 72);
    } catch {
      // ignore qr error
    }
  }

  return canvas;
}

function renderReportCanvasPages(
  rep: StudentUnifiedReport,
  cfg: CertificateConfig
): HTMLCanvasElement[] {
  const W = 1240; // A4 portrait @ ~150dpi
  const H = 1754;
  const pal = THEME_PALETTES[cfg.theme] || THEME_PALETTES.emerald;
  const dateStr = formatArabicToday();

  const pages: HTMLCanvasElement[] = [];
  let canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  let ctx = canvas.getContext('2d')!;
  pages.push(canvas);

  const initPage = (c: CanvasRenderingContext2D, pageNum: number) => {
    c.direction = 'rtl';
    c.textBaseline = 'middle';
    c.fillStyle = '#ffffff';
    c.fillRect(0, 0, W, H);
    c.fillStyle = pal.primary;
    c.fillRect(0, 0, W, 16);
    c.fillStyle = '#94a3b8';
    c.font = '600 18px "Cairo", "Segoe UI", Arial, sans-serif';
    c.textAlign = 'center';
    c.fillText(`${cfg.institutionName}  •  صفحة ${pageNum}`, W / 2, H - 36);
  };

  initPage(ctx, 1);

  // Header
  ctx.textAlign = 'right';
  ctx.fillStyle = pal.primary;
  ctx.font = 'bold 34px "Cairo", "Segoe UI", Arial, sans-serif';
  ctx.fillText('تقرير إنجاز المشترك الشامل', W - 70, 82);
  ctx.fillStyle = '#475569';
  ctx.font = '600 22px "Cairo", "Segoe UI", Arial, sans-serif';
  ctx.fillText(cfg.institutionName, W - 70, 122);

  ctx.textAlign = 'left';
  ctx.fillStyle = '#64748b';
  ctx.font = '600 20px "Cairo", "Segoe UI", Arial, sans-serif';
  ctx.fillText(`التاريخ: ${dateStr}`, 70, 82);
  ctx.fillText(`الرمز: ${rep.verificationCode}`, 70, 122);

  // Student summary card
  ctx.fillStyle = pal.bg;
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(70, 160, W - 140, 130, 18);
  ctx.fill();
  ctx.stroke();

  ctx.textAlign = 'right';
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 30px "Cairo", "Segoe UI", Arial, sans-serif';
  ctx.fillText(rep.studentName, W - 105, 206);
  ctx.fillStyle = '#475569';
  ctx.font = '600 21px "Cairo", "Segoe UI", Arial, sans-serif';
  ctx.fillText(`المعرّف: ${rep.studentId}   •   إجمالي الأنشطة: ${rep.totalActivities}`, W - 105, 250);

  ctx.textAlign = 'left';
  ctx.fillStyle = pal.primary;
  ctx.font = 'bold 42px "Cairo", "Segoe UI", Arial, sans-serif';
  ctx.fillText(`${rep.overallScore}%`, 110, 206);
  ctx.fillStyle = pal.accent;
  ctx.font = 'bold 22px "Cairo", "Segoe UI", Arial, sans-serif';
  ctx.fillText(`التقدير: ${rep.gradeLabel}`, 110, 250);

  // Module summary grid
  let y = 335;
  const mods = Object.values(rep.modules) as ModuleReportSummary[];
  const cardW = (W - 140 - 40) / 3;
  const cardH = 92;
  mods.forEach((m, idx) => {
    const col = idx % 3;
    const row = Math.floor(idx / 3);
    const x = W - 70 - cardW - col * (cardW + 20);
    const cy = y + row * (cardH + 16);
    ctx.fillStyle = '#f8fafc';
    ctx.strokeStyle = m.count > 0 ? pal.secondary : '#e2e8f0';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(x, cy, cardW, cardH, 14);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = 'right';
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 21px "Cairo", "Segoe UI", Arial, sans-serif';
    ctx.fillText(m.title, x + cardW - 18, cy + 30);
    ctx.fillStyle = '#64748b';
    ctx.font = '600 18px "Cairo", "Segoe UI", Arial, sans-serif';
    ctx.fillText(`الأنشطة: ${m.count}`, x + cardW - 18, cy + 64);

    ctx.textAlign = 'left';
    ctx.fillStyle = m.count > 0 ? pal.primary : '#94a3b8';
    ctx.font = 'bold 28px "Cairo", "Segoe UI", Arial, sans-serif';
    ctx.fillText(m.count > 0 ? `${m.avgScore}%` : '—', x + 18, cy + 48);
  });

  y += 235;

  const ensureSpace = (needed: number) => {
    if (y + needed > H - 80) {
      canvas = document.createElement('canvas');
      canvas.width = W;
      canvas.height = H;
      ctx = canvas.getContext('2d')!;
      pages.push(canvas);
      initPage(ctx, pages.length);
      y = 70;
    }
  };

  for (const m of mods) {
    if (m.items.length === 0) continue;
    ensureSpace(88);
    ctx.fillStyle = pal.primary;
    ctx.beginPath();
    ctx.roundRect(70, y, W - 140, 44, 10);
    ctx.fill();
    ctx.textAlign = 'right';
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 22px "Cairo", "Segoe UI", Arial, sans-serif';
    ctx.fillText(`${m.title} (${m.items.length}) — المتوسط ${m.avgScore}%`, W - 92, y + 22);
    y += 56;

    for (const item of m.items) {
      ensureSpace(46);
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(70, y, W - 140, 40);
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 1;
      ctx.strokeRect(70, y, W - 140, 40);

      ctx.textAlign = 'right';
      ctx.fillStyle = '#0f172a';
      ctx.font = '600 18px "Cairo", "Segoe UI", Arial, sans-serif';
      const label = item.label.length > 55 ? `${item.label.slice(0, 55)}…` : item.label;
      ctx.fillText(label, W - 86, y + 20);

      ctx.textAlign = 'left';
      ctx.fillStyle = item.score >= 60 ? '#065f46' : '#be123c';
      ctx.font = 'bold 19px "Cairo", "Segoe UI", Arial, sans-serif';
      ctx.fillText(`${item.score}%  (${item.status})`, 86, y + 20);
      y += 44;
    }
    y += 18;
  }

  return pages;
}

function downloadBytes(bytes: Uint8Array, fileName: string, mime = 'application/pdf'): void {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const blob = new Blob([copy], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

function safeFileSlug(s: string): string {
  return (s || 'student').replace(/[^\u0600-\u06FFa-zA-Z0-9_-]+/g, '_').slice(0, 32);
}

export async function exportStudentCertificatePdf(
  rep: StudentUnifiedReport,
  cfg: CertificateConfig
): Promise<void> {
  const canvas = await renderCertificateCanvas(rep, cfg);
  const pngBytes = await fetch(canvas.toDataURL('image/png')).then((r) => r.arrayBuffer());
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([842, 595]); // A4 landscape in points
  const img = await pdf.embedPng(pngBytes);
  page.drawImage(img, { x: 0, y: 0, width: 842, height: 595 });
  const bytes = await pdf.save();
  downloadBytes(bytes, `شهادة_${safeFileSlug(rep.studentName)}.pdf`);
}

export async function exportBatchCertificatesPdf(
  reports: StudentUnifiedReport[],
  cfg: CertificateConfig
): Promise<number> {
  const eligible = reports.filter((r) => r.totalActivities > 0 && r.overallScore >= cfg.minScoreForCert);
  if (eligible.length === 0) return 0;
  const pdf = await PDFDocument.create();
  for (const rep of eligible) {
    const canvas = await renderCertificateCanvas(rep, cfg);
    const pngBytes = await fetch(canvas.toDataURL('image/png')).then((r) => r.arrayBuffer());
    const page = pdf.addPage([842, 595]);
    const img = await pdf.embedPng(pngBytes);
    page.drawImage(img, { x: 0, y: 0, width: 842, height: 595 });
  }
  const bytes = await pdf.save();
  downloadBytes(bytes, `شهادات_جماعية_${eligible.length}.pdf`);
  return eligible.length;
}

export async function exportStudentReportPdf(
  rep: StudentUnifiedReport,
  cfg: CertificateConfig
): Promise<void> {
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    await document.fonts.ready.catch(() => {});
  }
  const canvases = renderReportCanvasPages(rep, cfg);
  const pdf = await PDFDocument.create();
  for (const c of canvases) {
    const pngBytes = await fetch(c.toDataURL('image/png')).then((r) => r.arrayBuffer());
    const page = pdf.addPage([595, 842]); // A4 portrait
    const img = await pdf.embedPng(pngBytes);
    page.drawImage(img, { x: 0, y: 0, width: 595, height: 842 });
  }
  const bytes = await pdf.save();
  downloadBytes(bytes, `تقرير_${safeFileSlug(rep.studentName)}.pdf`);
}

export function buildPrintableReportHtml(
  rep: StudentUnifiedReport,
  cfg: CertificateConfig
): string {
  const pal = THEME_PALETTES[cfg.theme] || THEME_PALETTES.emerald;
  const dateStr = formatArabicToday();
  const rows = (Object.values(rep.modules) as ModuleReportSummary[])
    .filter((m) => m.items.length > 0)
    .map(
      (m) => `
      <div style="margin-top:18px;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;">
        <div style="background:${pal.primary};color:#fff;padding:10px 14px;font-weight:700;font-size:14px;">
          ${m.title} (${m.count}) — المتوسط ${m.avgScore}%
        </div>
        <table style="width:100%;border-collapse:collapse;font-size:12px;">
          ${m.items
            .map(
              (it) => `<tr style="border-top:1px solid #f1f5f9;">
                <td style="padding:8px 12px;color:#0f172a;font-weight:600;">${it.label}</td>
                <td style="padding:8px 12px;color:#475569;">${it.status}</td>
                <td style="padding:8px 12px;font-weight:700;color:${it.score >= 60 ? '#065f46' : '#be123c'};text-align:left;">${it.score}%</td>
              </tr>`
            )
            .join('')}
        </table>
      </div>`
    )
    .join('');

  return `<!doctype html>
<html dir="rtl" lang="ar">
<head>
<meta charset="utf-8" />
<title>تقرير ${rep.studentName}</title>
<style>
  body { font-family: 'Cairo', 'Tajawal', 'Segoe UI', Arial, sans-serif; margin: 24px; color: #0f172a; background: #fff; }
  @media print { body { margin: 12mm; } }
</style>
</head>
<body>
  <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:3px solid ${pal.primary};padding-bottom:12px;">
    <div>
      <h1 style="margin:0;color:${pal.primary};font-size:22px;">تقرير إنجاز المشترك الشامل</h1>
      <div style="color:#64748b;font-size:13px;margin-top:4px;">${cfg.institutionName}</div>
    </div>
    <div style="text-align:left;font-size:12px;color:#475569;">
      <div>التاريخ: ${dateStr}</div>
      <div>رمز التحقق: <b>${rep.verificationCode}</b></div>
    </div>
  </div>
  <div style="margin-top:16px;padding:16px;border-radius:14px;background:${pal.bg};border:1px solid #cbd5e1;display:flex;justify-content:space-between;align-items:center;">
    <div>
      <div style="font-size:18px;font-weight:800;">${rep.studentName}</div>
      <div style="font-size:12px;color:#475569;margin-top:4px;">المعرّف: ${rep.studentId} • إجمالي الأنشطة: ${rep.totalActivities}</div>
    </div>
    <div style="text-align:left;">
      <div style="font-size:26px;font-weight:800;color:${pal.primary};">${rep.overallScore}%</div>
      <div style="font-size:12px;font-weight:700;color:${pal.accent};">التقدير: ${rep.gradeLabel}</div>
    </div>
  </div>
  ${rows || '<p style="text-align:center;color:#64748b;padding:30px;">لا توجد أنشطة مسجلة لهذا المشترك بعد.</p>'}
</body>
</html>`;
}
