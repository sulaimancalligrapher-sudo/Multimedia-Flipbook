import React, { useMemo, useRef, useState } from 'react';
import {
  Box,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Crop,
  ExternalLink,
  Eye,
  EyeOff,
  Headphones,
  Image as ImageIcon,
  Layers,
  MonitorPlay,
  Play,
  Plus,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  HotspotBadgePosition,
  HotspotIndicatorStyle,
  HotspotItem,
  HotspotKind,
  SpokeExerciseLink,
  SpokeProgramLesson,
} from '../types/flipbook';
import {
  BADGE_POSITION_OPTIONS,
  getBadgePositionClass,
  getVisibleBadgeText,
} from '../utils/hotspotBadge';
import {
  mapExerciseTypeToSpokeLessonType,
  mapSpokeLessonTypeToExerciseType,
  SPOKE_LESSON_TYPE_LABELS,
} from '../utils/spokeLinks';
import ResilientImage from './ResilientImage';

function renderPreviewKindIcon(kind: HotspotKind) {
  switch (kind) {
    case 'video':
      return <Play className="w-3 h-3 shrink-0" />;
    case 'spoke_video':
      return <MonitorPlay className="w-3 h-3 shrink-0" />;
    case 'audio':
      return <Headphones className="w-3 h-3 shrink-0" />;
    case 'image':
      return <ImageIcon className="w-3 h-3 shrink-0" />;
    case 'model3d':
      return <Box className="w-3 h-3 shrink-0" />;
    case 'exercise':
      return <ExternalLink className="w-3 h-3 shrink-0" />;
    default:
      return <Layers className="w-3 h-3 shrink-0" />;
  }
}

interface HotspotEditorProps {
  numPages: number;
  currentPage: number;
  renderedPages: Record<number, string>;
  hotspots: HotspotItem[];
  programId?: string;
  programName?: string;
  programLessons?: SpokeProgramLesson[];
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
  numPages,
  currentPage,
  renderedPages,
  hotspots,
  programId,
  programName,
  programLessons = [],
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

  const availableExerciseTypes = useMemo(() => {
    if (programLessons.length === 0) return null;
    const set = new Set<SpokeExerciseLink['exerciseType']>();
    for (const lesson of programLessons) {
      set.add(mapSpokeLessonTypeToExerciseType(lesson.exerciseType));
    }
    return set;
  }, [programLessons]);

  const matchedSelectedLessonKey = useMemo(() => {
    const ex = selectedHotspot?.exercise;
    if (!ex || programLessons.length === 0) return '';
    const spokeType = mapExerciseTypeToSpokeLessonType(ex.exerciseType);
    if (!spokeType) return '';
    const exact = programLessons.find(
      (l) =>
        l.exerciseType === spokeType &&
        ((ex.lessonId && (l.lessonId === ex.lessonId || l.topicName === ex.lessonId)) ||
          l.key === ex.lessonId)
    );
    return exact?.key || '';
  }, [selectedHotspot?.exercise, programLessons]);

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
      const firstLesson = programLessons[0];
      if (firstLesson) {
        updateSelected({
          exercise: {
            label: `${SPOKE_LESSON_TYPE_LABELS[firstLesson.exerciseType]}: ${firstLesson.topicName}`,
            exerciseType: mapSpokeLessonTypeToExerciseType(firstLesson.exerciseType),
            lessonId: firstLesson.lessonId || firstLesson.topicName,
            url: '',
          },
        });
      } else {
        updateSelected({
          exercise: {
            label: 'انتقل إلى التمرين في spoke-2',
            exerciseType: 'arWriting',
            lessonId: `lesson-p${currentPage}`,
            url: '',
          },
        });
      }
    }
  };

  const applyProgramLesson = (lessonKey: string) => {
    if (!selectedHotspot?.exercise) return;
    const picked = programLessons.find((l) => l.key === lessonKey);
    if (!picked) return;
    updateSelected({
      exercise: {
        ...selectedHotspot.exercise,
        label: `${SPOKE_LESSON_TYPE_LABELS[picked.exerciseType]}: ${picked.topicName}`,
        exerciseType: mapSpokeLessonTypeToExerciseType(picked.exerciseType),
        lessonId: picked.lessonId || picked.topicName,
      },
    });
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
                  value={selectedHotspot.kind}
                  onChange={(e) => updateSelected({ kind: e.target.value as HotspotKind })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm bg-white focus:outline-none focus:border-sky-600"
                >
                  <option value="rich">بطاقة شاملة (صور + صوت + فيديو + 3D)</option>
                  <option value="image">تكبير / صور شرح</option>
                  <option value="video">تشغيل فيديو</option>
                  <option value="spoke_video">فيديو تفاعلي (spoke-2)</option>
                  <option value="audio">تشغيل صوت</option>
                  <option value="model3d">مجسم ثلاثي الأبعاد (3D)</option>
                  <option value="exercise">انتقال إلى تمرين</option>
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

            {selectedHotspot.kind === 'spoke_video' && (
              <div className="p-3 rounded-xl bg-sky-50 border border-sky-200 text-xs text-sky-900 space-y-1 leading-relaxed">
                <div className="font-bold flex items-center gap-1.5">
                  <MonitorPlay className="w-4 h-4 text-sky-700 shrink-0" />
                  <span>ربط مباشر مع الفيديو التفاعلي في spoke-2</span>
                </div>
                <p>
                  عند نقر المشترك على هذه النقطة ستُفتح نافذة الفيديو التفاعلي من spoke-2 كما هي مع تمرير بيانات حسابه تلقائياً، وتُسجَّل الإجابات مباشرة في ورقة spoke-2 دون أي تعديل على كود المنصة.
                </p>
                <p className="text-[11px] text-sky-700">
                  ملاحظة: لأننا لا نعدّل spoke-2، يختار المشترك الدرس المطلوب من قائمة دروسه داخل نافذة الفيديو.
                </p>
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
              </div>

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
                <span>إضافة زر انتقال إلى تمرين في منصة spoke-2</span>
              </label>

              {selectedHotspot.exercise && (
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                  {programLessons.length > 0 ? (
                    <div className="space-y-1">
                      <label className="block text-[11px] font-semibold text-slate-700">
                        اختر درساً أو تمريناً من برنامج «{programName || programId}» ({programLessons.length})
                      </label>
                      <select
                        value={matchedSelectedLessonKey}
                        onChange={(e) => applyProgramLesson(e.target.value)}
                        className="w-full px-2.5 py-2 rounded-lg border border-sky-200 bg-white text-xs font-medium focus:outline-none focus:border-sky-600"
                      >
                        <option value="">— اختر من تمارين البرنامج —</option>
                        {programLessons.map((lesson) => (
                          <option key={lesson.key} value={lesson.key}>
                            {SPOKE_LESSON_TYPE_LABELS[lesson.exerciseType]} · {lesson.topicName}
                            {lesson.groupName ? ` (${lesson.groupName})` : ''}
                          </option>
                        ))}
                      </select>
                    </div>
                  ) : (
                    <p className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
                      {programId
                        ? `لم يتم العثور على دروس مجدولة لبرنامج «${programName || programId}» في spoke-2 حالياً.`
                        : 'اربط هذا الكتاب ببرنامج spoke-2 من تبويب «إدارة الكتب» لتظهر لك دروسه وتمارينه الفعلية فقط.'}
                    </p>
                  )}

                  <input
                    type="text"
                    value={selectedHotspot.exercise.label}
                    onChange={(e) => updateExerciseField('label', e.target.value)}
                    placeholder="عنوان زر التمرين"
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      value={selectedHotspot.exercise.exerciseType}
                      onChange={(e) =>
                        updateExerciseField(
                          'exerciseType',
                          e.target.value as SpokeExerciseLink['exerciseType']
                        )
                      }
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs"
                    >
                      {(
                        [
                          { value: 'pronunciation', label: 'النطق (pronunciation)' },
                          { value: 'matching', label: 'المطابقة (matching)' },
                          { value: 'dictation', label: 'الإملاء (dictation)' },
                          { value: 'arWriting', label: 'سبورة الخط (writing)' },
                          { value: 'catch', label: 'لعبة الالتقاط (catch)' },
                          { value: 'video', label: 'الفيديو التفاعلي (video)' },
                          { value: 'custom', label: 'رابط خارجي' },
                        ] as Array<{ value: SpokeExerciseLink['exerciseType']; label: string }>
                      )
                        .filter(
                          (opt) =>
                            !availableExerciseTypes ||
                            opt.value === 'custom' ||
                            opt.value === selectedHotspot.exercise?.exerciseType ||
                            availableExerciseTypes.has(opt.value)
                        )
                        .map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                    </select>
                    <input
                      type="text"
                      dir="ltr"
                      value={selectedHotspot.exercise.lessonId || ''}
                      onChange={(e) => updateExerciseField('lessonId', e.target.value)}
                      placeholder="lessonId"
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-mono"
                    />
                  </div>
                  <input
                    type="text"
                    dir="ltr"
                    value={selectedHotspot.exercise.url || ''}
                    onChange={(e) => updateExerciseField('url', e.target.value)}
                    placeholder="رابط مباشر اختياري (إن وُجد)"
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs"
                  />
                  <p className="text-[11px] text-slate-500 leading-relaxed">
                    خيار «الفيديو التفاعلي (video)» يفتح قسم الفيديو مباشرة في spoke-2. بقية الأنواع تفتح حساب المشترك في spoke-2 مباشرة ما لم تضف رابطاً مخصصاً أعلاه.
                  </p>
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
