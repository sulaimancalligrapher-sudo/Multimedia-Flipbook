import { useCallback, useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import {
  ArrowLeftRight,
  BookOpen,
  Columns2,
  Download,
  Eye,
  EyeOff,
  FileText,
  Pencil,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import FlipbookStage from './components/FlipbookStage';
import HotspotEditor from './components/HotspotEditor';
import HotspotModal from './components/HotspotModal';
import LoadPdfModal from './components/LoadPdfModal';
import type { FlipbookConfig, HotspotItem } from './types/flipbook';
import { resolvePdfFetchUrl } from './utils/mediaLinks';
import { loadPdfFromBytes, renderPdfPageToImage } from './utils/pdfEngine';
import {
  buildSampleBookConfig,
  createSampleAudioBlobUrl,
  generateSamplePdfBytes,
} from './utils/sampleBook';

const STORAGE_KEY = 'multimedia_flipbook_config_v1';

export default function App() {
  const [mode, setMode] = useState<'reader' | 'editor'>('reader');
  const [config, setConfig] = useState<FlipbookConfig | null>(null);
  const [pdfDoc, setPdfDoc] = useState<PDFDocumentProxy | null>(null);
  const [numPages, setNumPages] = useState<number>(0);
  const [aspectRatio, setAspectRatio] = useState<number>(0.714);
  const [renderedPages, setRenderedPages] = useState<Record<number, string>>({});
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [singlePageMode, setSinglePageMode] = useState<boolean>(false);
  const [showHotspots, setShowHotspots] = useState<boolean>(true);
  const [zoom, setZoom] = useState<number>(1);
  const [activeHotspot, setActiveHotspot] = useState<HotspotItem | null>(null);
  const [isLoadModalOpen, setIsLoadModalOpen] = useState<boolean>(false);
  const [loadingStatus, setLoadingStatus] = useState<string>('جارٍ تجهيز الكتاب التفاعلي...');
  const [loadError, setLoadError] = useState<string | null>(null);

  const renderingQueueRef = useRef<Set<number>>(new Set());
  const sampleAudioUrlsRef = useRef<{ warm: string; cadence: string } | null>(null);

  const initSampleBook = useCallback(async (preserveSavedHotspots = false) => {
    setLoadError(null);
    setLoadingStatus('جارٍ إنشاء نموذج الكتاب التعليمي (PDF)...');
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

      const defaultSample = buildSampleBookConfig(
        sampleAudioUrlsRef.current.warm,
        sampleAudioUrlsRef.current.cadence
      );

      if (preserveSavedHotspots) {
        try {
          const savedRaw = localStorage.getItem(STORAGE_KEY);
          if (savedRaw) {
            const parsed = JSON.parse(savedRaw) as FlipbookConfig;
            if (parsed.id === defaultSample.id && Array.isArray(parsed.hotspots)) {
              setConfig({ ...defaultSample, ...parsed, hotspots: parsed.hotspots });
              return;
            }
          }
        } catch {
          // ignore malformed storage
        }
      }
      setConfig(defaultSample);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'تعذر تجهيز الكتاب التجريبي');
    } finally {
      setLoadingStatus('');
    }
  }, []);

  useEffect(() => {
    initSampleBook(true);
  }, [initSampleBook]);

  // Persist config changes locally
  useEffect(() => {
    if (!config) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
    } catch {
      // ignore quota errors
    }
  }, [config]);

  // Lazy render current page + nearby pages for smooth flipping
  useEffect(() => {
    if (!pdfDoc || numPages === 0) return;

    let cancelled = false;
    const priorityOrder: number[] = [];
    const windowRadius = mode === 'editor' ? 2 : 3;

    for (let offset = 0; offset <= windowRadius; offset++) {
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
          // skip failed page
        } finally {
          renderingQueueRef.current.delete(pageNum);
        }
      }
    };

    renderMissing();
    return () => {
      cancelled = true;
    };
  }, [pdfDoc, numPages, currentPage, mode, renderedPages]);

  const handleLoadPdfFile = async (file: File) => {
    setLoadError(null);
    setLoadingStatus(`جارٍ قراءة "${file.name}"...`);
    try {
      const buffer = await file.arrayBuffer();
      const loaded = await loadPdfFromBytes(new Uint8Array(buffer));
      setRenderedPages({});
      renderingQueueRef.current.clear();
      setPdfDoc(loaded.doc);
      setNumPages(loaded.numPages);
      setAspectRatio(loaded.aspectRatio);
      setCurrentPage(1);
      setConfig({
        id: `local-${file.name}-${file.size}`,
        title: file.name.replace(/\.pdf$/i, ''),
        subtitle: 'كتاب PDF مرفوع محلياً',
        direction: config?.direction || 'rtl',
        pdfSourceType: 'local',
        pdfFileName: file.name,
        hotspots: [],
        updatedAt: new Date().toISOString(),
      });
    } finally {
      setLoadingStatus('');
    }
  };

  const handleLoadPdfUrl = async (rawUrl: string) => {
    setLoadError(null);
    setLoadingStatus('جارٍ جلب ملف PDF عبر الوسيط...');
    try {
      const fetchUrl = resolvePdfFetchUrl(rawUrl);
      const res = await fetch(fetchUrl);
      if (!res.ok) {
        let msg = `فشل التحميل (${res.status})`;
        try {
          const body = await res.json();
          if (body?.error) msg = body.error;
        } catch {
          // ignore
        }
        throw new Error(msg);
      }
      const buffer = await res.arrayBuffer();
      const loaded = await loadPdfFromBytes(new Uint8Array(buffer));
      setRenderedPages({});
      renderingQueueRef.current.clear();
      setPdfDoc(loaded.doc);
      setNumPages(loaded.numPages);
      setAspectRatio(loaded.aspectRatio);
      setCurrentPage(1);
      setConfig({
        id: `url-${btoa(unescape(encodeURIComponent(rawUrl))).slice(0, 16)}`,
        title: 'كتاب PDF خارجي',
        subtitle: 'محمّل من رابط مباشر / Google Drive',
        direction: config?.direction || 'rtl',
        pdfSourceType: 'url',
        pdfUrl: rawUrl,
        hotspots: [],
        updatedAt: new Date().toISOString(),
      });
    } finally {
      setLoadingStatus('');
    }
  };

  const handleImportJson = async (file: File) => {
    const text = await file.text();
    const parsed = JSON.parse(text) as FlipbookConfig;
    if (!parsed || !Array.isArray(parsed.hotspots)) {
      throw new Error('صيغة ملف JSON لا تطابق إعدادات الكتاب التفاعلي');
    }
    setConfig((prev) => ({
      ...(prev || parsed),
      ...parsed,
      hotspots: parsed.hotspots,
      updatedAt: new Date().toISOString(),
    }));
  };

  const handleExportJson = () => {
    if (!config) return;
    const blob = new Blob([JSON.stringify(config, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${config.id || 'flipbook-config'}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleAddHotspot = (spot: HotspotItem) => {
    setConfig((prev) =>
      prev
        ? {
            ...prev,
            hotspots: [...prev.hotspots, spot],
            updatedAt: new Date().toISOString(),
          }
        : prev
    );
  };

  const handleUpdateHotspot = (updated: HotspotItem) => {
    setConfig((prev) =>
      prev
        ? {
            ...prev,
            hotspots: prev.hotspots.map((h) => (h.id === updated.id ? updated : h)),
            updatedAt: new Date().toISOString(),
          }
        : prev
    );
  };

  const handleDeleteHotspot = (id: string) => {
    setConfig((prev) =>
      prev
        ? {
            ...prev,
            hotspots: prev.hotspots.filter((h) => h.id !== id),
            updatedAt: new Date().toISOString(),
          }
        : prev
    );
  };

  const toggleDirection = () => {
    setConfig((prev) =>
      prev
        ? {
            ...prev,
            direction: prev.direction === 'rtl' ? 'ltr' : 'rtl',
            updatedAt: new Date().toISOString(),
          }
        : prev
    );
  };

  const direction = config?.direction || 'rtl';

  return (
    <div dir="rtl" className="min-h-screen flex flex-col bg-[#F8FAFC] text-slate-900">
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="#flipbook-stage"
            className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            المكتبة التفاعلية
          </a>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            <a
              href="#flipbook-stage"
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              الكتاب التفاعلي
            </a>
            <a
              href="#how-it-works"
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              كيف يعمل
            </a>
            <a
              href="#media-links"
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              تجهيز الروابط
            </a>
            <a
              href="#spoke-integration"
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              الربط مع المنصة
            </a>
          </nav>

          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => setIsLoadModalOpen(true)}
              className="px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-slate-900 rounded-xl hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              فتح ملف PDF
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 space-y-8">
        {/* Book Title + Quiet Unboxed Metadata */}
        <section id="flipbook-stage" className="space-y-4">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div className="space-y-1">
              <h1
                className="text-2xl sm:text-3xl font-bold text-slate-900"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                {config?.title || 'أصول الخط العربي التفاعلي'}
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
                  {direction === 'rtl'
                    ? 'اتجاه الفتح: عربي (يمين ← يسار)'
                    : 'اتجاه الفتح: إنجليزي (يسار ← يمين)'}
                </span>
              </div>
            </div>

            {/* Workspace Toolbar */}
            <div className="flex flex-wrap items-center gap-2">
              {/* Segmented Reader / Editor Switch */}
              <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-xl">
                <button
                  type="button"
                  onClick={() => setMode('reader')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    mode === 'reader'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <BookOpen className="w-3.5 h-3.5" />
                  <span>وضع القارئ</span>
                </button>
                <button
                  type="button"
                  onClick={() => setMode('editor')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    mode === 'editor'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Pencil className="w-3.5 h-3.5" />
                  <span>وضع المحرر</span>
                </button>
              </div>

              {/* Reading Direction Toggle */}
              <button
                type="button"
                onClick={toggleDirection}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <ArrowLeftRight className="w-3.5 h-3.5 text-sky-600" />
                <span>{direction === 'rtl' ? 'عربي (RTL)' : 'إنجليزي (LTR)'}</span>
              </button>

              {mode === 'reader' && (
                <>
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

                  <button
                    type="button"
                    onClick={() => setShowHotspots((v) => !v)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {showHotspots ? (
                      <Eye className="w-3.5 h-3.5 text-sky-600" />
                    ) : (
                      <EyeOff className="w-3.5 h-3.5 text-slate-400" />
                    )}
                    <span>{showHotspots ? 'إخفاء النقاط' : 'إظهار النقاط'}</span>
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
                </>
              )}

              <button
                type="button"
                onClick={handleExportJson}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-sky-600 text-white text-xs font-semibold hover:bg-sky-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>تصدير JSON</span>
              </button>
            </div>
          </div>

          {loadError && (
            <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">
              {loadError}
            </div>
          )}

          {loadingStatus || !pdfDoc || !config ? (
            <div className="h-[520px] rounded-2xl border border-slate-200 bg-white flex flex-col items-center justify-center gap-3 text-slate-500">
              <div className="w-8 h-8 rounded-full border-2 border-slate-200 border-t-sky-600 animate-spin" />
              <span className="text-sm font-medium">{loadingStatus || 'جارٍ التحميل...'}</span>
            </div>
          ) : mode === 'reader' ? (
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
          ) : (
            <HotspotEditor
              numPages={numPages}
              currentPage={currentPage}
              renderedPages={renderedPages}
              hotspots={config.hotspots}
              onPageChange={setCurrentPage}
              onAddHotspot={handleAddHotspot}
              onUpdateHotspot={handleUpdateHotspot}
              onDeleteHotspot={handleDeleteHotspot}
              onPreviewHotspot={setActiveHotspot}
            />
          )}
        </section>

        {/* Step-by-step Workflow & Integration Guide */}
        <section
          id="how-it-works"
          className="pt-4 border-t border-slate-200 grid grid-cols-1 md:grid-cols-3 gap-6"
        >
          <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-2">
            <h2 className="text-base font-bold text-slate-900">01. ارفع كتابك الجاهز (PDF)</h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              من زر "فتح ملف PDF" يمكنك تجربة أي ملف من جهازك أو عبر رابط Google Drive، والتحكم في فتح الكتاب يميناً للعربية أو يساراً للإنجليزية.
            </p>
          </div>

          <div
            id="media-links"
            className="bg-white rounded-2xl border border-slate-200 p-6 space-y-2"
          >
            <h2 className="text-base font-bold text-slate-900">02. ارسم النقاط وألصق الروابط</h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              انتقل إلى "وضع المحرر"، اسحب بالماوس فوق أي صورة لتحديدها، ثم أضف روابط صور الشرح أو الصوت من Google Drive أو الفيديو من YouTube.
            </p>
          </div>

          <div
            id="spoke-integration"
            className="bg-white rounded-2xl border border-slate-200 p-6 space-y-2"
          >
            <h2 className="text-base font-bold text-slate-900">03. صدّر JSON واربطه بـ spoke-2</h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              احفظ إعدادات الصفحات بملف JSON واحد خفيف، وعند الضم داخل منصتك spoke-2 ستنتقل أزرار التمارين مباشرة إلى شاشات التطبيق للمشتركين فقط.
            </p>
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-200 bg-white mt-8">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-5 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-500">
          <span>المكتبة التفاعلية — نموذج تفاعلي لتحويل ملفات PDF إلى كتب وسائط متعددة</span>
          <button
            type="button"
            onClick={() => initSampleBook(false)}
            className="text-sky-700 hover:text-sky-900 font-medium cursor-pointer"
          >
            إعادة ضبط النموذج التجريبي
          </button>
        </div>
      </footer>

      <HotspotModal
        key={activeHotspot?.id || 'closed'}
        hotspot={activeHotspot}
        onClose={() => setActiveHotspot(null)}
      />

      <LoadPdfModal
        isOpen={isLoadModalOpen}
        onClose={() => setIsLoadModalOpen(false)}
        onLoadFile={handleLoadPdfFile}
        onLoadUrl={handleLoadPdfUrl}
        onImportJson={handleImportJson}
        onResetSample={() => initSampleBook(false)}
      />
    </div>
  );
}
