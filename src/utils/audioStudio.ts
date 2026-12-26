import { getLocalMarkingConfig } from '../correction/utils/markingSheets';
import { resolveAudioUrl } from './mediaLinks';
import { uploadMediaToDrive } from './sheetsClient';
import type { ExerciseLang } from './exerciseTranslations';

export type AudioStorageTarget = 'drive' | 'cloudinary';
export type TtsEngineChoice = 'auto' | 'gemini' | 'azure' | 'edge' | 'groq' | 'stream';
export type TtsEngineSource = 'gemini' | 'azure' | 'edge' | 'groq' | 'stream';

const STORAGE_PREF_KEY = 'flipbook_audio_storage_target_v1';
const ENGINE_PREF_KEY = 'flipbook_tts_engine_choice_v1';

export function getPreferredAudioStorage(): AudioStorageTarget {
  try {
    const raw = localStorage.getItem(STORAGE_PREF_KEY);
    return raw === 'cloudinary' ? 'cloudinary' : 'drive';
  } catch {
    return 'drive';
  }
}

export function setPreferredAudioStorage(target: AudioStorageTarget): void {
  try {
    localStorage.setItem(STORAGE_PREF_KEY, target);
  } catch {
    // ignore
  }
}

export function getPreferredTtsEngine(): TtsEngineChoice {
  try {
    const raw = localStorage.getItem(ENGINE_PREF_KEY);
    if (raw === 'gemini' || raw === 'azure' || raw === 'edge' || raw === 'groq' || raw === 'stream') {
      return raw;
    }
    return 'auto';
  } catch {
    return 'auto';
  }
}

export function setPreferredTtsEngine(engine: TtsEngineChoice): void {
  try {
    localStorage.setItem(ENGINE_PREF_KEY, engine);
  } catch {
    // ignore
  }
}

export interface TtsEngineAvailability {
  gemini: boolean;
  azure: boolean;
  groq: boolean;
  edge: boolean;
  stream: boolean;
}

let cachedEngineStatusPromise: Promise<TtsEngineAvailability> | null = null;

export function fetchTtsEngineAvailability(): Promise<TtsEngineAvailability> {
  if (!cachedEngineStatusPromise) {
    cachedEngineStatusPromise = fetch('/api/tts', { method: 'GET' })
      .then((r) => r.json())
      .then((d: { engines?: Partial<TtsEngineAvailability> }) => ({
        gemini: Boolean(d?.engines?.gemini),
        azure: Boolean(d?.engines?.azure),
        groq: Boolean(d?.engines?.groq),
        edge: d?.engines?.edge !== false,
        stream: true,
      }))
      .catch(() => ({ gemini: true, azure: false, groq: false, edge: true, stream: true }));
  }
  return cachedEngineStatusPromise;
}

export function getTtsEngineLabel(src?: TtsEngineSource | TtsEngineChoice): string {
  switch (src) {
    case 'gemini':
      return 'Gemini';
    case 'azure':
      return 'Azure Speech';
    case 'edge':
      return 'Edge TTS (تجريبي)';
    case 'groq':
      return 'Groq';
    case 'stream':
      return 'البث البديل (Google)';
    default:
      return 'تلقائي';
  }
}

export function isCloudinaryAudioConfigured(): boolean {
  const cfg = getLocalMarkingConfig();
  return Boolean(cfg.cloudinaryCloudName?.trim() && cfg.cloudinaryUploadPreset?.trim());
}

function base64ToBlob(base64: string, mimeType: string): Blob {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType });
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const s = String(reader.result || '');
      const idx = s.indexOf(',');
      resolve(idx >= 0 ? s.slice(idx + 1) : s);
    };
    reader.onerror = () => reject(new Error('تعذر قراءة ملف الصوت'));
    reader.readAsDataURL(blob);
  });
}

async function uploadAudioToCloudinary(
  blob: Blob,
  fileName: string
): Promise<{ success: boolean; url?: string; error?: string }> {
  const cfg = getLocalMarkingConfig();
  const cloudName = (cfg.cloudinaryCloudName || '').trim();
  const uploadPreset = (cfg.cloudinaryUploadPreset || '').trim();
  const folder = `${(cfg.cloudinaryFolder || 'flipbook_audio').trim()}/tts_audio`;

  if (!cloudName || !uploadPreset) {
    return {
      success: false,
      error: 'إعدادات Cloudinary غير مكتملة. يمكنك اختيار Google Drive أو ضبط Cloud Name و Upload Preset.',
    };
  }

  try {
    const formData = new FormData();
    formData.append('file', blob, fileName);
    formData.append('upload_preset', uploadPreset);
    formData.append('folder', folder);

    const res = await fetch(
      `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/video/upload`,
      { method: 'POST', body: formData }
    );
    const json = (await res.json().catch(() => ({}))) as {
      secure_url?: string;
      error?: { message?: string };
    };
    if (!res.ok || !json.secure_url) {
      return {
        success: false,
        error: json.error?.message || 'تعذر رفع ملف الصوت إلى Cloudinary',
      };
    }
    return { success: true, url: json.secure_url };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'خطأ أثناء الرفع إلى Cloudinary',
    };
  }
}

export async function uploadAudioBlobToStorage(params: {
  blob: Blob;
  fileName: string;
  adminToken: string;
  storage?: AudioStorageTarget;
}): Promise<{ success: boolean; url?: string; storage: AudioStorageTarget; error?: string }> {
  const target = params.storage || getPreferredAudioStorage();
  if (target === 'cloudinary') {
    const res = await uploadAudioToCloudinary(params.blob, params.fileName);
    return { ...res, storage: 'cloudinary' };
  }

  if (!params.adminToken?.trim()) {
    return {
      success: false,
      storage: 'drive',
      error: 'يرجى تسجيل الدخول كمشرف للحفظ في Google Drive.',
    };
  }

  try {
    const base64Data = await blobToBase64(params.blob);
    const res = await uploadMediaToDrive(params.adminToken, {
      fileName: params.fileName,
      mimeType: params.blob.type || 'audio/mpeg',
      base64Data,
    });
    if (!res.success || (!res.directUrl && !res.viewUrl)) {
      return {
        success: false,
        storage: 'drive',
        error: res.error || 'تعذر رفع ملف الصوت إلى Google Drive.',
      };
    }
    return {
      success: true,
      url: res.directUrl || res.viewUrl,
      storage: 'drive',
    };
  } catch (err) {
    return {
      success: false,
      storage: 'drive',
      error: err instanceof Error ? err.message : 'تعذر رفع الصوت إلى Google Drive.',
    };
  }
}

export async function generateTtsBlob(params: {
  text: string;
  lang: ExerciseLang;
  slow?: boolean;
  engine?: TtsEngineChoice;
  allowStreamFallback?: boolean;
}): Promise<{
  success: boolean;
  blob?: Blob;
  mimeType?: string;
  ext?: string;
  source?: TtsEngineSource;
  quotaExhausted?: boolean;
  error?: string;
}> {
  const cleanText = params.text.trim();
  if (!cleanText) {
    return { success: false, error: 'اكتب النص أولاً قبل توليد الصوت.' };
  }

  const chosenEngine: TtsEngineChoice = params.allowStreamFallback
    ? 'stream'
    : params.engine || getPreferredTtsEngine();

  try {
    const res = await fetch('/api/tts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text: cleanText,
        lang: params.lang,
        slow: Boolean(params.slow),
        engine: chosenEngine,
      }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      success?: boolean;
      audioBase64?: string;
      mimeType?: string;
      provider?: TtsEngineSource;
      quotaExhausted?: boolean;
      error?: string;
    };
    if (res.ok && data.success && data.audioBase64) {
      const mimeType = data.mimeType || 'audio/mpeg';
      const ext = mimeType.includes('mpeg') || mimeType.includes('mp3') ? 'mp3' : 'wav';
      return {
        success: true,
        blob: base64ToBlob(data.audioBase64, mimeType),
        mimeType,
        ext,
        source: data.provider || (chosenEngine === 'auto' ? 'gemini' : chosenEngine),
      };
    }
    const quotaExhausted = Boolean(data.quotaExhausted || res.status === 429);
    return {
      success: false,
      quotaExhausted,
      error:
        data.error ||
        (quotaExhausted
          ? 'انتهت حصة المحرك المختار. يمكنك اختيار محرك آخر (Azure / Edge / Groq) أو البث البديل.'
          : 'تعذر توليد الصوت حالياً. جرّب محركاً آخر أو ارفع ملف صوت.'),
    };
  } catch {
    return {
      success: false,
      error: 'تعذر الاتصال بخادم توليد الصوت.',
    };
  }
}

function encodeAudioBufferToWavBlob(buffer: AudioBuffer): Blob {
  const numChannels = Math.min(2, buffer.numberOfChannels || 1);
  const sampleRate = buffer.sampleRate;
  const numFrames = buffer.length;
  const bytesPerSample = 2;
  const blockAlign = numChannels * bytesPerSample;
  const dataSize = numFrames * blockAlign;
  const ab = new ArrayBuffer(44 + dataSize);
  const view = new DataView(ab);

  const writeAscii = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i += 1) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeAscii(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeAscii(8, 'WAVE');
  writeAscii(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);
  writeAscii(36, 'data');
  view.setUint32(40, dataSize, true);

  const channels: Float32Array[] = [];
  for (let ch = 0; ch < numChannels; ch += 1) {
    channels.push(buffer.getChannelData(ch));
  }

  let offset = 44;
  for (let i = 0; i < numFrames; i += 1) {
    for (let ch = 0; ch < numChannels; ch += 1) {
      const sample = Math.max(-1, Math.min(1, channels[ch][i] || 0));
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
      offset += 2;
    }
  }
  return new Blob([ab], { type: 'audio/wav' });
}

export async function mergeAudioBlobsToWav(
  firstBlob: Blob,
  secondBlob: Blob,
  gapSeconds = 0.42
): Promise<{ blob: Blob; mimeType: string; ext: string }> {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) {
      return { blob: firstBlob, mimeType: firstBlob.type || 'audio/mpeg', ext: 'mp3' };
    }
    const ctx = new AudioCtx();
    try {
      const [buf1, buf2] = await Promise.all([
        firstBlob.arrayBuffer().then((ab) => ctx.decodeAudioData(ab.slice(0))),
        secondBlob.arrayBuffer().then((ab) => ctx.decodeAudioData(ab.slice(0))),
      ]);
      const targetRate = buf1.sampleRate;
      const numChannels = Math.max(buf1.numberOfChannels, buf2.numberOfChannels, 1);

      // Resample buf2 via OfflineAudioContext if sample rates differ
      let alignedBuf2 = buf2;
      if (buf2.sampleRate !== targetRate && typeof OfflineAudioContext !== 'undefined') {
        const resampledLen = Math.max(1, Math.ceil(buf2.duration * targetRate));
        const off = new OfflineAudioContext(numChannels, resampledLen, targetRate);
        const src = off.createBufferSource();
        src.buffer = buf2;
        src.connect(off.destination);
        src.start(0);
        alignedBuf2 = await off.startRendering();
      }

      const gapFrames = Math.max(0, Math.round(gapSeconds * targetRate));
      const totalFrames = buf1.length + gapFrames + alignedBuf2.length;
      const out = ctx.createBuffer(numChannels, totalFrames, targetRate);

      for (let ch = 0; ch < numChannels; ch += 1) {
        const dest = out.getChannelData(ch);
        const d1 = buf1.getChannelData(Math.min(ch, buf1.numberOfChannels - 1));
        dest.set(d1, 0);
        const d2 = alignedBuf2.getChannelData(Math.min(ch, alignedBuf2.numberOfChannels - 1));
        dest.set(d2, buf1.length + gapFrames);
      }

      return { blob: encodeAudioBufferToWavBlob(out), mimeType: 'audio/wav', ext: 'wav' };
    } finally {
      await ctx.close().catch(() => {});
    }
  } catch {
    return {
      blob: firstBlob,
      mimeType: firstBlob.type || 'audio/mpeg',
      ext: firstBlob.type?.includes('wav') ? 'wav' : 'mp3',
    };
  }
}

export async function generateAndSaveTtsAudio(params: {
  text: string;
  lang: ExerciseLang;
  slow?: boolean;
  engine?: TtsEngineChoice;
  allowStreamFallback?: boolean;
  adminToken: string;
  storage?: AudioStorageTarget;
  filePrefix?: string;
}): Promise<{
  success: boolean;
  url?: string;
  storage: AudioStorageTarget;
  source?: TtsEngineSource;
  quotaExhausted?: boolean;
  error?: string;
}> {
  const storage = params.storage || getPreferredAudioStorage();
  const gen = await generateTtsBlob({
    text: params.text,
    lang: params.lang,
    slow: params.slow,
    engine: params.engine,
    allowStreamFallback: params.allowStreamFallback,
  });
  if (!gen.success || !gen.blob) {
    return {
      success: false,
      storage,
      quotaExhausted: gen.quotaExhausted,
      error: gen.error || 'تعذر توليد الصوت.',
    };
  }
  const safePrefix = (params.filePrefix || 'tts')
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 32);
  const fileName = `${safePrefix}_${params.lang}_${Date.now()}.${gen.ext || 'mp3'}`;
  const uploaded = await uploadAudioBlobToStorage({
    blob: gen.blob,
    fileName,
    adminToken: params.adminToken,
    storage,
  });
  if (!uploaded.success || !uploaded.url) {
    return {
      success: false,
      storage,
      error: uploaded.error || 'تعذر حفظ الصوت المولّد.',
    };
  }
  return {
    success: true,
    url: uploaded.url,
    storage: uploaded.storage,
    source: gen.source,
  };
}

export async function generateAndSaveBilingualTtsAudio(params: {
  translationText: string;
  arabicText: string;
  lang: Exclude<ExerciseLang, 'ar'>;
  includeArabic: boolean;
  slow?: boolean;
  engine?: TtsEngineChoice;
  allowStreamFallback?: boolean;
  adminToken: string;
  storage?: AudioStorageTarget;
  filePrefix?: string;
}): Promise<{
  success: boolean;
  url?: string;
  storage: AudioStorageTarget;
  merged?: boolean;
  source?: TtsEngineSource;
  arabicSource?: TtsEngineSource;
  quotaExhausted?: boolean;
  error?: string;
}> {
  const storage = params.storage || getPreferredAudioStorage();
  const trText = params.translationText.trim();
  const arText = params.arabicText.trim();

  if (!trText) {
    return {
      success: false,
      storage,
      error: 'اضغط «ترجم» أو اكتب الترجمة أولاً قبل توليد الصوت.',
    };
  }

  // Generate translation clip in native EN/TH voice
  const trGen = await generateTtsBlob({
    text: trText,
    lang: params.lang,
    slow: params.slow,
    engine: params.engine,
    allowStreamFallback: params.allowStreamFallback,
  });
  if (!trGen.success || !trGen.blob) {
    return {
      success: false,
      storage,
      quotaExhausted: trGen.quotaExhausted,
      error: trGen.error || 'تعذر توليد صوت الترجمة.',
    };
  }

  let finalBlob = trGen.blob;
  let finalExt = trGen.ext || 'mp3';
  let merged = false;
  let arabicSource: TtsEngineSource | undefined;

  if (params.includeArabic && arText) {
    const arGen = await generateTtsBlob({
      text: arText,
      lang: 'ar',
      slow: params.slow,
      engine: params.engine,
      allowStreamFallback: params.allowStreamFallback,
    });
    if (!arGen.success || !arGen.blob) {
      if (arGen.quotaExhausted && !params.allowStreamFallback) {
        return {
          success: false,
          storage,
          quotaExhausted: true,
          error:
            arGen.error ||
            'انتهت حصة الصوت العربي اليومية قبل الدمج. يمكنك استخدام البث البديل أو رفع/تسجيل صوت.',
        };
      }
    } else {
      const stitched = await mergeAudioBlobsToWav(trGen.blob, arGen.blob, 0.42);
      finalBlob = stitched.blob;
      finalExt = stitched.ext;
      merged = true;
      arabicSource = arGen.source;
    }
  }

  const safePrefix = (params.filePrefix || 'tts')
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 32);
  const fileName = `${safePrefix}_${params.lang}${merged ? '_bi' : ''}_${Date.now()}.${finalExt}`;
  const uploaded = await uploadAudioBlobToStorage({
    blob: finalBlob,
    fileName,
    adminToken: params.adminToken,
    storage,
  });
  if (!uploaded.success || !uploaded.url) {
    return {
      success: false,
      storage,
      error: uploaded.error || 'تعذر حفظ الصوت المولّد.',
    };
  }
  return {
    success: true,
    url: uploaded.url,
    storage: uploaded.storage,
    merged,
    source: trGen.source,
    arabicSource,
  };
}

export function resolvePlayableAudioUrl(raw?: string): string {
  return resolveAudioUrl(raw) || String(raw || '').trim();
}
