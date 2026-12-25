/**
 * Self-contained local sheetService for the Flipbook AR Writing module.
 * Talks EXCLUSIVELY to THIS app's own `/api/writing` endpoints (zero external spoke-2 URLs!).
 */
import type { DrawingTemplate, LessonDifficulty, LessonStep } from '../types/drawing';
import type { ARRewardTier } from './arRewardsService';
import { splitARRewardsPayload } from './arRewardsService';
import {
  deleteWritingLessonAdmin,
  fetchWritingARRewards,
  fetchWritingSubjects,
  saveWritingARRewardsAdmin,
  saveWritingLessonAdmin,
  submitWritingDrawing,
} from '../../utils/writingClient';
import {
  subjectsToTemplates,
  templateToLesson,
} from '../bridge/types';

export const DEFAULT_SHEET_URL = '/api/writing';
const LOCAL_TEMPLATES_KEY = 'flipbook_ar_writing_templates_cache_v1';

export interface SheetSyncStatus {
  connected: boolean;
  lastSynced?: string;
  count?: number;
  error?: string;
}

export interface RegistrantUser {
  id: string;
  name: string;
  programId?: string;
  classroomId?: string;
  photoUrl?: string;
}

export const DEFAULT_SAMPLE_REGISTRANTS: RegistrantUser[] = [];

export function getArabicOrdinal(num: number): string {
  const ordinals: Record<number, string> = {
    1: 'الخطوة الأولى',
    2: 'الخطوة الثانية',
    3: 'الخطوة الثالثة',
    4: 'الخطوة الرابعة',
    5: 'الخطوة الخامسة',
    6: 'الخطوة السادسة',
    7: 'الخطوة السابعة',
    8: 'الخطوة الثامنة',
    9: 'الخطوة التاسعة',
    10: 'الخطوة العاشرة',
    11: 'الخطوة الحادية عشرة',
    12: 'الخطوة الثانية عشرة',
    13: 'الخطوة الثالثة عشرة',
    14: 'الخطوة الرابعة عشرة',
    15: 'الخطوة الخامسة عشرة',
  };
  return ordinals[num] || `الخطوة ${num}`;
}

export function getArabicDrawingOrdinal(num: number): string {
  const ordinals: Record<number, string> = {
    1: 'الأولى',
    2: 'الثانية',
    3: 'الثالثة',
    4: 'الرابعة',
    5: 'الخامسة',
    6: 'السادسة',
    7: 'السابعة',
    8: 'الثامنة',
    9: 'التاسعة',
    10: 'العاشرة',
    11: 'الحادية عشرة',
    12: 'الثانية عشرة',
    13: 'الثالثة عشرة',
    14: 'الرابعة عشرة',
    15: 'الخامسة عشرة',
  };
  return ordinals[num] || `رقم ${num}`;
}

export function getStepAudioPrompt(step: LessonStep): string {
  if (step.audioHint && step.audioHint.trim()) {
    const hint = step.audioHint.trim();
    if (/^\d+$/.test(hint)) return getArabicOrdinal(parseInt(hint, 10));
    return hint.replace(/(?:الخطوة|خطوة)\s*(\d+)/g, (_, d) =>
      getArabicOrdinal(parseInt(d, 10))
    );
  }
  return getArabicOrdinal(step.stepNumber);
}

export function parseStepsData(raw: unknown): LessonStep[] {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw as LessonStep[];
  if (typeof raw === 'object' && Array.isArray((raw as { steps?: unknown }).steps)) {
    return (raw as { steps: LessonStep[] }).steps;
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed || trimmed === 'سهل' || trimmed === 'متوسط' || trimmed === 'متقدم' || trimmed === 'صعب') {
      return [];
    }
    try {
      let parsed = JSON.parse(trimmed);
      if (typeof parsed === 'string') {
        try {
          parsed = JSON.parse(parsed);
        } catch {
          // ignore
        }
      }
      if (Array.isArray(parsed)) return parsed as LessonStep[];
      if (parsed && Array.isArray((parsed as { steps?: unknown }).steps)) {
        return (parsed as { steps: LessonStep[] }).steps;
      }
    } catch {
      // ignore invalid JSON
    }
  }
  return [];
}

export function parseDifficultyField(raw: unknown): {
  difficulty: LessonDifficulty;
  hideDots: boolean;
  hideImage: boolean;
  hideAr: boolean;
  maxRetries: number;
  allowRetry: boolean;
} {
  const str = String(raw || 'سهل').trim();
  const hideDots =
    str.includes('بدون_نقاط') || str.includes('إخفاء_النقاط') || str.includes('no_dots');
  const hideImage =
    str.includes('بدون_صورة') || str.includes('اختبار_ذاكرة') || str.includes('no_image');
  const hideAr =
    str.includes('بدون_AR') || str.includes('إخفاء_AR') || str.includes('no_ar') || str.includes('بدون_كاميرا');
  let baseDifficulty: LessonDifficulty = 'سهل';
  if (str.includes('متقدم') || str.includes('advanced') || str.includes('صعب')) {
    baseDifficulty = 'متقدم';
  } else if (str.includes('متوسط') || str.includes('normal') || str.includes('medium')) {
    baseDifficulty = 'متوسط';
  }
  let maxRetries = 3;
  if (
    str.includes('منع_الإعادة') ||
    str.includes('منع الإعادة') ||
    str.includes('منع_الاعادة') ||
    str.includes('no_retry')
  ) {
    maxRetries = 0;
  } else if (
    str.includes('إعادة_مفتوحة') ||
    str.includes('غير_محدود') ||
    str.includes('غير محدود') ||
    str.includes('unlimited')
  ) {
    maxRetries = -1;
  } else {
    const m = str.match(/(?:إعادة|اعادة|محاولات|retry)\s*[:=]?\s*(\d+)/i);
    if (m) {
      const parsed = parseInt(m[1], 10);
      if (!Number.isNaN(parsed)) maxRetries = Math.max(0, parsed);
    }
  }
  return {
    difficulty: baseDifficulty,
    hideDots,
    hideImage,
    hideAr,
    maxRetries,
    allowRetry: maxRetries !== 0,
  };
}

export function formatDifficultyField(
  difficulty: LessonDifficulty,
  hideDots?: boolean,
  hideImage?: boolean,
  maxRetries?: number,
  hideAr?: boolean
): string {
  const parts: string[] = [difficulty || 'سهل'];
  if (hideDots) parts.push('بدون_نقاط');
  if (hideImage) parts.push('بدون_صورة');
  if (hideAr) parts.push('بدون_AR');
  const effRetries =
    typeof maxRetries === 'number' && !Number.isNaN(maxRetries)
      ? maxRetries < 0
        ? -1
        : Math.floor(maxRetries)
      : 3;
  if (effRetries === 0) parts.push('منع_الإعادة');
  else if (effRetries < 0) parts.push('إعادة_مفتوحة');
  else parts.push(`إعادة:${effRetries}`);
  return parts.join('|');
}

interface SheetServiceAuthContext {
  adminToken?: string | null;
  subscriberToken?: string | null;
  isPreview?: boolean;
  onUploadMedia?: (file: File) => Promise<string | null>;
  onSubjectsUpdated?: (subjects: import('../../types/flipbook').WritingLessonSubject[]) => void;
}

class LocalFlipbookSheetService {
  private auth: SheetServiceAuthContext = {};

  public setAuthContext(ctx: SheetServiceAuthContext) {
    this.auth = { ...this.auth, ...ctx };
  }

  public getAdminToken(): string {
    return String(this.auth.adminToken || '');
  }

  public getStoredSheetUrl(): string {
    return DEFAULT_SHEET_URL;
  }

  public setStoredSheetUrl(_url: string): void {
    // Intentionally locked to this app's own local /api/writing endpoint
  }

  public setOverrideUrl(_url?: string): void {
    // Intentionally locked to this app's own local /api/writing endpoint
  }

  public saveLocalTemplates(templates: DrawingTemplate[]): void {
    try {
      localStorage.setItem(LOCAL_TEMPLATES_KEY, JSON.stringify(templates));
    } catch {
      // ignore storage errors
    }
  }

  public async fetchLessonsFromSheet(): Promise<{
    success: boolean;
    lessons: DrawingTemplate[];
    error?: string;
  }> {
    const res = await fetchWritingSubjects();
    if (!res.success) {
      return { success: false, lessons: [], error: res.error };
    }
    this.auth.onSubjectsUpdated?.(res.subjects);
    const lessons = subjectsToTemplates(res.subjects);
    this.saveLocalTemplates(lessons);
    return { success: true, lessons };
  }

  public async saveLessonToSheet(
    lesson: DrawingTemplate,
    _originalTitle?: string
  ): Promise<{ success: boolean; error?: string }> {
    const token = this.auth.adminToken;
    if (!token) return { success: false, error: 'يتطلب صلاحية المشرف لحفظ الدرس' };
    const topic = (lesson.topic || 'خط النسخ').trim() || 'خط النسخ';
    const mapped = templateToLesson(lesson, lesson.slotIndex || 1);
    const res = await saveWritingLessonAdmin(token, topic, mapped);
    if (res.success && res.subjects) {
      this.auth.onSubjectsUpdated?.(res.subjects);
      this.saveLocalTemplates(subjectsToTemplates(res.subjects));
    }
    return { success: res.success, error: res.error };
  }

  public async deleteLessonFromSheet(
    topic: string,
    title: string,
    _imageUrl?: string
  ): Promise<{ success: boolean; error?: string }> {
    const token = this.auth.adminToken;
    if (!token) return { success: false, error: 'يتطلب صلاحية المشرف لحذف الدرس' };
    const fetched = await fetchWritingSubjects();
    const subj = fetched.subjects.find((s) => s.subjectName === (topic || 'خط النسخ'));
    const target = subj?.lessons.find((l) => l.title === title);
    if (!target) {
      return { success: false, error: 'تعذر العثور على الدرس المطلوب حذفه' };
    }
    const res = await deleteWritingLessonAdmin(token, subj!.subjectName, target.lessonNumber);
    if (res.success && res.subjects) {
      this.auth.onSubjectsUpdated?.(res.subjects);
      this.saveLocalTemplates(subjectsToTemplates(res.subjects));
    }
    return { success: res.success, error: res.error };
  }

  public async syncAllLessonsToSheet(
    lessons: DrawingTemplate[]
  ): Promise<{ success: boolean; error?: string }> {
    const token = this.auth.adminToken;
    if (!token) return { success: false, error: 'يتطلب صلاحية المشرف لمزامنة الدروس' };
    const counters = new Map<string, number>();
    let lastSubjects: import('../../types/flipbook').WritingLessonSubject[] | undefined;
    for (const tpl of lessons) {
      const topic = (tpl.topic || 'خط النسخ').trim() || 'خط النسخ';
      const nextNum = (counters.get(topic) || 0) + 1;
      const slot = tpl.slotIndex && tpl.slotIndex > 0 ? tpl.slotIndex : nextNum;
      counters.set(topic, Math.max(nextNum, slot));
      const res = await saveWritingLessonAdmin(token, topic, templateToLesson({ ...tpl, slotIndex: slot }, slot));
      if (!res.success) return { success: false, error: res.error };
      if (res.subjects) lastSubjects = res.subjects;
    }
    if (lastSubjects) {
      this.auth.onSubjectsUpdated?.(lastSubjects);
      this.saveLocalTemplates(subjectsToTemplates(lastSubjects));
    }
    return { success: true };
  }

  public async submitLessonAnswer(payload: {
    studentId: string;
    studentName: string;
    topic: string;
    slotIndex: number;
    category: string;
    text: string;
    imageBase64: string;
    score: number;
    details: string;
    totalLessonsInTopic?: number;
  }): Promise<{
    success: boolean;
    imageUrl?: string;
    completionStatus?: string;
    driveError?: string;
    error?: string;
  }> {
    if (this.auth.isPreview || !this.auth.subscriberToken) {
      return {
        success: true,
        completionStatus: 'معاينة محلية',
      };
    }
    const res = await submitWritingDrawing(this.auth.subscriberToken, {
      subjectName: payload.topic,
      lessonNumber: payload.slotIndex,
      category: payload.category,
      text: payload.text,
      dataUrl: payload.imageBase64,
      score: payload.score,
      details: payload.details,
    });
    return {
      success: res.success,
      imageUrl: res.imageLink,
      completionStatus: res.success ? 'تم الإرسال' : undefined,
      error: res.error,
    };
  }

  public async fetchARRewardsFromSheet(): Promise<{
    success: boolean;
    rewards: ARRewardTier[];
    introReward?: ARRewardTier | null;
    needsScriptUpdate?: boolean;
    error?: string;
  }> {
    const res = await fetchWritingARRewards();
    if (!res.success) {
      return { success: false, rewards: [], introReward: null, error: res.error };
    }
    const { intro, tiers } = splitARRewardsPayload(res.rewards);
    return {
      success: true,
      rewards: tiers,
      introReward: intro,
    };
  }

  public async saveARRewardsToSheet(
    tiers: ARRewardTier[],
    introReward?: ARRewardTier | null
  ): Promise<{
    success: boolean;
    rewards?: ARRewardTier[];
    introReward?: ARRewardTier | null;
    needsScriptUpdate?: boolean;
    error?: string;
  }> {
    const token = this.auth.adminToken;
    if (!token) return { success: false, error: 'يتطلب صلاحية المشرف لحفظ المكافآت' };
    const allItems: ARRewardTier[] = introReward
      ? [{ ...introReward, id: '__ar_intro__', minScore: 0, maxScore: 0 }, ...tiers]
      : tiers;
    const res = await saveWritingARRewardsAdmin(token, allItems);
    if (!res.success) return { success: false, error: res.error };
    if (res.rewards && res.rewards.length > 0) {
      const { intro, tiers: syncedTiers } = splitARRewardsPayload(res.rewards);
      return { success: true, rewards: syncedTiers, introReward: intro };
    }
    return { success: true, rewards: tiers, introReward };
  }

  public async uploadARRewardImage(
    tierId: string,
    imageBase64: string
  ): Promise<{ success: boolean; imageUrl?: string; needsScriptUpdate?: boolean; error?: string }> {
    if (this.auth.onUploadMedia) {
      try {
        const res = await fetch(imageBase64);
        const blob = await res.blob();
        const file = new File([blob], `ar-reward-${tierId}-${Date.now()}.png`, {
          type: blob.type || 'image/png',
        });
        const url = await this.auth.onUploadMedia(file);
        if (url) return { success: true, imageUrl: url };
      } catch {
        // fallback below returns dataUrl for server upload on save
      }
    }
    // If no direct uploader, return the optimized base64 so saveARRewards uploads it to Drive via /api/writing
    return { success: true, imageUrl: imageBase64 };
  }
}

export const sheetService = new LocalFlipbookSheetService();
