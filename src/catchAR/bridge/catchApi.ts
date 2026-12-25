/**
 * Self-contained local API bridge for src/catchAR.
 * Talks EXCLUSIVELY to THIS Flipbook app's `/api/catch` endpoints (zero external spoke-2 URLs!).
 */
import type { CatchLessonSubject } from './types';
import { subjectsFromApp } from './types';
import type { ARRewardTier } from '../../arWriting/services/arRewardsService';
import {
  fetchCatchSubjects,
  saveCatchExerciseAdmin,
  submitCatchAnswerOnServer,
} from '../../utils/catchClient';

export const DEFAULT_WEBHOOK_URL = '/api/catch';
export const DEFAULT_DRIVE_AUDIO_FOLDER_ID = '';
export const STORAGE_KEY_CATCH_CURRICULUM = 'flipbook_catch_curriculum_cache_v1';
const STORAGE_KEY_CATCH_REWARDS = 'flipbook_catch_ar_rewards_v1';
const STORAGE_KEY_CATCH_INTRO = 'flipbook_catch_ar_intro_reward_v1';

interface CatchAuthContext {
  adminToken?: string | null;
  subscriberToken?: string | null;
  isPreview?: boolean;
  onUploadMedia?: (file: File) => Promise<string | null>;
  onSubjectsUpdated?: (subjects: import('../../types/flipbook').CatchLessonSubject[]) => void;
}

let catchAuth: CatchAuthContext = {};

export function setCatchAuthContext(ctx: CatchAuthContext) {
  catchAuth = { ...catchAuth, ...ctx };
}

export function getCatchAdminToken(): string {
  return String(catchAuth.adminToken || '');
}

export function extractPercentageFromMatchingText(
  text?: string | number | null,
  fallbackPct?: number
): number {
  if (typeof text === 'number' && Number.isFinite(text)) return Math.round(text);
  const str = String(text || '');
  const m = str.match(/(\d{1,3})\s*%/);
  if (m) return Math.min(100, Math.max(0, parseInt(m[1], 10)));
  if (typeof fallbackPct === 'number' && Number.isFinite(fallbackPct)) {
    return Math.min(100, Math.max(0, Math.round(fallbackPct)));
  }
  const n = str.match(/(\d{1,3})/);
  return n ? Math.min(100, Math.max(0, parseInt(n[1], 10))) : 0;
}

export async function fetchCatchExercisesFromSheets(
  _webhookUrl?: string
): Promise<{ success: boolean; subjects: CatchLessonSubject[]; error?: string }> {
  const res = await fetchCatchSubjects();
  if (!res.success) return { success: false, subjects: [], error: res.error };
  catchAuth.onSubjectsUpdated?.(res.subjects);
  const mapped = subjectsFromApp(res.subjects);
  return { success: true, subjects: mapped };
}

export async function saveCatchExerciseToSheets(
  _webhookUrl: string | undefined,
  payload: {
    subjectName: string;
    exerciseNumber: number;
    questionText: string;
    scrambledPool: string;
    correctAnswer: string;
    settingsString?: string;
    lockOnMistake?: boolean;
    hideAr?: boolean;
    allowRetry?: boolean;
    maxRetries?: number;
  }
): Promise<{ success: boolean; error?: string }> {
  if (!catchAuth.adminToken) {
    return { success: false, error: 'يتطلب صلاحية المشرف لحفظ التمرين' };
  }
  const res = await saveCatchExerciseAdmin(catchAuth.adminToken, payload.subjectName, {
    id: `c_${payload.exerciseNumber}`,
    exerciseNumber: payload.exerciseNumber,
    questionText: payload.questionText,
    scrambledPool: payload.scrambledPool,
    targetText: payload.correctAnswer,
    settingsString: payload.settingsString,
    lockOnMistake: Boolean(payload.lockOnMistake),
    hideAr: Boolean(payload.hideAr),
    allowRetry: payload.allowRetry !== false && payload.maxRetries !== 0,
    maxRetries: typeof payload.maxRetries === 'number' ? payload.maxRetries : -1,
  });
  if (res.success && res.subjects) {
    catchAuth.onSubjectsUpdated?.(res.subjects);
  }
  return { success: res.success, error: res.error };
}

export async function exportAllCatchCurriculumToSheets(
  _webhookUrl: string | undefined,
  subjects: CatchLessonSubject[]
): Promise<{ success: boolean; message: string; error?: string }> {
  if (!catchAuth.adminToken) {
    return { success: false, message: 'يتطلب صلاحية المشرف لتصدير المنهج', error: 'يتطلب صلاحية المشرف لتصدير المنهج' };
  }
  let lastSubjects: import('../../types/flipbook').CatchLessonSubject[] | undefined;
  for (const subj of subjects) {
    for (const ex of subj.exercises || []) {
      const res = await saveCatchExerciseAdmin(catchAuth.adminToken, subj.subjectName, {
        id: ex.id || `c_${ex.exerciseNumber}`,
        exerciseNumber: ex.exerciseNumber,
        questionText: ex.questionText,
        scrambledPool: ex.scrambledPool,
        targetText: ex.correctAnswer,
        settingsString: ex.settingsString,
        lockOnMistake: Boolean(ex.lockOnMistake),
        hideAr: Boolean(ex.hideAr),
        allowRetry: ex.allowRetry !== false && ex.maxRetries !== 0,
        maxRetries: typeof ex.maxRetries === 'number' ? ex.maxRetries : -1,
      });
      if (!res.success) {
        return { success: false, message: res.error || 'تعذر تصدير بعض التمارين', error: res.error };
      }
      if (res.subjects) lastSubjects = res.subjects;
    }
  }
  if (lastSubjects) catchAuth.onSubjectsUpdated?.(lastSubjects);
  return { success: true, message: 'تم تصدير كافة تمارين الصيد بنجاح!' };
}

export async function submitCatchAnswerToSheet(
  _webhookUrl: string | undefined,
  payload: {
    studentId: string;
    studentName: string;
    subjectName: string;
    exerciseNumber: number;
    wrongAttempts: number;
    percentage: number;
    totalExercisesInSubject: number;
    completedCountInSubject: number;
    overallPercentage: number;
    summaryString: string;
  }
): Promise<{ success: boolean; completionStatus?: string; error?: string }> {
  if (catchAuth.isPreview || !catchAuth.subscriberToken) {
    return { success: true, completionStatus: 'معاينة محلية' };
  }
  const res = await submitCatchAnswerOnServer(catchAuth.subscriberToken, {
    subjectName: payload.subjectName,
    exerciseNumber: payload.exerciseNumber,
    studentAnswer: '',
    percentage: payload.percentage,
    completedCountInSubject: payload.completedCountInSubject,
    totalExercisesInSubject: payload.totalExercisesInSubject,
    overallPercentage: payload.overallPercentage,
    formulaString: payload.summaryString,
  });
  return {
    success: res.success,
    completionStatus: res.success ? 'تم الإرسال' : undefined,
    error: res.error,
  };
}

export async function uploadAudioToDrive(
  _webhookUrl: string | undefined,
  audioBase64: string,
  fileName: string,
  _folderId?: string,
  _customName?: string
): Promise<{ success: boolean; audioUrl?: string; message?: string }> {
  if (!catchAuth.onUploadMedia) {
    return { success: false, message: 'ميزة رفع الصوت غير مهيأة حالياً' };
  }
  try {
    const clean = audioBase64.includes(',') ? audioBase64 : `data:audio/webm;base64,${audioBase64}`;
    const res = await fetch(clean);
    const blob = await res.blob();
    const file = new File([blob], `${fileName || 'catch-audio'}.webm`, {
      type: blob.type || 'audio/webm',
    });
    const url = await catchAuth.onUploadMedia(file);
    if (url) return { success: true, audioUrl: url };
    return { success: false, message: 'تعذر رفع ملف الصوت' };
  } catch {
    return { success: false, message: 'حدث خطأ أثناء رفع ملف الصوت' };
  }
}

export async function fetchCatchARRewardsFromSheet(
  _webhookUrl?: string
): Promise<{
  success: boolean;
  rewards: ARRewardTier[];
  introReward?: ARRewardTier | null;
  needsScriptUpdate?: boolean;
  error?: string;
}> {
  try {
    const rawTiers = localStorage.getItem(STORAGE_KEY_CATCH_REWARDS);
    const rawIntro = localStorage.getItem(STORAGE_KEY_CATCH_INTRO);
    return {
      success: true,
      rewards: rawTiers ? (JSON.parse(rawTiers) as ARRewardTier[]) : [],
      introReward: rawIntro ? (JSON.parse(rawIntro) as ARRewardTier) : null,
    };
  } catch {
    return { success: true, rewards: [], introReward: null };
  }
}

export async function saveCatchARRewardsToSheet(
  _webhookUrl: string | undefined,
  rewards: ARRewardTier[],
  introReward?: ARRewardTier | null
): Promise<{
  success: boolean;
  rewards?: ARRewardTier[];
  introReward?: ARRewardTier | null;
  needsScriptUpdate?: boolean;
  error?: string;
}> {
  try {
    localStorage.setItem(STORAGE_KEY_CATCH_REWARDS, JSON.stringify(rewards));
    if (introReward) {
      localStorage.setItem(STORAGE_KEY_CATCH_INTRO, JSON.stringify(introReward));
    }
    return { success: true, rewards, introReward };
  } catch {
    return { success: false, error: 'تعذر حفظ مكافآت الصيد محلياً' };
  }
}

export async function callGoogleSheetsPost(
  _webhookUrl: string | undefined,
  body: Record<string, unknown>
): Promise<{
  success: boolean;
  data?: { imageUrl?: string; [key: string]: unknown };
  needsScriptUpdate?: boolean;
  error?: string;
}> {
  if (body.action === 'upload_ar_reward_image' && typeof body.imageBase64 === 'string') {
    if (catchAuth.onUploadMedia) {
      try {
        const res = await fetch(body.imageBase64);
        const blob = await res.blob();
        const file = new File([blob], `catch-reward-${String(body.tierId || Date.now())}.png`, {
          type: blob.type || 'image/png',
        });
        const url = await catchAuth.onUploadMedia(file);
        if (url) return { success: true, data: { imageUrl: url } };
      } catch {
        // fallback to dataUrl below
      }
    }
    return { success: true, data: { imageUrl: body.imageBase64 } };
  }
  return { success: true, data: {} };
}
