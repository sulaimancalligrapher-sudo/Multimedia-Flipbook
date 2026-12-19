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
  side: 'left' | 'right' | 'single';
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

  const [viewportWidth, setViewportWidth] = useState<number>(() =>
    typeof window !== 'undefined' ? window.innerWidth : 1200
  );
  const [viewportHeight, setViewportHeight] = useState<number>(() =>
    typeof window !== 'undefined' ? window.innerHeight : 800
  );
  const [isFlipping, setIsFlipping] = useState<boolean>(false);
  const [activeDisplayIdx, setActiveDisplayIdx] = useState<number>(0);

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

    let baseSingleWidth = isEffectiveSingle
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

  // No blank padding page in single-page mode; even spread parity in two-page RTL mode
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
    const api = flipBookRef.current?.pageFlip();
    if (!api) {
      onPageChange(Math.min(numPages, currentPage + 1));
      return;
    }
    if (direction === 'rtl') api.flipPrev();
    else api.flipNext();
  };

  const handlePrev = () => {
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
  const flipKey = `${bookId}-${direction}-${isEffectiveSingle ? 'single' : 'spread'}-${numPages}-${pageWidth}-${pageHeight}`;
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

          <div
            dir="ltr"
            className="relative flipbook-book-shadow flex justify-center shrink-0"
            style={{ width: bookBoxWidth, height: pageHeight }}
          >
            {/* Unified HTMLFlipBook with genuine 4-corner curl & drag in BOTH single & spread modes */}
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
              showCover={!isEffectiveSingle}
              usePortrait={isEffectiveSingle}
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
                const side: 'left' | 'right' | 'single' = isEffectiveSingle
                  ? 'single'
                  : idx % 2 === 1
                    ? 'left'
                    : 'right';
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

            {/* Independent Hotspots Overlay Layer STRICTLY OUTSIDE HTMLFlipBook */}
            <div
              className={`absolute inset-0 pointer-events-none z-30 transition-opacity duration-150 ${
                isFlipping ? 'opacity-0' : 'opacity-100'
              }`}
            >
              {isEffectiveSingle ? (
                !isFlipping && (
                  <div className="absolute inset-0 pointer-events-none">
                    <HotspotButtonsLayer
                      hotspots={currentSinglePageSpots}
                      showHotspots={showHotspots}
                      onSelectHotspot={onSelectHotspot}
                    />
                  </div>
                )
              ) : (
                <>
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
                </>
              )}
            </div>
          </div>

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

      {/* Compact single-page navigation controls below page (complements 4-corner drag curling) */}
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
