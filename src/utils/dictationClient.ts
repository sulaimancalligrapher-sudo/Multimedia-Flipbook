import type {
  DictationExercise,
  DictationExerciseMode,
  DictationHistoryItem,
  DictationLessonSubject,
} from '../types/flipbook';

export type DictationQuestionType =
  | 'letters_word'
  | 'letters_sentence'
  | 'words_sentence'
  | 'fill_letter'
  | 'fill_word';

export interface AnswerSegment {
  kind: 'fixed' | 'blank';
  text: string;
  blankIndex?: number;
}

export interface ParsedAnswerBlanks {
  hasBlanks: boolean;
  segments: AnswerSegment[];
  expectedBlanks: string[];
}

const ARABIC_DIACRITICS_ONLY = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED]/g;
const TATWEEL_REGEX = /\u0640/g;

export function normalizeArabicForDictation(input: string, ignoreDiacritics = true): string {
  let out = String(input || '').trim();
  if (ignoreDiacritics) {
    out = out.replace(ARABIC_DIACRITICS_ONLY, '');
  }
  out = out
    .replace(TATWEEL_REGEX, '')
    .replace(/[إأآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[.,،؛:!?؟"'()[\]{}\-–—«»]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return out;
}

export function normalizeForDictationCompare(
  text: string,
  options: { stripSpaces?: boolean; ignoreDiacritics?: boolean } = {}
): string {
  const ignoreDiacritics = options.ignoreDiacritics !== false;
  let clean = normalizeArabicForDictation(text, ignoreDiacritics);
  if (options.stripSpaces) {
    clean = clean.replace(/\s+/g, '');
  }
  return clean;
}

export function inferPositionalLabel(glyph: string): string {
  const clean = String(glyph || '').trim();
  const startsTatweel = clean.startsWith('ـ');
  const endsTatweel = clean.endsWith('ـ');
  if (startsTatweel && endsTatweel) return 'وسط';
  if (endsTatweel) return 'بداية';
  if (startsTatweel) return 'نهاية';
  return 'مفرد';
}

function canonicalizePositionalLabel(rawLabel?: string, glyph?: string): string | undefined {
  const lbl = String(rawLabel || '').trim();
  if (!lbl) return undefined;
  if (lbl.includes('مفرد') || lbl.includes('منفرد') || lbl.includes('منفصل')) return 'مفرد';
  if (lbl.includes('بداية') || lbl.includes('اول') || lbl.includes('أول')) return 'بداية';
  if (lbl.includes('وسط') || lbl.includes('منتصف')) return 'وسط';
  if (lbl.includes('نهاية') || lbl.includes('اخر') || lbl.includes('آخر')) return 'نهاية';
  return lbl || (glyph ? inferPositionalLabel(glyph) : undefined);
}

export function splitDictationTokens(targetText: string, mode: DictationExerciseMode): string[] {
  const clean = String(targetText || '').replace(/\|/g, '').trim();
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
          const text = m[1].trim();
          out.push({ text, label: canonicalizePositionalLabel(m[2], text) });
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
      if (text) out.push({ text, label: canonicalizePositionalLabel(match[2], text) });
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

/**
 * Parse spoke-2 answer blanks encoded with pipes:
 * e.g. "ك|ـتـ|اب" -> fixed "ك", blank "ـتـ", fixed "اب"
 * e.g. "ذهب |محمد| إلى المدرسة" -> fixed "ذهب ", blank "محمد", fixed " إلى المدرسة"
 */
export function parseAnswerWithBlanks(correctAnswer: string): ParsedAnswerBlanks {
  const raw = String(correctAnswer || '');
  const pipeMatches = raw.match(/\|/g);
  if (!pipeMatches || pipeMatches.length < 2) {
    return {
      hasBlanks: false,
      segments: [{ kind: 'fixed', text: raw.trim() }],
      expectedBlanks: [],
    };
  }
  const parts = raw.split('|');
  const segments: AnswerSegment[] = [];
  const expectedBlanks: string[] = [];
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    if (i % 2 === 1) {
      const blankIdx = expectedBlanks.length;
      expectedBlanks.push(part.trim());
      segments.push({ kind: 'blank', text: part.trim(), blankIndex: blankIdx });
    } else if (part.length > 0) {
      segments.push({ kind: 'fixed', text: part });
    }
  }
  return {
    hasBlanks: expectedBlanks.length > 0,
    segments,
    expectedBlanks,
  };
}

export function isDirectDictationExercise(scrambledPool?: string, mode?: DictationExerciseMode): boolean {
  if (mode === 'type_dictation') return true;
  const clean = String(scrambledPool || '').trim();
  if (!clean) return false;
  return parseScrambledPoolEntries(clean).length === 0;
}

/**
 * Automatically classify the exercise into one of the 5 spoke-2 dictation types.
 */
export function detectDictationType(
  scrambledPool: string,
  correctAnswer: string,
  explicitMode?: DictationExerciseMode
): DictationQuestionType {
  const parsedBlanks = parseAnswerWithBlanks(correctAnswer);
  const poolEntries = parseScrambledPoolEntries(scrambledPool);
  const poolTokens = poolEntries.map((e) => e.text);

  if (parsedBlanks.hasBlanks) {
    const fixedTexts = parsedBlanks.segments
      .filter((s) => s.kind === 'fixed')
      .map((s) => s.text)
      .join(' ');
    const blankHasLongWord = parsedBlanks.expectedBlanks.some((b) => {
      const clean = b.replace(TATWEEL_REGEX, '').replace(ARABIC_DIACRITICS_ONLY, '').trim();
      return clean.length >= 2 && !b.includes('ـ') && clean !== 'لا';
    });
    const fixedHasMultipleWords = fixedTexts.trim().includes(' ');
    if (blankHasLongWord || fixedHasMultipleWords) {
      return 'fill_word';
    }
    return 'fill_letter';
  }

  const cleanAnswer = String(correctAnswer || '').replace(/\|/g, '').trim();
  const hasSpacesInAnswer = cleanAnswer.includes(' ');

  if (poolTokens.length > 0) {
    const multiCharTokens = poolTokens.filter((t) => {
      const clean = t.replace(TATWEEL_REGEX, '').replace(ARABIC_DIACRITICS_ONLY, '').trim();
      return clean.length >= 2 && clean !== 'لا';
    });
    if (hasSpacesInAnswer && multiCharTokens.length >= Math.ceil(poolTokens.length * 0.5)) {
      return 'words_sentence';
    }
    if (hasSpacesInAnswer) {
      return 'letters_sentence';
    }
    return 'letters_word';
  }

  if (explicitMode === 'arrange_letters') {
    return hasSpacesInAnswer ? 'letters_sentence' : 'letters_word';
  }
  return hasSpacesInAnswer ? 'words_sentence' : 'letters_word';
}

export function getDictationTypeLabel(type: DictationQuestionType): string {
  switch (type) {
    case 'letters_word':
      return 'ترتيب الحروف لتكوين كلمة';
    case 'letters_sentence':
      return 'ترتيب الحروف لتكوين جملة';
    case 'words_sentence':
      return 'ترتيب الكلمات لتكوين جملة';
    case 'fill_letter':
      return 'إكمال الحرف الناقص في الكلمة';
    case 'fill_word':
      return 'إكمال الكلمة الناقصة في الجملة';
  }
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

export function verifyDictationAnswer(params: {
  questionType: DictationQuestionType;
  correctAnswer: string;
  scrambledPool?: string;
  ignoreDiacritics?: boolean;
  isDirectMode: boolean;
  selectedTexts: string[];
  blankTexts: Record<number, string>;
  directText?: string;
}): {
  isExact: boolean;
  percentage: number;
  assembledAnswer: string;
  expectedDisplay: string;
} {
  const {
    questionType,
    correctAnswer,
    scrambledPool,
    ignoreDiacritics = true,
    isDirectMode,
    selectedTexts,
    blankTexts,
    directText = '',
  } = params;

  const parsedBlanks = parseAnswerWithBlanks(correctAnswer);
  const expectedDisplay = correctAnswer
    .replace(/\|/g, '')
    .replace(TATWEEL_REGEX, '')
    .replace(/\s+/g, ' ')
    .trim();

  const levenshteinPct = (a: string, b: string): number => {
    if (!b) return 0;
    if (a === b) return 100;
    if (!a) return 0;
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
    return Math.max(0, Math.round((1 - dp[n] / Math.max(m, n)) * 100));
  };

  if (parsedBlanks.hasBlanks) {
    const total = parsedBlanks.expectedBlanks.length;
    const poolEntries = scrambledPool ? parseScrambledPoolEntries(scrambledPool) : [];
    const poolUsesPositional =
      !isDirectMode && poolEntries.some((e) => e.text.includes('ـ') || Boolean(e.label));

    let correctCount = 0;
    parsedBlanks.expectedBlanks.forEach((expected, idx) => {
      const chosenRaw = (blankTexts[idx] || '').trim();
      if (!chosenRaw) return;
      const normExpected = normalizeForDictationCompare(expected, {
        stripSpaces: true,
        ignoreDiacritics,
      });
      const normChosen = normalizeForDictationCompare(chosenRaw, {
        stripSpaces: true,
        ignoreDiacritics,
      });
      if (normExpected !== normChosen) return;

      const enforcePositional =
        !isDirectMode &&
        (expected.includes('ـ') || (questionType === 'fill_letter' && poolUsesPositional));
      if (enforcePositional) {
        const expTrim = expected.trim();
        const choTrim = chosenRaw.trim();
        if (
          expTrim.startsWith('ـ') !== choTrim.startsWith('ـ') ||
          expTrim.endsWith('ـ') !== choTrim.endsWith('ـ')
        ) {
          return;
        }
      }
      correctCount += 1;
    });

    const assembledAnswer = parsedBlanks.segments
      .map((seg) => {
        if (seg.kind === 'fixed') return seg.text;
        return seg.blankIndex !== undefined ? (blankTexts[seg.blankIndex] || '').trim() : '';
      })
      .join('')
      .replace(TATWEEL_REGEX, '')
      .replace(/\s+/g, ' ')
      .trim();

    if (total > 0 && correctCount === total) {
      return { isExact: true, percentage: 100, assembledAnswer, expectedDisplay };
    }

    const anyPositional =
      !isDirectMode &&
      (parsedBlanks.expectedBlanks.some((b) => b.includes('ـ')) ||
        (questionType === 'fill_letter' && poolUsesPositional));
    if (anyPositional) {
      return {
        isExact: false,
        percentage: Math.round((correctCount / Math.max(1, total)) * 100),
        assembledAnswer,
        expectedDisplay,
      };
    }

    const fullStudent = normalizeForDictationCompare(assembledAnswer, {
      stripSpaces: questionType === 'fill_letter',
      ignoreDiacritics,
    });
    const fullExpected = normalizeForDictationCompare(expectedDisplay, {
      stripSpaces: questionType === 'fill_letter',
      ignoreDiacritics,
    });
    if (fullStudent && fullStudent === fullExpected) {
      return { isExact: true, percentage: 100, assembledAnswer, expectedDisplay };
    }
    const pct = total > 0 ? Math.round((correctCount / total) * 100) : levenshteinPct(fullStudent, fullExpected);
    return { isExact: false, percentage: pct, assembledAnswer, expectedDisplay };
  }

  if (isDirectMode) {
    const typedClean = String(directText || '').replace(TATWEEL_REGEX, '').replace(/\s+/g, ' ').trim();
    const stripSpaces = !expectedDisplay.includes(' ');
    const normStudent = normalizeForDictationCompare(typedClean, { stripSpaces, ignoreDiacritics });
    const normExpected = normalizeForDictationCompare(expectedDisplay, { stripSpaces, ignoreDiacritics });
    const isExact = Boolean(normStudent) && normStudent === normExpected;
    return {
      isExact,
      percentage: isExact ? 100 : levenshteinPct(normStudent, normExpected),
      assembledAnswer: typedClean,
      expectedDisplay,
    };
  }

  if (questionType === 'words_sentence') {
    const studentText = selectedTexts.join(' ').trim();
    const normStudent = normalizeForDictationCompare(studentText, {
      stripSpaces: false,
      ignoreDiacritics,
    });
    const normExpected = normalizeForDictationCompare(expectedDisplay, {
      stripSpaces: false,
      ignoreDiacritics,
    });
    if (normStudent && normStudent === normExpected) {
      return { isExact: true, percentage: 100, assembledAnswer: studentText, expectedDisplay };
    }
    const aw = normStudent.split(' ').filter(Boolean);
    const bw = normExpected.split(' ').filter(Boolean);
    let match = 0;
    const maxLen = Math.max(aw.length, bw.length);
    for (let i = 0; i < Math.min(aw.length, bw.length); i++) {
      if (aw[i] === bw[i]) match += 1;
    }
    return {
      isExact: false,
      percentage: Math.round((match / Math.max(1, maxLen)) * 100),
      assembledAnswer: studentText,
      expectedDisplay,
    };
  }

  // letters_word or letters_sentence — MUST strip spaces so ordered letter tiles match seamlessly!
  const studentJoined = selectedTexts.join('');
  const normStudent = normalizeForDictationCompare(studentJoined, {
    stripSpaces: true,
    ignoreDiacritics,
  });
  const normExpected = normalizeForDictationCompare(expectedDisplay, {
    stripSpaces: true,
    ignoreDiacritics,
  });
  const isExact = Boolean(normStudent) && normStudent === normExpected;
  return {
    isExact,
    percentage: isExact ? 100 : levenshteinPct(normStudent, normExpected),
    assembledAnswer: studentJoined.replace(TATWEEL_REGEX, '').trim(),
    expectedDisplay,
  };
}

export function computeDictationScore(
  studentAnswer: string,
  targetText: string,
  mode: DictationExerciseMode,
  ignoreDiacritics = true
): { percentage: number; isExact: boolean } {
  const stripSpaces = mode === 'arrange_letters';
  const a = normalizeForDictationCompare(studentAnswer, { stripSpaces, ignoreDiacritics });
  const b = normalizeForDictationCompare(targetText.replace(/\|/g, ''), {
    stripSpaces,
    ignoreDiacritics,
  });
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

/**
 * Parse spoke-2 style Col 1 ("السؤال N") where optional image/audio URLs
 * may be embedded cleanly as separate lines ("صورة: https://...", "صوت: https://...").
 */
export function parseDictationQuestionBlocks(rawQuestion: string): {
  text: string;
  imageUrl: string;
  audioUrl: string;
} {
  const lines = String(rawQuestion || '').split(/\r?\n/);
  const textParts: string[] = [];
  let imageUrl = '';
  let audioUrl = '';

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    const imgMatch = line.match(/^(?:صورة|رابط\s*الصورة|image)\s*[:：]\s*(https?:\/\/\S+|\/\S+)/i);
    if (imgMatch && !imageUrl) {
      imageUrl = imgMatch[1].trim();
      continue;
    }
    const audMatch = line.match(/^(?:صوت|رابط\s*الصوت|audio)\s*[:：]\s*(https?:\/\/\S+|\/\S+)/i);
    if (audMatch && !audioUrl) {
      audioUrl = audMatch[1].trim();
      continue;
    }
    textParts.push(line);
  }

  // Also detect inline " | صورة: ..." separators
  let cleanText = textParts.join(' ').trim();
  const inlineImg = cleanText.match(/\|\s*(?:صورة|image)\s*[:：]\s*(https?:\/\/\S+)/i);
  if (inlineImg) {
    if (!imageUrl) imageUrl = inlineImg[1].trim();
    cleanText = cleanText.replace(inlineImg[0], '').trim();
  }
  const inlineAud = cleanText.match(/\|\s*(?:صوت|audio)\s*[:：]\s*(https?:\/\/\S+)/i);
  if (inlineAud) {
    if (!audioUrl) audioUrl = inlineAud[1].trim();
    cleanText = cleanText.replace(inlineAud[0], '').trim();
  }

  return { text: cleanText, imageUrl, audioUrl };
}

export function buildDictationQuestionString(params: {
  text: string;
  imageUrl?: string;
}): string {
  const cleanText = String(params.text || '').trim();
  const cleanImg = String(params.imageUrl || '').trim();
  const blocks: string[] = [];
  if (cleanText) blocks.push(cleanText);
  if (cleanImg) blocks.push(`صورة: ${cleanImg}`);
  return blocks.join('\n');
}

export async function manageDictationSubjectAdmin(
  adminToken: string,
  payload:
    | { op: 'rename'; subjectName: string; newName: string }
    | { op: 'delete'; subjectName: string }
    | { op: 'reorder'; orderedNames: string[] }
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
    body: JSON.stringify({ action: 'manageSubject', ...payload }),
  });
  return (await res.json()) as {
    success: boolean;
    subjects?: DictationLessonSubject[];
    error?: string;
    reauthRequired?: boolean;
  };
}

