import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Info,
  Play,
  RotateCcw,
  Save,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import type { WritingLesson, WritingLessonStep } from '../types/flipbook';
import { formatDirectImageUrl } from './arRewardsService';
import { getArabicStepOrdinal, parseWritingStepsSafe } from '../utils/writingClient';
import { playArabicLessonAudio } from '../utils/arabicAudio';

interface StepMakerModalProps {
  isOpen: boolean;
  onClose: () => void;
  lesson: Pick<WritingLesson, 'title' | 'imageUrl' | 'strokeSteps' | 'steps'>;
  onSaveSteps: (steps: WritingLessonStep[]) => void;
}

export const StepMakerModal: React.FC<StepMakerModalProps> = ({
  isOpen,
  onClose,
  lesson,
  onSaveSteps,
}) => {
  const [steps, setSteps] = useState<WritingLessonStep[]>([]);
  const [pendingStartRel, setPendingStartRel] = useState<{ x: number; y: number } | null>(null);
  const [previewingStepIndex, setPreviewingStepIndex] = useState<number | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imageRef = useRef<HTMLImageElement | null>(null);
  const imgBoundsRef = useRef<{ x: number; y: number; width: number; height: number }>({
    x: 40,
    y: 40,
    width: 420,
    height: 420,
  });

  const directImgUrl = formatDirectImageUrl(lesson.imageUrl);

  useEffect(() => {
    if (!isOpen) return;
    const initial =
      lesson.steps && lesson.steps.length > 0
        ? lesson.steps
        : parseWritingStepsSafe(lesson.strokeSteps);
    setSteps(initial.map((s, idx) => ({ ...s, stepNumber: idx + 1 })));
    setPendingStartRel(null);
    setPreviewingStepIndex(null);
  }, [isOpen, lesson.steps, lesson.strokeSteps]);

  const drawCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const width = canvas.width;
    const height = canvas.height;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);

    ctx.strokeStyle = '#f1f5f9';
    ctx.lineWidth = 1;
    for (let x = 0; x < width; x += 35) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }
    for (let y = 0; y < height; y += 35) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }

    const pad = 40;
    const availW = width - pad * 2;
    const availH = height - pad * 2;
    let dw = availW;
    let dh = availH;
    let dx = pad;
    let dy = pad;

    if (imageRef.current && imageRef.current.complete && imageRef.current.naturalWidth > 0) {
      const img = imageRef.current;
      const scale = Math.min(availW / img.naturalWidth, availH / img.naturalHeight);
      dw = img.naturalWidth * scale;
      dh = img.naturalHeight * scale;
      dx = (width - dw) / 2;
      dy = (height - dh) / 2;
      ctx.save();
      ctx.globalAlpha = 0.9;
      ctx.drawImage(img, dx, dy, dw, dh);
      ctx.restore();
    } else if (lesson.title) {
      ctx.save();
      ctx.fillStyle = '#cbd5e1';
      ctx.font = 'bold 160px "Cairo", "Tajawal", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(lesson.title.slice(0, 6), width / 2, height / 2);
      ctx.restore();
    }

    imgBoundsRef.current = { x: dx, y: dy, width: dw, height: dh };

    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 1;
    ctx.strokeRect(dx, dy, dw, dh);

    steps.forEach((s, idx) => {
      const isHighlighted = previewingStepIndex === idx;
      const sx = dx + s.startX * dw;
      const sy = dy + s.startY * dh;
      const ex = dx + s.endX * dw;
      const ey = dy + s.endY * dh;

      // Subtle dashed guide connector
      ctx.save();
      ctx.setLineDash([5, 4]);
      ctx.strokeStyle = isHighlighted ? 'rgba(245, 158, 11, 0.95)' : 'rgba(100, 116, 139, 0.45)';
      ctx.lineWidth = isHighlighted ? 3 : 1.75;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(ex, ey);
      ctx.stroke();
      ctx.restore();

      // Green start dot
      ctx.save();
      ctx.shadowColor = 'rgba(16, 185, 129, 0.7)';
      ctx.shadowBlur = isHighlighted ? 12 : 5;
      ctx.fillStyle = '#10b981';
      ctx.beginPath();
      ctx.arc(sx, sy, isHighlighted ? 11 : 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 10px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(s.stepNumber), sx, sy + 0.5);
      ctx.restore();

      // Red end dot
      ctx.save();
      ctx.shadowColor = 'rgba(239, 68, 68, 0.7)';
      ctx.shadowBlur = isHighlighted ? 12 : 5;
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.arc(ex, ey, isHighlighted ? 8.5 : 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.8;
      ctx.stroke();
      ctx.restore();
    });

    if (pendingStartRel) {
      const psx = dx + pendingStartRel.x * dw;
      const psy = dy + pendingStartRel.y * dh;
      ctx.save();
      ctx.shadowColor = 'rgba(16, 185, 129, 0.9)';
      ctx.shadowBlur = 12;
      ctx.fillStyle = '#10b981';
      ctx.beginPath();
      ctx.arc(psx, psy, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.restore();
    }
  }, [lesson.title, pendingStartRel, previewingStepIndex, steps]);

  useEffect(() => {
    if (!isOpen) return;
    if (!directImgUrl) {
      imageRef.current = null;
      drawCanvas();
      return;
    }
    const img = new Image();
    img.referrerPolicy = 'no-referrer';
    img.onload = () => {
      imageRef.current = img;
      drawCanvas();
    };
    img.onerror = () => {
      imageRef.current = null;
      drawCanvas();
    };
    img.src = directImgUrl;
  }, [directImgUrl, isOpen, drawCanvas]);

  useEffect(() => {
    if (isOpen) drawCanvas();
  }, [isOpen, drawCanvas]);

  if (!isOpen) return null;

  const getStepAudioPrompt = (s: WritingLessonStep) => {
    const custom = (s.audioHint || '').trim();
    return custom || getArabicStepOrdinal(s.stepNumber);
  };

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    const cx = (e.clientX - rect.left) * scaleX;
    const cy = (e.clientY - rect.top) * scaleY;

    const bounds = imgBoundsRef.current;
    const relX = Math.max(0, Math.min(1, Number(((cx - bounds.x) / bounds.width).toFixed(4))));
    const relY = Math.max(0, Math.min(1, Number(((cy - bounds.y) / bounds.height).toFixed(4))));

    if (!pendingStartRel) {
      setPendingStartRel({ x: relX, y: relY });
    } else {
      const nextNum = steps.length + 1;
      const newStep: WritingLessonStep = {
        id: `step_${Date.now()}_${nextNum}`,
        stepNumber: nextNum,
        title: getArabicStepOrdinal(nextNum),
        startX: pendingStartRel.x,
        startY: pendingStartRel.y,
        endX: relX,
        endY: relY,
        audioHint: '',
      };
      setSteps((prev) => [...prev, newStep]);
      setPendingStartRel(null);
    }
  };

  const handleUpdateStepAudio = (stepId: string, audioHint: string) => {
    setSteps((prev) => prev.map((s) => (s.id === stepId ? { ...s, audioHint } : s)));
  };

  const handleDeleteStep = (stepId: string) => {
    setSteps((prev) =>
      prev
        .filter((s) => s.id !== stepId)
        .map((s, idx) => ({
          ...s,
          stepNumber: idx + 1,
          title: getArabicStepOrdinal(idx + 1),
        }))
    );
  };

  const handlePreviewSteps = async () => {
    for (let i = 0; i < steps.length; i++) {
      setPreviewingStepIndex(i);
      const prompt = getStepAudioPrompt(steps[i]);
      void playArabicLessonAudio({ text: prompt });
      await new Promise((r) => setTimeout(r, 1500));
    }
    setPreviewingStepIndex(null);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-3 backdrop-blur-sm sm:p-5"
      dir="rtl"
    >
      <div className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-3xl border border-slate-700 bg-slate-900 text-white shadow-2xl">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 bg-slate-950/70 px-5 py-3.5">
          <div>
            <h2 className="text-sm font-black text-amber-300 sm:text-base">
              صانع خطوات رسم الحرف — {lesson.title || 'درس جديد'}
            </h2>
            <p className="text-[11px] text-slate-400">
              انقر لتعيين نقطة البداية الخضراء 🟢 ثم نقطة النهاية الحمراء 🔴 لكل جزء من الحرف.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                onSaveSteps(steps);
                onClose();
              }}
              className="flex cursor-pointer items-center gap-1.5 rounded-xl bg-amber-500 px-4 py-2 text-xs font-black text-slate-950 hover:bg-amber-400"
            >
              <Save className="h-4 w-4" />
              حفظ الخطوات ({steps.length})
            </button>
            <button
              type="button"
              onClick={onClose}
              className="cursor-pointer rounded-xl border border-slate-700 bg-slate-800 p-2 text-slate-300 hover:bg-slate-700"
              title="إغلاق"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="grid flex-1 grid-cols-1 gap-4 overflow-y-auto p-4 lg:grid-cols-12">
          {/* Canvas Column */}
          <div className="flex flex-col items-center lg:col-span-7">
            <div className="mb-2.5 flex w-full items-center justify-between rounded-xl border border-slate-800 bg-slate-950/90 px-3 py-2 text-xs text-slate-300">
              <div className="flex items-center gap-2">
                <Info className="h-4 w-4 shrink-0 text-amber-400" />
                <span>
                  {!pendingStartRel
                    ? `انقر لتحديد نقطة البداية الخضراء 🟢 للخطوة ${steps.length + 1}`
                    : 'انقر الآن لتحديد نقطة النهاية الحمراء 🔴 لإكمال هذه الخطوة'}
                </span>
              </div>
              {pendingStartRel && (
                <button
                  type="button"
                  onClick={() => setPendingStartRel(null)}
                  className="cursor-pointer rounded bg-rose-500/20 px-2 py-0.5 text-[10px] font-bold text-rose-300 hover:bg-rose-500/30"
                >
                  إلغاء البداية
                </button>
              )}
            </div>

            <div className="relative cursor-crosshair overflow-hidden rounded-2xl border-2 border-slate-300 bg-white shadow-xl">
              <canvas
                ref={canvasRef}
                width={500}
                height={500}
                onClick={handleCanvasClick}
                className="block aspect-square w-full max-w-[420px] object-contain"
              />
            </div>

            <div className="mt-2.5 flex flex-wrap items-center gap-4 text-[11px] text-slate-300">
              <span className="flex items-center gap-1.5">
                <span className="h-3 w-3 rounded-full border border-white bg-emerald-500" />
                نقطة البداية (🟢)
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-3 w-3 rounded-full border border-white bg-rose-500" />
                نقطة النهاية (🔴)
              </span>
            </div>
          </div>

          {/* Steps Panel */}
          <div className="flex flex-col overflow-hidden rounded-2xl border border-slate-800 bg-slate-950/60 p-4 lg:col-span-5">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-xs font-bold text-slate-100 sm:text-sm">
                خطوات الحرف ({steps.length})
              </h3>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => void handlePreviewSteps()}
                  disabled={steps.length === 0}
                  className="flex cursor-pointer items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-bold text-slate-200 hover:bg-slate-700 disabled:opacity-40"
                >
                  <Play className="h-3.5 w-3.5 text-emerald-400" />
                  معاينة النطق
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSteps([]);
                    setPendingStartRel(null);
                  }}
                  disabled={steps.length === 0}
                  className="cursor-pointer rounded-lg border border-slate-700 bg-slate-800 p-1.5 text-slate-400 hover:bg-rose-500/20 hover:text-rose-300 disabled:opacity-40"
                  title="مسح كافة الخطوات"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <div className="mt-3 flex-1 space-y-2.5 overflow-y-auto pl-1">
              {steps.map((s, idx) => {
                const isSelected = previewingStepIndex === idx;
                const defaultLabel = getArabicStepOrdinal(s.stepNumber);
                return (
                  <div
                    key={s.id}
                    className={`space-y-2 rounded-2xl border p-3 transition-all ${
                      isSelected
                        ? 'border-amber-500 bg-amber-500/10'
                        : 'border-slate-800 bg-slate-900/90 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-slate-700 bg-slate-950 font-mono text-xs font-bold text-amber-400">
                          {s.stepNumber}
                        </span>
                        <span className="text-xs font-bold text-slate-100">{defaultLabel}</span>
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => void playArabicLessonAudio({ text: getStepAudioPrompt(s) })}
                          title="استماع للتوجيه الصوتي"
                          className="cursor-pointer rounded-lg bg-slate-800 p-1.5 text-slate-300 hover:bg-slate-700 hover:text-amber-400"
                        >
                          <Volume2 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteStep(s.id)}
                          title="حذف الخطوة"
                          className="cursor-pointer rounded-lg bg-slate-800 p-1.5 text-slate-400 hover:bg-rose-500/20 hover:text-rose-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                    <input
                      type="text"
                      value={s.audioHint || ''}
                      onChange={(e) => handleUpdateStepAudio(s.id, e.target.value)}
                      placeholder={`نص التوجيه الصوتي (الافتراضي: ${defaultLabel})`}
                      className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-slate-100 placeholder-slate-500 focus:border-amber-500 focus:outline-none"
                    />
                  </div>
                );
              })}

              {steps.length === 0 && (
                <div className="py-10 text-center text-slate-500">
                  <CheckCircle2 className="mx-auto mb-2 h-7 w-7 text-slate-600" />
                  <p className="text-xs font-bold">لا توجد خطوات مضافة بعد</p>
                  <p className="mt-1 text-[11px]">
                    انقر على اللوحة لتحديد نقطة البداية الخضراء 🟢 ثم النهاية الحمراء 🔴
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
