import { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  CatchExercise,
  CatchLessonSubject,
  SubscriberProfile,
} from '../types/flipbook';
import { CatchArena as FullCatchArena } from '../catchAR/components/CatchArena';
import { CatchLessonsModal } from '../catchAR/components/CatchLessonsModal';
import {
  mapCatchHistoryFromApp,
  subjectsFromApp,
  type CatchHistoryItem,
  type CatchLessonSubject as BridgeCatchSubject,
  type StudentRegistrant,
} from '../catchAR/bridge/types';
import {
  fetchCatchARRewardsFromSheet,
  setCatchAuthContext,
} from '../catchAR/bridge/catchApi';
import {
  getStoredCatchARIntroReward,
  getStoredCatchARRewards,
  saveStoredCatchARIntroReward,
  saveStoredCatchARRewards,
} from '../catchAR/utils/catchArRewards';
import type { ARRewardTier } from '../arWriting/services/arRewardsService';
import {
  fetchCatchHistory,
  fetchCatchSubjects,
} from '../utils/catchClient';
import {
  fetchExerciseTrFromSheets,
  getActiveUiLang,
  getExDynamicText,
  getExLocalizedAudioUrlMulti,
  getExerciseTrLocal,
  makeExerciseAudioKey,
  type ExerciseLang,
  type ExerciseTranslationsData,
} from '../utils/exerciseTranslations';
import {
  formatQuestionBlocks,
  parseQuestionBlocks,
} from '../catchAR/utils/matchingMedia';

interface CatchArenaProps {
  subject: CatchLessonSubject;
  exercise: CatchExercise;
  subscriber?: SubscriberProfile | null;
  subscriberToken?: string | null;
  isPreview?: boolean;
  langOverride?: ExerciseLang;
  onSubmitted?: () => void;
}

/**
 * Thin wrapper embedding the complete self-contained spoke-2 CatchArena
 * inside this Flipbook app while keeping 100% independence from spoke-2.
 */
export default function CatchArena({
  subject,
  exercise,
  subscriber,
  subscriberToken,
  isPreview = false,
  langOverride,
  onSubmitted,
}: CatchArenaProps) {
  const [subjects, setSubjects] = useState<BridgeCatchSubject[]>(() =>
    subjectsFromApp([subject])
  );
  const [activeSubjectId, setActiveSubjectId] = useState<string>(subject.id);
  const [activeExerciseIndex, setActiveExerciseIndex] = useState<number>(() => {
    const idx = subject.exercises.findIndex((e) => e.exerciseNumber === exercise.exerciseNumber);
    return idx >= 0 ? idx : 0;
  });
  const [catchHistory, setCatchHistory] = useState<CatchHistoryItem[]>([]);
  const [lessonsOpen, setLessonsOpen] = useState(false);
  const [arRewards, setArRewards] = useState<ARRewardTier[]>(() => getStoredCatchARRewards());
  const [arIntroReward, setArIntroReward] = useState<ARRewardTier>(() =>
    getStoredCatchARIntroReward()
  );
  const activeLang = useMemo(
    () => getActiveUiLang(subscriber?.preferredLang, langOverride),
    [subscriber?.preferredLang, langOverride]
  );
  const [exTr, setExTr] = useState<ExerciseTranslationsData>(() =>
    getExerciseTrLocal('catch')
  );

  useEffect(() => {
    let cancelled = false;
    void fetchExerciseTrFromSheets('catch').then((loaded) => {
      if (!cancelled) setExTr(loaded);
    });
    return () => {
      cancelled = true;
    };
  }, [activeLang, exercise.exerciseNumber]);

  useEffect(() => {
    setCatchAuthContext({
      subscriberToken: subscriberToken || null,
      isPreview,
    });
  }, [subscriberToken, isPreview]);

  useEffect(() => {
    const mapped = subjectsFromApp([subject]);
    setSubjects((prev) => {
      if (prev.length > 1) {
        const exists = prev.some((s) => s.id === subject.id || s.subjectName === subject.subjectName);
        if (exists) {
          return prev.map((s) =>
            s.id === subject.id || s.subjectName === subject.subjectName ? mapped[0] : s
          );
        }
        return [...prev, mapped[0]];
      }
      return mapped;
    });
    setActiveSubjectId(subject.id);
    const idx = subject.exercises.findIndex((e) => e.exerciseNumber === exercise.exerciseNumber);
    setActiveExerciseIndex(idx >= 0 ? idx : 0);
  }, [subject, exercise]);

  const refreshHistory = useCallback(async () => {
    if (!subscriberToken || !subscriber?.id || isPreview) return;
    const res = await fetchCatchHistory(subscriberToken, subscriber.id);
    if (res.success) {
      setCatchHistory(mapCatchHistoryFromApp(res.history));
    }
  }, [subscriberToken, subscriber?.id, isPreview]);

  useEffect(() => {
    let cancelled = false;
    void fetchCatchSubjects().then((res) => {
      if (cancelled || !res.success || res.subjects.length === 0) return;
      const mapped = subjectsFromApp(res.subjects);
      setSubjects(mapped);
      const foundSubj = mapped.find((s) => s.subjectName === subject.subjectName);
      if (foundSubj) {
        setActiveSubjectId(foundSubj.id);
        const idx = foundSubj.exercises.findIndex(
          (e) => e.exerciseNumber === exercise.exerciseNumber
        );
        if (idx >= 0) setActiveExerciseIndex(idx);
      }
    });
    void fetchCatchARRewardsFromSheet().then((res) => {
      if (cancelled || !res.success) return;
      if (res.rewards.length > 0) {
        setArRewards(res.rewards);
        saveStoredCatchARRewards(res.rewards);
      }
      if (res.introReward) {
        setArIntroReward(res.introReward);
        saveStoredCatchARIntroReward(res.introReward);
      }
    });
    void refreshHistory();
    return () => {
      cancelled = true;
    };
  }, [subject.subjectName, exercise.exerciseNumber, refreshHistory]);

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

  const localizedSubjects = useMemo(() => {
    if (activeLang === 'ar') return subjects;
    return subjects.map((s) => ({
      ...s,
      subjectName: getExDynamicText(exTr, `subj_${s.id || s.subjectName}`, s.subjectName, activeLang),
      exercises: s.exercises.map((ex) => {
        const legacyKey = `ex_${ex.id || `${s.subjectName}_${ex.exerciseNumber}`}_q`;
        const locQuestion = getExDynamicText(exTr, legacyKey, ex.questionText, activeLang);
        const origBlocks = parseQuestionBlocks(ex.questionText);
        const locAudio = getExLocalizedAudioUrlMulti(
          exTr,
          [
            makeExerciseAudioKey(s.subjectName, ex.exerciseNumber, 'q'),
            legacyKey,
            `ex_${s.subjectName}_${ex.exerciseNumber}_q`,
          ],
          '',
          activeLang
        );
        // Always preserve image/audio blocks from original question if translation dropped them
        const locBlocks = parseQuestionBlocks(locQuestion);
        const hasAudio = locBlocks.some((b) => b.type === 'audio');
        const hasImage = locBlocks.some((b) => b.type === 'image');
        const origImages = origBlocks.filter((b) => b.type === 'image');
        const origAudios = origBlocks.filter((b) => b.type === 'audio');
        let nextBlocks = [...locBlocks];
        if (locAudio) {
          nextBlocks = hasAudio
            ? nextBlocks.map((b) => (b.type === 'audio' ? { ...b, value: locAudio } : b))
            : [...nextBlocks, { type: 'audio' as const, value: locAudio }];
        } else if (!hasAudio && origAudios.length > 0) {
          nextBlocks = [...nextBlocks, ...origAudios];
        }
        if (!hasImage && origImages.length > 0) {
          nextBlocks = [...nextBlocks, ...origImages];
        }
        return {
          ...ex,
          questionText: formatQuestionBlocks(nextBlocks),
        };
      }),
    }));
  }, [subjects, exTr, activeLang]);

  return (
    <div
      className="min-h-[520px] w-full overflow-hidden rounded-3xl bg-slate-950"
      dir={activeLang === 'ar' ? 'rtl' : 'ltr'}
    >
      <FullCatchArena
        subjects={localizedSubjects}
        currentStudent={currentStudent}
        webhookUrl="/api/catch"
        currentLang={activeLang}
        activeSubjectId={activeSubjectId}
        activeExerciseIndex={activeExerciseIndex}
        onSelectSubjectExercise={(subjId, exIdx) => {
          setActiveSubjectId(subjId);
          setActiveExerciseIndex(exIdx);
        }}
        onOpenLessons={() => setLessonsOpen(true)}
        catchHistory={catchHistory}
        arRewards={arRewards}
        arIntroReward={arIntroReward}
        onCatchSubmitted={() => {
          void refreshHistory();
          onSubmitted?.();
        }}
      />

      <CatchLessonsModal
        isOpen={lessonsOpen}
        onClose={() => setLessonsOpen(false)}
        subjects={localizedSubjects}
        activeSubjectId={activeSubjectId}
        activeExerciseIndex={activeExerciseIndex}
        onSelectSubjectExercise={(subjId, exIdx) => {
          setActiveSubjectId(subjId);
          setActiveExerciseIndex(exIdx);
          setLessonsOpen(false);
        }}
        catchHistory={catchHistory}
        currentStudent={currentStudent}
        currentLang={activeLang}
      />
    </div>
  );
}
