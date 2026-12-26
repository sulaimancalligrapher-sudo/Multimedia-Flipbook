import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Award,
  BookOpen,
  Camera,
  CheckCircle2,
  Clock,
  ExternalLink,
  HelpCircle,
  Image as ImageIcon,
  Loader2,
  Lock,
  Maximize2,
  Mic,
  Minimize2,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Send,
  Square,
  SwitchCamera,
  Upload,
  Volume2,
  VolumeX,
  X,
  XCircle,
  ZoomIn,
} from 'lucide-react';
import type {
  SubscriberProfile,
  VideoAnsweredQuestionEntry,
  VideoCorrectionEntry,
  VideoLesson,
  VideoStudentProgress,
  VideoTimestampQuestion,
} from '../types/flipbook';
import {
  detectSpeechPulseAnalysis,
  getSupportedAudioMimeType,
} from '../utils/arabicSpeechVerify';
import { evaluateAudioOnServer } from '../utils/matchingClient';
import { resolveAudioUrl, resolveImageUrl, resolveVideoSource } from '../utils/mediaLinks';
import { getActiveUiLang, type ExerciseLang } from '../utils/exerciseTranslations';
import {
  fetchVideoUiTextsFromSheets,
  getLocalVideoUiTexts,
  getVideoUiText,
  type VideoUiTextsMap,
} from '../utils/videoUiTexts';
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
  mode?: 'full' | 'image' | 'audio';
  langOverride?: ExerciseLang;
}

interface YTPlayerInstance {
  playVideo: () => void;
  pauseVideo: () => void;
  seekTo: (sec: number, allowSeekAhead?: boolean) => void;
  getCurrentTime: () => number;
  getDuration: () => number;
  setVolume: (vol: number) => void;
  mute: () => void;
  unMute: () => void;
  destroy: () => void;
}

interface SpeechRecognitionAlternativeLike {
  transcript?: string;
}

interface SpeechRecognitionResultLike {
  isFinal?: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike | undefined;
}

interface SpeechRecognitionEventLike {
  resultIndex?: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

declare global {
  interface Window {
    YT?: {
      Player: new (
        el: HTMLElement | string,
        opts: {
          videoId: string;
          width?: string;
          height?: string;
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
    if (!document.querySelector('script[src*="youtube.com/iframe_api"]')) {
      const script = document.createElement('script');
      script.src = 'https://www.youtube.com/iframe_api';
      script.async = true;
      document.head.appendChild(script);
    }
  });
  return ytApiPromise;
}

function extractYouTubeId(url?: string): string | null {
  const raw = String(url || '').trim();
  if (!raw) return null;
  const m =
    raw.match(
      /(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/|youtube\.com\/shorts\/)([a-zA-Z0-9_-]{11})/
    ) || null;
  return m ? m[1] : null;
}

function extractDriveFileId(url?: string): string | null {
  const raw = String(url || '').trim();
  if (!raw) return null;
  const m = raw.match(/\/file\/d\/([a-zA-Z0-9_-]+)/) || raw.match(/[?&]id=([a-zA-Z0-9_-]+)/);
  return m ? m[1] : null;
}

function formatTime(sec: number): string {
  const total = Math.max(0, Math.floor(sec || 0));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function sanitizeDriveFilePart(raw: string): string {
  return String(raw || '')
    .trim()
    .replace(/[\\/:*?"<>|]+/g, ' ')
    .replace(/\s+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 60);
}

function buildHomeworkFileName(
  kind: 'image' | 'audio',
  subscriber: SubscriberProfile | null | undefined,
  lesson: VideoLesson,
  ext: string
): string {
  const now = new Date();
  const dateStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')}`;
  const kindLabel = kind === 'image' ? 'صورة' : 'صوت';
  const namePart = sanitizeDriveFilePart(subscriber?.name || 'مشترك');
  const idPart = sanitizeDriveFilePart(subscriber?.id || '0');
  const lessonPart = sanitizeDriveFilePart(lesson.title || lesson.id);
  return `${kindLabel}_${namePart}_${idPart}_${dateStr}_${lessonPart}.${ext}`;
}

function isMobileOrTabletDevice(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const hasTouch = Boolean(navigator.maxTouchPoints && navigator.maxTouchPoints > 1);
  const isIpadOS = /Macintosh/i.test(ua) && hasTouch;
  const minScreenSide = Math.min(
    window.screen?.width || window.innerWidth,
    window.screen?.height || window.innerHeight
  );
  return (
    /Android|iPhone|iPad|iPod|Tablet|Silk|PlayBook|Mobile/i.test(ua) ||
    isIpadOS ||
    (hasTouch && minScreenSide <= 1100)
  );
}

function isTouchLandscapeViewport(): boolean {
  if (typeof window === 'undefined') return false;
  return isMobileOrTabletDevice() && window.innerWidth > window.innerHeight;
}

function tryLockOrientation(mode: 'landscape' | 'portrait'): void {
  try {
    const orient = screen.orientation as unknown as {
      lock?: (m: string) => Promise<void> | undefined;
      unlock?: () => void;
    };
    const res = orient?.lock?.(mode);
    if (res && typeof res.catch === 'function') {
      res.catch(() => {});
    }
  } catch {
    // ignore unsupported orientation API
  }
}

function tryUnlockOrientation(): void {
  try {
    const orient = screen.orientation as unknown as { unlock?: () => void };
    orient?.unlock?.();
  } catch {
    // ignore unsupported orientation API
  }
}

function getAnsweredEntry(
  answered: Record<string, VideoAnsweredQuestionEntry>,
  type: 'video' | 'audio',
  q: VideoTimestampQuestion,
  idx: number
): VideoAnsweredQuestionEntry | undefined {
  return (
    answered[`${type}:${q.id}`] ||
    answered[`${type === 'audio' ? 'aq' : 'vq'}_${idx}`] ||
    answered[q.id]
  );
}

interface PronunciationState {
  status: 'pass' | 'warn' | 'unsupported';
  spoken: string;
  score: number;
  noSpeech?: boolean;
}

export default function InteractiveVideoPlayer({
  lesson: rawLesson,
  subscriber,
  subscriberToken,
  adminToken,
  mode = 'full',
  langOverride,
}: InteractiveVideoPlayerProps) {
  const effectiveLang: 'ar' | 'en' | 'th' = useMemo(
    () => getActiveUiLang(subscriber?.preferredLang, langOverride),
    [subscriber?.preferredLang, langOverride]
  );

  const [videoUiTexts, setVideoUiTexts] = useState<VideoUiTextsMap>(() => getLocalVideoUiTexts());

  useEffect(() => {
    let cancelled = false;
    fetchVideoUiTextsFromSheets()
      .then((loaded) => {
        if (!cancelled) setVideoUiTexts(loaded);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const vt = useCallback(
    (key: string, fallback?: string) =>
      getVideoUiText(videoUiTexts, key, effectiveLang) || fallback || '',
    [videoUiTexts, effectiveLang]
  );

  const isRtlUi = effectiveLang === 'ar';

  const lesson = useMemo<VideoLesson>(() => {
    if (effectiveLang === 'ar') return rawLesson;
    const tr = rawLesson.translations?.[effectiveLang];
    if (!tr) return rawLesson;
    const translateQuestions = (
      list: VideoTimestampQuestion[],
      map?: Record<string, { question?: string; options?: string[]; correctAnswer?: string }>
    ) => {
      if (!map) return list;
      return list.map((q) => {
        const qt = map[q.id];
        if (!qt) return q;
        const nextOptions =
          Array.isArray(qt.options) && qt.options.length > 0
            ? q.options.map((orig, i) => (qt.options?.[i]?.trim() ? qt.options[i]!.trim() : orig))
            : q.options;
        return {
          ...q,
          question: qt.question?.trim() || q.question,
          options: nextOptions,
          correctAnswer: qt.correctAnswer?.trim() || q.correctAnswer,
        };
      });
    };
    if (tr.keepArabicText) {
      return {
        ...rawLesson,
        videoUrl: tr.videoUrl?.trim() || rawLesson.videoUrl,
        explainSound: tr.explainSound?.trim() || rawLesson.explainSound,
        subtitleUrl: tr.subtitleUrl?.trim() || rawLesson.subtitleUrl,
      };
    }
    return {
      ...rawLesson,
      topic: tr.topic?.trim() || rawLesson.topic,
      title: tr.title?.trim() || rawLesson.title,
      instruction: tr.instruction?.trim() || rawLesson.instruction,
      videoUrl: tr.videoUrl?.trim() || rawLesson.videoUrl,
      explainSound: tr.explainSound?.trim() || rawLesson.explainSound,
      subtitleUrl: tr.subtitleUrl?.trim() || rawLesson.subtitleUrl,
      uploadTitle: tr.uploadTitle?.trim() || rawLesson.uploadTitle,
      questions: translateQuestions(rawLesson.questions, tr.questions),
      audioQuestions: translateQuestions(rawLesson.audioQuestions, tr.audioQuestions),
    };
  }, [rawLesson, effectiveLang]);

  const isStandaloneImage = mode === 'image';
  const isStandaloneAudio = mode === 'audio';
  const isFullVideoMode = mode === 'full';
  const [activeTab, setActiveTab] = useState<'study' | 'image' | 'audio'>(() =>
    mode === 'image' ? 'image' : mode === 'audio' ? 'audio' : 'study'
  );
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
  const [loadingProgress, setLoadingProgress] = useState<boolean>(() =>
    Boolean(subscriberToken || adminToken)
  );
  const [refreshingSync, setRefreshingSync] = useState(false);
  const [showCorrections, setShowCorrections] = useState(false);
  const [zoomedImg, setZoomedImg] = useState<string | null>(null);

  // Stage / fullscreen / playback
  const stageWrapperRef = useRef<HTMLDivElement | null>(null);
  const ytHostRef = useRef<HTMLDivElement | null>(null);
  const ytPlayerRef = useRef<YTPlayerInstance | null>(null);
  const htmlVideoRef = useRef<HTMLVideoElement | null>(null);
  const explainAudioRef = useRef<HTMLAudioElement | null>(null);

  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isMobileLandscape, setIsMobileLandscape] = useState<boolean>(() =>
    isTouchLandscapeViewport()
  );
  const [landscapeDismissed, setLandscapeDismissed] = useState(false);
  const prevMobileLandscapeRef = useRef(isMobileLandscape);
  const restoreLandscapeAfterQuestionRef = useRef(false);
  const [useDriveEmbedFallback, setUseDriveEmbedFallback] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [maxWatchedTime, setMaxWatchedTime] = useState(0);
  const [volume, setVolume] = useState(100);
  const [isMuted, setIsMuted] = useState(false);
  const [seekNotice, setSeekNotice] = useState<string | null>(null);

  // Active timestamped question modal
  const [activeQuestion, setActiveQuestion] = useState<{
    question: VideoTimestampQuestion;
    type: 'video' | 'audio';
    key: string;
    index: number;
  } | null>(null);
  const [selectedOption, setSelectedOption] = useState('');
  const [textAnswer, setTextAnswer] = useState('');
  const [submittedModalState, setSubmittedModalState] = useState<{
    answer: string;
    isCorrect: boolean | null;
  } | null>(null);
  const [playingQuestionAudio, setPlayingQuestionAudio] = useState(false);
  const [isExplainPlaying, setIsExplainPlaying] = useState(false);
  const questionAudioRef = useRef<HTMLAudioElement | null>(null);
  const triggeredKeysRef = useRef<Set<string>>(new Set());

  // Image Homework + Live Camera
  const cameraVideoRef = useRef<HTMLVideoElement | null>(null);
  const cameraStreamRef = useRef<MediaStream | null>(null);
  const [isCameraOpen, setIsCameraOpen] = useState(false);
  const [cameraFacing, setCameraFacing] = useState<'environment' | 'user'>('environment');
  const [capturedImageData, setCapturedImageData] = useState<string | null>(null);
  const [capturedImageMime, setCapturedImageMime] = useState('image/jpeg');
  const [uploadingImage, setUploadingImage] = useState(false);
  const [imageFeedback, setImageFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [retryImageReplaced, setRetryImageReplaced] = useState(false);

  // Audio Homework + Speech Verification
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<number | null>(null);
  const speechRecRef = useRef<SpeechRecognitionLike | null>(null);
  const finalTranscriptRef = useRef('');
  const interimTranscriptRef = useRef('');
  const [isRecording, setIsRecording] = useState(false);
  const [recordElapsed, setRecordElapsed] = useState(0);
  const [recordedAudioBlob, setRecordedAudioBlob] = useState<Blob | null>(null);
  const [recordedAudioUrl, setRecordedAudioUrl] = useState<string | null>(null);
  const [liveTranscript, setLiveTranscript] = useState('');
  const [isVerifyingPronunciation, setIsVerifyingPronunciation] = useState(false);
  const [pronunciationResult, setPronunciationResult] = useState<PronunciationState | null>(null);
  const [uploadingAudio, setUploadingAudio] = useState(false);
  const [audioFeedback, setAudioFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [retryAudioReplaced, setRetryAudioReplaced] = useState(false);

  // Lesson completion
  const [completing, setCompleting] = useState(false);

  const youtubeId = useMemo(() => extractYouTubeId(lesson.videoUrl), [lesson.videoUrl]);
  const resolvedVideo = useMemo(() => resolveVideoSource(lesson.videoUrl), [lesson.videoUrl]);
  const driveEmbedUrl = useMemo(() => {
    const id = extractDriveFileId(lesson.videoUrl);
    return id ? `https://drive.google.com/file/d/${id}/preview` : null;
  }, [lesson.videoUrl]);
  const resolvedExplainAudio = useMemo(
    () => resolveAudioUrl(lesson.explainSound),
    [lesson.explainSound]
  );
  const helperImageUrl = useMemo(() => resolveImageUrl(lesson.image), [lesson.image]);

  const showImageTab = isStandaloneImage || (isFullVideoMode && lesson.allowUpload !== 'لا');
  const showAudioTab = isStandaloneAudio || (isFullVideoMode && lesson.allowRecording !== 'لا');
  const isAudioVerifyMode =
    lesson.audioHomeworkMode === 'verify' && Boolean(lesson.audioHomeworkTarget?.trim());
  const isRetryUnlocked =
    progress.completed === 'إعادة' ||
    Number(lesson.retryCount || 0) > Number(progress.retryResetCount ?? lesson.retryCount ?? 0);

  const allVideoQsAnswered = useMemo(() => {
    if (lesson.questions.length === 0) return true;
    return lesson.questions.every((q, idx) =>
      Boolean(getAnsweredEntry(progress.answeredQuestions, 'video', q, idx))
    );
  }, [lesson.questions, progress.answeredQuestions]);

  const answeredVideoCount = useMemo(() => {
    return lesson.questions.filter((q, idx) =>
      Boolean(getAnsweredEntry(progress.answeredQuestions, 'video', q, idx))
    ).length;
  }, [lesson.questions, progress.answeredQuestions]);

  const answeredAudioCount = useMemo(() => {
    return lesson.audioQuestions.filter((q, idx) =>
      Boolean(getAnsweredEntry(progress.answeredQuestions, 'audio', q, idx))
    ).length;
  }, [lesson.audioQuestions, progress.answeredQuestions]);

  const totalQsCount = lesson.questions.length + lesson.audioQuestions.length;
  const answeredCount = answeredVideoCount + answeredAudioCount;

  const videoDone = progress.completed === 'تم' || progress.completed === 'فيديو_تم';
  const imageDone = Boolean(progress.imageLink);
  const audioDone = Boolean(progress.recordingLink);
  const isFullyCompleted =
    (progress.completed === 'تم' || progress.completed === 'فيديو_تم') &&
    (!showImageTab || imageDone) &&
    (!showAudioTab || audioDone);
  const hasAnyProgress =
    answeredCount > 0 || imageDone || audioDone || Boolean(progress.completed);

  // Seek stays locked on first watch until all video timestamp questions are answered or lesson done
  const isSeekLocked =
    lesson.questions.length > 0 && !allVideoQsAnswered && progress.completed !== 'تم';

  // Keep refs updated so YouTube interval never suffers stale closures
  const isSeekLockedRef = useRef(isSeekLocked);
  const maxWatchedRef = useRef(maxWatchedTime);
  const activeQuestionRef = useRef(activeQuestion);
  const progressRef = useRef(progress);
  useEffect(() => {
    isSeekLockedRef.current = isSeekLocked;
  }, [isSeekLocked]);
  useEffect(() => {
    maxWatchedRef.current = maxWatchedTime;
  }, [maxWatchedTime]);
  useEffect(() => {
    activeQuestionRef.current = activeQuestion;
  }, [activeQuestion]);
  useEffect(() => {
    progressRef.current = progress;
  }, [progress]);

  const loadProgress = useCallback(async () => {
    if (!subscriberToken && !adminToken) {
      setLoadingProgress(false);
      return;
    }
    try {
      const res = await fetchVideoProgress(subscriberToken, adminToken);
      if (!res.success) return;
      const found = res.answers.find((a) => a.lessonId === lesson.id);
      if (found) {
        const merged: VideoStudentProgress = {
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
        };
        setProgress(merged);
        Object.keys(merged.answeredQuestions).forEach((k) => triggeredKeysRef.current.add(k));
      }
      const corr = res.corrections.find((c) => c.lessonTitle.trim() === lesson.title.trim());
      setCorrection(corr || null);
    } finally {
      setLoadingProgress(false);
    }
  }, [adminToken, lesson.id, lesson.retryCount, lesson.title, lesson.topic, subscriberToken]);

  // Reset state when switching lesson
  useEffect(() => {
    triggeredKeysRef.current.clear();
    setActiveQuestion(null);
    setMaxWatchedTime(0);
    maxWatchedRef.current = 0;
    setCurrentTime(0);
    setDuration(0);
    setIsPlaying(false);
    setUseDriveEmbedFallback(false);
    setRetryImageReplaced(false);
    setRetryAudioReplaced(false);
    setCapturedImageData(null);
    setRecordedAudioBlob(null);
    setRecordedAudioUrl(null);
    setPronunciationResult(null);
    setLiveTranscript('');
    setStatusNotice(null);
    setImageFeedback(null);
    setAudioFeedback(null);
    setLoadingProgress(Boolean(subscriberToken || adminToken));
    setActiveTab(isStandaloneImage ? 'image' : isStandaloneAudio ? 'audio' : 'study');
    setProgress({
      lessonId: lesson.id,
      topic: lesson.topic,
      title: lesson.title,
      completed: '',
      videoScore: 0,
      explainAudioScore: 0,
      answeredQuestions: {},
      retryResetCount: lesson.retryCount,
    });
    void loadProgress().catch(() => {});
  }, [
    adminToken,
    isStandaloneAudio,
    isStandaloneImage,
    lesson.id,
    lesson.retryCount,
    lesson.title,
    lesson.topic,
    loadProgress,
    subscriberToken,
  ]);

  // Track fullscreen & mobile/tablet orientation changes (matching spoke-2, video mode only)
  useEffect(() => {
    if (!isFullVideoMode) return;
    const checkLandscape = () => {
      const landscape = isTouchLandscapeViewport();
      setIsMobileLandscape(landscape);
      if (landscape && !prevMobileLandscapeRef.current) {
        setLandscapeDismissed(false);
        if (
          !activeQuestionRef.current &&
          !document.fullscreenElement &&
          stageWrapperRef.current?.requestFullscreen
        ) {
          stageWrapperRef.current.requestFullscreen().catch(() => {});
        }
        window.scrollTo?.(0, 1);
      } else if (!landscape && prevMobileLandscapeRef.current) {
        setLandscapeDismissed(false);
        if (isMobileOrTabletDevice() && document.fullscreenElement) {
          document.exitFullscreen().catch(() => {});
        }
      }
      prevMobileLandscapeRef.current = landscape;
    };
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    checkLandscape();
    window.addEventListener('resize', checkLandscape);
    window.addEventListener('orientationchange', checkLandscape);
    document.addEventListener('fullscreenchange', onFsChange);
    return () => {
      window.removeEventListener('resize', checkLandscape);
      window.removeEventListener('orientationchange', checkLandscape);
      document.removeEventListener('fullscreenchange', onFsChange);
    };
  }, [isFullVideoMode]);

  const stopCamera = useCallback(() => {
    if (cameraStreamRef.current) {
      cameraStreamRef.current.getTracks().forEach((tr) => tr.stop());
      cameraStreamRef.current = null;
    }
    setIsCameraOpen(false);
  }, []);

  const stopSpeechRecognizer = useCallback(() => {
    if (speechRecRef.current) {
      try {
        speechRecRef.current.onresult = null;
        speechRecRef.current.onerror = null;
        speechRecRef.current.onend = null;
        speechRecRef.current.stop();
      } catch {
        // ignore
      }
      speechRecRef.current = null;
    }
  }, []);

  // Cleanup camera, recorder, speech recognizer, and object URLs on unmount
  useEffect(() => {
    return () => {
      stopCamera();
      stopSpeechRecognizer();
      if (isMobileOrTabletDevice()) tryUnlockOrientation();
      if (recordTimerRef.current) window.clearInterval(recordTimerRef.current);
      mediaRecorderRef.current?.stream?.getTracks?.().forEach((t) => t.stop());
      if (questionAudioRef.current) {
        questionAudioRef.current.pause();
        questionAudioRef.current = null;
      }
    };
  }, [stopCamera, stopSpeechRecognizer]);

  useEffect(() => {
    return () => {
      if (recordedAudioUrl) URL.revokeObjectURL(recordedAudioUrl);
    };
  }, [recordedAudioUrl]);

  // Stop camera when leaving image tab
  useEffect(() => {
    if (activeTab !== 'image') stopCamera();
  }, [activeTab, stopCamera]);

  const computeScores = useCallback(
    (answered: Record<string, VideoAnsweredQuestionEntry>) => {
      const calc = (list: VideoTimestampQuestion[], type: 'video' | 'audio') => {
        if (list.length === 0) return 0;
        let correct = 0;
        list.forEach((q, idx) => {
          const entry = getAnsweredEntry(answered, type, q, idx);
          if (entry?.isCorrect) correct++;
        });
        return Math.round((correct / list.length) * 100);
      };
      return {
        videoScore: calc(lesson.questions, 'video'),
        explainAudioScore: calc(lesson.audioQuestions, 'audio'),
      };
    },
    [lesson.audioQuestions, lesson.questions]
  );

  const showSeekWarning = useCallback((msg: string) => {
    setSeekNotice(msg);
    window.setTimeout(() => setSeekNotice((prev) => (prev === msg ? null : prev)), 2800);
  }, []);

  const checkTimestampTriggers = useCallback(
    (sec: number, type: 'video' | 'audio') => {
      if (activeQuestionRef.current) return;
      const list = type === 'video' ? lesson.questions : lesson.audioQuestions;
      const answered = progressRef.current.answeredQuestions;

      for (let i = 0; i < list.length; i++) {
        const q = list[i];
        const key = `${type}:${q.id}`;
        const legacyKey = `${type === 'audio' ? 'aq' : 'vq'}_${i}`;
        if (
          triggeredKeysRef.current.has(key) ||
          triggeredKeysRef.current.has(legacyKey) ||
          getAnsweredEntry(answered, type, q, i)
        ) {
          continue;
        }
        if (sec >= Number(q.time || 0)) {
          triggeredKeysRef.current.add(key);
          if (type === 'video') {
            ytPlayerRef.current?.pauseVideo?.();
            htmlVideoRef.current?.pause();
          } else {
            explainAudioRef.current?.pause();
          }
          setIsPlaying(false);
          const wasFsOrLandscape =
            Boolean(document.fullscreenElement) ||
            isTouchLandscapeViewport() ||
            (isMobileLandscape && !landscapeDismissed);
          restoreLandscapeAfterQuestionRef.current = wasFsOrLandscape;
          if (document.fullscreenElement) {
            document.exitFullscreen().catch(() => {});
          }
          if (isMobileOrTabletDevice()) {
            tryLockOrientation('portrait');
          }
          setSelectedOption('');
          setTextAnswer('');
          setSubmittedModalState(null);
          setActiveQuestion({ question: q, type, key, index: i });
          break;
        }
      }
    },
    [isMobileLandscape, landscapeDismissed, lesson.audioQuestions, lesson.questions]
  );

  const checkTriggersRef = useRef(checkTimestampTriggers);
  useEffect(() => {
    checkTriggersRef.current = checkTimestampTriggers;
  }, [checkTimestampTriggers]);

  // Mount YouTube IFrame API player once per youtubeId with controls disabled (full video mode only)
  useEffect(() => {
    if (!isFullVideoMode || !youtubeId || useDriveEmbedFallback) {
      if (ytPlayerRef.current) {
        try {
          ytPlayerRef.current.destroy();
        } catch {
          // ignore
        }
        ytPlayerRef.current = null;
      }
      return;
    }

    let cancelled = false;
    let pollId: number | null = null;

    void loadYouTubeIframeApi().then(() => {
      if (cancelled || !ytHostRef.current || !window.YT?.Player) return;
      ytHostRef.current.innerHTML = '';
      const targetDiv = document.createElement('div');
      ytHostRef.current.appendChild(targetDiv);

      ytPlayerRef.current = new window.YT.Player(targetDiv, {
        videoId: youtubeId,
        width: '100%',
        height: '100%',
        playerVars: {
          controls: 0,
          disablekb: 1,
          fs: 0,
          rel: 0,
          modestbranding: 1,
          playsinline: 1,
          iv_load_policy: 3,
          enablejsapi: 1,
          ...(effectiveLang !== 'ar' && !rawLesson.translations?.[effectiveLang]?.videoUrl?.trim()
            ? { cc_lang_pref: effectiveLang, hl: effectiveLang, cc_load_policy: 1 }
            : {}),
        },
        events: {
          onReady: (ev) => {
            if (cancelled) return;
            const dur = Number(ev.target.getDuration?.() || 0);
            if (dur > 0) setDuration(dur);
            try {
              ev.target.setVolume(isMuted ? 0 : volume);
            } catch {
              // ignore
            }
          },
          onStateChange: (ev) => {
            if (cancelled) return;
            const YTState = window.YT?.PlayerState;
            if (YTState && ev.data === YTState.PLAYING) {
              setIsPlaying(true);
              const dur = Number(ev.target.getDuration?.() || 0);
              if (dur > 0) setDuration(dur);
            } else if (YTState && (ev.data === YTState.PAUSED || ev.data === YTState.ENDED)) {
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

        if (isSeekLockedRef.current && t > maxWatchedRef.current + 2.5) {
          p.seekTo(maxWatchedRef.current, true);
          showSeekWarning('لا يمكن تقديم الفيديو في المشاهدة الأولى قبل الإجابة على الأسئلة الزمنية.');
          return;
        }
        setCurrentTime(t);
        if (t > maxWatchedRef.current) {
          maxWatchedRef.current = t;
          setMaxWatchedTime(t);
        }
        checkTriggersRef.current(t, 'video');
      }, 350);
    });

    return () => {
      cancelled = true;
      if (pollId) window.clearInterval(pollId);
      try {
        ytPlayerRef.current?.destroy?.();
      } catch {
        // ignore
      }
      ytPlayerRef.current = null;
    };
  }, [isFullVideoMode, youtubeId, useDriveEmbedFallback, effectiveLang]); // eslint-disable-line react-hooks/exhaustive-deps

  // Custom player controls
  const playVideo = () => {
    if (youtubeId && ytPlayerRef.current) {
      ytPlayerRef.current.playVideo();
      setIsPlaying(true);
    } else if (htmlVideoRef.current) {
      htmlVideoRef.current.play().catch(() => {});
      setIsPlaying(true);
    }
  };

  const pauseVideo = () => {
    if (youtubeId && ytPlayerRef.current) {
      ytPlayerRef.current.pauseVideo();
      setIsPlaying(false);
    } else if (htmlVideoRef.current) {
      htmlVideoRef.current.pause();
      setIsPlaying(false);
    }
  };

  const togglePlayPause = () => {
    if (isPlaying) pauseVideo();
    else playVideo();
  };

  const seekVideoTo = (targetSec: number) => {
    const clamped = Math.max(0, Math.min(duration || targetSec, targetSec));
    if (isSeekLocked && clamped > maxWatchedRef.current + 0.5) {
      showSeekWarning('لا يمكن تقديم الفيديو في المشاهدة الأولى قبل الإجابة على الأسئلة الزمنية.');
      return;
    }
    if (youtubeId && ytPlayerRef.current) {
      ytPlayerRef.current.seekTo(clamped, true);
    } else if (htmlVideoRef.current) {
      htmlVideoRef.current.currentTime = clamped;
    }
    setCurrentTime(clamped);
  };

  const handleVolumeChange = (val: number) => {
    setVolume(val);
    setIsMuted(val === 0);
    if (youtubeId && ytPlayerRef.current) {
      try {
        ytPlayerRef.current.setVolume(val);
        if (val === 0) ytPlayerRef.current.mute();
        else ytPlayerRef.current.unMute();
      } catch {
        // ignore
      }
    } else if (htmlVideoRef.current) {
      htmlVideoRef.current.volume = val / 100;
      htmlVideoRef.current.muted = val === 0;
    }
  };

  const toggleMute = () => {
    const nextMuted = !isMuted;
    setIsMuted(nextMuted);
    if (youtubeId && ytPlayerRef.current) {
      try {
        if (nextMuted) ytPlayerRef.current.mute();
        else ytPlayerRef.current.unMute();
      } catch {
        // ignore
      }
    } else if (htmlVideoRef.current) {
      htmlVideoRef.current.muted = nextMuted;
    }
  };

  const toggleFullscreen = () => {
    if (!stageWrapperRef.current) return;
    const currentlyExpanded =
      isFullscreen || (isMobileLandscape && !landscapeDismissed);
    if (!currentlyExpanded) {
      setLandscapeDismissed(false);
      setIsFullscreen(true);
      stageWrapperRef.current.requestFullscreen?.().catch(() => {
        // CSS expanded stage remains active on iOS Safari / iframes
      });
      if (isMobileOrTabletDevice()) {
        tryLockOrientation('landscape');
      }
    } else {
      if (isMobileLandscape) {
        setLandscapeDismissed(true);
      }
      setIsFullscreen(false);
      if (document.fullscreenElement) {
        document.exitFullscreen?.().catch(() => {});
      }
      if (isMobileOrTabletDevice()) {
        tryUnlockOrientation();
      }
    }
  };

  // Timestamp Question Modal actions
  const handleCloseQuestionModal = () => {
    const qType = activeQuestion?.type;
    if (questionAudioRef.current) {
      questionAudioRef.current.pause();
      questionAudioRef.current = null;
      setPlayingQuestionAudio(false);
    }
    setActiveQuestion(null);
    setSubmittedModalState(null);

    const shouldRestore = restoreLandscapeAfterQuestionRef.current;
    restoreLandscapeAfterQuestionRef.current = false;
    if (isMobileOrTabletDevice()) {
      if (shouldRestore) {
        setLandscapeDismissed(false);
        tryLockOrientation('landscape');
        stageWrapperRef.current?.requestFullscreen?.().catch(() => {});
      } else {
        tryUnlockOrientation();
      }
    } else if (shouldRestore) {
      setIsFullscreen(true);
      stageWrapperRef.current?.requestFullscreen?.().catch(() => {});
    }

    if (qType === 'video') {
      playVideo();
    } else if (qType === 'audio') {
      explainAudioRef.current?.play().catch(() => {});
    }
  };

  const handleRewatchBeforeQuestion = () => {
    if (!activeQuestion) return;
    const { type, key, question } = activeQuestion;
    triggeredKeysRef.current.delete(key);
    const backTo = Math.max(0, Number(question.time || 0) - 10);
    setActiveQuestion(null);
    setSubmittedModalState(null);
    if (type === 'video') {
      seekVideoTo(backTo);
      playVideo();
    } else if (explainAudioRef.current) {
      explainAudioRef.current.currentTime = backTo;
      explainAudioRef.current.play().catch(() => {});
    }
  };

  const handleSubmitQuestionAnswer = async () => {
    if (!activeQuestion) return;
    const q = activeQuestion.question;
    const hasOptions = Array.isArray(q.options) && q.options.length > 0;
    const chosen = (hasOptions ? selectedOption : textAnswer).trim();
    if (!chosen) return;

    const isCorrect = q.correctAnswer
      ? chosen === q.correctAnswer.trim()
      : null;

    const entry: VideoAnsweredQuestionEntry = {
      questionKey: activeQuestion.key,
      question: q.question,
      selectedAnswer: chosen,
      isCorrect,
      type: activeQuestion.type,
      answeredAt: new Date().toISOString(),
    };

    const nextAnswered = { ...progress.answeredQuestions, [entry.questionKey]: entry };
    const scores = computeScores(nextAnswered);
    const nextProgress: VideoStudentProgress = {
      ...progress,
      ...scores,
      answeredQuestions: nextAnswered,
    };
    setProgress(nextProgress);
    setSubmittedModalState({ answer: chosen, isCorrect });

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
  };

  const handleToggleQuestionAudio = () => {
    if (!activeQuestion?.question.audio) return;
    const src = resolveAudioUrl(activeQuestion.question.audio);
    if (!src) return;
    if (questionAudioRef.current) {
      questionAudioRef.current.pause();
      questionAudioRef.current = null;
      if (playingQuestionAudio) {
        setPlayingQuestionAudio(false);
        return;
      }
    }
    const audio = new Audio(src);
    questionAudioRef.current = audio;
    audio.onended = () => setPlayingQuestionAudio(false);
    audio.onerror = () => setPlayingQuestionAudio(false);
    audio.play().then(() => setPlayingQuestionAudio(true)).catch(() => setPlayingQuestionAudio(false));
  };

  // Live Camera Capture for Image Homework
  const startCamera = async (facing: 'environment' | 'user' = cameraFacing) => {
    stopCamera();
    setImageFeedback(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setImageFeedback({
        ok: false,
        text: 'المتصفح لا يدعم التصوير المباشر بالكاميرا. يمكنك رفع الصورة من جهازك بدلاً من ذلك.',
      });
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: facing },
        audio: false,
      });
      cameraStreamRef.current = stream;
      setIsCameraOpen(true);
      window.setTimeout(() => {
        if (cameraVideoRef.current) {
          cameraVideoRef.current.srcObject = stream;
          cameraVideoRef.current.play().catch(() => {});
        }
      }, 60);
    } catch {
      setImageFeedback({
        ok: false,
        text: 'تعذر تشغيل الكاميرا. يرجى السماح بصلاحية الكاميرا أو اختيار صورة من الجهاز.',
      });
    }
  };

  const captureCameraSnapshot = () => {
    const videoEl = cameraVideoRef.current;
    if (!videoEl) return;
    const w = videoEl.videoWidth || 1280;
    const h = videoEl.videoHeight || 720;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(videoEl, 0, 0, w, h);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.88);
    setCapturedImageData(dataUrl);
    setCapturedImageMime('image/jpeg');
    setImageFeedback(null);
    stopCamera();
  };

  const handleImageFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setCapturedImageData(reader.result);
        setCapturedImageMime(file.type || 'image/jpeg');
        setImageFeedback(null);
      }
    };
    reader.readAsDataURL(file);
  };

  const persistProgressSnapshot = async (patch: Partial<VideoStudentProgress>) => {
    if (!subscriberToken) return;
    const merged: VideoStudentProgress = { ...progressRef.current, ...patch };
    const allReqDone =
      (merged.completed === 'تم' || allVideoQsAnswered) &&
      (!showImageTab || Boolean(merged.imageLink)) &&
      (!showAudioTab || Boolean(merged.recordingLink));
    const nextCompleted: 'تم' | 'فيديو_تم' | 'إعادة' = allReqDone
      ? 'تم'
      : merged.completed === 'إعادة'
        ? 'إعادة'
        : 'فيديو_تم';
    const res = await completeVideoLesson(subscriberToken, {
      lessonId: lesson.id,
      topic: lesson.topic,
      title: lesson.title,
      completed: nextCompleted,
      videoScore: merged.videoScore,
      explainAudioScore: merged.explainAudioScore,
      answeredQuestions: merged.answeredQuestions,
      retryResetCount: merged.retryResetCount,
      imageLink: merged.imageLink,
      recordingLink: merged.recordingLink,
      notifyEvent: 'none',
    });
    if (res.success) {
      setProgress((prev) => ({ ...prev, ...patch, completed: nextCompleted }));
    }
  };

  const handleUploadImageHomework = async () => {
    if (!capturedImageData) return;
    if (!subscriberToken) {
      setImageFeedback({
        ok: false,
        text: 'وضع المعاينة: سجّل دخولك كمشترك لرفع صورة الواجب وحفظها في حسابك.',
      });
      return;
    }
    setUploadingImage(true);
    setImageFeedback(null);
    try {
      const resBlob = await fetch(capturedImageData).then((r) => r.blob());
      const ext = capturedImageMime.includes('png') ? 'png' : 'jpg';
      const res = await uploadVideoHomework(
        subscriberToken,
        resBlob,
        buildHomeworkFileName('image', subscriber, lesson, ext),
        capturedImageMime,
        { lessonTitle: lesson.title, topic: lesson.topic }
      );
      if (res.success && res.url) {
        if (isRetryUnlocked) setRetryImageReplaced(true);
        setProgress((prev) => ({ ...prev, imageLink: res.url }));
        setCapturedImageData(null);
        await persistProgressSnapshot({ imageLink: res.url });
        setImageFeedback({
          ok: true,
          text: 'تم رفع صورة الواجب وحفظها بنجاح! (تم قفل الإرسال)',
        });
      } else {
        setImageFeedback({ ok: false, text: res.error || 'تعذر رفع صورة الواجب.' });
      }
    } catch {
      setImageFeedback({ ok: false, text: 'تعذر تجهيز صورة الواجب للرفع.' });
    } finally {
      setUploadingImage(false);
    }
  };

  // Audio Recording + Server-side Gemini / Groq Whisper Pronunciation Verification
  const runPronunciationVerification = async (blob: Blob, targetText: string) => {
    const cleanTarget = targetText.trim();
    if (!cleanTarget) return;
    setIsVerifyingPronunciation(true);
    try {
      // Quick client-side silence check to avoid wasting API quota on silent clips
      const pulse = await detectSpeechPulseAnalysis(blob).catch(() => ({
        pulses: 1,
        totalDuration: 1,
        speechDuration: 0.8,
      }));
      if (pulse.speechDuration < 0.08 && pulse.pulses === 0) {
        setPronunciationResult({
          status: 'warn',
          spoken: '',
          score: 0,
          noSpeech: true,
        });
        return;
      }

      if (!subscriberToken && !adminToken) {
        setPronunciationResult({
          status: 'unsupported',
          spoken: '',
          score: 0,
        });
        setAudioFeedback({
          ok: false,
          text: 'سجّل دخولك كمشترك لتفعيل التحقق الصوتي عبر الخادم.',
        });
        return;
      }

      const serverRes = await evaluateAudioOnServer({
        blob,
        targetWord: cleanTarget,
        feature: 'pronunciation',
        subscriberToken,
        adminToken,
      });

      if (!serverRes.success || !serverRes.evaluation) {
        setPronunciationResult({
          status: 'unsupported',
          spoken: '',
          score: 0,
        });
        setAudioFeedback({
          ok: false,
          text: serverRes.error || 'تعذر التحقق الصوتي حالياً — يمكنك إرسال التسجيل للمعلم للمراجعة.',
        });
        return;
      }

      const spoken = String(serverRes.transcript || '').trim();
      if (!spoken) {
        setPronunciationResult({
          status: 'warn',
          spoken: '',
          score: 0,
          noSpeech: true,
        });
        return;
      }

      setPronunciationResult({
        status: serverRes.evaluation.isMatch ? 'pass' : 'warn',
        spoken,
        score: serverRes.evaluation.score,
      });
    } catch {
      setPronunciationResult({
        status: 'unsupported',
        spoken: '',
        score: 0,
      });
      setAudioFeedback({
        ok: false,
        text: 'حدث خطأ أثناء الاتصال بخادم التحقق الصوتي — يمكنك إرسال التسجيل للمعلم للمراجعة.',
      });
    } finally {
      setIsVerifyingPronunciation(false);
    }
  };

  const stopRecording = () => {
    if (recordTimerRef.current) {
      window.clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      if (isAudioVerifyMode) {
        setIsVerifyingPronunciation(true);
      }
      window.setTimeout(() => {
        stopSpeechRecognizer();
        try {
          if (recorder.state !== 'inactive') recorder.stop();
        } catch {
          if (isAudioVerifyMode) setIsVerifyingPronunciation(false);
        }
      }, 350);
    } else {
      stopSpeechRecognizer();
      if (isAudioVerifyMode) setIsVerifyingPronunciation(false);
    }
    setIsRecording(false);
  };

  const startRecording = async () => {
    if (isVerifyingPronunciation) return;
    setAudioFeedback(null);
    setPronunciationResult(null);
    setLiveTranscript('');
    finalTranscriptRef.current = '';
    interimTranscriptRef.current = '';

    if (!navigator.mediaDevices?.getUserMedia) {
      setAudioFeedback({
        ok: false,
        text: 'المتصفح لا يدعم تسجيل الصوت. يرجى استخدام متصفح حديث.',
      });
      return;
    }

    const targetForVerify = lesson.audioHomeworkTarget?.trim() || '';

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const preferredMime = getSupportedAudioMimeType();
      let recorder: MediaRecorder;
      try {
        recorder = preferredMime
          ? new MediaRecorder(stream, { mimeType: preferredMime })
          : new MediaRecorder(stream);
      } catch {
        recorder = new MediaRecorder(stream);
      }

      mediaRecorderRef.current = recorder;
      audioChunksRef.current = [];
      setRecordElapsed(0);
      setRecordedAudioBlob(null);
      if (recordedAudioUrl) {
        URL.revokeObjectURL(recordedAudioUrl);
        setRecordedAudioUrl(null);
      }

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };

      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const mime = recorder.mimeType || preferredMime || 'audio/webm';
        const blob = new Blob(audioChunksRef.current, { type: mime });
        audioChunksRef.current = [];
        setRecordedAudioBlob(blob);
        setRecordedAudioUrl(URL.createObjectURL(blob));

        if (isAudioVerifyMode && targetForVerify) {
          void runPronunciationVerification(blob, targetForVerify);
        }
      };

      recorder.start(200);
      setIsRecording(true);
      const maxSec = lesson.maxRecordingTime || 60;
      recordTimerRef.current = window.setInterval(() => {
        setRecordElapsed((prev) => {
          const next = prev + 1;
          if (maxSec > 0 && next >= maxSec) {
            stopRecording();
          }
          return next;
        });
      }, 1000);
    } catch {
      setAudioFeedback({
        ok: false,
        text: 'تعذر الوصول إلى الميكروفون. يرجى تفعيل صلاحية الميكروفون في المتصفح.',
      });
    }
  };

  const handleAudioFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setPronunciationResult(null);
    setIsVerifyingPronunciation(false);
    setAudioFeedback(null);
    if (recordedAudioUrl) URL.revokeObjectURL(recordedAudioUrl);
    setRecordedAudioBlob(file);
    setRecordedAudioUrl(URL.createObjectURL(file));
  };

  const handleUploadAudioHomework = async () => {
    if (!recordedAudioBlob) return;
    if (!subscriberToken) {
      setAudioFeedback({
        ok: false,
        text: 'وضع المعاينة: سجّل دخولك كمشترك لإرسال التسجيل الصوتي وحفظه في حسابك.',
      });
      return;
    }
    setUploadingAudio(true);
    setAudioFeedback(null);
    try {
      const ext = recordedAudioBlob.type.includes('mp4') ? 'm4a' : 'webm';
      const res = await uploadVideoHomework(
        subscriberToken,
        recordedAudioBlob,
        buildHomeworkFileName('audio', subscriber, lesson, ext),
        recordedAudioBlob.type || 'audio/webm',
        { lessonTitle: lesson.title, topic: lesson.topic }
      );
      if (res.success && res.url) {
        if (isRetryUnlocked) setRetryAudioReplaced(true);
        setProgress((prev) => ({ ...prev, recordingLink: res.url }));
        setRecordedAudioBlob(null);
        setRecordedAudioUrl(null);
        setPronunciationResult(null);
        setLiveTranscript('');
        await persistProgressSnapshot({ recordingLink: res.url });
        setAudioFeedback({
          ok: true,
          text: 'تم رفع التسجيل الصوتي وحفظه بنجاح! (تم قفل الإرسال)',
        });
      } else {
        setAudioFeedback({ ok: false, text: res.error || 'تعذر رفع التسجيل الصوتي.' });
      }
    } finally {
      setUploadingAudio(false);
    }
  };

  const handleFinishLesson = async () => {
    if (!subscriberToken) {
      setStatusNotice({ ok: false, text: 'وضع المعاينة: سجّل دخولك كمشترك لحفظ الإجابات.' });
      return;
    }
    setCompleting(true);
    setStatusNotice(null);
    try {
      const nextCompleted: 'تم' | 'فيديو_تم' =
        (!showImageTab || imageDone) && (!showAudioTab || audioDone) ? 'تم' : 'فيديو_تم';
      const res = await completeVideoLesson(subscriberToken, {
        lessonId: lesson.id,
        topic: lesson.topic,
        title: lesson.title,
        completed: nextCompleted,
        videoScore: progress.videoScore,
        explainAudioScore: progress.explainAudioScore,
        answeredQuestions: progress.answeredQuestions,
        retryResetCount: progress.retryResetCount,
        imageLink: progress.imageLink,
        recordingLink: progress.recordingLink,
        notifyEvent: 'video_completed',
      });
      if (res.success) {
        setProgress((p) => ({ ...p, completed: nextCompleted }));
        setStatusNotice({
          ok: true,
          text:
            nextCompleted === 'تم'
              ? 'تم توثيق إكمال جميع أجزاء الدرس وحفظها بنجاح!'
              : 'تم تسجيل إجابات الفيديو بنجاح! يمكنك إكمال الواجبات المتبقية من التبويبات.',
        });
      } else {
        setStatusNotice({ ok: false, text: res.error || 'تعذر حفظ إكمال الدرس.' });
      }
    } finally {
      setCompleting(false);
    }
  };

  const progressPct = duration > 0 ? Math.min(100, Math.max(0, (currentTime / duration) * 100)) : 0;
  const isImageLocked = Boolean(progress.imageLink) && (!isRetryUnlocked || retryImageReplaced);
  const isAudioLocked = Boolean(progress.recordingLink) && (!isRetryUnlocked || retryAudioReplaced);
  const canSubmitAudio =
    !isAudioVerifyMode || (!isVerifyingPronunciation && pronunciationResult !== null);
  const isExpandedStage =
    isFullscreen || (isMobileLandscape && !landscapeDismissed && !activeQuestion);

  return (
    <div dir={isRtlUi ? 'rtl' : 'ltr'} className="p-3 sm:p-5 space-y-4">
      {/* Top Action Bar (full interactive video mode only) */}
      {isFullVideoMode && (
      <div className="flex flex-wrap items-center justify-between gap-2.5 p-3 bg-white rounded-2xl border border-slate-200 shadow-xs">
        <div className="flex flex-col min-w-0 pr-1">
          {lesson.topic && (
            <span className="text-[11px] font-bold text-indigo-600 truncate">{lesson.topic}</span>
          )}
          <h3 className="text-sm font-extrabold text-slate-900 truncate max-w-md">
            {lesson.title}
          </h3>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowCorrections((v) => !v)}
            className="flex items-center gap-1.5 px-3 py-2 bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 rounded-xl text-xs font-extrabold cursor-pointer whitespace-nowrap"
          >
            <Award className="w-3.5 h-3.5 text-amber-600" />
            <span>{vt('teacher_correction_btn', 'تصحيح المعلم')}</span>
          </button>

          {(subscriberToken || adminToken) && (
            <button
              type="button"
              disabled={refreshingSync}
              onClick={async () => {
                setRefreshingSync(true);
                try {
                  await loadProgress();
                } finally {
                  setRefreshingSync(false);
                }
              }}
              className="flex items-center gap-1.5 px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 rounded-xl text-xs font-bold cursor-pointer whitespace-nowrap"
              title={vt('refresh_btn', 'تحديث')}
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${refreshingSync ? 'animate-spin text-indigo-600' : ''}`}
              />
              <span className="hidden sm:inline">{vt('refresh_btn', 'تحديث')}</span>
            </button>
          )}

          {totalQsCount > 0 && (
            <div className="px-3 py-2 bg-slate-100 border border-slate-200 rounded-xl text-xs font-extrabold text-slate-800 whitespace-nowrap font-mono">
              {vt('questions_score_label', 'الأسئلة')}: {answeredCount}/{totalQsCount} • {progress.videoScore}%
            </div>
          )}
        </div>
      </div>
      )}

      {!subscriber && (
        <div className="px-3.5 py-2.5 rounded-2xl bg-amber-50 border border-amber-200 text-xs font-semibold text-amber-900">
          {vt('preview_notice')}
        </div>
      )}

      {statusNotice && (
        <div
          className={`px-3.5 py-2.5 rounded-2xl border text-xs font-bold flex items-center gap-2 ${
            statusNotice.ok
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          {statusNotice.ok ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
          ) : (
            <XCircle className="w-4 h-4 shrink-0 text-rose-600" />
          )}
          <span>{statusNotice.text}</span>
        </div>
      )}

      {/* Teacher Correction Drawer (full mode only) */}
      {isFullVideoMode && showCorrections && (
        <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-extrabold text-slate-900 flex items-center gap-1.5">
              <Award className="w-4 h-4 text-amber-600" />
              <span>{vt('teacher_correction_heading', 'تصحيح المعلم لهذا الدرس')}</span>
            </h4>
            <button
              type="button"
              onClick={() => setShowCorrections(false)}
              className="p-1 text-slate-600 hover:text-slate-900 cursor-pointer"
              aria-label="إغلاق التصحيح"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          {!correction ? (
            <p className="text-xs font-medium text-slate-600">
              لم يصدر تصحيح من المعلم لهذا الدرس بعد.
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-white border border-amber-200 space-y-2">
                <div className="font-extrabold text-slate-900">تصحيح الصورة</div>
                <div className="text-slate-700">
                  الحالة: <strong>{correction.imageStatus || '—'}</strong> · الدرجة:{' '}
                  <strong>{correction.imageScore || '—'}</strong>
                </div>
                {correction.imageNotes && (
                  <p className="text-slate-600 leading-relaxed">{correction.imageNotes}</p>
                )}
                {correction.correctedImage && (
                  <div className="space-y-1.5">
                    <ResilientImage
                      src={correction.correctedImage}
                      alt="الصورة المصححة"
                      onClick={() =>
                        setZoomedImg(
                          resolveImageUrl(correction.correctedImage) || correction.correctedImage || null
                        )
                      }
                      className="w-full max-h-40 object-contain rounded-lg border border-slate-200 bg-slate-50 cursor-zoom-in"
                    />
                    <a
                      href={correction.correctedImage}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-indigo-700 font-bold underline"
                    >
                      <span>فتح الصورة المصححة</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                )}
              </div>

              <div className="p-3 rounded-xl bg-white border border-amber-200 space-y-2">
                <div className="font-extrabold text-slate-900">تصحيح التسجيل الصوتي</div>
                <div className="text-slate-700">
                  الحالة: <strong>{correction.audioStatus || '—'}</strong> · الدرجة:{' '}
                  <strong>{correction.audioScore || '—'}</strong>
                </div>
                {correction.audioNotes && (
                  <p className="text-slate-600 leading-relaxed">{correction.audioNotes}</p>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Main Video Stage with Transparent Shield + Custom Controls (full mode only) */}
      {isFullVideoMode && (
      <div
        ref={stageWrapperRef}
        className={
          isExpandedStage
            ? 'fixed inset-0 z-[100] w-screen h-[100dvh] bg-black flex flex-col overflow-hidden rounded-none border-0'
            : 'bg-slate-950 rounded-3xl overflow-hidden border border-slate-800 shadow-xl flex flex-col'
        }
      >
        <div
          className={
            isExpandedStage
              ? 'relative flex-1 min-h-0 w-full bg-black flex items-center justify-center overflow-hidden'
              : 'relative w-full aspect-video bg-black flex items-center justify-center overflow-hidden'
          }
          onContextMenu={(e) => e.preventDefault()}
        >
          {youtubeId && !useDriveEmbedFallback ? (
            <>
              <div
                ref={ytHostRef}
                className="w-full h-full [&>div]:w-full [&>div]:h-full [&_iframe]:w-full [&_iframe]:h-full pointer-events-none select-none"
              />
              {/* Transparent Protective Shield blocking direct touch/clicks on YouTube */}
              <button
                type="button"
                onClick={togglePlayPause}
                onContextMenu={(e) => e.preventDefault()}
                aria-label={isPlaying ? 'إيقاف مؤقت' : 'تشغيل الفيديو'}
                className="absolute inset-0 z-10 w-full h-full bg-transparent flex items-center justify-center cursor-pointer group select-none touch-manipulation"
              >
                {!isPlaying && (
                  <span className="w-16 h-16 rounded-full bg-indigo-600/90 text-white flex items-center justify-center shadow-2xl group-hover:scale-105 transition-transform">
                    <Play className="w-7 h-7 fill-white" />
                  </span>
                )}
              </button>
            </>
          ) : resolvedVideo?.mode === 'video' && resolvedVideo.src && !useDriveEmbedFallback ? (
            <>
              <video
                ref={htmlVideoRef}
                src={resolvedVideo.src}
                crossOrigin={lesson.subtitleUrl?.trim() ? 'anonymous' : undefined}
                playsInline
                onLoadedMetadata={() => {
                  if (htmlVideoRef.current) setDuration(htmlVideoRef.current.duration || 0);
                }}
                onPlay={() => setIsPlaying(true)}
                onPause={() => setIsPlaying(false)}
                onTimeUpdate={(e) => {
                  const t = e.currentTarget.currentTime;
                  if (isSeekLockedRef.current && t > maxWatchedRef.current + 2.5) {
                    e.currentTarget.currentTime = maxWatchedRef.current;
                    showSeekWarning(vt('seek_locked_warning'));
                    return;
                  }
                  setCurrentTime(t);
                  if (t > maxWatchedRef.current) {
                    maxWatchedRef.current = t;
                    setMaxWatchedTime(t);
                  }
                  checkTriggersRef.current(t, 'video');
                }}
                onError={() => {
                  if (driveEmbedUrl) setUseDriveEmbedFallback(true);
                }}
                className="w-full h-full max-w-full max-h-full object-contain pointer-events-none select-none"
              >
                {lesson.subtitleUrl?.trim() && (
                  <track
                    kind="subtitles"
                    src={lesson.subtitleUrl.trim()}
                    srcLang={effectiveLang}
                    label={effectiveLang === 'en' ? 'English' : effectiveLang === 'th' ? 'ไทย' : 'العربية'}
                    default
                  />
                )}
              </video>
              {/* Transparent Protective Shield on HTML5 Video */}
              <button
                type="button"
                onClick={togglePlayPause}
                onContextMenu={(e) => e.preventDefault()}
                aria-label={isPlaying ? 'إيقاف مؤقت' : 'تشغيل الفيديو'}
                className="absolute inset-0 z-10 w-full h-full bg-transparent flex items-center justify-center cursor-pointer group select-none touch-manipulation"
              >
                {!isPlaying && (
                  <span className="w-16 h-16 rounded-full bg-indigo-600/90 text-white flex items-center justify-center shadow-2xl group-hover:scale-105 transition-transform">
                    <Play className="w-7 h-7 fill-white" />
                  </span>
                )}
              </button>
            </>
          ) : (useDriveEmbedFallback && driveEmbedUrl) || resolvedVideo?.mode === 'iframe' ? (
            <iframe
              src={(useDriveEmbedFallback && driveEmbedUrl) || resolvedVideo?.src || ''}
              title={lesson.title}
              allow="autoplay; fullscreen; encrypted-media"
              allowFullScreen
              className="w-full h-full border-0"
            />
          ) : (
            <div className="text-slate-400 text-sm font-bold p-6 text-center">
              لا يوجد رابط فيديو صالح لهذا الدرس حالياً.
            </div>
          )}

          {seekNotice && (
            <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20 px-4 py-2 rounded-xl bg-amber-500 text-slate-950 text-xs font-extrabold shadow-lg flex items-center gap-1.5 max-w-[92%] text-center">
              <Lock className="w-3.5 h-3.5 shrink-0" />
              <span>{seekNotice}</span>
            </div>
          )}
        </div>

        {/* Custom Controls Bar (for YouTube & HTML5 video) */}
        {!useDriveEmbedFallback &&
          (youtubeId || resolvedVideo?.mode === 'video') &&
          (isExpandedStage ? (
            <div className="shrink-0 bg-slate-950/90 text-white px-2.5 py-1.5 flex items-center gap-1.5 border-t border-slate-800/80">
              <button
                type="button"
                onClick={togglePlayPause}
                className="w-7 h-7 rounded-lg bg-indigo-600 hover:bg-indigo-500 flex items-center justify-center transition-colors cursor-pointer shrink-0"
                title={isPlaying ? vt('pause_label', 'إيقاف مؤقت') : vt('play_label', 'تشغيل')}
                aria-label={isPlaying ? vt('pause_label', 'إيقاف مؤقت') : vt('play_label', 'تشغيل')}
              >
                {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 fill-white" />}
              </button>
              <button
                type="button"
                onClick={() => seekVideoTo(currentTime - 10)}
                className="px-1.5 h-7 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] font-bold flex items-center gap-0.5 cursor-pointer shrink-0"
                title={vt('rewind_10s', '-10ث')}
              >
                <RotateCcw className="w-3 h-3" />
                <span>{vt('rewind_10s', '-10ث')}</span>
              </button>
              <span className="text-[10px] font-mono text-slate-300 shrink-0 px-0.5 tabular-nums">
                {formatTime(currentTime)}/{formatTime(duration)}
              </span>
              <div dir="ltr" className="relative flex-1 min-w-[60px] h-5 flex items-center">
                <div className="w-full h-1.5 bg-slate-700 rounded-full overflow-hidden relative">
                  <div
                    className="h-full bg-indigo-500 transition-all duration-150"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
                {duration > 0 &&
                  lesson.questions.map((q, idx) => {
                    const answered = Boolean(
                      getAnsweredEntry(progress.answeredQuestions, 'video', q, idx)
                    );
                    if (!answered) return null;
                    const pct = Math.min(99, Math.max(1, (Number(q.time || 0) / duration) * 100));
                    return (
                      <span
                        key={q.id || idx}
                        style={{ left: `${pct}%` }}
                        className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-2 h-2 rounded-full border border-slate-900 pointer-events-none bg-emerald-400"
                      />
                    );
                  })}
                <input
                  type="range"
                  min={0}
                  max={Math.max(1, Math.floor(duration))}
                  value={Math.floor(currentTime)}
                  onChange={(e) => seekVideoTo(Number(e.target.value))}
                  aria-label="شريط تقدم الفيديو"
                  className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                />
              </div>
              {driveEmbedUrl && !youtubeId && (
                <button
                  type="button"
                  onClick={() => setUseDriveEmbedFallback(true)}
                  className="w-7 h-7 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center cursor-pointer shrink-0"
                  title="مشغل Drive"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={toggleMute}
                className="w-7 h-7 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center justify-center cursor-pointer shrink-0"
                aria-label={isMuted ? 'إلغاء الكتم' : 'كتم الصوت'}
              >
                {isMuted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
              </button>
              <input
                type="range"
                min={0}
                max={100}
                value={isMuted ? 0 : volume}
                onChange={(e) => handleVolumeChange(Number(e.target.value))}
                aria-label="مستوى الصوت"
                className="hidden md:block w-14 accent-indigo-500 cursor-pointer shrink-0"
              />
              <button
                type="button"
                onClick={toggleFullscreen}
                className="w-7 h-7 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center justify-center cursor-pointer shrink-0"
                title="تصغير الشاشة"
                aria-label="تصغير الشاشة"
              >
                <Minimize2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <div className="shrink-0 bg-slate-900/95 text-white px-3.5 sm:px-4 py-2.5 space-y-2 border-t border-slate-800">
              {/* Timeline Scrub + Answered Question Green Dots Only */}
              <div dir="ltr" className="relative h-5 flex items-center">
                <div className="w-full h-2 bg-slate-700 rounded-full overflow-hidden relative">
                  <div
                    className="h-full bg-indigo-500 transition-all duration-150"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
                {duration > 0 &&
                  lesson.questions.map((q, idx) => {
                    const answered = Boolean(
                      getAnsweredEntry(progress.answeredQuestions, 'video', q, idx)
                    );
                    if (!answered) return null;
                    const pct = Math.min(99, Math.max(1, (Number(q.time || 0) / duration) * 100));
                    return (
                      <span
                        key={q.id || idx}
                        style={{ left: `${pct}%` }}
                        className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-2.5 h-2.5 rounded-full border-2 border-slate-900 pointer-events-none bg-emerald-400"
                      />
                    );
                  })}
                <input
                  type="range"
                  min={0}
                  max={Math.max(1, Math.floor(duration))}
                  value={Math.floor(currentTime)}
                  onChange={(e) => seekVideoTo(Number(e.target.value))}
                  aria-label="شريط تقدم الفيديو"
                  className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                />
              </div>

              {/* Control Buttons */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={togglePlayPause}
                    className="w-9 h-9 rounded-xl bg-indigo-600 hover:bg-indigo-500 flex items-center justify-center transition-colors cursor-pointer"
                    title={isPlaying ? 'إيقاف مؤقت' : 'تشغيل'}
                    aria-label={isPlaying ? 'إيقاف مؤقت' : 'تشغيل'}
                  >
                    {isPlaying ? (
                      <Pause className="w-4 h-4" />
                    ) : (
                      <Play className="w-4 h-4 fill-white" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => seekVideoTo(currentTime - 10)}
                    className="px-2.5 h-9 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold flex items-center gap-1 cursor-pointer"
                    title="ترجيع 10 ثوانٍ"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>{vt('rewind_10s', '-10ث')}</span>
                  </button>
                  <span className="text-xs font-mono text-slate-300 px-1 tabular-nums">
                    {formatTime(currentTime)} / {formatTime(duration)}
                  </span>
                  {isSeekLocked && (
                    <span
                      className="hidden sm:inline-flex items-center gap-1 text-[11px] text-amber-300 font-bold"
                      title={vt('seek_locked_warning')}
                    >
                      <Lock className="w-3 h-3" />
                      <span>{vt('seek_locked_badge', 'مقفل للمشاهدة الأولى')}</span>
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  {driveEmbedUrl && !youtubeId && (
                    <button
                      type="button"
                      onClick={() => setUseDriveEmbedFallback(true)}
                      className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] font-bold text-slate-300 flex items-center gap-1 cursor-pointer"
                    >
                      <ExternalLink className="w-3 h-3" />
                      <span>مشغل Drive</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={toggleMute}
                    className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
                    aria-label={isMuted ? 'إلغاء الكتم' : 'كتم الصوت'}
                  >
                    {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                  </button>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={isMuted ? 0 : volume}
                    onChange={(e) => handleVolumeChange(Number(e.target.value))}
                    aria-label="مستوى الصوت"
                    className="hidden sm:block w-16 md:w-20 accent-indigo-500 cursor-pointer"
                  />
                  <button
                    type="button"
                    onClick={toggleFullscreen}
                    className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
                    title="ملء الشاشة"
                    aria-label="ملء الشاشة"
                  >
                    <Maximize2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          ))}
      </div>
      )}

      {/* 3 Companion Tabs Card (exact spoke-2 order; single focused panel in standalone image/audio modes) */}
      <div className="bg-white rounded-3xl border border-slate-200 shadow-xs overflow-hidden">
        {isFullVideoMode && (
        <div
          className={`grid gap-1 p-1.5 bg-slate-100 border-b border-slate-200 ${
            showImageTab && showAudioTab
              ? 'grid-cols-3'
              : showImageTab || showAudioTab
                ? 'grid-cols-2'
                : 'grid-cols-1'
          }`}
        >
          <button
            type="button"
            onClick={() => setActiveTab('study')}
            className={`py-2.5 px-2 rounded-2xl text-xs sm:text-sm font-extrabold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
              activeTab === 'study'
                ? 'bg-white text-indigo-700 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <BookOpen className="w-4 h-4 shrink-0" />
            <span className="truncate">{vt('tab_study', 'الدرس والأسئلة')}</span>
          </button>

          {showImageTab && (
            <button
              type="button"
              onClick={() => setActiveTab('image')}
              className={`py-2.5 px-2 rounded-2xl text-xs sm:text-sm font-extrabold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                activeTab === 'image'
                  ? 'bg-white text-indigo-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <ImageIcon className="w-4 h-4 shrink-0" />
              <span className="truncate">{vt('tab_image', 'واجب الصورة')}</span>
              {progress.imageLink && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />}
            </button>
          )}

          {showAudioTab && (
            <button
              type="button"
              onClick={() => setActiveTab('audio')}
              className={`py-2.5 px-2 rounded-2xl text-xs sm:text-sm font-extrabold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                activeTab === 'audio'
                  ? 'bg-white text-indigo-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Mic className="w-4 h-4 shrink-0" />
              <span className="truncate">{vt('tab_audio', 'الواجب الصوتي')}</span>
              {progress.recordingLink && (
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              )}
            </button>
          )}
        </div>
        )}

        <div className="p-4 sm:p-5 space-y-5">
          {isFullVideoMode && hasAnyProgress && !isFullyCompleted && (
            <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-xs font-bold text-amber-900 flex flex-wrap items-center gap-2">
              <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
              <span>{vt('incomplete_banner', 'هذا الدرس غير مكتمل بعد، المتبقي:')}</span>
              {!videoDone && (
                <span className="px-2 py-0.5 rounded-lg bg-white border border-amber-300 text-amber-900">
                  {vt('pending_video', 'إنهاء الفيديو والأسئلة')}
                </span>
              )}
              {showImageTab && !imageDone && (
                <span className="px-2 py-0.5 rounded-lg bg-white border border-amber-300 text-amber-900">
                  {vt('pending_image', 'لم يُرسل واجب الصورة')}
                </span>
              )}
              {showAudioTab && !audioDone && (
                <span className="px-2 py-0.5 rounded-lg bg-white border border-amber-300 text-amber-900">
                  {vt('pending_audio', 'لم يُرسل الواجب الصوتي')}
                </span>
              )}
            </div>
          )}

          {/* TAB 1: STUDY & QUESTIONS */}
          {activeTab === 'study' && (
            <div className="space-y-5">
              {(lesson.instruction || resolvedExplainAudio) && (
                <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 flex items-start justify-between gap-3">
                  <div className="text-sm text-slate-800 leading-relaxed font-medium flex-1 min-w-0">
                    {lesson.instruction || vt('explain_audio_label', 'استمع إلى شرح المعلم')}
                  </div>
                  {resolvedExplainAudio && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          const el = explainAudioRef.current;
                          if (!el) return;
                          if (!el.paused) {
                            el.pause();
                          } else {
                            void el.play().catch(() => {});
                          }
                        }}
                        className={`shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-extrabold cursor-pointer transition-colors ${
                          isExplainPlaying
                            ? 'bg-indigo-600 text-white border-indigo-600'
                            : 'bg-indigo-50 text-indigo-800 border-indigo-200 hover:bg-indigo-100'
                        }`}
                        aria-label={isExplainPlaying ? 'إيقاف الشرح الصوتي' : 'تشغيل الشرح الصوتي'}
                      >
                        {isExplainPlaying ? (
                          <>
                            <Square className="w-3.5 h-3.5 fill-current" />
                            <span>{vt('stop', 'إيقاف')}</span>
                          </>
                        ) : (
                          <>
                            <Volume2 className="w-3.5 h-3.5" />
                            <span>{vt('listen', 'استماع')}</span>
                          </>
                        )}
                      </button>
                      <audio
                        ref={explainAudioRef}
                        src={resolvedExplainAudio}
                        preload="metadata"
                        onPlay={() => setIsExplainPlaying(true)}
                        onPause={() => setIsExplainPlaying(false)}
                        onEnded={() => setIsExplainPlaying(false)}
                        onTimeUpdate={(e) => checkTriggersRef.current(e.currentTarget.currentTime, 'audio')}
                        className="hidden"
                      />
                    </>
                  )}
                </div>
              )}

              {helperImageUrl && (
                <div className="space-y-2">
                  <div className="text-xs font-extrabold text-slate-600">
                    {vt('helper_image_heading', 'صورة توضيحية للدرس:')}
                  </div>
                  <div className="relative rounded-2xl overflow-hidden border border-slate-200 bg-slate-50 max-w-md">
                    <ResilientImage
                      src={lesson.image || ''}
                      alt={lesson.title}
                      onClick={() => setZoomedImg(helperImageUrl)}
                      className="w-full max-h-60 object-contain cursor-zoom-in mx-auto"
                    />
                    <button
                      type="button"
                      onClick={() => setZoomedImg(helperImageUrl)}
                      className="absolute bottom-2 left-2 p-2 rounded-xl bg-slate-900/75 text-white hover:bg-slate-900 cursor-pointer"
                      aria-label="تكبير الصورة"
                    >
                      <ZoomIn className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              )}

              {!lesson.instruction && !helperImageUrl && !resolvedExplainAudio && (
                <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 text-xs sm:text-sm text-slate-600 font-semibold text-center">
                  شاهد الفيديو بتركيز؛ ستظهر الأسئلة التفاعلية تلقائياً أثناء العرض.
                </div>
              )}

              {/* Completion Footer */}
              <div className="pt-4 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="text-xs text-slate-600 font-semibold flex items-center gap-2">
                  {isFullyCompleted ? (
                    <>
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                      <span className="text-emerald-800 font-extrabold">
                        تم إكمال جميع أجزاء هذا الدرس ({progress.videoScore}%)
                      </span>
                    </>
                  ) : videoDone ? (
                    <>
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                      <span className="text-emerald-800 font-extrabold">
                        تم توثيق إجابات الفيديو ({progress.videoScore}%)
                      </span>
                    </>
                  ) : !allVideoQsAnswered ? (
                    <>
                      <AlertCircle className="w-4 h-4 text-amber-500 shrink-0" />
                      <span>{vt('answer_all_qs_hint', 'أجب عن جميع أسئلة الفيديو الزمنية لتوثيق الدرس')}</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                      <span>{vt('ready_to_finish_hint', 'جاهز لتسجيل إجابات الفيديو وتوثيق الدرس')}</span>
                    </>
                  )}
                </div>

                <button
                  type="button"
                  disabled={completing || (videoDone && isFullyCompleted)}
                  onClick={() => void handleFinishLesson()}
                  className={`px-6 py-3 rounded-2xl text-sm font-extrabold flex items-center justify-center gap-2 shadow-xs transition-all min-h-[44px] ${
                    videoDone && isFullyCompleted
                      ? 'bg-emerald-100 text-emerald-800 border-2 border-emerald-400 cursor-default'
                      : 'bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 text-white cursor-pointer'
                  }`}
                >
                  {completing ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4" />
                  )}
                  <span>
                    {videoDone && isFullyCompleted
                      ? vt('lesson_saved_btn', 'تم تسجيل إجابات الفيديو ✓')
                      : vt('finish_lesson_btn', 'إنهاء وتوثيق الدرس')}
                  </span>
                </button>
              </div>
            </div>
          )}

          {/* TAB 2: IMAGE HOMEWORK WITH LIVE CAMERA */}
          {activeTab === 'image' && showImageTab && (
            <div className="space-y-4">
              <div>
                <h4 className="text-base font-extrabold text-slate-900">
                  {lesson.uploadTitle || vt('image_hw_default_title', 'تسليم واجب الصورة')}
                </h4>
                {!loadingProgress && !isImageLocked && (
                  <p className="text-xs text-slate-500 mt-0.5">
                    {vt('image_hw_hint')}
                  </p>
                )}
              </div>

              {loadingProgress ? (
                <div className="p-6 rounded-2xl bg-slate-50 border border-slate-200 flex items-center justify-center gap-2.5 text-sm font-bold text-slate-600">
                  <Loader2 className="w-5 h-5 animate-spin text-indigo-600 shrink-0" />
                  <span>{vt('checking_submission', 'جارٍ التحقق من حالة التسليم...')}</span>
                </div>
              ) : isImageLocked ? (
                <div className="p-3.5 rounded-2xl bg-emerald-100/80 border border-emerald-300 text-xs sm:text-sm font-extrabold text-emerald-900 flex items-center gap-2">
                  <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0" />
                  <span>{vt('image_hw_submitted')}</span>
                </div>
              ) : (
                <>
                  {isRetryUnlocked && progress.imageLink && (
                    <div className="p-3 rounded-2xl bg-amber-50 border border-amber-200 text-xs font-bold text-amber-900">
                      سبق تسليم صورة لهذا الدرس — يمكنك إرسال صورة جديدة لاستبدالها أو الإبقاء على الحالية.
                    </div>
                  )}

                  {/* Side-by-side Live Camera & Upload Buttons (matching spoke-2) */}
                  <div className={`grid grid-cols-2 gap-3 max-w-sm ${uploadingImage ? 'pointer-events-none opacity-60' : ''}`}>
                    {!isCameraOpen ? (
                      <button
                        type="button"
                        disabled={uploadingImage}
                        onClick={() => void startCamera(cameraFacing)}
                        className="h-16 rounded-2xl bg-indigo-600 hover:bg-indigo-700 text-white flex flex-col items-center justify-center gap-1 shadow-xs transition-transform active:scale-95 cursor-pointer disabled:opacity-50"
                      >
                        <Camera className="w-6 h-6" />
                        <span className="text-[11px] font-bold">فتح الكاميرا</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={uploadingImage}
                        onClick={stopCamera}
                        className="h-16 rounded-2xl bg-rose-600 hover:bg-rose-700 text-white flex flex-col items-center justify-center gap-1 shadow-xs transition-transform active:scale-95 cursor-pointer disabled:opacity-50"
                      >
                        <X className="w-6 h-6" />
                        <span className="text-[11px] font-bold">إغلاق الكاميرا</span>
                      </button>
                    )}

                    <label className="h-16 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-800 border-2 border-slate-300 flex flex-col items-center justify-center gap-1 transition-transform active:scale-95 cursor-pointer">
                      <Upload className="w-6 h-6" />
                      <span className="text-[11px] font-bold">رفع من الجهاز</span>
                      <input
                        type="file"
                        accept="image/*"
                        disabled={uploadingImage}
                        onChange={handleImageFileUpload}
                        className="hidden"
                      />
                    </label>
                  </div>
                </>
              )}

              {/* Live Camera Viewport */}
              {!loadingProgress && !isImageLocked && isCameraOpen && (
                <div className="rounded-2xl overflow-hidden bg-black border border-slate-800 max-w-lg">
                  <video
                    ref={cameraVideoRef}
                    playsInline
                    muted
                    className="w-full max-h-80 object-contain bg-black"
                  />
                  <div className="p-3 bg-slate-900 flex flex-wrap items-center justify-center gap-3">
                    <button
                      type="button"
                      disabled={uploadingImage}
                      onClick={() => {
                        const next = cameraFacing === 'environment' ? 'user' : 'environment';
                        setCameraFacing(next);
                        void startCamera(next);
                      }}
                      className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <SwitchCamera className="w-4 h-4" />
                      <span>{vt('switch_camera_btn', 'تبديل الكاميرا')}</span>
                    </button>
                    <button
                      type="button"
                      disabled={uploadingImage}
                      onClick={captureCameraSnapshot}
                      className="px-5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-extrabold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <Camera className="w-4 h-4" />
                      <span>{vt('capture_photo_btn', 'التقاط الصورة')}</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Pending Image Preview */}
              {!loadingProgress && !isImageLocked && capturedImageData && (
                <div className="p-4 rounded-2xl bg-indigo-50 border border-indigo-200 space-y-3 max-w-lg">
                  <img
                    src={capturedImageData}
                    alt="Preview"
                    className="w-full max-h-64 object-contain rounded-xl bg-white border border-slate-200"
                  />
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      disabled={uploadingImage}
                      onClick={() => setCapturedImageData(null)}
                      className="px-3.5 py-2 rounded-xl bg-white border border-slate-300 text-slate-700 text-xs font-bold cursor-pointer disabled:opacity-50"
                    >
                      {vt('back_btn', 'إلغاء')}
                    </button>
                    <button
                      type="button"
                      disabled={uploadingImage}
                      onClick={() => void handleUploadImageHomework()}
                      className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold flex items-center gap-2 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                    >
                      {uploadingImage ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Send className="w-4 h-4" />
                      )}
                      <span>
                        {uploadingImage
                          ? vt('uploading_label', 'جارٍ الرفع...')
                          : vt('save_send_image_btn', 'حفظ وإرسال الصورة')}
                      </span>
                    </button>
                  </div>
                </div>
              )}

              {/* Previously Uploaded Image */}
              {progress.imageLink && !capturedImageData && (
                <div className="p-4 rounded-2xl bg-emerald-50/70 border border-emerald-200 space-y-2 max-w-lg">
                  <div className="text-xs font-extrabold text-emerald-800 flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                    <span>الصورة المسلَّمة لهذا الدرس</span>
                  </div>
                  <ResilientImage
                    src={progress.imageLink}
                    alt="الواجب المسلم"
                    onClick={() =>
                      setZoomedImg(resolveImageUrl(progress.imageLink) || progress.imageLink || null)
                    }
                    className="w-full max-h-56 object-contain rounded-xl bg-white border border-emerald-200 cursor-zoom-in"
                  />
                </div>
              )}

              {imageFeedback && (
                <div
                  className={`p-3 rounded-xl border text-xs font-bold ${
                    imageFeedback.ok
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                      : 'bg-rose-50 border-rose-200 text-rose-800'
                  }`}
                >
                  {imageFeedback.text}
                </div>
              )}
            </div>
          )}

          {/* TAB 3: AUDIO HOMEWORK WITH PRONUNCIATION VERIFICATION */}
          {activeTab === 'audio' && showAudioTab && (
            <div className="space-y-4">
              <div>
                <h4 className="text-base font-extrabold text-slate-900">تسجيل الواجب الصوتي</h4>
                {!loadingProgress && !isAudioLocked && (
                  <p className="text-xs text-slate-500 mt-0.5">
                    الحد الأقصى للتسجيل: {lesson.maxRecordingTime || 60} ثانية
                  </p>
                )}
              </div>

              {/* Prompt Card (shown in BOTH free mode if prompt set and verify mode) */}
              {!loadingProgress && (lesson.audioHomeworkPrompt?.trim() || isAudioVerifyMode) && !isAudioLocked && (
                <div className="p-4 rounded-2xl bg-amber-50/80 border border-amber-200 space-y-2 max-w-xl">
                  {lesson.audioHomeworkPrompt?.trim() && (
                    <div className="text-xs sm:text-sm font-bold text-amber-950">
                      {lesson.audioHomeworkPrompt}
                    </div>
                  )}
                  {isAudioVerifyMode && (
                    <>
                      <div className="text-[11px] font-bold text-amber-800">النص المطلوب نطقه:</div>
                      <div
                        className="p-3 rounded-xl bg-white border border-amber-200 text-lg sm:text-xl font-extrabold text-slate-900 leading-relaxed text-center"
                        dir="rtl"
                      >
                        {lesson.audioHomeworkTarget}
                      </div>
                      <p className="text-[11px] font-semibold text-amber-900">
                        اضغط زر التسجيل وانطق النص المطلوب؛ وعند الإيقاف سيتم التحقق من نطقك تلقائياً
                        قبل إرساله للمعلم.
                      </p>
                    </>
                  )}
                </div>
              )}

              {loadingProgress ? (
                <div className="p-6 rounded-2xl bg-slate-50 border border-slate-200 flex items-center justify-center gap-2.5 text-sm font-bold text-slate-600">
                  <Loader2 className="w-5 h-5 animate-spin text-indigo-600 shrink-0" />
                  <span>{vt('checking_submission', 'جارٍ التحقق من حالة التسليم...')}</span>
                </div>
              ) : isAudioLocked ? (
                <div className="p-3.5 rounded-2xl bg-emerald-100/80 border border-emerald-300 text-xs sm:text-sm font-extrabold text-emerald-900 flex items-center gap-2">
                  <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0" />
                  <span>{vt('audio_hw_submitted')}</span>
                </div>
              ) : (
                <>
                  {isRetryUnlocked && progress.recordingLink && (
                    <div className="p-3 rounded-2xl bg-amber-50 border border-amber-200 text-xs font-bold text-amber-900">
                      سبق تسليم تسجيل صوتي لهذا الدرس — يمكنك تسجيل بديل جديد أو الإبقاء على التسجيل الحالي.
                    </div>
                  )}

                  {/* Waiting / Analyzing Banner */}
                  {isVerifyingPronunciation && (
                    <div className="p-4 rounded-2xl bg-amber-50 border-2 border-amber-400 shadow-xs max-w-lg animate-pulse">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0">
                          <Loader2 className="w-5 h-5 animate-spin" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="text-xs sm:text-sm font-extrabold text-amber-950">
                            جارٍ تحليل وتدقيق النطق تلقائياً...
                          </div>
                          <p className="text-[11px] font-bold text-amber-800 mt-0.5">
                            يرجى الانتظار حتى تكتمل النتيجة — تم قفل الأزرار مؤقتاً.
                          </p>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Mic Button (alone in verify mode, side-by-side with file upload in free mode) */}
                  <div
                    className={`space-y-2 max-w-sm transition-opacity ${
                      isVerifyingPronunciation ? 'pointer-events-none opacity-50 select-none' : ''
                    }`}
                    aria-disabled={isVerifyingPronunciation}
                  >
                    <div className={`grid gap-3 ${isAudioVerifyMode ? 'grid-cols-1' : 'grid-cols-2'}`}>
                      {!isRecording ? (
                        <button
                          type="button"
                          onClick={() => void startRecording()}
                          disabled={isVerifyingPronunciation || uploadingAudio}
                          className="h-16 rounded-2xl bg-rose-600 hover:bg-rose-700 text-white flex items-center justify-center gap-2 shadow-xs transition-transform active:scale-95 cursor-pointer disabled:opacity-50"
                        >
                          {isVerifyingPronunciation ? (
                            <Loader2 className="w-6 h-6 animate-spin" />
                          ) : (
                            <Mic className="w-6 h-6" />
                          )}
                          <span className="text-xs sm:text-sm font-extrabold">
                            {isVerifyingPronunciation
                              ? 'جارٍ تحليل النطق...'
                              : recordedAudioUrl
                                ? 'إعادة التسجيل والتحقق'
                                : 'بدء التسجيل الصوتي'}
                          </span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={stopRecording}
                          disabled={isVerifyingPronunciation}
                          className="h-16 rounded-2xl bg-slate-900 hover:bg-slate-800 text-white flex items-center justify-center gap-2 shadow-xs ring-2 ring-rose-500 transition-transform active:scale-95 cursor-pointer"
                        >
                          <Square className="w-6 h-6 fill-rose-500 text-rose-500 animate-pulse" />
                          <span className="text-xs sm:text-sm font-extrabold">إيقاف التسجيل</span>
                        </button>
                      )}

                      {!isAudioVerifyMode && (
                        <label
                          className={`h-16 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-800 border-2 border-slate-300 flex flex-col items-center justify-center gap-1 transition-transform active:scale-95 ${
                            isVerifyingPronunciation ? 'pointer-events-none opacity-50' : 'cursor-pointer'
                          }`}
                        >
                          <Upload className="w-5 h-5" />
                          <span className="text-[11px] font-bold">رفع ملف صوتي</span>
                          <input
                            type="file"
                            accept="audio/*"
                            disabled={isVerifyingPronunciation}
                            onChange={handleAudioFileUpload}
                            className="hidden"
                          />
                        </label>
                      )}
                    </div>

                    {isRecording && (
                      <div className="space-y-1.5">
                        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-xl bg-rose-50 border border-rose-200 text-xs font-mono font-extrabold text-rose-700">
                          <span className="w-2 h-2 rounded-full bg-rose-600 animate-ping" />
                          <span>
                            {formatTime(recordElapsed)} / {formatTime(lesson.maxRecordingTime || 60)}
                          </span>
                        </div>
                        {isAudioVerifyMode && liveTranscript && (
                          <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-800">
                            <span className="text-slate-500 font-bold">المسموع الآن: </span>
                            <span className="font-extrabold">{liveTranscript}</span>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </>
              )}

              {/* Recorded Audio Preview + Verification Result */}
              {!loadingProgress && !isAudioLocked && recordedAudioUrl && (
                <div className="p-4 rounded-2xl bg-indigo-50 border border-indigo-200 space-y-3 max-w-lg">
                  <audio controls src={recordedAudioUrl} className="w-full h-10" />

                  {isAudioVerifyMode && isVerifyingPronunciation && (
                    <div className="p-3 rounded-xl border border-sky-200 bg-sky-50 text-sky-900 text-xs font-bold flex items-center gap-2">
                      <Loader2 className="w-4 h-4 animate-spin text-sky-600 shrink-0" />
                      <span>جارٍ تحليل النطق عبر الخادم...</span>
                    </div>
                  )}

                  {isAudioVerifyMode && !isVerifyingPronunciation && pronunciationResult && (
                    <div
                      className={`p-3 rounded-xl border text-xs font-bold space-y-1.5 ${
                        pronunciationResult.status === 'pass'
                          ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                          : 'bg-amber-50 border-amber-300 text-amber-950'
                      }`}
                    >
                      <div className="flex items-start gap-2">
                        {pronunciationResult.status === 'pass' ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                        ) : (
                          <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                        )}
                        <span>
                          {pronunciationResult.status === 'pass'
                            ? `نطق سليم ومطابق للمطلوب! (${pronunciationResult.score}%) يمكنك الآن إرسال الواجب للمعلم.`
                            : pronunciationResult.status === 'unsupported'
                              ? 'تعذر التحقق التلقائي للنطق مؤقتاً — يمكنك إرسال التسجيل للمعلم الآن للمراجعة.'
                              : pronunciationResult.noSpeech
                                ? 'لم يُسمع صوت واضح في التسجيل، أعد التسجيل وتحدث بوضوح قرب الميكروفون.'
                                : `نطق غير مطابق تماماً (${pronunciationResult.score}%) — يمكنك إعادة التسجيل مرة أخرى أو إرسال التسجيل الحالي للمعلم الآن.`}
                        </span>
                      </div>
                      {pronunciationResult.spoken && (
                        <div className="text-[11px] opacity-90">
                          النطق المسموع:{' '}
                          <span className="font-extrabold">{pronunciationResult.spoken}</span>
                        </div>
                      )}
                    </div>
                  )}

                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      disabled={isVerifyingPronunciation || uploadingAudio}
                      onClick={() => {
                        setRecordedAudioBlob(null);
                        setRecordedAudioUrl(null);
                        setPronunciationResult(null);
                        setLiveTranscript('');
                      }}
                      className="px-3.5 py-2 rounded-xl bg-white border border-slate-300 text-slate-700 text-xs font-bold cursor-pointer disabled:opacity-40"
                    >
                      إلغاء
                    </button>
                    <button
                      type="button"
                      disabled={
                        isVerifyingPronunciation ||
                        uploadingAudio ||
                        !recordedAudioBlob ||
                        !canSubmitAudio
                      }
                      onClick={() => void handleUploadAudioHomework()}
                      className={`px-5 py-2 rounded-xl text-white text-xs font-extrabold flex items-center gap-2 cursor-pointer disabled:opacity-50 ${
                        pronunciationResult?.status === 'warn'
                          ? 'bg-amber-600 hover:bg-amber-700'
                          : 'bg-emerald-600 hover:bg-emerald-700'
                      }`}
                    >
                      {uploadingAudio ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Send className="w-4 h-4" />
                      )}
                      <span>
                        {uploadingAudio
                          ? 'جارٍ الإرسال...'
                          : pronunciationResult?.status === 'warn'
                            ? 'إرسال التسجيل للمعلم الآن'
                            : 'حفظ وإرسال التسجيل'}
                      </span>
                    </button>
                  </div>
                </div>
              )}

              {/* Previously Uploaded Audio */}
              {progress.recordingLink && !recordedAudioUrl && (
                <div className="p-4 rounded-2xl bg-emerald-50/70 border border-emerald-200 space-y-2 max-w-lg">
                  <div className="text-xs font-extrabold text-emerald-800 flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                    <span>التسجيل الصوتي المسلَّم لهذا الدرس</span>
                  </div>
                  <audio
                    controls
                    src={resolveAudioUrl(progress.recordingLink) || progress.recordingLink}
                    className="w-full h-10"
                  />
                  <a
                    href={progress.recordingLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-800 underline"
                  >
                    <span>{vt('open_audio_file_btn', 'فتح الملف الصوتي')}</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              )}

              {audioFeedback && (
                <div
                  className={`p-3 rounded-xl border text-xs font-bold ${
                    audioFeedback.ok
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                      : 'bg-rose-50 border-rose-200 text-rose-800'
                  }`}
                >
                  {audioFeedback.text}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Question Modal Overlay (matching spoke-2 VideoQuestionModal) */}
      {activeQuestion && (
        <div
          dir="rtl"
          className="fixed inset-0 z-[110] flex items-center justify-center bg-slate-950/75 p-4"
        >
          <div className="w-full max-w-lg max-h-[90dvh] flex flex-col rounded-3xl bg-white border border-slate-200 shadow-2xl overflow-hidden">
            {/* Modal Header */}
            <div className="px-5 py-3.5 bg-indigo-600 text-white flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2 text-xs sm:text-sm font-extrabold">
                <HelpCircle className="w-4 h-4 shrink-0" />
                <span>
                  {activeQuestion.type === 'audio' ? 'سؤال صوتي تفاعلي' : 'سؤال فيديو تفاعلي'}
                </span>
              </div>
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-white/15 text-xs font-mono font-bold">
                <Clock className="w-3.5 h-3.5" />
                {formatTime(activeQuestion.question.time)}
              </span>
            </div>

            {/* Modal Body */}
            <div className="p-5 overflow-y-auto space-y-4">
              <p className="text-base sm:text-lg font-extrabold text-slate-900 leading-relaxed">
                {activeQuestion.question.question}
              </p>

              {activeQuestion.question.audio && (
                <button
                  type="button"
                  onClick={handleToggleQuestionAudio}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-indigo-800 text-xs font-extrabold cursor-pointer"
                >
                  <Volume2 className="w-4 h-4" />
                  <span>
                    {playingQuestionAudio
                      ? vt('stop_audio', 'إيقاف الصوت')
                      : vt('listen_question_audio', 'استمع لصوت السؤال')}
                  </span>
                </button>
              )}

              {activeQuestion.question.image && (
                <div className="relative group rounded-2xl overflow-hidden border border-slate-200 bg-slate-50">
                  <ResilientImage
                    src={activeQuestion.question.image}
                    alt="صورة السؤال"
                    onClick={() =>
                      setZoomedImg(
                        resolveImageUrl(activeQuestion.question.image) ||
                          activeQuestion.question.image ||
                          null
                      )
                    }
                    className="w-full max-h-56 object-contain cursor-zoom-in mx-auto"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setZoomedImg(
                        resolveImageUrl(activeQuestion.question.image) ||
                          activeQuestion.question.image ||
                          null
                      )
                    }
                    className="absolute bottom-2 left-2 p-2 rounded-xl bg-slate-900/75 text-white hover:bg-slate-900 cursor-pointer"
                    aria-label="تكبير صورة السؤال"
                  >
                    <ZoomIn className="w-4 h-4" />
                  </button>
                </div>
              )}

              {!submittedModalState ? (
                <div className="space-y-2.5">
                  {activeQuestion.question.options && activeQuestion.question.options.length > 0 ? (
                    <div className="grid grid-cols-1 gap-2.5">
                      {activeQuestion.question.options.map((opt, idx) => {
                        const isSelected = selectedOption === opt;
                        return (
                          <button
                            key={`${idx}-${opt}`}
                            type="button"
                            onClick={() => setSelectedOption(opt)}
                            className={`w-full text-right px-4 py-3 rounded-2xl border-2 text-sm sm:text-base font-bold transition-all cursor-pointer flex items-center justify-between gap-3 min-h-[48px] ${
                              isSelected
                                ? 'bg-indigo-50 border-indigo-600 text-indigo-950 shadow-xs'
                                : 'bg-white border-slate-200 text-slate-800 hover:border-slate-300 hover:bg-slate-50'
                            }`}
                          >
                            <span className="flex-1 leading-snug">{opt}</span>
                            <span
                              className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 ${
                                isSelected ? 'border-indigo-600 bg-indigo-600' : 'border-slate-300'
                              }`}
                            >
                              {isSelected && <span className="w-2 h-2 rounded-full bg-white" />}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      <label className="text-xs font-bold text-slate-600 block">
                        اكتب إجابتك هنا:
                      </label>
                      <input
                        type="text"
                        value={textAnswer}
                        onChange={(e) => setTextAnswer(e.target.value)}
                        placeholder="اكتب الإجابة..."
                        className="w-full px-4 py-3 rounded-2xl border-2 border-slate-200 focus:border-indigo-500 focus:outline-none text-sm sm:text-base font-bold text-slate-900"
                        autoFocus
                      />
                    </div>
                  )}
                </div>
              ) : (
                <div
                  className={`p-4 rounded-2xl border space-y-2 ${
                    lesson.showResult === 'نعم' && submittedModalState.isCorrect === true
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                      : lesson.showResult === 'نعم' && submittedModalState.isCorrect === false
                        ? 'bg-rose-50 border-rose-200 text-rose-950'
                        : 'bg-blue-50 border-blue-200 text-blue-950'
                  }`}
                >
                  <div className="flex items-center gap-2 font-extrabold text-base">
                    {lesson.showResult === 'نعم' && submittedModalState.isCorrect === true ? (
                      <>
                        <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                        <span>{vt('answer_correct', 'أحسنت! إجابة صحيحة')}</span>
                      </>
                    ) : lesson.showResult === 'نعم' && submittedModalState.isCorrect === false ? (
                      <>
                        <XCircle className="w-5 h-5 text-rose-600 shrink-0" />
                        <span>{vt('answer_wrong', 'إجابة غير مطابقة')}</span>
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="w-5 h-5 text-blue-600 shrink-0" />
                        <span>{vt('answer_recorded', 'تم تسجيل إجابتك بنجاح')}</span>
                      </>
                    )}
                  </div>
                  <div className="text-xs sm:text-sm space-y-1">
                    <div>
                      <span className="text-slate-500 font-semibold">{vt('your_answer_label', 'إجابتك: ')}</span>
                      <span className="font-bold">{submittedModalState.answer}</span>
                    </div>
                    {lesson.showResult === 'نعم' &&
                      submittedModalState.isCorrect === false &&
                      activeQuestion.question.correctAnswer && (
                        <div>
                          <span className="text-slate-500 font-semibold">{vt('correct_answer_label', 'الإجابة الصحيحة: ')}</span>
                          <span className="font-extrabold text-emerald-700">
                            {activeQuestion.question.correctAnswer}
                          </span>
                        </div>
                      )}
                  </div>
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="px-5 py-4 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2.5 shrink-0">
              {!submittedModalState ? (
                <>
                  <button
                    type="button"
                    onClick={handleRewatchBeforeQuestion}
                    title={vt('back_btn', 'رجوع')}
                    className="px-4 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs sm:text-sm font-bold flex items-center gap-1.5 cursor-pointer min-h-[42px]"
                  >
                    <RotateCcw className="w-4 h-4" />
                    <span>{vt('back_btn', 'رجوع')}</span>
                  </button>
                  <button
                    type="button"
                    disabled={
                      activeQuestion.question.options?.length > 0
                        ? !selectedOption
                        : !textAnswer.trim()
                    }
                    onClick={() => void handleSubmitQuestionAnswer()}
                    className="px-6 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-300 text-white text-xs sm:text-sm font-extrabold flex items-center gap-2 shadow-xs cursor-pointer disabled:cursor-not-allowed min-h-[42px]"
                  >
                    <Send className="w-4 h-4" />
                    <span>{vt('confirm_answer_btn', 'تأكيد الإجابة')}</span>
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={handleCloseQuestionModal}
                  className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-extrabold flex items-center justify-center gap-2 shadow-xs cursor-pointer min-h-[44px]"
                >
                  <span>{vt('continue_video_btn', 'متابعة الفيديو')}</span>
                  <ArrowLeft className={`w-4 h-4 ${isRtlUi ? '' : 'rotate-180'}`} />
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Image Zoom Lightbox */}
      {zoomedImg && (
        <div
          onClick={() => setZoomedImg(null)}
          className="fixed inset-0 z-[120] bg-slate-950/90 flex items-center justify-center p-4 cursor-zoom-out"
        >
          <img
            src={zoomedImg}
            alt="صورة مكبرة"
            className="max-w-full max-h-[90dvh] rounded-2xl object-contain shadow-2xl"
          />
          <button
            type="button"
            onClick={() => setZoomedImg(null)}
            className="absolute top-4 right-4 p-2.5 rounded-full bg-white/15 text-white hover:bg-white/25 cursor-pointer"
            aria-label="إغلاق التكبير"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      )}
    </div>
  );
}
