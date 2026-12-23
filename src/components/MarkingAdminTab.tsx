import { useEffect, useMemo } from 'react';
import type {
  CourseScheduleData,
  PronunciationLessonSubject,
  VideoLesson,
  WritingLessonSubject,
} from '../types/flipbook';
import { subjectsToTemplates } from '../arWriting/bridge/types';
import { normalizeCourseScheduleData } from '../utils/courseSchedule';
import { DEFAULT_WEBHOOK_URL, setMarkingAuthContext } from '../correction/bridge/markingApi';
import { getStoredAdminSession, saveAdminSession } from '../correction/bridge/adminAuth';
import type { WordItem } from '../correction/bridge/types';
import { MarkingAdminManager } from '../correction/components/MarkingAdminManager';

export interface MarkingAdminTabProps {
  adminToken: string;
  onSessionExpired?: (message?: string) => void;
  videoLessons: VideoLesson[];
  writingSubjects: WritingLessonSubject[];
  pronunciationSubjects: PronunciationLessonSubject[];
  courseSchedule: CourseScheduleData | null;
  platformTitle?: string;
  homeLogoUrl?: string;
  onOpenStandalone?: () => void;
}

export default function MarkingAdminTab({
  adminToken,
  onSessionExpired,
  videoLessons,
  writingSubjects,
  pronunciationSubjects,
  courseSchedule,
  platformTitle,
  homeLogoUrl,
  onOpenStandalone,
}: MarkingAdminTabProps) {
  // Sync auth context immediately so initial fetches carry the admin JWT.
  setMarkingAuthContext({
    adminToken,
    onSessionExpired: onSessionExpired ? () => onSessionExpired() : undefined,
  });
  if (!getStoredAdminSession().authed) {
    saveAdminSession('المشرف', 1);
  }

  useEffect(() => {
    setMarkingAuthContext({
      adminToken,
      onSessionExpired: onSessionExpired ? () => onSessionExpired() : undefined,
    });
    // Mirror active Flipbook admin access so embedded MarkingWorkspace opens directly without a second PIN prompt.
    saveAdminSession('المشرف', 1);
  }, [adminToken, onSessionExpired]);

  const normalizedSchedule = useMemo(
    () => normalizeCourseScheduleData(courseSchedule || {}),
    [courseSchedule]
  );

  const writingTemplates = useMemo(
    () => subjectsToTemplates(writingSubjects || []),
    [writingSubjects]
  );

  const curriculumWords = useMemo<WordItem[]>(() => {
    const out: WordItem[] = [];
    for (const subj of pronunciationSubjects || []) {
      for (const card of subj.cards || []) {
        const plainWord = card.word.replace(/[\u064B-\u065F\u0670]/g, '').trim();
        out.push({
          id: card.id || `${subj.id}_${card.cardNumber}`,
          word: card.word,
          plainWord: plainWord || card.word,
          meaning: card.meaning || '',
          category: card.category || 'كلمة',
          lessonSubject: subj.subjectName,
          imageUrl: card.imageUrl || undefined,
          audioUrl: card.audioUrl || undefined,
          autoReadText: card.autoReadText || card.word,
          makhrajTip: card.makhrajTip || '',
          repeatCount: card.repeatCount || 1,
        });
      }
    }
    return out;
  }, [pronunciationSubjects]);

  return (
    <div dir="rtl" className="w-full">
      <MarkingAdminManager
        webhookUrl={DEFAULT_WEBHOOK_URL}
        curriculum={curriculumWords}
        writingTemplates={writingTemplates}
        videoLessons={videoLessons || []}
        courseSchedule={normalizedSchedule}
        platformTitle={platformTitle}
        homeLogoUrl={homeLogoUrl}
        onOpenStandalone={onOpenStandalone}
      />
    </div>
  );
}
