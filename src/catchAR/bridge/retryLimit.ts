// Local retry limit bridge delegating to this Flipbook app's retryLimit utility.
import {
  DEFAULT_MAX_RETRIES,
  resolveEffectiveMaxRetries,
  getRetryStatus as appGetRetryStatus,
  recordRetryAttempt,
  type StudentRetryStatus,
} from '../../utils/retryLimit';
import type { StudentRegistrant } from './types';

export { DEFAULT_MAX_RETRIES, resolveEffectiveMaxRetries };
export type { StudentRetryStatus };

export interface RecordedRetryOutcome {
  usedRetries: number;
  maxRetries: number;
  remainingRetries: number;
  isUnlimited: boolean;
  isLastAttempt: boolean;
}

function toSubscriber(student?: StudentRegistrant | null) {
  if (!student) return null;
  return {
    id: student.id,
    name: student.name,
    programId: student.programId || '',
    classroomId: student.classroomId || '',
    preferredLang: student.preferredLang || 'ar',
    photoUrl: student.photoUrl,
  };
}

export function getRetryStatus(
  mode: 'pronunciation' | 'matching' | 'dictation' | 'writing' | 'catch',
  student: StudentRegistrant | null | undefined,
  exerciseKey: string,
  item?: { maxRetries?: number; allowRetry?: boolean }
): StudentRetryStatus {
  const safeMode = mode === 'matching' ? 'catch' : mode;
  return appGetRetryStatus(safeMode, toSubscriber(student), exerciseKey, item);
}

export function recordStudentRetryAttempt(
  mode: 'pronunciation' | 'matching' | 'dictation' | 'writing' | 'catch',
  student: StudentRegistrant | null | undefined,
  exerciseKey: string,
  item?: { maxRetries?: number; allowRetry?: boolean },
  _webhookUrl?: string
): RecordedRetryOutcome {
  const safeMode = mode === 'matching' ? 'catch' : mode;
  const sub = toSubscriber(student);
  recordRetryAttempt(safeMode, sub, exerciseKey);
  const status = appGetRetryStatus(safeMode, sub, exerciseKey, item);
  return {
    usedRetries: status.usedRetries,
    maxRetries: status.maxRetries,
    remainingRetries: status.remainingRetries,
    isUnlimited: status.isUnlimited,
    isLastAttempt: !status.isUnlimited && status.remainingRetries === 0,
  };
}

export function formatStudentRetryBannerMessage(
  outcome: RecordedRetryOutcome,
  student: StudentRegistrant | null | undefined,
  _tr: (id: string, fallback: string) => string
): string {
  const cleanName = (student?.name || '').trim();
  const prefix = cleanName ? `${cleanName} — ` : '';
  if (outcome.isUnlimited) {
    return `🔄 ${prefix}بدأت محاولة الإعادة رقم (${outcome.usedRetries}) — الإعادة مفتوحة.`;
  }
  if (outcome.isLastAttempt) {
    return `⚠️ ${prefix}هذه آخر محاولة مسموح بها (${outcome.usedRetries}/${outcome.maxRetries}).`;
  }
  return `🔄 ${prefix}المحاولة رقم (${outcome.usedRetries}/${outcome.maxRetries}) — متبقي ${outcome.remainingRetries}.`;
}

export function parseRetryCountFromSettingsText(raw: string): {
  allowRetry: boolean;
  maxRetries: number;
} {
  const s = String(raw || '').trim().toLowerCase();
  if (!s) return { allowRetry: true, maxRetries: DEFAULT_MAX_RETRIES };
  if (
    s.includes('منع الإعادة') ||
    s.includes('منع الاعادة') ||
    s.includes('لا إعادة') ||
    s.includes('no_retry') ||
    s === 'false' ||
    s.includes(',منع') ||
    s.includes('| منع')
  ) {
    return { allowRetry: false, maxRetries: 0 };
  }
  if (s.includes('غير محدود') || s.includes('مفتوح') || s.includes('unlimited')) {
    return { allowRetry: true, maxRetries: -1 };
  }
  const numMatch = s.match(/(?:إعادة|اعادة|محاولات|retry)\s*[:=]?\s*(\d+)/);
  if (numMatch) {
    const n = parseInt(numMatch[1], 10);
    if (!Number.isNaN(n)) return { allowRetry: n > 0, maxRetries: Math.max(0, n) };
  }
  return { allowRetry: true, maxRetries: DEFAULT_MAX_RETRIES };
}

export function formatRetrySettingToken(maxRetries?: number, allowRetry?: boolean): string {
  const resolved = resolveEffectiveMaxRetries({ maxRetries, allowRetry });
  if (resolved === 0) return 'منع الإعادة';
  if (resolved < 0) return 'إعادة غير محدودة';
  return `إعادة ${resolved}`;
}
