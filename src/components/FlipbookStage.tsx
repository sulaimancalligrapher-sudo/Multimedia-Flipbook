import React, { useEffect, useMemo, useRef, useState } from 'react';
import HTMLFlipBook from 'react-pageflip';
import {
  Box,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Headphones,
  Image as ImageIcon,
  Layers,
  Play,
} from 'lucide-react';
import type { HotspotItem, HotspotKind, ReadingDirection } from '../types/flipbook';

interface DisplayPageSlot {
  key: string;
  pageNumber: number | null; // null = blank padding page for even spread parity
}

interface BookPageProps {
  pageNumber: number | null;
  imageUrl?: string;
  side: 'left' | 'right';
}

function getKindIcon(kind: HotspotKind) {
  switch (kind) {
    case 'video':
      return <Play className="w-3.5 h-3.5 shrink-0" />;
    case 'audio':
      return <Headphones className="w-3.5 h-3.5 shrink-0" />;
    case 'image':
      return <ImageIcon className="w-3.5 h-3.5 shrink-0" />;
    case 'model3d':
      return <Box className="w-3.5 h-3.5 shrink-0" />;
    case 'exercise':
      return <ExternalLink className="w-3.5 h-3.5 shrink-0" />;
    default:
      return <Layers className="w-3.5 h-3.5 shrink-0" />;
  }
}

function HotspotButtonsLayer({
  hotspots,
  showHotspots,
  onSelectHotspot,
}: {
  hotspots: HotspotItem[];
  showHotspots: boolean;
  onSelectHotspot: (hotspot: HotspotItem) => void;
}) {
  if (!showHotspots || hotspots.length === 0) return null;

  return (
    <div dir="rtl" className="absolute inset-0 pointer-events-none">
      {hotspots.map((spot) => {
        const baseStyle =
          spot.indicatorStyle === 'invisible'
            ? 'border border-transparent hover:border-sky-500/60 hover:bg-sky-500/10'
            : spot.indicatorStyle === 'subtle'
              ? 'border border-sky-500/35 bg-sky-500/[0.03] hover:bg-sky-500/14 hover:border-sky-600'
              : 'border border-sky-600/45 bg-sky-500/[0.04] hover:bg-sky-500/14 hover:border-sky-600';

        return (
          <button
            key={spot.id}
            type="button"
            data-hotspot-trigger="true"
            onClick={(e) => {
              e.stopPropagation();
              onSelectHotspot(spot);
            }}
            style={{
              left: `${spot.x}%`,
              top: `${spot.y}%`,
              width: `${spot.width}%`,
              height: `${spot.height}%`,
            }}
            title={spot.title}
            aria-label={spot.title}
            className={`pointer-events-auto absolute z-30 rounded-lg cursor-pointer transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-sky-600 group touch-manipulation ${baseStyle}`}
          >
            {spot.indicatorStyle !== 'invisible' && (
              <span
                className={`absolute bottom-1.5 right-1.5 inline-flex items-center gap-1 px-2 py-1 rounded-md text-[10px] sm:text-[11px] font-semibold shadow-sm transition-transform duration-150 group-hover:scale-[1.04] whitespace-nowrap ${
                  spot.kind === 'exercise'
                    ? 'bg-slate-900/90 text-white'
                    : 'bg-sky-600/95 text-white'
                }`}
              >
                {getKindIcon(spot.kind)}
                {spot.indicatorStyle === 'badge' && (
                  <span>{spot.badgeLabel || spot.title}</span>
                )}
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
  onPageChange,
  onSelectHotspot,
}: FlipbookStageProps) {
  const flipBookRef = useRef<FlipBookHandle | null>(null);
  const stageContainerRef = useRef<HTMLDivElement | null>(null);
  const swipeStartRef = useRef<{ x: number; y: number } | null>(null);

  const [viewportWidth, setViewportWidth] = useState<number>(1200);
  const [isFlipping, setIsFlipping] = useState<boolean>(false);
  const [activeDisplayIdx, setActiveDisplayIdx] = useState<number>(0);
  const [mobileAnimDir, setMobileAnimDir] = useState<'next' | 'prev' | null>(null);

  useEffect(() => {
    const updateSize = () => {
      if (stageContainerRef.current) {
        setViewportWidth(stageContainerRef.current.clientWidth);
      } else {
        setViewportWidth(window.innerWidth);
      }
    };
    updateSize();
    window.addEventListener('resize', updateSize);
    return () => window.removeEventListener('resize', updateSize);
  }, []);

  const isEffectiveSingle = singlePageMode || viewportWidth < 820;

  // Tight margins on mobile/tablet so the book fills screen clearly; spacious spread on desktop
  const { pageWidth, pageHeight } = useMemo(() => {
    const safeRatio = Math.max(0.5, Math.min(1.4, aspectRatio || 0.714));
    const horizontalPadding = viewportWidth < 640 ? 8 : viewportWidth < 900 ? 24 : 112;
    const maxStageWidth = Math.max(260, viewportWidth - horizontalPadding);
    const baseSingleWidth = isEffectiveSingle
      ? Math.min(620, maxStageWidth)
      : Math.min(500, Math.floor(maxStageWidth / 2));
    const w = Math.round(baseSingleWidth * zoom);
    const h = Math.round(w / safeRatio);
    return { pageWidth: w, pageHeight: h };
  }, [aspectRatio, viewportWidth, isEffectiveSingle, zoom]);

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

  // Trigger clean 3D page-turn animation for single-page mobile/tablet mode
  const goMobilePage = (targetPage: number, anim: 'next' | 'prev') => {
    const clamped = Math.max(1, Math.min(numPages, targetPage));
    if (clamped === currentPage) return;
    setMobileAnimDir(anim);
    onPageChange(clamped);
    window.setTimeout(() => setMobileAnimDir(null), 350);
  };

  const handleNext = () => {
    if (isEffectiveSingle) {
      goMobilePage(currentPage + 1, 'next');
      return;
    }
    const api = flipBookRef.current?.pageFlip();
    if (!api) return;
    if (direction === 'rtl') {
      api.flipPrev();
    } else {
      api.flipNext();
    }
  };

  const handlePrev = () => {
    if (isEffectiveSingle) {
      goMobilePage(currentPage - 1, 'prev');
      return;
    }
    const api = flipBookRef.current?.pageFlip();
    if (!api) return;
    if (direction === 'rtl') {
      api.flipNext();
    } else {
      api.flipPrev();
    }
  };

  // Compute exact visible left/right page slots in spread mode for the independent overlay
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

  const flipKey = `${bookId}-${direction}-spread-${numPages}-${pageWidth}`;

  // Mobile / Tablet Single-Page Touch-Native Viewer
  if (isEffectiveSingle) {
    const pageImg = renderedPages[currentPage];
    const pageSpots = hotspotsByPage[currentPage] || [];

    const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
      if ((e.target as HTMLElement).closest('[data-hotspot-trigger="true"]')) {
        swipeStartRef.current = null;
        return;
      }
      const touch = e.touches[0];
      if (touch) {
        swipeStartRef.current = { x: touch.clientX, y: touch.clientY };
      }
    };

    const handleTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
      if (!swipeStartRef.current) return;
      const touch = e.changedTouches[0];
      if (!touch) return;
      const dx = touch.clientX - swipeStartRef.current.x;
      const dy = touch.clientY - swipeStartRef.current.y;
      swipeStartRef.current = null;

      if (Math.abs(dx) < 42 || Math.abs(dx) < Math.abs(dy) * 1.2) return;

      // In RTL: swiping right (dx > 0) turns forward (next page); swiping left goes back
      if (direction === 'rtl') {
        if (dx > 0) goMobilePage(currentPage + 1, 'next');
        else goMobilePage(currentPage - 1, 'prev');
      } else {
        if (dx < 0) goMobilePage(currentPage + 1, 'next');
        else goMobilePage(currentPage - 1, 'prev');
      }
    };

    const mobileFlipAnimClass =
      mobileAnimDir === 'next'
        ? direction === 'rtl'
          ? 'animate-mobile-flip-next-rtl'
          : 'animate-mobile-flip-next-ltr'
        : mobileAnimDir === 'prev'
          ? direction === 'rtl'
            ? 'animate-mobile-flip-prev-rtl'
            : 'animate-mobile-flip-prev-ltr'
          : '';

    const canGoLeft = direction === 'rtl' ? currentPage < numPages : currentPage > 1;
    const canGoRight = direction === 'rtl' ? currentPage > 1 : currentPage < numPages;
    const handleLeftEdgeTap = () => {
      if (direction === 'rtl') handleNext();
      else handlePrev();
    };
    const handleRightEdgeTap = () => {
      if (direction === 'rtl') handlePrev();
      else handleNext();
    };

    return (
      <div
        ref={stageContainerRef}
        className="relative w-full flex flex-col items-center justify-center py-2 px-1 sm:py-4 sm:px-3 flipbook-stage-surface rounded-xl sm:rounded-2xl border border-slate-200"
      >
        <div className="w-full overflow-x-auto py-0.5 mobile-flip-perspective">
          <div
            key={`mobile-card-${currentPage}`}
            onTouchStart={handleTouchStart}
            onTouchEnd={handleTouchEnd}
            style={{ width: pageWidth, height: pageHeight }}
            className={`mx-auto relative bg-white rounded-md shadow-xl border border-slate-200/80 overflow-hidden touch-pan-y ${mobileFlipAnimClass}`}
          >
            {pageImg ? (
              <img
                src={pageImg}
                alt={`صفحة ${currentPage}`}
                draggable={false}
                className="w-full h-full object-fill pointer-events-none select-none"
              />
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center bg-[#FCFBF7] text-slate-400 gap-2">
                <div className="w-6 h-6 rounded-full border-2 border-slate-300 border-t-sky-600 animate-spin" />
                <span className="text-xs font-medium">جارٍ تجهيز صفحة {currentPage}</span>
              </div>
            )}

            {/* Edge-Only Tap Zones (12% left/right edges; center stays inert so hotspots never conflict) */}
            {canGoLeft && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleLeftEdgeTap();
                }}
                aria-label={direction === 'rtl' ? 'الصفحة التالية' : 'الصفحة السابقة'}
                className="absolute inset-y-0 left-0 w-[12%] z-20 flex items-end justify-start p-1.5 bg-gradient-to-r from-slate-900/[0.04] to-transparent active:from-slate-900/10 cursor-pointer group"
              >
                <span className="w-5 h-5 rounded-full bg-white/75 border border-slate-200/80 text-slate-600 flex items-center justify-center shadow-2xs opacity-70 group-active:opacity-100">
                  <ChevronLeft className="w-3.5 h-3.5" />
                </span>
              </button>
            )}

            {canGoRight && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleRightEdgeTap();
                }}
                aria-label={direction === 'rtl' ? 'الصفحة السابقة' : 'الصفحة التالية'}
                className="absolute inset-y-0 right-0 w-[12%] z-20 flex items-end justify-end p-1.5 bg-gradient-to-l from-slate-900/[0.04] to-transparent active:from-slate-900/10 cursor-pointer group"
              >
                <span className="w-5 h-5 rounded-full bg-white/75 border border-slate-200/80 text-slate-600 flex items-center justify-center shadow-2xs opacity-70 group-active:opacity-100">
                  <ChevronRight className="w-3.5 h-3.5" />
                </span>
              </button>
            )}

            {/* Independent Hotspots Overlay Layer (z-30, always above edge tap zones) */}
            <HotspotButtonsLayer
              hotspots={pageSpots}
              showHotspots={showHotspots}
              onSelectHotspot={onSelectHotspot}
            />
          </div>
        </div>

        {/* Compact mobile/tablet navigation row directly below page */}
        <div className="mt-2.5 flex items-center justify-center gap-3">
          <button
            type="button"
            disabled={currentPage <= 1}
            onClick={handlePrev}
            aria-label="الصفحة السابقة"
            className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-lg bg-white border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
            <span>السابق</span>
          </button>
          <span className="text-xs font-mono tabular-nums text-slate-600 px-2">
            {currentPage} / {numPages}
          </span>
          <button
            type="button"
            disabled={currentPage >= numPages}
            onClick={handleNext}
            aria-label="الصفحة التالية"
            className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
          >
            <span>التالي</span>
            <ChevronLeft className="w-4 h-4" />
          </button>
        </div>
      </div>
    );
  }

  // Desktop / Landscape Spread Flipbook with Independent Hotspots Overlay OUTSIDE HTMLFlipBook
  return (
    <div
      ref={stageContainerRef}
      className="relative w-full flex flex-col items-center justify-center py-4 px-2 sm:px-4 flipbook-stage-surface rounded-2xl border border-slate-200 min-h-[520px] overflow-x-auto"
    >
      <div className="relative flex items-center justify-center gap-3 w-full">
        {/* Right-side navigation arrow in RTL = previous page; in LTR = next page */}
        <button
          type="button"
          onClick={direction === 'rtl' ? handlePrev : handleNext}
          aria-label={direction === 'rtl' ? 'الصفحة السابقة' : 'الصفحة التالية'}
          className="hidden sm:inline-flex items-center justify-center w-11 h-11 rounded-xl bg-white/95 border border-slate-200 text-slate-700 hover:bg-slate-900 hover:text-white hover:border-slate-900 transition-colors shadow-sm shrink-0 cursor-pointer"
        >
          <ChevronRight className="w-5 h-5" />
        </button>

        <div
          dir="ltr"
          className="relative flipbook-book-shadow flex justify-center"
          style={{ width: pageWidth * 2, height: pageHeight }}
        >
          <HTMLFlipBook
            key={flipKey}
            ref={flipBookRef}
            width={pageWidth}
            height={pageHeight}
            size="fixed"
            minWidth={260}
            maxWidth={900}
            minHeight={340}
            maxHeight={1200}
            showCover={true}
            usePortrait={false}
            startPage={initialDisplayIndex}
            drawShadow={true}
            maxShadowOpacity={0.35}
            flippingTime={650}
            mobileScrollSupport={false}
            useMouseEvents={true}
            clickEventForward={false}
            swipeDistance={30}
            showPageCorners={true}
            disableFlipByClick={true}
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

          {/* Independent Hotspots Overlay Layer OUTSIDE HTMLFlipBook */}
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
                  onSelectHotspot={onSelectHotspot}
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
                  onSelectHotspot={onSelectHotspot}
                />
              </div>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={direction === 'rtl' ? handleNext : handlePrev}
          aria-label={direction === 'rtl' ? 'الصفحة التالية' : 'الصفحة السابقة'}
          className="hidden sm:inline-flex items-center justify-center w-11 h-11 rounded-xl bg-white/95 border border-slate-200 text-slate-700 hover:bg-slate-900 hover:text-white hover:border-slate-900 transition-colors shadow-sm shrink-0 cursor-pointer"
        >
          <ChevronLeft className="w-5 h-5" />
        </button>
      </div>
    </div>
  );
}
