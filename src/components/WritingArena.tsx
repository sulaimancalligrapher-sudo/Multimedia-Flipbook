import { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  SubscriberProfile,
  WritingLesson,
  WritingLessonSubject,
} from '../types/flipbook';
import { WritingArena as FullARWritingArena } from '../arWriting/components/WritingArena';
import type {
  BoardStyle,
  DrawingTemplate,
  GuideColor,
} from '../arWriting/types/drawing';
import {
  getStoredARIntroReward,
  getStoredARRewards,
  saveStoredARIntroReward,
  saveStoredARRewards,
  type ARRewardTier,
} from '../arWriting/services/arRewardsService';
import { sheetService } from '../arWriting/services/sheetService';
import {
  lessonToTemplate,
  mapHistoryFromApp,
  subjectsToTemplates,
  type StudentRegistrant,
  type WritingHistoryItem,
} from '../arWriting/bridge/types';
import {
  fetchWritingHistory,
  fetchWritingSubjects,
  loadWritingBoardPrefs,
  saveWritingBoardPrefs,
} from '../utils/writingClient';
import {
  fetchExerciseTrFromSheets,
  getActiveUiLang,
  getExDynamicText,
  getExerciseTrLocal,
  type ExerciseLang,
  type ExerciseTranslationsData,
} from '../utils/exerciseTranslations';

interface WritingArenaProps {
  subject: WritingLessonSubject;
  lesson: WritingLesson;
  subscriber?: SubscriberProfile | null;
  subscriberToken?: string | null;
  isPreview?: boolean;
  langOverride?: ExerciseLang;
  onSubmitted?: () => void;
}

/**
 * Thin wrapper embedding the complete self-contained spoke-2 AR WritingArena
 * inside this Flipbook app while keeping 100% independence from spoke-2.
 */
export default function WritingArena({
  subject,
  lesson,
  subscriber,
  subscriberToken,
  isPreview = false,
  langOverride,
  onSubmitted,
}: WritingArenaProps) {
  const initialPrefs = useMemo(() => loadWritingBoardPrefs(), []);

  const [allTemplates, setAllTemplates] = useState<DrawingTemplate[]>(() =>
    subjectsToTemplates([subject])
  );
  const [selectedTemplate, setSelectedTemplate] = useState<DrawingTemplate | null>(() =>
    lessonToTemplate(subject.subjectName, lesson)
  );
  const [boardStyle, setBoardStyle] = useState<BoardStyle>(() => {
    const preferred = (initialPrefs.defaultBoardStyle as BoardStyle) || 'grid';
    return lesson.hideAr && preferred === 'ar_camera' ? 'grid' : preferred;
  });
  const [guideColor, setGuideColor] = useState<GuideColor>(
    (initialPrefs.defaultGuideColor as GuideColor) || 'yellow'
  );
  const [templateOpacity, setTemplateOpacity] = useState<number>(0.35);
  const [saveArCameraPhoto] = useState<boolean>(
    initialPrefs.compositeCameraInSubmission !== false
  );
  const [arRewards, setArRewards] = useState<ARRewardTier[]>(() => getStoredARRewards());
  const [arIntroReward, setArIntroReward] = useState<ARRewardTier>(() =>
    getStoredARIntroReward()
  );
  const [writingHistory, setWritingHistory] = useState<WritingHistoryItem[]>([]);
  const activeLang = useMemo(
    () => getActiveUiLang(subscriber?.preferredLang, langOverride),
    [subscriber?.preferredLang, langOverride]
  );
  const [exTr, setExTr] = useState<ExerciseTranslationsData>(() =>
    getExerciseTrLocal('writing')
  );

  useEffect(() => {
    let cancelled = false;
    void fetchExerciseTrFromSheets('writing').then((loaded) => {
      if (!cancelled) setExTr(loaded);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Configure local sheetService auth context (never points outside this app)
  useEffect(() => {
    sheetService.setAuthContext({
      subscriberToken: subscriberToken || null,
      isPreview,
    });
  }, [subscriberToken, isPreview]);

  // Keep selected template synced when Flipbook changes the active lesson
  useEffect(() => {
    const nextTpl = lessonToTemplate(subject.subjectName, lesson);
    setSelectedTemplate(nextTpl);
    setAllTemplates((prev) => {
      const merged = subjectsToTemplates([subject]);
      if (prev.length > merged.length) {
        const map = new Map(prev.map((t) => [t.id, t]));
        merged.forEach((t) => map.set(t.id, t));
        return Array.from(map.values());
      }
      return merged;
    });
  }, [subject, lesson]);

  // Load full templates list & AR rewards from this app's own /api/writing backend
  const syncARRewards = useCallback(async () => {
    const res = await sheetService.fetchARRewardsFromSheet();
    if (res.success) {
      if (res.rewards.length > 0) {
        setArRewards(res.rewards);
        saveStoredARRewards(res.rewards);
      }
      if (res.introReward) {
        setArIntroReward(res.introReward);
        saveStoredARIntroReward(res.introReward);
      }
    }
  }, []);

  const refreshHistory = useCallback(async () => {
    if (!subscriberToken || !subscriber?.id || isPreview) return;
    const res = await fetchWritingHistory(subscriberToken, subscriber.id);
    if (res.success) {
      setWritingHistory(mapHistoryFromApp(res.history));
    }
  }, [subscriberToken, subscriber?.id, isPreview]);

  useEffect(() => {
    let cancelled = false;
    void syncARRewards();
    void fetchWritingSubjects().then((res) => {
      if (cancelled || !res.success || res.subjects.length === 0) return;
      const list = subjectsToTemplates(res.subjects);
      if (list.length > 0) setAllTemplates(list);
    });
    void refreshHistory();
    return () => {
      cancelled = true;
    };
  }, [syncARRewards, refreshHistory]);

  const handleSelectBoardStyle = useCallback((style: BoardStyle) => {
    setBoardStyle(style);
    const prefs = loadWritingBoardPrefs();
    saveWritingBoardPrefs({ ...prefs, defaultBoardStyle: style });
  }, []);

  const handleSelectGuideColor = useCallback((color: GuideColor) => {
    setGuideColor(color);
    const prefs = loadWritingBoardPrefs();
    saveWritingBoardPrefs({ ...prefs, defaultGuideColor: color });
  }, []);

  const currentStudent: StudentRegistrant | null = useMemo(() => {
    if (!subscriber) return null;
    return {
      id: subscriber.id,
      name: subscriber.name,
      programId: subscriber.programId,
      classroomId: subscriber.classroomId,
      preferredLang: subscriber.preferredLang,
      photoUrl: subscriber.photoUrl,
    };
  }, [subscriber]);

  const localizedTemplates = useMemo(() => {
    if (activeLang === 'ar') return allTemplates;
    return allTemplates.map((t) => ({
      ...t,
      topic: t.topic
        ? getExDynamicText(exTr, `subj_ws_${t.topic}`, t.topic, activeLang)
        : t.topic,
      title: t.title
        ? getExDynamicText(
            exTr,
            `lesson_${t.id || `${t.topic}_${t.slotIndex}`}_title`,
            t.title,
            activeLang
          )
        : t.title,
    }));
  }, [allTemplates, exTr, activeLang]);

  const localizedSelected = useMemo(() => {
    if (!selectedTemplate || activeLang === 'ar') return selectedTemplate;
    return (
      localizedTemplates.find((t) => t.id === selectedTemplate.id) || {
        ...selectedTemplate,
        title: selectedTemplate.title
          ? getExDynamicText(
              exTr,
              `lesson_${selectedTemplate.id || `${selectedTemplate.topic}_${selectedTemplate.slotIndex}`}_title`,
              selectedTemplate.title,
              activeLang
            )
          : selectedTemplate.title,
      }
    );
  }, [selectedTemplate, localizedTemplates, exTr, activeLang]);

  return (
    <div
      className="min-h-[540px] w-full overflow-hidden rounded-3xl bg-slate-950"
      dir={activeLang === 'ar' ? 'rtl' : 'ltr'}
    >
      <FullARWritingArena
        allTemplates={localizedTemplates}
        onUpdateTemplates={setAllTemplates}
        selectedTemplate={localizedSelected}
        onSelectTemplate={setSelectedTemplate}
        boardStyle={boardStyle}
        onSelectBoardStyle={handleSelectBoardStyle}
        guideColor={guideColor}
        onSelectGuideColor={handleSelectGuideColor}
        templateOpacity={templateOpacity}
        onChangeTemplateOpacity={setTemplateOpacity}
        saveArCameraPhoto={saveArCameraPhoto}
        arRewards={arRewards}
        arIntroReward={arIntroReward}
        onSyncARRewardsFromCloud={() => void syncARRewards()}
        currentStudent={currentStudent}
        isAdminAuthenticated={false}
        webhookUrl="/api/writing"
        writingHistory={writingHistory}
        onWritingSubmitted={() => {
          void refreshHistory();
          onSubmitted?.();
        }}
        onRefreshWritingHistory={() => void refreshHistory()}
        currentLang={activeLang}
      />
    </div>
  );
}
