import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  fetchExerciseTrFromSheets,
  getActiveUiLang,
  getExDynamicText,
  getExLocalizedAudioUrl,
  getExStaticText,
  getExerciseTrLocal,
  type ExerciseLang,
  type ExerciseTranslationsData,
} from '../utils/exerciseTranslations';
import {
  Activity,
  CheckCircle2,
  ExternalLink,
  Headphones,
  Mic,
  Send,
  Square,
  Trash2,
  Volume2,
} from 'lucide-react';
import type {
  PronunciationCard,
  PronunciationHistoryItem,
  PronunciationLessonSubject,
  SubscriberProfile,
} from '../types/flipbook';
import {
  compareStudentToTeacherAudio,
  playArabicLessonAudio,
  stopAllAudio,
  type AcousticComparisonResult,
} from '../utils/arabicAudio';
import {
  evaluateAudioOnServer,
  type ServerAudioEvaluationResponse,
} from '../utils/matchingClient';
import {
  fetchPronunciationHistory,
  submitPronunciationRecording,
} from '../utils/pronunciationClient';
import { getRetryStatus, recordRetryAttempt } from '../utils/retryLimit';
import FrequencySpectrumComparison from './FrequencySpectrumComparison';
import ResilientImage from './ResilientImage';

interface PronunciationArenaProps {
  subject: PronunciationLessonSubject;
  card: PronunciationCard;
  subscriber?: SubscriberProfile | null;
  subscriberToken?: string | null;
  adminToken?: string | null;
  langOverride?: ExerciseLang;
}

interface HybridEvalState {
  transcript: string;
  finalScore: number;
  textMatchScore: number;
  grade: string;
  feedback: string;
  repetitionsDetected: number;
  requiredRepetitions: number;
  acoustic?: AcousticComparisonResult | null;
  evaluation?: ServerAudioEvaluationResponse['evaluation'];
  error?: string;
}

export default function PronunciationArena({
  subject,
  card,
  subscriber,
  subscriberToken,
  adminToken,
  langOverride,
}: PronunciationArenaProps) {
  const [playingModel, setPlayingModel] = useState<'none' | 'normal' | 'slow'>('none');
  const activeLang = useMemo(
    () => getActiveUiLang(subscriber?.preferredLang, langOverride),
    [subscriber?.preferredLang, langOverride]
  );
  const [exTr, setExTr] = useState<ExerciseTranslationsData>(() =>
    getExerciseTrLocal('pronunciation')
  );
  useEffect(() => {
    let cancelled = false;
    void fetchExerciseTrFromSheets('pronunciation').then((loaded) => {
      if (!cancelled) setExTr(loaded);
    });
    return () => {
      cancelled = true;
    };
  }, []);
  const pt = useCallback(
    (key: string) => getExStaticText(exTr, 'pronunciation', key, activeLang),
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
  const localizedMeaning = useMemo(
    () =>
      card.meaning
        ? getExDynamicText(
            exTr,
            `card_${card.id || card.cardNumber}_meaning`,
            card.meaning,
            activeLang
          )
        : '',
    [exTr, card.id, card.cardNumber, card.meaning, activeLang]
  );
  const [loadingModel, setLoadingModel] = useState(false);
  const [modelNotice, setModelNotice] = useState<string | null>(null);
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [audioBlob, setAudioBlob] = useState<Blob | null>(null);
  const [audioPreviewUrl, setAudioPreviewUrl] = useState<string | null>(null);
  const [evaluating, setEvaluating] = useState(false);
  const [evalTab, setEvalTab] = useState<'result' | 'acoustic' | 'visual'>('result');
  const [aiEval, setAiEval] = useState<HybridEvalState | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [history, setHistory] = useState<PronunciationHistoryItem[]>([]);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<number | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  const maxSec = Math.max(2, Math.min(120, Number(card.maxRecordingSeconds) || 5));
  const targetRepeats = Math.max(1, Number(card.repeatCount) || 1);
  const difficultyLevel = card.difficultyLevel || 'medium';
  const retryKey = `${subject.subjectName.trim()}::${card.cardNumber}::${card.word.trim()}`;
  const [retryTick, setRetryTick] = useState(0);
  const retryStatus = useMemo(
    () => getRetryStatus('pronunciation', subscriber, retryKey, card),
    [subscriber, retryKey, card, retryTick]
  );

  const stopTimer = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
  };

  const cleanupRecordingStream = () => {
    stopTimer();
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  };

  useEffect(() => {
    setAiEval(null);
    setEvalTab('result');
    setModelNotice(null);
    setNotice(null);
  }, [card.id, card.cardNumber, card.word]);

  useEffect(() => {
    return () => {
      cleanupRecordingStream();
      stopAllAudio();
      if (audioPreviewUrl) URL.revokeObjectURL(audioPreviewUrl);
    };
  }, [audioPreviewUrl]);

  useEffect(() => {
    const token = subscriberToken || adminToken;
    if (!token) return;
    let active = true;
    void fetchPronunciationHistory(token, subscriber?.id).then((res) => {
      if (active && res.success) setHistory(res.history);
    });
    return () => {
      active = false;
    };
  }, [subscriberToken, adminToken, subscriber?.id]);

  const previousForCard = useMemo(
    () =>
      history.filter(
        (h) =>
          h.subjectName.trim() === subject.subjectName.trim() &&
          Number(h.cardNumber) === Number(card.cardNumber)
      ),
    [history, subject.subjectName, card.cardNumber]
  );

  const handlePlayModel = useCallback(
    (slow = false) => {
      const targetMode = slow ? 'slow' : 'normal';
      if (playingModel === targetMode || loadingModel) {
        stopAllAudio();
        setPlayingModel('none');
        setLoadingModel(false);
        return;
      }
      setModelNotice(null);
      setLoadingModel(true);
      const localizedModelUrl = getExLocalizedAudioUrl(
        exTr,
        `card_${card.id || card.cardNumber}`,
        card.audioUrl || '',
        activeLang
      );
      void playArabicLessonAudio({
        audioUrl: localizedModelUrl,
        text: card.autoReadText || card.word,
        slow,
        callbacks: {
          onStart: () => {
            setLoadingModel(false);
            setPlayingModel(targetMode);
          },
          onEnd: () => {
            setLoadingModel(false);
            setPlayingModel('none');
          },
          onNotice: (msg) => {
            setModelNotice(msg);
          },
          onError: (msg) => {
            setLoadingModel(false);
            setPlayingModel('none');
            setModelNotice(msg);
          },
        },
      });
    },
    [card.audioUrl, card.id, card.cardNumber, card.autoReadText, card.word, exTr, activeLang, playingModel, loadingModel]
  );

  const startRecording = async () => {
    setNotice(null);
    setAiEval(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setNotice({ ok: false, text: 'المتصفح لا يدعم تسجيل الصوت.' });
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      chunksRef.current = [];
      const mr = new MediaRecorder(stream);
      recorderRef.current = mr;

      mr.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      mr.onstop = () => {
        cleanupRecordingStream();
        const blob = new Blob(chunksRef.current, { type: mr.mimeType || 'audio/webm' });
        if (audioPreviewUrl) URL.revokeObjectURL(audioPreviewUrl);
        setAudioBlob(blob);
        setAudioPreviewUrl(URL.createObjectURL(blob));
        setRecording(false);
      };

      mr.start();
      setRecording(true);
      setSeconds(0);
      timerRef.current = window.setInterval(() => {
        setSeconds((s) => {
          if (s + 1 >= maxSec) {
            mr.stop();
            return maxSec;
          }
          return s + 1;
        });
      }, 1000);
    } catch {
      setNotice({ ok: false, text: 'تعذر الوصول للميكروفون. يرجى منح الإذن والمحاولة مجدداً.' });
    }
  };

  const stopRecording = () => {
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    }
  };

  const clearRecording = () => {
    if (audioPreviewUrl) URL.revokeObjectURL(audioPreviewUrl);
    setAudioBlob(null);
    setAudioPreviewUrl(null);
    setAiEval(null);
    setEvalTab('result');
    setSeconds(0);
    setNotice(null);
  };

  /**
   * Run spoke-2 hybrid evaluation:
   * - Server ASR transcription + diacritics/repetition grading
   * - Optional physical acoustic DTW comparison with teacher recording (50% text + 50% acoustic!)
   */
  const runHybridEvaluation = async (blob: Blob): Promise<HybridEvalState> => {
    const evalPromise = evaluateAudioOnServer({
      blob,
      targetWord: card.word,
      repeatCount: targetRepeats,
      difficultyLevel,
      feature: 'pronunciation',
      subscriberToken,
      adminToken,
    });
    const acousticPromise = card.audioUrl?.trim()
      ? compareStudentToTeacherAudio(blob, card.audioUrl).catch(() => null)
      : Promise.resolve(null);

    const [evalRes, acoustic] = await Promise.all([evalPromise, acousticPromise]);

    if (!evalRes.success || !evalRes.evaluation) {
      return {
        transcript: '',
        finalScore: 0,
        textMatchScore: 0,
        grade: 'تعذر التقييم',
        feedback: '',
        repetitionsDetected: 0,
        requiredRepetitions: targetRepeats,
        acoustic,
        error: evalRes.error || 'تعذر تقييم النطق حالياً.',
      };
    }

    const ev = evalRes.evaluation;
    const textScore = ev.score;
    let finalScore = textScore;
    let feedback = ev.feedback;

    if (acoustic && typeof acoustic.similarityScore === 'number') {
      finalScore = Math.round(textScore * 0.5 + acoustic.similarityScore * 0.5);
      feedback = `${ev.feedback} | مقارنة صوت المعلم: ${acoustic.feedback} (تطابق طيفي: ${acoustic.similarityScore}%)`;
    }

    const finalGrade =
      finalScore >= 88
        ? 'ممتاز'
        : finalScore >= 70
          ? 'جيد جداً'
          : finalScore >= 50
            ? 'قريب — يحتاج إعادة'
            : ev.grade;

    return {
      transcript: evalRes.transcript || ev.detectedWord || '',
      finalScore,
      textMatchScore: textScore,
      grade: ev.repetitionsDetected < targetRepeats && targetRepeats > 1 ? ev.grade : finalGrade,
      feedback,
      repetitionsDetected: ev.repetitionsDetected,
      requiredRepetitions: ev.requiredRepetitions || targetRepeats,
      acoustic,
      evaluation: ev,
    };
  };

  const handleEvaluatePronunciation = async () => {
    if (!audioBlob || evaluating) return;
    if (!subscriberToken && !adminToken) {
      setAiEval({
        transcript: '',
        finalScore: 0,
        textMatchScore: 0,
        grade: '',
        feedback: '',
        repetitionsDetected: 0,
        requiredRepetitions: targetRepeats,
        error: 'سجّل الدخول لتشغيل التحقق الذكي من النطق.',
      });
      return;
    }
    setEvaluating(true);
    setAiEval(null);
    setEvalTab('result');
    try {
      const hybrid = await runHybridEvaluation(audioBlob);
      setAiEval(hybrid);
    } finally {
      setEvaluating(false);
    }
  };

  const handleSubmit = async () => {
    if (!audioBlob || submitting) return;
    if (!subscriberToken) {
      setNotice({ ok: false, text: 'وضع المعاينة: سجّل دخولك كمشترك لإرسال تسجيل النطق.' });
      return;
    }
    if (!retryStatus.canRetry) {
      setNotice({
        ok: false,
        text: retryStatus.isDisabled
          ? 'تم إرسال محاولتك الوحيدة لهذا التمرين (منع الإعادة).'
          : 'لقد استنفدت عدد المحاولات المسموح بها لهذه البطاقة.',
      });
      return;
    }
    setSubmitting(true);
    setNotice(null);
    try {
      let currentEval = aiEval;
      if (!currentEval?.evaluation) {
        currentEval = await runHybridEvaluation(audioBlob);
        setAiEval(currentEval);
      }

      const spokenText = currentEval.transcript || currentEval.evaluation?.detectedWord || '';
      const selfScore = currentEval.finalScore || 0;
      const grade = currentEval.grade && !currentEval.error ? currentEval.grade : 'تم الإرسال';

      const res = await submitPronunciationRecording(subscriberToken, {
        subjectName: subject.subjectName,
        cardNumber: card.cardNumber,
        word: card.word,
        blob: audioBlob,
        spokenText,
        selfScore,
        grade,
        notes: currentEval.feedback || spokenText,
      });
      if (res.success) {
        recordRetryAttempt('pronunciation', subscriber, retryKey);
        setRetryTick((t) => t + 1);
        setNotice({
          ok: true,
          text:
            selfScore > 0
              ? `تم حفظ تسجيلك وتقييمه (${selfScore}% — ${grade}) في ورقة answers 1!`
              : 'تم إرسال تسجيل النطق وحفظه في ورقة answers 1 بنجاح!',
        });
        setHistory((prev) => [
          {
            studentId: subscriber?.id || '',
            studentName: subscriber?.name || '',
            subjectName: subject.subjectName,
            cardNumber: card.cardNumber,
            word: card.word,
            spokenText,
            audioLink: res.audioLink || '',
            selfScore,
            grade,
            status: grade,
            updatedAt: new Date().toISOString(),
          },
          ...prev,
        ]);
        if (audioPreviewUrl) URL.revokeObjectURL(audioPreviewUrl);
        setAudioBlob(null);
        setAudioPreviewUrl(null);
        setSeconds(0);
      } else {
        setNotice({ ok: false, text: res.error || 'تعذر إرسال التسجيل الصوتي.' });
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      dir={activeLang === 'ar' ? 'rtl' : 'ltr'}
      className="max-w-2xl mx-auto p-4 sm:p-6 space-y-5"
    >
      {/* Vocabulary Word Card */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
        {card.imageUrl && (
          <div className="h-48 sm:h-56 bg-slate-100 border-b border-slate-200 flex items-center justify-center overflow-hidden">
            <ResilientImage
              src={card.imageUrl}
              alt={card.word}
              className="w-full h-full object-contain"
            />
          </div>
        )}

        <div className="p-6 text-center space-y-3">
          <div className="text-[11px] font-bold text-teal-700 bg-teal-50 border border-teal-200 inline-flex flex-wrap items-center gap-1.5 px-2.5 py-0.5 rounded-full">
            <span>
              {pt('title_badge')} • {localizedSubjectName} — #{card.cardNumber}
            </span>
            {card.category && <span>· {card.category}</span>}
            {targetRepeats > 1 && <span>· ×{targetRepeats}</span>}
          </div>

          <h3
            className="text-3xl sm:text-4xl font-bold text-slate-900 leading-relaxed"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            {card.word}
          </h3>

          {localizedMeaning && (
            <p className="text-sm font-semibold text-slate-600">{localizedMeaning}</p>
          )}

          {(card.autoReadText || card.exampleSentence) && (
            <div className="bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 text-sm text-slate-800">
              {card.autoReadText || card.exampleSentence}
            </div>
          )}

          {(card.makhrajTip || card.notes) && (
            <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
              {card.makhrajTip || card.notes}
            </p>
          )}

          <div className="pt-2 flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => handlePlayModel(false)}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-teal-600 text-white hover:bg-teal-700 text-xs font-bold shadow-xs cursor-pointer"
            >
              <Volume2
                className={`w-4 h-4 ${playingModel === 'normal' || loadingModel ? 'animate-pulse' : ''}`}
              />
              <span>
                {loadingModel
                  ? pt('preparing_msg')
                  : playingModel === 'normal'
                    ? pt('stop_audio_btn')
                    : pt('listen_btn')}
              </span>
            </button>
            <button
              type="button"
              onClick={() => handlePlayModel(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-teal-50 text-teal-700 border border-teal-200 hover:bg-teal-100 text-xs font-bold cursor-pointer"
            >
              <Volume2 className={`w-3.5 h-3.5 ${playingModel === 'slow' ? 'animate-pulse' : ''}`} />
              <span>{playingModel === 'slow' ? pt('stop_short') : pt('slow_btn')}</span>
            </button>
          </div>
          {modelNotice && (
            <p className="text-[11px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
              {modelNotice}
            </p>
          )}
        </div>
      </div>

      {/* Recording Studio */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-sm font-bold text-slate-900">{pt('studio_title')}</h4>
          <div className="flex items-center gap-2 text-[11px] font-semibold text-slate-500 tabular-nums">
            <span>{pt('max_duration_label')}: {maxSec} {pt('sec_unit')}</span>
            <span className="text-slate-300">|</span>
            <span>
              {retryStatus.isUnlimited
                ? pt('attempts_unlimited')
                : retryStatus.isDisabled
                  ? retryStatus.canRetry
                    ? pt('attempt_single')
                    : pt('attempts_done')
                  : `${pt('attempts_remaining')}: ${retryStatus.remainingRetries} / ${retryStatus.maxRetries}`}
            </span>
          </div>
        </div>

        <div className="flex flex-col items-center gap-3 py-2">
          {!recording && !audioPreviewUrl && (
            <button
              type="button"
              disabled={!retryStatus.canRetry && Boolean(subscriberToken)}
              onClick={() => void startRecording()}
              className="inline-flex items-center gap-2 px-6 py-3.5 rounded-2xl bg-slate-900 text-white hover:bg-slate-800 text-sm font-bold cursor-pointer shadow-sm disabled:opacity-40"
            >
              <Mic className="w-5 h-5" />
              <span>
                {!retryStatus.canRetry && subscriberToken ? pt('attempts_exhausted') : pt('record_btn')}
              </span>
            </button>
          )}

          {recording && (
            <div className="flex flex-col items-center gap-3">
              <div className="text-lg font-extrabold text-rose-600 tabular-nums flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-rose-600 animate-ping" />
                <span>{seconds} {pt('sec_unit')}</span>
              </div>
              <button
                type="button"
                onClick={stopRecording}
                className="inline-flex items-center gap-2 px-6 py-3 rounded-2xl bg-rose-600 text-white hover:bg-rose-700 text-sm font-bold cursor-pointer"
              >
                <Square className="w-4 h-4 fill-current" />
                <span>{pt('stop_btn')}</span>
              </button>
            </div>
          )}

          {audioPreviewUrl && !recording && (
            <div className="w-full space-y-3">
              <audio src={audioPreviewUrl} controls className="w-full" />
              <div className="flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={clearRecording}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 text-xs font-bold cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{pt('reset_btn')}</span>
                </button>
                <button
                  type="button"
                  disabled={evaluating || submitting}
                  onClick={() => void handleEvaluatePronunciation()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  <span>{evaluating ? pt('analyzing_msg') : pt('submit_btn')}</span>
                </button>
                <button
                  type="button"
                  disabled={submitting || evaluating}
                  onClick={() => void handleSubmit()}
                  className="inline-flex items-center gap-1.5 px-6 py-2 rounded-xl bg-teal-600 text-white hover:bg-teal-700 text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{submitting ? pt('sending_teacher_msg') : pt('send_teacher_btn')}</span>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* 3-Tab Hybrid Evaluation Card (matched to spoke-2 EvaluationCard!) */}
        {aiEval && (
          <div
            className={`rounded-2xl border overflow-hidden ${
              aiEval.error
                ? 'bg-rose-50 border-rose-200 text-rose-800'
                : aiEval.finalScore >= 70
                  ? 'bg-emerald-50/60 border-emerald-200 text-emerald-950'
                  : 'bg-amber-50/60 border-amber-200 text-amber-950'
            }`}
          >
            {aiEval.error ? (
              <p className="px-4 py-3 text-xs font-semibold">{aiEval.error}</p>
            ) : (
              <>
                {/* Tab Bar */}
                <div className="flex items-center gap-1 p-1.5 bg-white/70 border-b border-slate-200/70">
                  <button
                    type="button"
                    onClick={() => setEvalTab('result')}
                    className={`flex-1 inline-flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer ${
                      evalTab === 'result' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>{pt('tab_result')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setEvalTab('acoustic')}
                    className={`flex-1 inline-flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer ${
                      evalTab === 'acoustic' ? 'bg-indigo-600 text-white' : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    <Headphones className="w-3.5 h-3.5" />
                    <span>{pt('tab_acoustic')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setEvalTab('visual')}
                    className={`flex-1 inline-flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer ${
                      evalTab === 'visual' ? 'bg-purple-600 text-white' : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    <Activity className="w-3.5 h-3.5" />
                    <span>{pt('tab_visual')}</span>
                  </button>
                </div>

                {/* Tab 1: Result */}
                {evalTab === 'result' && (
                  <div className="p-4 space-y-2 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <div className="font-bold text-sm">{pt('grade_label')}: {aiEval.grade}</div>
                        {aiEval.requiredRepetitions > 1 && (
                          <div className="text-[11px] opacity-80">
                            {aiEval.repetitionsDetected} / {aiEval.requiredRepetitions}
                          </div>
                        )}
                      </div>
                      <span className="text-2xl font-extrabold tabular-nums">{aiEval.finalScore}%</span>
                    </div>
                    {aiEval.transcript && (
                      <div className="bg-white/80 rounded-xl border border-slate-200/70 px-3 py-2 text-center">
                        <span className="block text-[10px] text-slate-500">{pt('heard_label')}</span>
                        <span
                          className="text-xl font-bold text-emerald-700"
                          style={{ fontFamily: 'var(--font-display)' }}
                        >
                          {aiEval.transcript}
                        </span>
                      </div>
                    )}
                    {aiEval.feedback && <p className="leading-relaxed opacity-90">{aiEval.feedback}</p>}
                    {(card.makhrajTip || card.notes) && (
                      <p className="text-[11px] bg-amber-50 border border-amber-200 text-amber-900 rounded-lg px-2.5 py-1.5">
                        {pt('makhraj_label')}: {card.makhrajTip || card.notes}
                      </p>
                    )}
                  </div>
                )}

                {/* Tab 2: Hybrid Acoustic Comparison */}
                {evalTab === 'acoustic' && (
                  <div className="p-4 space-y-3 text-xs bg-white/60">
                    <div className="grid grid-cols-2 gap-2.5">
                      <div className="bg-white p-3 rounded-xl border border-indigo-100 text-center">
                        <span className="block text-[10px] text-slate-500 mb-0.5">{pt('text_match_label')}</span>
                        <span className="text-lg font-extrabold text-indigo-700 tabular-nums">
                          {aiEval.textMatchScore}%
                        </span>
                      </div>
                      <div className="bg-white p-3 rounded-xl border border-purple-100 text-center">
                        <span className="block text-[10px] text-slate-500 mb-0.5">{pt('acoustic_match_label')}</span>
                        <span className="text-lg font-extrabold text-purple-700 tabular-nums">
                          {aiEval.acoustic ? `${aiEval.acoustic.similarityScore}%` : '—'}
                        </span>
                      </div>
                    </div>
                    {aiEval.acoustic ? (
                      <div className="space-y-1.5 bg-white rounded-xl border border-slate-200/80 p-3">
                        <div className="flex items-center justify-between text-[11px] text-slate-700 tabular-nums">
                          <span>مدة صوت المعلم: {aiEval.acoustic.teacherDuration} ث</span>
                          <span>مدة نطقك: {aiEval.acoustic.studentDuration} ث</span>
                        </div>
                        <p className="text-[11px] text-slate-600">{aiEval.acoustic.feedback}</p>
                        <p className="text-[10px] text-indigo-700 font-semibold">
                          الدرجة النهائية هجينة: 50% مطابقة النص + 50% تطابق البصمة الصوتية مع المعلم.
                        </p>
                      </div>
                    ) : (
                      <p className="text-[11px] text-slate-500 text-center py-2">
                        لا يوجد تسجيل صوتي للمعلم في هذه البطاقة لإجراء المقارنة الطيفية — تم الاعتماد على التحليل الذكي للنص والتشكيل بنسبة 100%.
                      </p>
                    )}
                  </div>
                )}

                {/* Tab 3: Interactive Frequency Spectrum Comparison (exact spoke-2 SVG chart!) */}
                {evalTab === 'visual' && (
                  <div className="p-3 sm:p-4 bg-white/80">
                    <FrequencySpectrumComparison
                      score={aiEval.finalScore}
                      recordedAudioUrl={audioPreviewUrl}
                      teacherAudioUrl={card.audioUrl}
                      targetWord={card.word}
                    />
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {notice && (
          <div
            className={`rounded-xl border px-3.5 py-2.5 text-xs font-semibold flex items-center gap-2 ${
              notice.ok
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-rose-50 border-rose-200 text-rose-800'
            }`}
          >
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{notice.text}</span>
          </div>
        )}
      </div>

      {/* Previous Submissions */}
      {previousForCard.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2">
          <h4 className="text-xs font-bold text-slate-700">{pt('previous_recordings_title')}</h4>
          <div className="space-y-1.5">
            {previousForCard.slice(0, 5).map((item, idx) => (
              <div
                key={`${item.updatedAt}-${idx}`}
                className="flex items-center justify-between gap-2 text-xs bg-slate-50 border border-slate-100 rounded-xl px-3 py-2"
              >
                <div className="min-w-0">
                  <span className="text-slate-700 font-semibold">
                    {item.grade || item.status || pt('completed_badge')}
                    {item.selfScore > 0 ? ` (${item.selfScore}%)` : ''}
                  </span>
                  {item.spokenText && (
                    <span className="block text-[11px] text-slate-500 truncate">
                      {pt('heard_label')}: {item.spokenText}
                    </span>
                  )}
                </div>
                {item.audioLink && (
                  <a
                    href={item.audioLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-teal-700 font-bold hover:underline shrink-0"
                  >
                    <span>{pt('open_recording_btn')}</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
