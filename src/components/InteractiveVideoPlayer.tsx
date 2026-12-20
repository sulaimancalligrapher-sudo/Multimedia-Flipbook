import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  CheckCircle2,
  ExternalLink,
  Headphones,
  Image as ImageIcon,
  Layers,
  Mic,
  Pause,
  Play,
  Square,
  Upload,
  Volume2,
  X,
  XCircle,
} from 'lucide-react';
import type {
  SubscriberProfile,
  VideoAnsweredQuestionEntry,
  VideoCorrectionEntry,
  VideoLesson,
  VideoStudentProgress,
  VideoTimestampQuestion,
} from '../types/flipbook';
import { resolveAudioUrl, resolveVideoSource } from '../utils/mediaLinks';
import {
  completeVideoLesson,
  fetchVideoProgress,
  saveVideoAnswer,
  uploadVideoHomework,
} from '../utils/videoClient';
import ResilientImage from './ResilientImage';

interface InteractiveVideoPlayerProps {
  lesson: VideoLesson;
  subscriber?: SubscriberProfile | null;
  subscriberToken?: string | null;
  adminToken?: string | null;
}

declare global {
  interface Window {
    YT?: {
      Player: new (
        el: HTMLElement | string,
        opts: {
          videoId: string;
          playerVars?: Record<string, string | number>;
          events?: {
            onReady?: (e: { target: YTPlayerInstance }) => void;
            onStateChange?: (e: { data: number; target: YTPlayerInstance }) => void;
          };
        }
      ) => YTPlayerInstance;
      PlayerState?: { PLAYING: number; PAUSED: number; ENDED: number };
    };
    onYouTubeIframeAPIReady?: () => void;
  }
}

interface YTPlayerInstance {
  playVideo: () => void;
  pauseVideo: () => void;
  seekTo: (sec: number, allowSeekAhead?: boolean) => void;
  getCurrentTime: () => number;
  getDuration: () => number;
  destroy: () => void;
}

let ytApiPromise: Promise<void> | null = null;
function loadYouTubeIframeApi(): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve();
  if (window.YT?.Player) return Promise.resolve();
  if (ytApiPromise) return ytApiPromise;
  ytApiPromise = new Promise<void>((resolve) => {
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      if (prev) prev();
      resolve();
    };
    const script = document.createElement('script');
    script.src = 'https://www.youtube.com/iframe_api';
    script.async = true;
    document.head.appendChild(script);
  });
  return ytApiPromise;
}

function extractYouTubeId(url?: string): string | null {
  const raw = String(url || '').trim();
  if (!raw) return null;
  const m =
    raw.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/|youtube\.com\/shorts\/)([a-zA-Z0-9_-]{11})/) ||
    null;
  return m ? m[1] : null;
}

function formatSeconds(sec: number): string {
  const total = Math.max(0, Math.floor(sec));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export default function InteractiveVideoPlayer({
  lesson,
  subscriber,
  subscriberToken,
  adminToken,
}: InteractiveVideoPlayerProps) {
  const [activeTab, setActiveTab] = useState<'study' | 'image' | 'audio'>('study');
  const [progress, setProgress] = useState<VideoStudentProgress>({
    lessonId: lesson.id,
    topic: lesson.topic,
    title: lesson.title,
    completed: '',
    videoScore: 0,
    explainAudioScore: 0,
    answeredQuestions: {},
    retryResetCount: lesson.retryCount,
  });
  const [correction, setCorrection] = useState<VideoCorrectionEntry | null>(null);
  const [statusNotice, setStatusNotice] = useState<{ ok: boolean; text: string } | null>(null);

  // Playback & anti-seek
  const ytContainerRef = useRef<HTMLDivElement | null>(null);
  const ytPlayerRef = useRef<YTPlayerInstance | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [maxWatchedTime, setMaxWatchedTime] = useState(0);
  const [seekWarning, setSeekWarning] = useState<string | null>(null);

  // Active timestamped question modal
  const [activeQuestion, setActiveQuestion] = useState<{
    question: VideoTimestampQuestion;
    type: 'video' | 'audio';
    key: string;
  } | null>(null);
  const [selectedOption, setSelectedOption] = useState<string>('');
  const [feedback, setFeedback] = useState<{ isCorrect: boolean; correctAnswer: string } | null>(null);
  const triggeredKeysRef = useRef<Set<string>>(new Set());

  // Homework upload & voice recording
  const [uploadingImage, setUploadingImage] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [recordedBlob, setRecordedBlob] = useState<Blob | null>(null);
  const [recordedUrl, setRecordedUrl] = useState<string | null>(null);
  const [uploadingAudio, setUploadingAudio] = useState(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<number | null>(null);
  const [submittingLesson, setSubmittingLesson] = useState(false);
  const [showCorrections, setShowCorrections] = useState(false);

  const youtubeId = useMemo(() => extractYouTubeId(lesson.videoUrl), [lesson.videoUrl]);
  const resolvedVideo = useMemo(() => resolveVideoSource(lesson.videoUrl), [lesson.videoUrl]);
  const resolvedExplainAudio = useMemo(
    () => resolveAudioUrl(lesson.explainSound),
    [lesson.explainSound]
  );

  // Load saved progress & corrections from our own Google Sheets
  useEffect(() => {
    let cancelled = false;
    triggeredKeysRef.current.clear();
    setActiveQuestion(null);
    setMaxWatchedTime(0);
    setCurrentTime(0);

    if (!subscriberToken && !adminToken) return;
    fetchVideoProgress(subscriberToken, adminToken)
      .then((res) => {
        if (cancelled || !res.success) return;
        const found = res.answers.find((a) => a.lessonId === lesson.id);
        if (found) {
          setProgress({
            lessonId: lesson.id,
            topic: found.topic || lesson.topic,
            title: found.title || lesson.title,
            completed: found.completed || '',
            videoScore: Number(found.videoScore) || 0,
            explainAudioScore: Number(found.explainAudioScore) || 0,
            answeredQuestions: found.answeredQuestions || {},
            retryResetCount: found.retryResetCount ?? lesson.retryCount,
            imageLink: found.imageLink,
            recordingLink: found.recordingLink,
            updatedAt: found.updatedAt,
          });
          Object.keys(found.answeredQuestions || {}).forEach((k) =>
            triggeredKeysRef.current.add(k)
          );
        }
        const corr = res.corrections.find(
          (c) => c.lessonTitle.trim() === lesson.title.trim()
        );
        if (corr) setCorrection(corr);
      })
      .catch(() => {
        // ignore transient error
      });

    return () => {
      cancelled = true;
    };
  }, [lesson.id, lesson.title, lesson.topic, lesson.retryCount, subscriberToken, adminToken]);

  const computeScores = useCallback(
    (answered: Record<string, VideoAnsweredQuestionEntry>) => {
      const calc = (list: VideoTimestampQuestion[], type: 'video' | 'audio') => {
        if (list.length === 0) return 0;
        let correct = 0;
        for (const q of list) {
          const key = `${type}:${q.id}`;
          if (answered[key]?.isCorrect) correct++;
        }
        return Math.round((correct / list.length) * 100);
      };
      return {
        videoScore: calc(lesson.questions, 'video'),
        explainAudioScore: calc(lesson.audioQuestions, 'audio'),
      };
    },
    [lesson.questions, lesson.audioQuestions]
  );

  const checkTimestampTriggers = useCallback(
    (sec: number, type: 'video' | 'audio') => {
      if (activeQuestion) return;
      const list = type === 'video' ? lesson.questions : lesson.audioQuestions;
      for (const q of list) {
        const key = `${type}:${q.id}`;
        if (triggeredKeysRef.current.has(key) || progress.answeredQuestions[key]) continue;
        if (sec >= Number(q.time || 0)) {
          triggeredKeysRef.current.add(key);
          if (type === 'video') {
            ytPlayerRef.current?.pauseVideo?.();
            videoRef.current?.pause();
          } else {
            audioRef.current?.pause();
          }
          setIsPlaying(false);
          setSelectedOption('');
          setFeedback(null);
          setActiveQuestion({ question: q, type, key });
          break;
        }
      }
    },
    [activeQuestion, lesson.audioQuestions, lesson.questions, progress.answeredQuestions]
  );

  // YouTube IFrame API setup & polling
  useEffect(() => {
    if (!youtubeId || !ytContainerRef.current) return;
    let disposed = false;
    let pollId: number | null = null;

    void loadYouTubeIframeApi().then(() => {
      if (disposed || !ytContainerRef.current || !window.YT?.Player) return;
      ytPlayerRef.current = new window.YT.Player(ytContainerRef.current, {
        videoId: youtubeId,
        playerVars: {
          rel: 0,
          modestbranding: 1,
          playsinline: 1,
          enablejsapi: 1,
        },
        events: {
          onReady: (e) => {
            setDuration(e.target.getDuration() || 0);
          },
          onStateChange: (e) => {
            const state = window.YT?.PlayerState;
            if (state && e.data === state.PLAYING) {
              setIsPlaying(true);
            } else {
              setIsPlaying(false);
            }
          },
        },
      });

      pollId = window.setInterval(() => {
        const p = ytPlayerRef.current;
        if (!p) return;
        const t = Number(p.getCurrentTime?.() || 0);
        const d = Number(p.getDuration?.() || 0);
        if (d > 0) setDuration(d);
        setMaxWatchedTime((prev) => {
          // Anti-seek forward lock for YouTube
          if (t > prev + 2.5 && progress.completed !== 'تم') {
            p.seekTo(prev, true);
            setSeekWarning('يرجى مشاهدة الفيديو بالترتيب قبل التقديم.');
            window.setTimeout(() => setSeekWarning(null), 2200);
            return prev;
          }
          setCurrentTime(t);
          checkTimestampTriggers(t, 'video');
          return Math.max(prev, t);
        });
      }, 450);
    });

    return () => {
      disposed = true;
      if (pollId) window.clearInterval(pollId);
      try {
        ytPlayerRef.current?.destroy?.();
      } catch {
        // ignore
      }
      ytPlayerRef.current = null;
    };
  }, [youtubeId, progress.completed]); // eslint-disable-line react-hooks/exhaustive-deps

  // Cleanup audio recorder on unmount
  useEffect(() => {
    return () => {
      if (recordTimerRef.current) window.clearInterval(recordTimerRef.current);
      if (recordedUrl) URL.revokeObjectURL(recordedUrl);
      mediaRecorderRef.current?.stream?.getTracks?.().forEach((t) => t.stop());
    };
  }, [recordedUrl]);

  const handleSubmitQuestionAnswer = async () => {
    if (!activeQuestion || !selectedOption) return;
    const q = activeQuestion.question;
    const isCorrect = q.correctAnswer
      ? selectedOption.trim() === q.correctAnswer.trim()
      : null;

    const entry: VideoAnsweredQuestionEntry = {
      questionKey: activeQuestion.key,
      question: q.question,
      selectedAnswer: selectedOption,
      isCorrect,
      type: activeQuestion.type,
      answeredAt: new Date().toISOString(),
    };

    const nextAnswered = { ...progress.answeredQuestions, [entry.questionKey]: entry };
    const scores = computeScores(nextAnswered);

    setProgress((prev) => ({
      ...prev,
      ...scores,
      answeredQuestions: nextAnswered,
    }));

    if (lesson.showResult === 'نعم' && isCorrect !== null) {
      setFeedback({ isCorrect, correctAnswer: q.correctAnswer });
    }

    if (subscriberToken) {
      void saveVideoAnswer(subscriberToken, {
        lessonId: lesson.id,
        topic: lesson.topic,
        title: lesson.title,
        entry,
        videoScore: scores.videoScore,
        explainAudioScore: scores.explainAudioScore,
        completed: progress.completed,
        retryResetCount: progress.retryResetCount,
        imageLink: progress.imageLink,
        recordingLink: progress.recordingLink,
      }).then((res) => {
        if (!res.success) {
          setStatusNotice({ ok: false, text: res.error || 'تعذر حفظ الإجابة في Google Sheets.' });
        }
      });
    }

    if (lesson.showResult !== 'نعم' || isCorrect === null) {
      closeQuestionAndResume();
    }
  };

  const closeQuestionAndResume = () => {
    const qType = activeQuestion?.type;
    setActiveQuestion(null);
    setFeedback(null);
    if (qType === 'video') {
      ytPlayerRef.current?.playVideo?.();
      void videoRef.current?.play?.();
    } else if (qType === 'audio') {
      void audioRef.current?.play?.();
    }
  };

  const handleUploadHomeworkImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !subscriberToken) return;
    setUploadingImage(true);
    setStatusNotice(null);
    try {
      const res = await uploadVideoHomework(
        subscriberToken,
        file,
        `hw-img-${subscriber?.id || 's'}-${lesson.id}-${Date.now()}.${file.name.split('.').pop() || 'jpg'}`,
        file.type || 'image/jpeg'
      );
      if (res.success && res.url) {
        setProgress((p) => ({ ...p, imageLink: res.url }));
        setStatusNotice({ ok: true, text: 'تم رفع صورة الواجب بنجاح.' });
      } else {
        setStatusNotice({ ok: false, text: res.error || 'تعذر رفع الصورة.' });
      }
    } finally {
      setUploadingImage(false);
    }
  };

  const toggleRecording = async () => {
    if (isRecording) {
      mediaRecorderRef.current?.stop();
      setIsRecording(false);
      if (recordTimerRef.current) {
        window.clearInterval(recordTimerRef.current);
        recordTimerRef.current = null;
      }
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      recordChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) recordChunksRef.current.push(ev.data);
      };
      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(recordChunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        if (recordedUrl) URL.revokeObjectURL(recordedUrl);
        setRecordedBlob(blob);
        setRecordedUrl(URL.createObjectURL(blob));
      };
      mediaRecorderRef.current = recorder;
      setRecordingSeconds(0);
      recorder.start();
      setIsRecording(true);
      recordTimerRef.current = window.setInterval(() => {
        setRecordingSeconds((s) => {
          if (lesson.maxRecordingTime > 0 && s + 1 >= lesson.maxRecordingTime) {
            recorder.stop();
            setIsRecording(false);
            if (recordTimerRef.current) window.clearInterval(recordTimerRef.current);
          }
          return s + 1;
        });
      }, 1000);
    } catch {
      setStatusNotice({ ok: false, text: 'يرجى السماح بصلاحية الميكروفون للتسجيل.' });
    }
  };

  const handleUploadRecordedAudio = async () => {
    if (!recordedBlob || !subscriberToken) return;
    setUploadingAudio(true);
    setStatusNotice(null);
    try {
      const res = await uploadVideoHomework(
        subscriberToken,
        recordedBlob,
        `hw-audio-${subscriber?.id || 's'}-${lesson.id}-${Date.now()}.webm`,
        recordedBlob.type || 'audio/webm'
      );
      if (res.success && res.url) {
        setProgress((p) => ({ ...p, recordingLink: res.url }));
        setStatusNotice({ ok: true, text: 'تم رفع التسجيل الصوتي بنجاح.' });
      } else {
        setStatusNotice({ ok: false, text: res.error || 'تعذر رفع التسجيل الصوتي.' });
      }
    } finally {
      setUploadingAudio(false);
    }
  };

  const handleCompleteLesson = async () => {
    if (!subscriberToken) {
      setStatusNotice({ ok: false, text: 'وضع المعاينة: سجّل دخولك كمشترك لحفظ الإجابات.' });
      return;
    }
    setSubmittingLesson(true);
    setStatusNotice(null);
    try {
      const res = await completeVideoLesson(subscriberToken, {
        lessonId: lesson.id,
        topic: lesson.topic,
        title: lesson.title,
        completed: 'تم',
        videoScore: progress.videoScore,
        explainAudioScore: progress.explainAudioScore,
        answeredQuestions: progress.answeredQuestions,
        retryResetCount: progress.retryResetCount,
        imageLink: progress.imageLink,
        recordingLink: progress.recordingLink,
      });
      if (res.success) {
        setProgress((p) => ({ ...p, completed: 'تم' }));
        setStatusNotice({ ok: true, text: 'تم حفظ إجاباتك وإكمال الدرس في ورقة فيديو_الإجابات.' });
      } else {
        setStatusNotice({ ok: false, text: res.error || 'تعذر حفظ إكمال الدرس.' });
      }
    } finally {
      setSubmittingLesson(false);
    }
  };

  const totalQs = lesson.questions.length + lesson.audioQuestions.length;
  const answeredCount = Object.keys(progress.answeredQuestions).length;

  return (
    <div dir="rtl" className="p-4 sm:p-5 space-y-4">
      {/* Top Status Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          {lesson.topic && (
            <span className="font-semibold text-sky-700 bg-sky-50 border border-sky-200 px-2 py-0.5 rounded-md">
              {lesson.topic}
            </span>
          )}
          <span className="font-mono text-slate-700">
            الأسئلة: {answeredCount}/{totalQs} · {progress.videoScore}%
          </span>
          {progress.completed === 'تم' && (
            <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
              <CheckCircle2 className="w-3.5 h-3.5" />
              مكتمل
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={() => setShowCorrections((v) => !v)}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-xs font-semibold hover:bg-amber-100 cursor-pointer"
        >
          <Award className="w-3.5 h-3.5 text-amber-600" />
          <span>تصحيح المعلم</span>
        </button>
      </div>

      {!subscriber && (
        <div className="px-3.5 py-2 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800">
          وضع المعاينة: عند فتح الكتاب بحساب مشترك ستُحفظ إجاباته وواجباته مباشرة في ورقة فيديو_الإجابات.
        </div>
      )}

      {statusNotice && (
        <div
          className={`px-3.5 py-2 rounded-xl border text-xs flex items-center gap-2 ${
            statusNotice.ok
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-700'
          }`}
        >
          {statusNotice.ok ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <XCircle className="w-4 h-4 shrink-0" />}
          <span>{statusNotice.text}</span>
        </div>
      )}

      {/* Teacher Corrections Drawer */}
      {showCorrections && (
        <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900">تصحيح المعلم لهذا الدرس</h3>
            <button
              type="button"
              onClick={() => setShowCorrections(false)}
              className="p-1 text-slate-600 hover:text-slate-900 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          {!correction ? (
            <p className="text-xs text-slate-600">لم يصدر تصحيح من المعلم لهذا الدرس بعد.</p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="p-3 rounded-lg bg-white border border-amber-100 space-y-1">
                <div className="font-bold text-slate-800">تصحيح الصورة</div>
                <div>الحالة: {correction.imageStatus || '—'} · الدرجة: {correction.imageScore || '—'}</div>
                {correction.imageNotes && <p className="text-slate-600">{correction.imageNotes}</p>}
                {correction.correctedImage && (
                  <a
                    href={correction.correctedImage}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-sky-700 underline"
                  >
                    <span>عرض الصورة المصححة</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
              <div className="p-3 rounded-lg bg-white border border-amber-100 space-y-1">
                <div className="font-bold text-slate-800">تصحيح التسجيل الصوتي</div>
                <div>الحالة: {correction.audioStatus || '—'} · الدرجة: {correction.audioScore || '—'}</div>
                {correction.audioNotes && <p className="text-slate-600">{correction.audioNotes}</p>}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Video Player Stage */}
      <div className="space-y-2">
        <div className="relative aspect-video w-full rounded-xl overflow-hidden bg-slate-950 border border-slate-200">
          {youtubeId ? (
            <div ref={ytContainerRef} className="w-full h-full" />
          ) : resolvedVideo?.mode === 'iframe' ? (
            <iframe
              src={resolvedVideo.src}
              title={lesson.title}
              allow="autoplay; fullscreen; encrypted-media"
              allowFullScreen
              className="w-full h-full border-0"
            />
          ) : resolvedVideo?.src ? (
            <video
              ref={videoRef}
              controls
              src={resolvedVideo.src}
              className="w-full h-full"
              onPlay={() => setIsPlaying(true)}
              onPause={() => setIsPlaying(false)}
              onLoadedMetadata={(e) => setDuration(e.currentTarget.duration || 0)}
              onTimeUpdate={(e) => {
                const t = e.currentTarget.currentTime;
                setCurrentTime(t);
                setMaxWatchedTime((prev) => Math.max(prev, t));
                checkTimestampTriggers(t, 'video');
              }}
              onSeeking={(e) => {
                const v = e.currentTarget;
                if (v.currentTime > maxWatchedTime + 2 && progress.completed !== 'تم') {
                  v.currentTime = maxWatchedTime;
                  setSeekWarning('يرجى مشاهدة الفيديو بالترتيب قبل التقديم.');
                  window.setTimeout(() => setSeekWarning(null), 2200);
                }
              }}
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center text-slate-400 text-sm">
              لم يُضف رابط فيديو لهذا الدرس بعد.
            </div>
          )}
        </div>

        {(youtubeId || (resolvedVideo?.mode === 'video' && duration > 0)) && (
          <div className="flex items-center justify-between text-[11px] text-slate-500 font-mono">
            <span>
              {formatSeconds(currentTime)} / {formatSeconds(duration)}
            </span>
            <span>{seekWarning || (isPlaying ? 'قيد التشغيل...' : 'متوقف')}</span>
          </div>
        )}
      </div>

      {/* Companion Tabs */}
      <div className="border-t border-slate-100 pt-3 space-y-3">
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setActiveTab('study')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
              activeTab === 'study' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>التعليمات والأسئلة</span>
          </button>
          {lesson.image && (
            <button
              type="button"
              onClick={() => setActiveTab('image')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                activeTab === 'image' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              <ImageIcon className="w-3.5 h-3.5" />
              <span>الصورة المساعدة</span>
            </button>
          )}
          {resolvedExplainAudio && (
            <button
              type="button"
              onClick={() => setActiveTab('audio')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                activeTab === 'audio' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              <Headphones className="w-3.5 h-3.5" />
              <span>الصوت التوضيحي</span>
            </button>
          )}
        </div>

        {activeTab === 'study' && (
          <div className="space-y-3">
            {lesson.instruction && (
              <p className="text-xs sm:text-sm text-slate-700 leading-relaxed bg-slate-50 rounded-xl border border-slate-200 p-3">
                {lesson.instruction}
              </p>
            )}
            {lesson.questions.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {lesson.questions.map((q, idx) => {
                  const key = `video:${q.id}`;
                  const ans = progress.answeredQuestions[key];
                  return (
                    <button
                      key={q.id}
                      type="button"
                      onClick={() => {
                        ytPlayerRef.current?.pauseVideo?.();
                        videoRef.current?.pause();
                        setSelectedOption(ans?.selectedAnswer || '');
                        setFeedback(null);
                        setActiveQuestion({ question: q, type: 'video', key });
                      }}
                      className={`text-right p-2.5 rounded-xl border text-xs flex items-center justify-between gap-2 cursor-pointer ${
                        ans
                          ? ans.isCorrect
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                            : 'bg-red-50 border-red-200 text-red-900'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <span className="truncate font-medium">
                        {idx + 1}. {q.question}
                      </span>
                      <span className="font-mono text-[11px] shrink-0">
                        {formatSeconds(q.time)}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {activeTab === 'image' && lesson.image && (
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-2">
            <ResilientImage
              src={lesson.image}
              alt={lesson.title}
              className="w-full max-h-[340px] object-contain mx-auto rounded-lg"
            />
          </div>
        )}

        {activeTab === 'audio' && resolvedExplainAudio && (
          <div className="p-4 rounded-xl border border-slate-200 bg-slate-50 space-y-2.5">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-800">
              <Volume2 className="w-4 h-4 text-sky-600" />
              <span>الشرح الصوتي المرافق للدرس</span>
            </div>
            <audio
              ref={audioRef}
              controls
              src={resolvedExplainAudio}
              className="w-full"
              onTimeUpdate={(e) => checkTimestampTriggers(e.currentTarget.currentTime, 'audio')}
            />
          </div>
        )}
      </div>

      {/* Homework Submission Section */}
      {(lesson.allowUpload === 'نعم' || lesson.allowRecording === 'نعم') && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-3 border-t border-slate-100">
          {lesson.allowUpload === 'نعم' && (
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
              <div className="text-xs font-bold text-slate-900">
                {lesson.uploadTitle || 'رفع صورة الواجب'}
              </div>
              <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white border border-slate-200 text-xs font-semibold text-sky-700 hover:bg-sky-50 cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                <span>{uploadingImage ? 'جارٍ الرفع...' : 'اختيار / تصوير صورة'}</span>
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  disabled={uploadingImage || !subscriberToken}
                  onChange={handleUploadHomeworkImage}
                  className="hidden"
                />
              </label>
              {progress.imageLink && (
                <a
                  href={progress.imageLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="block text-[11px] text-emerald-700 underline"
                >
                  تم إرفاق صورة الواجب — معاينة
                </a>
              )}
            </div>
          )}

          {lesson.allowRecording === 'نعم' && (
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
              <div className="text-xs font-bold text-slate-900">
                {lesson.audioHomeworkPrompt || 'تسجيل واجب صوتي'}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={!subscriberToken}
                  onClick={() => void toggleRecording()}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50 ${
                    isRecording
                      ? 'bg-red-600 text-white hover:bg-red-700'
                      : 'bg-white border border-slate-200 text-slate-800 hover:bg-slate-100'
                  }`}
                >
                  {isRecording ? <Square className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5 text-sky-600" />}
                  <span>{isRecording ? `إيقاف (${formatSeconds(recordingSeconds)})` : 'بدء التسجيل'}</span>
                </button>
                {recordedUrl && !isRecording && (
                  <button
                    type="button"
                    disabled={uploadingAudio || !subscriberToken}
                    onClick={() => void handleUploadRecordedAudio()}
                    className="px-3 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 cursor-pointer disabled:opacity-50"
                  >
                    {uploadingAudio ? 'جارٍ الرفع...' : 'رفع التسجيل'}
                  </button>
                )}
              </div>
              {recordedUrl && <audio controls src={recordedUrl} className="w-full h-9" />}
              {progress.recordingLink && (
                <a
                  href={progress.recordingLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="block text-[11px] text-emerald-700 underline"
                >
                  تم إرفاق التسجيل الصوتي — استماع
                </a>
              )}
            </div>
          )}
        </div>
      )}

      {/* Save Completion Footer */}
      <div className="flex justify-end pt-2 border-t border-slate-100">
        <button
          type="button"
          disabled={submittingLesson}
          onClick={() => void handleCompleteLesson()}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold cursor-pointer disabled:opacity-50"
        >
          <CheckCircle2 className="w-4 h-4" />
          <span>{submittingLesson ? 'جارٍ الحفظ...' : progress.completed === 'تم' ? 'تحديث حفظ الدرس' : 'إنهاء وحفظ الدرس'}</span>
        </button>
      </div>

      {/* Timestamp Question Overlay */}
      {activeQuestion && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/70 p-4">
          <div
            dir="rtl"
            className="w-full max-w-lg rounded-2xl bg-white border border-slate-200 shadow-2xl p-5 space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold text-sky-700">
                <Pause className="w-4 h-4" />
                <span>سؤال تفاعلي عند الثانية {formatSeconds(activeQuestion.question.time)}</span>
              </div>
              <button
                type="button"
                onClick={closeQuestionAndResume}
                className="p-1 text-slate-500 hover:text-slate-900 cursor-pointer"
                aria-label="إغلاق السؤال"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-base font-bold text-slate-900 leading-relaxed">
              {activeQuestion.question.question}
            </p>

            {activeQuestion.question.image && (
              <ResilientImage
                src={activeQuestion.question.image}
                alt="صورة السؤال"
                className="w-full max-h-48 object-contain rounded-xl border border-slate-200 bg-slate-50"
              />
            )}

            {activeQuestion.question.audio && (
              <audio controls src={resolveAudioUrl(activeQuestion.question.audio)} className="w-full" />
            )}

            <div className="space-y-2">
              {activeQuestion.question.options.map((opt, idx) => (
                <button
                  key={idx}
                  type="button"
                  disabled={Boolean(feedback)}
                  onClick={() => setSelectedOption(opt)}
                  className={`w-full text-right px-3.5 py-2.5 rounded-xl border text-sm font-medium transition-colors cursor-pointer ${
                    selectedOption === opt
                      ? 'border-sky-600 bg-sky-50 text-sky-900'
                      : 'border-slate-200 bg-white text-slate-800 hover:bg-slate-50'
                  }`}
                >
                  {opt}
                </button>
              ))}
            </div>

            {feedback && (
              <div
                className={`p-3 rounded-xl border text-xs font-semibold flex items-center gap-2 ${
                  feedback.isCorrect
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-red-50 border-red-200 text-red-700'
                }`}
              >
                {feedback.isCorrect ? (
                  <>
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>إجابة صحيحة! أحسنت.</span>
                  </>
                ) : (
                  <>
                    <XCircle className="w-4 h-4 shrink-0" />
                    <span>الإجابة الصحيحة: {feedback.correctAnswer}</span>
                  </>
                )}
              </div>
            )}

            <div className="flex justify-end gap-2">
              {feedback ? (
                <button
                  type="button"
                  onClick={closeQuestionAndResume}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-sky-600 text-white text-sm font-semibold hover:bg-sky-700 cursor-pointer"
                >
                  <Play className="w-4 h-4" />
                  <span>متابعة المشاهدة</span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={!selectedOption}
                  onClick={() => void handleSubmitQuestionAnswer()}
                  className="px-4 py-2 rounded-xl bg-sky-600 text-white text-sm font-semibold hover:bg-sky-700 disabled:opacity-50 cursor-pointer"
                >
                  تأكيد الإجابة
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
