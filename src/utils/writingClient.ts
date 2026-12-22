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
