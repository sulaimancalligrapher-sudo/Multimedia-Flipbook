import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import {
  ArrowRight,
  BookOpen,
  Columns2,
  FileText,
  ListOrdered,
  LogOut,
  Maximize2,
  Minimize2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import AdminWorkspace from './components/AdminWorkspace';
import FlipbookStage from './components/FlipbookStage';
import HotspotModal from './components/HotspotModal';
import ResilientImage from './components/ResilientImage';
import SocialFooter from './components/SocialFooter';
import SubscriberLoginView, {
  NoAssignedBookView,
} from './components/SubscriberLoginView';
import type {
  BookSummary,
  FlipbookConfig,
  HotspotItem,
  SiteSettings,
  SubscriberProfile,
} from './types/flipbook';
import { resolvePdfFetchUrl } from './utils/mediaLinks';
import { loadPdfFromBytes, renderPdfPageToImage } from './utils/pdfEngine';
import {
  buildSampleBookConfig,
  createSampleAudioBlobUrl,
  generateSamplePdfBytes,
} from './utils/sampleBook';
import {
  fetchBookByIdFromSheets,
  fetchSettingsFromSheets,
  fetchSubscriberSession,
  loginSubscriber,
} from './utils/sheetsClient';

const DEFAULT_SITE_SETTINGS: SiteSettings = {
  siteTitle: 'الكتاب التفاعلي',
  logoUrl: '',
  defaultShowHotspots: true,
  defaultDirection: 'rtl',
  socialLinks: [],
};

const DEFAULT_SPOKE_APP_URL = 'https://spoke-2.vercel.app';
const DEFAULT_SPOKE_LOGIN_URL = `${DEFAULT_SPOKE_APP_URL}/?share=access&openExternalBrowser=1`;

function parseRouteFromLocation(): {
  view: 'subscriber' | 'reader' | 'admin';
  bookId: string | null;
} {
  const path = window.location.pathname.toLowerCase();
  const params = new URLSearchParams(window.location.search);
  const bookParam = params.get('book');

  if (path.startsWith('/admin') || params.get('admin') === '1') {
    return { view: 'admin', bookId: bookParam };
  }
  if (path.startsWith('/read') || bookParam) {
    return { view: 'reader', bookId: bookParam };
  }
  return { view: 'subscriber', bookId: null };
}

function readSpokeLaunchCredentials(): { studentId: string; studentName: string } | null {
  try {
    const params = new URLSearchParams(window.location.search);
    const studentId = (
      params.get('student_id') ||
      params.get('subscriber_id') ||
      params.get('sheet_number') ||
      params.get('sheetNumber') ||
      params.get('id') ||
      ''
    ).trim();
    const studentName = (
      params.get('student_name') ||
      params.get('subscriber_name') ||
      params.get('username') ||
      params.get('name') ||
      params.get('student') ||
      ''
    ).trim();
    if (!studentId || !studentName) return null;
    return { studentId, studentName };
  } catch {
    return null;
  }
}

function stripCredentialQueryParams() {
  try {
    const url = new URL(window.location.href);
    [
      'student_id',
      'student_name',
      'subscriber_id',
      'subscriber_name',
      'username',
      'name',
      'student',
      'sheet_number',
      'sheetNumber',
      'id',
    ].forEach((k) => url.searchParams.delete(k));
    window.history.replaceState({}, document.title, url.pathname + url.search + url.hash);
  } catch {
    // ignore
  }
}

export default function App() {
  const [route, setRoute] = useState(parseRouteFromLocation);
  // Both admin and subscriber Bearer tokens stay strictly in React memory (never localStorage)
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [subscriberToken, setSubscriberToken] = useState<string | null>(null);
  const [subscriber, setSubscriber] = useState<SubscriberProfile | null>(null);
  const [assignedBook, setAssignedBook] = useState<BookSummary | null>(null);
  const [subscriberChecked, setSubscriberChecked] = useState<boolean>(false);
  const [subscriberAutoChecking, setSubscriberAutoChecking] = useState<boolean>(false);
  const [subscriberError, setSubscriberError] = useState<string | null>(null);
  const [spokeLoginUrl, setSpokeLoginUrl] = useState<string>(DEFAULT_SPOKE_LOGIN_URL);
  const [spokeReturnUrl, setSpokeReturnUrl] = useState<string>(DEFAULT_SPOKE_APP_URL);

  const [siteSettings, setSiteSettings] = useState<SiteSettings>(DEFAULT_SITE_SETTINGS);
  const [config, setConfig] = useState<FlipbookConfig | null>(null);
  const [pdfDoc, setPdfDoc] = useState<PDFDocumentProxy | null>(null);
  const [numPages, setNumPages] = useState<number>(0);
  const [aspectRatio, setAspectRatio] = useState<number>(0.714);
  const [renderedPages, setRenderedPages] = useState<Record<number, string>>({});
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [singlePageMode, setSinglePageMode] = useState<boolean>(false);
  const [zoom, setZoom] = useState<number>(1);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [indexOpen, setIndexOpen] = useState<boolean>(false);
  const [activeHotspot, setActiveHotspot] = useState<HotspotItem | null>(null);
  const [loadingStatus, setLoadingStatus] = useState<string>('');
  const [loadError, setLoadError] = useState<string | null>(null);

  const renderingQueueRef = useRef<Set<number>>(new Set());
  const sampleAudioUrlsRef = useRef<{ warm: string; cadence: string } | null>(null);
  const indexPopoverRef = useRef<HTMLDivElement | null>(null);
  const launchCredsHandledRef = useRef<boolean>(false);
  const settingsLoadedRef = useRef<boolean>(false);

  useEffect(() => {
    const onPopState = () => setRoute(parseRouteFromLocation());
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // Close page index popover on outside click or Escape
  useEffect(() => {
    if (!indexOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (indexPopoverRef.current && !indexPopoverRef.current.contains(e.target as Node)) {
        setIndexOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIndexOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [indexOpen]);

  // Sync fullscreen state when user exits via ESC or browser controls
  useEffect(() => {
    const onFullscreenChange = () => {
      if (!document.fullscreenElement) {
        setIsFullscreen((prev) => (prev ? false : prev));
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isFullscreen && !document.fullscreenElement) {
        setIsFullscreen(false);
      }
    };
    document.addEventListener('fullscreenchange', onFullscreenChange);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('fullscreenchange', onFullscreenChange);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isFullscreen]);

  const toggleFullscreen = useCallback(async () => {
    if (!isFullscreen) {
      setIsFullscreen(true);
      try {
        if (document.documentElement.requestFullscreen) {
          await document.documentElement.requestFullscreen();
        }
      } catch {
        // Fallback CSS full-viewport mode remains active (e.g. iPhone Safari)
      }
    } else {
      setIsFullscreen(false);
      try {
        if (document.fullscreenElement && document.exitFullscreen) {
          await document.exitFullscreen();
        }
      } catch {
        // ignore
      }
    }
  }, [isFullscreen]);

  const navigate = useCallback((toPath: string) => {
    setIndexOpen(false);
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
    setLoadingStatus('جارٍ جلب بيانات الكتاب...');
    try {
      const res = await fetchBookByIdFromSheets(bookId);
      if (res.settings) {
        setSiteSettings(res.settings);
      }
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

  const handleSubscriberLogin = useCallback(
    async (studentName: string, studentId: string) => {
      setSubscriberError(null);
      const res = await loginSubscriber(studentName, studentId);
      if (res.spokeLoginUrl) setSpokeLoginUrl(res.spokeLoginUrl);
      if (res.spokeReturnUrl) setSpokeReturnUrl(res.spokeReturnUrl);

      if (!res.success || !res.token || !res.subscriber) {
        setSubscriberError(res.error || 'تعذر التحقق من بيانات المشترك.');
        return;
      }

      setSubscriberToken(res.token);
      setSubscriber(res.subscriber);
      setAssignedBook(res.assignedBook || null);
      setSubscriberChecked(true);

      if (res.assignedBook?.id) {
        await loadRemoteBookFromSheets(res.assignedBook.id);
      }
    },
    [loadRemoteBookFromSheets]
  );

  const handleSubscriberLogout = useCallback(() => {
    setSubscriberToken(null);
    setSubscriber(null);
    setAssignedBook(null);
    setSubscriberError(null);
    setConfig(null);
    setPdfDoc(null);
    setNumPages(0);
    setRenderedPages({});
    setIsFullscreen(false);
    setSpokeReturnUrl(DEFAULT_SPOKE_APP_URL);
    navigate('/');
  }, [navigate]);

  // Initial load & auto-login if launched from spoke-2 button with ?student_id=...&student_name=...
  useEffect(() => {
    let active = true;

    async function syncForRoute() {
      // Load public display settings once for logo/title/social footer
      if (!settingsLoadedRef.current) {
        settingsLoadedRef.current = true;
        try {
          const settingsRes = await fetchSettingsFromSheets();
          if (active && settingsRes.success && settingsRes.settings) {
            setSiteSettings(settingsRes.settings);
          }
        } catch {
          // ignore
        }
      }

      if (route.view === 'admin') {
        return;
      }

      // Check for auto-login launch credentials from spoke-2 (and strip immediately from address bar)
      if (!launchCredsHandledRef.current) {
        const creds = readSpokeLaunchCredentials();
        if (creds) {
          launchCredsHandledRef.current = true;
          stripCredentialQueryParams();
          setSubscriberAutoChecking(true);
          try {
            await handleSubscriberLogin(creds.studentName, creds.studentId);
          } finally {
            if (active) {
              setSubscriberAutoChecking(false);
              setSubscriberChecked(true);
            }
          }
          return;
        }
      }

      // Direct preview for sample book (or explicit /read?book=... when admin is logged in)
      if (route.view === 'reader' && route.bookId === 'sample-arabic-calligraphy-book') {
        await loadSampleBook();
        return;
      }

      if (route.view === 'reader' && route.bookId && adminToken) {
        await loadRemoteBookFromSheets(route.bookId);
        return;
      }

      // Check subscriber session metadata / spoke-2 login URLs
      if (!subscriberToken) {
        try {
          const info = await fetchSubscriberSession(null);
          if (active) {
            if (info.spokeLoginUrl) setSpokeLoginUrl(info.spokeLoginUrl);
            if (info.spokeReturnUrl) setSpokeReturnUrl(info.spokeReturnUrl);
            setSubscriberChecked(true);
          }
        } catch {
          if (active) setSubscriberChecked(true);
        }
        return;
      }

      // Subscriber already logged in: ensure their assigned book is loaded
      if (assignedBook?.id && config?.id !== assignedBook.id) {
        await loadRemoteBookFromSheets(assignedBook.id);
      }
      if (active) setSubscriberChecked(true);
    }

    void syncForRoute();
    return () => {
      active = false;
    };
  }, [
    route.view,
    route.bookId,
    adminToken,
    subscriberToken,
    assignedBook?.id,
    config?.id,
    handleSubscriberLogin,
    loadRemoteBookFromSheets,
    loadSampleBook,
  ]);

  // Lazy render current spread pages when in reader view
  const showingBookReader =
    (route.view === 'reader' &&
      (route.bookId === 'sample-arabic-calligraphy-book' || Boolean(adminToken))) ||
    Boolean(subscriber && assignedBook);

  useEffect(() => {
    if (!pdfDoc || numPages === 0 || !showingBookReader) return;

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
  }, [pdfDoc, numPages, currentPage, showingBookReader, renderedPages]);

  const hotspotCountsByPage = useMemo(() => {
    const map: Record<number, number> = {};
    for (const spot of config?.hotspots || []) {
      map[spot.pageNumber] = (map[spot.pageNumber] || 0) + 1;
    }
    return map;
  }, [config?.hotspots]);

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

  // Admin panel route
  if (route.view === 'admin') {
    return (
      <AdminWorkspace
        adminToken={adminToken}
        onSetAdminToken={setAdminToken}
        activeConfig={config}
        activePdfDoc={pdfDoc}
        activeNumPages={numPages}
        activeRenderedPages={renderedPages}
        siteSettings={siteSettings}
        onSiteSettingsChange={setSiteSettings}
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
            navigate('/read?book=sample-arabic-calligraphy-book');
          }
        }}
        onNavigateLibrary={() => navigate('/')}
      />
    );
  }

  // Direct Subscriber Gate (No public library shelf — 1 subscriber = 1 program = 1 book)
  if (!showingBookReader) {
    if (subscriber && !assignedBook) {
      return (
        <NoAssignedBookView
          subscriber={subscriber}
          siteSettings={siteSettings}
          spokeReturnUrl={spokeReturnUrl}
          onLogout={handleSubscriberLogout}
        />
      );
    }

    return (
      <SubscriberLoginView
        siteSettings={siteSettings}
        spokeLoginUrl={spokeLoginUrl}
        loading={!subscriberChecked && !subscriberAutoChecking}
        autoChecking={subscriberAutoChecking}
        initialError={subscriberError}
        onLogin={handleSubscriberLogin}
      />
    );
  }

  const direction = config?.direction || siteSettings.defaultDirection || 'rtl';

  return (
    <div
      dir="rtl"
      className={
        isFullscreen
          ? 'fixed inset-0 z-40 flex flex-col bg-[#eef2f6] text-slate-900 overflow-hidden'
          : 'min-h-screen flex flex-col bg-[#F8FAFC] text-slate-900'
      }
    >
      {/* Fullscreen Floating Minimal Controls */}
      {isFullscreen && (
        <div className="shrink-0 z-40 flex items-center justify-between px-3 h-11 bg-white/95 border-b border-slate-200/80">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-xs font-bold text-slate-900 truncate">
              {config?.title || 'الكتاب التفاعلي'}
            </span>
            {numPages > 0 && (
              <span className="text-[11px] font-mono tabular-nums text-slate-500 shrink-0">
                {currentPage}/{numPages}
              </span>
            )}
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <div className="inline-flex items-center rounded-lg bg-slate-50 border border-slate-200 overflow-hidden">
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(0.75, Number((z - 0.1).toFixed(2))))}
                aria-label="تصغير"
                className="px-2 py-1 text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(1.4, Number((z + 0.1).toFixed(2))))}
                aria-label="تكبير"
                className="px-2 py-1 text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
            </div>
            <button
              type="button"
              onClick={() => void toggleFullscreen()}
              aria-label="الخروج من ملء الشاشة"
              title="الخروج من ملء الشاشة"
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 cursor-pointer"
            >
              <Minimize2 className="w-3.5 h-3.5" />
              <span>إنهاء</span>
            </button>
          </div>
        </div>
      )}

      {/* Clean Subscriber Reader Top Bar */}
      {!isFullscreen && (
        <header className="sticky top-0 z-40 bg-white/95 backdrop-blur border-b border-slate-200">
          <div className="max-w-7xl mx-auto px-2.5 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-2 sm:gap-4">
            {/* Right Zone: Return to spoke-2 account + Logo + Book Title */}
            <div className="flex items-center gap-2 sm:gap-3 min-w-0">
              {subscriber ? (
                <a
                  href={spokeReturnUrl}
                  title="العودة إلى صفحتي في spoke-2"
                  className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-xl border border-slate-200 bg-white text-slate-700 hover:text-slate-900 hover:bg-slate-50 text-xs font-semibold transition-colors shrink-0 whitespace-nowrap"
                >
                  <ArrowRight className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">العودة إلى صفحتي</span>
                </a>
              ) : (
                <button
                  type="button"
                  onClick={() => navigate(adminToken ? '/admin' : '/')}
                  title={adminToken ? 'العودة إلى لوحة الإدارة' : 'تسجيل الدخول'}
                  aria-label="العودة"
                  className="inline-flex items-center justify-center w-9 h-9 rounded-xl border border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-slate-50 transition-colors shrink-0 cursor-pointer"
                >
                  <ArrowRight className="w-4 h-4" />
                </button>
              )}

              {siteSettings.logoUrl ? (
                <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl border border-slate-200 bg-white overflow-hidden shrink-0 flex items-center justify-center p-0.5">
                  <ResilientImage
                    src={siteSettings.logoUrl}
                    alt={siteSettings.siteTitle || 'الشعار'}
                    compactFallback
                    className="w-full h-full object-contain"
                  />
                </div>
              ) : (
                <div className="hidden sm:flex w-9 h-9 rounded-xl bg-slate-100 text-slate-700 items-center justify-center shrink-0">
                  <BookOpen className="w-4 h-4" />
                </div>
              )}

              <div className="min-w-0">
                <h1
                  className="text-sm sm:text-lg font-bold tracking-tight text-slate-900 truncate"
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  {config?.title || 'الكتاب التفاعلي'}
                </h1>
                {subscriber && (
                  <p className="hidden md:block text-[11px] text-slate-500 truncate -mt-0.5">
                    {subscriber.name}
                  </p>
                )}
              </div>
            </div>

            {/* Left Zone: Index Popover + Spread/Single + Zoom + Fullscreen + Logout */}
            <div className="flex items-center gap-1 sm:gap-2 shrink-0">
              {/* Page Index Popover Button (Icon + Page Count only) */}
              <div ref={indexPopoverRef} className="relative">
                <button
                  type="button"
                  disabled={numPages === 0}
                  onClick={() => setIndexOpen((o) => !o)}
                  aria-label="فهرس الصفحات"
                  title="فهرس الصفحات"
                  className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <ListOrdered className="w-4 h-4" />
                  <span className="font-mono tabular-nums text-xs">
                    {numPages > 0 ? `${currentPage}/${numPages}` : '1/1'}
                  </span>
                </button>

                {indexOpen && numPages > 0 && (
                  <div className="absolute left-0 mt-2 w-64 sm:w-72 max-h-80 overflow-y-auto rounded-2xl bg-white border border-slate-200 shadow-xl p-3 z-50 space-y-2.5">
                    <div className="flex items-center justify-between text-xs font-semibold text-slate-700 border-b border-slate-100 pb-2">
                      <span>فهرس الصفحات</span>
                      <span className="font-mono text-slate-500">{numPages} صفحة</span>
                    </div>
                    <div className="grid grid-cols-5 gap-1.5">
                      {Array.from({ length: numPages }, (_, idx) => idx + 1).map((pageNum) => {
                        const isCurrent = pageNum === currentPage;
                        const spotCount = hotspotCountsByPage[pageNum] || 0;
                        return (
                          <button
                            key={pageNum}
                            type="button"
                            onClick={() => {
                              setCurrentPage(pageNum);
                              setIndexOpen(false);
                            }}
                            className={`relative py-2 rounded-lg text-xs font-mono tabular-nums font-semibold transition-colors cursor-pointer ${
                              isCurrent
                                ? 'bg-sky-600 text-white'
                                : 'bg-slate-50 text-slate-700 hover:bg-slate-200/80 border border-slate-200/80'
                            }`}
                          >
                            {pageNum}
                            {spotCount > 0 && (
                              <span
                                title={`${spotCount} تفاعل`}
                                className={`absolute top-1 left-1 w-1.5 h-1.5 rounded-full ${
                                  isCurrent ? 'bg-white' : 'bg-sky-500'
                                }`}
                              />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              {/* Single / Two-page toggle (desktop/landscape screens >= md) */}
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

              {/* Zoom Controls */}
              <div className="inline-flex items-center rounded-xl bg-white border border-slate-200 overflow-hidden">
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.max(0.75, Number((z - 0.1).toFixed(2))))}
                  aria-label="تصغير"
                  className="px-2 sm:px-2.5 py-1.5 sm:py-2 text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  <ZoomOut className="w-3.5 h-3.5" />
                </button>
                <span className="hidden sm:inline px-1.5 text-xs font-mono tabular-nums text-slate-700">
                  {Math.round(zoom * 100)}%
                </span>
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.min(1.4, Number((z + 0.1).toFixed(2))))}
                  aria-label="تكبير"
                  className="px-2 sm:px-2.5 py-1.5 sm:py-2 text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  <ZoomIn className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Fullscreen Reader Button */}
              <button
                type="button"
                onClick={() => void toggleFullscreen()}
                aria-label="ملء الشاشة"
                title="ملء الشاشة"
                className="inline-flex items-center justify-center w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 hover:text-sky-700 shrink-0 cursor-pointer"
              >
                <Maximize2 className="w-4 h-4" />
              </button>

              {/* Subscriber Logout Button */}
              {subscriber && (
                <button
                  type="button"
                  onClick={handleSubscriberLogout}
                  aria-label="تسجيل خروج"
                  title="تسجيل خروج"
                  className="inline-flex items-center justify-center w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-white border border-slate-200 text-slate-600 hover:bg-red-50 hover:text-red-600 hover:border-red-200 shrink-0 cursor-pointer"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>
        </header>
      )}

      {/* Main Book Stage */}
      <main
        className={
          isFullscreen
            ? 'flex-1 w-full min-h-0 flex flex-col overflow-auto'
            : 'flex-1 w-full max-w-7xl mx-auto px-1 sm:px-3 md:px-6 py-2 sm:py-4'
        }
      >
        <section
          id="reader-stage"
          className={isFullscreen ? 'flex-1 flex flex-col min-h-0' : 'space-y-3'}
        >
          {loadError && !isFullscreen && (
            <div className="mx-1 sm:mx-0 p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700 flex items-center justify-between gap-4">
              <span>{loadError}</span>
              {subscriber && (
                <a
                  href={spokeReturnUrl}
                  className="text-xs font-semibold underline shrink-0"
                >
                  العودة إلى spoke-2
                </a>
              )}
            </div>
          )}

          {loadingStatus || !pdfDoc || !config ? (
            <div className="h-[520px] rounded-2xl border border-slate-200 bg-white flex flex-col items-center justify-center gap-3 text-slate-500">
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
              showHotspots={siteSettings.defaultShowHotspots}
              currentPage={currentPage}
              isFullscreen={isFullscreen}
              onPageChange={setCurrentPage}
              onSelectHotspot={setActiveHotspot}
            />
          )}
        </section>
      </main>

      {/* Icon-Only Social Channels Footer */}
      {!isFullscreen && <SocialFooter socialLinks={siteSettings.socialLinks} />}

      <HotspotModal
        key={activeHotspot?.id || 'closed'}
        hotspot={activeHotspot}
        spokeAppUrl={siteSettings.spokeAppUrl || spokeReturnUrl || DEFAULT_SPOKE_APP_URL}
        subscriber={subscriber}
        onClose={() => setActiveHotspot(null)}
      />
    </div>
  );
}
