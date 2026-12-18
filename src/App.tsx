import { useCallback, useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import {
  ArrowLeftRight,
  Columns2,
  Eye,
  EyeOff,
  FileText,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import AdminWorkspace from './components/AdminWorkspace';
import FlipbookStage from './components/FlipbookStage';
import HotspotModal from './components/HotspotModal';
import type { BookSummary, FlipbookConfig, HotspotItem } from './types/flipbook';
import { resolvePdfFetchUrl } from './utils/mediaLinks';
import { loadPdfFromBytes, renderPdfPageToImage } from './utils/pdfEngine';
import {
  buildSampleBookConfig,
  createSampleAudioBlobUrl,
  generateSamplePdfBytes,
} from './utils/sampleBook';
import { fetchBookByIdFromSheets, fetchBooksFromSheets } from './utils/sheetsClient';

function parseRouteFromLocation(): { view: 'admin' | 'reader'; bookId: string | null } {
  const path = window.location.pathname.toLowerCase();
  const params = new URLSearchParams(window.location.search);
  if (path.startsWith('/admin') || params.get('admin') === '1') {
    return { view: 'admin', bookId: params.get('book') };
  }
  return { view: 'reader', bookId: params.get('book') };
}

export default function App() {
  const [route, setRoute] = useState(parseRouteFromLocation);
  // Bearer token stays strictly in React memory (never persisted to localStorage)
  const [adminToken, setAdminToken] = useState<string | null>(null);

  const [config, setConfig] = useState<FlipbookConfig | null>(null);
  const [publishedBooks, setPublishedBooks] = useState<BookSummary[]>([]);
  const [pdfDoc, setPdfDoc] = useState<PDFDocumentProxy | null>(null);
  const [numPages, setNumPages] = useState<number>(0);
  const [aspectRatio, setAspectRatio] = useState<number>(0.714);
  const [renderedPages, setRenderedPages] = useState<Record<number, string>>({});
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [singlePageMode, setSinglePageMode] = useState<boolean>(false);
  const [showHotspots, setShowHotspots] = useState<boolean>(true);
  const [zoom, setZoom] = useState<number>(1);
  const [activeHotspot, setActiveHotspot] = useState<HotspotItem | null>(null);
  const [loadingStatus, setLoadingStatus] = useState<string>('جارٍ تجهيز الكتاب التفاعلي...');
  const [loadError, setLoadError] = useState<string | null>(null);

  const renderingQueueRef = useRef<Set<number>>(new Set());
  const sampleAudioUrlsRef = useRef<{ warm: string; cadence: string } | null>(null);

  useEffect(() => {
    const onPopState = () => setRoute(parseRouteFromLocation());
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigate = useCallback((toPath: string) => {
    window.history.pushState({}, '', toPath);
    setRoute(parseRouteFromLocation());
  }, []);

  const loadSampleBook = useCallback(async () => {
    setLoadError(null);
    setLoadingStatus('جارٍ تحميل الكتاب التعليمي التفاعلي...');
    try {
      if (!sampleAudioUrlsRef.current) {
        sampleAudioUrlsRef.current = {
          warm: createSampleAudioBlobUrl('warm'),
          cadence: createSampleAudioBlobUrl('cadence'),
        };
      }
      const bytes = await generateSamplePdfBytes();
      const loaded = await loadPdfFromBytes(bytes);
      setRenderedPages({});
      renderingQueueRef.current.clear();
      setPdfDoc(loaded.doc);
      setNumPages(loaded.numPages);
      setAspectRatio(loaded.aspectRatio);
      setCurrentPage(1);
      setConfig(
        buildSampleBookConfig(
          sampleAudioUrlsRef.current.warm,
          sampleAudioUrlsRef.current.cadence
        )
      );
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'تعذر تجهيز الكتاب');
    } finally {
      setLoadingStatus('');
    }
  }, []);

  const loadRemoteBookFromSheets = useCallback(async (bookId: string) => {
    setLoadError(null);
    setLoadingStatus('جارٍ جلب بيانات الكتاب من Google Sheets...');
    try {
      const res = await fetchBookByIdFromSheets(bookId);
      if (!res.success || !res.book) {
        throw new Error(res.error || 'تعذر العثور على الكتاب المطلوب');
      }
      if (!res.book.pdfUrl) {
        throw new Error('لم يتم تحديد رابط PDF لهذا الكتاب في الإعدادات');
      }
      setLoadingStatus('جارٍ فتح صفحات الكتاب...');
      const pdfFetchUrl = resolvePdfFetchUrl(res.book.pdfUrl);
      const pdfResp = await fetch(pdfFetchUrl);
      if (!pdfResp.ok) {
        throw new Error('تعذر جلب ملف PDF للكتاب');
      }
      const buf = await pdfResp.arrayBuffer();
      const loaded = await loadPdfFromBytes(new Uint8Array(buf));
      setRenderedPages({});
      renderingQueueRef.current.clear();
      setPdfDoc(loaded.doc);
      setNumPages(loaded.numPages);
      setAspectRatio(loaded.aspectRatio);
      setCurrentPage(1);
      setConfig({
        ...res.book,
        pdfSourceType: 'url',
        updatedAt: res.book.updatedAt || new Date().toISOString(),
      });
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'تعذر فتح الكتاب');
    } finally {
      setLoadingStatus('');
    }
  }, []);

  // Initial load & when ?book= changes in Reader mode
  useEffect(() => {
    let active = true;

    async function bootstrap() {
      if (route.bookId) {
        await loadRemoteBookFromSheets(route.bookId);
        return;
      }

      // Check if Google Sheets is configured with published books
      try {
        const listRes = await fetchBooksFromSheets();
        if (!active) return;
        if (listRes.success && Array.isArray(listRes.books)) {
          const pub = listRes.books.filter((b) => b.published && b.pdfUrl);
          setPublishedBooks(pub);
          if (pub.length > 0 && route.view === 'reader' && !config) {
            await loadRemoteBookFromSheets(pub[0].id);
            return;
          }
        }
      } catch {
        // Fallback to sample book
      }

      if (active && !config) {
        await loadSampleBook();
      }
    }

    void bootstrap();
    return () => {
      active = false;
    };
  }, [route.bookId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Lazy render current spread pages
  useEffect(() => {
    if (!pdfDoc || numPages === 0 || route.view !== 'reader') return;

    let cancelled = false;
    const priorityOrder: number[] = [];
    for (let offset = 0; offset <= 3; offset++) {
      if (currentPage + offset <= numPages) priorityOrder.push(currentPage + offset);
      if (offset > 0 && currentPage - offset >= 1) priorityOrder.push(currentPage - offset);
    }
    for (let p = 1; p <= numPages; p++) {
      if (!priorityOrder.includes(p)) priorityOrder.push(p);
    }

    const renderMissing = async () => {
      for (const pageNum of priorityOrder) {
        if (cancelled) return;
        if (renderedPages[pageNum] || renderingQueueRef.current.has(pageNum)) continue;
        renderingQueueRef.current.add(pageNum);
        try {
          const dataUrl = await renderPdfPageToImage(pdfDoc, pageNum, 960);
          if (!cancelled) {
            setRenderedPages((prev) => ({ ...prev, [pageNum]: dataUrl }));
          }
        } catch {
          // skip
        } finally {
          renderingQueueRef.current.delete(pageNum);
        }
      }
    };

    void renderMissing();
    return () => {
      cancelled = true;
    };
  }, [pdfDoc, numPages, currentPage, route.view, renderedPages]);

  const handleActivateFromAdmin = (
    nextConfig: FlipbookConfig,
    nextPdfDoc: PDFDocumentProxy,
    nextNumPages: number,
    nextRatio: number
  ) => {
    setRenderedPages({});
    renderingQueueRef.current.clear();
    setConfig(nextConfig);
    setPdfDoc(nextPdfDoc);
    setNumPages(nextNumPages);
    setAspectRatio(nextRatio);
    setCurrentPage(1);
  };

  if (route.view === 'admin') {
    return (
      <AdminWorkspace
        adminToken={adminToken}
        onSetAdminToken={setAdminToken}
        activeConfig={config}
        activePdfDoc={pdfDoc}
        activeNumPages={numPages}
        activeRenderedPages={renderedPages}
        onActivateBook={handleActivateFromAdmin}
        onUpdateHotspots={(hotspots) =>
          setConfig((prev) =>
            prev ? { ...prev, hotspots, updatedAt: new Date().toISOString() } : prev
          )
        }
        onNavigateReader={(bookId) => {
          if (bookId && bookId !== 'sample-arabic-calligraphy-book') {
            navigate(`/read?book=${encodeURIComponent(bookId)}`);
          } else {
            navigate('/read');
          }
        }}
      />
    );
  }

  const direction = config?.direction || 'rtl';

  return (
    <div dir="rtl" className="min-h-screen flex flex-col bg-[#F8FAFC] text-slate-900">
      {/* Clean Subscriber Reader Top Bar (3 zones) */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          <span className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
            الكتاب التفاعلي
          </span>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            <a
              href="#reader-stage"
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              صفحات الكتاب
            </a>
            {publishedBooks.length > 1 &&
              publishedBooks.slice(0, 3).map((b) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => navigate(`/read?book=${encodeURIComponent(b.id)}`)}
                  className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {b.title}
                </button>
              ))}
          </nav>

          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => setShowHotspots((v) => !v)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-slate-900 rounded-xl hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {showHotspots ? (
                <EyeOff className="w-4 h-4" />
              ) : (
                <Eye className="w-4 h-4" />
              )}
              <span>{showHotspots ? 'إخفاء العلامات' : 'إظهار العلامات'}</span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 space-y-5">
        <section id="reader-stage" className="space-y-4">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div className="space-y-1">
              <h1
                className="text-2xl sm:text-3xl font-bold text-slate-900"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                {config?.title || 'الكتاب التعليمي التفاعلي'}
              </h1>
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                <span className="font-mono tabular-nums">
                  صفحة {currentPage} من {numPages || 1}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">
                  {config?.hotspots.length || 0} نقاط تفاعلية
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  {direction === 'rtl' ? 'تصفح عربي (يمين ← يسار)' : 'تصفح إنجليزي (يسار ← يمين)'}
                </span>
              </div>
            </div>

            {/* Clean Reader Display Controls only */}
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  setConfig((prev) =>
                    prev
                      ? { ...prev, direction: prev.direction === 'rtl' ? 'ltr' : 'rtl' }
                      : prev
                  )
                }
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <ArrowLeftRight className="w-3.5 h-3.5 text-sky-600" />
                <span>{direction === 'rtl' ? 'عربي (RTL)' : 'إنجليزي (LTR)'}</span>
              </button>

              <button
                type="button"
                onClick={() => setSinglePageMode((v) => !v)}
                className="hidden md:inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
              >
                {singlePageMode ? (
                  <FileText className="w-3.5 h-3.5 text-sky-600" />
                ) : (
                  <Columns2 className="w-3.5 h-3.5 text-sky-600" />
                )}
                <span>{singlePageMode ? 'صفحة واحدة' : 'صفحتان'}</span>
              </button>

              <div className="hidden sm:inline-flex items-center rounded-xl bg-white border border-slate-200 overflow-hidden">
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.max(0.75, Number((z - 0.1).toFixed(2))))}
                  aria-label="تصغير"
                  className="px-2.5 py-2 text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  <ZoomOut className="w-3.5 h-3.5" />
                </button>
                <span className="px-2 text-xs font-mono tabular-nums text-slate-700">
                  {Math.round(zoom * 100)}%
                </span>
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.min(1.35, Number((z + 0.1).toFixed(2))))}
                  aria-label="تكبير"
                  className="px-2.5 py-2 text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  <ZoomIn className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>

          {loadError && (
            <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700 flex items-center justify-between gap-4">
              <span>{loadError}</span>
              <button
                type="button"
                onClick={() => void loadSampleBook()}
                className="text-xs font-semibold underline shrink-0 cursor-pointer"
              >
                عرض الكتاب التجريبي
              </button>
            </div>
          )}

          {loadingStatus || !pdfDoc || !config ? (
            <div className="h-[540px] rounded-2xl border border-slate-200 bg-white flex flex-col items-center justify-center gap-3 text-slate-500">
              <div className="w-8 h-8 rounded-full border-2 border-slate-200 border-t-sky-600 animate-spin" />
              <span className="text-sm font-medium">{loadingStatus || 'جارٍ التحميل...'}</span>
            </div>
          ) : (
            <FlipbookStage
              bookId={config.id}
              numPages={numPages}
              aspectRatio={aspectRatio}
              renderedPages={renderedPages}
              hotspots={config.hotspots}
              direction={direction}
              singlePageMode={singlePageMode}
              zoom={zoom}
              showHotspots={showHotspots}
              currentPage={currentPage}
              onPageChange={setCurrentPage}
              onSelectHotspot={setActiveHotspot}
            />
          )}
        </section>
      </main>

      <footer className="border-t border-slate-200 bg-white mt-8">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-500">
          <span>انقر على أي منطقة تفاعلية داخل صفحات الكتاب لعرض الشرح والوسائط</span>
          <button
            type="button"
            onClick={() => navigate('/admin')}
            className="text-slate-600 hover:text-slate-900 font-medium cursor-pointer"
          >
            إعدادات المشرف (/admin)
          </button>
        </div>
      </footer>

      <HotspotModal
        key={activeHotspot?.id || 'closed'}
        hotspot={activeHotspot}
        onClose={() => setActiveHotspot(null)}
      />
    </div>
  );
}
