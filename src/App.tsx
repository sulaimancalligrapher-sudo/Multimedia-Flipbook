import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
import FlipbookStage from './components/FlipbookStage';
import HotspotModal from './components/HotspotModal';
import LibraryView from './components/LibraryView';
import ResilientImage from './components/ResilientImage';
import SocialFooter from './components/SocialFooter';
import SubscriberLoginView from './components/SubscriberLoginView';
import { resolvePlayableAudioUrl } from './utils/audioStudio';

const AdminWorkspace = lazy(() => import('./components/AdminWorkspace'));
const StandaloneMarkingPage = lazy(() => import('./components/StandaloneMarkingPage'));
const PortalPublicPage = lazy(() => import('./components/PortalPublicPage'));
const StorefrontPage = lazy(() => import('./components/StorefrontPage'));
import type {
  BookSummary,
  CourseScheduleData,
  FlipbookConfig,
  HotspotItem,
  SiteSettings,
  SubscriberProfile,
  TelegramPublicInfo,
  VideoLesson,
} from './types/flipbook';
import {
  CUSTOM_ONLY_CLASSROOM_SHEET_LABEL,
  evaluateBookAccessForSubscriber,
  isCustomOnlyClassroomValue,
  normalizeScheduleLabel,
  resolveCourseClassroom,
  resolveCourseProgram,
} from './utils/courseSchedule';
import { fetchCourseSchedule } from './utils/scheduleClient';
import {
  fetchBookMetaFromSheets,
  getBookMetaLocal,
  isBookVisibleForLang,
  resolveLocalizedBook,
  type BookMetaMap,
} from './utils/bookMeta';
import { getActiveUiLang, type ExerciseLang } from './utils/exerciseTranslations';
import { resolvePdfFetchUrl } from './utils/mediaLinks';
import { loadPdfFromBytes, renderPdfPageToImage } from './utils/pdfEngine';
import {
  buildSampleBookConfig,
  createSampleAudioBlobUrl,
  generateSamplePdfBytes,
} from './utils/sampleBook';
import {
  fetchBookByIdFromSheets,
  fetchBooksFromSheets,
  fetchSettingsFromSheets,
  fetchSubscriberSession,
  loginSubscriber,
} from './utils/sheetsClient';
import { fetchCatchSubjects } from './utils/catchClient';
import { fetchDictationSubjects } from './utils/dictationClient';
import { fetchMatchingSubjects } from './utils/matchingClient';
import { fetchPronunciationSubjects } from './utils/pronunciationClient';
import { fetchTelegramPublicInfo } from './utils/telegramClient';
import { fetchVideoLessons } from './utils/videoClient';
import { fetchWritingSubjects } from './utils/writingClient';

const SUBSCRIBER_STORAGE_KEY = 'flipbook_subscriber_session_v1';

function readStoredSubscriberSession(): { token: string; subscriber: SubscriberProfile } | null {
  try {
    const raw = window.localStorage.getItem(SUBSCRIBER_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { token?: string; subscriber?: SubscriberProfile };
    if (parsed?.token && parsed?.subscriber?.id && parsed?.subscriber?.name) {
      return { token: parsed.token, subscriber: parsed.subscriber };
    }
    return null;
  } catch {
    return null;
  }
}

function saveStoredSubscriberSession(token: string, subscriber: SubscriberProfile): void {
  try {
    window.localStorage.setItem(SUBSCRIBER_STORAGE_KEY, JSON.stringify({ token, subscriber }));
  } catch {
    // ignore storage errors
  }
}

function clearStoredSubscriberSession(): void {
  try {
    window.localStorage.removeItem(SUBSCRIBER_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}

const DEFAULT_SITE_SETTINGS: SiteSettings = {
  siteTitle: 'الكتاب التفاعلي',
  logoUrl: '',
  defaultShowHotspots: true,
  defaultDirection: 'rtl',
  socialLinks: [],
};

function normalizePortalLangParam(raw: string | null): 'ar' | 'en' | 'th' | null {
  const s = String(raw || '').trim().toLowerCase();
  if (s === 'ar' || s === 'en' || s === 'th') return s;
  return null;
}

function parseRouteFromLocation(): {
  view: 'library' | 'reader' | 'admin' | 'marking' | 'portal' | 'store' | 'login';
  bookId: string | null;
  page: number | null;
  lessonType: string | null;
  lessonId: string | null;
  subject: string | null;
  topic: string | null;
  sub: string | null;
  shareMode: 'access' | 'register' | null;
  lang: 'ar' | 'en' | 'th' | null;
} {
  const path = window.location.pathname.toLowerCase();
  const hash = (window.location.hash || '').trim().toLowerCase();
  const params = new URLSearchParams(window.location.search);
  const rawPageParam = (params.get('page') || '').trim().toLowerCase();
  const shareParam = (params.get('share') || '').trim().toLowerCase();
  const portalParam = (params.get('portal') || '').trim().toLowerCase();
  const langParam = normalizePortalLangParam(params.get('lang'));
  const shareMode: 'access' | 'register' | null =
    shareParam === 'register' || hash === '#register'
      ? 'register'
      : shareParam === 'access' || portalParam === 'access' || hash === '#access'
        ? 'access'
        : null;

  if (rawPageParam === 'store' || path.startsWith('/store')) {
    return {
      view: 'store',
      bookId: null,
      page: null,
      lessonType: null,
      lessonId: null,
      subject: null,
      topic: null,
      sub: null,
      shareMode: null,
      lang: langParam,
    };
  }
  if (rawPageParam === 'portal' || path.startsWith('/portal') || shareMode !== null) {
    return {
      view: 'portal',
      bookId: null,
      page: null,
      lessonType: null,
      lessonId: null,
      subject: null,
      topic: null,
      sub: params.get('program') || params.get('p'),
      shareMode,
      lang: langParam,
    };
  }
  if (rawPageParam === 'login' || path.startsWith('/login')) {
    return {
      view: 'login',
      bookId: null,
      page: null,
      lessonType: null,
      lessonId: null,
      subject: null,
      topic: null,
      sub: null,
      shareMode: null,
      lang: langParam,
    };
  }
  if (rawPageParam === 'marking' || path.startsWith('/marking')) {
    return {
      view: 'marking',
      bookId: null,
      page: null,
      lessonType: null,
      lessonId: null,
      subject: null,
      topic: null,
      sub: params.get('sub'),
      shareMode: null,
      lang: langParam,
    };
  }
  const bookParam = params.get('book');
  const rawPage = Number(params.get('page'));
  const page = Number.isFinite(rawPage) && rawPage >= 1 ? Math.floor(rawPage) : null;
  const lessonType = params.get('lessonType');
  const lessonId = params.get('lessonId');
  const subject = params.get('subject');
  const topic = params.get('topic');

  if (path.startsWith('/admin') || params.get('admin') === '1') {
    return { view: 'admin', bookId: bookParam, page, lessonType, lessonId, subject, topic, sub: null, shareMode: null, lang: langParam };
  }
  if (path.startsWith('/read') || bookParam) {
    return { view: 'reader', bookId: bookParam, page, lessonType, lessonId, subject, topic, sub: null, shareMode: null, lang: langParam };
  }
  return { view: 'library', bookId: null, page: null, lessonType: null, lessonId: null, subject: null, topic: null, sub: null, shareMode: null, lang: langParam };
}

export default function App() {
  const [route, setRoute] = useState(parseRouteFromLocation);
  const initialStoredSession = useMemo(() => readStoredSubscriberSession(), []);
  // Admin Bearer token stays strictly in React memory; subscriber session persists until explicit logout
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [subscriberToken, setSubscriberToken] = useState<string | null>(
    () => initialStoredSession?.token || null
  );
  const [subscriber, setSubscriber] = useState<SubscriberProfile | null>(
    () => initialStoredSession?.subscriber || null
  );
  const [libraryBooks, setLibraryBooks] = useState<BookSummary[]>([]);
  const [bookMetaMap, setBookMetaMap] = useState<BookMetaMap>(() => getBookMetaLocal());
  const [activeUiLang, setActiveUiLang] = useState<ExerciseLang>(() =>
    getActiveUiLang(initialStoredSession?.subscriber?.preferredLang)
  );
  useEffect(() => {
    let cancelled = false;
    void fetchBookMetaFromSheets().then((loaded) => {
      if (!cancelled) setBookMetaMap(loaded);
    });
    return () => {
      cancelled = true;
    };
  }, []);
  const libraryBooksCountRef = useRef<number>(0);
  useEffect(() => {
    libraryBooksCountRef.current = libraryBooks.length;
  }, [libraryBooks.length]);
  const [libraryLoading, setLibraryLoading] = useState<boolean>(false);
  const [checkingSavedSession, setCheckingSavedSession] = useState<boolean>(
    () => Boolean(initialStoredSession?.token)
  );
  const [subscriberError, setSubscriberError] = useState<string | null>(null);
  const [videoLessons, setVideoLessons] = useState<VideoLesson[]>([]);
  const [matchingSubjects, setMatchingSubjects] = useState<import('./types/flipbook').MatchingLessonSubject[]>([]);
  const [dictationSubjects, setDictationSubjects] = useState<import('./types/flipbook').DictationLessonSubject[]>([]);
  const [pronunciationSubjects, setPronunciationSubjects] = useState<import('./types/flipbook').PronunciationLessonSubject[]>([]);
  const [catchSubjects, setCatchSubjects] = useState<import('./types/flipbook').CatchLessonSubject[]>([]);
  const [writingSubjects, setWritingSubjects] = useState<import('./types/flipbook').WritingLessonSubject[]>([]);
  const [courseSchedule, setCourseSchedule] = useState<CourseScheduleData | null>(null);
  const [telegramPublicInfo, setTelegramPublicInfo] = useState<TelegramPublicInfo | null>(null);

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
  const renderedPagesRef = useRef<Record<number, string>>({});
  const loadingBookIdRef = useRef<string | null>(null);
  const sampleAudioUrlsRef = useRef<{ warm: string; cadence: string } | null>(null);
  const indexPopoverRef = useRef<HTMLDivElement | null>(null);
  const settingsLoadedRef = useRef<boolean>(false);
  const sessionVerifiedRef = useRef<boolean>(false);

  const modalHistoryPushedRef = useRef<boolean>(false);
  const autoOpenedDeepLinkRef = useRef<string | null>(null);
  const quickAudioRef = useRef<HTMLAudioElement | null>(null);
  const [playingHotspotId, setPlayingHotspotId] = useState<string | null>(null);
  const [publicTrialCheckedFor, setPublicTrialCheckedFor] = useState<string | null>(null);

  const stopQuickAudio = useCallback(() => {
    if (quickAudioRef.current) {
      try {
        quickAudioRef.current.pause();
        quickAudioRef.current.currentTime = 0;
      } catch {}
      quickAudioRef.current = null;
    }
    if (typeof document !== 'undefined') {
      delete document.body.dataset.playingHotspotId;
    }
    setPlayingHotspotId(null);
  }, []);

  const openHotspotModal = useCallback((spot: HotspotItem) => {
    // Direct external link navigation with mobile Back button returning to the exact book & page
    if (spot.kind === 'external_link') {
      const rawUrl = String(spot.externalUrl || spot.exercise?.url || '').trim();
      if (!rawUrl) return;
      const safeUrl = /^https?:\/\//i.test(rawUrl)
        ? rawUrl
        : rawUrl.startsWith('/')
          ? rawUrl
          : /^[\w-]+(\.[\w-]+)+/.test(rawUrl)
            ? `https://${rawUrl}`
            : '';
      if (!safeUrl) return;
      if (config?.id) {
        try {
          const backParams = new URLSearchParams(window.location.search);
          backParams.set('book', config.id);
          backParams.set('page', String(Math.max(1, spot.pageNumber || currentPage || 1)));
          window.history.replaceState(
            window.history.state,
            '',
            `/read?${backParams.toString()}`
          );
        } catch {
          // ignore history errors
        }
      }
      window.location.assign(safeUrl);
      return;
    }
    // Instant inline audio playback without opening any modal window
    if (spot.kind === 'quick_audio') {
      if (playingHotspotId === spot.id) {
        stopQuickAudio();
        return;
      }
      stopQuickAudio();
      const lang = getActiveUiLang(subscriber?.preferredLang);
      const rawUrl =
        (lang === 'en' && spot.audioUrlEn?.trim()) ||
        (lang === 'th' && spot.audioUrlTh?.trim()) ||
        spot.audioUrl?.trim() ||
        '';
      const readText = (spot.autoReadText || spot.description || spot.title || '').trim();
      const src = rawUrl
        ? resolvePlayableAudioUrl(rawUrl)
        : readText
          ? `/api/tts-stream?lang=${encodeURIComponent(lang)}&text=${encodeURIComponent(readText)}`
          : '';
      if (!src) return;
      const el = new Audio(src);
      quickAudioRef.current = el;
      if (typeof document !== 'undefined') {
        document.body.dataset.playingHotspotId = spot.id;
      }
      setPlayingHotspotId(spot.id);
      el.onended = () => stopQuickAudio();
      el.onerror = () => stopQuickAudio();
      void el.play().catch(() => stopQuickAudio());
      return;
    }
    setActiveHotspot(spot);
    if (!modalHistoryPushedRef.current) {
      window.history.pushState({ ...(window.history.state || {}), flipbookModal: 'hotspot', hotspotId: spot.id }, '');
      modalHistoryPushedRef.current = true;
    }
  }, [config?.id, currentPage, playingHotspotId, stopQuickAudio, subscriber?.preferredLang]);

  const closeHotspotModal = useCallback(() => {
    if (modalHistoryPushedRef.current) {
      modalHistoryPushedRef.current = false;
      setActiveHotspot(null);
      const st = window.history.state as { flipbookModal?: string } | null;
      if (st?.flipbookModal === 'hotspot') {
        window.history.back();
      }
      return;
    }
    setActiveHotspot(null);
  }, []);

  useEffect(() => {
    const onPopState = (ev: PopStateEvent) => {
      const st = ev.state as { flipbookModal?: string } | null;
      if (modalHistoryPushedRef.current && st?.flipbookModal !== 'hotspot') {
        modalHistoryPushedRef.current = false;
        setActiveHotspot(null);
        return;
      }
      setRoute(parseRouteFromLocation());
    };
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
    const sampleId = 'sample-arabic-calligraphy-book';
    if (loadingBookIdRef.current === sampleId) return;
    loadingBookIdRef.current = sampleId;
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
      renderedPagesRef.current = {};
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
      if (loadingBookIdRef.current === sampleId) {
        loadingBookIdRef.current = null;
      }
      setLoadingStatus('');
    }
  }, []);

  const loadRemoteBookFromSheets = useCallback(async (bookId: string, initialPage?: number | null) => {
    if (loadingBookIdRef.current === bookId) return;
    loadingBookIdRef.current = bookId;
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
      const freshMeta = await fetchBookMetaFromSheets().catch(() => bookMetaMap);
      setBookMetaMap(freshMeta);
      const effectiveLang = getActiveUiLang(subscriber?.preferredLang);
      const localizedBook = resolveLocalizedBook(res.book, freshMeta, effectiveLang);
      if (!localizedBook.pdfUrl) {
        throw new Error('لم يتم تحديد رابط PDF لهذا الكتاب في الإعدادات');
      }
      setLoadingStatus('جارٍ فتح صفحات الكتاب...');
      const pdfFetchUrl = resolvePdfFetchUrl(localizedBook.pdfUrl);
      const pdfResp = await fetch(pdfFetchUrl);
      if (!pdfResp.ok) {
        throw new Error('تعذر جلب ملف PDF للكتاب');
      }
      const buf = await pdfResp.arrayBuffer();
      const loaded = await loadPdfFromBytes(new Uint8Array(buf));
      renderedPagesRef.current = {};
      setRenderedPages({});
      renderingQueueRef.current.clear();
      setPdfDoc(loaded.doc);
      setNumPages(loaded.numPages);
      setAspectRatio(loaded.aspectRatio);
      const targetPage =
        initialPage && initialPage >= 1
          ? Math.min(Math.floor(initialPage), loaded.numPages)
          : 1;
      setCurrentPage(targetPage);
      setConfig({
        ...localizedBook,
        pdfSourceType: 'url',
        updatedAt: localizedBook.updatedAt || new Date().toISOString(),
      });
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'تعذر فتح الكتاب');
    } finally {
      if (loadingBookIdRef.current === bookId) {
        loadingBookIdRef.current = null;
      }
      setLoadingStatus('');
    }
  }, [bookMetaMap, subscriber?.preferredLang]);

  const loadPublishedLibrary = useCallback(async () => {
    // Instant return: only show full skeleton when library has never been loaded yet
    if (libraryBooksCountRef.current === 0) {
      setLibraryLoading(true);
    }
    try {
      const res = await fetchBooksFromSheets(null);
      if (res.settings) setSiteSettings(res.settings);
      if (res.success && Array.isArray(res.books)) {
        const published = res.books.filter(
          (b) => b.published && Boolean((b.pdfUrl || '').trim())
        );
        setLibraryBooks(published);
      }
    } catch {
      // keep current library list on transient error
    } finally {
      setLibraryLoading(false);
    }
  }, []);

  const handleSubscriberLogin = useCallback(
    async (studentName: string, studentId: string) => {
      setSubscriberError(null);
      setLoadingStatus('جارٍ التحقق من حسابك...');
      try {
        const res = await loginSubscriber(studentName, studentId);

        if (!res.success || !res.token || !res.subscriber) {
          setSubscriberError(res.error || 'تعذر التحقق من بيانات المشترك.');
          return;
        }

        setSubscriberToken(res.token);
        setSubscriber(res.subscriber);
        saveStoredSubscriberSession(res.token, res.subscriber);
        setCheckingSavedSession(false);

        setLoadingStatus('جارٍ تجهيز مكتبتك وجدولك...');
        // Fetch video lessons, matching exercises, and schedule in parallel right away
        void Promise.allSettled([
          fetchVideoLessons().then((videoRes) => {
            if (videoRes.success) setVideoLessons(videoRes.lessons);
          }),
          fetchMatchingSubjects().then((matchRes) => {
            if (matchRes.success) setMatchingSubjects(matchRes.subjects);
          }),
          fetchDictationSubjects().then((dictRes) => {
            if (dictRes.success) setDictationSubjects(dictRes.subjects);
          }),
          fetchPronunciationSubjects().then((pronRes) => {
            if (pronRes.success) setPronunciationSubjects(pronRes.subjects);
          }),
          fetchCatchSubjects().then((catchRes) => {
            if (catchRes.success) setCatchSubjects(catchRes.subjects);
          }),
          fetchWritingSubjects().then((writeRes) => {
            if (writeRes.success) setWritingSubjects(writeRes.subjects);
          }),
          fetchCourseSchedule().then((schedRes) => {
            if (schedRes.success && schedRes.schedule) setCourseSchedule(schedRes.schedule);
          }),
        ]);

        // If the user opened a direct book link (/read?book=...), open THAT exact book immediately!
        if (route.view === 'reader' && route.bookId) {
          if (route.bookId === 'sample-arabic-calligraphy-book') {
            await loadSampleBook();
          } else {
            await loadRemoteBookFromSheets(route.bookId, route.page);
          }
          return;
        }

        // Otherwise navigate to the logged-in Home + Books Library view
        if (route.view === 'login' || route.view === 'portal') {
          navigate('/');
        }
        await loadPublishedLibrary();
      } finally {
        setLoadingStatus('');
      }
    },
    [route.view, route.bookId, route.page, navigate, loadRemoteBookFromSheets, loadSampleBook, loadPublishedLibrary]
  );

  const handleSubscriberLogout = useCallback(() => {
    clearStoredSubscriberSession();
    setSubscriberToken(null);
    setSubscriber(null);
    setSubscriberError(null);
    setCheckingSavedSession(false);
    setConfig(null);
    setPdfDoc(null);
    setNumPages(0);
    renderedPagesRef.current = {};
    renderingQueueRef.current.clear();
    loadingBookIdRef.current = null;
    setRenderedPages({});
    setIsFullscreen(false);
    navigate('/');
  }, [navigate]);

  // Initial load for site settings, standalone interactive video lessons, and route content
  useEffect(() => {
    let active = true;

    async function syncForRoute() {
      if (!settingsLoadedRef.current) {
        settingsLoadedRef.current = true;
        // Run all initial independent fetches in PARALLEL instead of sequentially
        void Promise.allSettled([
          fetchSettingsFromSheets().then((settingsRes) => {
            if (active && settingsRes.success && settingsRes.settings) {
              setSiteSettings(settingsRes.settings);
            }
          }),
          fetchVideoLessons().then((videoRes) => {
            if (active && videoRes.success) {
              setVideoLessons(videoRes.lessons);
            }
          }),
          fetchMatchingSubjects().then((matchRes) => {
            if (active && matchRes.success) {
              setMatchingSubjects(matchRes.subjects);
            }
          }),
          fetchDictationSubjects().then((dictRes) => {
            if (active && dictRes.success) {
              setDictationSubjects(dictRes.subjects);
            }
          }),
          fetchPronunciationSubjects().then((pronRes) => {
            if (active && pronRes.success) {
              setPronunciationSubjects(pronRes.subjects);
            }
          }),
          fetchCatchSubjects().then((catchRes) => {
            if (active && catchRes.success) {
              setCatchSubjects(catchRes.subjects);
            }
          }),
          fetchWritingSubjects().then((writeRes) => {
            if (active && writeRes.success) {
              setWritingSubjects(writeRes.subjects);
            }
          }),
          fetchCourseSchedule().then((schedRes) => {
            if (active && schedRes.success && schedRes.schedule) {
              setCourseSchedule(schedRes.schedule);
            }
          }),
          fetchTelegramPublicInfo().then((tgRes) => {
            if (active && tgRes) {
              setTelegramPublicInfo({ enabled: Boolean(tgRes.enabled), botUsername: tgRes.botUsername || '' });
            }
          }),
        ]);
      }

      if (route.view === 'admin') {
        return;
      }

      if (!sessionVerifiedRef.current && subscriberToken) {
        sessionVerifiedRef.current = true;
        try {
          const check = await fetchSubscriberSession(subscriberToken);
          if (!active) return;
          if (!check.authenticated || !check.subscriber) {
            clearStoredSubscriberSession();
            setSubscriberToken(null);
            setSubscriber(null);
            setCheckingSavedSession(false);
            return;
          }
          setSubscriber(check.subscriber);
          saveStoredSubscriberSession(subscriberToken, check.subscriber);
        } catch {
          // Keep locally restored session on transient network error
        } finally {
          if (active) setCheckingSavedSession(false);
        }
      } else if (active && checkingSavedSession) {
        setCheckingSavedSession(false);
      }

      const isAuthorized = Boolean(subscriberToken || adminToken);

      if (!isAuthorized) {
        if (route.view === 'reader' && route.bookId) {
          if (route.bookId === 'sample-arabic-calligraphy-book') {
            if (
              config?.id !== 'sample-arabic-calligraphy-book' &&
              loadingBookIdRef.current !== 'sample-arabic-calligraphy-book'
            ) {
              await loadSampleBook();
            }
            return;
          }
          const meta = await fetchBookMetaFromSheets().catch(() => bookMetaMap);
          if (!active) return;
          setBookMetaMap(meta);
          setPublicTrialCheckedFor(route.bookId);
          if (meta[route.bookId]?.isPublicTrial) {
            if (config?.id !== route.bookId && loadingBookIdRef.current !== route.bookId) {
              await loadRemoteBookFromSheets(route.bookId, route.page);
            } else if (route.page && route.page >= 1 && numPages > 0) {
              setCurrentPage(Math.min(route.page, numPages));
            }
          }
        }
        return;
      }

      if (route.view === 'library') {
        await loadPublishedLibrary();
        return;
      }

      // Reader route (/read?book=...) for logged-in subscriber OR admin preview
      if (route.view === 'reader' && route.bookId === 'sample-arabic-calligraphy-book') {
        if (
          config?.id !== 'sample-arabic-calligraphy-book' &&
          loadingBookIdRef.current !== 'sample-arabic-calligraphy-book'
        ) {
          await loadSampleBook();
        }
        return;
      }

      if (route.view === 'reader' && route.bookId) {
        if (config?.id !== route.bookId && loadingBookIdRef.current !== route.bookId) {
          await loadRemoteBookFromSheets(route.bookId, route.page);
        } else if (route.page && route.page >= 1 && numPages > 0) {
          setCurrentPage(Math.min(route.page, numPages));
        }
        return;
      }
    }

    void syncForRoute();
    return () => {
      active = false;
    };
  }, [
    route.view,
    route.bookId,
    route.page,
    adminToken,
    subscriberToken,
    checkingSavedSession,
    config?.id,
    numPages,
    loadPublishedLibrary,
    loadRemoteBookFromSheets,
    loadSampleBook,
  ]);

  // Auto-jump to the exact lesson page and open its modal automatically when arriving via «فتح في الكتاب»
  useEffect(() => {
    if (route.view !== 'reader' || !route.bookId || !route.lessonType) {
      autoOpenedDeepLinkRef.current = null;
      return;
    }
    if (!config || config.id !== route.bookId || !pdfDoc || numPages <= 0) return;
    if (loadingStatus) return;

    const deepLinkKey = `${route.bookId}|${route.lessonType}|${route.lessonId || ''}|${route.subject || ''}|${route.page || ''}`;
    if (autoOpenedDeepLinkRef.current === deepLinkKey) return;
    autoOpenedDeepLinkRef.current = deepLinkKey;

    const spots = config.hotspots || [];
    let matched: HotspotItem | undefined;

    if (route.lessonType === 'matching') {
      const targetNorm = normalizeScheduleLabel(route.subject || route.topic || '');
      if (targetNorm) {
        matched = spots.find((h) => {
          if (h.kind !== 'matching') return false;
          const raw = String(h.matchingSubjectId || '').trim();
          if (normalizeScheduleLabel(raw) === targetNorm) return true;
          const subj = matchingSubjects.find((s) => s.id === raw || s.subjectName === raw);
          return Boolean(
            subj &&
              (normalizeScheduleLabel(subj.subjectName) === targetNorm ||
                normalizeScheduleLabel(subj.id) === targetNorm)
          );
        });
      }
    } else if (route.lessonId) {
      matched = spots.find(
        (h) =>
          h.videoLessonId === route.lessonId &&
          ((route.lessonType === 'image_homework' && h.kind === 'image_homework') ||
            (route.lessonType === 'audio_homework' && h.kind === 'audio_homework') ||
            (route.lessonType === 'video' &&
              (h.kind === 'interactive_video' || h.kind === 'spoke_video')))
      );
      if (!matched) {
        matched = spots.find((h) => h.videoLessonId === route.lessonId);
      }
    }

    const targetPage = matched?.pageNumber || route.page || 1;
    const clampedPage = Math.max(1, Math.min(numPages, targetPage));
    setCurrentPage(clampedPage);

    const hotspotToOpen: HotspotItem = matched || {
      id: `deep_open_${route.lessonType}_${route.lessonId || route.subject || clampedPage}`,
      pageNumber: clampedPage,
      x: 0.5,
      y: 0.5,
      width: 0.1,
      height: 0.1,
      title: route.topic || route.subject || 'الدرس المحدد',
      indicatorStyle: 'badge',
      kind:
        route.lessonType === 'matching'
          ? 'matching'
          : route.lessonType === 'image_homework'
            ? 'image_homework'
            : route.lessonType === 'audio_homework'
              ? 'audio_homework'
              : 'interactive_video',
      videoLessonId: route.lessonType === 'matching' ? undefined : route.lessonId || undefined,
      matchingSubjectId:
        route.lessonType === 'matching' ? route.subject || route.topic || undefined : undefined,
    };

    // Slight delay so FlipbookStage finishes turning to the target page before opening the modal on top
    const timer = window.setTimeout(() => {
      openHotspotModal(hotspotToOpen);
    }, 180);
    return () => window.clearTimeout(timer);
  }, [
    route.view,
    route.bookId,
    route.page,
    route.lessonType,
    route.lessonId,
    route.subject,
    route.topic,
    config,
    pdfDoc,
    numPages,
    loadingStatus,
    matchingSubjects,
    openHotspotModal,
  ]);

  // Lazy render current spread pages when in reader view
  const isAuthenticated = Boolean((subscriber && subscriberToken) || adminToken);
  const isPublicTrialBook = Boolean(
    route.view === 'reader' &&
      route.bookId &&
      (route.bookId === 'sample-arabic-calligraphy-book' || bookMetaMap[route.bookId]?.isPublicTrial)
  );
  const isGuestTrialReader = !isAuthenticated && isPublicTrialBook;
  const showingBookReader =
    route.view === 'reader' && Boolean(route.bookId) && (isAuthenticated || isPublicTrialBook);

  useEffect(() => {
    if (!pdfDoc || numPages === 0 || !showingBookReader) return;

    let cancelled = false;
    // Render only a sliding window around currentPage so page flips stay instant and main thread stays free
    const priorityOrder: number[] = [];
    for (let offset = 0; offset <= 3; offset++) {
      if (currentPage + offset <= numPages) priorityOrder.push(currentPage + offset);
      if (offset > 0 && currentPage - offset >= 1) priorityOrder.push(currentPage - offset);
    }

    const renderWindow = async () => {
      for (const pageNum of priorityOrder) {
        if (cancelled) return;
        if (renderedPagesRef.current[pageNum] || renderingQueueRef.current.has(pageNum)) continue;
        renderingQueueRef.current.add(pageNum);
        try {
          const dataUrl = await renderPdfPageToImage(pdfDoc, pageNum, 960);
          if (!cancelled) {
            renderedPagesRef.current[pageNum] = dataUrl;
            setRenderedPages((prev) =>
              prev[pageNum] ? prev : { ...prev, [pageNum]: dataUrl }
            );
          }
        } catch {
          // skip
        } finally {
          renderingQueueRef.current.delete(pageNum);
        }
      }
    };

    void renderWindow();
    return () => {
      cancelled = true;
    };
  }, [pdfDoc, numPages, currentPage, showingBookReader]);

  const hotspotCountsByPage = useMemo(() => {
    const map: Record<number, number> = {};
    for (const spot of config?.hotspots || []) {
      map[spot.pageNumber] = (map[spot.pageNumber] || 0) + 1;
    }
    return map;
  }, [config?.hotspots]);

  const visibleLibraryBooks = useMemo(() => {
    const base =
      adminToken || !subscriber
        ? libraryBooks
        : libraryBooks.filter(
            (book) =>
              evaluateBookAccessForSubscriber(book.programId, subscriber, courseSchedule) !== null
          );
    if (adminToken) return base;
    return base
      .filter((book) => isBookVisibleForLang(book, bookMetaMap, activeUiLang))
      .map((book) => resolveLocalizedBook(book, bookMetaMap, activeUiLang));
  }, [libraryBooks, subscriber, adminToken, courseSchedule, bookMetaMap, activeUiLang]);

  const subscriberProgramLabel = useMemo(() => {
    if (!subscriber) return undefined;
    if (!courseSchedule || courseSchedule.programs.length === 0) {
      return subscriber.programId || undefined;
    }
    const prog = resolveCourseProgram(courseSchedule, subscriber.programId);
    if (isCustomOnlyClassroomValue(subscriber.classroomId)) {
      return `${prog.name} · ${CUSTOM_ONLY_CLASSROOM_SHEET_LABEL}`;
    }
    const cls = resolveCourseClassroom(courseSchedule, prog.id, subscriber.classroomId);
    return cls ? `${prog.name} · ${cls.name}` : prog.name;
  }, [subscriber, courseSchedule]);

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

  // Public Storefront route (?page=store or /store)
  if (route.view === 'store') {
    const activeStudentObj = subscriber
      ? {
          id: subscriber.id,
          name: subscriber.name,
          programId: subscriber.programId,
          classroomId: subscriber.classroomId,
          preferredLang: subscriber.preferredLang,
          photoUrl: subscriber.photoUrl,
          status: 'مفعّل',
        }
      : null;
    return (
      <Suspense
        fallback={
          <div dir="rtl" className="min-h-screen bg-slate-50 flex items-center justify-center p-6 text-sm text-slate-600">
            جاري تحميل المتجر...
          </div>
        }
      >
        <StorefrontPage
          onNavigatePortal={() => navigate('/?page=portal')}
          onNavigateLibrary={() => navigate('/')}
          initialLang={route.lang || undefined}
          activeStudent={activeStudentObj}
          onLogoutStudent={subscriber ? handleSubscriberLogout : undefined}
        />
      </Suspense>
    );
  }

  // Public Portal & Self-Registration route (?page=portal — previewable anytime)
  if (route.view === 'portal') {
    const activeStudentObj = subscriber
      ? {
          id: subscriber.id,
          name: subscriber.name,
          programId: subscriber.programId,
          classroomId: subscriber.classroomId,
          preferredLang: subscriber.preferredLang,
          photoUrl: subscriber.photoUrl,
          status: 'مفعّل',
        }
      : null;
    return (
      <Suspense
        fallback={
          <div dir="rtl" className="min-h-screen bg-slate-50 flex items-center justify-center p-6 text-sm text-slate-600">
            جاري تحميل الصفحة العامة...
          </div>
        }
      >
        <PortalPublicPage
          onOpenStudentLogin={() => navigate('/?page=login')}
          onInstantEnterStudent={async (stu) => {
            await handleSubscriberLogin(stu.name, stu.id);
          }}
          onBackToHome={isAuthenticated ? () => navigate('/') : undefined}
          onOpenStore={() => navigate('/?page=store')}
          highlightedProgramSlug={route.sub || undefined}
          initialShareMode={route.shareMode}
          initialLang={route.lang}
          activeStudent={activeStudentObj}
          onLogoutStudent={subscriber ? handleSubscriberLogout : undefined}
        />
      </Suspense>
    );
  }

  // Standalone teacher marking portal route (?page=marking)
  if (route.view === 'marking') {
    return (
      <Suspense
        fallback={
          <div dir="rtl" className="min-h-screen bg-slate-50 flex items-center justify-center p-6 text-sm text-slate-600">
            جاري تحميل صفحة التصحيح المستقلة...
          </div>
        }
      >
        <StandaloneMarkingPage
          adminToken={adminToken}
          onSetAdminToken={setAdminToken}
          initialSubmissionKey={route.sub || undefined}
          platformTitle={siteSettings.siteTitle}
          homeLogoUrl={siteSettings.logoUrl}
          onBackToHome={() => navigate('/admin')}
          videoLessons={videoLessons}
          writingSubjects={writingSubjects}
          pronunciationSubjects={pronunciationSubjects}
          courseSchedule={courseSchedule}
        />
      </Suspense>
    );
  }

  // Admin panel route
  if (route.view === 'admin') {
    return (
      <Suspense fallback={<div dir="rtl" className="min-h-screen flex items-center justify-center bg-slate-50 text-sm font-bold text-slate-600">جاري تحميل لوحة الإدارة...</div>}>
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
          onNavigateStandaloneMarking={() => navigate('/?page=marking')}
          onNavigateStore={() => navigate('/?page=store')}
        />
      </Suspense>
    );
  }

  // Unauthenticated visitors:
  // - ?page=login or direct /read?book=... opens SubscriberLoginView
  // - Default "/" opens PublicPortalView FIRST (no login required), then Login enters Home + Library!
  if (!isAuthenticated && !isGuestTrialReader) {
    if (
      route.view === 'reader' &&
      route.bookId &&
      publicTrialCheckedFor !== route.bookId
    ) {
      return (
        <div
          dir="rtl"
          className="min-h-screen bg-slate-50 flex items-center justify-center p-6 text-sm text-slate-600"
        >
          جارٍ التحقق من صلاحية فتح الكتاب...
        </div>
      );
    }
    if (route.view === 'login' || route.view === 'reader' || window.location.pathname.toLowerCase().startsWith('/library')) {
      return (
        <>
          <SubscriberLoginView
            siteSettings={siteSettings}
            loading={checkingSavedSession}
            initialError={subscriberError}
            onLogin={handleSubscriberLogin}
            onOpenPortal={() => navigate('/')}
          />
          {loadingStatus && (
            <div
              dir="rtl"
              role="status"
              aria-live="polite"
              className="fixed inset-0 z-[70] bg-slate-950/40 backdrop-blur-[2px] flex items-center justify-center p-4"
            >
              <div className="bg-white border border-slate-200 rounded-2xl shadow-xl px-6 py-5 flex items-center gap-3.5 max-w-xs w-full">
                <div className="w-6 h-6 rounded-full border-2 border-slate-200 border-t-sky-600 animate-spin shrink-0" />
                <span className="text-sm font-bold text-slate-800">{loadingStatus}</span>
              </div>
            </div>
          )}
        </>
      );
    }

    return (
      <Suspense
        fallback={
          <div dir="rtl" className="min-h-screen bg-slate-50 flex items-center justify-center p-6 text-sm text-slate-600">
            جاري تحميل الصفحة العامة...
          </div>
        }
      >
        <PortalPublicPage
          onOpenStudentLogin={() => navigate('/?page=login')}
          onInstantEnterStudent={async (stu) => {
            await handleSubscriberLogin(stu.name, stu.id);
          }}
          onOpenStore={() => navigate('/?page=store')}
          highlightedProgramSlug={route.sub || undefined}
        />
      </Suspense>
    );
  }

  // Logged-in Unified Home + Books Library (single header, configurable order)
  if (!showingBookReader) {
    return (
      <>
        <LibraryView
          books={visibleLibraryBooks}
          loading={libraryLoading}
          siteSettings={siteSettings}
          subscriber={subscriber}
          subscriberToken={subscriberToken}
          courseSchedule={courseSchedule}
          telegramPublicInfo={telegramPublicInfo}
          videoLessons={videoLessons}
          matchingSubjects={matchingSubjects}
          subscriberName={subscriber?.name}
          programLabel={subscriberProgramLabel}
          onLogout={subscriber ? handleSubscriberLogout : undefined}
          onOpenPublicPortal={() => navigate('/?page=portal')}
          onLangChange={setActiveUiLang}
          onOpenBook={(bookId, page, lesson) => {
            const qp = new URLSearchParams();
            qp.set('book', bookId);
            if (page && page >= 1) qp.set('page', String(Math.floor(page)));
            if (lesson) {
              qp.set('lessonType', lesson.exerciseType);
              if (lesson.lessonId) qp.set('lessonId', lesson.lessonId);
              if (lesson.subjectName) qp.set('subject', lesson.subjectName);
              if (lesson.topicName) qp.set('topic', lesson.topicName);
            }
            navigate(`/read?${qp.toString()}`);
          }}
          onOpenSample={() => navigate('/read?book=sample-arabic-calligraphy-book')}
        />
        {loadingStatus && (
          <div
            dir="rtl"
            role="status"
            aria-live="polite"
            className="fixed inset-0 z-[70] bg-slate-950/40 backdrop-blur-[2px] flex items-center justify-center p-4"
          >
            <div className="bg-white border border-slate-200 rounded-2xl shadow-xl px-6 py-5 flex items-center gap-3.5 max-w-xs w-full">
              <div className="w-6 h-6 rounded-full border-2 border-slate-200 border-t-sky-600 animate-spin shrink-0" />
              <span className="text-sm font-bold text-slate-800">{loadingStatus}</span>
            </div>
          </div>
        )}
      </>
    );
  }

  const direction = config?.direction || siteSettings.defaultDirection || 'rtl';

  const isBookRestrictedForSubscriber = Boolean(
    !adminToken &&
      subscriber &&
      config &&
      config.id !== 'sample-arabic-calligraphy-book' &&
      evaluateBookAccessForSubscriber(config.programId, subscriber, courseSchedule) === null
  );

  if (isBookRestrictedForSubscriber) {
    return (
      <div
        dir="rtl"
        className="min-h-screen flex items-center justify-center bg-[#F8FAFC] p-4"
      >
        <div className="max-w-md w-full bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-4 shadow-sm">
          <div className="w-12 h-12 rounded-2xl bg-sky-50 text-sky-600 flex items-center justify-center mx-auto">
            <BookOpen className="w-6 h-6" />
          </div>
          <div className="space-y-1.5">
            <h2 className="text-lg font-bold text-slate-900">
              هذا الكتاب مخصص لبرنامج آخر
            </h2>
            <p className="text-sm text-slate-600">
              لا يظهر هذا الكتاب ضمن البرنامج المسجّل عليه حالياً
              {subscriberProgramLabel ? ` (${subscriberProgramLabel})` : ''}.
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigate('/library')}
            className="w-full py-2.5 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 cursor-pointer"
          >
            العودة إلى مكتبة الكتب
          </button>
        </div>
      </div>
    );
  }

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
            {/* Right Zone: Back to Library (or Admin) + Logo + Book Title */}
            <div className="flex items-center gap-2 sm:gap-3 min-w-0">
              <button
                type="button"
                onClick={() => navigate(subscriber ? '/library' : adminToken ? '/admin' : '/')}
                title={subscriber ? 'العودة إلى مكتبة الكتب' : 'العودة إلى لوحة الإدارة'}
                aria-label="العودة"
                className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-xl border border-slate-200 text-slate-700 hover:text-slate-900 hover:bg-slate-50 text-xs font-semibold transition-colors shrink-0 cursor-pointer"
              >
                <ArrowRight className="w-4 h-4" />
                <span className="hidden sm:inline">{subscriber ? 'المكتبة' : 'الإدارة'}</span>
              </button>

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
                {subscriber ? (
                  <p className="hidden md:block text-[11px] text-slate-500 truncate -mt-0.5">
                    {subscriber.name}
                  </p>
                ) : isGuestTrialReader ? (
                  <div className="flex items-center gap-2 -mt-0.5">
                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-800">
                      نسخة تجريبية مجانية
                    </span>
                    <button
                      type="button"
                      onClick={() => navigate('/?page=login')}
                      className="text-[10px] font-bold text-sky-700 hover:text-sky-900 underline cursor-pointer"
                    >
                      سجّل لحفظ تقدمك
                    </button>
                  </div>
                ) : null}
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
                <button
                  type="button"
                  onClick={handleSubscriberLogout}
                  className="text-xs font-semibold underline shrink-0 cursor-pointer"
                >
                  تسجيل خروج
                </button>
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
              onSelectHotspot={openHotspotModal}
            />
          )}
        </section>
      </main>

      {/* Icon-Only Social Channels Footer */}
      {!isFullscreen && <SocialFooter socialLinks={siteSettings.socialLinks} />}

      <HotspotModal
        key={activeHotspot?.id || 'closed'}
        hotspot={activeHotspot}
        videoLessons={videoLessons}
        matchingSubjects={matchingSubjects}
        dictationSubjects={dictationSubjects}
        pronunciationSubjects={pronunciationSubjects}
        catchSubjects={catchSubjects}
        writingSubjects={writingSubjects}
        courseSchedule={courseSchedule}
        subscriber={subscriber}
        subscriberToken={subscriberToken}
        adminToken={adminToken}
        onClose={closeHotspotModal}
      />

      {loadingStatus && (
        <div
          dir="rtl"
          role="status"
          aria-live="polite"
          className="fixed inset-0 z-[70] bg-slate-950/35 backdrop-blur-[2px] flex items-center justify-center p-4"
        >
          <div className="bg-white border border-slate-200 rounded-2xl shadow-xl px-6 py-5 flex items-center gap-3.5 max-w-xs w-full">
            <div className="w-6 h-6 rounded-full border-2 border-slate-200 border-t-sky-600 animate-spin shrink-0" />
            <span className="text-sm font-bold text-slate-800">{loadingStatus}</span>
          </div>
        </div>
      )}
    </div>
  );
}
