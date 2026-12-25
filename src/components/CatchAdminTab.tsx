import { useCallback, useEffect, useState } from 'react';
import { Languages, Target, X } from 'lucide-react';
import ExerciseTranslationsPanel from './ExerciseTranslationsPanel';
import type { ExerciseDynamicItem } from '../utils/exerciseTranslations';
import type {
  CatchExercise,
  CatchLessonSubject,
} from '../types/flipbook';
import { CatchAdminManager } from '../catchAR/components/CatchAdminManager';
import {
  subjectsFromApp,
  subjectsToApp,
  type CatchLessonSubject as BridgeCatchSubject,
} from '../catchAR/bridge/types';
import {
  fetchCatchARRewardsFromSheet,
  saveCatchARRewardsToSheet,
  setCatchAuthContext,
} from '../catchAR/bridge/catchApi';
import {
  getStoredCatchARIntroReward,
  getStoredCatchARRewards,
  saveStoredCatchARIntroReward,
  saveStoredCatchARRewards,
} from '../catchAR/utils/catchArRewards';
import type { ARRewardTier } from '../arWriting/services/arRewardsService';
import CatchArena from './CatchArena';

interface CatchAdminTabProps {
  adminToken: string;
  subjects: CatchLessonSubject[];
  onSubjectsUpdated: (subjects: CatchLessonSubject[]) => void;
  onUploadMedia: (file: File) => Promise<string | null>;
  onPreviewExercise?: (subject: CatchLessonSubject, exercise: CatchExercise) => void;
}

/**
 * Thin wrapper embedding the complete self-contained spoke-2 CatchAdminManager
 * inside this Flipbook app while keeping 100% independence from spoke-2.
 */
export default function CatchAdminTab({
  adminToken,
  subjects,
  onSubjectsUpdated,
  onUploadMedia,
  onPreviewExercise,
}: CatchAdminTabProps) {
  const [bridgeSubjects, setBridgeSubjects] = useState<BridgeCatchSubject[]>(() =>
    subjectsFromApp(subjects)
  );
  const [arRewards, setArRewards] = useState<ARRewardTier[]>(() => getStoredCatchARRewards());
  const [arIntroReward, setArIntroReward] = useState<ARRewardTier>(() =>
    getStoredCatchARIntroReward()
  );
  const [panelTab, setPanelTab] = useState<'manage' | 'translations'>('manage');
  const [previewModal, setPreviewModal] = useState<{
    subject: CatchLessonSubject;
    exercise: CatchExercise;
  } | null>(null);

  useEffect(() => {
    setCatchAuthContext({
      adminToken,
      onUploadMedia,
      onSubjectsUpdated,
    });
  }, [adminToken, onUploadMedia, onSubjectsUpdated]);

  useEffect(() => {
    if (subjects.length > 0) {
      setBridgeSubjects(subjectsFromApp(subjects));
    }
  }, [subjects]);

  useEffect(() => {
    let cancelled = false;
    void fetchCatchARRewardsFromSheet().then((res) => {
      if (cancelled || !res.success) return;
      if (res.rewards.length > 0) setArRewards(res.rewards);
      if (res.introReward) setArIntroReward(res.introReward);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleUpdateSubjects = useCallback(
    (next: BridgeCatchSubject[]) => {
      setBridgeSubjects(next);
      onSubjectsUpdated(subjectsToApp(next));
    },
    [onSubjectsUpdated]
  );

  const openPreview = useCallback(
    (subj: CatchLessonSubject, ex: CatchExercise) => {
      if (onPreviewExercise) onPreviewExercise(subj, ex);
      else setPreviewModal({ subject: subj, exercise: ex });
    },
    [onPreviewExercise]
  );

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
          <Target className="h-3.5 w-3.5" />
          <span>إدارة تمارين اصطياد الكلمات</span>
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
          moduleKey="catch"
          adminToken={adminToken}
          darkTheme
          dynamicItems={subjects.flatMap<ExerciseDynamicItem>((subj) => [
            {
              key: `subj_${subj.id || subj.subjectName}`,
              labelAr: 'عنوان الموضوع',
              group: subj.subjectName,
              ar: subj.subjectName,
            },
            ...subj.exercises
              .filter((ex) => ex.questionText?.trim())
              .map((ex) => ({
                key: `ex_${ex.id || `${subj.subjectName}_${ex.exerciseNumber}`}_q`,
                labelAr: `سؤال تحدي #${ex.exerciseNumber}`,
                group: subj.subjectName,
                ar: ex.questionText.trim(),
              })),
          ])}
        />
      ) : (
        <CatchAdminManager
          subjects={bridgeSubjects}
          onUpdateSubjects={handleUpdateSubjects}
          webhookUrl="/api/catch"
          arRewards={arRewards}
          onUpdateArRewards={(tiers) => {
            setArRewards(tiers);
            saveStoredCatchARRewards(tiers);
            void saveCatchARRewardsToSheet('/api/catch', tiers, arIntroReward);
            return true;
          }}
          arIntroReward={arIntroReward}
          onUpdateArIntroReward={(intro) => {
            setArIntroReward(intro);
            saveStoredCatchARIntroReward(intro);
            void saveCatchARRewardsToSheet('/api/catch', arRewards, intro);
            return true;
          }}
          onPreviewArReward={() => {
            const firstSubj = subjects.find((s) => s.exercises.length > 0);
            if (firstSubj) openPreview(firstSubj, firstSubj.exercises[0]);
          }}
          onPreviewExercise={(bridgeSubj, bridgeEx) => {
            const convertedSubj = subjectsToApp([bridgeSubj])[0];
            if (!convertedSubj) return;
            const convertedEx =
              convertedSubj.exercises.find(
                (item) => Number(item.exerciseNumber) === Number(bridgeEx.exerciseNumber)
              ) || convertedSubj.exercises[0];
            if (convertedEx) openPreview(convertedSubj, convertedEx);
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
                معاينة تحدي الصيد AR — {previewModal.subject.subjectName} #{previewModal.exercise.exerciseNumber}
              </span>
              <button
                type="button"
                onClick={() => setPreviewModal(null)}
                className="cursor-pointer rounded-xl bg-slate-800 p-2 text-slate-200 hover:bg-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <CatchArena
              subject={previewModal.subject}
              exercise={previewModal.exercise}
              isPreview
            />
          </div>
        </div>
      )}
    </div>
  );
}
