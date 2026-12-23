import { useCallback, useEffect, useState } from 'react';
import { Eye, X } from 'lucide-react';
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
      {/* Quick Per-Exercise Preview Bar */}
      {subjects.some((s) => s.exercises.length > 0) && (
        <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-slate-800 bg-slate-900/90 px-3 py-2.5">
          <span className="flex items-center gap-1.5 text-xs font-bold text-amber-300">
            <Eye className="h-4 w-4" />
            معاينة سريعة للتمارين:
          </span>
          {subjects.flatMap((subj) =>
            subj.exercises.map((ex) => (
              <button
                key={`${subj.id}-${ex.exerciseNumber}`}
                type="button"
                onClick={() => openPreview(subj, ex)}
                className="cursor-pointer rounded-xl border border-emerald-500/30 bg-emerald-600/20 px-2.5 py-1 text-[11px] font-bold text-emerald-200 hover:bg-emerald-500 hover:text-slate-950"
              >
                {subj.subjectName} #{ex.exerciseNumber}
              </button>
            ))
          )}
        </div>
      )}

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
      />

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
