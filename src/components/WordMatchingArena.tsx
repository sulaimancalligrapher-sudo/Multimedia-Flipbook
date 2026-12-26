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
  AlertCircle,
  Award,
  CheckCircle2,
  Clock,
  Loader2,
  Lock,
  Mic,
  MousePointer,
  Pause,
  Play,
  RotateCcw,
  Square,
  Volume2,
  X,
  ZoomIn,
} from 'lucide-react';
import type {
  MatchingExercise,
  MatchingHistoryItem,
  MatchingLessonSubject,
  SubscriberProfile,
} from '../types/flipbook';
import { getSupportedAudioMimeType } from '../utils/arabicSpeechVerify';
import {
  evaluateAudioOnServer,
  fetchMatchingHistory,
  submitMatchingAnswerOnServer,
} from '../utils/matchingClient';
import {
  findBestCandidateMatch,
  getDirectAudioUrl,
  getDirectImageUrl,
  parseMatchingCardValue,
  parseQuestionBlocks,
  playMatchingChime,
  type MatchingCardType,
} from '../utils/matchingMedia';
import ResilientImage from './ResilientImage';

interface ShuffledCard {
  id: string;
  pairId: string;
  pairIndex: number;
  side: 'r' | 'l';
  cardType: MatchingCardType;
  text: string;
  mediaUrl: string;
  imageUrl: string;
  audioUrl: string;
  rawText: string;
  isDistractor?: boolean;
}

function shuffleArray<T>(list: T[]): T[] {
  const arr = [...list];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

interface WordMatchingArenaProps {
  subject: MatchingLessonSubject;
  exercise: MatchingExercise;
  subscriber?: SubscriberProfile | null;
  subscriberToken?: string | null;
  adminToken?: string | null;
  langOverride?: ExerciseLang;
}

export default function WordMatchingArena({
  subject,
  exercise,
  subscriber,
  subscriberToken,
  adminToken,
  langOverride,
}: WordMatchingArenaProps) {
  const effectiveLockOnMistake = Boolean(exercise.lockOnMistake);
  const showMistakeFeedback = exercise.showMistakeFeedback !== false;
  const allowVoiceOnly = exercise.inputMode === 'voice_only';
  const voiceDurationSeconds =
    typeof exercise.durationSeconds === 'number' && exercise.durationSeconds > 0
      ? exercise.durationSeconds
      : 4;
  const maxRetries =
    exercise.allowRetry === false
      ? 0
      : typeof exercise.maxRetries === 'number'
        ? exercise.maxRetries
        : 3;

  const activeLang = useMemo(
    () => getActiveUiLang(subscriber?.preferredLang, langOverride),
    [subscriber?.preferredLang, langOverride]
  );
  const [exTr, setExTr] = useState<ExerciseTranslationsData>(() =>
    getExerciseTrLocal('matching')
  );
  useEffect(() => {
    let cancelled = false;
    void fetchExerciseTrFromSheets('matching').then((loaded) => {
      if (!cancelled) setExTr(loaded);
    });
    return () => {
      cancelled = true;
    };
  }, [activeLang, exercise.exerciseNumber]);
  const mt = useCallback(
    (key: string) => getExStaticText(exTr, 'matching', key, activeLang),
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

  const [interactionMode, setInteractionMode] = useState<'tap' | 'voice'>(
    allowVoiceOnly ? 'voice' : 'tap'
  );
  const [rightItems, setRightItems] = useState<ShuffledCard[]>([]);
  const [leftItems, setLeftItems] = useState<ShuffledCard[]>([]);
  const [selectedRightId, setSelectedRightId] = useState<string | null>(null);
  const [matchedPairIds, setMatchedPairIds] = useState<Set<string>>(() => new Set());
  const [lockedWrongPairIds, setLockedWrongPairIds] = useState<Set<string>>(() => new Set());
  const [wrongFlashIds, setWrongFlashIds] = useState<string[]>([]);
  const [correctCount, setCorrectCount] = useState(0);
  const [wrongCount, setWrongCount] = useState(0);
  const [exerciseFinished, setExerciseFinished] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitNotice, setSubmitNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [historyLoading, setHistoryLoading] = useState(Boolean(subscriberToken || adminToken));
  const [previousHistory, setPreviousHistory] = useState<MatchingHistoryItem[]>([]);
  const [attemptsUsed, setAttemptsUsed] = useState(0);
  const [allowPlayingNow, setAllowPlayingNow] = useState(true);

  // Media preview & lightbox
  const [zoomedImageUrl, setZoomedImageUrl] = useState<string | null>(null);
  const [playingAudioKey, setPlayingAudioKey] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  // SVG curved connecting lines between paired cards
  const gridContainerRef = useRef<HTMLDivElement | null>(null);
  const [connections, setConnections] = useState<
    Array<{ key: string; rightId: string; leftId: string; isCorrect: boolean; isTemp?: boolean }>
  >([]);
  const [svgLines, setSvgLines] = useState<
    Array<{ key: string; d: string; x1: number; y1: number; x2: number; y2: number; isCorrect: boolean; isTemp?: boolean }>
  >([]);

  // Voice mode recording (server-side Gemini -> Groq Whisper)
  const [isRecording, setIsRecording] = useState(false);
  const [isEvaluatingVoice, setIsEvaluatingVoice] = useState(false);
  const [voiceFeedback, setVoiceFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  const questionBlocks = useMemo(
    () => parseQuestionBlocks(exercise.questionText),
    [exercise.questionText]
  );

  const buildShuffledCards = useCallback(() => {
    const rList: ShuffledCard[] = [];
    const lList: ShuffledCard[] = [];
    exercise.pairs.forEach((pair, idx) => {
      const pid = pair.id || `pair-${idx}`;
      const r = parseMatchingCardValue(pair.rightText);
      const l = parseMatchingCardValue(pair.leftText);
      const hasR = Boolean(r.rawValue.trim() && (r.text || r.imageUrl || r.audioUrl));
      const hasL = Boolean(l.rawValue.trim() && (l.text || l.imageUrl || l.audioUrl));
      if (!hasR && !hasL) return;
      const isDistractor = !(hasR && hasL);
      if (hasR) {
        rList.push({
          id: `r-${pid}`,
          pairId: pid,
          pairIndex: idx + 1,
          side: 'r',
          cardType: r.type,
          text: r.text,
          mediaUrl: r.mediaUrl,
          imageUrl: r.imageUrl,
          audioUrl: r.audioUrl,
          rawText: r.rawValue,
          isDistractor,
        });
      }
      if (hasL) {
        lList.push({
          id: `l-${pid}`,
          pairId: pid,
          pairIndex: idx + 1,
          side: 'l',
          cardType: l.type,
          text: l.text,
          mediaUrl: l.mediaUrl,
          imageUrl: l.imageUrl,
          audioUrl: l.audioUrl,
          rawText: l.rawValue,
          isDistractor,
        });
      }
    });
    setRightItems(shuffleArray(rList));
    setLeftItems(shuffleArray(lList));
    setSelectedRightId(null);
    setMatchedPairIds(new Set());
    setLockedWrongPairIds(new Set());
    setWrongFlashIds([]);
    setConnections([]);
    setSvgLines([]);
    setCorrectCount(0);
    setWrongCount(0);
    setExerciseFinished(false);
    setSubmitNotice(null);
    setVoiceFeedback(null);
  }, [exercise]);

  const recomputeSvgLines = useCallback(() => {
    const container = gridContainerRef.current;
    if (!container) return;
    const cRect = container.getBoundingClientRect();
    const next: Array<{
      key: string;
      d: string;
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      isCorrect: boolean;
      isTemp?: boolean;
    }> = [];
    for (const conn of connections) {
      const rEl = container.querySelector(`[data-card-id="${conn.rightId}"]`);
      const lEl = container.querySelector(`[data-card-id="${conn.leftId}"]`);
      if (!rEl || !lEl) continue;
      const rRect = rEl.getBoundingClientRect();
      const lRect = lEl.getBoundingClientRect();
      const rCx = rRect.left + rRect.width / 2;
      const lCx = lRect.left + lRect.width / 2;
      const x1 = rCx > lCx ? rRect.left - cRect.left : rRect.right - cRect.left;
      const y1 = rRect.top + rRect.height / 2 - cRect.top;
      const x2 = rCx > lCx ? lRect.right - cRect.left : lRect.left - cRect.left;
      const y2 = lRect.top + lRect.height / 2 - cRect.top;
      const dx = Math.abs(x2 - x1);
      const cpOffset = Math.max(24, dx * 0.45);
      const c1x = rCx > lCx ? x1 - cpOffset : x1 + cpOffset;
      const c2x = rCx > lCx ? x2 + cpOffset : x2 - cpOffset;
      next.push({
        key: conn.key,
        d: `M ${x1} ${y1} C ${c1x} ${y1}, ${c2x} ${y2}, ${x2} ${y2}`,
        x1,
        y1,
        x2,
        y2,
        isCorrect: conn.isCorrect,
        isTemp: conn.isTemp,
      });
    }
    setSvgLines(next);
  }, [connections]);

  useEffect(() => {
    const raf = requestAnimationFrame(recomputeSvgLines);
    const el = gridContainerRef.current;
    let ro: ResizeObserver | null = null;
    if (el && typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(() => recomputeSvgLines());
      ro.observe(el);
    }
    window.addEventListener('resize', recomputeSvgLines);
    return () => {
      cancelAnimationFrame(raf);
      ro?.disconnect();
      window.removeEventListener('resize', recomputeSvgLines);
    };
  }, [recomputeSvgLines, rightItems, leftItems]);

  useEffect(() => {
    buildShuffledCards();
    setInteractionMode(allowVoiceOnly ? 'voice' : 'tap');
  }, [buildShuffledCards, allowVoiceOnly]);

  // Load existing history for subscriber to check lock/previous submission
  useEffect(() => {
    const token = subscriberToken || adminToken;
    if (!token) {
      setHistoryLoading(false);
      return;
    }
    let cancelled = false;
    setHistoryLoading(true);
    fetchMatchingHistory(token, subscriber?.id)
      .then((res) => {
        if (cancelled) return;
        if (res.success && Array.isArray(res.history)) {
          setPreviousHistory(res.history);
          const matchingRows = res.history.filter(
            (h) =>
              h.subjectName.trim() === subject.subjectName.trim() &&
              Number(h.exerciseNumber) === Number(exercise.exerciseNumber)
          );
          setAttemptsUsed(matchingRows.length);
          if (
            maxRetries >= 0 &&
            matchingRows.length > 0 &&
            matchingRows.length >= maxRetries + 1 &&
            !adminToken
          ) {
            setAllowPlayingNow(false);
          } else {
            setAllowPlayingNow(true);
          }
        }
      })
      .finally(() => {
        if (!cancelled) setHistoryLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [subscriberToken, adminToken, subscriber?.id, subject.subjectName, exercise.exerciseNumber, maxRetries]);

  const stopAudioPlayback = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    setPlayingAudioKey(null);
  }, []);

  useEffect(() => {
    return () => {
      stopAudioPlayback();
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        try {
          recorderRef.current.stop();
        } catch {
          // ignore
        }
      }
    };
  }, [stopAudioPlayback]);

  const togglePlayAudio = (key: string, rawUrl: string) => {
    if (playingAudioKey === key) {
      stopAudioPlayback();
      return;
    }
    stopAudioPlayback();
    const url = getDirectAudioUrl(rawUrl);
    if (!url) return;
    const audio = new Audio(url);
    audioRef.current = audio;
    setPlayingAudioKey(key);
    audio.onended = () => setPlayingAudioKey(null);
    audio.onerror = () => setPlayingAudioKey(null);
    void audio.play().catch(() => setPlayingAudioKey(null));
  };

  const completePairsCount = useMemo(() => {
    return exercise.pairs.filter((pair) => {
      const r = parseMatchingCardValue(pair.rightText);
      const l = parseMatchingCardValue(pair.leftText);
      const hasR = Boolean(r.rawValue.trim() && (r.text || r.imageUrl || r.audioUrl));
      const hasL = Boolean(l.rawValue.trim() && (l.text || l.imageUrl || l.audioUrl));
      return hasR && hasL;
    }).length;
  }, [exercise.pairs]);

  const finishAndSubmit = useCallback(
    async (finalCorrect: number, finalWrong: number) => {
      setExerciseFinished(true);
      const totalPairs = Math.max(1, completePairsCount);
      const denominator = effectiveLockOnMistake
        ? totalPairs
        : Math.max(totalPairs, finalCorrect + finalWrong);
      const percentage = Math.round((finalCorrect / denominator) * 100);
      const formulaString = effectiveLockOnMistake
        ? `(${totalPairs} كلمات - ${finalCorrect} صحيح - ${finalWrong} خطأ = ${percentage}%)`
        : `(${totalPairs} - الصحيح ${finalCorrect} - أخطاء المحاولات ${finalWrong} = ${percentage}%)`;

      if (!subscriberToken) {
        setSubmitNotice({
          ok: true,
          text: `انتهى التمرين (معاينة): ${formulaString}`,
        });
        return;
      }

      setSubmitting(true);
      try {
        const subjectExercises = subject.exercises || [];
        const totalInSubject = Math.max(1, subjectExercises.length);
        const completedSet = new Set<number>(
          previousHistory
            .filter((h) => h.subjectName.trim() === subject.subjectName.trim())
            .map((h) => Number(h.exerciseNumber))
        );
        completedSet.add(Number(exercise.exerciseNumber));
        const completedCount = completedSet.size;
        const otherScores = previousHistory
          .filter(
            (h) =>
              h.subjectName.trim() === subject.subjectName.trim() &&
              Number(h.exerciseNumber) !== Number(exercise.exerciseNumber)
          )
          .map((h) => Number(h.percentage) || 0);
        const allScores = [...otherScores, percentage];
        const overallPercentage = Math.round(
          allScores.reduce((acc, v) => acc + v, 0) / Math.max(1, allScores.length)
        );

        const res = await submitMatchingAnswerOnServer(subscriberToken, {
          subjectName: subject.subjectName,
          exerciseNumber: exercise.exerciseNumber,
          totalPairs,
          correctCount: finalCorrect,
          wrongCount: finalWrong,
          percentage,
          totalExercisesInSubject: totalInSubject,
          completedCountInSubject: completedCount,
          overallPercentage,
          modeDescription: effectiveLockOnMistake ? 'محاولة واحدة' : 'إعادة المحاولة',
          formulaString,
        });

        if (res.success) {
          setAttemptsUsed((prev) => prev + 1);
          setPreviousHistory((prev) => [
            {
              studentId: subscriber?.id || '',
              studentName: subscriber?.name || '',
              subjectName: subject.subjectName,
              exerciseNumber: exercise.exerciseNumber,
              percentage,
              formulaString,
              completionStatus: `${completedCount} من ${totalInSubject}`,
              updatedAt: new Date().toISOString(),
            },
            ...prev,
          ]);
          setSubmitNotice({
            ok: true,
            text: `تم حفظ نتيجتك في الجدول: ${formulaString}`,
          });
        } else {
          setSubmitNotice({
            ok: false,
            text: res.error || 'تعذر حفظ النتيجة في Google Sheets.',
          });
        }
      } finally {
        setSubmitting(false);
      }
    },
    [
      exercise,
      subject,
      effectiveLockOnMistake,
      subscriberToken,
      subscriber,
      previousHistory,
    ]
  );

  const attemptMatch = useCallback(
    (rightCard: ShuffledCard, leftCard: ShuffledCard) => {
      if (exerciseFinished || !allowPlayingNow) return;
      if (
        matchedPairIds.has(rightCard.pairId) ||
        matchedPairIds.has(leftCard.pairId) ||
        lockedWrongPairIds.has(rightCard.pairId)
      ) {
        return;
      }

      if (!rightCard.isDistractor && !leftCard.isDistractor && rightCard.pairId === leftCard.pairId) {
        playMatchingChime('success');
        const nextMatched = new Set(matchedPairIds);
        nextMatched.add(rightCard.pairId);
        const nextCorrect = correctCount + 1;
        setMatchedPairIds(nextMatched);
        setCorrectCount(nextCorrect);
        setSelectedRightId(null);
        setConnections((prev) => [
          ...prev.filter((c) => !c.isTemp && c.rightId !== rightCard.id && c.leftId !== leftCard.id),
          { key: `ok-${rightCard.id}-${leftCard.id}`, rightId: rightCard.id, leftId: leftCard.id, isCorrect: true },
        ]);

        if (nextMatched.size + lockedWrongPairIds.size >= Math.max(1, completePairsCount)) {
          void finishAndSubmit(nextCorrect, wrongCount);
        }
      } else {
        playMatchingChime('error');
        const nextWrong = wrongCount + 1;
        setWrongCount(nextWrong);
        const errKey = `err-${rightCard.id}-${leftCard.id}-${Date.now()}`;
        if (effectiveLockOnMistake && !rightCard.isDistractor) {
          setConnections((prev) => [
            ...prev.filter((c) => c.rightId !== rightCard.id),
            { key: errKey, rightId: rightCard.id, leftId: leftCard.id, isCorrect: false, isTemp: false },
          ]);
        } else if (showMistakeFeedback) {
          setConnections((prev) => [
            ...prev,
            { key: errKey, rightId: rightCard.id, leftId: leftCard.id, isCorrect: false, isTemp: true },
          ]);
          window.setTimeout(() => {
            setConnections((prev) => prev.filter((c) => c.key !== errKey));
          }, 600);
        }
        if (showMistakeFeedback) {
          setWrongFlashIds([rightCard.id, leftCard.id]);
          window.setTimeout(() => setWrongFlashIds([]), 550);
        }
        if (effectiveLockOnMistake && !rightCard.isDistractor) {
          const nextLocked = new Set(lockedWrongPairIds);
          nextLocked.add(rightCard.pairId);
          setLockedWrongPairIds(nextLocked);
          setSelectedRightId(null);
          if (matchedPairIds.size + nextLocked.size >= Math.max(1, completePairsCount)) {
            void finishAndSubmit(correctCount, nextWrong);
          }
        } else {
          setSelectedRightId(null);
        }
      }
    },
    [
      exerciseFinished,
      allowPlayingNow,
      matchedPairIds,
      lockedWrongPairIds,
      correctCount,
      wrongCount,
      showMistakeFeedback,
      effectiveLockOnMistake,
      completePairsCount,
      finishAndSubmit,
    ]
  );

  const handleSelectRight = (card: ShuffledCard) => {
    if (exerciseFinished || matchedPairIds.has(card.pairId) || lockedWrongPairIds.has(card.pairId)) {
      return;
    }
    playMatchingChime('tap');
    setSelectedRightId((prev) => (prev === card.id ? null : card.id));
    setVoiceFeedback(null);
  };

  const handleSelectLeft = (card: ShuffledCard) => {
    if (exerciseFinished || matchedPairIds.has(card.pairId) || lockedWrongPairIds.has(card.pairId)) {
      return;
    }
    if (!selectedRightId) {
      setVoiceFeedback({ ok: false, text: 'اختر بطاقة من العمود الأيمن أولاً.' });
      return;
    }
    const rightCard = rightItems.find((r) => r.id === selectedRightId);
    if (rightCard) {
      attemptMatch(rightCard, card);
    }
  };

  const stopVoiceMatch = () => {
    const rec = recorderRef.current;
    if (rec && rec.state !== 'inactive') {
      try {
        rec.stop();
      } catch {
        // ignore
      }
    }
    setIsRecording(false);
  };

  const startVoiceMatch = async () => {
    if (!selectedRightId) {
      setVoiceFeedback({ ok: false, text: 'اختر البطاقة من اليمين أولاً ثم انطق الإجابة المطابقة من اليسار.' });
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setVoiceFeedback({ ok: false, text: 'المتصفح لا يدعم تسجيل الصوت.' });
      return;
    }
    setVoiceFeedback(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const preferredMime = getSupportedAudioMimeType();
      const recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);
      recorderRef.current = recorder;
      chunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || preferredMime || 'audio/webm' });
        chunksRef.current = [];
        const rightCard = rightItems.find((r) => r.id === selectedRightId);
        if (!rightCard) return;

        setIsEvaluatingVoice(true);
        try {
          const availableLeft = leftItems.filter(
            (l) => !matchedPairIds.has(l.pairId) && !lockedWrongPairIds.has(l.pairId)
          );
          const candidateTexts = availableLeft
            .map((l) => l.text.trim())
            .filter(Boolean);
          const evalRes = await evaluateAudioOnServer({
            blob,
            candidates: candidateTexts,
            feature: 'matching',
            subscriberToken,
            adminToken,
          });
          if (!evalRes.success) {
            setVoiceFeedback({
              ok: false,
              text: evalRes.error || 'تعذر تحليل الصوت حالياً. يمكنك استخدام النقر مؤقتاً.',
            });
            return;
          }
          const spoken = String(evalRes.transcript || '').trim();
          if (!spoken) {
            setVoiceFeedback({ ok: false, text: 'لم يُسمع صوت واضح، حاول مرة أخرى.' });
            return;
          }
          const best = findBestCandidateMatch(spoken, candidateTexts);
          if (!best || best.score < 55) {
            setVoiceFeedback({
              ok: false,
              text: `سُمع: «${spoken}» — لم يتطابق مع أي بطاقة متاحة.`,
            });
            return;
          }
          const matchedLeft = availableLeft.find((l) => l.text.trim() === best.candidate);
          if (matchedLeft) {
            setVoiceFeedback({
              ok: matchedLeft.pairId === rightCard.pairId,
              text: `سُمع: «${spoken}» ← اختيرت «${matchedLeft.text}»`,
            });
            attemptMatch(rightCard, matchedLeft);
          }
        } finally {
          setIsEvaluatingVoice(false);
        }
      };
      recorder.start(150);
      setIsRecording(true);
      window.setTimeout(() => {
        if (recorder.state === 'recording') stopVoiceMatch();
      }, Math.max(2, voiceDurationSeconds) * 1000);
    } catch {
      setVoiceFeedback({ ok: false, text: 'تعذر الوصول للميكروفون. فعّل إذن الميكروفون.' });
    }
  };

  const renderCardContent = (card: ShuffledCard, sideKey: string) => {
    const hasImg = Boolean(card.imageUrl);
    const localizedCardAudio = getExLocalizedAudioUrlMulti(
      exTr,
      [
        makeExerciseAudioKey(
          subject.subjectName,
          exercise.exerciseNumber,
          `p${card.pairIndex}_${card.side}`
        ),
      ],
      card.audioUrl,
      activeLang
    );
    const hasAud = Boolean(localizedCardAudio);
    if (hasImg || hasAud) {
      const aKey = `${sideKey}-${card.id}`;
      const isPlaying = playingAudioKey === aKey;
      return (
        <div className="w-full space-y-1.5">
          {hasImg && (
            <div className="relative rounded-lg overflow-hidden bg-slate-100 h-20 sm:h-24 flex items-center justify-center">
              <ResilientImage
                src={getDirectImageUrl(card.imageUrl)}
                alt={card.text || 'صورة البطاقة'}
                compactFallback
                className="w-full h-full object-contain"
              />
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setZoomedImageUrl(getDirectImageUrl(card.imageUrl));
                }}
                aria-label="تكبير الصورة"
                className="absolute bottom-1 left-1 w-6 h-6 rounded-md bg-slate-900/70 text-white flex items-center justify-center hover:bg-slate-900 cursor-pointer"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
          <div className="flex flex-wrap items-center justify-center gap-1.5">
            {hasAud && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  togglePlayAudio(aKey, localizedCardAudio);
                }}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-[11px] font-bold cursor-pointer ${
                  isPlaying
                    ? 'bg-sky-600 text-white'
                    : 'bg-sky-50 text-sky-800 border border-sky-200 hover:bg-sky-100'
                }`}
              >
                {isPlaying ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                <span>{isPlaying ? 'إيقاف' : 'استماع'}</span>
              </button>
            )}
            {card.text && (hasImg ? interactionMode === 'tap' : true) && (
              <span className="text-xs sm:text-sm font-extrabold leading-snug text-center">
                {card.text}
              </span>
            )}
          </div>
        </div>
      );
    }

    return (
      <span className="text-sm sm:text-base font-extrabold leading-relaxed text-center block">
        {card.text || card.rawText}
      </span>
    );
  };

  if (historyLoading) {
    return (
      <div dir="rtl" className="p-10 flex flex-col items-center justify-center gap-3 text-slate-600 text-sm">
        <Loader2 className="w-6 h-6 animate-spin text-sky-600" />
        <span>جارٍ تجهيز تمرين مطابقة الكلمات...</span>
      </div>
    );
  }

  const latestSubmission = previousHistory.find(
    (h) =>
      h.subjectName.trim() === subject.subjectName.trim() &&
      Number(h.exerciseNumber) === Number(exercise.exerciseNumber)
  );

  if (!allowPlayingNow && latestSubmission) {
    return (
      <div
        dir={activeLang === 'ar' ? 'rtl' : 'ltr'}
        className="p-6 max-w-xl mx-auto text-center space-y-4"
      >
        <div className="w-14 h-14 rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center mx-auto">
          <Lock className="w-7 h-7" />
        </div>
        <h3 className="text-lg font-extrabold text-slate-900">
          {mt('completed_badge')}
        </h3>
        <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-sm font-bold">
          {latestSubmission.formulaString || `${mt('score_label')}: ${latestSubmission.percentage}%`}
        </div>
        <p className="text-xs text-slate-500">
          {localizedSubjectName} — #{exercise.exerciseNumber}
        </p>
      </div>
    );
  }

  const totalPairs = Math.max(1, completePairsCount);
  const doneCount = matchedPairIds.size + lockedWrongPairIds.size;
  const canRetry = adminToken || maxRetries < 0 ? true : attemptsUsed < maxRetries + 1;

  return (
    <div
      dir={activeLang === 'ar' ? 'rtl' : 'ltr'}
      className="p-4 sm:p-6 space-y-5 max-w-4xl mx-auto"
    >
      {/* Header stats + mode switch */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white rounded-2xl border border-slate-200 p-4">
        <div className="space-y-0.5">
          <div className="text-xs font-semibold text-sky-700">
            {mt('title_badge')} • {localizedSubjectName} • #{exercise.exerciseNumber}
          </div>
          <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
            <span>{mt('progress_label')}: <strong className="text-slate-900 tabular-nums">{doneCount}/{totalPairs}</strong></span>
            <span>{mt('correct_count_label')}: <strong className="text-emerald-700 tabular-nums">{correctCount}</strong></span>
            <span>{mt('wrong_count_label')}: <strong className="text-rose-600 tabular-nums">{wrongCount}</strong></span>
            <span className="inline-flex items-center gap-1 font-semibold text-slate-700 tabular-nums">
              <Clock className="w-3.5 h-3.5 text-sky-600" />
              {mt('recording_label')}: {voiceDurationSeconds}{mt('sec_unit')}
            </span>
          </div>
        </div>

        {!allowVoiceOnly && (
          <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-1 gap-1">
            <button
              type="button"
              onClick={() => {
                setInteractionMode('tap');
                setVoiceFeedback(null);
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                interactionMode === 'tap'
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <MousePointer className="w-3.5 h-3.5" />
              <span>{mt('mode_tap')}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setInteractionMode('voice');
                setVoiceFeedback(null);
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                interactionMode === 'voice'
                  ? 'bg-sky-600 text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Mic className="w-3.5 h-3.5" />
              <span>{mt('mode_voice')}</span>
            </button>
          </div>
        )}
      </div>

      {/* Question Blocks (mixed text / image / audio) */}
      {(questionBlocks.length > 0 ||
        Boolean(
          getExLocalizedAudioUrlMulti(
            exTr,
            [
              makeExerciseAudioKey(subject.subjectName, exercise.exerciseNumber, 'q'),
              `ex_${(subject.subjectName.trim() || 'subj')}-${exercise.exerciseNumber}_q`,
              `ex_${exercise.id || `${subject.subjectName}_${exercise.exerciseNumber}`}_q`,
            ],
            '',
            activeLang
          )
        )) && (
        <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-3 text-center">
          {questionBlocks.map((block, idx) => {
            if (block.type === 'image') {
              return (
                <div key={idx} className="inline-block relative rounded-xl overflow-hidden border border-slate-200 bg-slate-50">
                  <ResilientImage
                    src={getDirectImageUrl(block.value)}
                    alt="صورة السؤال"
                    compactFallback
                    onClick={() => setZoomedImageUrl(getDirectImageUrl(block.value))}
                    className="max-h-52 object-contain cursor-zoom-in mx-auto"
                  />
                </div>
              );
            }
            if (block.type === 'audio') {
              const qKey = `q-aud-${idx}`;
              const isPlaying = playingAudioKey === qKey;
              const locQAudio = getExLocalizedAudioUrlMulti(
                exTr,
                [
                  makeExerciseAudioKey(subject.subjectName, exercise.exerciseNumber, 'q'),
                  `ex_${(subject.subjectName.trim() || 'subj')}-${exercise.exerciseNumber}_q`,
                  `ex_${exercise.id || `${subject.subjectName}_${exercise.exerciseNumber}`}_q`,
                ],
                block.value,
                activeLang
              );
              return (
                <div key={idx}>
                  <button
                    type="button"
                    onClick={() => togglePlayAudio(qKey, locQAudio)}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-sky-50 border border-sky-200 text-sky-900 text-xs font-bold hover:bg-sky-100 cursor-pointer"
                  >
                    <Volume2 className="w-4 h-4 text-sky-600" />
                    <span>{isPlaying ? mt('stop_q_audio') : mt('listen_q_audio')}</span>
                  </button>
                </div>
              );
            }
            return (
              <h3 key={idx} className="text-base sm:text-lg font-extrabold text-slate-900 leading-relaxed">
                {getExDynamicText(
                  exTr,
                  `ex_${exercise.id || `${subject.subjectName}_${exercise.exerciseNumber}`}_q`,
                  block.value,
                  activeLang
                )}
              </h3>
            );
          })}
          {!questionBlocks.some((b) => b.type === 'audio') &&
            (() => {
              const extraLocQAudio = getExLocalizedAudioUrlMulti(
                exTr,
                [
                  makeExerciseAudioKey(subject.subjectName, exercise.exerciseNumber, 'q'),
                  `ex_${(subject.subjectName.trim() || 'subj')}-${exercise.exerciseNumber}_q`,
                  `ex_${exercise.id || `${subject.subjectName}_${exercise.exerciseNumber}`}_q`,
                ],
                '',
                activeLang
              );
              if (!extraLocQAudio) return null;
              const qKey = 'q-aud-loc';
              const isPlaying = playingAudioKey === qKey;
              return (
                <div>
                  <button
                    type="button"
                    onClick={() => togglePlayAudio(qKey, extraLocQAudio)}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-sky-50 border border-sky-200 text-sky-900 text-xs font-bold hover:bg-sky-100 cursor-pointer"
                  >
                    <Volume2 className="w-4 h-4 text-sky-600" />
                    <span>{isPlaying ? mt('stop_q_audio') : mt('listen_q_audio')}</span>
                  </button>
                </div>
              );
            })()}
        </div>
      )}

      {/* Voice interaction bar */}
      {interactionMode === 'voice' && !exerciseFinished && (
        <div className="bg-sky-50 rounded-2xl border border-sky-200 p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-sky-900 font-semibold">
            {selectedRightId
              ? mt('voice_prompt_ready')
              : mt('voice_prompt_start')}
          </div>
          {!isRecording ? (
            <button
              type="button"
              disabled={!selectedRightId || isEvaluatingVoice}
              onClick={() => void startVoiceMatch()}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-sky-600 text-white text-xs font-bold hover:bg-sky-700 disabled:opacity-50 cursor-pointer"
            >
              {isEvaluatingVoice ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>{mt('analyzing_msg')}</span>
                </>
              ) : (
                <>
                  <Mic className="w-4 h-4" />
                  <span>{mt('speak_match_btn')}</span>
                </>
              )}
            </button>
          ) : (
            <button
              type="button"
              onClick={stopVoiceMatch}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-rose-600 text-white text-xs font-bold hover:bg-rose-700 cursor-pointer animate-pulse"
            >
              <Square className="w-3.5 h-3.5 fill-current" />
              <span>{mt('stop_voice_btn')}</span>
            </button>
          )}
        </div>
      )}

      {voiceFeedback && (
        <div
          className={`p-3 rounded-xl border text-xs font-bold flex items-center gap-2 ${
            voiceFeedback.ok
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-amber-50 border-amber-200 text-amber-950'
          }`}
        >
          {voiceFeedback.ok ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
          )}
          <span>{voiceFeedback.text}</span>
        </div>
      )}

      {/* Two-Column Matching Grid with SVG Curved Connecting Lines */}
      <div ref={gridContainerRef} className="relative grid grid-cols-2 gap-6 sm:gap-10">
        {svgLines.length > 0 && (
          <svg
            className="pointer-events-none absolute inset-0 w-full h-full z-10 overflow-visible"
            aria-hidden="true"
          >
            {svgLines.map((line) => {
              const strokeColor = line.isCorrect ? '#10b981' : '#f43f5e';
              return (
                <g key={line.key}>
                  <path
                    d={line.d}
                    fill="none"
                    stroke={strokeColor}
                    strokeWidth={line.isCorrect ? 3.5 : 3}
                    strokeLinecap="round"
                    strokeDasharray={line.isCorrect ? undefined : '7 5'}
                    opacity={line.isTemp ? 0.85 : 0.95}
                  />
                  <circle cx={line.x1} cy={line.y1} r={4.5} fill={strokeColor} />
                  <circle cx={line.x2} cy={line.y2} r={4.5} fill={strokeColor} />
                </g>
              );
            })}
          </svg>
        )}

        {/* Right Column */}
        <div className="space-y-2.5 relative z-20">
          <div className="text-center text-xs font-bold text-slate-500 pb-1">{mt('col_first')}</div>
          {rightItems.map((card) => {
            const isMatched = matchedPairIds.has(card.pairId);
            const isLockedWrong = lockedWrongPairIds.has(card.pairId);
            const isSelected = selectedRightId === card.id;
            const isFlashing = wrongFlashIds.includes(card.id);
            return (
              <button
                key={card.id}
                data-card-id={card.id}
                type="button"
                disabled={isMatched || isLockedWrong || exerciseFinished}
                onClick={() => handleSelectRight(card)}
                className={`w-full min-h-[60px] p-3 rounded-2xl border-2 transition-all cursor-pointer disabled:cursor-default ${
                  isMatched
                    ? 'bg-emerald-50 border-emerald-400 text-emerald-900 opacity-90'
                    : isLockedWrong
                      ? 'bg-rose-50 border-rose-300 text-rose-800 opacity-75 line-through'
                      : isFlashing
                        ? 'bg-rose-100 border-rose-500 text-rose-900'
                        : isSelected
                          ? 'bg-sky-600 border-sky-700 text-white shadow-md scale-[1.01]'
                          : 'bg-white border-slate-200 text-slate-900 hover:border-sky-400 hover:bg-sky-50/40'
                }`}
              >
                {renderCardContent(card, 'r')}
              </button>
            );
          })}
        </div>

        {/* Left Column */}
        <div className="space-y-2.5 relative z-20">
          <div className="text-center text-xs font-bold text-slate-500 pb-1">{mt('col_second')}</div>
          {leftItems.map((card) => {
            const isMatched = matchedPairIds.has(card.pairId);
            const isLockedWrong = lockedWrongPairIds.has(card.pairId);
            const isFlashing = wrongFlashIds.includes(card.id);
            return (
              <button
                key={card.id}
                data-card-id={card.id}
                type="button"
                disabled={isMatched || isLockedWrong || exerciseFinished}
                onClick={() => handleSelectLeft(card)}
                className={`w-full min-h-[60px] p-3 rounded-2xl border-2 transition-all cursor-pointer disabled:cursor-default ${
                  isMatched
                    ? 'bg-emerald-50 border-emerald-400 text-emerald-900 opacity-90'
                    : isLockedWrong
                      ? 'bg-rose-50 border-rose-300 text-rose-800 opacity-75 line-through'
                      : isFlashing
                        ? 'bg-rose-100 border-rose-500 text-rose-900'
                        : selectedRightId
                          ? 'bg-white border-slate-300 text-slate-900 hover:border-sky-500 hover:bg-sky-50'
                          : 'bg-white border-slate-200 text-slate-800 opacity-95'
                }`}
              >
                {renderCardContent(card, 'l')}
              </button>
            );
          })}
        </div>
      </div>

      {/* Completion Banner */}
      {exerciseFinished && (
        <div className="p-6 rounded-2xl bg-emerald-50 border-2 border-emerald-300 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-emerald-600 text-white flex items-center justify-center mx-auto">
            <Award className="w-7 h-7" />
          </div>
          <h4 className="text-lg font-extrabold text-emerald-950">{mt('finished_heading')}</h4>
          {submitting ? (
            <div className="text-xs font-bold text-emerald-800 inline-flex items-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>{mt('saving_result')}</span>
            </div>
          ) : (
            submitNotice && (
              <p className={`text-sm font-bold ${submitNotice.ok ? 'text-emerald-900' : 'text-red-700'}`}>
                {submitNotice.text}
              </p>
            )
          )}
          {canRetry && (
            <button
              type="button"
              onClick={buildShuffledCards}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              <span>{mt('reset_btn')}</span>
            </button>
          )}
        </div>
      )}

      {/* Image Lightbox */}
      {zoomedImageUrl && (
        <div
          className="fixed inset-0 z-[80] bg-slate-950/90 flex items-center justify-center p-4"
          onClick={() => setZoomedImageUrl(null)}
        >
          <button
            type="button"
            onClick={() => setZoomedImageUrl(null)}
            aria-label="إغلاق"
            className="absolute top-4 left-4 w-10 h-10 rounded-xl bg-white/15 text-white hover:bg-white/25 flex items-center justify-center cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
          <img
            src={zoomedImageUrl}
            alt="تكبير الصورة"
            referrerPolicy="no-referrer"
            className="max-w-full max-h-[88vh] object-contain rounded-xl shadow-2xl"
          />
        </div>
      )}
    </div>
  );
}
