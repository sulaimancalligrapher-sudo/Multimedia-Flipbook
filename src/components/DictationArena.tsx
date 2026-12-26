import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  fetchExerciseTrFromSheets,
  getActiveUiLang,
  getExDynamicText,
  getExLocalizedAudioUrlMulti,
  getExStaticText,
  getExerciseTrLocal,
  makeExerciseAudioKey,
  type ExerciseLang,
  type ExerciseTranslationsData,
} from '../utils/exerciseTranslations';
import {
  CheckCircle2,
  HelpCircle,
  Keyboard,
  Mic,
  RefreshCw,
  RotateCcw,
  Send,
  Square,
  Volume2,
  XCircle,
} from 'lucide-react';
import type {
  DictationExercise,
  DictationHistoryItem,
  DictationLessonSubject,
  SubscriberProfile,
} from '../types/flipbook';
import {
  detectDictationType,
  fetchDictationHistory,
  formatDictationFormulaString,
  getDictationTypeLabel,
  parseAnswerWithBlanks,
  parseDictationQuestionBlocks,
  parseScrambledPoolEntries,
  splitDictationTokens,
  submitDictationAnswerOnServer,
  verifyDictationAnswer,
} from '../utils/dictationClient';
import { playArabicLessonAudio, stopAllAudio } from '../utils/arabicAudio';
import { evaluateAudioOnServer } from '../utils/matchingClient';
import { getRetryStatus, recordRetryAttempt } from '../utils/retryLimit';
import ResilientImage from './ResilientImage';

interface DictationArenaProps {
  subject: DictationLessonSubject;
  exercise: DictationExercise;
  subscriber?: SubscriberProfile | null;
  subscriberToken?: string | null;
  adminToken?: string | null;
  langOverride?: ExerciseLang;
}

interface TokenTile {
  id: string;
  label: string;
  positionHint?: string;
}

function shuffleArray<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export default function DictationArena({
  subject,
  exercise,
  subscriber,
  subscriberToken,
  adminToken,
  langOverride,
}: DictationArenaProps) {
  // Auto-detect exact spoke-2 question type (5 modes) even if sheet omits "النمط:"
  const questionType = useMemo(
    () => detectDictationType(exercise.scrambledPool || '', exercise.targetText, exercise.mode),
    [exercise.scrambledPool, exercise.targetText, exercise.mode]
  );
  const parsedBlanks = useMemo(
    () => parseAnswerWithBlanks(exercise.targetText),
    [exercise.targetText]
  );
  const parsedQuestion = useMemo(
    () => parseDictationQuestionBlocks(exercise.questionText),
    [exercise.questionText]
  );
  const displayImageUrl = (exercise.imageUrl || parsedQuestion.imageUrl || '').trim();
  const displayAudioUrl = (exercise.audioUrl || parsedQuestion.audioUrl || '').trim();
  const isVoiceOnly = exercise.inputMode === 'voice_only';
  const lockOnMistake = Boolean(exercise.lockOnMistake);
  const maxVoiceSec = Math.max(2, Math.min(120, Number(exercise.durationSeconds) || 5));

  const activeLang = useMemo(
    () => getActiveUiLang(subscriber?.preferredLang, langOverride),
    [subscriber?.preferredLang, langOverride]
  );
  const [exTr, setExTr] = useState<ExerciseTranslationsData>(() =>
    getExerciseTrLocal('dictation')
  );
  useEffect(() => {
    let cancelled = false;
    void fetchExerciseTrFromSheets('dictation').then((loaded) => {
      if (!cancelled) setExTr(loaded);
    });
    return () => {
      cancelled = true;
    };
  }, [activeLang, exercise.exerciseNumber]);
  const dt = useCallback(
    (key: string) => getExStaticText(exTr, 'dictation', key, activeLang),
    [exTr, activeLang]
  );
  const localizedSubjectName = useMemo(
    () =>
      getExDynamicText(
        exTr,
        `subj_${subject.id || subject.subjectName}`,
        subject.subjectName,
        activeLang
      ),
    [exTr, subject.id, subject.subjectName, activeLang]
  );
  const localizedQuestionText = useMemo(
    () =>
      parsedQuestion.text
        ? getExDynamicText(
            exTr,
            `ex_${exercise.id || `${subject.subjectName}_${exercise.exerciseNumber}`}_q`,
            parsedQuestion.text,
            activeLang
          )
        : '',
    [exTr, exercise.id, subject.subjectName, exercise.exerciseNumber, parsedQuestion.text, activeLang]
  );

  const isDirectMode = exercise.mode === 'type_dictation';
  const expectedDisplay = useMemo(
    () => exercise.targetText.replace(/\|/g, '').replace(/\u0640/g, '').replace(/\s+/g, ' ').trim(),
    [exercise.targetText]
  );

  const initialTokens = useMemo<TokenTile[]>(() => {
    if (isDirectMode) return [];
    if (exercise.scrambledPool && exercise.scrambledPool.trim()) {
      const parsed = parseScrambledPoolEntries(exercise.scrambledPool);
      if (parsed.length > 0) {
        const poolTiles = parsed.map((entry, idx) => ({
          id: `${idx}-${entry.text}`,
          label: entry.text,
          positionHint: entry.label,
        }));
        return poolTiles.length <= 1 ? poolTiles : shuffleArray(poolTiles);
      }
    }
    if (parsedBlanks.hasBlanks) {
      return shuffleArray(
        parsedBlanks.expectedBlanks.map((txt, idx) => ({
          id: `blank-${idx}-${txt}`,
          label: txt,
        }))
      );
    }
    const effectiveSplitMode =
      questionType === 'words_sentence' ? 'arrange_words' : 'arrange_letters';
    const parts = splitDictationTokens(exercise.targetText, effectiveSplitMode);
    const tiles = parts.map((label, idx) => ({ id: `${idx}-${label}`, label }));
    if (tiles.length <= 1) return tiles;
    const shuffled = shuffleArray(tiles);
    const isSame = shuffled.every((t, i) => t.label === tiles[i].label);
    return isSame ? [...shuffled.slice(1), shuffled[0]] : shuffled;
  }, [
    isDirectMode,
    exercise.scrambledPool,
    exercise.targetText,
    parsedBlanks.hasBlanks,
    parsedBlanks.expectedBlanks,
    questionType,
    exercise.id,
  ]);

  const [pool, setPool] = useState<TokenTile[]>(initialTokens);
  const [selected, setSelected] = useState<TokenTile[]>([]);
  const [blankAssignments, setBlankAssignments] = useState<Record<number, TokenTile | null>>({});
  const [directBlanks, setDirectBlanks] = useState<Record<number, string>>({});
  const [activeBlankIdx, setActiveBlankIdx] = useState<number>(0);
  const [typedAnswer, setTypedAnswer] = useState('');
  const [showHint, setShowHint] = useState(false);
  const [playingAudio, setPlayingAudio] = useState<'none' | 'normal' | 'slow'>('none');
  const [loadingAudio, setLoadingAudio] = useState(false);
  const [audioNotice, setAudioNotice] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [attemptsUsed, setAttemptsUsed] = useState(0);
  const [wrongAttempts, setWrongAttempts] = useState(0);
  const [history, setHistory] = useState<DictationHistoryItem[]>([]);
  const [recordingVoice, setRecordingVoice] = useState(false);
  const [voiceSeconds, setVoiceSeconds] = useState(0);
  const [voiceChecking, setVoiceChecking] = useState(false);
  const [voiceTranscript, setVoiceTranscript] = useState('');
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const voiceRecorderRef = useRef<MediaRecorder | null>(null);
  const voiceStreamRef = useRef<MediaStream | null>(null);
  const voiceTimerRef = useRef<number | null>(null);
  const voiceChunksRef = useRef<Blob[]>([]);
  const [result, setResult] = useState<{
    percentage: number;
    isExact: boolean;
    studentAnswer: string;
    expectedDisplay: string;
    savedMessage?: string;
    error?: string;
  } | null>(null);

  useEffect(() => {
    setPool(initialTokens);
    setSelected([]);
    setBlankAssignments({});
    setDirectBlanks({});
    setActiveBlankIdx(0);
    setTypedAnswer('');
    setShowHint(false);
    setAudioNotice(null);
    setResult(null);
    setAttemptsUsed(0);
    setWrongAttempts(0);
    setVoiceTranscript('');
    setVoiceError(null);
    setVoiceSeconds(0);
  }, [initialTokens, exercise.exerciseNumber]);

  const stopVoiceStream = () => {
    if (voiceTimerRef.current !== null) {
      window.clearInterval(voiceTimerRef.current);
      voiceTimerRef.current = null;
    }
    if (voiceStreamRef.current) {
      voiceStreamRef.current.getTracks().forEach((t) => t.stop());
      voiceStreamRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      stopVoiceStream();
    };
  }, []);

  useEffect(() => {
    const token = subscriberToken || adminToken;
    if (!token) return;
    let active = true;
    void fetchDictationHistory(token, subscriber?.id).then((res) => {
      if (!active || !res.success) return;
      setHistory(res.history);
    });
    return () => {
      active = false;
      stopAllAudio();
    };
  }, [subscriberToken, adminToken, subscriber?.id]);

  const previousForThis = useMemo(
    () =>
      history.filter(
        (h) =>
          h.subjectName.trim() === subject.subjectName.trim() &&
          Number(h.exerciseNumber) === Number(exercise.exerciseNumber)
      ),
    [history, subject.subjectName, exercise.exerciseNumber]
  );

  const usedBlankTileIds = useMemo(() => {
    const s = new Set<string>();
    Object.values(blankAssignments).forEach((t) => {
      if (t) s.add(t.id);
    });
    return s;
  }, [blankAssignments]);

  const retryKey = `${subject.subjectName.trim()}::${exercise.exerciseNumber}::${expectedDisplay}`;
  const [retryTick, setRetryTick] = useState(0);
  const retryStatus = useMemo(
    () => getRetryStatus('dictation', subscriber, retryKey, exercise),
    [subscriber, retryKey, exercise, retryTick]
  );
  const [lockedByMistake, setLockedByMistake] = useState(false);

  useEffect(() => {
    setLockedByMistake(false);
  }, [exercise.exerciseNumber, exercise.id]);

  const canSubmit = !lockedByMistake && (subscriberToken ? retryStatus.canRetry : true);

  const hasAnyAnswer = useMemo(() => {
    if (parsedBlanks.hasBlanks) {
      if (isDirectMode) {
        return parsedBlanks.expectedBlanks.every((_, idx) => Boolean((directBlanks[idx] || '').trim()));
      }
      return parsedBlanks.expectedBlanks.every((_, idx) => Boolean(blankAssignments[idx]));
    }
    if (isDirectMode) return Boolean(typedAnswer.trim());
    return selected.length > 0;
  }, [parsedBlanks, isDirectMode, directBlanks, blankAssignments, typedAnswer, selected]);

  const handlePlayAudio = useCallback(
    (slow = false) => {
      const targetMode = slow ? 'slow' : 'normal';
      if (playingAudio === targetMode || loadingAudio) {
        stopAllAudio();
        setPlayingAudio('none');
        setLoadingAudio(false);
        return;
      }
      setAudioNotice(null);
      setLoadingAudio(true);
      void playArabicLessonAudio({
        audioUrl: getExLocalizedAudioUrlMulti(
          exTr,
          [
            makeExerciseAudioKey(subject.subjectName, exercise.exerciseNumber, 'q'),
            `ex_${exercise.id || `${subject.subjectName}_${exercise.exerciseNumber}`}_q`,
            `ex_${subject.subjectName}_${exercise.exerciseNumber}_q`,
            `ex_dict-${exercise.exerciseNumber}_q`,
          ],
          displayAudioUrl,
          activeLang
        ),
        text: expectedDisplay,
        slow,
        callbacks: {
          onStart: () => {
            setLoadingAudio(false);
            setPlayingAudio(targetMode);
          },
          onEnd: () => {
            setLoadingAudio(false);
            setPlayingAudio('none');
          },
          onNotice: (msg) => {
            setAudioNotice(msg);
          },
          onError: (msg) => {
            setLoadingAudio(false);
            setPlayingAudio('none');
            setAudioNotice(msg);
          },
        },
      });
    },
    [displayAudioUrl, expectedDisplay, exTr, activeLang, exercise.id, subject.subjectName, exercise.exerciseNumber, playingAudio, loadingAudio]
  );

  const stopVoiceRecording = () => {
    if (voiceRecorderRef.current && voiceRecorderRef.current.state !== 'inactive') {
      voiceRecorderRef.current.stop();
    }
  };

  const applyVoiceTranscript = (spoken: string) => {
    const clean = spoken.trim();
    setVoiceTranscript(clean);
    if (!clean) return;
    if (isDirectMode) {
      setTypedAnswer(clean);
      return;
    }
    if (parsedBlanks.hasBlanks) {
      const normalizedSpoken = clean.replace(/\s+/g, '');
      const matched = pool.find((t) => {
        const tl = t.label.replace(/\u0640/g, '').trim();
        return tl && (clean.includes(tl) || normalizedSpoken.includes(tl.replace(/\s+/g, '')));
      });
      if (matched) handleSelectTileForBlank(matched);
      return;
    }
    // Order words or letters to match spoken phrase
    const norm = (s: string) =>
      s
        .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
        .replace(/[إأآٱ]/g, 'ا')
        .replace(/ة/g, 'ه')
        .replace(/ى/g, 'ي')
        .trim();
    const available = [...initialTokens];
    const picked: TokenTile[] = [];
    const tokens =
      questionType === 'words_sentence'
        ? norm(clean).split(/\s+/).filter(Boolean)
        : Array.from(norm(clean).replace(/\s+/g, ''));
    for (const tok of tokens) {
      const idx = available.findIndex((t) => norm(t.label) === tok);
      if (idx >= 0) {
        picked.push(available[idx]);
        available.splice(idx, 1);
      }
    }
    if (picked.length > 0) {
      setSelected(picked);
      setPool(available);
      if (result) setResult(null);
    }
  };

  const startVoiceAnswer = async () => {
    if (lockedByMistake || !canSubmit || recordingVoice || voiceChecking) return;
    setVoiceError(null);
    if (!subscriberToken && !adminToken) {
      setVoiceError('سجّل الدخول لاستخدام الإجابة بالصوت.');
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setVoiceError('المتصفح لا يدعم تسجيل الصوت.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      voiceStreamRef.current = stream;
      voiceChunksRef.current = [];
      const mr = new MediaRecorder(stream);
      voiceRecorderRef.current = mr;

      mr.ondataavailable = (ev) => {
        if (ev.data.size > 0) voiceChunksRef.current.push(ev.data);
      };
      mr.onstop = () => {
        stopVoiceStream();
        setRecordingVoice(false);
        const blob = new Blob(voiceChunksRef.current, { type: mr.mimeType || 'audio/webm' });
        setVoiceChecking(true);
        void evaluateAudioOnServer({
          blob,
          targetWord: expectedDisplay,
          feature: 'pronunciation',
          subscriberToken,
          adminToken,
        })
          .then((res) => {
            if (res.success && res.transcript) {
              applyVoiceTranscript(res.transcript);
            } else if (res.nonArabicDetected) {
              setVoiceError('لم يُتعرّف على نطق عربي واضح — حاول مرة أخرى.');
            } else {
              setVoiceError(res.error || 'لم يُسمع صوت واضح — حاول مرة أخرى.');
            }
          })
          .finally(() => setVoiceChecking(false));
      };

      mr.start();
      setRecordingVoice(true);
      setVoiceSeconds(0);
      voiceTimerRef.current = window.setInterval(() => {
        setVoiceSeconds((s) => {
          if (s + 1 >= maxVoiceSec) {
            mr.stop();
            return maxVoiceSec;
          }
          return s + 1;
        });
      }, 1000);
    } catch {
      setVoiceError('تعذر الوصول للميكروفون. يرجى منح الإذن والمحاولة مجدداً.');
    }
  };

  const handleSelectTileForBlank = (tile: TokenTile) => {
    if (!parsedBlanks.hasBlanks || lockedByMistake || isVoiceOnly) return;
    const total = parsedBlanks.expectedBlanks.length;
    if (total === 0) return;
    let targetIdx = activeBlankIdx;
    if (blankAssignments[targetIdx]) {
      const nextEmpty = parsedBlanks.expectedBlanks.findIndex((_, i) => !blankAssignments[i]);
      targetIdx = nextEmpty >= 0 ? nextEmpty : activeBlankIdx;
    }
    const nextMap = { ...blankAssignments, [targetIdx]: tile };
    setBlankAssignments(nextMap);
    const afterEmpty = parsedBlanks.expectedBlanks.findIndex((_, i) => !nextMap[i]);
    if (afterEmpty >= 0) setActiveBlankIdx(afterEmpty);
    if (result) setResult(null);
  };

  const handleClearBlank = (idx: number) => {
    if (lockedByMistake || lockOnMistake) return;
    setBlankAssignments((prev) => ({ ...prev, [idx]: null }));
    setActiveBlankIdx(idx);
    if (result) setResult(null);
  };

  const handleReset = () => {
    setPool(shuffleArray(initialTokens));
    setSelected([]);
    setBlankAssignments({});
    setDirectBlanks({});
    setActiveBlankIdx(0);
    setTypedAnswer('');
    setResult(null);
  };

  const handleCheckAndSubmit = async () => {
    if (!hasAnyAnswer || submitting || !canSubmit) return;

    const blankTexts: Record<number, string> = {};
    if (parsedBlanks.hasBlanks) {
      parsedBlanks.expectedBlanks.forEach((_, idx) => {
        blankTexts[idx] = isDirectMode
          ? (directBlanks[idx] || '').trim()
          : (blankAssignments[idx]?.label || '').trim();
      });
    }

    const verification = verifyDictationAnswer({
      questionType,
      correctAnswer: exercise.targetText,
      scrambledPool: exercise.scrambledPool,
      ignoreDiacritics: exercise.ignoreDiacritics,
      isDirectMode,
      selectedTexts: selected.map((t) => t.label),
      blankTexts,
      directText: typedAnswer.trim(),
    });

    const nextWrong = verification.isExact ? wrongAttempts : wrongAttempts + 1;
    setSubmitting(true);
    try {
      let savedMessage: string | undefined;
      let error: string | undefined;

      if (subscriberToken) {
        const totalInSubject = Math.max(1, subject.exercises.length);
        const otherExercises = new Map<number, number>();
        history
          .filter(
            (h) =>
              h.subjectName.trim() === subject.subjectName.trim() &&
              Number(h.exerciseNumber) !== Number(exercise.exerciseNumber)
          )
          .forEach((h) => {
            const exN = Number(h.exerciseNumber);
            const prev = otherExercises.get(exN) ?? -1;
            if (h.percentage > prev) otherExercises.set(exN, h.percentage);
          });
        const allScores = [...Array.from(otherExercises.values()), verification.percentage];
        const overallPercentage = Math.round(
          allScores.reduce((acc, v) => acc + v, 0) / Math.max(1, allScores.length)
        );
        const completedCount = otherExercises.size + 1;

        const formulaString = formatDictationFormulaString(
          verification.percentage,
          verification.isExact ? wrongAttempts : nextWrong
        );
        const res = await submitDictationAnswerOnServer(subscriberToken, {
          subjectName: subject.subjectName,
          exerciseNumber: exercise.exerciseNumber,
          targetText: verification.expectedDisplay,
          studentAnswer: verification.assembledAnswer,
          percentage: verification.percentage,
          mode: exercise.mode,
          modeLabel: getDictationTypeLabel(questionType),
          completedCountInSubject: completedCount,
          totalExercisesInSubject: totalInSubject,
          overallPercentage,
          formulaString,
        });

        if (res.success) {
          recordRetryAttempt('dictation', subscriber, retryKey);
          setRetryTick((t) => t + 1);
          savedMessage = 'تم حفظ إجابتك في ورقة answers 3 بنجاح!';
          setAttemptsUsed((prev) => prev + 1);
          if (!verification.isExact) {
            setWrongAttempts(nextWrong);
            if (lockOnMistake) setLockedByMistake(true);
          }
          setHistory((prev) => [
            {
              studentId: subscriber?.id || '',
              studentName: subscriber?.name || '',
              subjectName: subject.subjectName,
              exerciseNumber: exercise.exerciseNumber,
              percentage: verification.percentage,
              formulaString: res.formulaString || formulaString,
              studentAnswer: res.formulaString || formulaString,
              targetText: verification.expectedDisplay,
              mode: getDictationTypeLabel(questionType),
              completionStatus: res.completionStatus || `${completedCount} من ${totalInSubject}`,
              updatedAt: new Date().toISOString(),
            },
            ...prev,
          ]);
        } else {
          error = res.error || 'تعذر حفظ النتيجة في الشيت.';
        }
      } else {
        setAttemptsUsed((prev) => prev + 1);
        if (!verification.isExact) {
          setWrongAttempts(nextWrong);
          if (lockOnMistake) setLockedByMistake(true);
        }
        savedMessage = 'وضع المعاينة: سجّل دخولك كمشترك لحفظ نتيجتك في الشيت.';
      }

      setResult({
        percentage: verification.percentage,
        isExact: verification.isExact,
        studentAnswer: verification.assembledAnswer,
        expectedDisplay: verification.expectedDisplay,
        savedMessage,
        error,
      });
    } finally {
      setSubmitting(false);
    }
  };

  const isLetterOrdering =
    questionType === 'letters_word' || questionType === 'letters_sentence';
  const assembledPreview = isLetterOrdering
    ? selected.map((t) => t.label).join('')
    : selected.map((t) => t.label).join(' ');

  return (
    <div
      dir={activeLang === 'ar' ? 'rtl' : 'ltr'}
      className="max-w-3xl mx-auto p-4 sm:p-6 space-y-5"
    >
      {/* Header Card */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-indigo-700 bg-indigo-50 border border-indigo-200 px-2.5 py-0.5 rounded-full">
                <Keyboard className="w-3.5 h-3.5" />
                <span>{dt('title_badge')} • {getDictationTypeLabel(questionType)}</span>
              </span>
              {isVoiceOnly && (
                <span className="text-[10px] font-bold text-amber-800 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full">
                  {dt('voice_only_badge')} ({maxVoiceSec} {dt('sec_unit')})
                </span>
              )}
              {lockOnMistake && (
                <span className="text-[10px] font-bold text-rose-700 bg-rose-50 border border-rose-200 px-2 py-0.5 rounded-full">
                  {dt('no_undo_badge')}
                </span>
              )}
            </div>
            <h3 className="text-base sm:text-lg font-bold text-slate-900 mt-2">
              {localizedQuestionText ||
                (isDirectMode
                  ? dt('input_placeholder')
                  : parsedBlanks.hasBlanks
                    ? dt('blank_default_title')
                    : dt('order_default_title'))}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {localizedSubjectName} — #{exercise.exerciseNumber}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => handlePlayAudio(false)}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 text-white hover:bg-indigo-700 text-xs font-bold shadow-xs transition-colors cursor-pointer"
            >
              <Volume2
                className={`w-4 h-4 ${playingAudio === 'normal' || loadingAudio ? 'animate-pulse' : ''}`}
              />
              <span>
                {loadingAudio
                  ? dt('preparing_msg')
                  : playingAudio === 'normal'
                    ? dt('stop_audio_btn')
                    : dt('listen_btn')}
              </span>
            </button>
            <button
              type="button"
              onClick={() => handlePlayAudio(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl bg-indigo-50 text-indigo-700 border border-indigo-200 hover:bg-indigo-100 text-xs font-bold transition-colors cursor-pointer"
            >
              <Volume2 className={`w-3.5 h-3.5 ${playingAudio === 'slow' ? 'animate-pulse' : ''}`} />
              <span>{playingAudio === 'slow' ? dt('stop_short') : dt('slow_btn')}</span>
            </button>
          </div>
        </div>

        {audioNotice && (
          <p className="text-[11px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
            {audioNotice}
          </p>
        )}

        {exercise.hint && (
          <div className="pt-1">
            <button
              type="button"
              onClick={() => setShowHint((v) => !v)}
              className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 hover:text-indigo-700 cursor-pointer"
            >
              <HelpCircle className="w-3.5 h-3.5" />
              <span>{showHint ? dt('hide_hint_btn') : dt('show_hint_btn')}</span>
            </button>
            {showHint && (
              <p className="mt-1.5 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
                {exercise.hint}
              </p>
            )}
          </div>
        )}

        {displayImageUrl && (
          <div className="rounded-xl border border-slate-200 bg-slate-50 overflow-hidden max-h-56 flex items-center justify-center">
            <ResilientImage
              src={displayImageUrl}
              alt={parsedQuestion.text || 'صورة السؤال'}
              className="w-full h-full max-h-56 object-contain"
            />
          </div>
        )}
      </div>

      {/* Interactive Area */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
        {/* Voice Answer Controls (always shown for voice_only, optional helper for both) */}
        <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5">
          <div className="text-xs font-semibold text-slate-700">
            {isVoiceOnly
              ? `${dt('voice_only_prompt')} (${maxVoiceSec} ${dt('sec_unit')})`
              : `${dt('voice_or_tap_prompt')} (${maxVoiceSec} ${dt('sec_unit')})`}
          </div>
          <div className="flex items-center gap-2">
            {!recordingVoice ? (
              <button
                type="button"
                disabled={lockedByMistake || !canSubmit || voiceChecking}
                onClick={() => void startVoiceAnswer()}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-slate-900 text-white hover:bg-slate-800 text-xs font-bold cursor-pointer disabled:opacity-40"
              >
                <Mic className="w-3.5 h-3.5" />
                <span>{voiceChecking ? dt('analyzing_msg') : dt('answer_voice_btn')}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={stopVoiceRecording}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-rose-600 text-white hover:bg-rose-700 text-xs font-bold cursor-pointer"
              >
                <Square className="w-3 h-3 fill-current" />
                <span>{dt('stop_short')} ({voiceSeconds} {dt('sec_unit')})</span>
              </button>
            )}
          </div>
        </div>
        {voiceTranscript && (
          <div className="text-xs bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-xl px-3 py-2">
            <span className="font-semibold">{dt('heard_label')}: </span>
            <span className="font-bold">{voiceTranscript}</span>
          </div>
        )}
        {voiceError && (
          <div className="text-xs bg-rose-50 border border-rose-200 text-rose-800 rounded-xl px-3 py-2 font-semibold">
            {voiceError}
          </div>
        )}
        {parsedBlanks.hasBlanks ? (
          <div className="space-y-4">
            {/* Word / Sentence Template with Blanks (exact spoke-2 style!) */}
            <div className="space-y-1.5">
              <span className="text-xs font-bold text-slate-700">
                {questionType === 'fill_letter'
                  ? dt('blank_letter_prompt')
                  : dt('blank_word_prompt')}
              </span>
              <div
                className={`min-h-[88px] p-4 rounded-2xl border-2 border-indigo-200 bg-indigo-50/40 flex flex-wrap items-center justify-center ${
                  questionType === 'fill_letter' ? 'gap-0.5 text-3xl sm:text-4xl' : 'gap-2 text-lg sm:text-2xl'
                } font-bold text-slate-900 leading-relaxed`}
                style={{ fontFamily: 'var(--font-display)' }}
              >
                {parsedBlanks.segments.map((seg, sIdx) => {
                  if (seg.kind === 'fixed') {
                    return (
                      <span key={`fixed-${sIdx}`} className="leading-relaxed whitespace-pre-wrap">
                        {seg.text}
                      </span>
                    );
                  }
                  const bIdx = seg.blankIndex ?? 0;
                  if (isDirectMode) {
                    return (
                      <input
                        key={`dblank-${sIdx}`}
                        type="text"
                        value={directBlanks[bIdx] || ''}
                        onChange={(e) => {
                          setDirectBlanks((prev) => ({ ...prev, [bIdx]: e.target.value }));
                          if (result) setResult(null);
                        }}
                        placeholder="؟"
                        className={`${
                          questionType === 'fill_letter' ? 'w-14 text-2xl' : 'w-28 text-base'
                        } text-center px-2 py-1 mx-0.5 rounded-xl border-2 border-indigo-500 bg-white text-indigo-800 focus:outline-none focus:ring-2 focus:ring-indigo-300`}
                      />
                    );
                  }
                  const filled = blankAssignments[bIdx];
                  const isActive = activeBlankIdx === bIdx;
                  return (
                    <button
                      key={`blank-${sIdx}`}
                      type="button"
                      onClick={() => (filled ? handleClearBlank(bIdx) : setActiveBlankIdx(bIdx))}
                      className={`inline-flex items-center justify-center px-2.5 py-1 mx-0.5 rounded-xl border-2 transition-colors cursor-pointer ${
                        questionType === 'fill_letter' ? 'min-w-[46px] text-2xl sm:text-3xl' : 'min-w-[84px] text-base sm:text-xl'
                      } ${
                        filled
                          ? 'bg-indigo-600 border-indigo-600 text-white shadow-xs hover:bg-indigo-700'
                          : isActive
                            ? 'bg-white border-indigo-600 text-indigo-600 ring-2 ring-indigo-200'
                            : 'bg-white border-dashed border-indigo-300 text-slate-400 hover:border-indigo-500'
                      }`}
                      title={filled ? 'اضغط لإزالة الاختيار' : 'اضغط لتحديد هذا الفراغ'}
                    >
                      {filled ? filled.label : '___'}
                    </button>
                  );
                })}
              </div>
            </div>

            {!isDirectMode && (
              <div className="space-y-1.5">
                <span className="text-xs font-bold text-slate-700">{dt('choose_options_label')}</span>
                <div className="min-h-[68px] p-3 rounded-xl border border-slate-200 bg-slate-50 flex flex-wrap gap-2 items-center justify-center">
                  {pool.map((tile) => {
                    const isUsed = usedBlankTileIds.has(tile.id);
                    return (
                      <button
                        key={tile.id}
                        type="button"
                        disabled={isUsed}
                        onClick={() => handleSelectTileForBlank(tile)}
                        className={`px-4 py-2.5 rounded-xl border text-base sm:text-lg font-bold transition-colors inline-flex items-center gap-1.5 ${
                          isUsed
                            ? 'bg-slate-100 border-slate-200 text-slate-400 opacity-50 cursor-not-allowed'
                            : 'bg-white border-slate-300 text-slate-900 hover:border-indigo-500 hover:bg-indigo-50 shadow-2xs cursor-pointer'
                        }`}
                      >
                        <span>{tile.label}</span>
                        {tile.positionHint && (
                          <span className="text-[10px] font-semibold text-slate-500">
                            ({tile.positionHint})
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        ) : isDirectMode ? (
          <div className="space-y-2">
            <label className="block text-xs font-bold text-slate-700">{dt('type_answer_label')}</label>
            <textarea
              rows={3}
              value={typedAnswer}
              onChange={(e) => {
                setTypedAnswer(e.target.value);
                if (result) setResult(null);
              }}
              placeholder={dt('input_placeholder')}
              className="w-full px-4 py-3 rounded-xl border-2 border-slate-200 focus:border-indigo-600 focus:outline-none text-base font-semibold leading-relaxed bg-slate-50"
            />
          </div>
        ) : (
          <div className="space-y-4">
            {/* Answer Slots */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-700">{dt('your_order_label')}</span>
                {selected.length > 0 && (
                  <button
                    type="button"
                    onClick={handleReset}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>{dt('reorder_btn')}</span>
                  </button>
                )}
              </div>
              <div className="min-h-[76px] p-3 rounded-xl border-2 border-dashed border-indigo-200 bg-indigo-50/40 flex flex-wrap gap-2 items-center">
                {selected.length === 0 ? (
                  <span className="text-xs text-slate-400">
                    {dt('tap_cards_hint')}
                  </span>
                ) : (
                  selected.map((tile) => (
                    <button
                      key={tile.id}
                      type="button"
                      onClick={() => {
                        if (lockedByMistake || lockOnMistake || isVoiceOnly) return;
                        setSelected((prev) => prev.filter((t) => t.id !== tile.id));
                        setPool((prev) => [...prev, tile]);
                        if (result) setResult(null);
                      }}
                      className={`px-3.5 py-2 rounded-xl bg-indigo-600 text-white text-sm sm:text-base font-bold shadow-xs transition-colors ${
                        lockedByMistake || lockOnMistake || isVoiceOnly
                          ? 'opacity-90 cursor-default'
                          : 'hover:bg-indigo-700 cursor-pointer'
                      }`}
                    >
                      {tile.label}
                    </button>
                  ))
                )}
              </div>
              {isLetterOrdering && selected.length > 0 && (
                <div className="text-center text-lg sm:text-2xl font-bold text-indigo-800 bg-indigo-50/70 border border-indigo-100 rounded-xl py-2 px-3">
                  {assembledPreview}
                </div>
              )}
            </div>

            {/* Shuffled Pool */}
            <div className="space-y-1.5">
              <span className="text-xs font-bold text-slate-700">{dt('available_cards_label')}</span>
              <div className="min-h-[68px] p-3 rounded-xl border border-slate-200 bg-slate-50 flex flex-wrap gap-2 items-center">
                {pool.length === 0 ? (
                  <span className="text-xs text-emerald-700 font-semibold">
                    {dt('all_cards_used')}
                  </span>
                ) : (
                  pool.map((tile) => (
                    <button
                      key={tile.id}
                      type="button"
                      disabled={lockedByMistake || isVoiceOnly}
                      onClick={() => {
                        if (lockedByMistake || isVoiceOnly) return;
                        setPool((prev) => prev.filter((t) => t.id !== tile.id));
                        setSelected((prev) => [...prev, tile]);
                        if (result) setResult(null);
                      }}
                      className={`px-3.5 py-2 rounded-xl bg-white border border-slate-300 text-slate-900 text-sm sm:text-base font-bold transition-colors shadow-2xs inline-flex items-center gap-1.5 ${
                        lockedByMistake || isVoiceOnly
                          ? 'opacity-50 cursor-not-allowed'
                          : 'hover:border-indigo-500 hover:bg-indigo-50 cursor-pointer'
                      }`}
                    >
                      <span>{tile.label}</span>
                      {tile.positionHint && (
                        <span className="text-[10px] font-semibold text-slate-500">
                          ({tile.positionHint})
                        </span>
                      )}
                    </button>
                  ))
                )}
              </div>
            </div>
          </div>
        )}

        {/* Controls */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
          <div className="text-[11px] text-slate-500 tabular-nums">
            {lockedByMistake
              ? dt('attempts_locked')
              : retryStatus.isUnlimited
                ? `${dt('attempts_unlimited')} (${attemptsUsed})`
                : retryStatus.isDisabled
                  ? retryStatus.canRetry
                    ? dt('attempt_single')
                    : dt('attempts_locked')
                  : `${dt('attempts_remaining')}: ${retryStatus.remainingRetries} / ${retryStatus.maxRetries}`}
          </div>
          <div className="flex items-center gap-2">
            {!lockOnMistake && (
              <button
                type="button"
                onClick={handleReset}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 text-xs font-bold cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>{dt('clear_btn')}</span>
              </button>
            )}
            <button
              type="button"
              disabled={!hasAnyAnswer || submitting || !canSubmit}
              onClick={() => void handleCheckAndSubmit()}
              className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-slate-900 text-white hover:bg-slate-800 text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{submitting ? '...' : dt('submit_btn')}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Result Banner */}
      {result && (
        <div
          className={`rounded-2xl border p-4 space-y-2 ${
            result.isExact
              ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
              : result.percentage >= 50
                ? 'bg-amber-50 border-amber-200 text-amber-950'
                : 'bg-rose-50 border-rose-200 text-rose-950'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-bold text-sm">
              {result.isExact ? (
                <CheckCircle2 className="w-5 h-5 text-emerald-600" />
              ) : (
                <XCircle className="w-5 h-5 text-rose-600" />
              )}
              <span>
                {result.isExact
                  ? dt('correct_msg')
                  : result.percentage >= 70
                    ? dt('almost_msg')
                    : dt('wrong_msg')}
              </span>
            </div>
            <span className="text-lg font-extrabold tabular-nums">{result.percentage}%</span>
          </div>
          {!result.isExact && (
            <div className="text-xs opacity-90">
              <span className="font-semibold">{dt('expected_label')}: </span>
              <span className="font-bold">{result.expectedDisplay}</span>
            </div>
          )}
          {result.savedMessage && (
            <p className="text-[11px] font-semibold opacity-85">{result.savedMessage}</p>
          )}
          {result.error && <p className="text-[11px] font-bold text-rose-700">{result.error}</p>}
        </div>
      )}

      {/* Previous Attempts */}
      {previousForThis.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2">
          <h4 className="text-xs font-bold text-slate-700">{dt('previous_attempts_title')}</h4>
          <div className="space-y-1.5">
            {previousForThis.slice(0, 5).map((item, idx) => (
              <div
                key={`${item.updatedAt}-${idx}`}
                className="flex flex-wrap items-center justify-between gap-2 text-xs bg-slate-50 border border-slate-100 rounded-xl px-3 py-2"
              >
                <span className="text-slate-700 truncate">
                  {item.formulaString || item.studentAnswer || '—'}
                </span>
                <span className="font-bold tabular-nums text-indigo-700">{item.percentage}%</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
