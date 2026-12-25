import { getLocalMarkingConfig } from '../correction/utils/markingSheets';
import { resolveAudioUrl } from './mediaLinks';
import { uploadMediaToDrive } from './sheetsClient';
import type { ExerciseLang } from './exerciseTranslations';

export type AudioStorageTarget = 'drive' | 'cloudinary';

const STORAGE_PREF_KEY = 'flipbook_audio_storage_target_v1';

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
}): Promise<{ success: boolean; blob?: Blob; mimeType?: string; ext?: string; source?: 'gemini' | 'stream'; error?: string }> {
  const cleanText = params.text.trim();
  if (!cleanText) {
    return { success: false, error: 'اكتب النص أولاً قبل توليد الصوت.' };
  }

  // 1) Try Gemini Studio Voice first (high quality)
  try {
    const res = await fetch('/api/tts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text: cleanText,
        lang: params.lang,
        slow: Boolean(params.slow),
      }),
    });
    if (res.ok) {
      const data = (await res.json().catch(() => ({}))) as {
        success?: boolean;
        audioBase64?: string;
        mimeType?: string;
      };
      if (data.success && data.audioBase64) {
        const mimeType = data.mimeType || 'audio/wav';
        const ext = mimeType.includes('mpeg') || mimeType.includes('mp3') ? 'mp3' : 'wav';
        return {
          success: true,
          blob: base64ToBlob(data.audioBase64, mimeType),
          mimeType,
          ext,
          source: 'gemini',
        };
      }
    }
  } catch {
    // fall through to stream fallback
  }

  // 2) Fallback: Universal multi-language audio stream (zero Gemini quota)
  try {
    const streamRes = await fetch(
      `/api/tts-stream?lang=${encodeURIComponent(params.lang)}&text=${encodeURIComponent(cleanText)}`
    );
    if (streamRes.ok) {
      const blob = await streamRes.blob();
      if (blob.size > 100) {
        return {
          success: true,
          blob,
          mimeType: 'audio/mpeg',
          ext: 'mp3',
          source: 'stream',
        };
      }
    }
  } catch {
    // fall through
  }

  return {
    success: false,
    error: 'تعذر توليد الصوت حالياً. حاول مرة أخرى أو ارفع ملف صوت جاهز.',
  };
}

export async function generateAndSaveTtsAudio(params: {
  text: string;
  lang: ExerciseLang;
  slow?: boolean;
  adminToken: string;
  storage?: AudioStorageTarget;
  filePrefix?: string;
}): Promise<{
  success: boolean;
  url?: string;
  storage: AudioStorageTarget;
  source?: 'gemini' | 'stream';
  error?: string;
}> {
  const storage = params.storage || getPreferredAudioStorage();
  const gen = await generateTtsBlob({
    text: params.text,
    lang: params.lang,
    slow: params.slow,
  });
  if (!gen.success || !gen.blob) {
    return {
      success: false,
      storage,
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

export function resolvePlayableAudioUrl(raw?: string): string {
  return resolveAudioUrl(raw) || String(raw || '').trim();
}
