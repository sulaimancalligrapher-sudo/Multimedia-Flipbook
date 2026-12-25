import { useCallback, useEffect, useMemo, useState } from 'react';
import { Languages, PenTool, X } from 'lucide-react';
import ExerciseTranslationsPanel from './ExerciseTranslationsPanel';
import type { ExerciseDynamicItem } from '../utils/exerciseTranslations';
import type {
  WritingLesson,
  WritingLessonSubject,
} from '../types/flipbook';
import { SettingsView } from '../arWriting/components/SettingsView';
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
  subjectsToTemplates,
  templateToLesson,
  templatesToSubjects,
} from '../arWriting/bridge/types';
import {
  loadWritingBoardPrefs,
  saveWritingBoardPrefs,
} from '../utils/writingClient';
import WritingArena from './WritingArena';

interface WritingAdminTabProps {
  adminToken: string;
  subjects: WritingLessonSubject[];
  onSubjectsUpdated: (subjects: WritingLessonSubject[]) => void;
  onUploadMedia: (file: File) => Promise<string | null>;
  onPreviewLesson?: (subject: WritingLessonSubject, lesson: WritingLesson) => void;
}

/**
 * Thin wrapper embedding the complete self-contained spoke-2 AR Writing SettingsView
 * (Lessons + StepMaker + Table + Board Settings + AR Rewards Studio) inside this Flipbook app.
 */
export default function WritingAdminTab({
  adminToken,
  subjects,
  onSubjectsUpdated,
  onUploadMedia,
  onPreviewLesson,
}: WritingAdminTabProps) {
  const initialPrefs = useMemo(() => loadWritingBoardPrefs(), []);

  const [templates, setTemplates] = useState<DrawingTemplate[]>(() =>
    subjectsToTemplates(subjects)
  );
  const [boardStyle, setBoardStyle] = useState<BoardStyle>(
    (initialPrefs.defaultBoardStyle as BoardStyle) || 'grid'
  );
  const [guideColor, setGuideColor] = useState<GuideColor>(
    (initialPrefs.defaultGuideColor as GuideColor) || 'yellow'
  );
  const [templateOpacity, setTemplateOpacity] = useState<number>(0.35);
  const [saveArCameraPhoto, setSaveArCameraPhoto] = useState<boolean>(
    initialPrefs.compositeCameraInSubmission !== false
  );
  const [arRewards, setArRewards] = useState<ARRewardTier[]>(() => getStoredARRewards());
  const [arIntroReward, setArIntroReward] = useState<ARRewardTier>(() =>
    getStoredARIntroReward()
  );
  const [panelTab, setPanelTab] = useState<'manage' | 'translations'>('manage');
  const [previewModal, setPreviewModal] = useState<{
    subject: WritingLessonSubject;
    lesson: WritingLesson;
  } | null>(null);

  // Wire local backend auth & upload callbacks into sheetService
  useEffect(() => {
    sheetService.setAuthContext({
      adminToken,
      onUploadMedia,
      onSubjectsUpdated,
    });
  }, [adminToken, onUploadMedia, onSubjectsUpdated]);

  // Keep local templates synced when parent updates subjects
  useEffect(() => {
    if (subjects.length > 0) {
      setTemplates(subjectsToTemplates(subjects));
    }
  }, [subjects]);

  // Load AR rewards from this app's AR Rewards sheet on mount
  useEffect(() => {
    let cancelled = false;
    void sheetService.fetchARRewardsFromSheet().then((res) => {
      if (cancelled || !res.success) return;
      if (res.rewards.length > 0) {
        setArRewards(res.rewards);
        saveStoredARRewards(res.rewards);
      }
      if (res.introReward) {
        setArIntroReward(res.introReward);
        saveStoredARIntroReward(res.introReward);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleUpdateTemplates = useCallback(
    (nextTemplates: DrawingTemplate[]) => {
      setTemplates(nextTemplates);
      onSubjectsUpdated(templatesToSubjects(nextTemplates));
    },
    [onSubjectsUpdated]
  );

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

  const handleToggleSaveArCameraPhoto = useCallback((val: boolean) => {
    setSaveArCameraPhoto(val);
    const prefs = loadWritingBoardPrefs();
    saveWritingBoardPrefs({ ...prefs, compositeCameraInSubmission: val });
  }, []);

  const handleUpdateARRewards = useCallback((tiers: ARRewardTier[]) => {
    setArRewards(tiers);
    return saveStoredARRewards(tiers);
  }, []);

  const handleUpdateARIntroReward = useCallback((intro: ARRewardTier) => {
    setArIntroReward(intro);
    return saveStoredARIntroReward(intro);
  }, []);

  const handlePreviewSpecificLesson = useCallback(
    (tpl: DrawingTemplate) => {
      const topic = tpl.topic || 'خط النسخ';
      const lesson = templateToLesson(tpl, tpl.slotIndex || 1);
      const topicLessons = templates
        .filter((t) => (t.topic || 'خط النسخ') === topic)
        .map((t, i) => templateToLesson(t, t.slotIndex || i + 1));
      const subj: WritingLessonSubject = {
        id: `ws_${topic}`,
        subjectName: topic,
        lessons: topicLessons.length > 0 ? topicLessons : [lesson],
      };
      if (onPreviewLesson) onPreviewLesson(subj, lesson);
      else setPreviewModal({ subject: subj, lesson });
    },
    [templates, onPreviewLesson]
  );

  const handleOpenPreview = useCallback(() => {
    const first = templates[0];
    if (!first) return;
    handlePreviewSpecificLesson(first);
  }, [templates, handlePreviewSpecificLesson]);

  return (
    <div className="space-y-4 rounded-3xl bg-slate-950 p-2 sm:p-4" dir="rtl">
      <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-slate-800 bg-slate-900 p-2">
        <button
          type="button"
          onClick={() => setPanelTab('manage')}
          className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold cursor-pointer transition-colors ${
            panelTab === 'manage'
              ? 'bg-amber-500 text-slate-950'
              : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
          }`}
        >
          <PenTool className="h-3.5 w-3.5" />
          <span>إدارة دروس الكتابة AR</span>
        </button>
        <button
          type="button"
          onClick={() => setPanelTab('translations')}
          className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold cursor-pointer transition-colors ${
            panelTab === 'translations'
              ? 'bg-indigo-600 text-white'
              : 'bg-slate-800 text-indigo-300 hover:bg-slate-700'
          }`}
        >
          <Languages className="h-3.5 w-3.5" />
          <span>الترجمة (ثابتة ومتغيرة)</span>
        </button>
      </div>

      {panelTab === 'translations' ? (
        <ExerciseTranslationsPanel
          moduleKey="writing"
          adminToken={adminToken}
          darkTheme
          dynamicItems={subjects.flatMap<ExerciseDynamicItem>((subj) => [
            {
              key: `subj_${subj.id || subj.subjectName}`,
              labelAr: 'عنوان الموضوع',
              group: subj.subjectName,
              ar: subj.subjectName,
            },
            ...subj.lessons
              .filter((l) => l.title?.trim())
              .map((l) => ({
                key: `lesson_${l.id || `${subj.subjectName}_${l.lessonNumber}`}_title`,
                labelAr: `درس #${l.lessonNumber}`,
                group: subj.subjectName,
                ar: l.title.trim(),
              })),
          ])}
        />
      ) : (
        <SettingsView
          embedded
          webhookUrl="/api/writing"
          onBackToWhiteboard={handleOpenPreview}
          onPreviewLesson={handlePreviewSpecificLesson}
          templates={templates}
          onUpdateTemplates={handleUpdateTemplates}
          boardStyle={boardStyle}
          onSelectBoardStyle={handleSelectBoardStyle}
          guideColor={guideColor}
          onSelectGuideColor={handleSelectGuideColor}
          templateOpacity={templateOpacity}
          onChangeTemplateOpacity={setTemplateOpacity}
          saveArCameraPhoto={saveArCameraPhoto}
          onToggleSaveArCameraPhoto={handleToggleSaveArCameraPhoto}
          arRewards={arRewards}
          onUpdateARRewards={handleUpdateARRewards}
          arIntroReward={arIntroReward}
          onUpdateARIntroReward={handleUpdateARIntroReward}
          onPreviewARReward={() => {
            handleSelectBoardStyle('ar_camera');
            handleOpenPreview();
          }}
        />
      )}

      {previewModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-3 backdrop-blur-sm sm:p-5"
          dir="rtl"
        >
          <div className="max-h-[94vh] w-full max-w-5xl overflow-y-auto rounded-3xl border border-slate-700 bg-slate-900 p-3 shadow-2xl sm:p-4">
            <div className="mb-2 flex items-center justify-between px-2">
              <span className="text-sm font-black text-amber-300">
                معاينة الكتابة AR — {previewModal.lesson.title}
              </span>
              <button
                type="button"
                onClick={() => setPreviewModal(null)}
                className="cursor-pointer rounded-xl bg-slate-800 p-2 text-slate-200 hover:bg-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <WritingArena
              subject={previewModal.subject}
              lesson={previewModal.lesson}
              isPreview
            />
          </div>
        </div>
      )}
    </div>
  );
}
