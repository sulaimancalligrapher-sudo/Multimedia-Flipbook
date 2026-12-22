import type {
  PronunciationCard,
  PronunciationHistoryItem,
  PronunciationLessonSubject,
} from '../types/flipbook';

export async function fetchPronunciationSubjects(): Promise<{
  success: boolean;
  subjects: PronunciationLessonSubject[];
  error?: string;
}> {
  try {
    const res = await fetch('/api/pronunciation?action=cards');
    const data = (await res.json()) as {
      success?: boolean;
      subjects?: PronunciationLessonSubject[];
      error?: string;
    };
    return {
      success: Boolean(data.success),
      subjects: Array.isArray(data.subjects) ? data.subjects : [],
      error: data.error,
    };
  } catch {
    return {
      success: false,
      subjects: [],
      error: 'تعذر الاتصال بالخادم لجلب بطاقات النطق والمفردات',
    };
  }
}

export async function fetchPronunciationHistory(
  token: string,
  studentId?: string
): Promise<{ success: boolean; history: PronunciationHistoryItem[]; error?: string }> {
  try {
    const qs = new URLSearchParams({ action: 'history' });
    if (studentId) qs.set('studentId', studentId);
    const res = await fetch(`/api/pronunciation?${qs.toString()}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const data = (await res.json()) as {
      success?: boolean;
      history?: PronunciationHistoryItem[];
      error?: string;
    };
    return {
      success: Boolean(data.success),
      history: Array.isArray(data.history) ? data.history : [],
      error: data.error,
    };
  } catch {
    return { success: false, history: [], error: 'تعذر جلب سجل النطق والمفردات' };
  }
}

export async function savePronunciationCardAdmin(
  adminToken: string,
  subjectName: string,
  card: PronunciationCard
): Promise<{
  success: boolean;
  subjects?: PronunciationLessonSubject[];
  error?: string;
  reauthRequired?: boolean;
}> {
  const res = await fetch('/api/pronunciation', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
    },
    body: JSON.stringify({
      action: 'saveCard',
      subjectName,
      card,
    }),
  });
  return (await res.json()) as {
    success: boolean;
    subjects?: PronunciationLessonSubject[];
    error?: string;
    reauthRequired?: boolean;
  };
}

export async function deletePronunciationCardAdmin(
  adminToken: string,
  subjectName: string,
  cardNumber: number
): Promise<{
  success: boolean;
  subjects?: PronunciationLessonSubject[];
  error?: string;
  reauthRequired?: boolean;
}> {
  const res = await fetch('/api/pronunciation', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
    },
    body: JSON.stringify({
      action: 'deleteCard',
      subjectName,
      cardNumber,
    }),
  });
  return (await res.json()) as {
    success: boolean;
    subjects?: PronunciationLessonSubject[];
    error?: string;
    reauthRequired?: boolean;
  };
}

export async function submitPronunciationRecording(
  subscriberToken: string,
  payload: {
    subjectName: string;
    cardNumber: number;
    word: string;
    blob: Blob;
    spokenText?: string;
    selfScore?: number;
    grade?: string;
    notes?: string;
  }
): Promise<{ success: boolean; audioLink?: string; error?: string }> {
  const base64Data = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const idx = result.indexOf(',');
      resolve(idx >= 0 ? result.slice(idx + 1) : result);
    };
    reader.onerror = () => reject(new Error('تعذر قراءة التسجيل الصوتي'));
    reader.readAsDataURL(payload.blob);
  });

  const mimeType = payload.blob.type || 'audio/webm';
  const ext = mimeType.includes('mp4') ? 'm4a' : 'webm';
  const fileName = `pron-${Date.now()}.${ext}`;

  const res = await fetch('/api/pronunciation', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${subscriberToken}`,
    },
    body: JSON.stringify({
      action: 'submitRecording',
      subjectName: payload.subjectName,
      cardNumber: payload.cardNumber,
      word: payload.word,
      mimeType,
      fileName,
      base64Data,
      spokenText: payload.spokenText || '',
      selfScore: payload.selfScore ?? 0,
      grade: payload.grade || 'تم الإرسال',
      notes: payload.notes || '',
    }),
  });
  return (await res.json()) as { success: boolean; audioLink?: string; error?: string };
}

export async function managePronunciationSubjectAdmin(
  adminToken: string,
  payload:
    | { op: 'rename'; subjectName: string; newName: string }
    | { op: 'delete'; subjectName: string }
    | { op: 'reorder'; orderedNames: string[] }
): Promise<{
  success: boolean;
  subjects?: PronunciationLessonSubject[];
  error?: string;
  reauthRequired?: boolean;
}> {
  const res = await fetch('/api/pronunciation', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
    },
    body: JSON.stringify({ action: 'manageSubject', ...payload }),
  });
  return (await res.json()) as {
    success: boolean;
    subjects?: PronunciationLessonSubject[];
    error?: string;
    reauthRequired?: boolean;
  };
}

export const DEFAULT_PRONUNCIATION_CATEGORIES = ['الكلمة', 'الحرف', 'الجملة'];
const PRONUNCIATION_CATEGORIES_KEY = 'flipbook_pronunciation_categories_v1';

export function loadLocalPronunciationCategories(): string[] {
  try {
    const raw = localStorage.getItem(PRONUNCIATION_CATEGORIES_KEY);
    if (!raw) return [...DEFAULT_PRONUNCIATION_CATEGORIES];
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      const cleaned = parsed.map((c) => String(c || '').trim()).filter(Boolean);
      if (cleaned.length > 0) return Array.from(new Set(cleaned));
    }
  } catch {
    // ignore storage errors
  }
  return [...DEFAULT_PRONUNCIATION_CATEGORIES];
}

export function saveLocalPronunciationCategories(categories: string[]): string[] {
  const cleaned = Array.from(
    new Set(categories.map((c) => String(c || '').trim()).filter(Boolean))
  );
  const finalList = cleaned.length > 0 ? cleaned : [...DEFAULT_PRONUNCIATION_CATEGORIES];
  try {
    localStorage.setItem(PRONUNCIATION_CATEGORIES_KEY, JSON.stringify(finalList));
  } catch {
    // ignore storage errors
  }
  return finalList;
}

export async function fetchPronunciationCategories(): Promise<string[]> {
  try {
    const res = await fetch('/api/pronunciation?action=categories');
    const data = (await res.json()) as { success?: boolean; categories?: string[] };
    if (data.success && Array.isArray(data.categories) && data.categories.length > 0) {
      return saveLocalPronunciationCategories(data.categories);
    }
  } catch {
    // fallback to local cache
  }
  return loadLocalPronunciationCategories();
}

export async function savePronunciationCategoriesAdmin(
  adminToken: string,
  categories: string[]
): Promise<{ success: boolean; categories: string[]; error?: string }> {
  const localSaved = saveLocalPronunciationCategories(categories);
  try {
    const res = await fetch('/api/pronunciation', {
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
      return { success: true, categories: saveLocalPronunciationCategories(data.categories) };
    }
    return { success: Boolean(data.success), categories: localSaved, error: data.error };
  } catch {
    return { success: true, categories: localSaved };
  }
}

