import type {
  DictationExercise,
  DictationExerciseMode,
  DictationHistoryItem,
  DictationLessonSubject,
} from '../types/flipbook';

export function normalizeArabicForDictation(input: string, ignoreDiacritics = true): string {
  let out = String(input || '').trim();
  if (ignoreDiacritics) {
    out = out.replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED]/g, '');
  }
  out = out
    .replace(/\u0640/g, '') // tatweel
    .replace(/[إأآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[.,،؛:!?؟"'()[\]{}\-–—]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return out;
}

export function splitDictationTokens(targetText: string, mode: DictationExerciseMode): string[] {
  const clean = String(targetText || '').trim();
  if (!clean) return [];
  if (mode === 'arrange_letters') {
    return Array.from(clean.replace(/\s+/g, ''));
  }
  return clean.split(/\s+/).filter(Boolean);
}

/**
 * Parse Col "الحروف والكلمات المشتتة" from spoke-2 sheet "كلمات".
 * Supports:
 * - "( ـس ) نهاية ( ـسـ ) وسط ( ف ) مفرد"
 * - Pipe-separated tokens: "المدرسة | ذهب | إلى | محمد"
 * - Space-separated tokens: "ب ا ب ف ر"
 */
export function parseScrambledPoolEntries(
  scrambledPool: string
): Array<{ text: string; label?: string }> {
  let raw = String(scrambledPool || '').trim();
  if (!raw) return [];
  if (/^\(\s*\(/.test(raw) && raw.endsWith(')')) {
    raw = raw.slice(1, -1).trim();
  }
  const hasParenSyntax = /\(\s*[^()]+\s*\)/.test(raw);
  const out: Array<{ text: string; label?: string }> = [];
  if (hasParenSyntax) {
    if (raw.includes('|')) {
      for (const chunk of raw.split('|').map((c) => c.trim()).filter(Boolean)) {
        const m = chunk.match(/^\(\s*([^()]+?)\s*\)(?:\s*(.*))?$/);
        if (m && m[1].trim()) {
          out.push({ text: m[1].trim(), label: m[2]?.trim() || undefined });
        } else {
          out.push({ text: chunk });
        }
      }
      return out;
    }
    const parenRegex =
      /\(\s*([^()]+?)\s*\)(?:\s*(مفردة|مفرد|منفردة|منفرد|منفصلة|منفصل|بداية|أول الكلمة|اول الكلمة|أول|اول|وسط الكلمة|وسطية|وسط|منتصف|نهاية|آخر الكلمة|اخر الكلمة|آخر|اخر))?/g;
    let match: RegExpExecArray | null;
    while ((match = parenRegex.exec(raw)) !== null) {
      const text = match[1].trim();
      if (text) out.push({ text, label: match[2]?.trim() || undefined });
    }
    if (out.length > 0) return out;
  }
  const sep = raw.includes('|') ? '|' : /\s+/;
  return raw
    .split(sep)
    .map((t) => t.trim())
    .filter(Boolean)
    .map((text) => ({ text }));
}

export function formatDictationFormulaString(
  percentage: number,
  wrongAttempts: number
): string {
  const pct = Math.max(0, Math.min(100, Math.round(percentage)));
  if (pct >= 100 && wrongAttempts <= 0) {
    return `(صحيح من أول محاولة = ${pct}%)`;
  }
  if (wrongAttempts > 0) {
    return `(صحيح - أخطاء التحقق ${wrongAttempts} = ${pct}%)`;
  }
  return `(تمت الإجابة - النتيجة = ${pct}%)`;
}

export function computeDictationScore(
  studentAnswer: string,
  targetText: string,
  mode: DictationExerciseMode,
  ignoreDiacritics = true
): { percentage: number; isExact: boolean } {
  const a = normalizeArabicForDictation(studentAnswer, ignoreDiacritics);
  const b = normalizeArabicForDictation(targetText, ignoreDiacritics);
  if (!b) return { percentage: 0, isExact: false };
  if (a === b) return { percentage: 100, isExact: true };
  if (!a) return { percentage: 0, isExact: false };

  if (mode === 'arrange_words') {
    const aw = a.split(' ');
    const bw = b.split(' ');
    let match = 0;
    const maxLen = Math.max(aw.length, bw.length);
    for (let i = 0; i < Math.min(aw.length, bw.length); i++) {
      if (aw[i] === bw[i]) match++;
    }
    return { percentage: Math.round((match / Math.max(1, maxLen)) * 100), isExact: false };
  }

  // Levenshtein distance similarity for letters / typing
  const m = a.length;
  const n = b.length;
  const dp: number[] = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= n; j++) {
      const temp = dp[j];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost);
      prev = temp;
    }
  }
  const dist = dp[n];
  const pct = Math.max(0, Math.round((1 - dist / Math.max(m, n)) * 100));
  return { percentage: pct, isExact: false };
}

export function getDictationModeLabel(mode: DictationExerciseMode): string {
  switch (mode) {
    case 'arrange_letters':
      return 'ترتيب الحروف';
    case 'type_dictation':
      return 'إملاء كتابي';
    default:
      return 'ترتيب الكلمات';
  }
}

export async function fetchDictationSubjects(): Promise<{
  success: boolean;
  subjects: DictationLessonSubject[];
  error?: string;
}> {
  try {
    const res = await fetch('/api/dictation?action=exercises');
    const data = (await res.json()) as {
      success?: boolean;
      subjects?: DictationLessonSubject[];
      error?: string;
    };
    return {
      success: Boolean(data.success),
      subjects: Array.isArray(data.subjects) ? data.subjects : [],
      error: data.error,
    };
  } catch {
    return { success: false, subjects: [], error: 'تعذر الاتصال بالخادم لجلب تمارين الإملاء والترتيب' };
  }
}

export async function fetchDictationHistory(
  token: string,
  studentId?: string
): Promise<{ success: boolean; history: DictationHistoryItem[]; error?: string }> {
  try {
    const qs = new URLSearchParams({ action: 'history' });
    if (studentId) qs.set('studentId', studentId);
    const res = await fetch(`/api/dictation?${qs.toString()}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const data = (await res.json()) as {
      success?: boolean;
      history?: DictationHistoryItem[];
      error?: string;
    };
    return {
      success: Boolean(data.success),
      history: Array.isArray(data.history) ? data.history : [],
      error: data.error,
    };
  } catch {
    return { success: false, history: [], error: 'تعذر جلب سجل الإملاء والترتيب' };
  }
}

export async function saveDictationExerciseAdmin(
  adminToken: string,
  subjectName: string,
  exercise: DictationExercise
): Promise<{
  success: boolean;
  subjects?: DictationLessonSubject[];
  error?: string;
  reauthRequired?: boolean;
}> {
  const res = await fetch('/api/dictation', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
    },
    body: JSON.stringify({
      action: 'saveExercise',
      subjectName,
      exercise,
    }),
  });
  return (await res.json()) as {
    success: boolean;
    subjects?: DictationLessonSubject[];
    error?: string;
    reauthRequired?: boolean;
  };
}

export async function deleteDictationExerciseAdmin(
  adminToken: string,
  subjectName: string,
  exerciseNumber: number
): Promise<{
  success: boolean;
  subjects?: DictationLessonSubject[];
  error?: string;
  reauthRequired?: boolean;
}> {
  const res = await fetch('/api/dictation', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
    },
    body: JSON.stringify({
      action: 'deleteExercise',
      subjectName,
      exerciseNumber,
    }),
  });
  return (await res.json()) as {
    success: boolean;
    subjects?: DictationLessonSubject[];
    error?: string;
    reauthRequired?: boolean;
  };
}

export async function submitDictationAnswerOnServer(
  subscriberToken: string,
  payload: {
    subjectName: string;
    exerciseNumber: number;
    targetText: string;
    studentAnswer: string;
    percentage: number;
    mode: DictationExerciseMode;
    modeLabel: string;
    completedCountInSubject: number;
    totalExercisesInSubject: number;
    overallPercentage: number;
    formulaString?: string;
  }
): Promise<{
  success: boolean;
  completionStatus?: string;
  formulaString?: string;
  message?: string;
  error?: string;
}> {
  const res = await fetch('/api/dictation', {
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
    message?: string;
    error?: string;
  };
}
