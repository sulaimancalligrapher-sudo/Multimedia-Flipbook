import type {
  SpokeExerciseLink,
  SpokeLessonType,
  SpokeProgramSummary,
  SubscriberProfile,
} from '../types/flipbook';

export const SPOKE_LESSON_TYPE_LABELS: Record<SpokeLessonType, string> = {
  pronunciation: 'النطق',
  matching: 'المطابقة',
  dictation: 'الإملاء',
  writing: 'الكتابة / الخط',
  catch: 'لعبة الالتقاط',
  video: 'الفيديو التفاعلي',
};

export function mapSpokeLessonTypeToExerciseType(
  lessonType: SpokeLessonType
): SpokeExerciseLink['exerciseType'] {
  if (lessonType === 'writing') return 'arWriting';
  return lessonType;
}

export function mapExerciseTypeToSpokeLessonType(
  exerciseType: SpokeExerciseLink['exerciseType']
): SpokeLessonType | null {
  if (exerciseType === 'custom') return null;
  if (exerciseType === 'arWriting') return 'writing';
  return exerciseType;
}

function normalizeArabicMatch(raw?: string): string {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/\s+/g, ' ');
}

export function findMatchingSpokeProgram(
  programIdOrName: string | undefined,
  programs: SpokeProgramSummary[]
): SpokeProgramSummary | null {
  const norm = normalizeArabicMatch(programIdOrName);
  if (!norm) return null;
  return (
    programs.find(
      (p) => normalizeArabicMatch(p.id) === norm || normalizeArabicMatch(p.name) === norm
    ) || null
  );
}

export const DEFAULT_SPOKE_APP_URL = 'https://spoke-2.vercel.app';

/**
 * Validates and normalizes a spoke-2 base URL to an https/http origin without trailing slash.
 */
export function normalizeSpokeBaseUrl(raw?: string): string {
  const candidate = (raw || '').trim() || DEFAULT_SPOKE_APP_URL;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return DEFAULT_SPOKE_APP_URL;
    }
    return parsed.origin;
  } catch {
    return DEFAULT_SPOKE_APP_URL;
  }
}

/**
 * Allows only http/https external URLs (blocks javascript:, data:, vbscript:, etc.).
 */
export function isSafeExternalUrl(raw?: string): string | null {
  const trimmed = (raw || '').trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

function appendSubscriberParams(
  url: URL,
  subscriber?: SubscriberProfile | null
): void {
  if (!subscriber) return;
  const id = (subscriber.id || '').trim();
  const name = (subscriber.name || '').trim();
  if (id) url.searchParams.set('student_id', id);
  if (name) url.searchParams.set('student_name', name);
}

/**
 * Builds the direct launch URL for spoke-2's unmodified Interactive Video arena.
 * spoke-2 natively reads ?mode=video&student_id=...&student_name=... and strips credentials from its URL bar.
 */
export function buildSpokeVideoUrl(
  spokeAppUrl?: string,
  subscriber?: SubscriberProfile | null
): string {
  const base = normalizeSpokeBaseUrl(spokeAppUrl);
  const url = new URL(`${base}/`);
  url.searchParams.set('mode', 'video');
  appendSubscriberParams(url, subscriber);
  return url.toString();
}

export interface ResolvedSpokeExerciseUrl {
  url: string | null;
  isSpokeOrigin: boolean;
  directModeSupported: boolean;
  isCustomUrl: boolean;
}

/**
 * Builds the launch URL for a hotspot's spoke-2 exercise link.
 * Only ?mode=video is natively supported by spoke-2 without editing its code;
 * other exercise types open the subscriber's spoke-2 home workspace auto-logged in.
 */
export function buildSpokeExerciseUrl(
  exercise: SpokeExerciseLink,
  spokeAppUrl?: string,
  subscriber?: SubscriberProfile | null
): ResolvedSpokeExerciseUrl {
  const base = normalizeSpokeBaseUrl(spokeAppUrl);
  const safeCustom = isSafeExternalUrl(exercise.url);

  if (safeCustom) {
    try {
      const customUrl = new URL(safeCustom);
      const isSpokeOrigin = customUrl.origin === base;
      if (isSpokeOrigin) {
        if (exercise.exerciseType === 'video' && !customUrl.searchParams.has('mode')) {
          customUrl.searchParams.set('mode', 'video');
        }
        appendSubscriberParams(customUrl, subscriber);
      }
      return {
        url: customUrl.toString(),
        isSpokeOrigin,
        directModeSupported: true,
        isCustomUrl: true,
      };
    } catch {
      return {
        url: safeCustom,
        isSpokeOrigin: false,
        directModeSupported: true,
        isCustomUrl: true,
      };
    }
  }

  if (exercise.exerciseType === 'custom') {
    return {
      url: null,
      isSpokeOrigin: false,
      directModeSupported: false,
      isCustomUrl: true,
    };
  }

  if (exercise.exerciseType === 'video') {
    return {
      url: buildSpokeVideoUrl(base, subscriber),
      isSpokeOrigin: true,
      directModeSupported: true,
      isCustomUrl: false,
    };
  }

  const homeUrl = new URL(`${base}/`);
  appendSubscriberParams(homeUrl, subscriber);
  return {
    url: homeUrl.toString(),
    isSpokeOrigin: true,
    directModeSupported: false,
    isCustomUrl: false,
  };
}
