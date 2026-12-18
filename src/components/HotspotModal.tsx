import { useEffect, useState } from 'react';
import {
  Box,
  ExternalLink,
  Headphones,
  Image as ImageIcon,
  Maximize2,
  Minimize2,
  Play,
  X,
} from 'lucide-react';
import type { HotspotItem } from '../types/flipbook';
import { resolveAudioUrl, resolveModel3dSource, resolveVideoSource } from '../utils/mediaLinks';
import Model3DViewer from './Model3DViewer';
import ResilientImage from './ResilientImage';

interface HotspotModalProps {
  hotspot: HotspotItem | null;
  onClose: () => void;
}

const EXERCISE_TYPE_LABELS: Record<string, string> = {
  arWriting: 'سبورة الخط العربي التفاعلية (WritingArena)',
  dictation: 'تمرين الإملاء الصوتي (DictationArena)',
  matching: 'تمرين مطابقة الكلمات (WordMatchingArena)',
  catch: 'لعبة التقاط الحروف (CatchArena)',
  video: 'الفيديو التفاعلي (InteractiveVideoArena)',
  custom: 'رابط تمرين مخصص',
};

export default function HotspotModal({ hotspot, onClose }: HotspotModalProps) {
  const [selectedImageIdx, setSelectedImageIdx] = useState(0);
  const [workingImageUrls, setWorkingImageUrls] = useState<Record<number, string>>({});
  const [zoomedImageUrl, setZoomedImageUrl] = useState<string | null>(null);
  const [audioError, setAudioError] = useState(false);
  const [exerciseToast, setExerciseToast] = useState<string | null>(null);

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

  const images = hotspot.images || [];
  const activeImg = images[selectedImageIdx];
  const resolvedVideo = resolveVideoSource(hotspot.videoUrl);
  const resolvedAudio = resolveAudioUrl(hotspot.audioUrl);
  const resolvedModel3d = resolveModel3dSource(hotspot.model3dUrl);

  const handleExerciseClick = () => {
    const typeLabel =
      EXERCISE_TYPE_LABELS[hotspot.exercise?.exerciseType || 'arWriting'] || 'تمرين المنصة';
    setExerciseToast(
      `معاينة الربط مع spoke-2: سيتم توجيه الطالب مباشرة إلى (${typeLabel}) للدرس "${hotspot.exercise?.lessonId || 'الافتراضي'}" عند الدمج داخل المنصة.`
    );
  };

  return (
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
                  onLoadedSrc={(workingSrc) =>
                    setWorkingImageUrls((prev) => ({ ...prev, [selectedImageIdx]: workingSrc }))
                  }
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
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                    className="w-full h-full border-0"
                  />
                ) : (
                  <video controls className="w-full h-full" src={resolvedVideo.src}>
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
                  onError={() => setAudioError(true)}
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
                    allow="autoplay; fullscreen; xr-spatial-tracking"
                    allowFullScreen
                    className="w-full h-full border-0"
                  />
                </div>
              ) : (
                <Model3DViewer src={resolvedModel3d.src} title={hotspot.title} />
              )}
            </section>
          )}

          {hotspot.exercise && (
            <section className="p-4 rounded-xl border border-slate-200 bg-slate-900 text-white space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="text-xs text-sky-300 font-medium">
                    ربط التمرين مع منصة spoke-2
                  </div>
                  <div className="text-base font-bold mt-0.5">{hotspot.exercise.label}</div>
                  <div className="text-xs text-slate-300 mt-1 font-mono">
                    {hotspot.exercise.exerciseType}
                    {hotspot.exercise.lessonId ? ` · ${hotspot.exercise.lessonId}` : ''}
                  </div>
                </div>
                {hotspot.exercise.url ? (
                  <a
                    href={hotspot.exercise.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
                  >
                    <span>افتح التمرين</span>
                    <ExternalLink className="w-4 h-4" />
                  </a>
                ) : (
                  <button
                    type="button"
                    onClick={handleExerciseClick}
                    className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <span>افتح التمرين</span>
                    <ExternalLink className="w-4 h-4" />
                  </button>
                )}
              </div>
              {exerciseToast && (
                <div className="p-3 rounded-lg bg-slate-800 border border-slate-700 text-xs text-slate-200 leading-relaxed">
                  {exerciseToast}
                </div>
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
  );
}
