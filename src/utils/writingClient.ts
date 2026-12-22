import type {
  WritingHistoryItem,
  WritingLesson,
  WritingLessonSubject,
} from '../types/flipbook';

export const DEFAULT_WRITING_CATEGORIES = ['حرف', 'كلمة', 'جملة'];
const WRITING_CATEGORIES_KEY = 'flipbook_writing_categories_v1';

export function loadLocalWritingCategories(): string[] {
  try {
    const raw = localStorage.getItem(WRITING_CATEGORIES_KEY);
    if (!raw) return [...DEFAULT_WRITING_CATEGORIES];
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      const cleaned = parsed.map((c) => String(c || '').trim()).filter(Boolean);
      if (cleaned.length > 0) return Array.from(new Set(cleaned));
    }
  } catch {
    // ignore storage errors
  }
  return [...DEFAULT_WRITING_CATEGORIES];
}

export function saveLocalWritingCategories(categories: string[]): string[] {
  const cleaned = Array.from(
    new Set(categories.map((c) => String(c || '').trim()).filter(Boolean))
  );
  const finalList = cleaned.length > 0 ? cleaned : [...DEFAULT_WRITING_CATEGORIES];
  try {
    localStorage.setItem(WRITING_CATEGORIES_KEY, JSON.stringify(finalList));
  } catch {
    // ignore storage errors
  }
  return finalList;
}

export async function fetchWritingCategories(): Promise<string[]> {
  try {
    const res = await fetch('/api/writing?action=categories');
    const data = (await res.json()) as { success?: boolean; categories?: string[] };
    if (data.success && Array.isArray(data.categories) && data.categories.length > 0) {
      return saveLocalWritingCategories(data.categories);
    }
  } catch {
    // fallback to local cache
  }
  return loadLocalWritingCategories();
}

export async function saveWritingCategoriesAdmin(
  adminToken: string,
  categories: string[]
): Promise<{ success: boolean; categories: string[]; error?: string }> {
  const localSaved = saveLocalWritingCategories(categories);
  try {
    const res = await fetch('/api/writing', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ action: 'saveCategories', categories: localSaved }),
    });
    const data = (await res.json()) as {
      success?: boolean;
      categories?: string[];
      error?: string;
    };
    if (data.success && Array.isArray(data.categories)) {
      return { success: true, categories: saveLocalWritingCategories(data.categories) };
    }
    return { success: Boolean(data.success), categories: localSaved, error: data.error };
  } catch {
    return { success: true, categories: localSaved };
  }
}

export async function fetchWritingSubjects(): Promise<{
  success: boolean;
  subjects: WritingLessonSubject[];
  error?: string;
}> {
  try {
    const res = await fetch('/api/writing?action=lessons');
    const data = (await res.json()) as {
      success?: boolean;
      subjects?: WritingLessonSubject[];
      error?: string;
    };
    return {
      success: Boolean(data.success),
      subjects: Array.isArray(data.subjects) ? data.subjects : [],
      error: data.error,
    };
  } catch {
    return { success: false, subjects: [], error: 'تعذر الاتصال بالخادم لجلب دروس الكتابة' };
  }
}

export async function fetchWritingHistory(
  token: string,
  studentId?: string
): Promise<{ success: boolean; history: WritingHistoryItem[]; error?: string }> {
  try {
    const qs = new URLSearchParams({ action: 'history' });
    if (studentId) qs.set('studentId', studentId);
    const res = await fetch(`/api/writing?${qs.toString()}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const data = (await res.json()) as {
      success?: boolean;
      history?: WritingHistoryItem[];
      error?: string;
    };
    return {
      success: Boolean(data.success),
      history: Array.isArray(data.history) ? data.history : [],
      error: data.error,
    };
  } catch {
    return { success: false, history: [], error: 'تعذر جلب سجل الكتابة' };
  }
}

export async function saveWritingLessonAdmin(
  adminToken: string,
  subjectName: string,
  lesson: WritingLesson
): Promise<{
  success: boolean;
  subjects?: WritingLessonSubject[];
  error?: string;
  reauthRequired?: boolean;
}> {
  const res = await fetch('/api/writing', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
    },
    body: JSON.stringify({ action: 'saveLesson', subjectName, lesson }),
  });
  return (await res.json()) as {
    success: boolean;
    subjects?: WritingLessonSubject[];
    error?: string;
    reauthRequired?: boolean;
  };
}

export async function deleteWritingLessonAdmin(
  adminToken: string,
  subjectName: string,
  lessonNumber: number
): Promise<{
  success: boolean;
  subjects?: WritingLessonSubject[];
  error?: string;
  reauthRequired?: boolean;
}> {
  const res = await fetch('/api/writing', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
    },
    body: JSON.stringify({ action: 'deleteLesson', subjectName, lessonNumber }),
  });
  return (await res.json()) as {
    success: boolean;
    subjects?: WritingLessonSubject[];
    error?: string;
    reauthRequired?: boolean;
  };
}

export async function manageWritingSubjectAdmin(
  adminToken: string,
  payload:
    | { op: 'rename'; subjectName: string; newName: string }
    | { op: 'delete'; subjectName: string }
    | { op: 'reorder'; orderedNames: string[] }
): Promise<{
  success: boolean;
  subjects?: WritingLessonSubject[];
  error?: string;
  reauthRequired?: boolean;
}> {
  const res = await fetch('/api/writing', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
    },
    body: JSON.stringify({ action: 'manageSubject', ...payload }),
  });
  return (await res.json()) as {
    success: boolean;
    subjects?: WritingLessonSubject[];
    error?: string;
    reauthRequired?: boolean;
  };
}

export async function submitWritingDrawing(
  subscriberToken: string,
  payload: {
    subjectName: string;
    lessonNumber: number;
    category: string;
    text: string;
    dataUrl: string;
    score: number;
    details: string;
  }
): Promise<{ success: boolean; imageLink?: string; error?: string }> {
  const idx = payload.dataUrl.indexOf(',');
  const base64Data = idx >= 0 ? payload.dataUrl.slice(idx + 1) : payload.dataUrl;
  const fileName = `writing-${Date.now()}.png`;

  const res = await fetch('/api/writing', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${subscriberToken}`,
    },
    body: JSON.stringify({
      action: 'submitDrawing',
      subjectName: payload.subjectName,
      lessonNumber: payload.lessonNumber,
      category: payload.category,
      text: payload.text,
      mimeType: 'image/png',
      fileName,
      base64Data,
      score: payload.score,
      details: payload.details,
      status: 'تم الإرسال',
    }),
  });
  return (await res.json()) as { success: boolean; imageLink?: string; error?: string };
}

export async function fetchWritingARRewards(): Promise<{
  success: boolean;
  rewards: import('../types/flipbook').ARRewardTier[];
  error?: string;
}> {
  try {
    const res = await fetch('/api/writing?action=arRewards');
    const data = (await res.json()) as {
      success?: boolean;
      rewards?: import('../types/flipbook').ARRewardTier[];
      error?: string;
    };
    return {
      success: Boolean(data.success),
      rewards: Array.isArray(data.rewards) ? data.rewards : [],
      error: data.error,
    };
  } catch {
    return { success: false, rewards: [], error: 'تعذر جلب مكافآت الواقع المعزز' };
  }
}

export async function saveWritingARRewardsAdmin(
  adminToken: string,
  rewards: import('../types/flipbook').ARRewardTier[]
): Promise<{
  success: boolean;
  rewards?: import('../types/flipbook').ARRewardTier[];
  error?: string;
  reauthRequired?: boolean;
}> {
  const res = await fetch('/api/writing', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
    },
    body: JSON.stringify({ action: 'saveARRewards', rewards }),
  });
  return (await res.json()) as {
    success: boolean;
    rewards?: import('../types/flipbook').ARRewardTier[];
    error?: string;
    reauthRequired?: boolean;
  };
}

export function getArabicStepOrdinal(num: number): string {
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
  };
  return ordinals[num] || `الخطوة ${num}`;
}

export function parseWritingStepsSafe(
  raw?: string | import('../types/flipbook').WritingLessonStep[]
): import('../types/flipbook').WritingLessonStep[] {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw;
  const trimmed = String(raw).trim();
  if (!trimmed || (trimmed[0] !== '[' && trimmed[0] !== '{')) return [];
  try {
    const parsed = JSON.parse(trimmed);
    if (Array.isArray(parsed)) return parsed;
    if (parsed && Array.isArray(parsed.steps)) return parsed.steps;
  } catch {
    // ignore invalid JSON (may be plain text hint)
  }
  return [];
}

export interface WritingBoardPreferences {
  defaultBoardStyle: import('../types/flipbook').WritingBoardStyle;
  defaultGuideColor: 'yellow' | 'green' | 'white' | 'cyan' | 'black';
  compositeCameraInSubmission: boolean; // default true per user decision
}

const BOARD_PREFS_KEY = 'flipbook_writing_board_prefs_v1';

export const DEFAULT_WRITING_BOARD_PREFS: WritingBoardPreferences = {
  defaultBoardStyle: 'grid',
  defaultGuideColor: 'yellow',
  compositeCameraInSubmission: true,
};

export function loadWritingBoardPrefs(): WritingBoardPreferences {
  try {
    const raw = localStorage.getItem(BOARD_PREFS_KEY);
    if (!raw) return { ...DEFAULT_WRITING_BOARD_PREFS };
    const parsed = JSON.parse(raw) as Partial<WritingBoardPreferences>;
    return {
      defaultBoardStyle: parsed.defaultBoardStyle || 'grid',
      defaultGuideColor: parsed.defaultGuideColor || 'yellow',
      compositeCameraInSubmission:
        typeof parsed.compositeCameraInSubmission === 'boolean'
          ? parsed.compositeCameraInSubmission
          : true,
    };
  } catch {
    return { ...DEFAULT_WRITING_BOARD_PREFS };
  }
}

export function saveWritingBoardPrefs(prefs: WritingBoardPreferences): void {
  try {
    localStorage.setItem(BOARD_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // ignore storage errors
  }
}
