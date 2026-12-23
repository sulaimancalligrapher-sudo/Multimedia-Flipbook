// Local bridge types so src/arWriting remains 100% self-contained inside this Flipbook app.
import type {
  WritingHistoryItem as FlipbookWritingHistoryItem,
  WritingLesson,
  WritingLessonSubject,
} from '../../types/flipbook';
import type { DrawingTemplate } from '../types/drawing';

export interface StudentRegistrant {
  id: string;
  name: string;
  status?: string;
  programId?: string;
  classroomId?: string;
  preferredLang?: 'ar' | 'th' | 'en';
  photoUrl?: string;
}

export interface WritingHistoryExercise {
  slotIndex: number;
  category: string;
  title: string;
  imageUrl?: string;
  score: number;
  details: string;
  completionStatus?: string;
}

export interface WritingHistoryItem {
  studentId: string;
  studentName: string;
  topic: string;
  exercises: WritingHistoryExercise[];
  updatedAt?: string;
}

export function mapDifficultyToApp(d?: string): 'easy' | 'medium' | 'hard' {
  const s = String(d || '').trim().toLowerCase();
  if (s === 'متقدم' || s === 'صعب' || s === 'hard' || s === 'advanced') return 'hard';
  if (s === 'متوسط' || s === 'medium' || s === 'normal') return 'medium';
  return 'easy';
}

export function mapDifficultyFromApp(d?: string): 'سهل' | 'متوسط' | 'متقدم' {
  const s = String(d || '').trim().toLowerCase();
  if (s === 'hard' || s === 'متقدم' || s === 'صعب') return 'متقدم';
  if (s === 'medium' || s === 'متوسط') return 'متوسط';
  return 'سهل';
}

export function lessonToTemplate(topic: string, lesson: WritingLesson): DrawingTemplate {
  let steps = lesson.steps;
  if ((!steps || steps.length === 0) && lesson.strokeSteps) {
    try {
      const parsed = JSON.parse(lesson.strokeSteps);
      if (Array.isArray(parsed)) steps = parsed;
    } catch {
      steps = [];
    }
  }
  return {
    id: `${topic}::${lesson.lessonNumber}`,
    topic,
    slotIndex: lesson.lessonNumber,
    category: lesson.category || 'حرف',
    imageUrl: lesson.imageUrl || '',
    title: lesson.title || `درس ${lesson.lessonNumber}`,
    arabicAudioText: lesson.autoReadText || '',
    repeatCount: Math.max(1, Number(lesson.repeatCount) || 1),
    difficulty: mapDifficultyFromApp(lesson.difficultyLevel),
    hideDots: Boolean(lesson.hideDots),
    hideImage: Boolean(lesson.hideImage),
    hideAr: Boolean(lesson.hideAr),
    allowRetry: lesson.allowRetry !== false,
    maxRetries:
      typeof lesson.maxRetries === 'number'
        ? lesson.maxRetries
        : lesson.allowRetry === false
          ? 0
          : -1,
    steps: steps || [],
    stepsData:
      steps && steps.length > 0 ? JSON.stringify(steps) : lesson.strokeSteps || '',
  };
}

export function templateToLesson(tpl: DrawingTemplate, fallbackNumber = 1): WritingLesson {
  const lessonNumber = Math.max(1, Number(tpl.slotIndex) || fallbackNumber);
  const steps = Array.isArray(tpl.steps) ? tpl.steps : [];
  return {
    id: `w_${lessonNumber}`,
    lessonNumber,
    category: tpl.category || 'حرف',
    title: tpl.title || `درس ${lessonNumber}`,
    imageUrl: tpl.imageUrl || '',
    autoReadText: tpl.arabicAudioText || tpl.title || '',
    repeatCount: Math.max(1, Number(tpl.repeatCount) || 1),
    difficultyLevel: mapDifficultyToApp(tpl.difficulty),
    hideDots: Boolean(tpl.hideDots),
    hideImage: Boolean(tpl.hideImage),
    hideAr: Boolean(tpl.hideAr),
    strokeSteps: steps.length > 0 ? JSON.stringify(steps) : tpl.stepsData || '',
    steps,
    allowRetry: tpl.allowRetry !== false && tpl.maxRetries !== 0,
    maxRetries: typeof tpl.maxRetries === 'number' ? tpl.maxRetries : -1,
  };
}

export function subjectsToTemplates(subjects: WritingLessonSubject[]): DrawingTemplate[] {
  const out: DrawingTemplate[] = [];
  for (const subj of subjects) {
    for (const lesson of subj.lessons || []) {
      out.push(lessonToTemplate(subj.subjectName, lesson));
    }
  }
  return out;
}

export function templatesToSubjects(templates: DrawingTemplate[]): WritingLessonSubject[] {
  const map = new Map<string, WritingLesson[]>();
  const counter = new Map<string, number>();
  for (const tpl of templates) {
    const topic = (tpl.topic || 'خط النسخ').trim() || 'خط النسخ';
    const nextNum = (counter.get(topic) || 0) + 1;
    const slot = tpl.slotIndex && tpl.slotIndex > 0 ? tpl.slotIndex : nextNum;
    counter.set(topic, Math.max(nextNum, slot));
    const list = map.get(topic) || [];
    list.push(templateToLesson({ ...tpl, slotIndex: slot }, slot));
    map.set(topic, list);
  }
  const result: WritingLessonSubject[] = [];
  let idx = 1;
  map.forEach((lessons, subjectName) => {
    lessons.sort((a, b) => a.lessonNumber - b.lessonNumber);
    result.push({ id: `ws_${idx++}`, subjectName, lessons });
  });
  return result;
}

export function mapHistoryFromApp(items: FlipbookWritingHistoryItem[]): WritingHistoryItem[] {
  const byTopic = new Map<string, WritingHistoryItem>();
  for (const h of items) {
    const topic = (h.subjectName || 'خط النسخ').trim();
    const existing = byTopic.get(topic);
    const entry: WritingHistoryExercise = {
      slotIndex: h.lessonNumber,
      category: h.category,
      title: h.text,
      imageUrl: h.imageLink,
      score: h.score,
      details: h.details,
      completionStatus: h.status,
    };
    if (existing) {
      existing.exercises.push(entry);
      if (h.updatedAt) existing.updatedAt = h.updatedAt;
    } else {
      byTopic.set(topic, {
        studentId: h.studentId,
        studentName: h.studentName,
        topic,
        exercises: [entry],
        updatedAt: h.updatedAt,
      });
    }
  }
  return Array.from(byTopic.values());
}
