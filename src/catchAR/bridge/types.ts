// Local bridge types keeping src/catchAR 100% self-contained inside this Flipbook app.
import type {
  CatchExercise as FlipbookCatchExercise,
  CatchHistoryItem as FlipbookCatchHistoryItem,
  CatchLessonSubject as FlipbookCatchLessonSubject,
} from '../../types/flipbook';
import { formatCatchSettingsString, parseCatchSettingsString } from '../utils/catchArRewards';

export type DifficultyLevel = 'easy' | 'normal' | 'strict' | 'medium' | 'hard';
export type DictationQuestionType =
  | 'letters_word'
  | 'letters_sentence'
  | 'words_sentence'
  | 'fill_letter'
  | 'fill_word';

export interface LetterPhoneme {
  letter: string;
  status: 'صحيح' | 'يحتاج تحسين' | 'مفقود' | 'خطأ';
  comment?: string;
}

export interface PronunciationEvaluation {
  score: number;
  grade?: string;
  isMatch?: boolean;
  feedback?: string;
  makhrajAdvice?: string;
  vowelAccuracy?: string;
  detectedWord?: string;
  letterBreakdown?: LetterPhoneme[];
  timestamp?: number;
  engineUsed?: string;
  requiredRepetitions?: number;
  repetitionsDetected?: number;
  repetitionsVerifiedByEnergy?: boolean;
  difficultyLevel?: DifficultyLevel;
}

export interface StudentRegistrant {
  id: string;
  name: string;
  status?: string;
  programId?: string;
  classroomId?: string;
  preferredLang?: 'ar' | 'th' | 'en';
  photoUrl?: string;
}

export interface CatchExercise {
  id: string;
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

export interface CatchLessonSubject {
  id: string;
  subjectName: string;
  exercises: CatchExercise[];
}

export interface CatchExerciseHistoryEntry {
  exerciseNumber: number;
  formulaString: string;
  percentage: number;
}

export interface CatchHistoryItem {
  id: string;
  timestamp: string;
  studentId: string;
  studentName: string;
  lessonSubject: string;
  completionStatus: string;
  exercises: CatchExerciseHistoryEntry[];
}

function buildQuestionBlockString(ex: FlipbookCatchExercise): string {
  const parts: string[] = [];
  const raw = (ex.questionText || '').trim();
  const hasEmbeddedImage = /صورة\s*:/.test(raw);
  const hasEmbeddedAudio = /صوت\s*:/.test(raw);
  if (raw) parts.push(raw);
  if (ex.imageUrl && !hasEmbeddedImage) parts.push(`صورة:${ex.imageUrl}`);
  if (ex.audioUrl && !hasEmbeddedAudio) parts.push(`صوت:${ex.audioUrl}`);
  return parts.join(' | ');
}

export function subjectsFromApp(subjects: FlipbookCatchLessonSubject[]): CatchLessonSubject[] {
  return subjects.map((s) => ({
    id: s.id,
    subjectName: s.subjectName,
    exercises: (s.exercises || []).map((ex) => ({
      id: ex.id,
      exerciseNumber: ex.exerciseNumber,
      questionText: buildQuestionBlockString(ex),
      scrambledPool: ex.scrambledPool || '',
      correctAnswer: ex.targetText || '',
      settingsString: ex.settingsString,
      lockOnMistake: Boolean(ex.lockOnMistake),
      hideAr: Boolean(ex.hideAr) || parseCatchSettingsString(ex.settingsString).hideAr,
      allowRetry: ex.allowRetry !== false && ex.maxRetries !== 0,
      maxRetries:
        typeof ex.maxRetries === 'number'
          ? ex.maxRetries
          : ex.allowRetry === false
            ? 0
            : -1,
    })),
  }));
}

export function subjectsToApp(subjects: CatchLessonSubject[]): FlipbookCatchLessonSubject[] {
  return subjects.map((s) => ({
    id: s.id,
    subjectName: s.subjectName,
    exercises: (s.exercises || []).map((ex) => {
      const hideAr = Boolean(ex.hideAr) || parseCatchSettingsString(ex.settingsString).hideAr;
      const allowRetry = ex.allowRetry !== false && ex.maxRetries !== 0;
      const maxRetries =
        typeof ex.maxRetries === 'number'
          ? ex.maxRetries
          : ex.allowRetry === false
            ? 0
            : -1;
      const settingsString =
        ex.settingsString ||
        formatCatchSettingsString({
          lockOnMistake: Boolean(ex.lockOnMistake),
          hideAr,
          allowRetry,
          maxRetries,
        });
      return {
        id: ex.id,
        exerciseNumber: ex.exerciseNumber,
        questionText: ex.questionText || '',
        scrambledPool: ex.scrambledPool || '',
        targetText: ex.correctAnswer || '',
        settingsString,
        lockOnMistake: Boolean(ex.lockOnMistake),
        hideAr,
        allowRetry,
        maxRetries,
      };
    }),
  }));
}

export function mapCatchHistoryFromApp(items: FlipbookCatchHistoryItem[]): CatchHistoryItem[] {
  const byKey = new Map<string, CatchHistoryItem>();
  for (const h of items) {
    const key = `${h.studentId}::${h.subjectName}`;
    const entry: CatchExerciseHistoryEntry = {
      exerciseNumber: h.exerciseNumber,
      formulaString: h.formulaString || '',
      percentage: Number(h.percentage) || 0,
    };
    const existing = byKey.get(key);
    if (existing) {
      existing.exercises.push(entry);
      if (h.updatedAt) existing.timestamp = h.updatedAt;
      if (h.completionStatus) existing.completionStatus = h.completionStatus;
    } else {
      byKey.set(key, {
        id: key,
        timestamp: h.updatedAt || '',
        studentId: h.studentId,
        studentName: h.studentName,
        lessonSubject: h.subjectName,
        completionStatus: h.completionStatus || '',
        exercises: [entry],
      });
    }
  }
  return Array.from(byKey.values());
}
