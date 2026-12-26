import React, { useMemo, useRef, useState } from 'react';
import {
  Box,
  Camera,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Crop,
  Crosshair,
  ExternalLink,
  Eye,
  EyeOff,
  Headphones,
  Image as ImageIcon,
  Keyboard,
  Layers,
  Mic,
  MonitorPlay,
  PenTool,
  Play,
  Plus,
  Puzzle,
  ShieldCheck,
  Trash2,
  Upload,
  Volume2,
} from 'lucide-react';
import QuickAudioAction from './QuickAudioAction';
import type {
  CatchLessonSubject,
  DictationLessonSubject,
  HotspotBadgePosition,
  HotspotIndicatorStyle,
  HotspotItem,
  HotspotKind,
  MatchingLessonSubject,
  PronunciationLessonSubject,
  SpokeExerciseLink,
  VideoLesson,
  WritingLessonSubject,
} from '../types/flipbook';
import {
  BADGE_POSITION_OPTIONS,
  getBadgePositionClass,
  getVisibleBadgeText,
} from '../utils/hotspotBadge';
import ResilientImage from './ResilientImage';

function renderPreviewKindIcon(kind: HotspotKind) {
  switch (kind) {
    case 'video':
      return <Play className="w-3 h-3 shrink-0" />;
    case 'interactive_video':
    case 'spoke_video':
      return <MonitorPlay className="w-3 h-3 shrink-0" />;
    case 'image_homework':
      return <Camera className="w-3 h-3 shrink-0" />;
    case 'audio_homework':
      return <Mic className="w-3 h-3 shrink-0" />;
    case 'matching':
      return <Puzzle className="w-3 h-3 shrink-0" />;
    case 'dictation':
      return <Keyboard className="w-3 h-3 shrink-0" />;
    case 'pronunciation':
      return <Mic className="w-3 h-3 shrink-0" />;
    case 'catch':
      return <Crosshair className="w-3 h-3 shrink-0" />;
    case 'writing':
      return <PenTool className="w-3 h-3 shrink-0" />;
    case 'audio':
      return <Headphones className="w-3 h-3 shrink-0" />;
    case 'quick_audio':
      return <Volume2 className="w-3 h-3 shrink-0" />;
    case 'image':
      return <ImageIcon className="w-3 h-3 shrink-0" />;
    case 'model3d':
      return <Box className="w-3 h-3 shrink-0" />;
    case 'exercise':
    case 'external_link':
      return <ExternalLink className="w-3 h-3 shrink-0" />;
    default:
      return <Layers className="w-3 h-3 shrink-0" />;
  }
}

interface HotspotEditorProps {
  adminToken?: string | null;
  numPages: number;
  currentPage: number;
  renderedPages: Record<number, string>;
  hotspots: HotspotItem[];
  videoLessons?: VideoLesson[];
  matchingSubjects?: MatchingLessonSubject[];
  dictationSubjects?: DictationLessonSubject[];
  pronunciationSubjects?: PronunciationLessonSubject[];
  catchSubjects?: CatchLessonSubject[];
  writingSubjects?: WritingLessonSubject[];
  onPageChange: (page: number) => void;
  onAddHotspot: (hotspot: HotspotItem) => void;
  onUpdateHotspot: (hotspot: HotspotItem) => void;
  onDeleteHotspot: (id: string) => void;
  onPreviewHotspot: (hotspot: HotspotItem) => void;
  onUploadMedia?: (file: File) => Promise<{ url: string | null; error?: string }>;
  onCheckMedia?: (
    url: string,
    kind: 'image' | 'audio' | 'model3d'
  ) => Promise<{ ok: boolean; message: string }>;
}

interface DraftRect {
  startX: number;
  startY: number;
  currX: number;
  currY: number;
}

async function cropHotspotFromPageImage(
  pageDataUrl: string,
  spot: Pick<HotspotItem, 'x' | 'y' | 'width' | 'height'>
): Promise<string | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const sx = Math.max(0, Math.round((spot.x / 100) * img.width));
      const sy = Math.max(0, Math.round((spot.y / 100) * img.height));
      const sw = Math.max(20, Math.round((spot.width / 100) * img.width));
      const sh = Math.max(20, Math.round((spot.height / 100) * img.height));

      const maxDim = 640;
      const scale = Math.min(1, maxDim / Math.max(sw, sh));
      const outW = Math.max(20, Math.round(sw * scale));
      const outH = Math.max(20, Math.round(sh * scale));

      const canvas = document.createElement('canvas');
      canvas.width = outW;
      canvas.height = outH;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(null);
        return;
      }
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, outW, outH);
      resolve(canvas.toDataURL('image/jpeg', 0.78));
    };
    img.onerror = () => resolve(null);
    img.src = pageDataUrl;
  });
}

export default function HotspotEditor({
  adminToken,
  numPages,
  currentPage,
  renderedPages,
  hotspots,
  videoLessons = [],
  matchingSubjects = [],
  dictationSubjects = [],
  pronunciationSubjects = [],
  catchSubjects = [],
  writingSubjects = [],
  onPageChange,
  onAddHotspot,
  onUpdateHotspot,
  onDeleteHotspot,
  onPreviewHotspot,
  onUploadMedia,
  onCheckMedia,
}: HotspotEditorProps) {
  const canvasBoxRef = useRef<HTMLDivElement | null>(null);
  const [draftRect, setDraftRect] = useState<DraftRect | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [uploadingAudio, setUploadingAudio] = useState(false);
  const [uploading3d, setUploading3d] = useState(false);
  const [mediaNotice, setMediaNotice] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);

  const pageHotspots = useMemo(
    () => hotspots.filter((h) => h.pageNumber === currentPage),
    [hotspots, currentPage]
  );

  const selectedHotspot = useMemo(
    () => pageHotspots.find((h) => h.id === selectedId) || pageHotspots[0] || null,
    [pageHotspots, selectedId]
  );

  const selectedVideoLesson = useMemo(() => {
    if (!selectedHotspot?.videoLessonId) return null;
    return videoLessons.find((l) => l.id === selectedHotspot.videoLessonId) || null;
  }, [selectedHotspot?.videoLessonId, videoLessons]);

  const getLessonKindGroup = (kind?: HotspotKind): 'video' | 'image_homework' | 'audio_homework' | null => {
    if (kind === 'interactive_video' || kind === 'spoke_video') return 'video';
    if (kind === 'image_homework') return 'image_homework';
    if (kind === 'audio_homework') return 'audio_homework';
    return null;
  };

  const selectedLessonGroup = getLessonKindGroup(selectedHotspot?.kind);

  const usedVideoLessonsMap = useMemo(() => {
    const map = new Map<string, { hotspotIds: string[]; pages: number[] }>();
    if (!selectedLessonGroup) return map;
    for (const hs of hotspots) {
      if (getLessonKindGroup(hs.kind) === selectedLessonGroup && hs.videoLessonId) {
        const prev = map.get(hs.videoLessonId) || { hotspotIds: [], pages: [] };
        prev.hotspotIds.push(hs.id);
        if (!prev.pages.includes(hs.pageNumber)) {
          prev.pages.push(hs.pageNumber);
          prev.pages.sort((a, b) => a - b);
        }
        map.set(hs.videoLessonId, prev);
      }
    }
    return map;
  }, [hotspots, selectedLessonGroup]);

  const usedLessonsCount = useMemo(() => {
    return videoLessons.filter((l) => usedVideoLessonsMap.has(l.id)).length;
  }, [videoLessons, usedVideoLessonsMap]);

  const getRelativePct = (clientX: number, clientY: number) => {
    const el = canvasBoxRef.current;
    if (!el) return { x: 0, y: 0 };
    const rect = el.getBoundingClientRect();
    const x = Math.max(0, Math.min(100, ((clientX - rect.left) / rect.width) * 100));
    const y = Math.max(0, Math.min(100, ((clientY - rect.top) / rect.height) * 100));
    return { x, y };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('[data-hotspot-item="true"]')) return;
    const { x, y } = getRelativePct(e.clientX, e.clientY);
    setDraftRect({ startX: x, startY: y, currX: x, currY: y });
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draftRect) return;
    const { x, y } = getRelativePct(e.clientX, e.clientY);
    setDraftRect((prev) => (prev ? { ...prev, currX: x, currY: y } : null));
  };

  const handlePointerUp = () => {
    if (!draftRect) return;
    const left = Math.min(draftRect.startX, draftRect.currX);
    const top = Math.min(draftRect.startY, draftRect.currY);
    const width = Math.abs(draftRect.currX - draftRect.startX);
    const height = Math.abs(draftRect.currY - draftRect.startY);
    setDraftRect(null);

    if (width < 3 || height < 3) return;

    const newHotspot: HotspotItem = {
      id: `hs-${Date.now().toString(36)}`,
      pageNumber: currentPage,
      x: Number(left.toFixed(1)),
      y: Number(top.toFixed(1)),
      width: Number(width.toFixed(1)),
      height: Number(height.toFixed(1)),
      title: `نقطة تفاعلية — ص ${currentPage}`,
      badgeLabel: '',
      showBadgeLabel: true,
      badgePosition: 'bottom-right',
      kind: 'rich',
      indicatorStyle: 'badge',
      description: '',
      images: [],
      videoUrl: '',
      audioUrl: '',
      model3dUrl: '',
    };
    onAddHotspot(newHotspot);
    setSelectedId(newHotspot.id);
  };

  const updateSelected = (patch: Partial<HotspotItem>) => {
    if (!selectedHotspot) return;
    onUpdateHotspot({ ...selectedHotspot, ...patch });
  };

  const addImageRow = () => {
    if (!selectedHotspot) return;
    const next = [...(selectedHotspot.images || []), { url: '', caption: '' }];
    updateSelected({ images: next });
  };

  const handleCropFromPdf = async () => {
    if (!selectedHotspot || !renderedPages[currentPage]) return;
    const cropped = await cropHotspotFromPageImage(renderedPages[currentPage], selectedHotspot);
    if (!cropped) return;
    const next = [
      ...(selectedHotspot.images || []),
      { url: cropped, caption: 'تكبير مباشر من صفحة الكتاب' },
    ];
    updateSelected({ images: next });
  };

  const updateImageRow = (index: number, field: 'url' | 'caption', value: string) => {
    if (!selectedHotspot) return;
    const next = (selectedHotspot.images || []).map((img, i) =>
      i === index ? { ...img, [field]: value } : img
    );
    updateSelected({ images: next });
  };

  const handleUploadImageFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !selectedHotspot || !onUploadMedia) return;
    setUploadingImage(true);
    setMediaNotice(null);
    try {
      const res = await onUploadMedia(file);
      if (res.url) {
        const next = [
          ...(selectedHotspot.images || []),
          { url: res.url, caption: file.name.replace(/\.[^.]+$/, '') },
        ];
        updateSelected({ images: next });
        setMediaNotice({ ok: true, text: 'تم رفع الصورة إلى Google Drive وإضافتها.' });
      } else {
        setMediaNotice({ ok: false, text: res.error || 'تعذر رفع الصورة إلى Drive' });
      }
    } finally {
      setUploadingImage(false);
    }
  };

  const handleUploadAudioFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !selectedHotspot || !onUploadMedia) return;
    setUploadingAudio(true);
    setMediaNotice(null);
    try {
      const res = await onUploadMedia(file);
      if (res.url) {
        updateSelected({ audioUrl: res.url });
        setMediaNotice({ ok: true, text: 'تم رفع الملف الصوتي إلى Google Drive وربطه.' });
      } else {
        setMediaNotice({ ok: false, text: res.error || 'تعذر رفع الصوت إلى Drive' });
      }
    } finally {
      setUploadingAudio(false);
    }
  };

  const handleUpload3dFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !selectedHotspot || !onUploadMedia) return;
    setUploading3d(true);
    setMediaNotice(null);
    try {
      const res = await onUploadMedia(file);
      if (res.url) {
        updateSelected({ model3dUrl: res.url });
        setMediaNotice({ ok: true, text: 'تم رفع الملف ثلاثي الأبعاد إلى Google Drive وربطه.' });
      } else {
        setMediaNotice({ ok: false, text: res.error || 'تعذر رفع ملف 3D إلى Drive' });
      }
    } finally {
      setUploading3d(false);
    }
  };

  const handleCheckUrl = async (url: string, kind: 'image' | 'audio' | 'model3d') => {
    if (!url.trim() || !onCheckMedia) return;
    setMediaNotice(null);
    const res = await onCheckMedia(url.trim(), kind);
    setMediaNotice({ ok: res.ok, text: res.message });
  };

  const removeImageRow = (index: number) => {
    if (!selectedHotspot) return;
    const next = (selectedHotspot.images || []).filter((_, i) => i !== index);
    updateSelected({ images: next });
  };

  const toggleExerciseLink = (enabled: boolean) => {
    if (!selectedHotspot) return;
    if (!enabled) {
      const copy = { ...selectedHotspot };
      delete copy.exercise;
      onUpdateHotspot(copy);
    } else {
      updateSelected({
        exercise: {
          label: 'افتح التمرين الخارجي',
          exerciseType: 'custom',
          lessonId: '',
          url: '',
        },
      });
    }
  };

  const updateExerciseField = <K extends keyof SpokeExerciseLink>(
    key: K,
    value: SpokeExerciseLink[K]
  ) => {
    if (!selectedHotspot?.exercise) return;
    updateSelected({
      exercise: {
        ...selectedHotspot.exercise,
        [key]: value,
      },
    });
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              لوحة رسم التفاعلات — صفحة {currentPage} من {numPages}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              اسحب بالماوس فوق أي صورة أو مساحة في الصفحة لإنشاء نقطة تفاعلية جديدة
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={currentPage <= 1}
              onClick={() => onPageChange(Math.max(1, currentPage - 1))}
              aria-label="الصفحة السابقة"
              className="w-9 h-9 inline-flex items-center justify-center rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
            <span className="text-xs font-mono tabular-nums px-2 text-slate-700">
              {currentPage} / {numPages}
            </span>
            <button
              type="button"
              disabled={currentPage >= numPages}
              onClick={() => onPageChange(Math.min(numPages, currentPage + 1))}
              aria-label="الصفحة التالية"
              className="w-9 h-9 inline-flex items-center justify-center rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex justify-center bg-slate-100 rounded-xl p-3 sm:p-4 border border-slate-200">
          <div
            ref={canvasBoxRef}
            dir="ltr"
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            className="relative w-full max-w-[540px] bg-white shadow-md select-none touch-none cursor-crosshair overflow-hidden rounded-md"
          >
            {renderedPages[currentPage] ? (
              <img
                src={renderedPages[currentPage]}
                alt={`صفحة ${currentPage}`}
                draggable={false}
                className="w-full h-auto block pointer-events-none select-none"
              />
            ) : (
              <div className="aspect-[1/1.4] flex items-center justify-center text-slate-400 text-sm">
                جارٍ رسم الصفحة...
              </div>
            )}

            {pageHotspots.map((spot) => {
              const isSelected = selectedHotspot?.id === spot.id;
              return (
                <button
                  key={spot.id}
                  type="button"
                  data-hotspot-item="true"
                  onClick={(e) => {
                    e.stopPropagation();
                    setSelectedId(spot.id);
                  }}
                  style={{
                    left: `${spot.x}%`,
                    top: `${spot.y}%`,
                    width: `${spot.width}%`,
                    height: `${spot.height}%`,
                  }}
                  className={`absolute rounded-lg transition-colors cursor-pointer ${
                    isSelected
                      ? 'border-2 border-sky-600 bg-sky-500/20 z-20'
                      : spot.indicatorStyle === 'invisible' || spot.indicatorStyle === 'badge_only'
                        ? 'border border-dashed border-slate-500/50 bg-transparent hover:bg-sky-500/12 z-10'
                        : 'border border-slate-700/60 bg-slate-900/10 hover:bg-sky-500/15 z-10'
                  }`}
                >
                  {spot.indicatorStyle !== 'invisible' && (() => {
                    const visibleText = getVisibleBadgeText(spot);
                    return (
                      <span
                        dir="rtl"
                        className={`absolute ${getBadgePositionClass(spot.badgePosition)} inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold shadow-sm whitespace-nowrap ${
                          isSelected ? 'bg-sky-600 text-white' : 'bg-slate-900 text-white'
                        }`}
                      >
                        {renderPreviewKindIcon(spot.kind)}
                        {visibleText && <span>{visibleText}</span>}
                      </span>
                    );
                  })()}
                </button>
              );
            })}

            {draftRect && (
              <div
                style={{
                  left: `${Math.min(draftRect.startX, draftRect.currX)}%`,
                  top: `${Math.min(draftRect.startY, draftRect.currY)}%`,
                  width: `${Math.abs(draftRect.currX - draftRect.startX)}%`,
                  height: `${Math.abs(draftRect.currY - draftRect.startY)}%`,
                }}
                className="absolute z-30 border-2 border-dashed border-sky-600 bg-sky-500/20 rounded-lg pointer-events-none"
              />
            )}
          </div>
        </div>
      </div>

      <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-5 space-y-5">
        <div className="flex items-center justify-between border-b border-slate-200 pb-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              تفاعلات الصفحة ({pageHotspots.length})
            </h3>
            <p className="text-xs text-slate-500">اختر نقطة لتعديل محتواها أو احذفها</p>
          </div>
          {selectedHotspot && (
            <button
              type="button"
              onClick={() => onPreviewHotspot(selectedHotspot)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-50 text-sky-700 hover:bg-sky-100 text-xs font-semibold cursor-pointer"
            >
              <Eye className="w-3.5 h-3.5" />
              <span>معاينة</span>
            </button>
          )}
        </div>

        {pageHotspots.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {pageHotspots.map((spot, idx) => (
              <button
                key={spot.id}
                type="button"
                onClick={() => setSelectedId(spot.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                  selectedHotspot?.id === spot.id
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {idx + 1}. {(spot.badgeLabel || '').trim() || spot.title}
              </button>
            ))}
          </div>
        )}

        {!selectedHotspot ? (
          <div className="py-10 px-4 text-center rounded-xl border border-dashed border-slate-300 bg-slate-50 text-slate-500 text-sm">
            لا توجد نقاط تفاعلية في صفحة {currentPage} بعد. اسحب بالماوس فوق الصورة في اللوحة لإضافة نقطة جديدة.
          </div>
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  عنوان النافذة
                </label>
                <input
                  type="text"
                  value={selectedHotspot.title}
                  onChange={(e) => updateSelected({ title: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:border-sky-600"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  نص الشارة على الصفحة
                </label>
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={selectedHotspot.badgeLabel || ''}
                    onChange={(e) => updateSelected({ badgeLabel: e.target.value })}
                    placeholder="فارغ = أيقونة فقط"
                    className={`flex-1 min-w-0 px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:border-sky-600 ${
                      selectedHotspot.showBadgeLabel === false ? 'bg-slate-50 text-slate-400' : ''
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() =>
                      updateSelected({
                        showBadgeLabel: selectedHotspot.showBadgeLabel === false,
                      })
                    }
                    title={
                      selectedHotspot.showBadgeLabel === false
                        ? 'إظهار نص الشارة فوق الصفحة'
                        : 'إخفاء نص الشارة فوق الصفحة'
                    }
                    aria-label={
                      selectedHotspot.showBadgeLabel === false
                        ? 'إظهار نص الشارة'
                        : 'إخفاء نص الشارة'
                    }
                    className={`shrink-0 w-9 h-9 inline-flex items-center justify-center rounded-lg border transition-colors cursor-pointer ${
                      selectedHotspot.showBadgeLabel === false
                        ? 'border-slate-200 bg-slate-100 text-slate-400 hover:bg-slate-200'
                        : 'border-sky-200 bg-sky-50 text-sky-700 hover:bg-sky-100'
                    }`}
                  >
                    {selectedHotspot.showBadgeLabel === false ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  نوع التفاعل
                </label>
                <select
                  value={
                    selectedHotspot.kind === 'spoke_video'
                      ? 'interactive_video'
                      : selectedHotspot.kind
                  }
                  onChange={(e) => {
                    const nextKind = e.target.value as HotspotKind;
                    const nextGroup = getLessonKindGroup(nextKind);
                    if (
                      nextGroup &&
                      !selectedHotspot.videoLessonId &&
                      videoLessons.length > 0
                    ) {
                      const usedInNextGroup = new Set(
                        hotspots
                          .filter((hs) => getLessonKindGroup(hs.kind) === nextGroup && hs.videoLessonId)
                          .map((hs) => hs.videoLessonId as string)
                      );
                      const firstUnused = videoLessons.find((l) => !usedInNextGroup.has(l.id));
                      updateSelected({
                        kind: nextKind,
                        videoLessonId: (firstUnused || videoLessons[0]).id,
                      });
                    } else {
                      updateSelected({ kind: nextKind });
                    }
                  }}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm bg-white focus:outline-none focus:border-sky-600"
                >
                  <option value="rich">بطاقة شاملة (صور + صوت + فيديو + 3D)</option>
                  <option value="image">تكبير / صور شرح</option>
                  <option value="video">تشغيل فيديو</option>
                  <option value="interactive_video">فيديو تفاعلي</option>
                  <option value="image_homework">تصوير صورة (واجب مرتبط بدرس)</option>
                  <option value="audio_homework">تسجيل صوت (واجب مرتبط بدرس)</option>
                  <option value="matching">مطابقة كلمات (وصل)</option>
                  <option value="dictation">إملاء وترتيب (كلمات)</option>
                  <option value="pronunciation">نطق ومفردات (بطاقة صوتية)</option>
                  <option value="catch">تحدي الصيد AR (لعبة سقوط)</option>
                  <option value="writing">الكتابة AR (لوحة تتبع ورسم)</option>
                  <option value="audio">تشغيل صوت (نافذة مشغّل)</option>
                  <option value="quick_audio">صوت مباشر / قراءة آلية (بدون نافذة)</option>
                  <option value="model3d">مجسم ثلاثي الأبعاد (3D)</option>
                  <option value="exercise">رابط خارجي لتمرين (داخل نافذة)</option>
                  <option value="external_link">رابط خارجي (فتح صفحة مباشرة + زر الرجوع)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  شكل النقطة فوق الصفحة
                </label>
                <select
                  value={selectedHotspot.indicatorStyle}
                  onChange={(e) =>
                    updateSelected({ indicatorStyle: e.target.value as HotspotIndicatorStyle })
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm bg-white focus:outline-none focus:border-sky-600"
                >
                  <option value="badge">شارة واضحة بعنوان</option>
                  <option value="badge_only">شارة واضحة فقط (منطقة نقر مخفية بدون إطار)</option>
                  <option value="subtle">أيقونة هادئة وإطار</option>
                  <option value="invisible">منطقة نقر مخفية فوق التصميم</option>
                </select>
              </div>
            </div>

            {selectedHotspot.kind === 'matching' && (
              <div className="p-3.5 rounded-xl bg-sky-50 border border-sky-200 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-bold text-sky-900 flex items-center gap-1.5">
                    <Puzzle className="w-4 h-4 text-sky-700 shrink-0" />
                    <span>اختر تمرين مطابقة الكلمات (وصل)</span>
                  </label>
                </div>

                {matchingSubjects.length > 0 ? (
                  <div className="max-h-60 overflow-y-auto space-y-1.5 pl-0.5">
                    {matchingSubjects.flatMap((subj) =>
                      subj.exercises.map((ex) => {
                        const isSelectedHere =
                          (selectedHotspot.matchingSubjectId === subj.id ||
                            selectedHotspot.matchingSubjectId === subj.subjectName) &&
                          Number(selectedHotspot.matchingExerciseNumber) === Number(ex.exerciseNumber);
                        const otherPages = hotspots
                          .filter(
                            (hs) =>
                              hs.id !== selectedHotspot.id &&
                              hs.kind === 'matching' &&
                              (hs.matchingSubjectId === subj.id ||
                                hs.matchingSubjectId === subj.subjectName) &&
                              Number(hs.matchingExerciseNumber) === Number(ex.exerciseNumber)
                          )
                          .map((hs) => hs.pageNumber)
                          .filter((p, idx, arr) => arr.indexOf(p) === idx)
                          .sort((a, b) => a - b);
                        const isUsedElsewhere = otherPages.length > 0;
                        return (
                          <button
                            key={`${subj.id}-${ex.exerciseNumber}`}
                            type="button"
                            onClick={() =>
                              updateSelected({
                                matchingSubjectId: subj.subjectName,
                                matchingExerciseNumber: ex.exerciseNumber,
                              })
                            }
                            className={`w-full text-right px-3 py-2.5 rounded-xl border transition-all cursor-pointer flex items-center justify-between gap-2.5 ${
                              isSelectedHere
                                ? 'bg-sky-600 border-sky-700 text-white shadow-xs'
                                : isUsedElsewhere
                                  ? 'bg-emerald-50 border-emerald-300 text-emerald-950 hover:bg-emerald-100'
                                  : 'bg-white border-slate-200 text-slate-800 hover:border-sky-300 hover:bg-sky-50/70'
                            }`}
                          >
                            <div className="min-w-0 flex-1">
                              <div className="text-xs font-bold truncate">
                                {subj.subjectName} — تمرين #{ex.exerciseNumber}
                              </div>
                              <div
                                className={`text-[10px] truncate mt-0.5 ${
                                  isSelectedHere
                                    ? 'text-sky-100'
                                    : isUsedElsewhere
                                      ? 'text-emerald-700'
                                      : 'text-slate-500'
                                }`}
                              >
                                {ex.pairs.length} أزواج • {ex.inputMode === 'voice_only' ? 'صوت فقط' : 'نقر + صوت'}
                              </div>
                            </div>
                            <span
                              className={`text-[10px] font-bold px-2 py-0.5 rounded-md whitespace-nowrap shrink-0 ${
                                isSelectedHere
                                  ? 'bg-white/20 text-white'
                                  : isUsedElsewhere
                                    ? 'bg-emerald-600 text-white'
                                    : 'bg-slate-100 text-slate-600'
                              }`}
                            >
                              {isSelectedHere
                                ? 'مُختار هنا'
                                : isUsedElsewhere
                                  ? `مُستخدم • ص ${otherPages.join('، ')}`
                                  : 'متاح'}
                            </span>
                          </button>
                        );
                      })
                    )}
                  </div>
                ) : (
                  <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-2 leading-relaxed">
                    لا توجد تمارين مطابقة محفوظة بعد. أضف تمريناً من تبويب{' '}
                    <strong>«مطابقة الكلمات»</strong> في أعلى لوحة التحكم ليظهر هنا.
                  </p>
                )}
              </div>
            )}

            {selectedHotspot.kind === 'dictation' && (
              <div className="p-3.5 rounded-xl bg-indigo-50 border border-indigo-200 space-y-2.5">
                <label className="text-xs font-bold text-indigo-900 flex items-center gap-1.5">
                  <Keyboard className="w-4 h-4 text-indigo-700 shrink-0" />
                  <span>اختر تمرين الإملاء والترتيب</span>
                </label>
                {dictationSubjects.length > 0 ? (
                  <div className="max-h-56 overflow-y-auto space-y-1.5">
                    {dictationSubjects.flatMap((subj) =>
                      subj.exercises.map((ex) => {
                        const active =
                          (selectedHotspot.dictationSubjectId === subj.id ||
                            selectedHotspot.dictationSubjectId === subj.subjectName) &&
                          Number(selectedHotspot.dictationExerciseNumber) === Number(ex.exerciseNumber);
                        return (
                          <button
                            key={`${subj.id}-${ex.exerciseNumber}`}
                            type="button"
                            onClick={() =>
                              updateSelected({
                                dictationSubjectId: subj.subjectName,
                                dictationExerciseNumber: ex.exerciseNumber,
                              })
                            }
                            className={`w-full text-right px-3 py-2 rounded-xl border text-xs cursor-pointer transition-colors ${
                              active
                                ? 'bg-indigo-600 border-indigo-700 text-white font-bold'
                                : 'bg-white border-slate-200 text-slate-800 hover:bg-indigo-50'
                            }`}
                          >
                            <div className="truncate font-bold">
                              {subj.subjectName} — #{ex.exerciseNumber}
                            </div>
                            <div className={`text-[10px] truncate ${active ? 'text-indigo-100' : 'text-slate-500'}`}>
                              {ex.targetText}
                            </div>
                          </button>
                        );
                      })
                    )}
                  </div>
                ) : (
                  <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-2">
                    أضف تمارين من تبويب <strong>«الإملاء والترتيب»</strong> أولاً لتظهر هنا.
                  </p>
                )}
              </div>
            )}

            {selectedHotspot.kind === 'pronunciation' && (
              <div className="p-3.5 rounded-xl bg-teal-50 border border-teal-200 space-y-2.5">
                <label className="text-xs font-bold text-teal-900 flex items-center gap-1.5">
                  <Mic className="w-4 h-4 text-teal-700 shrink-0" />
                  <span>اختر بطاقة النطق والمفردات</span>
                </label>
                {pronunciationSubjects.length > 0 ? (
                  <div className="max-h-56 overflow-y-auto space-y-1.5">
                    {pronunciationSubjects.flatMap((subj) =>
                      subj.cards.map((card) => {
                        const active =
                          (selectedHotspot.pronunciationSubjectId === subj.id ||
                            selectedHotspot.pronunciationSubjectId === subj.subjectName) &&
                          Number(selectedHotspot.pronunciationCardNumber) === Number(card.cardNumber);
                        return (
                          <button
                            key={`${subj.id}-${card.cardNumber}`}
                            type="button"
                            onClick={() =>
                              updateSelected({
                                pronunciationSubjectId: subj.subjectName,
                                pronunciationCardNumber: card.cardNumber,
                              })
                            }
                            className={`w-full text-right px-3 py-2 rounded-xl border text-xs cursor-pointer transition-colors ${
                              active
                                ? 'bg-teal-600 border-teal-700 text-white font-bold'
                                : 'bg-white border-slate-200 text-slate-800 hover:bg-teal-50'
                            }`}
                          >
                            <div className="truncate font-bold">
                              {subj.subjectName} — #{card.cardNumber}: {card.word}
                            </div>
                          </button>
                        );
                      })
                    )}
                  </div>
                ) : (
                  <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-2">
                    أضف بطاقات من تبويب <strong>«النطق والمفردات»</strong> أولاً لتظهر هنا.
                  </p>
                )}
              </div>
            )}

            {selectedHotspot.kind === 'catch' && (
              <div className="p-3.5 rounded-xl bg-sky-50 border border-sky-200 space-y-2.5">
                <label className="text-xs font-bold text-sky-900 flex items-center gap-1.5">
                  <Crosshair className="w-4 h-4 text-sky-700 shrink-0" />
                  <span>اختر تمرين تحدي الصيد AR</span>
                </label>
                {catchSubjects.length > 0 ? (
                  <div className="max-h-56 overflow-y-auto space-y-1.5">
                    {catchSubjects.flatMap((subj) =>
                      subj.exercises.map((ex) => {
                        const active =
                          (selectedHotspot.catchSubjectId === subj.id ||
                            selectedHotspot.catchSubjectId === subj.subjectName) &&
                          Number(selectedHotspot.catchExerciseNumber) === Number(ex.exerciseNumber);
                        return (
                          <button
                            key={`${subj.id}-${ex.exerciseNumber}`}
                            type="button"
                            onClick={() =>
                              updateSelected({
                                catchSubjectId: subj.subjectName,
                                catchExerciseNumber: ex.exerciseNumber,
                              })
                            }
                            className={`w-full text-right px-3 py-2 rounded-xl border text-xs cursor-pointer transition-colors ${
                              active
                                ? 'bg-sky-600 border-sky-700 text-white font-bold'
                                : 'bg-white border-slate-200 text-slate-800 hover:bg-sky-50'
                            }`}
                          >
                            <div className="truncate font-bold">
                              {subj.subjectName} — تمرين {ex.exerciseNumber}: {ex.targetText}
                            </div>
                          </button>
                        );
                      })
                    )}
                  </div>
                ) : (
                  <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-2">
                    أضف تمارين من تبويب <strong>«تحدي الصيد»</strong> أولاً لتظهر هنا.
                  </p>
                )}
              </div>
            )}

            {selectedHotspot.kind === 'writing' && (
              <div className="p-3.5 rounded-xl bg-violet-50 border border-violet-200 space-y-2.5">
                <label className="text-xs font-bold text-violet-900 flex items-center gap-1.5">
                  <PenTool className="w-4 h-4 text-violet-700 shrink-0" />
                  <span>اختر درس الكتابة AR</span>
                </label>
                {writingSubjects.length > 0 ? (
                  <div className="max-h-56 overflow-y-auto space-y-1.5">
                    {writingSubjects.flatMap((subj) =>
                      subj.lessons.map((l) => {
                        const active =
                          (selectedHotspot.writingSubjectId === subj.id ||
                            selectedHotspot.writingSubjectId === subj.subjectName) &&
                          Number(selectedHotspot.writingLessonNumber) === Number(l.lessonNumber);
                        return (
                          <button
                            key={`${subj.id}-${l.lessonNumber}`}
                            type="button"
                            onClick={() =>
                              updateSelected({
                                writingSubjectId: subj.subjectName,
                                writingLessonNumber: l.lessonNumber,
                              })
                            }
                            className={`w-full text-right px-3 py-2 rounded-xl border text-xs cursor-pointer transition-colors ${
                              active
                                ? 'bg-violet-600 border-violet-700 text-white font-bold'
                                : 'bg-white border-slate-200 text-slate-800 hover:bg-violet-50'
                            }`}
                          >
                            <div className="truncate font-bold">
                              {subj.subjectName} — درس {l.lessonNumber}: {l.title}
                            </div>
                          </button>
                        );
                      })
                    )}
                  </div>
                ) : (
                  <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-2">
                    أضف دروساً من تبويب <strong>«الكتابة AR»</strong> أولاً لتظهر هنا.
                  </p>
                )}
              </div>
            )}

            {selectedLessonGroup && (
              <div className="p-3.5 rounded-xl bg-sky-50 border border-sky-200 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-bold text-sky-900 flex items-center gap-1.5">
                    {selectedLessonGroup === 'image_homework' ? (
                      <Camera className="w-4 h-4 text-sky-700 shrink-0" />
                    ) : selectedLessonGroup === 'audio_homework' ? (
                      <Mic className="w-4 h-4 text-sky-700 shrink-0" />
                    ) : (
                      <MonitorPlay className="w-4 h-4 text-sky-700 shrink-0" />
                    )}
                    <span>
                      {selectedLessonGroup === 'image_homework'
                        ? 'اختر عنوان الدرس لحفظ الصورة في صفه'
                        : selectedLessonGroup === 'audio_homework'
                          ? 'اختر عنوان الدرس لحفظ الصوت في صفه'
                          : 'اختر درس الفيديو التفاعلي'}
                    </span>
                  </label>
                  {videoLessons.length > 0 && (
                    <span className="text-[11px] font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-md">
                      مُستخدم: {usedLessonsCount} / {videoLessons.length}
                    </span>
                  )}
                </div>

                {videoLessons.length > 0 ? (
                  <>
                    <div className="max-h-60 overflow-y-auto space-y-1.5 pl-0.5">
                      {videoLessons.map((lesson) => {
                        const qCount =
                          (lesson.questions?.length || 0) + (lesson.audioQuestions?.length || 0);
                        const isSelectedHere = selectedHotspot.videoLessonId === lesson.id;
                        const otherPages = hotspots
                          .filter(
                            (hs) =>
                              hs.id !== selectedHotspot.id &&
                              getLessonKindGroup(hs.kind) === selectedLessonGroup &&
                              hs.videoLessonId === lesson.id
                          )
                          .map((hs) => hs.pageNumber)
                          .filter((p, idx, arr) => arr.indexOf(p) === idx)
                          .sort((a, b) => a - b);
                        const isUsedElsewhere = otherPages.length > 0;

                        return (
                          <button
                            key={lesson.id}
                            type="button"
                            onClick={() => updateSelected({ videoLessonId: lesson.id })}
                            className={`w-full text-right px-3 py-2.5 rounded-xl border transition-all cursor-pointer flex items-center justify-between gap-2.5 ${
                              isSelectedHere
                                ? 'bg-sky-600 border-sky-700 text-white shadow-xs'
                                : isUsedElsewhere
                                  ? 'bg-emerald-50 border-emerald-300 text-emerald-950 hover:bg-emerald-100'
                                  : 'bg-white border-slate-200 text-slate-800 hover:border-sky-300 hover:bg-sky-50/70'
                            }`}
                          >
                            <div className="flex items-start gap-2 min-w-0 flex-1">
                              <span className="mt-0.5 shrink-0">
                                {isSelectedHere ? (
                                  <CheckCircle2 className="w-4 h-4 text-white" />
                                ) : isUsedElsewhere ? (
                                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                                ) : (
                                  <span className="w-4 h-4 rounded-full border-2 border-slate-300 block" />
                                )}
                              </span>
                              <div className="min-w-0 flex-1">
                                <div className="text-xs font-bold truncate">
                                  {lesson.title || lesson.id}
                                </div>
                                <div
                                  className={`text-[10px] truncate mt-0.5 ${
                                    isSelectedHere
                                      ? 'text-sky-100'
                                      : isUsedElsewhere
                                        ? 'text-emerald-700'
                                        : 'text-slate-500'
                                  }`}
                                >
                                  {lesson.topic ? `${lesson.topic}` : 'بدون موضوع'}
                                  {selectedLessonGroup === 'video'
                                    ? qCount > 0
                                      ? ` • ${qCount} سؤال`
                                      : ' • بدون أسئلة'
                                    : selectedLessonGroup === 'audio_homework'
                                      ? lesson.audioHomeworkMode === 'verify'
                                        ? ' • تحقق تلقائي من النطق'
                                        : ' • تسجيل حر'
                                      : lesson.uploadTitle
                                        ? ` • ${lesson.uploadTitle}`
                                        : ' • عمود الصورة'}
                                </div>
                              </div>
                            </div>

                            <div className="shrink-0 flex flex-col items-end gap-0.5">
                              {isSelectedHere ? (
                                <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-md bg-white/20 text-white whitespace-nowrap">
                                  مُختار هنا
                                </span>
                              ) : isUsedElsewhere ? (
                                <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-md bg-emerald-600 text-white whitespace-nowrap">
                                  مُستخدم
                                </span>
                              ) : (
                                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 whitespace-nowrap">
                                  متاح
                                </span>
                              )}
                              {isUsedElsewhere && (
                                <span
                                  className={`text-[10px] font-semibold whitespace-nowrap ${
                                    isSelectedHere ? 'text-sky-100' : 'text-emerald-800'
                                  }`}
                                >
                                  ص {otherPages.join('، ')}
                                </span>
                              )}
                            </div>
                          </button>
                        );
                      })}
                    </div>

                    {selectedVideoLesson && (
                      <p className="text-[11px] text-sky-900 bg-white/75 border border-sky-200 rounded-lg px-2.5 py-2 leading-relaxed">
                        {selectedLessonGroup === 'image_homework' ? (
                          <>
                            ستُرفع الصورة وتُحفظ مباشرة في صف الدرس «
                            <strong>{selectedVideoLesson.title}</strong>» داخل عمود الصورة في ورقة{' '}
                            <strong>فيديو_الإجابات</strong>.
                          </>
                        ) : selectedLessonGroup === 'audio_homework' ? (
                          <>
                            سيُرفع التسجيل الصوتي ويُحفظ مباشرة في صف الدرس «
                            <strong>{selectedVideoLesson.title}</strong>» داخل عمود الصوت في ورقة{' '}
                            <strong>فيديو_الإجابات</strong>
                            {selectedVideoLesson.audioHomeworkMode === 'verify'
                              ? ' مع تفعيل التدقيق التلقائي للنطق.'
                              : '.'}
                          </>
                        ) : (
                          <>
                            سيفتح الدرس «<strong>{selectedVideoLesson.title}</strong>» مباشرة داخل
                            نافذة الكتاب
                            {selectedVideoLesson.questions.length > 0
                              ? ` مع ${selectedVideoLesson.questions.length} سؤال فيديو`
                              : ''}
                            {selectedVideoLesson.audioQuestions.length > 0
                              ? ` و${selectedVideoLesson.audioQuestions.length} سؤال صوتي`
                              : ''}
                            .
                          </>
                        )}
                      </p>
                    )}
                  </>
                ) : (
                  <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-2 leading-relaxed">
                    لا توجد دروس محفوظة بعد. أضف درساً من تبويب{' '}
                    <strong>«الفيديو التفاعلي»</strong> في أعلى لوحة التحكم ليظهر هنا.
                  </p>
                )}
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                موقع الشارة داخل المنطقة
              </label>
              <select
                value={selectedHotspot.badgePosition || 'bottom-right'}
                onChange={(e) =>
                  updateSelected({ badgePosition: e.target.value as HotspotBadgePosition })
                }
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm bg-white focus:outline-none focus:border-sky-600"
              >
                {BADGE_POSITION_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                نص الشرح التوضيحي
              </label>
              <textarea
                rows={3}
                value={selectedHotspot.description || ''}
                onChange={(e) => updateSelected({ description: e.target.value })}
                placeholder="اكتب شرحاً يظهر للطالب عند النقر على الصورة..."
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:border-sky-600"
              />
            </div>

            {mediaNotice && (
              <div
                className={`p-2.5 rounded-lg border text-xs flex items-center gap-2 ${
                  mediaNotice.ok
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-red-50 border-red-200 text-red-700'
                }`}
              >
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                <span>{mediaNotice.text}</span>
              </div>
            )}

            <div className="space-y-2 pt-2 border-t border-slate-100">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-semibold text-slate-700">
                  صور الشرح (رفع لـ Drive أو رابط أو قص)
                </label>
                <div className="flex flex-wrap items-center gap-3">
                  {onUploadMedia && (
                    <label className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:text-emerald-900 cursor-pointer">
                      <Upload className="w-3.5 h-3.5" />
                      <span>{uploadingImage ? 'جارٍ الرفع...' : 'رفع لـ Drive'}</span>
                      <input
                        type="file"
                        accept="image/*"
                        disabled={uploadingImage}
                        onChange={handleUploadImageFile}
                        className="hidden"
                      />
                    </label>
                  )}
                  <button
                    type="button"
                    onClick={handleCropFromPdf}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-slate-700 hover:text-slate-900 cursor-pointer"
                  >
                    <Crop className="w-3.5 h-3.5 text-sky-600" />
                    <span>قص من الصفحة</span>
                  </button>
                  <button
                    type="button"
                    onClick={addImageRow}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-sky-700 hover:text-sky-900 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>رابط صورة</span>
                  </button>
                </div>
              </div>

              {(selectedHotspot.images || []).map((img, idx) => (
                <div
                  key={idx}
                  className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2"
                >
                  <div className="flex items-center gap-2">
                    <div className="w-11 h-11 rounded-lg overflow-hidden border border-slate-200 bg-white shrink-0">
                      {img.url ? (
                        <ResilientImage
                          src={img.url}
                          alt={img.caption || `معاينة ${idx + 1}`}
                          compactFallback
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="w-full h-full bg-slate-100" />
                      )}
                    </div>
                    <input
                      type="text"
                      dir="ltr"
                      value={img.url.startsWith('data:image/') ? '[صورة مقصوصة من الصفحة]' : img.url}
                      readOnly={img.url.startsWith('data:image/')}
                      onChange={(e) => updateImageRow(idx, 'url', e.target.value)}
                      placeholder="https://drive.google.com/file/d/.../view"
                      className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs focus:outline-none focus:border-sky-600"
                    />
                    {onCheckMedia && img.url && !img.url.startsWith('data:image/') && (
                      <button
                        type="button"
                        onClick={() => void handleCheckUrl(img.url, 'image')}
                        title="فحص صلاحية رابط Drive"
                        className="px-2 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 text-[11px] font-semibold cursor-pointer shrink-0"
                      >
                        فحص
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => removeImageRow(idx)}
                      aria-label="حذف الصورة"
                      className="px-2 py-1.5 rounded-lg text-red-600 hover:bg-red-50 cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <input
                    type="text"
                    value={img.caption || ''}
                    onChange={(e) => updateImageRow(idx, 'caption', e.target.value)}
                    placeholder="وصف مختصر للصورة (اختياري)"
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs focus:outline-none focus:border-sky-600"
                  />
                </div>
              ))}
            </div>

            <div className="grid grid-cols-1 gap-3 pt-2 border-t border-slate-100">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  رابط الفيديو (YouTube أو Google Drive أو MP4)
                </label>
                <input
                  type="text"
                  dir="ltr"
                  value={selectedHotspot.videoUrl || ''}
                  onChange={(e) => updateSelected({ videoUrl: e.target.value })}
                  placeholder="https://www.youtube.com/watch?v=... أو رابط Drive"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs focus:outline-none focus:border-sky-600"
                />
              </div>
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-semibold text-slate-700">
                    رابط الصوت (Google Drive أو MP3)
                  </label>
                  <div className="flex items-center gap-3">
                    {onUploadMedia && (
                      <label className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:text-emerald-900 cursor-pointer">
                        <Upload className="w-3.5 h-3.5" />
                        <span>{uploadingAudio ? 'جارٍ الرفع...' : 'رفع صوت لـ Drive'}</span>
                        <input
                          type="file"
                          accept="audio/*"
                          disabled={uploadingAudio}
                          onChange={handleUploadAudioFile}
                          className="hidden"
                        />
                      </label>
                    )}
                    {onCheckMedia && selectedHotspot.audioUrl && (
                      <button
                        type="button"
                        onClick={() => void handleCheckUrl(selectedHotspot.audioUrl || '', 'audio')}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
                      >
                        <ShieldCheck className="w-3.5 h-3.5" />
                        <span>فحص</span>
                      </button>
                    )}
                  </div>
                </div>
                <input
                  type="text"
                  dir="ltr"
                  value={selectedHotspot.audioUrl || ''}
                  onChange={(e) => updateSelected({ audioUrl: e.target.value })}
                  placeholder="https://drive.google.com/file/d/.../view"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs focus:outline-none focus:border-sky-600"
                />
                {adminToken && (
                  <div className="mt-1.5 space-y-2 p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                    <input
                      type="text"
                      value={selectedHotspot.autoReadText || ''}
                      onChange={(e) => updateSelected({ autoReadText: e.target.value })}
                      placeholder="نص للقراءة الآلية (اختياري — يُستخدم لتوليد الصوت وحفظه مرة واحدة)"
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs"
                    />
                    <QuickAudioAction
                      adminToken={adminToken}
                      textToRead={selectedHotspot.autoReadText || selectedHotspot.description || selectedHotspot.title || ''}
                      lang="ar"
                      audioUrl={selectedHotspot.audioUrl || ''}
                      filePrefix={`hs_${selectedHotspot.id}`}
                      onAudioSaved={(url) => updateSelected({ audioUrl: url })}
                    />
                    {selectedHotspot.kind === 'quick_audio' && (
                      <div className="pt-2 border-t border-slate-200 space-y-2">
                        <p className="text-[10px] font-bold text-emerald-800">
                          أصوات إضافية للغات الأخرى (يعمل الصوت المطابق للغة المشترك مباشرة بدون نافذة):
                        </p>
                        <div className="space-y-1">
                          <label className="text-[10px] font-semibold text-slate-600">English Audio (EN)</label>
                          <input
                            type="text"
                            dir="ltr"
                            value={selectedHotspot.audioUrlEn || ''}
                            onChange={(e) => updateSelected({ audioUrlEn: e.target.value })}
                            placeholder="https://.../audio-en.mp3"
                            className="w-full px-2 py-1 rounded border border-slate-200 bg-white text-[11px]"
                          />
                          <QuickAudioAction
                            adminToken={adminToken}
                            textToRead={selectedHotspot.autoReadText || selectedHotspot.title || ''}
                            lang="en"
                            audioUrl={selectedHotspot.audioUrlEn || ''}
                            translationText={selectedHotspot.autoReadTextEn || ''}
                            onTranslationChange={(val) => updateSelected({ autoReadTextEn: val })}
                            filePrefix={`hs_${selectedHotspot.id}_en`}
                            onAudioSaved={(url) => updateSelected({ audioUrlEn: url })}
                            compact
                          />
                        </div>
                        <div className="space-y-1">
                          <label className="text-[10px] font-semibold text-slate-600">Thai Audio (TH)</label>
                          <input
                            type="text"
                            dir="ltr"
                            value={selectedHotspot.audioUrlTh || ''}
                            onChange={(e) => updateSelected({ audioUrlTh: e.target.value })}
                            placeholder="https://.../audio-th.mp3"
                            className="w-full px-2 py-1 rounded border border-slate-200 bg-white text-[11px]"
                          />
                          <QuickAudioAction
                            adminToken={adminToken}
                            textToRead={selectedHotspot.autoReadText || selectedHotspot.title || ''}
                            lang="th"
                            audioUrl={selectedHotspot.audioUrlTh || ''}
                            translationText={selectedHotspot.autoReadTextTh || ''}
                            onTranslationChange={(val) => updateSelected({ autoReadTextTh: val })}
                            filePrefix={`hs_${selectedHotspot.id}_th`}
                            onAudioSaved={(url) => updateSelected({ audioUrlTh: url })}
                            compact
                          />
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {selectedHotspot.kind === 'external_link' && (
                <div className="p-3 rounded-xl bg-teal-50/70 border border-teal-200 space-y-2">
                  <label className="block text-xs font-bold text-teal-950">
                    رابط الصفحة / الموقع الخارجي (فتح مباشر)
                  </label>
                  <input
                    type="url"
                    dir="ltr"
                    value={selectedHotspot.externalUrl || ''}
                    onChange={(e) => updateSelected({ externalUrl: e.target.value })}
                    placeholder="https://example.com"
                    className="w-full px-3 py-2 rounded-lg border border-teal-200 bg-white text-xs font-mono focus:outline-none focus:border-teal-600"
                  />
                  <p className="text-[11px] text-teal-800 leading-relaxed">
                    عند نقر المشترك على هذه النقطة في الكتاب، يُفتح الرابط مباشرة في نفس الصفحة، وعند الضغط على زر الرجوع في الجوال يعود تلقائياً إلى نفس الصفحة في الكتاب.
                  </p>
                </div>
              )}

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-semibold text-slate-700">
                    ملف ثلاثي الأبعاد (GLB / GLTF من Drive أو Sketchfab)
                  </label>
                  <div className="flex items-center gap-3">
                    {onUploadMedia && (
                      <label className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:text-emerald-900 cursor-pointer">
                        <Upload className="w-3.5 h-3.5" />
                        <span>{uploading3d ? 'جارٍ الرفع...' : 'رفع 3D لـ Drive'}</span>
                        <input
                          type="file"
                          accept=".glb,.gltf,model/gltf-binary,model/gltf+json"
                          disabled={uploading3d}
                          onChange={handleUpload3dFile}
                          className="hidden"
                        />
                      </label>
                    )}
                    {onCheckMedia && selectedHotspot.model3dUrl && (
                      <button
                        type="button"
                        onClick={() => void handleCheckUrl(selectedHotspot.model3dUrl || '', 'model3d')}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
                      >
                        <ShieldCheck className="w-3.5 h-3.5" />
                        <span>فحص</span>
                      </button>
                    )}
                  </div>
                </div>
                <input
                  type="text"
                  dir="ltr"
                  value={selectedHotspot.model3dUrl || ''}
                  onChange={(e) => updateSelected({ model3dUrl: e.target.value })}
                  placeholder="https://drive.google.com/file/d/.../view أو رابط Sketchfab"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs focus:outline-none focus:border-sky-600"
                />
              </div>
            </div>

            <div className="pt-2 border-t border-slate-100 space-y-2.5">
              <label className="flex items-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(selectedHotspot.exercise)}
                  onChange={(e) => toggleExerciseLink(e.target.checked)}
                  className="rounded border-slate-300 text-sky-600 focus:ring-sky-600"
                />
                <span>إضافة زر رابط خارجي داخل البطاقة (اختياري)</span>
              </label>

              {selectedHotspot.exercise && (
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                  <input
                    type="text"
                    value={selectedHotspot.exercise.label}
                    onChange={(e) => updateExerciseField('label', e.target.value)}
                    placeholder="عنوان الزر"
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs"
                  />
                  <input
                    type="text"
                    dir="ltr"
                    value={selectedHotspot.exercise.url || ''}
                    onChange={(e) => updateExerciseField('url', e.target.value)}
                    placeholder="https://..."
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs"
                  />
                </div>
              )}
            </div>

            <div className="pt-3 border-t border-slate-200 flex items-center justify-between">
              <span className="text-[11px] font-mono tabular-nums text-slate-500">
                x:{selectedHotspot.x}% · y:{selectedHotspot.y}% · {selectedHotspot.width}×{selectedHotspot.height}%
              </span>
              <button
                type="button"
                onClick={() => {
                  onDeleteHotspot(selectedHotspot.id);
                  setSelectedId(null);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-red-600 hover:bg-red-50 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>حذف النقطة</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
