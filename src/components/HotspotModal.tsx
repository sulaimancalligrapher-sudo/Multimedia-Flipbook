import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import {
  Box,
  Calendar,
  Camera,
  Crosshair,
  ExternalLink,
  Eye,
  Headphones,
  Image as ImageIcon,
  Keyboard,
  Layers,
  Maximize2,
  Mic,
  Minimize2,
  MonitorPlay,
  PenTool,
  Play,
  Puzzle,
  RotateCcw,
  RotateCw,
  X,
} from 'lucide-react';
import type {
  CatchLessonSubject,
  CourseScheduleData,
  DictationLessonSubject,
  HotspotItem,
  MatchingLessonSubject,
  PronunciationLessonSubject,
  SubscriberProfile,
  VideoLesson,
  WritingLessonSubject,
} from '../types/flipbook';
import { evaluateHotspotScheduleAccess } from '../utils/courseSchedule';
import {
  fetchExerciseTrFromSheets,
  getActiveUiLang,
  getExDynamicText,
  getExStaticText,
  getExerciseTrLocal,
  type ExerciseLang,
  type ExerciseTranslationsData,
} from '../utils/exerciseTranslations';
import { resolveAudioUrl, resolveModel3dSource, resolveVideoSource } from '../utils/mediaLinks';
import Model3DViewer, {
  type Model3DLoadingState,
  type Model3DViewerHandle,
} from './Model3DViewer';
import ResilientImage from './ResilientImage';
import WordMatchingArena from './WordMatchingArena';

const CatchArena = lazy(() => import('./CatchArena'));
const DictationArena = lazy(() => import('./DictationArena'));
const InteractiveVideoPlayer = lazy(() => import('./InteractiveVideoPlayer'));
const PronunciationArena = lazy(() => import('./PronunciationArena'));
const WritingArena = lazy(() => import('./WritingArena'));

function ExerciseLazyFallback({ label = 'جارٍ تحميل التمرين...' }: { label?: string }) {
  return (
    <div className="h-full min-h-[260px] flex flex-col items-center justify-center gap-3 p-6 text-slate-600">
      <div className="w-9 h-9 rounded-full border-3 border-slate-200 border-t-sky-600 animate-spin" />
      <p className="text-xs sm:text-sm font-bold text-slate-700">{label}</p>
    </div>
  );
}

interface HotspotModalProps {
  hotspot: HotspotItem | null;
  onClose: () => void;
  videoLessons?: VideoLesson[];
  matchingSubjects?: MatchingLessonSubject[];
  dictationSubjects?: DictationLessonSubject[];
  pronunciationSubjects?: PronunciationLessonSubject[];
  catchSubjects?: CatchLessonSubject[];
  writingSubjects?: WritingLessonSubject[];
  courseSchedule?: CourseScheduleData | null;
  subscriber?: SubscriberProfile | null;
  subscriberToken?: string | null;
  adminToken?: string | null;
}

function safeExternalUrl(raw?: string): string | null {
  const value = (raw || '').trim();
  if (!value) return null;
  try {
    const parsed = new URL(value);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export default function HotspotModal({
  hotspot,
  onClose,
  videoLessons = [],
  matchingSubjects = [],
  dictationSubjects = [],
  pronunciationSubjects = [],
  catchSubjects = [],
  writingSubjects = [],
  courseSchedule = null,
  subscriber,
  subscriberToken,
  adminToken,
}: HotspotModalProps) {
  const [selectedImageIdx, setSelectedImageIdx] = useState(0);
  const [workingImageUrls, setWorkingImageUrls] = useState<Record<number, string>>({});
  const [zoomedImageUrl, setZoomedImageUrl] = useState<string | null>(null);
  const [audioError, setAudioError] = useState(false);

  const [transparent3d, setTransparent3d] = useState(true);
  const [autoRotate3d, setAutoRotate3d] = useState(false);
  const [mediaPending, setMediaPending] = useState(false);
  const [modelState, setModelState] = useState<Model3DLoadingState>({
    loading: false,
    progress: null,
    error: null,
  });
  const [adminTestSave, setAdminTestSave] = useState(false);
  const [adminPreviewLang, setAdminPreviewLang] = useState<ExerciseLang>('ar');
  const [hotspotTr, setHotspotTr] = useState<ExerciseTranslationsData>(() =>
    getExerciseTrLocal('hotspots')
  );

  useEffect(() => {
    setAdminPreviewLang('ar');
  }, [hotspot?.id]);

  useEffect(() => {
    let cancelled = false;
    void fetchExerciseTrFromSheets('hotspots').then((loaded) => {
      if (!cancelled) setHotspotTr(loaded);
    });
    return () => {
      cancelled = true;
    };
  }, [hotspot?.id]);

  const canToggleAdminTest = Boolean(adminToken && !subscriberToken);
  const effectiveModalLang: ExerciseLang = canToggleAdminTest
    ? adminPreviewLang
    : getActiveUiLang(subscriber?.preferredLang);
  const isRtlModal = effectiveModalLang === 'ar';
  const ht = (key: string) => getExStaticText(hotspotTr, 'hotspots', key, effectiveModalLang);
  const hsTitle = hotspot
    ? getExDynamicText(hotspotTr, `hs_${hotspot.id}_title`, hotspot.title, effectiveModalLang)
    : '';
  const hsDesc =
    hotspot && hotspot.description
      ? getExDynamicText(hotspotTr, `hs_${hotspot.id}_desc`, hotspot.description, effectiveModalLang)
      : '';
  const hsImgCaption = (idx: number, raw?: string) =>
    hotspot && raw
      ? getExDynamicText(hotspotTr, `hs_${hotspot.id}_img_${idx}`, raw, effectiveModalLang)
      : '';
  const hsExerciseLabel =
    hotspot?.exercise?.label
      ? getExDynamicText(
          hotspotTr,
          `hs_${hotspot.id}_ex_label`,
          hotspot.exercise.label,
          effectiveModalLang
        )
      : '';
  const closeAriaLabel = ht('close_btn');
  const loadingText = (ar: string, en: string, th: string) =>
    effectiveModalLang === 'en' ? en : effectiveModalLang === 'th' ? th : ar;

  const effectiveSubscriberToken =
    subscriberToken || (canToggleAdminTest && adminTestSave ? adminToken : null);
  const effectiveSubscriber: SubscriberProfile | null | undefined =
    subscriber ||
    (canToggleAdminTest && adminTestSave
      ? {
          id: 'ADMIN',
          name: 'الإدارة (اختبار)',
          programId: '',
          classroomId: '',
          preferredLang: adminPreviewLang,
          photoUrl: '',
        }
      : subscriber);

  const renderAdminTestBar = () => {
    if (!canToggleAdminTest) return null;
    return (
      <div
        dir="rtl"
        className="shrink-0 flex flex-wrap items-center justify-between gap-2 px-3 sm:px-5 py-2 bg-amber-50 border-b border-amber-200 text-xs"
      >
        <span className="font-bold text-amber-900">
          {adminTestSave
            ? 'وضع اختبار الإدارة مفعّل — سيُحفظ في الشيت باسم «الإدارة (اختبار)» وتُرسل رسالتا الإدارة والمشترك على تيليغرام.'
            : 'وضع المعاينة فقط — بدون حفظ في الشيت أو إرسال تيليغرام.'}
        </span>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div
            className="inline-flex items-center rounded-lg border border-amber-300 bg-white p-0.5 gap-0.5"
            title="لغة المعاينة فقط (لا تغيّر لوحة التحكم)"
          >
            {(['ar', 'en', 'th'] as ExerciseLang[]).map((code) => (
              <button
                key={code}
                type="button"
                onClick={() => setAdminPreviewLang(code)}
                className={`px-2 py-1 rounded-md text-[11px] font-bold transition-colors cursor-pointer ${
                  adminPreviewLang === code
                    ? 'bg-amber-600 text-white'
                    : 'text-amber-900 hover:bg-amber-100'
                }`}
              >
                {code === 'ar' ? 'عربي' : code === 'en' ? 'EN' : 'TH'}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => setAdminTestSave((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-bold transition-colors cursor-pointer shrink-0 ${
              adminTestSave
                ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                : 'bg-white border border-amber-300 text-amber-900 hover:bg-amber-100'
            }`}
          >
            <span>{adminTestSave ? '✓ اختبار حقيقي (حفظ + تيليغرام)' : 'تفعيل الاختبار الحقيقي'}</span>
          </button>
        </div>
      </div>
    );
  };

  const modelViewerRef = useRef<Model3DViewerHandle | null>(null);
  const abortController = useMemo(() => new AbortController(), [hotspot?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const images = hotspot?.images || [];
  const activeImg = images[selectedImageIdx];
  const resolvedVideo = resolveVideoSource(hotspot?.videoUrl);
  const resolvedAudio = resolveAudioUrl(hotspot?.audioUrl);
  const resolvedModel3d = resolveModel3dSource(hotspot?.model3dUrl);
  const isImageHomeworkHotspot = hotspot?.kind === 'image_homework';
  const isAudioHomeworkHotspot = hotspot?.kind === 'audio_homework';
  const isInteractiveVideoHotspot =
    hotspot?.kind === 'interactive_video' || hotspot?.kind === 'spoke_video';
  const isMatchingHotspot = hotspot?.kind === 'matching';
  const isDictationHotspot = hotspot?.kind === 'dictation';
  const isPronunciationHotspot = hotspot?.kind === 'pronunciation';
  const isCatchHotspot = hotspot?.kind === 'catch';
  const isWritingHotspot = hotspot?.kind === 'writing';
  const isLessonLinkedHotspot =
    isInteractiveVideoHotspot || isImageHomeworkHotspot || isAudioHomeworkHotspot;
  const matchedVideoLesson = useMemo(() => {
    if (!isLessonLinkedHotspot) return null;
    if (hotspot?.videoLessonId) {
      const exact = videoLessons.find((l) => l.id === hotspot.videoLessonId);
      if (exact) return exact;
    }
    return videoLessons[0] || null;
  }, [isLessonLinkedHotspot, hotspot?.videoLessonId, videoLessons]);
  const matchedMatchingEntry = useMemo(() => {
    if (!isMatchingHotspot) return null;
    const subjId = (hotspot?.matchingSubjectId || '').trim();
    const exNum = Number(hotspot?.matchingExerciseNumber || 0);
    const subj =
      matchingSubjects.find((s) => s.id === subjId || s.subjectName === subjId) ||
      matchingSubjects[0];
    if (!subj) return null;
    const ex =
      subj.exercises.find((e) => Number(e.exerciseNumber) === exNum) ||
      subj.exercises[0];
    if (!ex) return null;
    return { subject: subj, exercise: ex };
  }, [isMatchingHotspot, hotspot?.matchingSubjectId, hotspot?.matchingExerciseNumber, matchingSubjects]);
  const safeExerciseUrl = useMemo(
    () => safeExternalUrl(hotspot?.exercise?.url),
    [hotspot?.exercise?.url]
  );

  const matchedDictationEntry = useMemo(() => {
    if (!isDictationHotspot) return null;
    const subjId = (hotspot?.dictationSubjectId || '').trim();
    const exNum = Number(hotspot?.dictationExerciseNumber || 0);
    const subj =
      dictationSubjects.find((s) => s.id === subjId || s.subjectName === subjId) ||
      dictationSubjects[0];
    if (!subj) return null;
    const ex =
      subj.exercises.find((e) => Number(e.exerciseNumber) === exNum) ||
      subj.exercises[0];
    return ex ? { subject: subj, exercise: ex } : null;
  }, [isDictationHotspot, hotspot?.dictationSubjectId, hotspot?.dictationExerciseNumber, dictationSubjects]);

  const matchedPronunciationEntry = useMemo(() => {
    if (!isPronunciationHotspot) return null;
    const subjId = (hotspot?.pronunciationSubjectId || '').trim();
    const cardNum = Number(hotspot?.pronunciationCardNumber || 0);
    const subj =
      pronunciationSubjects.find((s) => s.id === subjId || s.subjectName === subjId) ||
      pronunciationSubjects[0];
    if (!subj) return null;
    const card =
      subj.cards.find((c) => Number(c.cardNumber) === cardNum) ||
      subj.cards[0];
    return card ? { subject: subj, card } : null;
  }, [isPronunciationHotspot, hotspot?.pronunciationSubjectId, hotspot?.pronunciationCardNumber, pronunciationSubjects]);

  const matchedCatchEntry = useMemo(() => {
    if (!isCatchHotspot) return null;
    const subjId = (hotspot?.catchSubjectId || '').trim();
    const exNum = Number(hotspot?.catchExerciseNumber || 0);
    const subj =
      catchSubjects.find((s) => s.id === subjId || s.subjectName === subjId) ||
      catchSubjects[0];
    if (!subj) return null;
    const ex =
      subj.exercises.find((e) => Number(e.exerciseNumber) === exNum) ||
      subj.exercises[0];
    return ex ? { subject: subj, exercise: ex } : null;
  }, [isCatchHotspot, hotspot?.catchSubjectId, hotspot?.catchExerciseNumber, catchSubjects]);

  const matchedWritingEntry = useMemo(() => {
    if (!isWritingHotspot) return null;
    const subjId = (hotspot?.writingSubjectId || '').trim();
    const lNum = Number(hotspot?.writingLessonNumber || 0);
    const subj =
      writingSubjects.find((s) => s.id === subjId || s.subjectName === subjId) ||
      writingSubjects[0];
    if (!subj) return null;
    const lesson =
      subj.lessons.find((l) => Number(l.lessonNumber) === lNum) ||
      subj.lessons[0];
    return lesson ? { subject: subj, lesson } : null;
  }, [isWritingHotspot, hotspot?.writingSubjectId, hotspot?.writingLessonNumber, writingSubjects]);

  const hasNonGlbMedia = Boolean(
    hotspot &&
      !isLessonLinkedHotspot &&
      !isMatchingHotspot &&
      !isDictationHotspot &&
      !isPronunciationHotspot &&
      !isCatchHotspot &&
      !isWritingHotspot &&
      (images.length > 0 ||
        resolvedVideo ||
        resolvedAudio ||
        (resolvedModel3d && resolvedModel3d.mode === 'iframe'))
  );

  // Cleanup abort controller on unmount
  useEffect(() => {
    return () => {
      abortController.abort();
    };
  }, [abortController]);

  // Reset & arm unified blocking loader whenever a hotspot opens
  useEffect(() => {
    setSelectedImageIdx(0);
    setWorkingImageUrls({});
    setZoomedImageUrl(null);
    setAudioError(false);
    if (!hotspot || !hasNonGlbMedia) {
      setMediaPending(false);
      return;
    }
    setMediaPending(true);
    const safetyTimer = window.setTimeout(() => {
      setMediaPending(false);
    }, 5500);
    return () => window.clearTimeout(safetyTimer);
  }, [hotspot?.id, hasNonGlbMedia]); // eslint-disable-line react-hooks/exhaustive-deps

  // Prevent mobile pull-to-refresh / background page scroll while modal is open
  useEffect(() => {
    if (!hotspot) return;
    const prevBodyOverflow = document.body.style.overflow;
    const prevHtmlOverscroll = document.documentElement.style.overscrollBehaviorY;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overscrollBehaviorY = 'contain';
    return () => {
      document.body.style.overflow = prevBodyOverflow;
      document.documentElement.style.overscrollBehaviorY = prevHtmlOverscroll;
    };
  }, [hotspot]);

  if (!hotspot) return null;

  const pendingMediaLabel =
    resolvedModel3d?.mode === 'iframe'
      ? 'جارٍ تحميل المجسم ثلاثي الأبعاد'
      : resolvedVideo
        ? 'جارٍ تحميل فيديو الشرح'
        : images.length > 0
          ? 'جارٍ تحميل الصورة'
          : 'جارٍ تحميل الشرح الصوتي';

  const hasOtherRichContent = Boolean(
    hotspot.description?.trim() ||
      images.length > 0 ||
      resolvedVideo ||
      resolvedAudio ||
      hotspot.exercise
  );
  const isFrameless3d = Boolean(
    resolvedModel3d &&
      resolvedModel3d.mode === 'glb' &&
      (hotspot.kind === 'model3d' || !hasOtherRichContent)
  );

  const handleCancel3dLoad = () => {
    abortController.abort();
    onClose();
  };

  // Touch-blocking full-screen overlay while a hotspot's media is loading
  const showGlbLoader = resolvedModel3d?.mode === 'glb' && modelState.loading;
  const showGeneralLoader = !showGlbLoader && mediaPending;

  const blocking3dLoader =
    showGlbLoader || showGeneralLoader ? (
      <div
        dir="rtl"
        onClick={(e) => e.stopPropagation()}
        onTouchStart={(e) => e.stopPropagation()}
        onTouchMove={(e) => e.stopPropagation()}
        className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/55 p-4 touch-none select-none"
      >
        <div className="w-full max-w-xs rounded-2xl bg-white border border-slate-200 shadow-2xl p-6 text-center space-y-4">
          <div className="w-11 h-11 rounded-full border-3 border-slate-200 border-t-sky-600 animate-spin mx-auto" />
          <div className="space-y-1">
            <p className="text-sm font-bold text-slate-900">
              {showGlbLoader ? 'جارٍ تحميل المجسم ثلاثي الأبعاد' : pendingMediaLabel}
            </p>
            <p className="text-xs text-slate-500">
              {showGlbLoader && modelState.progress !== null
                ? `تم تحميل ${modelState.progress}% — يرجى الانتظار قليلاً`
                : 'يرجى الانتظار لحظة حتى يكتمل التجهيز...'}
            </p>
          </div>
          {showGlbLoader && modelState.progress !== null && (
            <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden">
              <div
                className="h-full bg-sky-600 transition-all duration-150"
                style={{ width: `${Math.max(4, modelState.progress)}%` }}
              />
            </div>
          )}
          <button
            type="button"
            onClick={handleCancel3dLoad}
            className="w-full py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            إلغاء التحميل
          </button>
        </div>
      </div>
    ) : null;

  // Schedule access check for subscribers (never blocks admin; no lock badge overlaid on page)
  if (isLessonLinkedHotspot || isMatchingHotspot) {
    const access = evaluateHotspotScheduleAccess({
      hotspot,
      schedule: courseSchedule,
      subscriber,
      isAdmin: Boolean(adminToken),
      videoLessons,
      matchingSubjects,
    });
    if (!access.allowed) {
      return (
        <div
          dir={isRtlModal ? 'rtl' : 'ltr'}
          role="dialog"
          aria-modal="true"
          aria-labelledby="hotspot-modal-title"
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-[2px]"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden"
          >
            <div className="flex items-center justify-between gap-3 px-5 h-14 border-b border-slate-100">
              <h2
                id="hotspot-modal-title"
                className="text-sm sm:text-base font-bold text-slate-900 truncate"
              >
                {hsTitle}
              </h2>
              <button
                type="button"
                onClick={onClose}
                aria-label={closeAriaLabel}
                className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-slate-100 text-slate-600 hover:bg-slate-200 cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-7 text-center space-y-4">
              <div className="w-14 h-14 rounded-2xl bg-sky-50 text-sky-600 flex items-center justify-center mx-auto">
                <Calendar className="w-7 h-7" />
              </div>
              <div className="space-y-2">
                <h3 className="text-base font-bold text-slate-900">
                  {access.reason === 'archived'
                    ? loadingText('انتهت فترة هذا البرنامج', 'This program has ended', 'ช่วงเวลาของหลักสูตรนี้สิ้นสุดแล้ว')
                    : ht('schedule_locked_title')}
                </h3>
                {access.openDateLabel && access.reason === 'future' && (
                  <p className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-sky-50 border border-sky-200 text-sky-900 text-xs font-bold">
                    <Calendar className="w-3.5 h-3.5" />
                    <span>موعد الفتح: {access.openDateLabel}</span>
                  </p>
                )}
                {access.reason === 'unscheduled' && (
                  <p className="text-xs text-slate-500">
                    لم يُحدَّد موعد لهذا الدرس بعد ضمن جدول برنامجك.
                  </p>
                )}
                {(access.programName || access.classroomName) && (
                  <p className="text-xs text-slate-500 pt-1">
                    {access.programName}
                    {access.classroomName ? ` — ${access.classroomName}` : ''}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={onClose}
                className="w-full py-2.5 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 cursor-pointer"
              >
                حسناً
              </button>
            </div>
          </div>
        </div>
      );
    }
  }

  // FULL-HEIGHT NATIVE LESSON-LINKED MODAL (video / image homework / audio homework, title-only top bar)
  if (isLessonLinkedHotspot) {
    const playerMode: 'full' | 'image' | 'audio' = isImageHomeworkHotspot
      ? 'image'
      : isAudioHomeworkHotspot
        ? 'audio'
        : 'full';
    return (
      <div
        dir="rtl"
        role="dialog"
        aria-modal="true"
        aria-labelledby="hotspot-modal-title"
        className="fixed inset-0 z-50 flex flex-col bg-slate-950/75 sm:p-4 overscroll-contain"
      >
        <div
          className={`flex flex-col w-full mx-auto bg-white sm:rounded-2xl overflow-hidden shadow-2xl border border-slate-200 ${
            playerMode === 'full' ? 'flex-1 min-h-0 max-w-6xl' : 'max-h-[92dvh] max-w-2xl my-auto'
          }`}
        >
          <div className="shrink-0 flex items-center justify-between gap-2 px-3 sm:px-5 h-14 bg-white border-b border-slate-200">
            <div className="flex items-center gap-2 min-w-0">
              {isImageHomeworkHotspot ? (
                <Camera className="w-4 h-4 text-sky-600 shrink-0" />
              ) : isAudioHomeworkHotspot ? (
                <Mic className="w-4 h-4 text-sky-600 shrink-0" />
              ) : (
                <MonitorPlay className="w-4 h-4 text-sky-600 shrink-0" />
              )}
              <h2
                id="hotspot-modal-title"
                className="text-sm sm:text-base font-bold text-slate-900 truncate"
              >
                {hotspot.title}
              </h2>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label={closeAriaLabel}
              className="inline-flex items-center justify-center w-9 h-9 rounded-xl bg-slate-900 text-white hover:bg-slate-800 cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {renderAdminTestBar()}

          <div className="relative flex-1 min-h-0 overflow-y-auto bg-slate-50">
            {matchedVideoLesson ? (
              <Suspense
                fallback={
                  <ExerciseLazyFallback
                    label={loadingText(
                      'جارٍ تحميل مشغل الفيديو التفاعلي...',
                      'Loading interactive video player...',
                      'กำลังโหลดเครื่องเล่นวิดีโอแบบโต้ตอบ...'
                    )}
                  />
                }
              >
                <InteractiveVideoPlayer
                  lesson={matchedVideoLesson}
                  subscriber={effectiveSubscriber}
                  subscriberToken={effectiveSubscriberToken}
                  adminToken={adminToken}
                  mode={playerMode}
                  langOverride={canToggleAdminTest ? adminPreviewLang : undefined}
                />
              </Suspense>
            ) : (
              <div className="h-full min-h-[240px] flex flex-col items-center justify-center p-6 text-center space-y-2 text-slate-600">
                <MonitorPlay className="w-10 h-10 text-slate-300" />
                <p className="text-sm font-bold text-slate-800">
                  لم يُربَط درس بهذه النقطة بعد
                </p>
                <p className="text-xs text-slate-500 max-w-sm">
                  يمكن للمشرف إضافة الدروس من تبويب «الفيديو التفاعلي» ثم اختيار الدرس مباشرة في محرر التفاعلات.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // WORD MATCHING EXERCISE MODAL (title-only top bar)
  if (isMatchingHotspot) {
    return (
      <div
        dir={isRtlModal ? 'rtl' : 'ltr'}
        role="dialog"
        aria-modal="true"
        aria-labelledby="hotspot-modal-title"
        className="fixed inset-0 z-50 flex flex-col bg-slate-950/75 sm:p-4 overscroll-contain"
      >
        <div className="flex flex-col flex-1 min-h-0 max-w-5xl w-full mx-auto bg-slate-50 sm:rounded-2xl overflow-hidden shadow-2xl border border-slate-200">
          <div className="shrink-0 flex items-center justify-between gap-2 px-3 sm:px-5 h-14 bg-white border-b border-slate-200">
            <div className="flex items-center gap-2 min-w-0">
              <Puzzle className="w-4 h-4 text-sky-600 shrink-0" />
              <h2
                id="hotspot-modal-title"
                className="text-sm sm:text-base font-bold text-slate-900 truncate"
              >
                {hotspot.title}
              </h2>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label={closeAriaLabel}
              className="inline-flex items-center justify-center w-9 h-9 rounded-xl bg-slate-900 text-white hover:bg-slate-800 cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {renderAdminTestBar()}

          <div className="relative flex-1 min-h-0 overflow-y-auto bg-slate-50">
            {matchedMatchingEntry ? (
              <WordMatchingArena
                subject={matchedMatchingEntry.subject}
                exercise={matchedMatchingEntry.exercise}
                subscriber={effectiveSubscriber}
                subscriberToken={effectiveSubscriberToken}
                adminToken={adminToken}
                langOverride={canToggleAdminTest ? adminPreviewLang : undefined}
              />
            ) : (
              <div className="h-full min-h-[240px] flex flex-col items-center justify-center p-6 text-center space-y-2 text-slate-600">
                <Puzzle className="w-10 h-10 text-slate-300" />
                <p className="text-sm font-bold text-slate-800">
                  لم يُربَط تمرين مطابقة بهذه النقطة بعد
                </p>
                <p className="text-xs text-slate-500 max-w-sm">
                  يمكن للمشرف إضافة التمارين من تبويب «مطابقة الكلمات» ثم اختيار التمرين في محرر التفاعلات.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // DICTATION & REORDERING EXERCISE MODAL
  if (isDictationHotspot) {
    return (
      <div
        dir={isRtlModal ? 'rtl' : 'ltr'}
        role="dialog"
        aria-modal="true"
        aria-labelledby="hotspot-modal-title"
        className="fixed inset-0 z-50 flex flex-col bg-slate-950/75 sm:p-4 overscroll-contain"
      >
        <div className="flex flex-col flex-1 min-h-0 max-w-4xl w-full mx-auto bg-slate-50 sm:rounded-2xl overflow-hidden shadow-2xl border border-slate-200">
          <div className="shrink-0 flex items-center justify-between gap-2 px-3 sm:px-5 h-14 bg-white border-b border-slate-200">
            <div className="flex items-center gap-2 min-w-0">
              <Keyboard className="w-4 h-4 text-indigo-600 shrink-0" />
              <h2
                id="hotspot-modal-title"
                className="text-sm sm:text-base font-bold text-slate-900 truncate"
              >
                {hotspot.title}
              </h2>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label={closeAriaLabel}
              className="inline-flex items-center justify-center w-9 h-9 rounded-xl bg-slate-900 text-white hover:bg-slate-800 cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          {renderAdminTestBar()}

          <div className="relative flex-1 min-h-0 overflow-y-auto bg-slate-50">
            {matchedDictationEntry ? (
              <Suspense
                fallback={
                  <ExerciseLazyFallback
                    label={loadingText(
                      'جارٍ تحميل تمرين الإملاء...',
                      'Loading dictation exercise...',
                      'กำลังโหลดแบบฝึกหัดเขียนตามคำบอก...'
                    )}
                  />
                }
              >
                <DictationArena
                  subject={matchedDictationEntry.subject}
                  exercise={matchedDictationEntry.exercise}
                  subscriber={effectiveSubscriber}
                  subscriberToken={effectiveSubscriberToken}
                  adminToken={adminToken}
                  langOverride={canToggleAdminTest ? adminPreviewLang : undefined}
                />
              </Suspense>
            ) : (
              <div className="h-full min-h-[240px] flex flex-col items-center justify-center p-6 text-center space-y-2 text-slate-600">
                <Keyboard className="w-10 h-10 text-slate-300" />
                <p className="text-sm font-bold text-slate-800">
                  لم يُربَط تمرين إملاء وترتيب بهذه النقطة بعد
                </p>
                <p className="text-xs text-slate-500 max-w-sm">
                  يمكن للمشرف إضافة التمارين من تبويب «الإملاء والترتيب» ثم اختيار التمرين في محرر التفاعلات.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // PRONUNCIATION & VOCABULARY CARD MODAL
  if (isPronunciationHotspot) {
    return (
      <div
        dir={isRtlModal ? 'rtl' : 'ltr'}
        role="dialog"
        aria-modal="true"
        aria-labelledby="hotspot-modal-title"
        className="fixed inset-0 z-50 flex flex-col bg-slate-950/75 sm:p-4 overscroll-contain"
      >
        <div className="flex flex-col flex-1 min-h-0 max-w-3xl w-full mx-auto bg-slate-50 sm:rounded-2xl overflow-hidden shadow-2xl border border-slate-200">
          <div className="shrink-0 flex items-center justify-between gap-2 px-3 sm:px-5 h-14 bg-white border-b border-slate-200">
            <div className="flex items-center gap-2 min-w-0">
              <Mic className="w-4 h-4 text-teal-600 shrink-0" />
              <h2
                id="hotspot-modal-title"
                className="text-sm sm:text-base font-bold text-slate-900 truncate"
              >
                {hotspot.title}
              </h2>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label={closeAriaLabel}
              className="inline-flex items-center justify-center w-9 h-9 rounded-xl bg-slate-900 text-white hover:bg-slate-800 cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          {renderAdminTestBar()}

          <div className="relative flex-1 min-h-0 overflow-y-auto bg-slate-50">
            {matchedPronunciationEntry ? (
              <Suspense
                fallback={
                  <ExerciseLazyFallback
                    label={loadingText(
                      'جارٍ تحميل بطاقة النطق...',
                      'Loading pronunciation card...',
                      'กำลังโหลดการ์ดออกเสียง...'
                    )}
                  />
                }
              >
                <PronunciationArena
                  subject={matchedPronunciationEntry.subject}
                  card={matchedPronunciationEntry.card}
                  subscriber={effectiveSubscriber}
                  subscriberToken={effectiveSubscriberToken}
                  adminToken={adminToken}
                  langOverride={canToggleAdminTest ? adminPreviewLang : undefined}
                />
              </Suspense>
            ) : (
              <div className="h-full min-h-[240px] flex flex-col items-center justify-center p-6 text-center space-y-2 text-slate-600">
                <Mic className="w-10 h-10 text-slate-300" />
                <p className="text-sm font-bold text-slate-800">
                  لم تُربَط بطاقة نطق ومفردات بهذه النقطة بعد
                </p>
                <p className="text-xs text-slate-500 max-w-sm">
                  يمكن للمشرف إضافة البطاقات من تبويب «النطق والمفردات» ثم اختيار البطاقة في محرر التفاعلات.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // CATCH CHALLENGE AR MODAL
  if (isCatchHotspot) {
    return (
      <div
        dir={isRtlModal ? 'rtl' : 'ltr'}
        role="dialog"
        aria-modal="true"
        aria-labelledby="hotspot-modal-title"
        className="fixed inset-0 z-50 flex flex-col bg-slate-950/75 sm:p-4 overscroll-contain"
      >
        <div className="flex flex-col flex-1 min-h-0 max-w-3xl w-full mx-auto bg-slate-50 sm:rounded-2xl overflow-hidden shadow-2xl border border-slate-200">
          <div className="shrink-0 flex items-center justify-between gap-2 px-3 sm:px-5 h-14 bg-white border-b border-slate-200">
            <div className="flex items-center gap-2 min-w-0">
              <Crosshair className="w-4 h-4 text-sky-600 shrink-0" />
              <h2
                id="hotspot-modal-title"
                className="text-sm sm:text-base font-bold text-slate-900 truncate"
              >
                {hotspot.title}
              </h2>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label={closeAriaLabel}
              className="inline-flex items-center justify-center w-9 h-9 rounded-xl bg-slate-900 text-white hover:bg-slate-800 cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          {renderAdminTestBar()}

          <div className="relative flex-1 min-h-0 overflow-y-auto p-3 sm:p-5 bg-slate-50">
            {matchedCatchEntry ? (
              <Suspense
                fallback={
                  <ExerciseLazyFallback
                    label={loadingText(
                      'جارٍ تحميل تحدي الصيد AR...',
                      'Loading AR catch challenge...',
                      'กำลังโหลดเกมจับคำ AR...'
                    )}
                  />
                }
              >
                <CatchArena
                  subject={matchedCatchEntry.subject}
                  exercise={matchedCatchEntry.exercise}
                  subscriber={effectiveSubscriber}
                  subscriberToken={effectiveSubscriberToken}
                  isPreview={Boolean(adminToken && effectiveSubscriber?.id === 'ADMIN')}
                  langOverride={canToggleAdminTest ? adminPreviewLang : undefined}
                />
              </Suspense>
            ) : (
              <div className="h-full min-h-[240px] flex flex-col items-center justify-center p-6 text-center space-y-2 text-slate-600">
                <Crosshair className="w-10 h-10 text-slate-300" />
                <p className="text-sm font-bold text-slate-800">
                  لم يُربَط تمرين تحدي صيد بهذه النقطة بعد
                </p>
                <p className="text-xs text-slate-500 max-w-sm">
                  يمكن للمشرف إضافة التمارين من تبويب «تحدي الصيد» ثم اختيار التمرين في محرر التفاعلات.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // WRITING AR MODAL
  if (isWritingHotspot) {
    return (
      <div
        dir={isRtlModal ? 'rtl' : 'ltr'}
        role="dialog"
        aria-modal="true"
        aria-labelledby="hotspot-modal-title"
        className="fixed inset-0 z-50 flex flex-col bg-slate-950/75 sm:p-4 overscroll-contain"
      >
        <div className="flex flex-col flex-1 min-h-0 max-w-3xl w-full mx-auto bg-slate-50 sm:rounded-2xl overflow-hidden shadow-2xl border border-slate-200">
          <div className="shrink-0 flex items-center justify-between gap-2 px-3 sm:px-5 h-14 bg-white border-b border-slate-200">
            <div className="flex items-center gap-2 min-w-0">
              <PenTool className="w-4 h-4 text-violet-600 shrink-0" />
              <h2
                id="hotspot-modal-title"
                className="text-sm sm:text-base font-bold text-slate-900 truncate"
              >
                {hotspot.title}
              </h2>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label={closeAriaLabel}
              className="inline-flex items-center justify-center w-9 h-9 rounded-xl bg-slate-900 text-white hover:bg-slate-800 cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          {renderAdminTestBar()}

          <div className="relative flex-1 min-h-0 overflow-y-auto p-3 sm:p-5 bg-slate-50">
            {matchedWritingEntry ? (
              <Suspense
                fallback={
                  <ExerciseLazyFallback
                    label={loadingText(
                      'جارٍ تحميل لوحة الكتابة AR...',
                      'Loading AR writing board...',
                      'กำลังโหลดกระดานเขียน AR...'
                    )}
                  />
                }
              >
                <WritingArena
                  subject={matchedWritingEntry.subject}
                  lesson={matchedWritingEntry.lesson}
                  subscriber={effectiveSubscriber}
                  subscriberToken={effectiveSubscriberToken}
                  isPreview={Boolean(adminToken && effectiveSubscriber?.id === 'ADMIN')}
                  langOverride={canToggleAdminTest ? adminPreviewLang : undefined}
                />
              </Suspense>
            ) : (
              <div className="h-full min-h-[240px] flex flex-col items-center justify-center p-6 text-center space-y-2 text-slate-600">
                <PenTool className="w-10 h-10 text-slate-300" />
                <p className="text-sm font-bold text-slate-800">
                  لم يُربَط درس كتابة بهذه النقطة بعد
                </p>
                <p className="text-xs text-slate-500 max-w-sm">
                  يمكن للمشرف إضافة الدروس من تبويب «الكتابة AR» ثم اختيار الدرس في محرر التفاعلات.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // FRAMELESS SEMI-TRANSPARENT 3D VIEWER (Top bar only, book softly visible behind model)
  if (isFrameless3d && resolvedModel3d) {
    return (
      <>
        <div
          dir={isRtlModal ? 'rtl' : 'ltr'}
          role="dialog"
          aria-modal="true"
          aria-labelledby="hotspot-modal-title"
          className={`fixed inset-0 z-50 flex flex-col overscroll-contain transition-colors duration-200 ${
            transparent3d ? 'bg-slate-950/28' : 'bg-slate-100'
          }`}
        >
          {/* Floating Minimal Top Bar Only */}
          <div className="shrink-0 z-20 flex items-center justify-between gap-2 px-3 sm:px-5 h-14 bg-white/95 border-b border-slate-200/90 shadow-sm">
            <div className="flex items-center gap-2 min-w-0">
              <Box className="w-4 h-4 text-sky-600 shrink-0" />
              <h2
                id="hotspot-modal-title"
                className="text-sm sm:text-base font-bold text-slate-900 truncate"
              >
                {hsTitle}
              </h2>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setTransparent3d((v) => !v)}
                title={transparent3d ? ht('solid_label') : ht('transparent_label')}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                {transparent3d ? (
                  <Layers className="w-3.5 h-3.5 text-sky-600" />
                ) : (
                  <Eye className="w-3.5 h-3.5 text-sky-600" />
                )}
                <span className="hidden sm:inline">
                  {transparent3d ? ht('transparent_label') : ht('solid_label')}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setAutoRotate3d((v) => !v)}
                title={ht('auto_rotate')}
                aria-label={ht('auto_rotate')}
                className={`inline-flex items-center justify-center w-8 h-8 rounded-lg border text-xs cursor-pointer ${
                  autoRotate3d
                    ? 'bg-sky-600 text-white border-sky-600'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                <RotateCw className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                onClick={() => modelViewerRef.current?.resetView()}
                title={ht('reset_view')}
                aria-label={ht('reset_view')}
                className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                onClick={onClose}
                aria-label={closeAriaLabel}
                className="inline-flex items-center justify-center w-9 h-9 rounded-xl bg-slate-900 text-white hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {renderAdminTestBar()}

          {/* Unboxed Full-Viewport 3D Canvas */}
          <div className="relative flex-1 min-h-0">
            <Model3DViewer
              ref={modelViewerRef}
              src={resolvedModel3d.src}
              title={hsTitle}
              transparent={transparent3d}
              frameless
              hideInternalToolbar
              autoRotate={autoRotate3d}
              onAutoRotateChange={setAutoRotate3d}
              onLoadingStateChange={setModelState}
              abortSignal={abortController.signal}
            />

            {modelState.error && (
              <div className="absolute inset-0 flex items-center justify-center p-4">
                <div className="max-w-sm rounded-2xl bg-white border border-red-200 p-5 text-center space-y-3 shadow-xl">
                  <p className="text-sm font-bold text-red-700">{modelState.error}</p>
                  {hotspot.model3dUrl && (
                    <a
                      href={hotspot.model3dUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-700 underline"
                    >
                      <span>{ht('open_new_tab')}</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
              </div>
            )}

            {!modelState.loading && !modelState.error && (
              <div className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 px-3 py-1.5 rounded-xl bg-slate-900/75 text-white text-[11px] font-medium whitespace-nowrap">
                {ht('drag_hint')}
              </div>
            )}
          </div>
        </div>

        {blocking3dLoader}
      </>
    );
  }

  return (
    <>
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-3 sm:p-4 backdrop-blur-[2px] overscroll-contain touch-pan-y"
        onClick={onClose}
        role="dialog"
        aria-modal="true"
        aria-labelledby="hotspot-modal-title"
      >
        <div
          className="relative w-full max-w-3xl max-h-[90vh] overflow-y-auto overscroll-contain rounded-2xl bg-white border border-slate-200 shadow-2xl"
          onClick={(e) => e.stopPropagation()}
          dir={isRtlModal ? 'rtl' : 'ltr'}
        >
          <div className="sticky top-0 z-10 flex items-center justify-between gap-4 px-6 py-4 bg-white border-b border-slate-200">
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-xs text-slate-500">
                <span className="font-mono tabular-nums">{ht('page_label')} {hotspot.pageNumber}</span>
                <span aria-hidden="true">·</span>
                <span>{ht('card_badge')}</span>
              </div>
              <h2
                id="hotspot-modal-title"
                className="text-lg sm:text-xl font-bold text-slate-900 truncate mt-0.5"
              >
                {hsTitle}
              </h2>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label={closeAriaLabel}
              className="w-10 h-10 inline-flex items-center justify-center rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors shrink-0 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {renderAdminTestBar()}

          <div className="p-6 space-y-6">
            {hsDesc && (
              <p className="text-[15px] leading-relaxed text-slate-700">{hsDesc}</p>
            )}

            {images.length > 0 && activeImg && (
              <section className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                    <ImageIcon className="w-4 h-4 text-sky-600" />
                    <span>{ht('images_heading')} ({images.length})</span>
                  </h3>
                  {workingImageUrls[selectedImageIdx] && (
                    <button
                      type="button"
                      onClick={() => setZoomedImageUrl(workingImageUrls[selectedImageIdx])}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-sky-700 hover:text-sky-900 cursor-pointer"
                    >
                      <Maximize2 className="w-3.5 h-3.5" />
                      <span>{ht('zoom_fullscreen')}</span>
                    </button>
                  )}
                </div>

                <div className="relative rounded-xl border border-slate-200 bg-slate-50 overflow-hidden">
                  <ResilientImage
                    key={`${selectedImageIdx}-${activeImg.url}`}
                    src={activeImg.url}
                    alt={hsImgCaption(selectedImageIdx, activeImg.caption) || hsTitle}
                    onLoadedSrc={(workingSrc) => {
                      setWorkingImageUrls((prev) => ({ ...prev, [selectedImageIdx]: workingSrc }));
                      setMediaPending(false);
                    }}
                    onAllFailed={() => setMediaPending(false)}
                    onClick={() => {
                      const url = workingImageUrls[selectedImageIdx];
                      if (url) setZoomedImageUrl(url);
                    }}
                    className="w-full max-h-[380px] object-contain mx-auto cursor-zoom-in"
                  />
                  {activeImg.caption && (
                    <div className="px-4 py-2.5 bg-white border-t border-slate-200 text-xs text-slate-600">
                      {hsImgCaption(selectedImageIdx, activeImg.caption)}
                    </div>
                  )}
                </div>

                {images.length > 1 && (
                  <div className="flex items-center gap-2 overflow-x-auto pb-1">
                    {images.map((img, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => setSelectedImageIdx(idx)}
                        className={`shrink-0 w-20 h-14 rounded-lg overflow-hidden border-2 transition-all cursor-pointer ${
                          idx === selectedImageIdx
                            ? 'border-sky-600 ring-2 ring-sky-600/20'
                            : 'border-slate-200 opacity-75 hover:opacity-100'
                        }`}
                      >
                        <ResilientImage
                          src={img.url}
                          alt={hsImgCaption(idx, img.caption) || `${idx + 1}`}
                          compactFallback
                          className="w-full h-full object-cover"
                        />
                      </button>
                    ))}
                  </div>
                )}
              </section>
            )}

            {resolvedVideo && (
              <section className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                    <Play className="w-4 h-4 text-sky-600" />
                    <span>{ht('video_heading')}</span>
                  </h3>
                  {resolvedVideo.provider === 'drive' && hotspot.videoUrl && (
                    <a
                      href={hotspot.videoUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-medium text-sky-700 hover:text-sky-900"
                    >
                      <span>{ht('open_new_tab')}</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
                <div className="aspect-video w-full rounded-xl overflow-hidden border border-slate-200 bg-slate-950">
                  {resolvedVideo.mode === 'iframe' ? (
                    <iframe
                      src={resolvedVideo.src}
                      title={hsTitle}
                      onLoad={() => setMediaPending(false)}
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                      allowFullScreen
                      className="w-full h-full border-0"
                    />
                  ) : (
                    <video
                      controls
                      onLoadedData={() => setMediaPending(false)}
                      onCanPlay={() => setMediaPending(false)}
                      onError={() => setMediaPending(false)}
                      className="w-full h-full"
                      src={resolvedVideo.src}
                    >
                      {ht('video_unsupported')}
                    </video>
                  )}
                </div>
              </section>
            )}

            {resolvedAudio && (
              <section className="space-y-2.5">
                <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                  <Headphones className="w-4 h-4 text-sky-600" />
                  <span>{ht('audio_heading')}</span>
                </h3>
                <div className="p-4 rounded-xl border border-slate-200 bg-slate-50 space-y-2">
                  <audio
                    controls
                    preload="metadata"
                    src={resolvedAudio}
                    onLoadedMetadata={() => setMediaPending(false)}
                    onCanPlay={() => setMediaPending(false)}
                    onError={() => {
                      setAudioError(true);
                      setMediaPending(false);
                    }}
                    className="w-full"
                  />
                  {audioError && (
                    <p className="text-xs text-amber-700">
                      {ht('audio_error')}
                    </p>
                  )}
                </div>
              </section>
            )}

            {resolvedModel3d && (
              <section className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                    <Box className="w-4 h-4 text-sky-600" />
                    <span>{ht('model3d_heading')}</span>
                  </h3>
                  {resolvedModel3d.provider === 'drive' && hotspot.model3dUrl && (
                    <a
                      href={hotspot.model3dUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-medium text-sky-700 hover:text-sky-900"
                    >
                      <span>{ht('open_file')}</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
                {resolvedModel3d.mode === 'iframe' ? (
                  <div className="aspect-video w-full rounded-xl overflow-hidden border border-slate-200 bg-slate-950">
                    <iframe
                      src={resolvedModel3d.src}
                      title={hsTitle}
                      onLoad={() => setMediaPending(false)}
                      allow="autoplay; fullscreen; xr-spatial-tracking"
                      allowFullScreen
                      className="w-full h-full border-0"
                    />
                  </div>
                ) : (
                  <Model3DViewer
                    ref={modelViewerRef}
                    src={resolvedModel3d.src}
                    title={hsTitle}
                    transparent={false}
                    onLoadingStateChange={setModelState}
                    abortSignal={abortController.signal}
                  />
                )}
              </section>
            )}

            {hotspot.exercise && safeExerciseUrl && (
              <section className="p-4 rounded-xl border border-slate-200 bg-slate-900 text-white">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="text-base font-bold">{hsExerciseLabel}</div>
                  <a
                    href={safeExerciseUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
                  >
                    <span>{ht('open_link')}</span>
                    <ExternalLink className="w-4 h-4" />
                  </a>
                </div>
              </section>
            )}

            {hotspot.kind === 'external_link' && hotspot.externalUrl?.trim() && (
              <section className="p-4 sm:p-5 rounded-2xl bg-teal-50 border border-teal-200">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <div className="text-sm font-bold text-teal-950">
                      {hsTitle || 'رابط خارجي مباشر'}
                    </div>
                    <div className="text-[11px] font-mono text-teal-800 truncate" dir="ltr">
                      {hotspot.externalUrl.trim()}
                    </div>
                    <p className="text-[11px] text-teal-700">
                      في الكتاب الفعلي يفتح هذا الرابط مباشرة مع حفظ الصفحة لزر الرجوع في الجوال.
                    </p>
                  </div>
                  <a
                    href={
                      /^https?:\/\//i.test(hotspot.externalUrl.trim())
                        ? hotspot.externalUrl.trim()
                        : `https://${hotspot.externalUrl.trim()}`
                    }
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
                  >
                    <span>{ht('open_link') || 'فتح الرابط'}</span>
                    <ExternalLink className="w-4 h-4" />
                  </a>
                </div>
              </section>
            )}
          </div>
        </div>

        {zoomedImageUrl && (
          <div
            className="fixed inset-0 z-[60] bg-slate-950/90 flex items-center justify-center p-4"
            onClick={(e) => {
              e.stopPropagation();
              setZoomedImageUrl(null);
            }}
          >
            <button
              type="button"
              onClick={() => setZoomedImageUrl(null)}
              aria-label={ht('zoom_out')}
              className="absolute top-4 left-4 w-11 h-11 rounded-xl bg-white/10 text-white hover:bg-white/20 inline-flex items-center justify-center cursor-pointer"
            >
              <Minimize2 className="w-5 h-5" />
            </button>
            <img
              src={zoomedImageUrl}
              alt={hsTitle}
              referrerPolicy="no-referrer"
              className="max-w-full max-h-[90vh] object-contain rounded-lg shadow-2xl"
            />
          </div>
        )}
      </div>

      {blocking3dLoader}
    </>
  );
}
