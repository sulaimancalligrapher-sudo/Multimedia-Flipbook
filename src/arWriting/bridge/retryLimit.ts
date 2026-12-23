// Local retry limit bridge delegating to this Flipbook app's existing retryLimit utility.
import {
  DEFAULT_MAX_RETRIES,
  getRetryStatus as appGetRetryStatus,
  recordRetryAttempt,
  type StudentRetryStatus,
} from '../../utils/retryLimit';
import type { StudentRegistrant } from './types';

export { DEFAULT_MAX_RETRIES };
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
  const safeMode = mode === 'matching' ? 'writing' : mode;
  return appGetRetryStatus(safeMode, toSubscriber(student), exerciseKey, item);
}

export function recordStudentRetryAttempt(
  mode: 'pronunciation' | 'matching' | 'dictation' | 'writing' | 'catch',
  student: StudentRegistrant | null | undefined,
  exerciseKey: string,
  item?: { maxRetries?: number; allowRetry?: boolean },
  _webhookUrl?: string
): RecordedRetryOutcome {
  const safeMode = mode === 'matching' ? 'writing' : mode;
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
    return `🔄 ${prefix}بدأت محاولة الإعادة رقم (${outcome.usedRetries}) — الإعادة مفتوحة لهذا التمرين.`;
  }
  if (outcome.isLastAttempt) {
    return `⚠️ ${prefix}هذه آخر محاولة مسموح بها (${outcome.usedRetries}/${outcome.maxRetries}).`;
  }
  return `🔄 ${prefix}المحاولة رقم (${outcome.usedRetries}/${outcome.maxRetries}) — متبقي ${outcome.remainingRetries}.`;
}
