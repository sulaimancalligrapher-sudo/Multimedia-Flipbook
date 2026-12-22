import type {
  CatchExercise,
  CatchHistoryItem,
  CatchLessonSubject,
} from '../types/flipbook';

const ARABIC_DIACRITICS_REGEX = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED]/g;
const TATWEEL_REGEX = /\u0640/g;

export function normalizeCatchText(input: string, ignoreDiacritics = true): string {
  let out = String(input || '').trim();
  if (ignoreDiacritics) out = out.replace(ARABIC_DIACRITICS_REGEX, '');
  return out
    .replace(TATWEEL_REGEX, '')
    .replace(/[إأآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/\s+/g, ' ')
    .trim();
}

export function splitCatchTargetTokens(targetText: string): string[] {
  const clean = String(targetText || '').replace(/\|/g, '').trim();
  if (!clean) return [];
  if (clean.includes(' ')) {
    return clean.split(/\s+/).filter(Boolean);
  }
  return Array.from(clean);
}

export function parseCatchPoolTokens(scrambledPool: string, fallbackTarget = ''): string[] {
  const raw = String(scrambledPool || '').trim();
  if (!raw) return splitCatchTargetTokens(fallbackTarget);
  if (raw.includes('|')) {
    return raw.split('|').map((s) => s.trim()).filter(Boolean);
  }
  if (raw.includes('،') || raw.includes(',')) {
    return raw.split(/[،,]/).map((s) => s.trim()).filter(Boolean);
  }
  return raw.split(/\s+/).map((s) => s.trim()).filter(Boolean);
}

export function generateCatchPool(targetText: string, extraDistractors = 3): string {
  const targetTokens = splitCatchTargetTokens(targetText);
  const isWordMode = targetText.trim().includes(' ');
  const letterDistractors = ['ب', 'ت', 'ج', 'د', 'ر', 'س', 'ص', 'ع', 'ف', 'ق', 'ك', 'ل', 'م', 'ن', 'ه', 'و'];
  const wordDistractors = ['في', 'من', 'إلى', 'على', 'هذا', 'كتاب', 'قلم', 'مدرسة', 'جميل', 'بيت'];
  const pool = [...targetTokens];
  const src = isWordMode ? wordDistractors : letterDistractors;
  let added = 0;
  for (const cand of src) {
    if (added >= extraDistractors) break;
    if (!targetTokens.includes(cand)) {
      pool.push(cand);
      added++;
    }
  }
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.join(' | ');
}

export function formatCatchFormulaString(percentage: number, mistakes: number): string {
  const pct = Math.max(0, Math.min(100, Math.round(percentage)));
  if (pct >= 100 && mistakes === 0) return `(صحيح من أول محاولة = ${pct}%)`;
  if (mistakes > 0) return `(صيد مكتمل - أخطاء ${mistakes} = ${pct}%)`;
  return `(نتيجة الصيد = ${pct}%)`;
}

export async function fetchCatchSubjects(): Promise<{
  success: boolean;
  subjects: CatchLessonSubject[];
  error?: string;
}> {
  try {
    const res = await fetch('/api/catch?action=exercises');
    const data = (await res.json()) as {
      success?: boolean;
      subjects?: CatchLessonSubject[];
      error?: string;
    };
    return {
      success: Boolean(data.success),
      subjects: Array.isArray(data.subjects) ? data.subjects : [],
      error: data.error,
    };
  } catch {
    return { success: false, subjects: [], error: 'تعذر الاتصال بالخادم لجلب تمارين تحدي الصيد' };
  }
}

export async function fetchCatchHistory(
  token: string,
  studentId?: string
): Promise<{ success: boolean; history: CatchHistoryItem[]; error?: string }> {
  try {
    const qs = new URLSearchParams({ action: 'history' });
    if (studentId) qs.set('studentId', studentId);
    const res = await fetch(`/api/catch?${qs.toString()}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const data = (await res.json()) as {
      success?: boolean;
      history?: CatchHistoryItem[];
      error?: string;
    };
    return {
      success: Boolean(data.success),
      history: Array.isArray(data.history) ? data.history : [],
      error: data.error,
    };
  } catch {
    return { success: false, history: [], error: 'تعذر جلب سجل تحدي الصيد' };
  }
}

export async function saveCatchExerciseAdmin(
  adminToken: string,
  subjectName: string,
  exercise: CatchExercise
): Promise<{
  success: boolean;
  subjects?: CatchLessonSubject[];
  error?: string;
  reauthRequired?: boolean;
}> {
  const res = await fetch('/api/catch', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
    },
    body: JSON.stringify({ action: 'saveExercise', subjectName, exercise }),
  });
  return (await res.json()) as {
    success: boolean;
    subjects?: CatchLessonSubject[];
    error?: string;
    reauthRequired?: boolean;
  };
}

export async function deleteCatchExerciseAdmin(
  adminToken: string,
  subjectName: string,
  exerciseNumber: number
): Promise<{
  success: boolean;
  subjects?: CatchLessonSubject[];
  error?: string;
  reauthRequired?: boolean;
}> {
  const res = await fetch('/api/catch', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
    },
    body: JSON.stringify({ action: 'deleteExercise', subjectName, exerciseNumber }),
  });
  return (await res.json()) as {
    success: boolean;
    subjects?: CatchLessonSubject[];
    error?: string;
    reauthRequired?: boolean;
  };
}

export async function manageCatchSubjectAdmin(
  adminToken: string,
  payload:
    | { op: 'rename'; subjectName: string; newName: string }
    | { op: 'delete'; subjectName: string }
    | { op: 'reorder'; orderedNames: string[] }
): Promise<{
  success: boolean;
  subjects?: CatchLessonSubject[];
  error?: string;
  reauthRequired?: boolean;
}> {
  const res = await fetch('/api/catch', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
    },
    body: JSON.stringify({ action: 'manageSubject', ...payload }),
  });
  return (await res.json()) as {
    success: boolean;
    subjects?: CatchLessonSubject[];
    error?: string;
    reauthRequired?: boolean;
  };
}

export async function submitCatchAnswerOnServer(
  subscriberToken: string,
  payload: {
    subjectName: string;
    exerciseNumber: number;
    studentAnswer: string;
    percentage: number;
    completedCountInSubject: number;
    totalExercisesInSubject: number;
    overallPercentage: number;
    formulaString: string;
  }
): Promise<{
  success: boolean;
  completionStatus?: string;
  formulaString?: string;
  error?: string;
}> {
  const res = await fetch('/api/catch', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${subscriberToken}`,
    },
    body: JSON.stringify({ action: 'submitAnswer', ...payload }),
  });
  return (await res.json()) as {
    success: boolean;
    completionStatus?: string;
    formulaString?: string;
    error?: string;
  };
}
