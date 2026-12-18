import React, { useEffect, useMemo, useRef, useState } from 'react';
import HTMLFlipBook from 'react-pageflip';
import {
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
  hotspots: HotspotItem[];
  showHotspots: boolean;
  onSelectHotspot: (hotspot: HotspotItem) => void;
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
    case 'exercise':
      return <ExternalLink className="w-3.5 h-3.5 shrink-0" />;
    default:
      return <Layers className="w-3.5 h-3.5 shrink-0" />;
  }
}

const BookPage = React.forwardRef<HTMLDivElement, BookPageProps>(
  ({ pageNumber, imageUrl, hotspots, showHotspots, onSelectHotspot, side }, ref) => {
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

        {/* Subtle inner book spine shadow */}
        {side === 'left' && (
          <div className="pointer-events-none absolute inset-y-0 right-0 w-7 flipbook-spine-shadow-right" />
        )}
        {side === 'right' && (
          <div className="pointer-events-none absolute inset-y-0 left-0 w-7 flipbook-spine-shadow-left" />
        )}

        {/* Interactive Hotspots Overlay */}
        {showHotspots &&
          hotspots.map((spot) => {
            const stopDrag = (e: React.SyntheticEvent) => {
              e.stopPropagation();
            };

            const baseStyle =
              spot.indicatorStyle === 'invisible'
                ? 'border border-transparent hover:border-sky-500/60 hover:bg-sky-500/10'
                : spot.indicatorStyle === 'subtle'
                  ? 'border border-sky-500/40 bg-sky-500/[0.04] hover:bg-sky-500/15 hover:border-sky-600'
                  : 'border border-sky-600/50 bg-sky-500/[0.06] hover:bg-sky-500/16 hover:border-sky-600';

            return (
              <button
                key={spot.id}
                type="button"
                onMouseDown={stopDrag}
                onPointerDown={stopDrag}
                onTouchStart={stopDrag}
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
                className={`absolute z-20 rounded-lg cursor-pointer transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-sky-600 group ${baseStyle}`}
              >
                {spot.indicatorStyle !== 'invisible' && (
                  <span
                    className={`absolute bottom-2 right-2 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-semibold shadow-sm transition-transform duration-150 group-hover:scale-[1.03] whitespace-nowrap ${
                      spot.kind === 'exercise'
                        ? 'bg-slate-900 text-white'
                        : 'bg-sky-600 text-white'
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
    flip: (pageIndex: number) => void;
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
  const [viewportWidth, setViewportWidth] = useState<number>(1200);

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

  // Calculate responsive page pixel dimensions preserving PDF aspect ratio
  const { pageWidth, pageHeight } = useMemo(() => {
    const safeRatio = Math.max(0.5, Math.min(1.4, aspectRatio || 0.714));
    const maxStageWidth = Math.max(280, viewportWidth - 64);
    const baseSingleWidth = isEffectiveSingle
      ? Math.min(540, maxStageWidth)
      : Math.min(480, Math.floor(maxStageWidth / 2));
    const w = Math.round(baseSingleWidth * zoom);
    const h = Math.round(w / safeRatio);
    return { pageWidth: w, pageHeight: h };
  }, [aspectRatio, viewportWidth, isEffectiveSingle, zoom]);

  // Build display page slots; for RTL reverse order + pad blank page when odd & spread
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

  // Sync external page selection (e.g. thumbnails or jump input)
  useEffect(() => {
    const api = flipBookRef.current?.pageFlip();
    if (!api) return;
    const targetIdx = displaySlots.findIndex((s) => s.pageNumber === currentPage);
    if (targetIdx >= 0 && api.getCurrentPageIndex() !== targetIdx) {
      api.turnToPage(targetIdx);
    }
  }, [currentPage, displaySlots]);

  const handleNext = () => {
    const api = flipBookRef.current?.pageFlip();
    if (!api) return;
    if (direction === 'rtl') {
      api.flipPrev();
    } else {
      api.flipNext();
    }
  };

  const handlePrev = () => {
    const api = flipBookRef.current?.pageFlip();
    if (!api) return;
    if (direction === 'rtl') {
      api.flipNext();
    } else {
      api.flipPrev();
    }
  };

  const hotspotsByPage = useMemo(() => {
    const grouped: Record<number, HotspotItem[]> = {};
    for (const spot of hotspots) {
      if (!grouped[spot.pageNumber]) grouped[spot.pageNumber] = [];
      grouped[spot.pageNumber].push(spot);
    }
    return grouped;
  }, [hotspots]);

  const flipKey = `${bookId}-${direction}-${isEffectiveSingle ? 'single' : 'spread'}-${numPages}-${pageWidth}`;

  return (
    <div
      ref={stageContainerRef}
      className="relative w-full flex flex-col items-center justify-center py-6 px-4 flipbook-stage-surface rounded-2xl border border-slate-200 min-h-[540px] overflow-x-auto"
    >
      {/* Book Container (always dir="ltr" internally so page-flip geometry never breaks) */}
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

        <div dir="ltr" className="flipbook-book-shadow flex justify-center">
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
            usePortrait={isEffectiveSingle}
            startPage={initialDisplayIndex}
            drawShadow={true}
            maxShadowOpacity={0.35}
            flippingTime={650}
            mobileScrollSupport={false}
            useMouseEvents={true}
            clickEventForward={false}
            swipeDistance={30}
            showPageCorners={true}
            disableFlipByClick={false}
            onFlip={(e) => {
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
                  hotspots={slot.pageNumber ? hotspotsByPage[slot.pageNumber] || [] : []}
                  showHotspots={showHotspots}
                  onSelectHotspot={onSelectHotspot}
                  side={side}
                />
              );
            })}
          </HTMLFlipBook>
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

      {/* Bottom Thumbnail Strip & Mobile Nav */}
      <div className="mt-5 w-full max-w-3xl flex flex-col items-center gap-3">
        <div className="flex sm:hidden items-center gap-3">
          <button
            type="button"
            onClick={handlePrev}
            className="px-4 py-2 rounded-lg bg-white border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            السابق
          </button>
          <span className="text-xs font-mono tabular-nums text-slate-600">
            {currentPage} / {numPages}
          </span>
          <button
            type="button"
            onClick={handleNext}
            className="px-4 py-2 rounded-lg bg-slate-900 text-sm font-medium text-white hover:bg-slate-800 cursor-pointer"
          >
            التالي
          </button>
        </div>

        <div className="flex items-center gap-2 overflow-x-auto max-w-full py-1 px-2">
          {Array.from({ length: numPages }, (_, i) => i + 1).map((pageNum) => {
            const count = hotspotsByPage[pageNum]?.length || 0;
            const isActive = pageNum === currentPage;
            return (
              <button
                key={pageNum}
                type="button"
                onClick={() => onPageChange(pageNum)}
                className={`relative shrink-0 px-3 py-1.5 rounded-lg text-xs font-mono tabular-nums transition-colors cursor-pointer whitespace-nowrap ${
                  isActive
                    ? 'bg-slate-900 text-white'
                    : 'bg-white text-slate-600 border border-slate-200 hover:border-slate-400 hover:text-slate-900'
                }`}
              >
                <span>ص {pageNum}</span>
                {count > 0 && (
                  <span
                    className={`mr-1.5 inline-block text-[10px] ${
                      isActive ? 'text-sky-300' : 'text-sky-600'
                    }`}
                  >
                    ({count})
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
