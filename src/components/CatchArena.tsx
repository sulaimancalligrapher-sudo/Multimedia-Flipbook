import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Crosshair,
  Gauge,
  Pause,
  Play,
  RotateCcw,
  Save,
  Timer,
  Volume2,
  XCircle,
} from 'lucide-react';
import type {
  CatchExercise,
  CatchLessonSubject,
  SubscriberProfile,
} from '../types/flipbook';
import {
  formatCatchFormulaString,
  normalizeCatchText,
  parseCatchPoolTokens,
  splitCatchTargetTokens,
  submitCatchAnswerOnServer,
} from '../utils/catchClient';
import { playArabicLessonAudio, stopAllAudio } from '../utils/arabicAudio';
import { getRetryStatus, recordRetryAttempt } from '../utils/retryLimit';
import ResilientImage from './ResilientImage';

interface CatchArenaProps {
  subject: CatchLessonSubject;
  exercise: CatchExercise;
  subscriber?: SubscriberProfile | null;
  subscriberToken?: string | null;
  isPreview?: boolean;
  onSubmitted?: () => void;
}

interface FallingItem {
  uid: number;
  text: string;
  xPercent: number; // 8..92
  yPercent: number; // 0..100
  speed: number; // percent per second
  colorClass: string;
  hit?: 'good' | 'bad';
}

const CARD_COLORS = [
  'bg-sky-600 text-white border-sky-700',
  'bg-indigo-600 text-white border-indigo-700',
  'bg-teal-600 text-white border-teal-700',
  'bg-amber-500 text-slate-950 border-amber-600',
  'bg-emerald-600 text-white border-emerald-700',
  'bg-rose-500 text-white border-rose-600',
];

export default function CatchArena({
  subject,
  exercise,
  subscriber,
  subscriberToken,
  isPreview = false,
  onSubmitted,
}: CatchArenaProps) {
  const retryKey = `${subject.subjectName}::${exercise.exerciseNumber}`;
  const [retryStatus, setRetryStatus] = useState(() =>
    getRetryStatus('catch', subscriber, retryKey, exercise)
  );

  const targetTokens = useMemo(
    () => splitCatchTargetTokens(exercise.targetText),
    [exercise.targetText]
  );
  const poolTokens = useMemo(
    () => parseCatchPoolTokens(exercise.scrambledPool, exercise.targetText),
    [exercise.scrambledPool, exercise.targetText]
  );
  const isWordMode = exercise.targetText.trim().includes(' ');
  const ignoreDiacritics = exercise.ignoreDiacritics !== false;
  const totalTime = Math.max(10, Number(exercise.durationSeconds) || 30);

  const [gameState, setGameState] = useState<'idle' | 'playing' | 'paused' | 'won' | 'ended'>('idle');
  const [caughtTokens, setCaughtTokens] = useState<string[]>([]);
  const [mistakes, setMistakes] = useState(0);
  const [timeLeft, setTimeLeft] = useState(totalTime);
  const [items, setItems] = useState<FallingItem[]>([]);
  const [audioPlaying, setAudioPlaying] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [lockedOut, setLockedOut] = useState(false);

  const uidRef = useRef(1);
  const caughtRef = useRef<string[]>([]);
  const gameStateRef = useRef(gameState);
  const lastFrameRef = useRef<number | null>(null);
  const spawnTimerRef = useRef<number>(0);

  caughtRef.current = caughtTokens;
  gameStateRef.current = gameState;

  useEffect(() => {
    setRetryStatus(getRetryStatus('catch', subscriber, retryKey, exercise));
    setGameState('idle');
    setCaughtTokens([]);
    setMistakes(0);
    setTimeLeft(totalTime);
    setItems([]);
    setFeedback(null);
    setSaveMessage(null);
    setLockedOut(false);
    return () => {
      stopAllAudio();
    };
  }, [retryKey, subscriber, exercise, totalTime]);

  const baseFallSpeed = useMemo(() => {
    if (exercise.speed === 'slow') return 14;
    if (exercise.speed === 'fast') return 28;
    return 20;
  }, [exercise.speed]);

  const spawnItem = useCallback(() => {
    if (poolTokens.length === 0) return;
    const neededToken = targetTokens[caughtRef.current.length];
    // Bias slightly so the needed token appears frequently and the game feels responsive
    let chosen = poolTokens[Math.floor(Math.random() * poolTokens.length)];
    if (neededToken && Math.random() < 0.45) {
      chosen = neededToken;
    }
    const uid = uidRef.current++;
    const xPercent = 12 + Math.random() * 76;
    const speedJitter = baseFallSpeed * (0.85 + Math.random() * 0.35);
    const colorClass = CARD_COLORS[uid % CARD_COLORS.length];
    setItems((prev) => [
      ...prev.slice(-10),
      { uid, text: chosen, xPercent, yPercent: -8, speed: speedJitter, colorClass },
    ]);
  }, [baseFallSpeed, poolTokens, targetTokens]);

  useEffect(() => {
    if (gameState !== 'playing') {
      lastFrameRef.current = null;
      return;
    }
    let rafId = 0;
    const tick = (now: number) => {
      if (gameStateRef.current !== 'playing') return;
      if (lastFrameRef.current === null) {
        lastFrameRef.current = now;
      }
      const dt = Math.min(0.1, (now - lastFrameRef.current) / 1000);
      lastFrameRef.current = now;

      spawnTimerRef.current += dt;
      const spawnInterval = exercise.speed === 'fast' ? 0.85 : exercise.speed === 'slow' ? 1.45 : 1.1;
      if (spawnTimerRef.current >= spawnInterval) {
        spawnTimerRef.current = 0;
        spawnItem();
      }

      setItems((prev) =>
        prev
          .map((it) => ({ ...it, yPercent: it.yPercent + it.speed * dt }))
          .filter((it) => it.yPercent < 108 && !it.hit)
      );
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [gameState, spawnItem, exercise.speed]);

  useEffect(() => {
    if (gameState !== 'playing') return;
    const timer = window.setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          setGameState('ended');
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [gameState]);

  const computeScore = useCallback(
    (caughtCount: number, errCount: number) => {
      const denom = Math.max(1, targetTokens.length);
      const progressPct = (caughtCount / denom) * 100;
      const penalty = errCount * 10;
      return Math.max(0, Math.min(100, Math.round(progressPct - penalty)));
    },
    [targetTokens.length]
  );

  const handleSaveResult = useCallback(
    async (finalCaught: string[], finalMistakes: number) => {
      if (saving || !subscriberToken) return;
      const pct = computeScore(finalCaught.length, finalMistakes);
      const formulaString = formatCatchFormulaString(pct, finalMistakes);
      const studentAnswer = isWordMode ? finalCaught.join(' ') : finalCaught.join('');
      setSaving(true);
      setSaveMessage(null);
      try {
        const res = await submitCatchAnswerOnServer(subscriberToken, {
          subjectName: subject.subjectName,
          exerciseNumber: exercise.exerciseNumber,
          studentAnswer: studentAnswer || 'لم يتم الالتقاط',
          percentage: pct,
          completedCountInSubject: 1,
          totalExercisesInSubject: Math.max(1, subject.exercises.length),
          overallPercentage: pct,
          formulaString,
        });
        if (res.success) {
          setSaveMessage({ ok: true, text: `تم حفظ النتيجة بنجاح (${pct}%)` });
          onSubmitted?.();
        } else {
          setSaveMessage({ ok: false, text: res.error || 'تعذر حفظ النتيجة' });
        }
      } catch {
        setSaveMessage({ ok: false, text: 'تعذر الاتصال بالخادم لحفظ النتيجة' });
      } finally {
        setSaving(false);
      }
    },
    [
      saving,
      subscriberToken,
      computeScore,
      isWordMode,
      subject.subjectName,
      subject.exercises.length,
      exercise.exerciseNumber,
      onSubmitted,
    ]
  );

  const startGame = () => {
    if (!isPreview && !retryStatus.canRetry) return;
    if (!isPreview) {
      recordRetryAttempt('catch', subscriber, retryKey);
      setRetryStatus(getRetryStatus('catch', subscriber, retryKey, exercise));
    }
    setCaughtTokens([]);
    setMistakes(0);
    setTimeLeft(totalTime);
    setItems([]);
    setFeedback(null);
    setSaveMessage(null);
    setLockedOut(false);
    spawnTimerRef.current = 1.5;
    setGameState('playing');
  };

  const handleCatch = (item: FallingItem) => {
    if (gameState !== 'playing' || lockedOut) return;
    const expected = targetTokens[caughtTokens.length];
    if (!expected) return;

    const normChosen = normalizeCatchText(item.text, ignoreDiacritics);
    const normExpected = normalizeCatchText(expected, ignoreDiacritics);

    if (normChosen === normExpected) {
      const nextCaught = [...caughtTokens, expected];
      setCaughtTokens(nextCaught);
      setItems((prev) => prev.map((it) => (it.uid === item.uid ? { ...it, hit: 'good' } : it)));
      setFeedback({ type: 'ok', text: `أحسنت! اصطدت «${expected}»` });
      if (nextCaught.length >= targetTokens.length) {
        setGameState('won');
        if (subscriberToken && !isPreview) {
          void handleSaveResult(nextCaught, mistakes);
        }
      }
    } else {
      const nextMistakes = mistakes + 1;
      setMistakes(nextMistakes);
      setItems((prev) => prev.map((it) => (it.uid === item.uid ? { ...it, hit: 'bad' } : it)));
      if (exercise.lockOnMistake) {
        setLockedOut(true);
        setGameState('ended');
        setFeedback({ type: 'err', text: `خطأ! هذا التمرين لا يسمح بالتراجع.` });
      } else {
        setFeedback({ type: 'err', text: `ليس «${item.text}»، ابحث عن المطلوب التالي!` });
      }
    }
  };

  const handlePlayAudio = (slow = false) => {
    const textToRead = exercise.targetText || exercise.questionText;
    void playArabicLessonAudio({
      audioUrl: exercise.audioUrl,
      text: textToRead,
      slow,
      callbacks: {
        onStart: () => setAudioPlaying(true),
        onEnd: () => setAudioPlaying(false),
        onError: () => setAudioPlaying(false),
      },
    });
  };

  const currentScore = computeScore(caughtTokens.length, mistakes);
  const nextExpected = targetTokens[caughtTokens.length];

  return (
    <div dir="rtl" className="space-y-4">
      {/* Header & Prompt */}
      <div className="rounded-2xl border border-sky-200 bg-sky-50/70 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-[11px] font-bold text-sky-700">{subject.subjectName} — تمرين {exercise.exerciseNumber}</p>
            <h3 className="text-base font-extrabold text-slate-900 mt-0.5">{exercise.questionText}</h3>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => handlePlayAudio(false)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold cursor-pointer"
            >
              <Volume2 className={`w-3.5 h-3.5 ${audioPlaying ? 'animate-pulse' : ''}`} />
              <span>استماع</span>
            </button>
            <button
              type="button"
              onClick={() => handlePlayAudio(true)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-sky-200 bg-white text-sky-700 hover:bg-sky-100 text-xs font-bold cursor-pointer"
            >
              <span>بطيء</span>
            </button>
          </div>
        </div>

        {exercise.imageUrl && (
          <div className="rounded-xl overflow-hidden border border-sky-100 bg-white max-h-44 flex items-center justify-center">
            <ResilientImage
              src={exercise.imageUrl}
              alt={exercise.questionText}
              className="max-h-44 w-auto object-contain"
              compactFallback
            />
          </div>
        )}

        {/* Target Slots */}
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <span className="text-xs font-bold text-slate-600">الهدف:</span>
          {targetTokens.map((tok, idx) => {
            const caught = idx < caughtTokens.length;
            const isNext = idx === caughtTokens.length && gameState === 'playing';
            return (
              <div
                key={`${tok}-${idx}`}
                className={`min-w-[2.5rem] px-3 py-1.5 rounded-xl border text-center text-sm font-extrabold transition-all ${
                  caught
                    ? 'bg-emerald-600 text-white border-emerald-700 shadow-sm'
                    : isNext
                    ? 'bg-white text-sky-700 border-sky-400 border-dashed ring-2 ring-sky-200'
                    : 'bg-white text-slate-400 border-slate-200'
                }`}
              >
                {caught ? tok : '؟'}
              </div>
            );
          })}
        </div>
      </div>

      {/* HUD Stats */}
      <div className="grid grid-cols-3 gap-2">
        <div className="rounded-xl border border-slate-200 bg-white px-3 py-2 flex items-center gap-2">
          <Timer className={`w-4 h-4 ${timeLeft <= 8 && gameState === 'playing' ? 'text-rose-600 animate-pulse' : 'text-sky-600'}`} />
          <div>
            <p className="text-[10px] text-slate-500">الوقت المتبقي</p>
            <p className="text-sm font-extrabold text-slate-900 tabular-nums">{timeLeft} ث</p>
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white px-3 py-2 flex items-center gap-2">
          <Crosshair className="w-4 h-4 text-emerald-600" />
          <div>
            <p className="text-[10px] text-slate-500">التقدم</p>
            <p className="text-sm font-extrabold text-slate-900 tabular-nums">
              {caughtTokens.length} / {targetTokens.length}
            </p>
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white px-3 py-2 flex items-center gap-2">
          <Gauge className="w-4 h-4 text-amber-600" />
          <div>
            <p className="text-[10px] text-slate-500">الأخطاء / النتيجة</p>
            <p className="text-sm font-extrabold text-slate-900 tabular-nums">
              {mistakes} • {currentScore}%
            </p>
          </div>
        </div>
      </div>

      {/* Falling Catch Stage */}
      <div className="relative h-80 sm:h-96 rounded-2xl border-2 border-sky-200 bg-gradient-to-b from-sky-100 via-sky-50 to-emerald-50 overflow-hidden select-none">
        {items.map((item) => (
          <button
            key={item.uid}
            type="button"
            onClick={() => handleCatch(item)}
            style={{
              left: `${item.xPercent}%`,
              top: `${item.yPercent}%`,
              transform: 'translate(-50%, -50%)',
            }}
            className={`absolute px-4 py-2 rounded-2xl border-2 font-extrabold shadow-md cursor-pointer transition-transform active:scale-90 hover:scale-110 ${
              isWordMode ? 'text-sm sm:text-base whitespace-nowrap' : 'text-lg sm:text-xl min-w-[3rem]'
            } ${item.colorClass}`}
          >
            {item.text}
          </button>
        ))}

        {gameState === 'idle' && (
          <div className="absolute inset-0 bg-slate-900/35 backdrop-blur-[1px] flex flex-col items-center justify-center p-4 text-center gap-3">
            <div className="bg-white rounded-2xl p-5 shadow-xl max-w-sm space-y-3">
              <Crosshair className="w-8 h-8 text-sky-600 mx-auto" />
              <p className="text-sm font-extrabold text-slate-900">استعد لتحدي الصيد!</p>
              <p className="text-xs text-slate-600">
                اضغط على البطاقات المتساقطة بالترتيب الصحيح لتكوين الإجابة المطلوبة قبل انتهاء الوقت.
              </p>
              <button
                type="button"
                disabled={!isPreview && !retryStatus.canRetry}
                onClick={startGame}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-bold cursor-pointer disabled:opacity-50"
              >
                <Play className="w-4 h-4" />
                <span>{!isPreview && !retryStatus.canRetry ? 'انتهت المحاولات' : 'ابدأ اللعب الآن'}</span>
              </button>
            </div>
          </div>
        )}

        {gameState === 'paused' && (
          <div className="absolute inset-0 bg-slate-900/35 backdrop-blur-[1px] flex items-center justify-center">
            <button
              type="button"
              onClick={() => setGameState('playing')}
              className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-sky-600 text-white font-bold shadow-lg cursor-pointer"
            >
              <Play className="w-4 h-4" />
              <span>متابعة اللعبة</span>
            </button>
          </div>
        )}

        {(gameState === 'won' || gameState === 'ended') && (
          <div className="absolute inset-0 bg-slate-900/40 backdrop-blur-[2px] flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl p-5 shadow-2xl max-w-sm w-full text-center space-y-3">
              {gameState === 'won' ? (
                <CheckCircle2 className="w-10 h-10 text-emerald-600 mx-auto" />
              ) : (
                <XCircle className="w-10 h-10 text-rose-500 mx-auto" />
              )}
              <h4 className="text-base font-extrabold text-slate-900">
                {gameState === 'won' ? 'رائع! أكملت الصيد بنجاح' : lockedOut ? 'انتهت المحاولة' : 'انتهى الوقت'}
              </h4>
              <p className="text-xs text-slate-600">
                الإجابة الصحيحة: <strong className="text-slate-900">{exercise.targetText}</strong>
              </p>
              <p className="text-2xl font-extrabold text-sky-700 tabular-nums">{currentScore}%</p>

              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                {(isPreview || retryStatus.canRetry) && (
                  <button
                    type="button"
                    onClick={startGame}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-200 bg-white text-slate-800 hover:bg-slate-50 text-xs font-bold cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>إعادة المحاولة</span>
                  </button>
                )}
                {subscriberToken && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleSaveResult(caughtTokens, mistakes)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>{saving ? 'جارٍ الحفظ...' : isPreview ? 'حفظ تجربة الإدارة' : 'حفظ النتيجة'}</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Controls & Feedback */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          {gameState === 'playing' && (
            <button
              type="button"
              onClick={() => setGameState('paused')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 text-xs font-bold cursor-pointer"
            >
              <Pause className="w-3.5 h-3.5" />
              <span>إيقاف مؤقت</span>
            </button>
          )}
          {gameState === 'playing' && nextExpected && (
            <span className="text-xs font-bold text-sky-700">
              المطلوب الآن: «{caughtTokens.length + 1} من {targetTokens.length}»
            </span>
          )}
        </div>
        {!isPreview && (
          <span className="text-[11px] font-semibold text-slate-500">
            {retryStatus.isUnlimited
              ? 'محاولات غير محدودة'
              : retryStatus.isDisabled
              ? retryStatus.canRetry
                ? 'محاولة واحدة فقط'
                : 'تم استهلاك المحاولة'
              : `المتبقي: ${retryStatus.remainingRetries} من ${retryStatus.maxRetries}`}
          </span>
        )}
      </div>

      {feedback && (
        <div
          className={`rounded-xl border px-3 py-2 text-xs font-bold ${
            feedback.type === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-rose-200 bg-rose-50 text-rose-800'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {saveMessage && (
        <div
          className={`rounded-xl border px-3 py-2 text-xs font-bold ${
            saveMessage.ok
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-rose-200 bg-rose-50 text-rose-800'
          }`}
        >
          {saveMessage.text}
        </div>
      )}
    </div>
  );
}
