import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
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
import { playArabicLessonAudio, stopAllAudio } from '../utils/arabicAudio';
import {
  evaluateAudioOnServer,
  type ServerAudioEvaluationResponse,
} from '../utils/matchingClient';
import {
  fetchPronunciationHistory,
  submitPronunciationRecording,
} from '../utils/pronunciationClient';
import ResilientImage from './ResilientImage';

interface PronunciationArenaProps {
  subject: PronunciationLessonSubject;
  card: PronunciationCard;
  subscriber?: SubscriberProfile | null;
  subscriberToken?: string | null;
  adminToken?: string | null;
}

export default function PronunciationArena({
  subject,
  card,
  subscriber,
  subscriberToken,
  adminToken,
}: PronunciationArenaProps) {
  const [playingModel, setPlayingModel] = useState<'none' | 'normal' | 'slow'>('none');
  const [loadingModel, setLoadingModel] = useState(false);
  const [modelNotice, setModelNotice] = useState<string | null>(null);
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [audioBlob, setAudioBlob] = useState<Blob | null>(null);
  const [audioPreviewUrl, setAudioPreviewUrl] = useState<string | null>(null);
  const [evaluating, setEvaluating] = useState(false);
  const [aiEval, setAiEval] = useState<{
    transcript: string;
    evaluation?: ServerAudioEvaluationResponse['evaluation'];
    error?: string;
  } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [history, setHistory] = useState<PronunciationHistoryItem[]>([]);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<number | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  const maxSec = Math.max(5, Math.min(180, Number(card.maxRecordingSeconds) || 30));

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
      void playArabicLessonAudio({
        audioUrl: card.audioUrl,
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
    [card.audioUrl, card.autoReadText, card.word, playingModel, loadingModel]
  );

  const startRecording = async () => {
    setNotice(null);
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
    setSeconds(0);
    setNotice(null);
  };

  const handleEvaluatePronunciation = async () => {
    if (!audioBlob || evaluating) return;
    if (!subscriberToken && !adminToken) {
      setAiEval({ transcript: '', error: 'سجّل الدخول لتشغيل التحقق الذكي من النطق.' });
      return;
    }
    setEvaluating(true);
    setAiEval(null);
    try {
      const evalRes = await evaluateAudioOnServer({
        blob: audioBlob,
        targetWord: card.word,
        feature: 'pronunciation',
        subscriberToken,
        adminToken,
      });
      if (!evalRes.success) {
        setAiEval({
          transcript: '',
          error: evalRes.error || 'تعذر تقييم النطق حالياً.',
        });
      } else {
        setAiEval({
          transcript: evalRes.transcript || evalRes.evaluation?.detectedWord || '',
          evaluation: evalRes.evaluation,
        });
      }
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
    setSubmitting(true);
    setNotice(null);
    try {
      let currentEval = aiEval;
      if (!currentEval?.evaluation) {
        const evalRes = await evaluateAudioOnServer({
          blob: audioBlob,
          targetWord: card.word,
          feature: 'pronunciation',
          subscriberToken,
          adminToken,
        });
        if (evalRes.success && evalRes.evaluation) {
          currentEval = {
            transcript: evalRes.transcript || evalRes.evaluation.detectedWord || '',
            evaluation: evalRes.evaluation,
          };
          setAiEval(currentEval);
        }
      }

      const spokenText = currentEval?.transcript || currentEval?.evaluation?.detectedWord || '';
      const selfScore = currentEval?.evaluation?.score ?? 0;
      const grade = currentEval?.evaluation?.grade || 'تم الإرسال';

      const res = await submitPronunciationRecording(subscriberToken, {
        subjectName: subject.subjectName,
        cardNumber: card.cardNumber,
        word: card.word,
        blob: audioBlob,
        spokenText,
        selfScore,
        grade,
        notes: spokenText,
      });
      if (res.success) {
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
    <div dir="rtl" className="max-w-2xl mx-auto p-4 sm:p-6 space-y-5">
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
            <span>{subject.subjectName} — بطاقة #{card.cardNumber}</span>
            {card.category && <span>· {card.category}</span>}
            {card.repeatCount && card.repeatCount > 1 && (
              <span>· التكرار: {card.repeatCount}</span>
            )}
          </div>

          <h3
            className="text-3xl sm:text-4xl font-bold text-slate-900 leading-relaxed"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            {card.word}
          </h3>

          {card.meaning && (
            <p className="text-sm font-semibold text-slate-600">{card.meaning}</p>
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
              <Volume2 className={`w-4 h-4 ${playingModel === 'normal' || loadingModel ? 'animate-pulse' : ''}`} />
              <span>
                {loadingModel
                  ? 'جارٍ التحضير...'
                  : playingModel === 'normal'
                    ? 'إيقاف الصوت'
                    : 'استمع للنطق النموذجي'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => handlePlayModel(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-teal-50 text-teal-700 border border-teal-200 hover:bg-teal-100 text-xs font-bold cursor-pointer"
            >
              <Volume2 className={`w-3.5 h-3.5 ${playingModel === 'slow' ? 'animate-pulse' : ''}`} />
              <span>{playingModel === 'slow' ? 'إيقاف' : 'بطيء'}</span>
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
        <div className="flex items-center justify-between gap-2">
          <h4 className="text-sm font-bold text-slate-900">سجّل نطقك الآن</h4>
          <span className="text-[11px] font-semibold text-slate-500 tabular-nums">
            الحد الأقصى: {maxSec} ثانية
          </span>
        </div>

        <div className="flex flex-col items-center gap-3 py-2">
          {!recording && !audioPreviewUrl && (
            <button
              type="button"
              onClick={() => void startRecording()}
              className="inline-flex items-center gap-2 px-6 py-3.5 rounded-2xl bg-slate-900 text-white hover:bg-slate-800 text-sm font-bold cursor-pointer shadow-sm"
            >
              <Mic className="w-5 h-5" />
              <span>ابدأ التسجيل</span>
            </button>
          )}

          {recording && (
            <div className="flex flex-col items-center gap-3">
              <div className="text-lg font-extrabold text-rose-600 tabular-nums flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-rose-600 animate-ping" />
                <span>{seconds} ث</span>
              </div>
              <button
                type="button"
                onClick={stopRecording}
                className="inline-flex items-center gap-2 px-6 py-3 rounded-2xl bg-rose-600 text-white hover:bg-rose-700 text-sm font-bold cursor-pointer"
              >
                <Square className="w-4 h-4 fill-current" />
                <span>إيقاف التسجيل</span>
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
                  <span>إعادة التسجيل</span>
                </button>
                <button
                  type="button"
                  disabled={evaluating || submitting}
                  onClick={() => void handleEvaluatePronunciation()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  <span>{evaluating ? 'جارٍ فحص النطق...' : 'فحص الدرجة بالذكاء'}</span>
                </button>
                <button
                  type="button"
                  disabled={submitting || evaluating}
                  onClick={() => void handleSubmit()}
                  className="inline-flex items-center gap-1.5 px-6 py-2 rounded-xl bg-teal-600 text-white hover:bg-teal-700 text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{submitting ? 'جارٍ التقييم والإرسال...' : 'تقييم وإرسال للمعلم'}</span>
                </button>
              </div>
            </div>
          )}
        </div>

        {aiEval && (
          <div
            className={`rounded-xl border px-3.5 py-3 text-xs space-y-1 ${
              aiEval.error
                ? 'bg-rose-50 border-rose-200 text-rose-800'
                : (aiEval.evaluation?.score ?? 0) >= 70
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-amber-50 border-amber-200 text-amber-900'
            }`}
          >
            {aiEval.error ? (
              <p className="font-semibold">{aiEval.error}</p>
            ) : (
              <>
                <div className="flex items-center justify-between gap-2 font-bold">
                  <span>التقدير: {aiEval.evaluation?.grade || '—'}</span>
                  <span className="tabular-nums text-sm">{aiEval.evaluation?.score ?? 0}%</span>
                </div>
                {aiEval.transcript && (
                  <p>
                    <span className="font-semibold">النطق المسموع: </span>
                    <span>{aiEval.transcript}</span>
                  </p>
                )}
                {aiEval.evaluation?.feedback && (
                  <p className="opacity-90">{aiEval.evaluation.feedback}</p>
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
          <h4 className="text-xs font-bold text-slate-700">تسجيلاتك السابقة لهذه البطاقة</h4>
          <div className="space-y-1.5">
            {previousForCard.slice(0, 5).map((item, idx) => (
              <div
                key={`${item.updatedAt}-${idx}`}
                className="flex items-center justify-between gap-2 text-xs bg-slate-50 border border-slate-100 rounded-xl px-3 py-2"
              >
                <div className="min-w-0">
                  <span className="text-slate-700 font-semibold">
                    {item.grade || item.status || 'تم الإرسال'}
                    {item.selfScore > 0 ? ` (${item.selfScore}%)` : ''}
                  </span>
                  {item.spokenText && (
                    <span className="block text-[11px] text-slate-500 truncate">
                      المسموع: {item.spokenText}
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
                    <span>فتح التسجيل</span>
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
