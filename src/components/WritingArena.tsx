import { useCallback, useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Eraser,
  Eye,
  EyeOff,
  PenTool,
  RotateCcw,
  Save,
  Undo2,
  Volume2,
} from 'lucide-react';
import type {
  SubscriberProfile,
  WritingLesson,
  WritingLessonSubject,
} from '../types/flipbook';
import { submitWritingDrawing } from '../utils/writingClient';
import { playArabicLessonAudio, stopAllAudio } from '../utils/arabicAudio';
import { getRetryStatus, recordRetryAttempt } from '../utils/retryLimit';
import ResilientImage from './ResilientImage';

interface WritingArenaProps {
  subject: WritingLessonSubject;
  lesson: WritingLesson;
  subscriber?: SubscriberProfile | null;
  subscriberToken?: string | null;
  isPreview?: boolean;
  onSubmitted?: () => void;
}

const PEN_COLORS = [
  { label: 'أسود', value: '#0f172a' },
  { label: 'أزرق', value: '#1d4ed8' },
  { label: 'بنفسجي', value: '#6d28d9' },
  { label: 'أخضر', value: '#047857' },
  { label: 'أحمر', value: '#be123c' },
];

export default function WritingArena({
  subject,
  lesson,
  subscriber,
  subscriberToken,
  isPreview = false,
  onSubmitted,
}: WritingArenaProps) {
  const retryKey = `${subject.subjectName}::${lesson.lessonNumber}`;
  const [retryStatus, setRetryStatus] = useState(() =>
    getRetryStatus('writing', subscriber, retryKey, lesson)
  );

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const strokesRef = useRef<string[]>([]); // dataURL snapshots for undo

  const [penColor, setPenColor] = useState('#0f172a');
  const [penSize, setPenSize] = useState(10);
  const [isEraser, setIsEraser] = useState(false);
  const [showGuide, setShowGuide] = useState(true);
  const [strokeCount, setStrokeCount] = useState(0);
  const [hasInk, setHasInk] = useState(false);
  const [audioPlaying, setAudioPlaying] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<{ ok: boolean; text: string; link?: string } | null>(null);

  const clearCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    strokesRef.current = [];
    setStrokeCount(0);
    setHasInk(false);
    setSaveMessage(null);
  }, []);

  useEffect(() => {
    setRetryStatus(getRetryStatus('writing', subscriber, retryKey, lesson));
    clearCanvas();
    return () => stopAllAudio();
  }, [retryKey, subscriber, lesson, clearCanvas]);

  const getPointerPos = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    // Snapshot for undo before starting new stroke
    strokesRef.current.push(canvas.toDataURL('image/png'));
    if (strokesRef.current.length > 25) strokesRef.current.shift();

    const pos = getPointerPos(e);
    drawingRef.current = true;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = isEraser ? penSize * 2.4 : penSize;
    if (isEraser) {
      ctx.globalCompositeOperation = 'destination-out';
    } else {
      ctx.globalCompositeOperation = 'source-over';
      ctx.strokeStyle = penColor;
    }
    ctx.beginPath();
    ctx.moveTo(pos.x, pos.y);
    ctx.lineTo(pos.x + 0.1, pos.y + 0.1);
    ctx.stroke();
    if (!isEraser) setHasInk(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const pos = getPointerPos(e);
    ctx.lineTo(pos.x, pos.y);
    ctx.stroke();
  };

  const handlePointerUp = () => {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    setStrokeCount((c) => c + 1);
  };

  const handleUndo = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const prev = strokesRef.current.pop();
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (!prev) {
      setHasInk(false);
      setStrokeCount(0);
      return;
    }
    const img = new Image();
    img.onload = () => {
      ctx.globalCompositeOperation = 'source-over';
      ctx.drawImage(img, 0, 0);
      setStrokeCount((c) => Math.max(0, c - 1));
    };
    img.src = prev;
  };

  const exportComposedPng = (): { dataUrl: string; score: number; details: string } | null => {
    const drawCanvas = canvasRef.current;
    if (!drawCanvas) return null;

    // Count drawn alpha pixels for a fair effort/completion score
    const dCtx = drawCanvas.getContext('2d');
    let filled = 0;
    if (dCtx) {
      const data = dCtx.getImageData(0, 0, drawCanvas.width, drawCanvas.height).data;
      for (let i = 3; i < data.length; i += 16) {
        if (data[i] > 40) filled++;
      }
    }
    const score = Math.min(100, Math.max(25, Math.round((filled / 420) * 100)));

    // Compose onto clean white background with faint guide text
    const out = document.createElement('canvas');
    out.width = drawCanvas.width;
    out.height = drawCanvas.height;
    const oCtx = out.getContext('2d');
    if (!oCtx) return null;
    oCtx.fillStyle = '#ffffff';
    oCtx.fillRect(0, 0, out.width, out.height);

    // Subtle ruled lines
    oCtx.strokeStyle = '#e2e8f0';
    oCtx.lineWidth = 2;
    oCtx.setLineDash([8, 8]);
    oCtx.beginPath();
    oCtx.moveTo(20, out.height * 0.72);
    oCtx.lineTo(out.width - 20, out.height * 0.72);
    oCtx.stroke();
    oCtx.setLineDash([]);

    if (showGuide && lesson.title) {
      oCtx.fillStyle = 'rgba(100, 116, 139, 0.14)';
      oCtx.font = `bold ${lesson.title.length > 4 ? 110 : 210}px sans-serif`;
      oCtx.textAlign = 'center';
      oCtx.textBaseline = 'middle';
      oCtx.fillText(lesson.title, out.width / 2, out.height / 2);
    }

    oCtx.drawImage(drawCanvas, 0, 0);

    const details = `عدد الخطوط: ${strokeCount} | التكرار المطلوب: ${lesson.repeatCount || 3}`;
    return { dataUrl: out.toDataURL('image/png'), score, details };
  };

  const handleSubmit = async () => {
    if (!subscriberToken || saving || !hasInk) return;
    if (!isPreview && !retryStatus.canRetry) return;
    const exported = exportComposedPng();
    if (!exported) return;

    setSaving(true);
    setSaveMessage(null);
    try {
      const res = await submitWritingDrawing(subscriberToken, {
        subjectName: subject.subjectName,
        lessonNumber: lesson.lessonNumber,
        category: lesson.category || 'حرف',
        text: lesson.title,
        dataUrl: exported.dataUrl,
        score: exported.score,
        details: exported.details,
      });
      if (res.success) {
        if (!isPreview) {
          recordRetryAttempt('writing', subscriber, retryKey);
          setRetryStatus(getRetryStatus('writing', subscriber, retryKey, lesson));
        }
        setSaveMessage({
          ok: true,
          text: isPreview
            ? `تم حفظ تجربة الكتابة بنجاح (${exported.score}%)`
            : `تم رفع خطك وحفظه للمعلم بنجاح!`,
          link: res.imageLink,
        });
        onSubmitted?.();
      } else {
        setSaveMessage({ ok: false, text: res.error || 'تعذر رفع صورة الكتابة.' });
      }
    } catch {
      setSaveMessage({ ok: false, text: 'تعذر الاتصال بالخادم.' });
    } finally {
      setSaving(false);
    }
  };

  const handlePlayAudio = (slow = false) => {
    void playArabicLessonAudio({
      text: lesson.autoReadText || lesson.title,
      slow,
      callbacks: {
        onStart: () => setAudioPlaying(true),
        onEnd: () => setAudioPlaying(false),
        onError: () => setAudioPlaying(false),
      },
    });
  };

  const levelLabel =
    lesson.difficultyLevel === 'easy'
      ? 'سهل'
      : lesson.difficultyLevel === 'hard'
      ? 'متقدم'
      : 'متوسط';

  return (
    <div dir="rtl" className="space-y-4">
      {/* Lesson Card Header */}
      <div className="rounded-2xl border border-violet-200 bg-violet-50/70 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-[11px] font-bold text-violet-700">
              {subject.subjectName} • {lesson.category || 'حرف'} • مستوى: {levelLabel}
            </p>
            <h3 className="text-lg font-extrabold text-slate-900 mt-0.5">{lesson.title}</h3>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => handlePlayAudio(false)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-700 text-white text-xs font-bold cursor-pointer"
            >
              <Volume2 className={`w-3.5 h-3.5 ${audioPlaying ? 'animate-pulse' : ''}`} />
              <span>استماع للنطق</span>
            </button>
            <button
              type="button"
              onClick={() => handlePlayAudio(true)}
              className="px-2.5 py-1.5 rounded-lg border border-violet-200 bg-white text-violet-700 hover:bg-violet-100 text-xs font-bold cursor-pointer"
            >
              بطيء
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-4">
          {lesson.imageUrl && (
            <div className="w-24 h-24 rounded-xl overflow-hidden border border-violet-200 bg-white shrink-0 flex items-center justify-center">
              <ResilientImage
                src={lesson.imageUrl}
                alt={lesson.title}
                className="w-full h-full object-contain"
                compactFallback
              />
            </div>
          )}
          <div className="flex-1 min-w-[180px] space-y-1 text-xs text-slate-700">
            <p>
              <strong>عدد التكرار المقترح:</strong> {lesson.repeatCount || 3} مرات
            </p>
            {lesson.strokeSteps && (
              <p className="bg-white/80 rounded-lg border border-violet-100 px-3 py-2 text-slate-700">
                <strong>خطوات الكتابة:</strong> {lesson.strokeSteps}
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Drawing Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white p-2.5">
        <div className="flex flex-wrap items-center gap-2">
          {PEN_COLORS.map((c) => (
            <button
              key={c.value}
              type="button"
              onClick={() => {
                setPenColor(c.value);
                setIsEraser(false);
              }}
              title={c.label}
              style={{ backgroundColor: c.value }}
              className={`w-6 h-6 rounded-full cursor-pointer transition-transform ${
                !isEraser && penColor === c.value ? 'ring-2 ring-offset-2 ring-violet-500 scale-110' : ''
              }`}
            />
          ))}
          <div className="h-5 w-px bg-slate-200 mx-1" />
          <input
            type="range"
            min={4}
            max={24}
            value={penSize}
            onChange={(e) => setPenSize(Number(e.target.value))}
            className="w-20 accent-violet-600"
            title="سُمك القلم"
          />
          <button
            type="button"
            onClick={() => setIsEraser((v) => !v)}
            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold cursor-pointer border ${
              isEraser
                ? 'border-violet-500 bg-violet-100 text-violet-800'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <Eraser className="w-3.5 h-3.5" />
            <span>ممحاة</span>
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShowGuide((v) => !v)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            {showGuide ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            <span>{showGuide ? 'إخفاء التتبع' : 'إظهار التتبع'}</span>
          </button>
          <button
            type="button"
            onClick={handleUndo}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
            title="تراجع"
          >
            <Undo2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={clearCanvas}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 text-xs font-bold cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>مسح</span>
          </button>
        </div>
      </div>

      {/* Canvas Stage */}
      <div className="relative rounded-2xl border-2 border-violet-200 bg-white overflow-hidden shadow-inner">
        {/* Ruled baseline */}
        <div
          className="absolute left-4 right-4 border-b-2 border-dashed border-slate-200 pointer-events-none"
          style={{ top: '72%' }}
        />
        {/* Faint tracing guide */}
        {showGuide && (
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none select-none overflow-hidden px-4">
            <span
              className={`font-extrabold text-slate-900/12 leading-none text-center ${
                lesson.title.length > 5 ? 'text-6xl sm:text-7xl' : 'text-[9rem] sm:text-[11rem]'
              }`}
            >
              {lesson.title}
            </span>
          </div>
        )}
        <canvas
          ref={canvasRef}
          width={800}
          height={420}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          className="relative z-10 w-full h-64 sm:h-80 touch-none cursor-crosshair block"
        />
        {!hasInk && (
          <div className="pointer-events-none absolute bottom-2 left-3 right-3 flex items-center justify-center gap-1.5 text-[11px] font-semibold text-slate-400">
            <PenTool className="w-3.5 h-3.5" />
            <span>اكتب بالقلم أو بالإصبع فوق الحرف المظلّل</span>
          </div>
        )}
      </div>

      {/* Submit Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[11px] font-semibold text-slate-500">
          {!isPreview &&
            (retryStatus.isUnlimited
              ? 'محاولات غير محدودة'
              : retryStatus.isDisabled
              ? retryStatus.canRetry
                ? 'محاولة واحدة فقط'
                : 'تم استهلاك المحاولة'
              : `المتبقي: ${retryStatus.remainingRetries} من ${retryStatus.maxRetries}`)}
        </span>

        {subscriberToken ? (
          <button
            type="button"
            disabled={saving || !hasInk || (!isPreview && !retryStatus.canRetry)}
            onClick={() => void handleSubmit()}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
          >
            <Save className="w-4 h-4" />
            <span>
              {saving
                ? 'جارٍ رفع الصورة وحفظها...'
                : isPreview
                ? 'حفظ تجربة الإدارة وإرسالها'
                : 'إرسال لوحة الكتابة للمعلم'}
            </span>
          </button>
        ) : (
          <span className="text-xs font-bold text-amber-700">
            سجّل دخول المشترك لحفظ خطك وإرساله للمعلم.
          </span>
        )}
      </div>

      {saveMessage && (
        <div
          className={`rounded-xl border px-3 py-2 text-xs font-bold flex items-center gap-2 ${
            saveMessage.ok
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-rose-200 bg-rose-50 text-rose-800'
          }`}
        >
          {saveMessage.ok && <CheckCircle2 className="w-4 h-4 shrink-0" />}
          <span>{saveMessage.text}</span>
          {saveMessage.link && (
            <a
              href={saveMessage.link}
              target="_blank"
              rel="noreferrer"
              className="underline mr-auto text-emerald-900"
            >
              فتح الصورة
            </a>
          )}
        </div>
      )}
    </div>
  );
}
