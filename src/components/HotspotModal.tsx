import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Box,
  ExternalLink,
  Eye,
  Headphones,
  Image as ImageIcon,
  Layers,
  Maximize2,
  Minimize2,
  MonitorPlay,
  Play,
  RotateCcw,
  RotateCw,
  X,
} from 'lucide-react';
import type { HotspotItem, SubscriberProfile } from '../types/flipbook';
import { resolveAudioUrl, resolveModel3dSource, resolveVideoSource } from '../utils/mediaLinks';
import { buildSpokeExerciseUrl, buildSpokeVideoUrl } from '../utils/spokeLinks';
import Model3DViewer, {
  type Model3DLoadingState,
  type Model3DViewerHandle,
} from './Model3DViewer';
import ResilientImage from './ResilientImage';

interface HotspotModalProps {
  hotspot: HotspotItem | null;
  onClose: () => void;
  spokeAppUrl?: string;
  subscriber?: SubscriberProfile | null;
}

const EXERCISE_TYPE_LABELS: Record<string, string> = {
  arWriting: 'سبورة الخط العربي التفاعلية (WritingArena)',
  dictation: 'تمرين الإملاء الصوتي (DictationArena)',
  matching: 'تمرين مطابقة الكلمات (WordMatchingArena)',
  catch: 'لعبة التقاط الحروف (CatchArena)',
  video: 'الفيديو التفاعلي (InteractiveVideoArena)',
  custom: 'رابط تمرين مخصص',
};

export default function HotspotModal({
  hotspot,
  onClose,
  spokeAppUrl,
  subscriber,
}: HotspotModalProps) {
  const [selectedImageIdx, setSelectedImageIdx] = useState(0);
  const [workingImageUrls, setWorkingImageUrls] = useState<Record<number, string>>({});
  const [zoomedImageUrl, setZoomedImageUrl] = useState<string | null>(null);
  const [audioError, setAudioError] = useState(false);
  const [inlineSpokeUrl, setInlineSpokeUrl] = useState<string | null>(null);

  const [transparent3d, setTransparent3d] = useState(true);
  const [autoRotate3d, setAutoRotate3d] = useState(false);
  const [mediaPending, setMediaPending] = useState(false);
  const [modelState, setModelState] = useState<Model3DLoadingState>({
    loading: false,
    progress: null,
    error: null,
  });

  const modelViewerRef = useRef<Model3DViewerHandle | null>(null);
  const abortController = useMemo(() => new AbortController(), [hotspot?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const images = hotspot?.images || [];
  const activeImg = images[selectedImageIdx];
  const resolvedVideo = resolveVideoSource(hotspot?.videoUrl);
  const resolvedAudio = resolveAudioUrl(hotspot?.audioUrl);
  const resolvedModel3d = resolveModel3dSource(hotspot?.model3dUrl);
  const isSpokeVideoHotspot = hotspot?.kind === 'spoke_video';
  const spokeVideoUrl = useMemo(
    () => (isSpokeVideoHotspot ? buildSpokeVideoUrl(spokeAppUrl, subscriber) : null),
    [isSpokeVideoHotspot, spokeAppUrl, subscriber]
  );
  const resolvedExercise = useMemo(
    () =>
      hotspot?.exercise
        ? buildSpokeExerciseUrl(hotspot.exercise, spokeAppUrl, subscriber)
        : null,
    [hotspot?.exercise, spokeAppUrl, subscriber]
  );

  const activeSpokeIframeUrl = inlineSpokeUrl || spokeVideoUrl;

  const hasNonGlbMedia = Boolean(
    hotspot &&
      (isSpokeVideoHotspot ||
        images.length > 0 ||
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
    setInlineSpokeUrl(null);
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

  const pendingMediaLabel = activeSpokeIframeUrl
    ? 'جارٍ فتح الفيديو التفاعلي من spoke-2'
    : resolvedModel3d?.mode === 'iframe'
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

  const openInlineSpokeFrame = (url: string) => {
    setMediaPending(true);
    setInlineSpokeUrl(url);
    window.setTimeout(() => setMediaPending(false), 5500);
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

  // FULL-HEIGHT EMBEDDED SPOKE-2 WINDOW (unmodified Interactive Video / exercise iframe)
  if (activeSpokeIframeUrl) {
    return (
      <>
        <div
          dir="rtl"
          role="dialog"
          aria-modal="true"
          aria-labelledby="hotspot-modal-title"
          className="fixed inset-0 z-50 flex flex-col bg-slate-950/75 sm:p-4 overscroll-contain"
        >
          <div className="flex flex-col flex-1 min-h-0 w-full max-w-6xl mx-auto bg-white sm:rounded-2xl overflow-hidden shadow-2xl border border-slate-200">
            <div className="shrink-0 flex items-center justify-between gap-2 px-3 sm:px-5 h-14 bg-white border-b border-slate-200">
              <div className="flex items-center gap-2 min-w-0">
                <MonitorPlay className="w-4 h-4 text-sky-600 shrink-0" />
                <div className="min-w-0">
                  <h2
                    id="hotspot-modal-title"
                    className="text-sm sm:text-base font-bold text-slate-900 truncate"
                  >
                    {hotspot.title}
                  </h2>
                  <p className="text-[11px] text-slate-500 truncate">
                    {subscriber
                      ? `spoke-2 · ${subscriber.name} (#${subscriber.id})`
                      : 'نافذة spoke-2 التفاعلية'}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {inlineSpokeUrl && !isSpokeVideoHotspot && (
                  <button
                    type="button"
                    onClick={() => {
                      setInlineSpokeUrl(null);
                      setMediaPending(false);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    رجوع للبطاقة
                  </button>
                )}
                <a
                  href={activeSpokeIframeUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-sky-700 hover:bg-sky-50"
                >
                  <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                  <span className="hidden sm:inline">نافذة مستقلة</span>
                </a>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="إغلاق"
                  className="inline-flex items-center justify-center w-9 h-9 rounded-xl bg-slate-900 text-white hover:bg-slate-800 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {!subscriber && (
              <div className="shrink-0 px-4 py-2 bg-amber-50 border-b border-amber-200 text-xs text-amber-800">
                وضع المعاينة: عند فتح الكتاب بحساب مشترك ستُمرَّر بياناته تلقائياً لتُسجَّل الإجابات مباشرة في ورقة spoke-2.
              </div>
            )}

            <div className="relative flex-1 min-h-0 bg-slate-50">
              <iframe
                src={activeSpokeIframeUrl}
                title={hotspot.title}
                onLoad={() => setMediaPending(false)}
                allow="camera; microphone; fullscreen; autoplay; clipboard-write"
                allowFullScreen
                className="w-full h-full border-0"
              />
            </div>
          </div>
        </div>

        {blocking3dLoader}
      </>
    );
  }

  // FRAMELESS SEMI-TRANSPARENT 3D VIEWER (Top bar only, book softly visible behind model)
  if (isFrameless3d && resolvedModel3d) {
    return (
      <>
        <div
          dir="rtl"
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
                {hotspot.title}
              </h2>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setTransparent3d((v) => !v)}
                title={transparent3d ? 'تحويل إلى خلفية صلبة' : 'تحويل إلى عرض شفاف فوق الكتاب'}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                {transparent3d ? (
                  <Layers className="w-3.5 h-3.5 text-sky-600" />
                ) : (
                  <Eye className="w-3.5 h-3.5 text-sky-600" />
                )}
                <span className="hidden sm:inline">
                  {transparent3d ? 'شفاف' : 'صلب'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setAutoRotate3d((v) => !v)}
                title="دوران تلقائي"
                aria-label="دوران تلقائي"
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
                title="إعادة ضبط الزاوية"
                aria-label="إعادة ضبط الزاوية"
                className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                onClick={onClose}
                aria-label="إغلاق"
                className="inline-flex items-center justify-center w-9 h-9 rounded-xl bg-slate-900 text-white hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Unboxed Full-Viewport 3D Canvas */}
          <div className="relative flex-1 min-h-0">
            <Model3DViewer
              ref={modelViewerRef}
              src={resolvedModel3d.src}
              title={hotspot.title}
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
                      <span>فتح الملف في نافذة جديدة</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
              </div>
            )}

            {!modelState.loading && !modelState.error && (
              <div className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 px-3 py-1.5 rounded-xl bg-slate-900/75 text-white text-[11px] font-medium whitespace-nowrap">
                اسحب للتدوير · قرّب بالإصبعين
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
          dir="rtl"
        >
          <div className="sticky top-0 z-10 flex items-center justify-between gap-4 px-6 py-4 bg-white border-b border-slate-200">
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-xs text-slate-500">
                <span className="font-mono tabular-nums">صفحة {hotspot.pageNumber}</span>
                <span aria-hidden="true">·</span>
                <span>بطاقة تفاعلية</span>
              </div>
              <h2
                id="hotspot-modal-title"
                className="text-lg sm:text-xl font-bold text-slate-900 truncate mt-0.5"
              >
                {hotspot.title}
              </h2>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="إغلاق"
              className="w-10 h-10 inline-flex items-center justify-center rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors shrink-0 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="p-6 space-y-6">
            {hotspot.description && (
              <p className="text-[15px] leading-relaxed text-slate-700">{hotspot.description}</p>
            )}

            {images.length > 0 && activeImg && (
              <section className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                    <ImageIcon className="w-4 h-4 text-sky-600" />
                    <span>الصور التوضيحية ({images.length})</span>
                  </h3>
                  {workingImageUrls[selectedImageIdx] && (
                    <button
                      type="button"
                      onClick={() => setZoomedImageUrl(workingImageUrls[selectedImageIdx])}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-sky-700 hover:text-sky-900 cursor-pointer"
                    >
                      <Maximize2 className="w-3.5 h-3.5" />
                      <span>تكبير ملء الشاشة</span>
                    </button>
                  )}
                </div>

                <div className="relative rounded-xl border border-slate-200 bg-slate-50 overflow-hidden">
                  <ResilientImage
                    key={`${selectedImageIdx}-${activeImg.url}`}
                    src={activeImg.url}
                    alt={activeImg.caption || hotspot.title}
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
                      {activeImg.caption}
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
                          alt={img.caption || `صورة ${idx + 1}`}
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
                    <span>فيديو الشرح</span>
                  </h3>
                  {resolvedVideo.provider === 'drive' && hotspot.videoUrl && (
                    <a
                      href={hotspot.videoUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-medium text-sky-700 hover:text-sky-900"
                    >
                      <span>فتح في نافذة جديدة</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
                <div className="aspect-video w-full rounded-xl overflow-hidden border border-slate-200 bg-slate-950">
                  {resolvedVideo.mode === 'iframe' ? (
                    <iframe
                      src={resolvedVideo.src}
                      title={hotspot.title}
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
                      المتصفح لا يدعم تشغيل الفيديو.
                    </video>
                  )}
                </div>
              </section>
            )}

            {resolvedAudio && (
              <section className="space-y-2.5">
                <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                  <Headphones className="w-4 h-4 text-sky-600" />
                  <span>الشرح الصوتي</span>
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
                      تعذر تشغيل الملف الصوتي مباشرة. إذا كان من Google Drive تأكد من مشاركته للعامة ("أي شخص لديه الرابط").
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
                    <span>نموذج ثلاثي الأبعاد (3D)</span>
                  </h3>
                  {resolvedModel3d.provider === 'drive' && hotspot.model3dUrl && (
                    <a
                      href={hotspot.model3dUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-medium text-sky-700 hover:text-sky-900"
                    >
                      <span>فتح الملف</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
                {resolvedModel3d.mode === 'iframe' ? (
                  <div className="aspect-video w-full rounded-xl overflow-hidden border border-slate-200 bg-slate-950">
                    <iframe
                      src={resolvedModel3d.src}
                      title={hotspot.title}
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
                    title={hotspot.title}
                    transparent={false}
                    onLoadingStateChange={setModelState}
                    abortSignal={abortController.signal}
                  />
                )}
              </section>
            )}

            {hotspot.exercise && resolvedExercise && (
              <section className="p-4 rounded-xl border border-slate-200 bg-slate-900 text-white space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="text-xs text-sky-300 font-medium">
                      ربط مباشر مع منصة spoke-2
                    </div>
                    <div className="text-base font-bold mt-0.5">{hotspot.exercise.label}</div>
                    <div className="text-xs text-slate-300 mt-1">
                      {EXERCISE_TYPE_LABELS[hotspot.exercise.exerciseType] || hotspot.exercise.exerciseType}
                      {hotspot.exercise.lessonId ? ` · ${hotspot.exercise.lessonId}` : ''}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {resolvedExercise.url && resolvedExercise.isSpokeOrigin && (
                      <button
                        type="button"
                        onClick={() => openInlineSpokeFrame(resolvedExercise.url!)}
                        className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer"
                      >
                        <MonitorPlay className="w-4 h-4" />
                        <span>فتح داخل الكتاب</span>
                      </button>
                    )}
                    {resolvedExercise.url && (
                      <a
                        href={resolvedExercise.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={`inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold transition-colors whitespace-nowrap ${
                          resolvedExercise.isSpokeOrigin
                            ? 'bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-700'
                            : 'bg-sky-600 hover:bg-sky-500 text-white'
                        }`}
                      >
                        <span>نافذة مستقلة</span>
                        <ExternalLink className="w-4 h-4" />
                      </a>
                    )}
                  </div>
                </div>
                {!resolvedExercise.url && (
                  <p className="text-xs text-amber-300">
                    لم يتم إضافة رابط صالح لهذا التمرين المخصص بعد.
                  </p>
                )}
                {resolvedExercise.url &&
                  resolvedExercise.isSpokeOrigin &&
                  !resolvedExercise.directModeSupported && (
                    <p className="text-xs text-slate-300 leading-relaxed">
                      سيفتح حسابك في spoke-2 مباشرة لاختيار التمرين المطلوب (بدون تعديل على كود المنصة).
                    </p>
                  )}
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
              aria-label="تصغير الصورة"
              className="absolute top-4 left-4 w-11 h-11 rounded-xl bg-white/10 text-white hover:bg-white/20 inline-flex items-center justify-center cursor-pointer"
            >
              <Minimize2 className="w-5 h-5" />
            </button>
            <img
              src={zoomedImageUrl}
              alt={hotspot.title}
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
