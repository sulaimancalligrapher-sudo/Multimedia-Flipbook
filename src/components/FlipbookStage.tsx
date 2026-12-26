import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import HTMLFlipBook from 'react-pageflip';
import {
  Box,
  Camera,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Headphones,
  Image as ImageIcon,
  Layers,
  Mic,
  MonitorPlay,
  Play,
  Puzzle,
  Volume2,
} from 'lucide-react';
import type { HotspotItem, HotspotKind, ReadingDirection } from '../types/flipbook';
import {
  fetchExerciseTrFromSheets,
  getActiveUiLang,
  getExDynamicText,
  getExerciseTrLocal,
  type ExerciseTranslationsData,
} from '../utils/exerciseTranslations';
import { getBadgePositionClass, getVisibleBadgeText } from '../utils/hotspotBadge';

interface DisplayPageSlot {
  key: string;
  pageNumber: number | null; // null = blank padding page for even spread parity
}

interface BookPageProps {
  pageNumber: number | null;
  imageUrl?: string;
  side: 'left' | 'right' | 'single';
}

function getKindIcon(kind: HotspotKind) {
  switch (kind) {
    case 'video':
      return <Play className="w-3.5 h-3.5 shrink-0" />;
    case 'interactive_video':
    case 'spoke_video':
      return <MonitorPlay className="w-3.5 h-3.5 shrink-0" />;
    case 'image_homework':
      return <Camera className="w-3.5 h-3.5 shrink-0" />;
    case 'audio_homework':
      return <Mic className="w-3.5 h-3.5 shrink-0" />;
    case 'matching':
      return <Puzzle className="w-3.5 h-3.5 shrink-0" />;
    case 'audio':
      return <Headphones className="w-3.5 h-3.5 shrink-0" />;
    case 'quick_audio':
      return <Volume2 className="w-3.5 h-3.5 shrink-0" />;
    case 'image':
      return <ImageIcon className="w-3.5 h-3.5 shrink-0" />;
    case 'model3d':
      return <Box className="w-3.5 h-3.5 shrink-0" />;
    case 'exercise':
    case 'external_link':
      return <ExternalLink className="w-3.5 h-3.5 shrink-0" />;
    default:
      return <Layers className="w-3.5 h-3.5 shrink-0" />;
  }
}

function HotspotButtonsLayer({
  hotspots,
  showHotspots,
  flashingHotspotId,
  disabled,
  onSelectHotspot,
}: {
  hotspots: HotspotItem[];
  showHotspots: boolean;
  flashingHotspotId: string | null;
  disabled?: boolean;
  onSelectHotspot: (hotspot: HotspotItem) => void;
}) {
  const activeLang = getActiveUiLang();
  const [hsTr, setHsTr] = React.useState<ExerciseTranslationsData>(() =>
    getExerciseTrLocal('hotspots')
  );
  React.useEffect(() => {
    let cancelled = false;
    void fetchExerciseTrFromSheets('hotspots').then((loaded) => {
      if (!cancelled) setHsTr(loaded);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  if (!showHotspots || hotspots.length === 0) return null;

  return (
    <div dir={activeLang === 'ar' ? 'rtl' : 'ltr'} className="absolute inset-0 pointer-events-none">
      {hotspots.map((spot) => {
        const isFlashing = flashingHotspotId === spot.id;
        const isInstantPlaying =
          spot.kind === 'quick_audio' &&
          typeof document !== 'undefined' &&
          document.body.dataset.playingHotspotId === spot.id;
        const baseStyle = isInstantPlaying
          ? 'border-2 border-emerald-500 bg-emerald-500/20 ring-2 ring-emerald-500/60 shadow-sm animate-pulse'
          : isFlashing
            ? 'border-2 border-sky-500 bg-sky-500/25 ring-2 ring-sky-500/60 shadow-sm'
          : spot.indicatorStyle === 'invisible'
            ? 'border border-transparent hover:border-sky-500/50 hover:bg-sky-500/10 active:bg-sky-500/22'
            : spot.indicatorStyle === 'badge_only'
              ? 'border border-transparent hover:bg-sky-500/8 active:bg-sky-500/20 active:ring-2 active:ring-sky-500/50'
              : spot.indicatorStyle === 'subtle'
                ? 'border border-sky-500/35 bg-sky-500/[0.03] hover:bg-sky-500/14 hover:border-sky-600 active:bg-sky-500/24'
                : 'border border-sky-600/45 bg-sky-500/[0.04] hover:bg-sky-500/14 hover:border-sky-600 active:bg-sky-500/24';

        const showChip = spot.indicatorStyle !== 'invisible';
        const localizedTitle = getExDynamicText(hsTr, `hs_${spot.id}_title`, spot.title, activeLang);
        const localizedBadgeRaw = spot.badgeLabel
          ? getExDynamicText(hsTr, `hs_${spot.id}_badge`, spot.badgeLabel, activeLang)
          : '';
        const visibleBadgeText = getVisibleBadgeText({
          ...spot,
          title: localizedTitle,
          badgeLabel: localizedBadgeRaw,
        });

        return (
          <button
            key={spot.id}
            type="button"
            disabled={disabled}
            data-hotspot-trigger="true"
            onPointerDown={(e) => {
              e.stopPropagation();
            }}
            onClick={(e) => {
              e.stopPropagation();
              if (!disabled) onSelectHotspot(spot);
            }}
            style={{
              left: `${spot.x}%`,
              top: `${spot.y}%`,
              width: `${spot.width}%`,
              height: `${spot.height}%`,
            }}
            title={localizedTitle}
            aria-label={localizedTitle}
            className={`pointer-events-auto absolute z-30 rounded-lg cursor-pointer transition-all duration-150 focus-visible:outline-2 focus-visible:outline-sky-600 group touch-manipulation ${baseStyle}`}
          >
            {showChip && (
              <span
                className={`absolute ${getBadgePositionClass(spot.badgePosition)} inline-flex items-center gap-1 ${
                  visibleBadgeText ? 'px-2 py-1' : 'p-1.5'
                } rounded-md text-[10px] sm:text-[11px] font-semibold shadow-sm transition-transform duration-150 whitespace-nowrap ${
                  isFlashing ? 'scale-[1.06]' : 'group-hover:scale-[1.04]'
                } ${
                  spot.kind === 'exercise'
                    ? isFlashing
                      ? 'bg-sky-600 text-white'
                      : 'bg-slate-900/90 text-white'
                    : isFlashing
                      ? 'bg-sky-700 text-white'
                      : 'bg-sky-600/95 text-white'
                }`}
              >
                {getKindIcon(spot.kind)}
                {visibleBadgeText && <span>{visibleBadgeText}</span>}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

const BookPage = React.forwardRef<HTMLDivElement, BookPageProps>(
  ({ pageNumber, imageUrl, side }, ref) => {
    if (pageNumber === null) {
      return (
        <div
          ref={ref}
          className="relative w-full h-full bg-[#FCFBF7] border border-slate-200/80 select-none overflow-hidden"
        >
          <div className="w-full h-full flex items-center justify-center text-slate-300 text-xs">
            نهاية الكتاب
          </div>
        </div>
      );
    }

    return (
      <div
        ref={ref}
        dir="rtl"
        className="relative w-full h-full bg-white select-none overflow-hidden"
      >
        {imageUrl ? (
          <img
            src={imageUrl}
            alt={`صفحة ${pageNumber}`}
            draggable={false}
            className="w-full h-full object-fill pointer-events-none select-none"
          />
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center bg-[#FCFBF7] text-slate-400 gap-2">
            <div className="w-6 h-6 rounded-full border-2 border-slate-300 border-t-sky-600 animate-spin" />
            <span className="text-xs font-medium">جارٍ تجهيز صفحة {pageNumber}</span>
          </div>
        )}

        {side === 'left' && (
          <div className="pointer-events-none absolute inset-y-0 right-0 w-7 flipbook-spine-shadow-right" />
        )}
        {side === 'right' && (
          <div className="pointer-events-none absolute inset-y-0 left-0 w-7 flipbook-spine-shadow-left" />
        )}
      </div>
    );
  }
);

BookPage.displayName = 'BookPage';

interface CurlState {
  side: 'left' | 'right'; // Which edge the user is pulling/tapping
  targetPage: number;
  progress: number; // 0 (flat) -> 1 (fully turned)
  originY: 'top' | 'center' | 'bottom';
  phase: 'drag' | 'commit' | 'cancel';
}

interface SinglePageCurlStageProps {
  pageWidth: number;
  pageHeight: number;
  currentPage: number;
  numPages: number;
  direction: ReadingDirection;
  zoom: number;
  renderedPages: Record<number, string>;
  hotspots: HotspotItem[];
  showHotspots: boolean;
  flashingHotspotId: string | null;
  hotspotLock: boolean;
  onPageChange: (pageNumber: number) => void;
  onSelectHotspot: (hotspot: HotspotItem) => void;
}

function SinglePageCurlStage({
  pageWidth,
  pageHeight,
  currentPage,
  numPages,
  direction,
  zoom,
  renderedPages,
  hotspots,
  showHotspots,
  flashingHotspotId,
  hotspotLock,
  onPageChange,
  onSelectHotspot,
}: SinglePageCurlStageProps) {
  const [curl, setCurl] = useState<CurlState | null>(null);
  const commitTimerRef = useRef<number | null>(null);

  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    startTime: number;
    relX: number;
    originY: 'top' | 'center' | 'bottom';
    activeSide: 'left' | 'right' | null;
    targetPage: number | null;
    committedDrag: boolean;
    lastProgress: number;
  } | null>(null);

  const getTargetPageForSide = useCallback(
    (side: 'left' | 'right'): number | null => {
      // RTL: left edge advances forward (+1), right edge goes back (-1)
      // LTR: right edge advances forward (+1), left edge goes back (-1)
      const delta =
        direction === 'rtl'
          ? side === 'left'
            ? 1
            : -1
          : side === 'right'
            ? 1
            : -1;
      const next = currentPage + delta;
      if (next < 1 || next > numPages) return null;
      return next;
    },
    [direction, currentPage, numPages]
  );

  const canFlipLeft = getTargetPageForSide('left') !== null;
  const canFlipRight = getTargetPageForSide('right') !== null;

  const clearCommitTimer = () => {
    if (commitTimerRef.current !== null) {
      window.clearTimeout(commitTimerRef.current);
      commitTimerRef.current = null;
    }
  };

  useEffect(() => {
    return () => clearCommitTimer();
  }, []);

  const triggerProgrammaticFlip = useCallback(
    (side: 'left' | 'right', originY: 'top' | 'center' | 'bottom' = 'center') => {
      if (curl !== null) return;
      const targetPage = getTargetPageForSide(side);
      if (targetPage === null) return;

      // Start at 0 then kick to 1 on next frame so CSS transition runs smoothly
      setCurl({ side, targetPage, progress: 0, originY, phase: 'commit' });
      window.requestAnimationFrame(() => {
        window.requestAnimationFrame(() => {
          setCurl((prev) =>
            prev && prev.phase === 'commit' && prev.targetPage === targetPage
              ? { ...prev, progress: 1 }
              : prev
          );
        });
      });

      clearCommitTimer();
      commitTimerRef.current = window.setTimeout(() => {
        onPageChange(targetPage);
        setCurl(null);
      }, 330);
    },
    [curl, getTargetPageForSide, onPageChange]
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (curl !== null || hotspotLock) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('[data-hotspot-trigger="true"]')) return;

    const rect = e.currentTarget.getBoundingClientRect();
    const relX = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
    const relY = Math.max(0, Math.min(1, (e.clientY - rect.top) / Math.max(1, rect.height)));
    const originY: 'top' | 'center' | 'bottom' =
      relY < 0.28 ? 'top' : relY > 0.72 ? 'bottom' : 'center';

    // When zoomed in, only outer edges (18%) trigger curling so panning stays natural
    const isInLeftZone = relX <= (zoom > 1.05 ? 0.18 : 0.16);
    const isInRightZone = relX >= (zoom > 1.05 ? 0.82 : 0.84);
    if (zoom > 1.05 && !isInLeftZone && !isInRightZone) return;

    let initialSide: 'left' | 'right' | null = null;
    let initialTarget: number | null = null;
    if (isInLeftZone) {
      initialSide = 'left';
      initialTarget = getTargetPageForSide('left');
    } else if (isInRightZone) {
      initialSide = 'right';
      initialTarget = getTargetPageForSide('right');
    }

    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startTime: performance.now(),
      relX,
      originY,
      activeSide: initialTarget !== null ? initialSide : null,
      targetPage: initialTarget,
      committedDrag: false,
      lastProgress: 0,
    };

    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore if capture unavailable
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;

    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;

    if (!drag.committedDrag) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      // Ignore mostly-vertical gestures so scrolling still works naturally
      if (Math.abs(dy) > Math.abs(dx) * 1.15) {
        dragRef.current = null;
        return;
      }

      // Determine curl side from horizontal pull direction if started in interior
      const side: 'left' | 'right' = dx > 0 ? 'left' : 'right';
      const targetPage = getTargetPageForSide(side);
      if (targetPage === null) {
        dragRef.current = null;
        return;
      }
      drag.activeSide = side;
      drag.targetPage = targetPage;
      drag.committedDrag = true;
    }

    if (!drag.activeSide || drag.targetPage === null) return;

    const directionalDx = drag.activeSide === 'left' ? dx : -dx;
    const travel = Math.max(180, pageWidth * 0.82);
    const progress = Math.max(0, Math.min(1, directionalDx / travel));
    drag.lastProgress = progress;

    setCurl({
      side: drag.activeSide,
      targetPage: drag.targetPage,
      progress,
      originY: drag.originY,
      phase: 'drag',
    });
  };

  const finishPointer = (e: React.PointerEvent<HTMLDivElement>, cancelled: boolean) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    dragRef.current = null;

    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }

    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    const elapsed = Math.max(1, performance.now() - drag.startTime);

    // Quick clean tap on left or right edge strip (<= 16% from either edge)
    if (!cancelled && !drag.committedDrag && Math.abs(dx) < 10 && Math.abs(dy) < 10) {
      if (drag.relX <= 0.16 && canFlipLeft) {
        triggerProgrammaticFlip('left', drag.originY);
      } else if (drag.relX >= 0.84 && canFlipRight) {
        triggerProgrammaticFlip('right', drag.originY);
      }
      return;
    }

    if (!drag.committedDrag || !drag.activeSide || drag.targetPage === null) return;

    const velocity = drag.lastProgress / elapsed;
    const shouldComplete = !cancelled && (drag.lastProgress >= 0.22 || velocity >= 0.0009);

    if (shouldComplete) {
      const targetPage = drag.targetPage;
      const side = drag.activeSide;
      const originY = drag.originY;
      setCurl({ side, targetPage, progress: 1, originY, phase: 'commit' });
      clearCommitTimer();
      commitTimerRef.current = window.setTimeout(() => {
        onPageChange(targetPage);
        setCurl(null);
      }, 320);
    } else {
      setCurl({
        side: drag.activeSide,
        targetPage: drag.targetPage,
        progress: 0,
        originY: drag.originY,
        phase: 'cancel',
      });
      clearCommitTimer();
      commitTimerRef.current = window.setTimeout(() => {
        setCurl(null);
      }, 240);
    }
  };

  // Symmetric mirrored 3D transform math for BOTH left & right sides
  const isCurling = curl !== null;
  const activeTransform = useMemo(() => {
    if (!curl) return { transform: 'none', transformOrigin: 'center center' };
    const p = curl.progress;
    const angleDeg = p * 165;
    const originX = curl.side === 'left' ? 'right' : 'left';
    const rotateY = curl.side === 'left' ? angleDeg : -angleDeg;
    const tiltX =
      curl.originY === 'top'
        ? -p * 8
        : curl.originY === 'bottom'
          ? p * 8
          : 0;
    const liftZ = Math.sin(p * Math.PI) * 18;
    return {
      transformOrigin: `${originX} ${curl.originY}`,
      transform: `translateZ(${liftZ.toFixed(1)}px) rotateY(${rotateY.toFixed(2)}deg) rotateX(${tiltX.toFixed(2)}deg)`,
    };
  }, [curl]);

  const transitionStyle =
    curl?.phase === 'commit'
      ? 'transform 320ms cubic-bezier(0.22, 0.61, 0.36, 1), box-shadow 320ms ease-out'
      : curl?.phase === 'cancel'
        ? 'transform 230ms cubic-bezier(0.2, 0.8, 0.25, 1), box-shadow 230ms ease-out'
        : 'none';

  const underneathShadowOpacity = curl ? Math.max(0, (1 - curl.progress) * 0.42) : 0;
  const activeCreaseOpacity = curl ? Math.sin(curl.progress * Math.PI) * 0.32 : 0;

  return (
    <div
      dir="ltr"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={(e) => finishPointer(e, false)}
      onPointerCancel={(e) => finishPointer(e, true)}
      style={{
        width: pageWidth,
        height: pageHeight,
        perspective: '1600px',
        touchAction: 'pan-y',
      }}
      className="relative flipbook-book-shadow shrink-0 select-none overflow-hidden rounded-sm bg-white"
    >
      {/* Underneath target page visible during peel/curl */}
      {curl && (
        <div className="absolute inset-0 z-0">
          <BookPage
            pageNumber={curl.targetPage}
            imageUrl={renderedPages[curl.targetPage]}
            side="single"
          />
          {/* Dynamic cast shadow falling from the lifting page onto the underneath page */}
          <div
            style={{
              opacity: underneathShadowOpacity,
              background:
                curl.side === 'left'
                  ? 'linear-gradient(90deg, rgba(15,23,42,0.52) 0%, rgba(15,23,42,0.16) 40%, transparent 82%)'
                  : 'linear-gradient(270deg, rgba(15,23,42,0.52) 0%, rgba(15,23,42,0.16) 40%, transparent 82%)',
            }}
            className="pointer-events-none absolute inset-0"
          />
        </div>
      )}

      {/* Active turning page (symmetric left/right hinge!) */}
      <div
        style={{
          transformStyle: 'preserve-3d',
          backfaceVisibility: 'hidden',
          transition: transitionStyle,
          ...activeTransform,
          boxShadow: curl
            ? curl.side === 'left'
              ? `${Math.round(Math.sin(curl.progress * Math.PI) * -18)}px 8px 28px rgba(15,23,42,0.28)`
              : `${Math.round(Math.sin(curl.progress * Math.PI) * 18)}px 8px 28px rgba(15,23,42,0.28)`
            : undefined,
        }}
        className="relative z-10 w-full h-full bg-white"
      >
        <BookPage
          pageNumber={currentPage}
          imageUrl={renderedPages[currentPage]}
          side="single"
        />

        {/* Subtle glossy paper-bend sheen moving across the turning sheet */}
        {curl && (
          <div
            style={{
              opacity: activeCreaseOpacity,
              background:
                curl.side === 'left'
                  ? 'linear-gradient(90deg, rgba(255,255,255,0.45) 0%, rgba(15,23,42,0.18) 28%, transparent 72%)'
                  : 'linear-gradient(270deg, rgba(255,255,255,0.45) 0%, rgba(15,23,42,0.18) 28%, transparent 72%)',
            }}
            className="pointer-events-none absolute inset-0"
          />
        )}
      </div>

      {/* Subtle corner-peel visual affordance on bottom outer corners */}
      {!isCurling && canFlipLeft && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute bottom-0 left-0 z-20 w-7 h-7"
          style={{
            background:
              'linear-gradient(45deg, rgba(241,245,249,0.92) 48%, rgba(15,23,42,0.16) 50%, transparent 56%)',
          }}
        />
      )}
      {!isCurling && canFlipRight && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute bottom-0 right-0 z-20 w-7 h-7"
          style={{
            background:
              'linear-gradient(315deg, rgba(241,245,249,0.92) 48%, rgba(15,23,42,0.16) 50%, transparent 56%)',
          }}
        />
      )}

      {/* Touch-friendly invisible edge indicators (strictly BELOW z-30 hotspots!) */}
      {!isCurling && canFlipLeft && (
        <button
          type="button"
          tabIndex={-1}
          aria-label={direction === 'rtl' ? 'الصفحة التالية' : 'الصفحة السابقة'}
          onClick={(e) => {
            e.stopPropagation();
            triggerProgrammaticFlip('left', 'center');
          }}
          className="absolute inset-y-0 left-0 w-[15%] z-20 cursor-pointer bg-transparent hover:bg-slate-900/[0.03] active:bg-slate-900/[0.06] transition-colors touch-manipulation"
        />
      )}
      {!isCurling && canFlipRight && (
        <button
          type="button"
          tabIndex={-1}
          aria-label={direction === 'rtl' ? 'الصفحة السابقة' : 'الصفحة التالية'}
          onClick={(e) => {
            e.stopPropagation();
            triggerProgrammaticFlip('right', 'center');
          }}
          className="absolute inset-y-0 right-0 w-[15%] z-20 cursor-pointer bg-transparent hover:bg-slate-900/[0.03] active:bg-slate-900/[0.06] transition-colors touch-manipulation"
        />
      )}

      {/* Independent Hotspots Layer strictly ABOVE edge tap zones (z-30) */}
      <div
        className={`absolute inset-0 pointer-events-none z-30 transition-opacity duration-120 ${
          isCurling ? 'opacity-0' : 'opacity-100'
        }`}
      >
        {!isCurling && (
          <HotspotButtonsLayer
            hotspots={hotspots}
            showHotspots={showHotspots}
            flashingHotspotId={flashingHotspotId}
            disabled={hotspotLock}
            onSelectHotspot={onSelectHotspot}
          />
        )}
      </div>
    </div>
  );
}

interface FlipbookStageProps {
  bookId: string;
  numPages: number;
  aspectRatio: number;
  renderedPages: Record<number, string>;
  hotspots: HotspotItem[];
  direction: ReadingDirection;
  singlePageMode: boolean;
  zoom: number;
  showHotspots: boolean;
  currentPage: number;
  isFullscreen?: boolean;
  onPageChange: (pageNumber: number) => void;
  onSelectHotspot: (hotspot: HotspotItem) => void;
}

interface FlipBookHandle {
  pageFlip: () => {
    flipNext: () => void;
    flipPrev: () => void;
    turnToPage: (pageIndex: number) => void;
    getCurrentPageIndex: () => number;
  };
}

export default function FlipbookStage({
  bookId,
  numPages,
  aspectRatio,
  renderedPages,
  hotspots,
  direction,
  singlePageMode,
  zoom,
  showHotspots,
  currentPage,
  isFullscreen = false,
  onPageChange,
  onSelectHotspot,
}: FlipbookStageProps) {
  const flipBookRef = useRef<FlipBookHandle | null>(null);
  const stageContainerRef = useRef<HTMLDivElement | null>(null);
  const flashTimerRef = useRef<number | null>(null);

  const [viewportWidth, setViewportWidth] = useState<number>(() =>
    typeof window !== 'undefined' ? window.innerWidth : 1200
  );
  const [viewportHeight, setViewportHeight] = useState<number>(() =>
    typeof window !== 'undefined' ? window.innerHeight : 800
  );
  const [isFlipping, setIsFlipping] = useState<boolean>(false);
  const [activeDisplayIdx, setActiveDisplayIdx] = useState<number>(0);
  const [flashingHotspotId, setFlashingHotspotId] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (flashTimerRef.current !== null) window.clearTimeout(flashTimerRef.current);
    };
  }, []);

  // Brief instant highlight pulse + touch lock before opening hotspot modal
  const handleHotspotTap = useCallback(
    (spot: HotspotItem) => {
      if (flashingHotspotId !== null) return;
      setFlashingHotspotId(spot.id);
      if (flashTimerRef.current !== null) window.clearTimeout(flashTimerRef.current);
      flashTimerRef.current = window.setTimeout(() => {
        setFlashingHotspotId(null);
        onSelectHotspot(spot);
      }, 150);
    },
    [flashingHotspotId, onSelectHotspot]
  );

  useEffect(() => {
    const updateSize = () => {
      if (stageContainerRef.current) {
        setViewportWidth(stageContainerRef.current.clientWidth || window.innerWidth);
      } else {
        setViewportWidth(window.innerWidth);
      }
      setViewportHeight(window.innerHeight);
    };
    updateSize();
    window.addEventListener('resize', updateSize);
    const ro = new ResizeObserver(updateSize);
    if (stageContainerRef.current) ro.observe(stageContainerRef.current);
    return () => {
      window.removeEventListener('resize', updateSize);
      ro.disconnect();
    };
  }, [isFullscreen]);

  const isEffectiveSingle = singlePageMode || viewportWidth < 820;

  // Tight margins on mobile/tablet and maximize page inside Fullscreen mode
  const { pageWidth, pageHeight } = useMemo(() => {
    const safeRatio = Math.max(0.5, Math.min(1.4, aspectRatio || 0.714));
    const horizontalPadding = isFullscreen
      ? viewportWidth < 640
        ? 6
        : 24
      : viewportWidth < 640
        ? 6
        : viewportWidth < 900
          ? 20
          : 112;
    const maxStageWidth = Math.max(240, viewportWidth - horizontalPadding);

    const baseSingleWidth = isEffectiveSingle
      ? Math.min(isFullscreen ? 900 : 660, maxStageWidth)
      : Math.min(isFullscreen ? 780 : 520, Math.floor(maxStageWidth / 2));

    let w = baseSingleWidth * zoom;
    let h = w / safeRatio;

    // Fit cleanly inside viewport height when in fullscreen mode (at 100% zoom)
    if (isFullscreen && zoom <= 1.05) {
      const verticalReserve = isEffectiveSingle ? 110 : 76;
      const maxH = Math.max(280, viewportHeight - verticalReserve);
      if (h > maxH) {
        h = maxH;
        w = h * safeRatio;
      }
    }

    return {
      pageWidth: Math.max(220, Math.round(w)),
      pageHeight: Math.max(260, Math.round(h)),
    };
  }, [aspectRatio, viewportWidth, viewportHeight, isEffectiveSingle, zoom, isFullscreen]);

  // Spread display slots (two-page HTMLFlipBook mode)
  const displaySlots: DisplayPageSlot[] = useMemo(() => {
    const list: DisplayPageSlot[] = Array.from({ length: numPages }, (_, i) => ({
      key: `p-${i + 1}`,
      pageNumber: i + 1,
    }));

    if (direction === 'rtl') {
      if (!isEffectiveSingle && list.length > 1 && list.length % 2 === 1) {
        list.push({ key: 'p-blank', pageNumber: null });
      }
      return list.reverse();
    }
    return list;
  }, [numPages, direction, isEffectiveSingle]);

  const initialDisplayIndex = useMemo(() => {
    const idx = displaySlots.findIndex((s) => s.pageNumber === currentPage);
    if (idx >= 0) return idx;
    return direction === 'rtl' ? Math.max(0, displaySlots.length - 1) : 0;
  }, [displaySlots, currentPage, direction]);

  useEffect(() => {
    if (isEffectiveSingle) return;
    const targetIdx = displaySlots.findIndex((s) => s.pageNumber === currentPage);
    if (targetIdx >= 0) {
      setActiveDisplayIdx(targetIdx);
      const api = flipBookRef.current?.pageFlip();
      if (api && api.getCurrentPageIndex() !== targetIdx) {
        api.turnToPage(targetIdx);
      }
    }
  }, [currentPage, displaySlots, isEffectiveSingle]);

  const hotspotsByPage = useMemo(() => {
    const grouped: Record<number, HotspotItem[]> = {};
    for (const spot of hotspots) {
      if (!grouped[spot.pageNumber]) grouped[spot.pageNumber] = [];
      grouped[spot.pageNumber].push(spot);
    }
    return grouped;
  }, [hotspots]);

  const handleNext = () => {
    if (isEffectiveSingle) {
      onPageChange(Math.min(numPages, currentPage + 1));
      return;
    }
    const api = flipBookRef.current?.pageFlip();
    if (!api) {
      onPageChange(Math.min(numPages, currentPage + 1));
      return;
    }
    if (direction === 'rtl') api.flipPrev();
    else api.flipNext();
  };

  const handlePrev = () => {
    if (isEffectiveSingle) {
      onPageChange(Math.max(1, currentPage - 1));
      return;
    }
    const api = flipBookRef.current?.pageFlip();
    if (!api) {
      onPageChange(Math.max(1, currentPage - 1));
      return;
    }
    if (direction === 'rtl') api.flipNext();
    else api.flipPrev();
  };

  // Compute visible left/right page slots in spread mode for the independent overlay
  const { leftSlot, rightSlot } = useMemo(() => {
    if (isEffectiveSingle || displaySlots.length === 0) {
      return { leftSlot: null, rightSlot: null };
    }
    const idx = Math.max(0, Math.min(displaySlots.length - 1, activeDisplayIdx));
    if (idx === 0) {
      return { leftSlot: null, rightSlot: displaySlots[0] || null };
    }
    if (idx % 2 === 1) {
      return {
        leftSlot: displaySlots[idx] || null,
        rightSlot: displaySlots[idx + 1] || null,
      };
    }
    return {
      leftSlot: displaySlots[idx - 1] || null,
      rightSlot: displaySlots[idx] || null,
    };
  }, [activeDisplayIdx, displaySlots, isEffectiveSingle]);

  const bookBoxWidth = isEffectiveSingle ? pageWidth : pageWidth * 2;
  const flipKey = `${bookId}-${direction}-spread-${numPages}-${pageWidth}-${pageHeight}`;
  const currentSinglePageSpots = hotspotsByPage[currentPage] || [];

  return (
    <div
      ref={stageContainerRef}
      className={`relative w-full flex flex-col items-center justify-center flipbook-stage-surface ${
        isFullscreen
          ? 'min-h-full flex-1 py-2 px-0.5 sm:px-2'
          : 'py-2 px-0.5 sm:py-4 sm:px-3 md:px-4 rounded-xl sm:rounded-2xl border border-slate-200 min-h-[420px] sm:min-h-[520px]'
      }`}
    >
      {/* Brief touch-lock shield while hotspot tap highlight runs (150ms) */}
      {flashingHotspotId !== null && (
        <div
          aria-hidden="true"
          className="fixed inset-0 z-[65] bg-transparent touch-none cursor-wait"
        />
      )}

      <div className="w-full overflow-x-auto py-1">
        <div className="relative flex items-center justify-center gap-3 min-w-max mx-auto px-1">
          {/* Desktop side arrow (right side) */}
          {!isEffectiveSingle && (
            <button
              type="button"
              onClick={direction === 'rtl' ? handlePrev : handleNext}
              aria-label={direction === 'rtl' ? 'الصفحة السابقة' : 'الصفحة التالية'}
              className="hidden sm:inline-flex items-center justify-center w-11 h-11 rounded-xl bg-white/95 border border-slate-200 text-slate-700 hover:bg-slate-900 hover:text-white hover:border-slate-900 transition-colors shadow-sm shrink-0 cursor-pointer"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          )}

          {isEffectiveSingle ? (
            <SinglePageCurlStage
              pageWidth={pageWidth}
              pageHeight={pageHeight}
              currentPage={currentPage}
              numPages={numPages}
              direction={direction}
              zoom={zoom}
              renderedPages={renderedPages}
              hotspots={currentSinglePageSpots}
              showHotspots={showHotspots}
              flashingHotspotId={flashingHotspotId}
              hotspotLock={flashingHotspotId !== null}
              onPageChange={onPageChange}
              onSelectHotspot={handleHotspotTap}
            />
          ) : (
            <div
              dir="ltr"
              className="relative flipbook-book-shadow flex justify-center shrink-0"
              style={{ width: bookBoxWidth, height: pageHeight }}
            >
              <HTMLFlipBook
                key={flipKey}
                ref={flipBookRef}
                width={pageWidth}
                height={pageHeight}
                size="fixed"
                minWidth={220}
                maxWidth={1100}
                minHeight={260}
                maxHeight={1500}
                showCover={true}
                usePortrait={false}
                startPage={initialDisplayIndex}
                drawShadow={true}
                maxShadowOpacity={0.38}
                flippingTime={620}
                mobileScrollSupport={false}
                useMouseEvents={true}
                clickEventForward={false}
                swipeDistance={28}
                showPageCorners={true}
                disableFlipByClick={true}
                onInit={() => {
                  const targetIdx = displaySlots.findIndex((s) => s.pageNumber === currentPage);
                  if (targetIdx >= 0) {
                    setActiveDisplayIdx(targetIdx);
                    const api = flipBookRef.current?.pageFlip();
                    if (api && api.getCurrentPageIndex() !== targetIdx) {
                      api.turnToPage(targetIdx);
                    }
                  }
                }}
                onChangeState={(e) => {
                  setIsFlipping(e.data !== 'read');
                }}
                onFlip={(e) => {
                  setActiveDisplayIdx(e.data);
                  const slot = displaySlots[e.data];
                  if (slot?.pageNumber) {
                    onPageChange(slot.pageNumber);
                  } else if (slot?.pageNumber === null) {
                    onPageChange(numPages);
                  }
                }}
                className="mx-auto"
                style={{}}
                startZIndex={0}
                autoSize={false}
              >
                {displaySlots.map((slot, idx) => {
                  const side: 'left' | 'right' = idx % 2 === 1 ? 'left' : 'right';
                  return (
                    <BookPage
                      key={slot.key}
                      pageNumber={slot.pageNumber}
                      imageUrl={slot.pageNumber ? renderedPages[slot.pageNumber] : undefined}
                      side={side}
                    />
                  );
                })}
              </HTMLFlipBook>

              {/* Outer edge tap zones for spread mode (below z-30 hotspots) */}
              {!isFlipping && (
                <>
                  <button
                    type="button"
                    tabIndex={-1}
                    aria-label={direction === 'rtl' ? 'الصفحة التالية' : 'الصفحة السابقة'}
                    onClick={direction === 'rtl' ? handleNext : handlePrev}
                    className="absolute inset-y-0 left-0 w-[8%] z-20 cursor-pointer bg-transparent"
                  />
                  <button
                    type="button"
                    tabIndex={-1}
                    aria-label={direction === 'rtl' ? 'الصفحة السابقة' : 'الصفحة التالية'}
                    onClick={direction === 'rtl' ? handlePrev : handleNext}
                    className="absolute inset-y-0 right-0 w-[8%] z-20 cursor-pointer bg-transparent"
                  />
                </>
              )}

              {/* Independent Hotspots Overlay Layer STRICTLY OUTSIDE HTMLFlipBook */}
              <div
                className={`absolute inset-0 pointer-events-none z-30 transition-opacity duration-150 ${
                  isFlipping ? 'opacity-0' : 'opacity-100'
                }`}
              >
                {leftSlot?.pageNumber && !isFlipping && (
                  <div
                    style={{ left: 0, top: 0, width: pageWidth, height: pageHeight }}
                    className="absolute pointer-events-none"
                  >
                    <HotspotButtonsLayer
                      hotspots={hotspotsByPage[leftSlot.pageNumber] || []}
                      showHotspots={showHotspots}
                      flashingHotspotId={flashingHotspotId}
                      disabled={flashingHotspotId !== null}
                      onSelectHotspot={handleHotspotTap}
                    />
                  </div>
                )}
                {rightSlot?.pageNumber && !isFlipping && (
                  <div
                    style={{ left: pageWidth, top: 0, width: pageWidth, height: pageHeight }}
                    className="absolute pointer-events-none"
                  >
                    <HotspotButtonsLayer
                      hotspots={hotspotsByPage[rightSlot.pageNumber] || []}
                      showHotspots={showHotspots}
                      flashingHotspotId={flashingHotspotId}
                      disabled={flashingHotspotId !== null}
                      onSelectHotspot={handleHotspotTap}
                    />
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Desktop side arrow (left side) */}
          {!isEffectiveSingle && (
            <button
              type="button"
              onClick={direction === 'rtl' ? handleNext : handlePrev}
              aria-label={direction === 'rtl' ? 'الصفحة التالية' : 'الصفحة السابقة'}
              className="hidden sm:inline-flex items-center justify-center w-11 h-11 rounded-xl bg-white/95 border border-slate-200 text-slate-700 hover:bg-slate-900 hover:text-white hover:border-slate-900 transition-colors shadow-sm shrink-0 cursor-pointer"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
          )}
        </div>
      </div>

      {/* Compact single-page navigation controls below page (complements symmetric curl & edge taps) */}
      {isEffectiveSingle && (
        <div className="mt-2 flex items-center justify-center gap-2.5">
          <button
            type="button"
            disabled={currentPage <= 1}
            onClick={handlePrev}
            aria-label="الصفحة السابقة"
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
            <span>السابق</span>
          </button>
          <span className="text-xs font-mono tabular-nums text-slate-600 px-1.5">
            {currentPage} / {numPages}
          </span>
          <button
            type="button"
            disabled={currentPage >= numPages}
            onClick={handleNext}
            aria-label="الصفحة التالية"
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
          >
            <span>التالي</span>
            <ChevronLeft className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  );
}
