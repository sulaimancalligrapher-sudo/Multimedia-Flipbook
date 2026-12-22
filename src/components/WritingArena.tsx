import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Crown,
  Download,
  Eraser,
  Eye,
  EyeOff,
  FlipHorizontal2,
  Hand,
  Lock,
  PenTool,
  Redo2,
  RefreshCw,
  RotateCcw,
  Save,
  Sparkles,
  Undo2,
  Unlock,
  Volume2,
} from 'lucide-react';
import type {
  ARRewardTier,
  SubscriberProfile,
  WritingBoardStyle,
  WritingHandTrackingMode,
  WritingLesson,
  WritingLessonStep,
  WritingLessonSubject,
  WritingPenType,
} from '../types/flipbook';
import {
  fetchWritingARRewards,
  getArabicStepOrdinal,
  loadWritingBoardPrefs,
  parseWritingStepsSafe,
  submitWritingDrawing,
} from '../utils/writingClient';
import {
  findARRewardForScore,
  formatDirectImageUrl,
  getStoredARIntroReward,
  getStoredARRewards,
  saveStoredARIntroReward,
  saveStoredARRewards,
  splitARRewardsPayload,
} from '../arWriting/arRewardsService';
import { ARCameraOverlay } from '../arWriting/ARCameraOverlay';
import { computeObjectCoverBox } from '../arWriting/arProjection';
import { playArabicLessonAudio, stopAllAudio } from '../utils/arabicAudio';
import { getRetryStatus, recordRetryAttempt } from '../utils/retryLimit';

interface StrokePoint {
  x: number; // normalized [0..1]
  y: number; // normalized [0..1]
  pressure?: number;
}

interface StrokeRecord {
  points: StrokePoint[];
  color: string;
  size: number;
  penType: WritingPenType;
  nibAngle: number;
}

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
  { label: 'أبيض', value: '#f8fafc' },
  { label: 'ذهبي', value: '#f59e0b' },
  { label: 'أزرق', value: '#2563eb' },
  { label: 'أخضر', value: '#10b981' },
  { label: 'أحمر', value: '#ef4444' },
];

const GUIDE_COLOR_HEX: Record<string, string> = {
  yellow: '#facc15',
  green: '#4ade80',
  white: '#f8fafc',
  cyan: '#22d3ee',
  black: '#0f172a',
};

const BOARD_STYLES: Array<{ id: WritingBoardStyle; label: string; bgClass: string }> = [
  { id: 'white', label: 'أبيض', bgClass: 'bg-white' },
  { id: 'grid', label: 'شبكة', bgClass: 'bg-amber-50/40' },
  { id: 'dark', label: 'أسود', bgClass: 'bg-slate-900' },
  { id: 'green', label: 'أخضر', bgClass: 'bg-emerald-950' },
  { id: 'ar_camera', label: 'كاميرا AR', bgClass: 'bg-slate-950' },
];

function drawBoardBackground(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  style: WritingBoardStyle
) {
  if (style === 'dark') {
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
  } else if (style === 'green') {
    ctx.fillStyle = '#064e3b';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
  } else if (style === 'grid') {
    ctx.fillStyle = '#fffdf7';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(148,163,184,0.22)';
    ctx.lineWidth = 1;
    const step = 36;
    for (let x = 0; x <= w; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let y = 0; y <= h; y += step) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(245,158,11,0.38)';
  } else {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(148,163,184,0.28)';
  }

  // Arabic calligraphy ruled lines (top, mid, baseline, descender)
  ctx.save();
  ctx.lineWidth = 1.5;
  [0.24, 0.5, 0.72, 0.86].forEach((ratio, idx) => {
    ctx.setLineDash(idx === 2 ? [] : [6, 6]);
    ctx.beginPath();
    ctx.moveTo(20, h * ratio);
    ctx.lineTo(w - 20, h * ratio);
    ctx.stroke();
  });
  ctx.restore();
}

function renderStroke(ctx: CanvasRenderingContext2D, stroke: StrokeRecord, w: number, h: number) {
  if (!stroke.points.length) return;
  ctx.save();
  if (stroke.penType === 'eraser') {
    ctx.globalCompositeOperation = 'destination-out';
    ctx.strokeStyle = 'rgba(0,0,0,1)';
    ctx.fillStyle = 'rgba(0,0,0,1)';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = stroke.size * 2.2;
    ctx.beginPath();
    stroke.points.forEach((p, idx) => {
      const px = p.x * w;
      const py = p.y * h;
      if (idx === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    if (stroke.points.length === 1) {
      ctx.arc(stroke.points[0].x * w, stroke.points[0].y * h, stroke.size * 1.1, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  ctx.globalCompositeOperation = 'source-over';
  ctx.strokeStyle = stroke.color;
  ctx.fillStyle = stroke.color;

  if (stroke.penType === 'calligraphy') {
    // Authentic Arabic Qalam 45° chiseled reed pen ribbon polygon
    const rad = ((stroke.nibAngle || 45) * Math.PI) / 180;
    const half = stroke.size * 0.92;
    const cos = Math.cos(rad) * half;
    const sin = Math.sin(rad) * half;
    for (let i = 0; i < stroke.points.length; i++) {
      const pt = stroke.points[i];
      const px = pt.x * w;
      const py = pt.y * h;
      const ps = pt.pressure ? Math.max(0.6, pt.pressure) : 1;
      const cx = cos * ps;
      const sy = sin * ps;
      if (i === 0) {
        ctx.beginPath();
        ctx.moveTo(px - cx, py - sy);
        ctx.lineTo(px + cx, py + sy);
        ctx.lineWidth = 2;
        ctx.stroke();
      } else {
        const prev = stroke.points[i - 1];
        const ppx = prev.x * w;
        const ppy = prev.y * h;
        const pps = prev.pressure ? Math.max(0.6, prev.pressure) : 1;
        const pcx = cos * pps;
        const psy = sin * pps;
        ctx.beginPath();
        ctx.moveTo(ppx - pcx, ppy - psy);
        ctx.lineTo(ppx + pcx, ppy + psy);
        ctx.lineTo(px + cx, py + sy);
        ctx.lineTo(px - cx, py - sy);
        ctx.closePath();
        ctx.fill();
      }
    }
    ctx.restore();
    return;
  }

  if (stroke.penType === 'brush') {
    ctx.globalAlpha = 0.62;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = stroke.size * 1.65;
  } else {
    ctx.globalAlpha = 1;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = stroke.size;
  }

  ctx.beginPath();
  stroke.points.forEach((p, idx) => {
    const px = p.x * w;
    const py = p.y * h;
    if (idx === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  });
  if (stroke.points.length === 1) {
    ctx.arc(stroke.points[0].x * w, stroke.points[0].y * h, ctx.lineWidth / 2, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.stroke();
  }
  ctx.restore();
}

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
  const [boardPrefs, setBoardPrefs] = useState(() => loadWritingBoardPrefs());

  const [boardStyle, setBoardStyle] = useState<WritingBoardStyle>(
    () => loadWritingBoardPrefs().defaultBoardStyle || 'grid'
  );
  const [penType, setPenType] = useState<WritingPenType>('calligraphy');
  const [penColor, setPenColor] = useState<string>('#0f172a');
  const [penSize, setPenSize] = useState<number>(11);
  const [showGuide, setShowGuide] = useState<boolean>(!lesson.hideImage);
  const [guideColorKey, setGuideColorKey] = useState<string>(boardPrefs.defaultGuideColor || 'yellow');

  // AR controls
  const [trackingMode, setTrackingMode] = useState<WritingHandTrackingMode>('finger_only');
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [isMirrored, setIsMirrored] = useState<boolean>(true);
  const [showCrown, setShowCrown] = useState<boolean>(true);
  const [isAirPenLocked, setIsAirPenLocked] = useState<boolean>(false);
  const [arDetection, setArDetection] = useState({
    handsCount: 0,
    isPinching: false,
    faceDetected: false,
    fps: 0,
  });
  const [airCursor, setAirCursor] = useState<{ x: number; y: number } | null>(null);
  const [arRewards, setArRewards] = useState<ARRewardTier[]>(() => getStoredARRewards());
  const [introReward, setIntroReward] = useState<ARRewardTier>(() => getStoredARIntroReward());

  // Lesson steps & evaluation
  const steps = useMemo<WritingLessonStep[]>(() => {
    if (lesson.steps && lesson.steps.length > 0) return lesson.steps;
    return parseWritingStepsSafe(lesson.strokeSteps);
  }, [lesson.steps, lesson.strokeSteps]);
  const [activeStepIdx, setActiveStepIdx] = useState(0);
  const [lastScore, setLastScore] = useState<number | null>(null);
  const [strokeCount, setStrokeCount] = useState(0);
  const [redoCount, setRedoCount] = useState(0);
  const [isPlayingAudio, setIsPlayingAudio] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submittedUrl, setSubmittedUrl] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const strokeCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const guideCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const videoElRef = useRef<HTMLVideoElement | null>(null);
  const crownCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const strokesRef = useRef<StrokeRecord[]>([]);
  const redoStackRef = useRef<StrokeRecord[]>([]);
  const activeStrokeRef = useRef<StrokeRecord | null>(null);
  const pointerDownRef = useRef(false);
  const wasAirDrawingRef = useRef(false);
  const stageSizeRef = useRef({ w: 800, h: 520 });
  const guideImageRef = useRef<HTMLImageElement | null>(null);

  // Refs for live AR cursor callback (prevents stale closures)
  const penTypeRef = useRef(penType);
  penTypeRef.current = penType;
  const penColorRef = useRef(penColor);
  penColorRef.current = penColor;
  const penSizeRef = useRef(penSize);
  penSizeRef.current = penSize;
  const isAirPenLockedRef = useRef(isAirPenLocked);
  isAirPenLockedRef.current = isAirPenLocked;

  const isARMode = boardStyle === 'ar_camera';
  const directLessonImg = useMemo(() => formatDirectImageUrl(lesson.imageUrl), [lesson.imageUrl]);

  // Active crown reward: intro while writing, score-matched tier after evaluation
  const activeReward = useMemo<ARRewardTier | null>(() => {
    if (!showCrown) return null;
    if (lastScore !== null) {
      return findARRewardForScore(lastScore, arRewards) || introReward;
    }
    return introReward.enabled ? introReward : findARRewardForScore(null, arRewards);
  }, [showCrown, lastScore, arRewards, introReward]);

  // Load AR Rewards from backend sheet (fallback local cache/presets)
  useEffect(() => {
    let cancelled = false;
    void fetchWritingARRewards().then((res) => {
      if (cancelled || !res.success || res.rewards.length === 0) return;
      const { intro, tiers } = splitARRewardsPayload(res.rewards);
      setArRewards(tiers);
      saveStoredARRewards(tiers);
      if (intro) {
        setIntroReward(intro);
        saveStoredARIntroReward(intro);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Auto-pick contrasting ink when switching between light and dark boards
  useEffect(() => {
    if (boardStyle === 'dark' || boardStyle === 'green' || boardStyle === 'ar_camera') {
      if (penColor === '#0f172a') setPenColor('#facc15');
    } else if (penColor === '#f8fafc' || penColor === '#facc15') {
      setPenColor('#0f172a');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [boardStyle]);

  // Reset state on lesson change
  useEffect(() => {
    setRetryStatus(getRetryStatus('writing', subscriber, retryKey, lesson));
    setBoardPrefs(loadWritingBoardPrefs());
    strokesRef.current = [];
    redoStackRef.current = [];
    activeStrokeRef.current = null;
    setStrokeCount(0);
    setRedoCount(0);
    setActiveStepIdx(0);
    setLastScore(null);
    setShowGuide(!lesson.hideImage);
    setSubmittedUrl(null);
    setFeedback(null);
    redrawStrokes();
    return () => stopAllAudio();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subject.subjectName, lesson.lessonNumber, lesson.hideImage, subscriber?.id]);

  // Load reference letter image
  useEffect(() => {
    if (!directLessonImg) {
      guideImageRef.current = null;
      redrawGuide();
      return;
    }
    const img = new Image();
    img.referrerPolicy = 'no-referrer';
    img.onload = () => {
      guideImageRef.current = img;
      redrawGuide();
    };
    img.onerror = () => {
      guideImageRef.current = null;
      redrawGuide();
    };
    img.src = directLessonImg;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [directLessonImg]);

  const redrawStrokes = useCallback(() => {
    const canvas = strokeCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    for (const s of strokesRef.current) {
      renderStroke(ctx, s, canvas.width, canvas.height);
    }
    if (activeStrokeRef.current) {
      renderStroke(ctx, activeStrokeRef.current, canvas.width, canvas.height);
    }
  }, []);

  const redrawGuide = useCallback(() => {
    const canvas = guideCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    if (!isARMode) {
      drawBoardBackground(ctx, w, h, boardStyle);
    } else {
      // Subtle translucent calligraphy lines over AR camera
      ctx.save();
      ctx.strokeStyle = 'rgba(255,255,255,0.22)';
      ctx.lineWidth = 1.5;
      [0.24, 0.5, 0.72].forEach((ratio, idx) => {
        ctx.setLineDash(idx === 2 ? [] : [8, 8]);
        ctx.beginPath();
        ctx.moveTo(24, h * ratio);
        ctx.lineTo(w - 24, h * ratio);
        ctx.stroke();
      });
      ctx.restore();
    }

    if (!showGuide || lesson.hideImage) return;

    const pad = Math.min(w, h) * 0.1;
    const availW = w - pad * 2;
    const availH = h - pad * 2;
    let dx = pad;
    let dy = pad;
    let dw = availW;
    let dh = availH;

    if (guideImageRef.current && guideImageRef.current.complete && guideImageRef.current.naturalWidth > 0) {
      const img = guideImageRef.current;
      const scale = Math.min(availW / img.naturalWidth, availH / img.naturalHeight);
      dw = img.naturalWidth * scale;
      dh = img.naturalHeight * scale;
      dx = (w - dw) / 2;
      dy = (h - dh) / 2;
      ctx.save();
      ctx.globalAlpha = isARMode ? 0.38 : 0.28;
      ctx.drawImage(img, dx, dy, dw, dh);
      ctx.restore();
    } else if (lesson.title) {
      ctx.save();
      const gHex = GUIDE_COLOR_HEX[guideColorKey] || '#facc15';
      ctx.fillStyle = isARMode ? gHex : boardStyle === 'dark' || boardStyle === 'green' ? gHex : '#94a3b8';
      ctx.globalAlpha = isARMode ? 0.36 : 0.26;
      ctx.font = `bold ${Math.round(Math.min(w, h) * 0.42)}px "Cairo", "Tajawal", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(lesson.title.slice(0, 6), w / 2, h / 2);
      ctx.restore();
    }

    // Step Maker guidance dots (respects lesson.hideDots)
    if (!lesson.hideDots && steps.length > 0) {
      steps.forEach((s, idx) => {
        const isCurrent = idx === activeStepIdx;
        const sx = dx + s.startX * dw;
        const sy = dy + s.startY * dh;
        const ex = dx + s.endX * dw;
        const ey = dy + s.endY * dh;

        ctx.save();
        ctx.setLineDash([5, 5]);
        ctx.strokeStyle = isCurrent
          ? 'rgba(250, 204, 21, 0.92)'
          : 'rgba(148, 163, 184, 0.45)';
        ctx.lineWidth = isCurrent ? 3 : 1.5;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(ex, ey);
        ctx.stroke();
        ctx.restore();

        // Start dot (green)
        ctx.save();
        ctx.fillStyle = '#10b981';
        ctx.beginPath();
        ctx.arc(sx, sy, isCurrent ? 12 : 8.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.font = `bold ${isCurrent ? 11 : 9}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(s.stepNumber), sx, sy + 0.5);
        ctx.restore();

        // End dot (red)
        ctx.save();
        ctx.fillStyle = '#ef4444';
        ctx.beginPath();
        ctx.arc(ex, ey, isCurrent ? 8.5 : 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.6;
        ctx.stroke();
        ctx.restore();
      });
    }
  }, [activeStepIdx, boardStyle, guideColorKey, isARMode, lesson.hideDots, lesson.hideImage, lesson.title, showGuide, steps]);

  // Keep canvases matched to stage size cleanly
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const syncSize = () => {
      const rect = el.getBoundingClientRect();
      const w = Math.max(320, Math.round(rect.width));
      const h = Math.max(260, Math.round(rect.height));
      stageSizeRef.current = { w, h };
      if (guideCanvasRef.current && (guideCanvasRef.current.width !== w || guideCanvasRef.current.height !== h)) {
        guideCanvasRef.current.width = w;
        guideCanvasRef.current.height = h;
      }
      if (strokeCanvasRef.current && (strokeCanvasRef.current.width !== w || strokeCanvasRef.current.height !== h)) {
        strokeCanvasRef.current.width = w;
        strokeCanvasRef.current.height = h;
      }
      redrawGuide();
      redrawStrokes();
    };
    syncSize();
    const ro = new ResizeObserver(syncSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, [redrawGuide, redrawStrokes]);

  useEffect(() => {
    redrawGuide();
  }, [redrawGuide]);

  const handleVideoReady = useCallback((video: HTMLVideoElement | null) => {
    videoElRef.current = video;
  }, []);

  const handleCrownReady = useCallback((canvas: HTMLCanvasElement | null) => {
    crownCanvasRef.current = canvas;
  }, []);

  // AR air-drawing handler (index finger + pinch or air-pen lock)
  const handleAirCursorUpdate = useCallback(
    (cursor: { x: number; y: number } | null, isPinching: boolean) => {
      setAirCursor(cursor);
      const shouldDraw = Boolean(cursor) && (isPinching || isAirPenLockedRef.current);
      if (shouldDraw && cursor) {
        if (!wasAirDrawingRef.current) {
          wasAirDrawingRef.current = true;
          activeStrokeRef.current = {
            points: [{ x: cursor.x, y: cursor.y, pressure: 1 }],
            color: penColorRef.current,
            size: penSizeRef.current,
            penType: penTypeRef.current,
            nibAngle: 45,
          };
          redoStackRef.current = [];
          setRedoCount(0);
        } else if (activeStrokeRef.current) {
          const pts = activeStrokeRef.current.points;
          const last = pts[pts.length - 1];
          if (!last || Math.hypot(cursor.x - last.x, cursor.y - last.y) > 0.0025) {
            pts.push({ x: cursor.x, y: cursor.y, pressure: 1 });
          }
        }
        redrawStrokes();
      } else if (wasAirDrawingRef.current) {
        wasAirDrawingRef.current = false;
        if (activeStrokeRef.current && activeStrokeRef.current.points.length > 0) {
          strokesRef.current.push(activeStrokeRef.current);
          setStrokeCount(strokesRef.current.length);
        }
        activeStrokeRef.current = null;
        redrawStrokes();
      }
    },
    [redrawStrokes]
  );

  // Mouse / Touch drawing handlers
  const getNormalizedPoint = (e: React.PointerEvent<HTMLCanvasElement>): StrokePoint => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height)),
      pressure: e.pressure && e.pressure > 0 ? Math.min(1.3, 0.55 + e.pressure * 0.75) : 1,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.currentTarget.setPointerCapture(e.pointerId);
    pointerDownRef.current = true;
    const pt = getNormalizedPoint(e);
    activeStrokeRef.current = {
      points: [pt],
      color: penColor,
      size: penSize,
      penType,
      nibAngle: 45,
    };
    redoStackRef.current = [];
    setRedoCount(0);
    setFeedback(null);
    redrawStrokes();
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!pointerDownRef.current || !activeStrokeRef.current) return;
    const pt = getNormalizedPoint(e);
    const pts = activeStrokeRef.current.points;
    const last = pts[pts.length - 1];
    if (!last || Math.hypot(pt.x - last.x, pt.y - last.y) > 0.002) {
      pts.push(pt);
      redrawStrokes();
    }
  };

  const handlePointerUp = () => {
    if (!pointerDownRef.current) return;
    pointerDownRef.current = false;
    if (activeStrokeRef.current && activeStrokeRef.current.points.length > 0) {
      strokesRef.current.push(activeStrokeRef.current);
      setStrokeCount(strokesRef.current.length);
    }
    activeStrokeRef.current = null;
    redrawStrokes();
  };

  const handleUndo = () => {
    if (strokesRef.current.length === 0) return;
    const popped = strokesRef.current.pop()!;
    redoStackRef.current.push(popped);
    setStrokeCount(strokesRef.current.length);
    setRedoCount(redoStackRef.current.length);
    redrawStrokes();
  };

  const handleRedo = () => {
    if (redoStackRef.current.length === 0) return;
    const restored = redoStackRef.current.pop()!;
    strokesRef.current.push(restored);
    setStrokeCount(strokesRef.current.length);
    setRedoCount(redoStackRef.current.length);
    redrawStrokes();
  };

  const handleClear = () => {
    strokesRef.current = [];
    redoStackRef.current = [];
    activeStrokeRef.current = null;
    setStrokeCount(0);
    setRedoCount(0);
    setLastScore(null);
    setFeedback(null);
    setSubmittedUrl(null);
    redrawStrokes();
  };

  const handlePlayAudio = async (slow = false) => {
    const text = (lesson.autoReadText || lesson.title || '').trim();
    if (!text) return;
    setIsPlayingAudio(true);
    await playArabicLessonAudio({
      text,
      slow,
      callbacks: {
        onEnd: () => setIsPlayingAudio(false),
        onError: () => setIsPlayingAudio(false),
      },
    });
    setIsPlayingAudio(false);
  };

  const handlePlayStepAudio = (step: WritingLessonStep) => {
    const prompt = (step.audioHint || '').trim() || getArabicStepOrdinal(step.stepNumber);
    void playArabicLessonAudio({ text: prompt });
  };

  const evaluateAttempt = (): { score: number; details: string } => {
    const nonEraser = strokesRef.current.filter((s) => s.penType !== 'eraser');
    const totalPoints = nonEraser.reduce((acc, s) => acc + s.points.length, 0);
    if (totalPoints === 0) {
      return { score: 0, details: 'لم يتم الرسم بعد' };
    }

    const effortScore = Math.min(100, Math.round(52 + Math.min(48, totalPoints * 0.9)));
    if (steps.length === 0) {
      return {
        score: effortScore,
        details: `عدد الخطوط: ${nonEraser.length} | القلم: ${penType} | الوضع: ${isARMode ? 'كاميرا AR' : boardStyle}`,
      };
    }

    // Score step proximity when Step Maker steps exist
    let matchedSteps = 0;
    const allPts = nonEraser.flatMap((s) => s.points);
    const pad = 0.1;
    const span = 1 - pad * 2;
    steps.forEach((step) => {
      const targetSx = pad + step.startX * span;
      const targetSy = pad + step.startY * span;
      const targetEx = pad + step.endX * span;
      const targetEy = pad + step.endY * span;
      const hitStart = allPts.some((p) => Math.hypot(p.x - targetSx, p.y - targetSy) < 0.22);
      const hitEnd = allPts.some((p) => Math.hypot(p.x - targetEx, p.y - targetEy) < 0.22);
      if (hitStart && hitEnd) matchedSteps += 1;
      else if (hitStart || hitEnd) matchedSteps += 0.5;
    });
    const stepRatio = matchedSteps / steps.length;
    const score = Math.max(45, Math.min(100, Math.round(effortScore * 0.4 + stepRatio * 100 * 0.6)));
    return {
      score,
      details: `خطوات محققة: ${Math.round(matchedSteps * 10) / 10}/${steps.length} | خطوط: ${nonEraser.length} | الوضع: ${isARMode ? 'كاميرا AR' : boardStyle}`,
    };
  };

  /**
   * Builds the final PNG to submit or download.
   * When in AR Camera mode with `compositeCameraInSubmission` enabled (default ON per user decision),
   * composites Camera frame + Royal Crown/Reward overlay + Drawing strokes into one PNG.
   */
  const buildCompositeDataUrl = (): string => {
    const out = document.createElement('canvas');
    const w = Math.max(640, stageSizeRef.current.w);
    const h = Math.max(420, stageSizeRef.current.h);
    out.width = w;
    out.height = h;
    const ctx = out.getContext('2d')!;

    const video = videoElRef.current;
    const shouldCompositeCamera =
      isARMode &&
      boardPrefs.compositeCameraInSubmission !== false &&
      video &&
      video.readyState >= 2 &&
      video.videoWidth > 0;

    if (shouldCompositeCamera && video) {
      const box = computeObjectCoverBox(w, h, video.videoWidth, video.videoHeight);
      ctx.save();
      if (isMirrored) {
        ctx.translate(w, 0);
        ctx.scale(-1, 1);
      }
      ctx.drawImage(video, box.offsetX, box.offsetY, box.renderWidth, box.renderHeight);
      if (showCrown && crownCanvasRef.current && crownCanvasRef.current.width > 0) {
        ctx.drawImage(
          crownCanvasRef.current,
          box.offsetX,
          box.offsetY,
          box.renderWidth,
          box.renderHeight
        );
      }
      ctx.restore();
    } else {
      drawBoardBackground(ctx, w, h, isARMode ? 'dark' : boardStyle);
      if (guideCanvasRef.current) {
        ctx.drawImage(guideCanvasRef.current, 0, 0, w, h);
      }
    }

    if (strokeCanvasRef.current) {
      ctx.drawImage(strokeCanvasRef.current, 0, 0, w, h);
    }

    // Subtle footer badge with lesson title
    ctx.save();
    ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
    ctx.fillRect(14, h - 38, Math.min(w - 28, 320), 26);
    ctx.fillStyle = '#fbbf24';
    ctx.font = 'bold 13px "Cairo", sans-serif';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText(
      `${lesson.title}${activeReward ? ` — ${activeReward.title}` : ''}`,
      Math.min(w - 28, 320),
      h - 25
    );
    ctx.restore();

    return out.toDataURL('image/png');
  };

  const handleEvaluateOnly = () => {
    const res = evaluateAttempt();
    if (res.score === 0) {
      setFeedback({ type: 'err', text: 'ارسم الحرف أولاً ثم اضغط تقييم.' });
      return;
    }
    setLastScore(res.score);
    const earned = findARRewardForScore(res.score, arRewards);
    setFeedback({
      type: 'ok',
      text: `درجة المحاولة: ${res.score}%${earned ? ` — حصلت على وسام: ${earned.title}` : ''}`,
    });
  };

  const handleSubmit = async () => {
    if (strokeCount === 0) {
      setFeedback({ type: 'err', text: 'اللوحة فارغة — ارسم الحرف أولاً قبل الإرسال.' });
      return;
    }
    const { score, details } = evaluateAttempt();
    setLastScore(score);

    if (isPreview || !subscriberToken) {
      const earned = findARRewardForScore(score, arRewards);
      setFeedback({
        type: 'ok',
        text: `معاينة: تم التقييم (${score}%)${earned ? ` — ${earned.title}` : ''}. (التسليم الفعلي للمشتركين فقط)`,
      });
      return;
    }

    if (!retryStatus.canRetry) {
      setFeedback({ type: 'err', text: 'استنفدت عدد المحاولات المسموح بها لهذا الدرس.' });
      return;
    }

    setSubmitting(true);
    setFeedback(null);
    try {
      const dataUrl = buildCompositeDataUrl();
      const res = await submitWritingDrawing(subscriberToken, {
        subjectName: subject.subjectName,
        lessonNumber: lesson.lessonNumber,
        category: lesson.category || 'حرف',
        text: lesson.title || '',
        dataUrl,
        score,
        details: `${details}${isARMode && boardPrefs.compositeCameraInSubmission ? ' | دمج كاميرا+تاج' : ''}`,
      });
      if (!res.success) {
        setFeedback({ type: 'err', text: res.error || 'تعذر حفظ الرسم، حاول مجدداً.' });
        return;
      }
      recordRetryAttempt('writing', subscriber, retryKey);
      setRetryStatus(getRetryStatus('writing', subscriber, retryKey, lesson));
      setSubmittedUrl(res.imageLink || null);
      const earned = findARRewardForScore(score, arRewards);
      setFeedback({
        type: 'ok',
        text: `تم إرسال لوحتك بنجاح! الدرجة: ${score}%${earned ? ` — وسامك: ${earned.title}` : ''}`,
      });
      onSubmitted?.();
    } catch {
      setFeedback({ type: 'err', text: 'حدث خطأ أثناء الاتصال بالخادم.' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleDownload = () => {
    const dataUrl = buildCompositeDataUrl();
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `writing-${lesson.lessonNumber}-${Date.now()}.png`;
    a.click();
  };

  const isLightBoard = boardStyle === 'white' || boardStyle === 'grid';

  return (
    <div className="space-y-3" dir="rtl">
      {/* Lesson Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-xs">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-indigo-100 px-2.5 py-0.5 text-[11px] font-bold text-indigo-800">
              {subject.subjectName}
            </span>
            <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-800">
              {lesson.category || 'حرف'}
            </span>
            {lesson.hideImage && (
              <span className="rounded-full bg-rose-100 px-2.5 py-0.5 text-[11px] font-bold text-rose-700">
                اختبار الذاكرة
              </span>
            )}
          </div>
          <h3 className="mt-1 text-base font-black text-slate-900 sm:text-lg">
            {lesson.title || `الدرس ${lesson.lessonNumber}`}
          </h3>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => void handlePlayAudio(false)}
            disabled={isPlayingAudio}
            className="flex cursor-pointer items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-500 disabled:opacity-60"
          >
            <Volume2 className="h-4 w-4" />
            استماع
          </button>
          <button
            type="button"
            onClick={() => void handlePlayAudio(true)}
            disabled={isPlayingAudio}
            className="cursor-pointer rounded-xl border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-bold text-emerald-800 hover:bg-emerald-100"
          >
            بطيء
          </button>
          {steps.length > 0 && (
            <button
              type="button"
              onClick={() => handlePlayStepAudio(steps[activeStepIdx] || steps[0])}
              className="flex cursor-pointer items-center gap-1 rounded-xl border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs font-bold text-amber-900 hover:bg-amber-100"
            >
              <Sparkles className="h-3.5 w-3.5" />
              {getArabicStepOrdinal((steps[activeStepIdx] || steps[0]).stepNumber)}
            </button>
          )}
        </div>
      </div>

      {/* Board Style & Pen Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-slate-50 p-2.5">
        {/* Board styles */}
        <div className="flex flex-wrap items-center gap-1">
          {BOARD_STYLES.map((st) => {
            const active = boardStyle === st.id;
            return (
              <button
                key={st.id}
                type="button"
                onClick={() => setBoardStyle(st.id)}
                className={`flex cursor-pointer items-center gap-1 rounded-xl px-2.5 py-1.5 text-[11px] font-bold transition ${
                  active
                    ? st.id === 'ar_camera'
                      ? 'bg-gradient-to-l from-amber-500 to-rose-500 text-white shadow-sm'
                      : 'bg-slate-900 text-white shadow-sm'
                    : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                }`}
              >
                {st.id === 'ar_camera' && <Camera className="h-3.5 w-3.5" />}
                {st.label}
              </button>
            );
          })}
        </div>

        {/* Pen types */}
        <div className="flex flex-wrap items-center gap-1">
          {(
            [
              { id: 'calligraphy', label: 'خط عربي', icon: PenTool },
              { id: 'marker', label: 'قلم', icon: PenTool },
              { id: 'brush', label: 'فرشاة', icon: Sparkles },
              { id: 'eraser', label: 'ممحاة', icon: Eraser },
            ] as const
          ).map((tool) => {
            const Icon = tool.icon;
            const active = penType === tool.id;
            return (
              <button
                key={tool.id}
                type="button"
                onClick={() => setPenType(tool.id)}
                className={`flex cursor-pointer items-center gap-1 rounded-xl px-2.5 py-1.5 text-[11px] font-bold ${
                  active
                    ? 'bg-indigo-600 text-white'
                    : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {tool.label}
              </button>
            );
          })}
        </div>

        {/* Colors + Size */}
        <div className="flex flex-wrap items-center gap-1.5">
          {PEN_COLORS.map((c) => (
            <button
              key={c.value}
              type="button"
              title={c.label}
              onClick={() => {
                setPenColor(c.value);
                if (penType === 'eraser') setPenType('calligraphy');
              }}
              className={`h-6 w-6 cursor-pointer rounded-full border-2 transition ${
                penColor === c.value && penType !== 'eraser'
                  ? 'scale-110 border-indigo-600 ring-2 ring-indigo-300'
                  : 'border-slate-300'
              }`}
              style={{ backgroundColor: c.value }}
            />
          ))}
          <input
            type="range"
            min={5}
            max={26}
            value={penSize}
            onChange={(e) => setPenSize(Number(e.target.value))}
            className="w-20 accent-indigo-600"
            title="سمك القلم"
          />
        </div>
      </div>

      {/* AR Controls Strip (visible when Camera AR active) */}
      {isARMode && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-300/60 bg-slate-900 px-3 py-2 text-white">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="flex items-center gap-1 text-[11px] font-bold text-amber-300">
              <Hand className="h-3.5 w-3.5" />
              تتبع اليد:
            </span>
            {(
              [
                { id: 'finger_only', label: 'السبابة' },
                { id: 'one_hand', label: 'يد واحدة' },
                { id: 'two_hands', label: 'يدان' },
                { id: 'off', label: 'إيقاف' },
              ] as const
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setTrackingMode(m.id)}
                className={`cursor-pointer rounded-lg px-2 py-1 text-[11px] font-bold ${
                  trackingMode === m.id
                    ? 'bg-amber-500 text-slate-950'
                    : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setShowCrown((v) => !v)}
              className={`flex cursor-pointer items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-bold ${
                showCrown ? 'bg-amber-500 text-slate-950' : 'bg-slate-800 text-slate-300'
              }`}
            >
              <Crown className="h-3.5 w-3.5" />
              التاج
            </button>
            <button
              type="button"
              onClick={() => setIsAirPenLocked((v) => !v)}
              className={`flex cursor-pointer items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-bold ${
                isAirPenLocked ? 'bg-emerald-500 text-slate-950' : 'bg-slate-800 text-slate-300'
              }`}
              title="قفل الرسم بالسبابة بدون قرص الإبهام"
            >
              {isAirPenLocked ? <Lock className="h-3.5 w-3.5" /> : <Unlock className="h-3.5 w-3.5" />}
              {isAirPenLocked ? 'قلم مفعّل' : 'قرص للرسم'}
            </button>
            <button
              type="button"
              onClick={() => setIsMirrored((v) => !v)}
              className="flex cursor-pointer items-center gap-1 rounded-lg bg-slate-800 px-2 py-1 text-[11px] font-bold text-slate-200 hover:bg-slate-700"
              title="عكس الصورة"
            >
              <FlipHorizontal2 className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setFacingMode((m) => (m === 'user' ? 'environment' : 'user'))}
              className="flex cursor-pointer items-center gap-1 rounded-lg bg-slate-800 px-2 py-1 text-[11px] font-bold text-slate-200 hover:bg-slate-700"
              title="تبديل الكاميرا"
            >
              <RefreshCw className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Main Interactive Stage */}
      <div
        ref={stageRef}
        className={`relative h-[340px] w-full overflow-hidden rounded-3xl border-2 shadow-inner sm:h-[440px] ${
          isARMode
            ? 'border-amber-400 bg-slate-950'
            : isLightBoard
              ? 'border-slate-300 bg-white'
              : 'border-slate-700 bg-slate-900'
        }`}
      >
        {/* Layer 1: Live AR Camera + Hand Skeleton + Royal Crown */}
        <ARCameraOverlay
          isARMode={isARMode}
          trackingMode={trackingMode}
          showCrown={showCrown}
          activeReward={activeReward}
          facingMode={facingMode}
          isMirrored={isMirrored}
          onCursorUpdate={handleAirCursorUpdate}
          onVideoElementReady={handleVideoReady}
          onCrownCanvasReady={handleCrownReady}
          onDetectionUpdate={setArDetection}
        />

        {/* Layer 2: Board background + Guide image + Step dots */}
        <canvas
          ref={guideCanvasRef}
          className="pointer-events-none absolute inset-0 z-10 h-full w-full"
        />

        {/* Layer 3: Interactive drawing strokes canvas */}
        <canvas
          ref={strokeCanvasRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          className="absolute inset-0 z-20 h-full w-full cursor-crosshair touch-none"
        />

        {/* Floating air cursor reticle */}
        {isARMode && airCursor && (
          <div
            className="pointer-events-none absolute z-30 h-5 w-5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white transition-transform"
            style={{
              left: `${airCursor.x * 100}%`,
              top: `${airCursor.y * 100}%`,
              backgroundColor:
                arDetection.isPinching || isAirPenLocked
                  ? '#f59e0b'
                  : 'rgba(56, 189, 248, 0.7)',
            }}
          />
        )}

        {/* Quick corner hint badge */}
        {isARMode && (
          <div className="pointer-events-none absolute bottom-3 right-3 z-30 rounded-full bg-slate-950/75 px-3 py-1 text-[11px] font-bold text-amber-300 backdrop-blur-xs">
            {arDetection.handsCount > 0
              ? arDetection.isPinching || isAirPenLocked
                ? '✍️ جاري الرسم بالهواء'
                : '👌 اقرص الإبهام والسبابة للرسم'
              : '✋ أظهر يدك أمام الكاميرا'}
          </div>
        )}
      </div>

      {/* Step Navigator (when Step Maker steps exist) */}
      {steps.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 rounded-2xl border border-amber-200 bg-amber-50/70 px-3 py-2">
          <span className="text-[11px] font-bold text-amber-900">الخطوات:</span>
          {steps.map((s, idx) => (
            <button
              key={s.id}
              type="button"
              onClick={() => {
                setActiveStepIdx(idx);
                handlePlayStepAudio(s);
              }}
              className={`cursor-pointer rounded-full px-2.5 py-1 text-[11px] font-bold transition ${
                activeStepIdx === idx
                  ? 'bg-amber-500 text-slate-950 shadow-xs'
                  : 'border border-amber-300 bg-white text-amber-900 hover:bg-amber-100'
              }`}
            >
              {s.stepNumber}. {getArabicStepOrdinal(s.stepNumber)}
            </button>
          ))}
        </div>
      )}

      {/* Action Buttons Footer */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={handleUndo}
            disabled={strokeCount === 0}
            className="flex cursor-pointer items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
          >
            <Undo2 className="h-3.5 w-3.5" />
            تراجع
          </button>
          <button
            type="button"
            onClick={handleRedo}
            disabled={redoCount === 0}
            className="flex cursor-pointer items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
          >
            <Redo2 className="h-3.5 w-3.5" />
            إعادة
          </button>
          <button
            type="button"
            onClick={handleClear}
            className="flex cursor-pointer items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-2.5 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            مسح
          </button>
          {!lesson.hideImage && (
            <button
              type="button"
              onClick={() => setShowGuide((v) => !v)}
              className="flex cursor-pointer items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              {showGuide ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              {showGuide ? 'إخفاء الحرف' : 'إظهار الحرف'}
            </button>
          )}
          <select
            value={guideColorKey}
            onChange={(e) => setGuideColorKey(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-2 py-2 text-[11px] font-bold text-slate-700"
            title="لون الدليل"
          >
            <option value="yellow">دليل أصفر</option>
            <option value="green">دليل أخضر</option>
            <option value="cyan">دليل سماوي</option>
            <option value="white">دليل أبيض</option>
            <option value="black">دليل أسود</option>
          </select>
          <button
            type="button"
            onClick={handleDownload}
            className="flex cursor-pointer items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
            title="حفظ صورة"
          >
            <Download className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleEvaluateOnly}
            className="flex cursor-pointer items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-black text-amber-900 hover:bg-amber-100"
          >
            <Crown className="h-4 w-4 text-amber-600" />
            تقييم الآن
          </button>
          <button
            type="button"
            onClick={() => void handleSubmit()}
            disabled={submitting || (!isPreview && !retryStatus.canRetry)}
            className="flex cursor-pointer items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-black text-white shadow-sm hover:bg-indigo-500 disabled:opacity-50"
          >
            <Save className="h-4 w-4" />
            {submitting
              ? 'جاري الحفظ والإرسال...'
              : isARMode && boardPrefs.compositeCameraInSubmission
                ? 'إرسال الصورة مع التاج'
                : 'حفظ وإرسال اللوحة'}
          </button>
        </div>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`flex flex-wrap items-center justify-between gap-2 rounded-2xl border px-4 py-2.5 text-xs font-bold ${
            feedback.type === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-rose-200 bg-rose-50 text-rose-800'
          }`}
        >
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            {feedback.text}
          </span>
          {submittedUrl && (
            <a
              href={submittedUrl}
              target="_blank"
              rel="noreferrer"
              className="underline hover:opacity-80"
            >
              عرض الصورة المحفوظة
            </a>
          )}
        </div>
      )}
    </div>
  );
}
