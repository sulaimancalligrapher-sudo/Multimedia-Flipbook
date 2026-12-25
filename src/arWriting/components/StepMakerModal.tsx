import React, { useState, useRef, useEffect } from 'react';
import { DrawingTemplate, LessonStep } from '../types/drawing';
import { formatDirectImageUrl } from '../utils/urlHelper';
import { audioService } from '../services/audioService';
import { getArabicOrdinal, getStepAudioPrompt, sheetService } from '../services/sheetService';
import QuickAudioAction from '../../components/QuickAudioAction';
import { resolvePlayableAudioUrl } from '../../utils/audioStudio';
import {
  X,
  Play,
  Save,
  Volume2,
  Sparkles,
  Info,
  CheckCircle2,
  RotateCcw,
  Check,
  Trash2
} from 'lucide-react';

interface StepMakerModalProps {
  isOpen: boolean;
  onClose: () => void;
  lesson: DrawingTemplate;
  onSaveSteps: (updatedLesson: DrawingTemplate) => void;
}

export const StepMakerModal: React.FC<StepMakerModalProps> = ({
  isOpen,
  onClose,
  lesson,
  onSaveSteps,
}) => {
  const [steps, setSteps] = useState<LessonStep[]>(() => {
    if (lesson.steps && lesson.steps.length > 0) return lesson.steps;
    if (lesson.stepsData) {
      try {
        const parsed = JSON.parse(lesson.stepsData);
        if (Array.isArray(parsed)) return parsed;
      } catch {}
    }
    return [];
  });

  // Pending start point in image-relative coordinates [0, 1]
  const [pendingStartRel, setPendingStartRel] = useState<{ x: number; y: number } | null>(null);
  const [previewingStepIndex, setPreviewingStepIndex] = useState<number | null>(null);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imageRef = useRef<HTMLImageElement | null>(null);

  // Exact image rectangle on canvas
  const imgBoundsRef = useRef<{ x: number; y: number; width: number; height: number }>({
    x: 40,
    y: 40,
    width: 420,
    height: 420
  });

  const directImgUrl = formatDirectImageUrl(lesson.imageUrl);

  // Load image
  useEffect(() => {
    if (directImgUrl) {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.src = directImgUrl;
      img.onload = () => {
        imageRef.current = img;
        drawCanvas();
      };
    } else {
      imageRef.current = null;
    }
  }, [directImgUrl]);

  // Redraw whenever steps, pendingStartRel, or previewingStepIndex changes
  useEffect(() => {
    drawCanvas();
  }, [steps, pendingStartRel, previewingStepIndex]);

  if (!isOpen) return null;

  // Draw on Canvas
  const drawCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const width = canvas.width;
    const height = canvas.height;

    // 1. Crisp white background
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);

    // 2. Subtle grid lines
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

    // 3. Compute exact image draw bounds
    const pad = 40;
    const availW = width - pad * 2;
    const availH = height - pad * 2;

    let dw = availW;
    let dh = availH;
    let dx = pad;
    let dy = pad;

    if (imageRef.current) {
      const img = imageRef.current;
      const nw = img.width || 500;
      const nh = img.height || 500;
      const scale = Math.min(availW / nw, availH / nh);
      dw = nw * scale;
      dh = nh * scale;
      dx = (width - dw) / 2;
      dy = (height - dh) / 2;

      ctx.save();
      ctx.globalAlpha = 0.9;
      ctx.drawImage(img, dx, dy, dw, dh);
      ctx.restore();
    } else if (lesson.svgData) {
      const img = new Image();
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(lesson.svgData);
      img.onload = () => {
        ctx.save();
        ctx.globalAlpha = 0.9;
        ctx.drawImage(img, dx, dy, dw, dh);
        ctx.restore();
      };
    }

    imgBoundsRef.current = { x: dx, y: dy, width: dw, height: dh };

    // Draw image outline bounds softly
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 1;
    ctx.strokeRect(dx, dy, dw, dh);

    // 4. Draw existing steps: GREEN DOT (start), RED DOT (end), STEP BADGE (outside) - NO ARROWS!
    steps.forEach((s, idx) => {
      const isHighlighted = previewingStepIndex === idx;

      // Transform image-relative [0, 1] coordinates into canvas pixels
      const sx = dx + s.startX * dw;
      const sy = dy + s.startY * dh;
      const ex = dx + s.endX * dw;
      const ey = dy + s.endY * dh;

      drawStepPoints(ctx, sx, sy, ex, ey, isHighlighted);
    });

    // 5. Draw pending start point if waiting for second click (only glowing green dot 🟢)
    if (pendingStartRel) {
      const psx = dx + pendingStartRel.x * dw;
      const psy = dy + pendingStartRel.y * dh;

      ctx.save();
      ctx.shadowColor = 'rgba(16, 185, 129, 0.9)';
      ctx.shadowBlur = 10;
      ctx.fillStyle = '#10b981';
      ctx.beginPath();
      ctx.arc(psx, psy, 6.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
    }
  };

  // Helper to draw clean dots ONLY - NO LINES, NO NUMBERS, NO ARROWS
  const drawStepPoints = (
    ctx: CanvasRenderingContext2D,
    sx: number,
    sy: number,
    ex: number,
    ey: number,
    isHighlighted: boolean
  ) => {
    ctx.save();

    // 1. Start Point: Small Green Dot 🟢
    ctx.shadowColor = 'rgba(16, 185, 129, 0.7)';
    ctx.shadowBlur = isHighlighted ? 10 : 4;
    ctx.fillStyle = '#10b981';
    ctx.beginPath();
    ctx.arc(sx, sy, isHighlighted ? 7 : 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // 2. End Point: Small Red Dot 🔴
    ctx.shadowColor = 'rgba(239, 68, 68, 0.7)';
    ctx.shadowBlur = isHighlighted ? 10 : 4;
    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.arc(ex, ey, isHighlighted ? 7 : 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.restore();
  };

  // Update audio hint text for a specific step
  const handleUpdateStepAudio = (stepId: string, audioHint: string) => {
    setSteps(prev => prev.map(s => s.id === stepId ? { ...s, audioHint } : s));
  };

  const handleUpdateStepField = (
    stepId: string,
    field: 'audioUrl' | 'audioUrlEn' | 'audioUrlTh' | 'audioHintEn' | 'audioHintTh',
    value: string
  ) => {
    setSteps(prev => prev.map(s => s.id === stepId ? { ...s, [field]: value } : s));
  };

  // Canvas Click: Computes coordinates RELATIVE TO THE IMAGE BOUNDS [0, 1]
  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const clickX = ((e.clientX - rect.left) / rect.width) * canvas.width;
    const clickY = ((e.clientY - rect.top) / rect.height) * canvas.height;

    const b = imgBoundsRef.current;
    // Map to normalized image coordinates [0, 1]
    const relX = Math.max(0, Math.min(1, (clickX - b.x) / b.width));
    const relY = Math.max(0, Math.min(1, (clickY - b.y) / b.height));

    if (!pendingStartRel) {
      // First click: Start Point (Green 🟢)
      setPendingStartRel({ x: relX, y: relY });
      audioService.playStrokeStart();
    } else {
      // Second click: End Point (Red 🔴) -> Create Step
      const newStepNumber = steps.length + 1;
      const title = `الخطوة ${newStepNumber}`;

      const newStep: LessonStep = {
        id: `step_${Date.now()}_${newStepNumber}`,
        stepNumber: newStepNumber,
        title,
        startX: pendingStartRel.x,
        startY: pendingStartRel.y,
        endX: relX,
        endY: relY,
        audioHint: '' // user can fill in the dedicated field or leave empty
      };

      setSteps(prev => [...prev, newStep]);
      setPendingStartRel(null);
      audioService.speakArabic(getArabicOrdinal(newStepNumber));
    }
  };

  // Preview steps sequence with audio reading
  const handlePreviewSteps = () => {
    if (steps.length === 0) {
      audioService.speakArabic('لم تقم بإضافة أي خطوات بعد');
      return;
    }

    let idx = 0;
    const playNext = () => {
      if (idx < steps.length) {
        setPreviewingStepIndex(idx);
        const s = steps[idx];
        const textToSpeak = getStepAudioPrompt(s);
        audioService.speakArabic(textToSpeak);
        idx++;
        setTimeout(playNext, 2200);
      } else {
        setPreviewingStepIndex(null);
        audioService.speakArabic('اكتملت معاينة خطوات الحرف');
      }
    };

    playNext();
  };

  // Delete single step
  const handleDeleteStep = (stepId: string) => {
    const filtered = steps.filter(s => s.id !== stepId);
    const renumbered = filtered.map((s, i) => ({ ...s, stepNumber: i + 1 }));
    setSteps(renumbered);
    audioService.speakArabic('تم حذف الخطوة');
  };

  // Reset all
  const handleResetAll = () => {
    if (window.confirm('هل تريد مسح جميع الخطوات المحددة؟')) {
      setSteps([]);
      setPendingStartRel(null);
    }
  };

  // Save Steps to draft lesson
  const handleSave = () => {
    const updatedLesson: DrawingTemplate = {
      ...lesson,
      steps,
      stepsData: JSON.stringify(steps)
    };
    onSaveSteps(updatedLesson);
    audioService.speakArabic(`تم اعتماد ${steps.length} خطوات للحرف بنجاح`);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center p-3 sm:p-5 bg-slate-950/85 backdrop-blur-md animate-in fade-in duration-200">
      <div className="relative w-full max-w-5xl max-h-[92vh] bg-slate-900 border border-slate-800 rounded-3xl shadow-2xl flex flex-col overflow-hidden text-slate-100">
        
        {/* Header */}
        <div className="p-4 sm:p-5 border-b border-slate-800 flex items-center justify-between gap-4 bg-slate-900/95">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-400 font-bold">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-bold text-amber-400 flex items-center gap-2">
                <span>صانع خطوات الحرف (Step Maker)</span>
                <span className="text-xs px-2.5 py-0.5 rounded-full bg-slate-800 text-slate-300 border border-slate-700">
                  {lesson.title || 'درس جديد'}
                </span>
              </h2>
              <p className="text-xs text-slate-400">
                حدد نقطة البداية الخضراء 🟢 ونقطة النهاية الحمراء 🔴 لكل جزء بدقة مليمترية دون أي أسهم مشوشة
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={handleSave}
              className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs sm:text-sm shadow-md transition-all active:scale-95 cursor-pointer"
            >
              <Check className="w-4 h-4" />
              <span>اعتماد الخطوات ({steps.length})</span>
            </button>

            <button
              onClick={onClose}
              className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Workspace Body */}
        <div className="flex-1 overflow-hidden grid grid-cols-1 lg:grid-cols-12 gap-4 p-4 sm:p-5">
          
          {/* Canvas Interactive Area (Left/Center - 7 cols) */}
          <div className="lg:col-span-7 flex flex-col items-center justify-center bg-slate-950/60 rounded-2xl border border-slate-800 p-3 sm:p-4 relative overflow-hidden">
            
            {/* Guide Instructions Banner */}
            <div className="w-full mb-2.5 px-3 py-2 rounded-xl bg-slate-900/90 border border-slate-800 text-xs flex items-center justify-between text-slate-300">
              <div className="flex items-center gap-2">
                <Info className="w-4 h-4 text-amber-400 shrink-0" />
                <span>
                  {!pendingStartRel
                    ? 'انقر لتحديد نقطة البداية الخضراء 🟢 للسن الأول.'
                    : 'انقر لتحديد نقطة النهاية الحمراء 🔴 لإكمال هذا الجزء.'}
                </span>
              </div>
              {pendingStartRel && (
                <button
                  onClick={() => setPendingStartRel(null)}
                  className="px-2 py-0.5 rounded bg-rose-500/20 text-rose-400 text-[10px] font-bold"
                >
                  إلغاء البداية
                </button>
              )}
            </div>

            {/* Visual Canvas (500x500 Crisp White) */}
            <div className="relative rounded-2xl overflow-hidden border-2 border-slate-300 shadow-xl bg-white cursor-crosshair">
              <canvas
                ref={canvasRef}
                width={500}
                height={500}
                onClick={handleCanvasClick}
                className="w-full max-w-[420px] aspect-square object-contain block"
              />
            </div>

            {/* Legend */}
            <div className="flex items-center gap-4 text-[11px] text-slate-300 mt-2.5">
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 border border-white" />
                <span>نقطة الانطلاق (البداية 🟢)</span>
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-rose-500 border border-white" />
                <span>نقطة الوقوف (النهاية 🔴)</span>
              </span>
            </div>
          </div>

          {/* Steps Management Panel (Right - 5 cols) */}
          <div className="lg:col-span-5 flex flex-col bg-slate-900/90 rounded-2xl border border-slate-800 p-4 overflow-hidden">
            
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <h3 className="font-bold text-xs sm:text-sm text-slate-100 flex items-center gap-2">
                <span>خطوات الحرف ({steps.length})</span>
              </h3>

              <div className="flex items-center gap-1.5">
                <button
                  onClick={handlePreviewSteps}
                  disabled={steps.length === 0}
                  title="معاينة تسلسل قراءة الخطوات"
                  className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold border border-slate-700 disabled:opacity-40 cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5 text-emerald-400" />
                  <span>معاينة النطق</span>
                </button>

                <button
                  onClick={handleResetAll}
                  disabled={steps.length === 0}
                  title="مسح كافة الخطوات"
                  className="p-1.5 rounded-lg bg-slate-800 hover:bg-rose-500/20 text-slate-400 hover:text-rose-400 border border-slate-700 disabled:opacity-40 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Instruction Helper */}
            <div className="my-2.5 p-2.5 rounded-xl bg-slate-950/80 border border-slate-800 text-[11px] text-slate-300 leading-relaxed">
              <span className="text-amber-400 font-bold block mb-0.5">طريقة الإضافة المباشرة:</span>
              انقر على الحرف لتحديد نقطة البداية (🟢) ثم نقطة النهاية (🔴). ستظهر الخطوة فوراً بالقائمة أدناه مع حقل نص القراءة الآلية.
            </div>

            {/* Steps Scrollable List */}
            <div className="flex-1 overflow-y-auto space-y-2.5 pr-1">
              {steps.map((s, index) => {
                const isSelected = previewingStepIndex === index;
                const defaultLabel = getArabicOrdinal(s.stepNumber);
                return (
                  <div
                    key={s.id}
                    className={`p-3 rounded-2xl border transition-all space-y-2 ${
                      isSelected
                        ? 'bg-amber-500/10 border-amber-500 shadow-md'
                        : 'bg-slate-950/70 border-slate-800 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <div className="w-6 h-6 rounded-full bg-slate-900 text-amber-400 font-bold flex items-center justify-center text-xs font-mono border border-slate-700 shrink-0">
                          {s.stepNumber}
                        </div>
                        <span className="text-xs font-bold text-slate-200">
                          {defaultLabel}
                        </span>
                        <span className="flex items-center gap-1 text-[10px] text-slate-400 font-normal">
                          (<span>🟢 بداية</span>
                          <span>←</span>
                          <span>🔴 نهاية</span>)
                        </span>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            if (s.audioUrl?.trim()) {
                              const el = new Audio(resolvePlayableAudioUrl(s.audioUrl));
                              void el.play().catch(() => audioService.speakArabic(getStepAudioPrompt(s)));
                              return;
                            }
                            const textToSpeak = getStepAudioPrompt(s);
                            audioService.speakArabic(textToSpeak);
                          }}
                          title="استماع للتوجيه الصوتي"
                          className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-amber-400 cursor-pointer transition-colors"
                        >
                          <Volume2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteStep(s.id)}
                          title="حذف الخطوة"
                          className="p-1.5 rounded-lg bg-slate-800 hover:bg-rose-500/20 text-slate-400 hover:text-rose-400 cursor-pointer transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Audio Hint Input Field for This Specific Step */}
                    <div className="space-y-1.5">
                      <input
                        type="text"
                        value={s.audioHint || ''}
                        onChange={(e) => handleUpdateStepAudio(s.id, e.target.value)}
                        placeholder={`نص القراءة الآلية (اتركه فارغاً لنطق: ${defaultLabel})`}
                        className="w-full px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-700/80 text-xs text-slate-100 placeholder-slate-500 focus:outline-hidden focus:border-amber-500"
                      />
                      <input
                        type="text"
                        dir="ltr"
                        value={s.audioUrl || ''}
                        onChange={(e) => handleUpdateStepField(s.id, 'audioUrl', e.target.value)}
                        placeholder="رابط صوت الخطوة المحفوظ (AR - Drive/Cloudinary)"
                        className="w-full px-3 py-1 rounded-lg bg-slate-900 border border-slate-700/70 text-[11px] text-slate-200 placeholder-slate-500"
                      />
                      <QuickAudioAction
                        adminToken={sheetService.getAdminToken()}
                        textToRead={getStepAudioPrompt(s)}
                        lang="ar"
                        audioUrl={s.audioUrl || ''}
                        filePrefix={`step_${s.stepNumber}`}
                        onAudioSaved={(url) => handleUpdateStepField(s.id, 'audioUrl', url)}
                        compact
                        dark
                      />
                      <div className="grid grid-cols-2 gap-1.5 pt-1 border-t border-slate-800/80">
                        <div className="space-y-1">
                          <input
                            type="text"
                            dir="ltr"
                            value={s.audioUrlEn || ''}
                            onChange={(e) => handleUpdateStepField(s.id, 'audioUrlEn', e.target.value)}
                            placeholder="EN step audio URL"
                            className="w-full px-2 py-1 rounded bg-slate-900 border border-slate-800 text-[10px] text-slate-300"
                          />
                          <QuickAudioAction
                            adminToken={sheetService.getAdminToken()}
                            textToRead={getStepAudioPrompt(s)}
                            lang="en"
                            audioUrl={s.audioUrlEn || ''}
                            translationText={s.audioHintEn || ''}
                            onTranslationChange={(val) => handleUpdateStepField(s.id, 'audioHintEn', val)}
                            filePrefix={`step_${s.stepNumber}_en`}
                            onAudioSaved={(url) => handleUpdateStepField(s.id, 'audioUrlEn', url)}
                            compact
                            dark
                          />
                        </div>
                        <div className="space-y-1">
                          <input
                            type="text"
                            dir="ltr"
                            value={s.audioUrlTh || ''}
                            onChange={(e) => handleUpdateStepField(s.id, 'audioUrlTh', e.target.value)}
                            placeholder="TH step audio URL"
                            className="w-full px-2 py-1 rounded bg-slate-900 border border-slate-800 text-[10px] text-slate-300"
                          />
                          <QuickAudioAction
                            adminToken={sheetService.getAdminToken()}
                            textToRead={getStepAudioPrompt(s)}
                            lang="th"
                            audioUrl={s.audioUrlTh || ''}
                            translationText={s.audioHintTh || ''}
                            onTranslationChange={(val) => handleUpdateStepField(s.id, 'audioHintTh', val)}
                            filePrefix={`step_${s.stepNumber}_th`}
                            onAudioSaved={(url) => handleUpdateStepField(s.id, 'audioUrlTh', url)}
                            compact
                            dark
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}

              {steps.length === 0 && (
                <div className="p-8 text-center text-slate-500 space-y-2">
                  <CheckCircle2 className="w-6 h-6 mx-auto text-slate-600" />
                  <p className="text-xs">لا توجد خطوات مضافة بعد.</p>
                  <p className="text-[11px] text-slate-500">
                    انقر على اللوحة لتعيين نقطة البداية 🟢 ثم نقطة النهاية 🔴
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
