import { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import {
  Activity,
  AlertTriangle,
  Award,
  BookOpen,
  BookPlus,
  Check,
  ClipboardCheck,
  Copy,
  Crosshair,
  Database,
  Edit3,
  ExternalLink,
  Film,
  Globe,
  KeyRound,
  Keyboard,
  Languages,
  Layers,
  Loader2,
  Lock,
  Mic,
  PenTool,
  Pencil,
  Plus,
  Puzzle,
  RefreshCw,
  Save,
  Search,
  Send,
  ShieldCheck,
  ShoppingBag,
  SlidersHorizontal,
  Trash2,
  Upload,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import type {
  BookSummary,
  CatchLessonSubject,
  CourseScheduleData,
  DictationLessonSubject,
  FlipbookConfig,
  HotspotItem,
  MatchingLessonSubject,
  PronunciationLessonSubject,
  ReadingDirection,
  SiteSettings,
  SocialIconKey,
  SubscriberRegistrant,
  VideoLesson,
  WritingLessonSubject,
} from '../types/flipbook';
import {
  APPS_SCRIPT_MANIFEST_SNIPPET,
  buildGoogleAppsScriptCode,
} from '../utils/appsScriptTemplate';
import {
  DEFAULT_BOOK_CATEGORIES,
  fetchBookMetaFromSheets,
  getBookAvailableLangs,
  getBookMetaLocal,
  saveBookMetaToSheets,
  type BookLangFilter,
  type BookMetaMap,
} from '../utils/bookMeta';
import type { ExerciseDynamicItem } from '../utils/exerciseTranslations';
import { resolvePdfFetchUrl } from '../utils/mediaLinks';
import { loadPdfFromBytes, renderPdfPageToImage } from '../utils/pdfEngine';
import ExerciseTranslationsPanel from './ExerciseTranslationsPanel';
import {
  checkMediaLink,
  claimAdminPasscode,
  deleteBookFromSheets,
  fetchAdminStatus,
  fetchAvailablePrograms,
  fetchBookByIdFromSheets,
  fetchBooksFromSheets,
  fetchRegistrantsAdmin,
  initSheetsStructure,
  loginAdminPasscode,
  pingSheetsConnection,
  saveBookToSheets,
  saveHotspotsToSheets,
  saveSettingsToSheets,
  uploadMediaToDrive,
  type AdminAuthStatus,
} from '../utils/sheetsClient';
import { fetchCatchSubjects } from '../utils/catchClient';
import { fetchDictationSubjects } from '../utils/dictationClient';
import { fetchMatchingSubjects } from '../utils/matchingClient';
import { fetchPronunciationSubjects } from '../utils/pronunciationClient';
import { fetchWritingSubjects } from '../utils/writingClient';
import {
  PROGRAM_COLOR_META,
  buildProgramBookMap,
  findBookForProgram,
  normalizeSubscriberIdKey,
  parseBookAccess,
  resolveCourseProgram,
  serializeBookAccess,
  type BookAccessMode,
} from '../utils/courseSchedule';
import { fetchCourseSchedule } from '../utils/scheduleClient';
import { fetchVideoLessons } from '../utils/videoClient';
import FlipbookStage from './FlipbookStage';
import HotspotEditor from './HotspotEditor';
import HotspotModal from './HotspotModal';
import ResilientImage from './ResilientImage';
import SocialFooter from './SocialFooter';

const AiUsageMonitorPanel = lazy(() => import('./AiUsageMonitorPanel'));
const CatchAdminTab = lazy(() => import('./CatchAdminTab'));
const DictationAdminTab = lazy(() => import('./DictationAdminTab'));
const MatchingAdminTab = lazy(() => import('./MatchingAdminTab'));
const ProgramsScheduleAdminTab = lazy(() => import('./ProgramsScheduleAdminTab'));
const PronunciationAdminTab = lazy(() => import('./PronunciationAdminTab'));
const SubscribersAdminTab = lazy(() => import('./SubscribersAdminTab'));
const TelegramAdminTab = lazy(() => import('./TelegramAdminTab'));
const VideoLessonsAdminTab = lazy(() => import('./VideoLessonsAdminTab'));
const WritingAdminTab = lazy(() => import('./WritingAdminTab'));
const MarkingAdminTab = lazy(() => import('./MarkingAdminTab'));
const PortalAdminTab = lazy(() => import('./PortalAdminTab'));
const HomeContentAdminTab = lazy(() => import('./HomeContentAdminTab'));
const ReportsCertificatesAdminTab = lazy(() => import('./ReportsCertificatesAdminTab'));
const StoreAdminTab = lazy(() => import('./StoreAdminTab'));

const DRAFT_STORAGE_PREFIX = 'flipbook_draft_hotspots:';

function readHotspotsDraft(bookId: string): HotspotItem[] | null {
  try {
    const raw = window.localStorage.getItem(`${DRAFT_STORAGE_PREFIX}${bookId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as HotspotItem[]) : null;
  } catch {
    return null;
  }
}

function writeHotspotsDraft(bookId: string, hotspots: HotspotItem[]): void {
  try {
    window.localStorage.setItem(`${DRAFT_STORAGE_PREFIX}${bookId}`, JSON.stringify(hotspots));
  } catch {
    // ignore storage quota errors
  }
}

function clearHotspotsDraft(bookId: string): void {
  try {
    window.localStorage.removeItem(`${DRAFT_STORAGE_PREFIX}${bookId}`);
  } catch {
    // ignore
  }
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const idx = result.indexOf(',');
      resolve(idx >= 0 ? result.slice(idx + 1) : result);
    };
    reader.onerror = () => reject(new Error('تعذر قراءة الملف'));
    reader.readAsDataURL(file);
  });
}

interface AdminWorkspaceProps {
  adminToken: string | null;
  onSetAdminToken: (token: string | null) => void;
  activeConfig: FlipbookConfig | null;
  activePdfDoc: PDFDocumentProxy | null;
  activeNumPages: number;
  activeRenderedPages: Record<number, string>;
  siteSettings: SiteSettings;
  onSiteSettingsChange: (next: SiteSettings) => void;
  onActivateBook: (
    config: FlipbookConfig,
    pdfDoc: PDFDocumentProxy,
    numPages: number,
    aspectRatio: number
  ) => void;
  onUpdateHotspots: (hotspots: HotspotItem[]) => void;
  onNavigateReader: (bookId?: string) => void;
  onNavigateLibrary: () => void;
  onNavigateStandaloneMarking?: () => void;
  onNavigateStore?: () => void;
}

type AdminTab = 'books' | 'editor' | 'programs' | 'subscribers' | 'video' | 'matching' | 'dictation' | 'pronunciation' | 'catch' | 'writing' | 'marking' | 'portal' | 'homeContent' | 'telegram' | 'ai' | 'reports' | 'store' | 'display' | 'settings';

export default function AdminWorkspace({
  adminToken,
  onSetAdminToken,
  activeConfig,
  activePdfDoc,
  activeNumPages,
  activeRenderedPages,
  siteSettings,
  onSiteSettingsChange,
  onActivateBook,
  onUpdateHotspots,
  onNavigateReader,
  onNavigateLibrary,
  onNavigateStandaloneMarking,
  onNavigateStore,
}: AdminWorkspaceProps) {
  const [authStatus, setAuthStatus] = useState<AdminAuthStatus | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [passcodeInput, setPasscodeInput] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);

  const [tab, setTab] = useState<AdminTab>('books');
  const [scriptUrlOverride, setScriptUrlOverride] = useState('');
  const [scriptSecretForTemplate, setScriptSecretForTemplate] = useState('');
  const [copiedScript, setCopiedScript] = useState(false);
  const [copiedManifest, setCopiedManifest] = useState(false);
  const [copiedLinkId, setCopiedLinkId] = useState<string | null>(null);
  const [copiedLibraryLink, setCopiedLibraryLink] = useState(false);
  const [settingsDraft, setSettingsDraft] = useState<SiteSettings>(siteSettings);
  const [logoUploading, setLogoUploading] = useState(false);

  useEffect(() => {
    if (tab !== 'display') {
      setSettingsDraft(siteSettings);
    }
  }, [siteSettings, tab]);

  const [sheetsBooks, setSheetsBooks] = useState<BookSummary[]>([]);
  const [sheetsBusy, setSheetsBusy] = useState(false);
  const [openingBookTitle, setOpeningBookTitle] = useState<string | null>(null);
  const [openingBookStage, setOpeningBookStage] = useState<string>('');
  const [statusBanner, setStatusBanner] = useState<{
    type: 'success' | 'error' | 'info';
    text: string;
  } | null>(null);

  // Book form state
  const [editingBookId, setEditingBookId] = useState<string | null>(null);
  const [bookIdInput, setBookIdInput] = useState('');
  const [bookTitleInput, setBookTitleInput] = useState('');
  const [bookSubtitleInput, setBookSubtitleInput] = useState('');
  const [bookAuthorInput, setBookAuthorInput] = useState('');
  const [bookCoverUrlInput, setBookCoverUrlInput] = useState('');
  const [coverUploading, setCoverUploading] = useState(false);
  const [bookPdfUrlInput, setBookPdfUrlInput] = useState('');
  const [bookDirectionInput, setBookDirectionInput] = useState<ReadingDirection>('rtl');
  const [bookAccessMode, setBookAccessMode] = useState<BookAccessMode>('general');
  const [bookAccessProgramId, setBookAccessProgramId] = useState('');
  const [bookAccessStudentIds, setBookAccessStudentIds] = useState<string[]>([]);
  const [bookStudentSearch, setBookStudentSearch] = useState('');
  const [bookManualStudentId, setBookManualStudentId] = useState('');
  const [bookRegistrants, setBookRegistrants] = useState<SubscriberRegistrant[]>([]);
  const [bookRegistrantsLoading, setBookRegistrantsLoading] = useState(false);
  const [bookRegistrantsLoaded, setBookRegistrantsLoaded] = useState(false);
  const [bookPublishedInput, setBookPublishedInput] = useState(true);
  const [bookMetaMap, setBookMetaMap] = useState<BookMetaMap>(() => getBookMetaLocal());
  const [bookCategoryInput, setBookCategoryInput] = useState('عام');
  const [bookPrimaryLangInput, setBookPrimaryLangInput] = useState<BookLangFilter>('all');
  const [bookIsPublicTrialInput, setBookIsPublicTrialInput] = useState(false);
  const [bookEnPdfInput, setBookEnPdfInput] = useState('');
  const [bookEnTitleInput, setBookEnTitleInput] = useState('');
  const [bookThPdfInput, setBookThPdfInput] = useState('');
  const [bookThTitleInput, setBookThTitleInput] = useState('');
  const [booksSearch, setBooksSearch] = useState('');
  const [booksFilterCat, setBooksFilterCat] = useState('all');
  const [booksFilterLang, setBooksFilterLang] = useState<'all' | 'ar' | 'en' | 'th'>('all');
  const [booksFilterStatus, setBooksFilterStatus] = useState<'all' | 'published' | 'draft'>('all');
  const [editorSubTab, setEditorSubTab] = useState<'canvas' | 'translations'>('canvas');
  const [availablePrograms, setAvailablePrograms] = useState<string[]>([]);
  const [courseSchedule, setCourseSchedule] = useState<CourseScheduleData | null>(null);
  const [videoLessons, setVideoLessons] = useState<VideoLesson[]>([]);
  const [matchingSubjects, setMatchingSubjects] = useState<MatchingLessonSubject[]>([]);
  const [dictationSubjects, setDictationSubjects] = useState<DictationLessonSubject[]>([]);
  const [pronunciationSubjects, setPronunciationSubjects] = useState<PronunciationLessonSubject[]>([]);
  const [catchSubjects, setCatchSubjects] = useState<CatchLessonSubject[]>([]);
  const [writingSubjects, setWritingSubjects] = useState<WritingLessonSubject[]>([]);
  const [pdfCheckBusy, setPdfCheckBusy] = useState(false);
  const [pdfCheckResult, setPdfCheckResult] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);

  // Editor & draft state
  const [editorPage, setEditorPage] = useState(1);
  const [previewHotspot, setPreviewHotspot] = useState<HotspotItem | null>(null);
  const [previewBookOpen, setPreviewBookOpen] = useState(false);
  const [previewBookSinglePage, setPreviewBookSinglePage] = useState(false);
  const [localRendered, setLocalRendered] = useState<Record<number, string>>({});
  const [hasUnsavedHotspots, setHasUnsavedHotspots] = useState(false);
  const [pendingDraftRestore, setPendingDraftRestore] = useState<{
    bookId: string;
    hotspots: HotspotItem[];
  } | null>(null);
  const [pendingLeaveAction, setPendingLeaveAction] = useState<(() => void) | null>(null);
  const [scriptSupportsUpload, setScriptSupportsUpload] = useState<boolean | null>(null);

  const mergedRendered = useMemo(
    () => ({ ...activeRenderedPages, ...localRendered }),
    [activeRenderedPages, localRendered]
  );


  // Ensure current editor page (and neighbors when previewing the full book) are rendered
  useEffect(() => {
    if (tab !== 'editor' || !activePdfDoc || activeNumPages === 0) return;
    const candidates = previewBookOpen
      ? [editorPage - 1, editorPage, editorPage + 1, editorPage + 2]
      : [editorPage];
    const missing = candidates.filter(
      (p) => p >= 1 && p <= activeNumPages && !mergedRendered[p]
    );
    if (missing.length === 0) return;

    let cancelled = false;
    void Promise.all(
      missing.map(async (p) => {
        try {
          const url = await renderPdfPageToImage(activePdfDoc, p, 960);
          if (!cancelled) {
            setLocalRendered((prev) => (prev[p] ? prev : { ...prev, [p]: url }));
          }
        } catch {
          // ignore
        }
      })
    );
    return () => {
      cancelled = true;
    };
  }, [tab, previewBookOpen, activePdfDoc, activeNumPages, editorPage, mergedRendered]);

  const handleSessionExpired = useCallback(
    (message?: string) => {
      setAuthError(
        message || 'انتهت صلاحية جلسة المشرف. يرجى إدخال كلمة المرور للمتابعة.'
      );
      onSetAdminToken(null);
    },
    [onSetAdminToken]
  );

  const checkAuth = useCallback(
    async (tokenOverride?: string | null) => {
      const effectiveToken = tokenOverride !== undefined ? tokenOverride : adminToken;
      setAuthLoading(true);
      try {
        const status = await fetchAdminStatus(effectiveToken);
        setAuthStatus(status);
        if (!status.isAuthenticated && effectiveToken) {
          handleSessionExpired('انتهت جلسة المشرف. يرجى تسجيل الدخول مجدداً.');
        }
      } catch {
        setAuthError('تعذر الاتصال بخادم التحقق');
      } finally {
        setAuthLoading(false);
      }
    },
    [adminToken, handleSessionExpired]
  );

  useEffect(() => {
    void checkAuth();
  }, [checkAuth]);

  const refreshBooks = useCallback(async () => {
    if (!adminToken) return;
    setSheetsBusy(true);
    try {
      const res = await fetchBooksFromSheets(adminToken);
      if (res.reauthRequired) {
        handleSessionExpired(res.error);
        return;
      }
      if (res.success && Array.isArray(res.books)) {
        setSheetsBooks(res.books);
      }
      if (res.success && res.settings) {
        onSiteSettingsChange(res.settings);
        setSettingsDraft(res.settings);
      }
      const metaLoaded = await fetchBookMetaFromSheets();
      setBookMetaMap(metaLoaded);
    } catch {
      // keep existing list if temporary error
    } finally {
      setSheetsBusy(false);
    }
  }, [adminToken, handleSessionExpired, onSiteSettingsChange]);

  useEffect(() => {
    if (authStatus?.isAuthenticated && adminToken) {
      void refreshBooks();
      void fetchAvailablePrograms(adminToken)
        .then((res) => {
          if (res.success && Array.isArray(res.programs)) {
            setAvailablePrograms(
              Array.from(new Set(res.programs.map((p) => p.id).filter(Boolean)))
            );
          }
        })
        .catch(() => {
          // ignore
        });
      void fetchVideoLessons()
        .then((res) => {
          if (res.success) setVideoLessons(res.lessons);
        })
        .catch(() => {
          // ignore
        });
      void fetchMatchingSubjects()
        .then((res) => {
          if (res.success) setMatchingSubjects(res.subjects);
        })
        .catch(() => {
          // ignore
        });
      void fetchDictationSubjects()
        .then((res) => {
          if (res.success) setDictationSubjects(res.subjects);
        })
        .catch(() => {
          // ignore
        });
      void fetchPronunciationSubjects()
        .then((res) => {
          if (res.success) setPronunciationSubjects(res.subjects);
        })
        .catch(() => {
          // ignore
        });
      void fetchCatchSubjects()
        .then((res) => {
          if (res.success) setCatchSubjects(res.subjects);
        })
        .catch(() => {
          // ignore
        });
      void fetchWritingSubjects()
        .then((res) => {
          if (res.success) setWritingSubjects(res.subjects);
        })
        .catch(() => {
          // ignore
        });
      void fetchCourseSchedule()
        .then((res) => {
          if (res.success && res.schedule) setCourseSchedule(res.schedule);
        })
        .catch(() => {
          // ignore
        });
    }
  }, [authStatus?.isAuthenticated, adminToken, refreshBooks]);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    if (!passcodeInput.trim()) return;
    try {
      const token = authStatus?.needsSetup
        ? await claimAdminPasscode(passcodeInput.trim())
        : await loginAdminPasscode(passcodeInput.trim());
      onSetAdminToken(token);
      setPasscodeInput('');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'فشل التحقق');
    }
  };

  const loadRegistrantsForBookPicker = useCallback(async () => {
    if (!adminToken || bookRegistrantsLoading) return;
    setBookRegistrantsLoading(true);
    try {
      const res = await fetchRegistrantsAdmin(adminToken);
      if (res.reauthRequired) {
        handleSessionExpired(res.error);
        return;
      }
      if (res.success) {
        setBookRegistrants(res.registrants);
        setBookRegistrantsLoaded(true);
      }
    } finally {
      setBookRegistrantsLoading(false);
    }
  }, [adminToken, bookRegistrantsLoading, handleSessionExpired]);

  useEffect(() => {
    if (tab === 'books' && adminToken && !bookRegistrantsLoaded && bookAccessMode === 'students') {
      void loadRegistrantsForBookPicker();
    }
  }, [tab, adminToken, bookRegistrantsLoaded, bookAccessMode, loadRegistrantsForBookPicker]);

  const programBookMapForForm = useMemo(
    () => buildProgramBookMap(sheetsBooks, courseSchedule, editingBookId || undefined),
    [sheetsBooks, courseSchedule, editingBookId]
  );

  const resetBookForm = () => {
    setEditingBookId(null);
    setBookIdInput('');
    setBookTitleInput('');
    setBookSubtitleInput('');
    setBookAuthorInput('');
    setBookCoverUrlInput('');
    setBookPdfUrlInput('');
    setBookDirectionInput('rtl');
    setBookAccessMode('general');
    setBookAccessProgramId('');
    setBookAccessStudentIds([]);
    setBookStudentSearch('');
    setBookManualStudentId('');
    setBookPublishedInput(true);
    setBookCategoryInput('عام');
    setBookPrimaryLangInput('all');
    setBookIsPublicTrialInput(false);
    setBookEnPdfInput('');
    setBookEnTitleInput('');
    setBookThPdfInput('');
    setBookThTitleInput('');
    setPdfCheckResult(null);
  };

  const handleStartEditBook = (book: BookSummary) => {
    const parsed = parseBookAccess(book.programId, courseSchedule);
    const meta = bookMetaMap[book.id];
    setEditingBookId(book.id);
    setBookIdInput(book.id);
    setBookTitleInput(book.title);
    setBookSubtitleInput(book.subtitle || '');
    setBookAuthorInput(book.author || '');
    setBookCoverUrlInput(book.coverUrl || '');
    setBookPdfUrlInput(book.pdfUrl || '');
    setBookDirectionInput(book.direction || 'rtl');
    setBookAccessMode(parsed.mode);
    setBookAccessProgramId(parsed.mode === 'program' ? parsed.programId || '' : '');
    setBookAccessStudentIds(parsed.mode === 'students' ? parsed.studentIds || [] : []);
    setBookStudentSearch('');
    setBookManualStudentId('');
    setBookPublishedInput(book.published);
    setBookCategoryInput(meta?.category || 'عام');
    setBookPrimaryLangInput(meta?.primaryLang || 'all');
    setBookIsPublicTrialInput(Boolean(meta?.isPublicTrial));
    setBookEnPdfInput(meta?.editions?.en?.pdfUrl || '');
    setBookEnTitleInput(meta?.editions?.en?.title || '');
    setBookThPdfInput(meta?.editions?.th?.pdfUrl || '');
    setBookThTitleInput(meta?.editions?.th?.title || '');
    setPdfCheckResult(null);
    setStatusBanner({
      type: 'info',
      text: `جارٍ تعديل بيانات الكتاب "${book.title}". عدّل الحقول ثم اضغط تحديث.`,
    });
  };

  const handleCheckPdfLink = async () => {
    if (!adminToken || !bookPdfUrlInput.trim()) return;
    setPdfCheckBusy(true);
    setPdfCheckResult(null);
    try {
      const res = await checkMediaLink(adminToken, bookPdfUrlInput.trim(), 'pdf');
      if (res.reauthRequired) {
        handleSessionExpired(res.error);
        return;
      }
      setPdfCheckResult({
        ok: res.ok,
        text: res.ok
          ? res.message || 'رابط PDF صالح ويعمل للمشتركين.'
          : res.error || 'تعذر فتح الملف من الرابط.',
      });
    } catch {
      setPdfCheckResult({ ok: false, text: 'تعذر فحص الرابط' });
    } finally {
      setPdfCheckBusy(false);
    }
  };

  const handleSaveBook = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminToken) return;
    const cleanTitle = bookTitleInput.trim();
    if (!cleanTitle) {
      setStatusBanner({ type: 'error', text: 'يرجى كتابة عنوان الكتاب' });
      return;
    }

    if (bookAccessMode === 'program') {
      if (!bookAccessProgramId.trim()) {
        setStatusBanner({
          type: 'error',
          text: 'يرجى اختيار برنامج واحد من القائمة المنسدلة أو تحويل الكتاب إلى «عام للجميع».',
        });
        return;
      }
      const conflict = findBookForProgram(
        sheetsBooks,
        bookAccessProgramId,
        courseSchedule,
        editingBookId || undefined
      );
      if (conflict) {
        const progName = courseSchedule
          ? resolveCourseProgram(courseSchedule, bookAccessProgramId).name
          : bookAccessProgramId;
        setStatusBanner({
          type: 'error',
          text: `البرنامج «${progName}» مرتبط مسبقاً بكتاب «${conflict.title}». فك الارتباط من الكتاب الآخر أولاً للحفاظ على علاقة 1 لـ 1.`,
        });
        return;
      }
    }

    if (bookAccessMode === 'students' && bookAccessStudentIds.length === 0) {
      setStatusBanner({
        type: 'error',
        text: 'يرجى اختيار مشترك واحد على الأقل بالـ ID أو تغيير صلاحية الكتاب.',
      });
      return;
    }

    const serializedAccess = serializeBookAccess({
      mode: bookAccessMode,
      programId: bookAccessMode === 'program' ? bookAccessProgramId.trim() : undefined,
      studentIds: bookAccessMode === 'students' ? bookAccessStudentIds : undefined,
    });

    const generatedId =
      editingBookId ||
      bookIdInput.trim() ||
      `book-${Date.now().toString(36)}`;

    const summary: BookSummary = {
      id: generatedId,
      title: cleanTitle,
      subtitle: bookSubtitleInput.trim(),
      author: bookAuthorInput.trim(),
      coverUrl: bookCoverUrlInput.trim(),
      pdfUrl: bookPdfUrlInput.trim(),
      direction: bookDirectionInput,
      programId: serializedAccess,
      published: bookPublishedInput,
      updatedAt: new Date().toISOString(),
    };

    setSheetsBusy(true);
    setStatusBanner(null);
    try {
      const res = await saveBookToSheets(adminToken, summary, scriptUrlOverride);
      if (res.reauthRequired) {
        handleSessionExpired(res.error);
        return;
      }
      if (!res.success) {
        setStatusBanner({
          type: 'error',
          text: res.error || 'تأكد من ربط Google Sheets أولاً في تبويب الإعدادات',
        });
        return;
      }
      const nextMetaMap: BookMetaMap = {
        ...bookMetaMap,
        [generatedId]: {
          category: bookCategoryInput.trim() || 'عام',
          primaryLang: bookPrimaryLangInput,
          isPublicTrial: bookIsPublicTrialInput,
          editions:
            bookEnPdfInput.trim() ||
            bookEnTitleInput.trim() ||
            bookThPdfInput.trim() ||
            bookThTitleInput.trim()
              ? {
                  en:
                    bookEnPdfInput.trim() || bookEnTitleInput.trim()
                      ? {
                          pdfUrl: bookEnPdfInput.trim(),
                          title: bookEnTitleInput.trim(),
                          direction: 'ltr',
                        }
                      : undefined,
                  th:
                    bookThPdfInput.trim() || bookThTitleInput.trim()
                      ? {
                          pdfUrl: bookThPdfInput.trim(),
                          title: bookThTitleInput.trim(),
                          direction: 'ltr',
                        }
                      : undefined,
                }
              : undefined,
        },
      };
      setBookMetaMap(nextMetaMap);
      await saveBookMetaToSheets(adminToken, nextMetaMap);
      setStatusBanner({
        type: 'success',
        text: editingBookId
          ? `تم تحديث بيانات الكتاب "${cleanTitle}" وتصنيفه والنسخ اللغوية.`
          : `تم حفظ الكتاب "${cleanTitle}" وتصنيفه والنسخ اللغوية.`,
      });
      resetBookForm();
      await refreshBooks();
    } catch (err) {
      setStatusBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'تعذر حفظ الكتاب في Google Sheets',
      });
    } finally {
      setSheetsBusy(false);
    }
  };

  const handleOpenBookInEditor = async (book: BookSummary) => {
    setStatusBanner(null);
    setPendingDraftRestore(null);
    setPendingLeaveAction(null);
    setSheetsBusy(true);
    setOpeningBookTitle(book.title);
    setOpeningBookStage('جارٍ جلب بيانات الكتاب والنقاط التفاعلية...');
    try {
      const sheetRes = await fetchBookByIdFromSheets(book.id, adminToken, scriptUrlOverride);
      if (sheetRes.reauthRequired) {
        handleSessionExpired(sheetRes.error);
        return;
      }
      const hotspots = sheetRes.success && sheetRes.book ? sheetRes.book.hotspots : [];
      const pdfLink = (sheetRes.book?.pdfUrl || book.pdfUrl || '').trim();

      if (!pdfLink) {
        setStatusBanner({
          type: 'info',
          text: `تم اختيار "${book.title}". أضف رابط PDF للكتاب من تبويب «إدارة الكتب» أو ارفع PDF محلياً للمعاينة المؤقتة.`,
        });
        setTab('editor');
        return;
      }

      setOpeningBookStage('جارٍ تحميل ملف PDF من المصدر...');
      const fetchUrl = resolvePdfFetchUrl(pdfLink);
      const pdfRes = await fetch(fetchUrl);
      if (!pdfRes.ok) {
        throw new Error('تعذر جلب ملف PDF من الرابط؛ تأكد أن مشاركة Drive مضبوطة على "أي شخص لديه الرابط"');
      }
      const buffer = await pdfRes.arrayBuffer();
      setOpeningBookStage('جارٍ تجهيز الصفحات داخل المحرر...');
      const loaded = await loadPdfFromBytes(new Uint8Array(buffer));
      setLocalRendered({});
      setEditorPage(1);
      setHasUnsavedHotspots(false);

      const savedDraft = readHotspotsDraft(book.id);
      if (savedDraft && JSON.stringify(savedDraft) !== JSON.stringify(hotspots)) {
        setPendingDraftRestore({ bookId: book.id, hotspots: savedDraft });
      }

      onActivateBook(
        {
          id: book.id,
          title: book.title,
          subtitle: book.subtitle,
          author: book.author,
          coverUrl: book.coverUrl,
          direction: book.direction,
          programId: book.programId || '',
          pdfSourceType: 'url',
          pdfUrl: pdfLink,
          published: book.published,
          hotspots,
          updatedAt: new Date().toISOString(),
        },
        loaded.doc,
        loaded.numPages,
        loaded.aspectRatio
      );
      setTab('editor');
    } catch (err) {
      setStatusBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'تعذر فتح الكتاب في المحرر',
      });
    } finally {
      setSheetsBusy(false);
      setOpeningBookTitle(null);
      setOpeningBookStage('');
    }
  };

  const handleUploadLocalPdfForEditor = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setSheetsBusy(true);
    setStatusBanner(null);
    setPendingDraftRestore(null);
    try {
      const buffer = await file.arrayBuffer();
      const loaded = await loadPdfFromBytes(new Uint8Array(buffer));
      setLocalRendered({});
      setEditorPage(1);
      setHasUnsavedHotspots(false);
      const isExistingSheetBook =
        Boolean(activeConfig?.id) &&
        activeConfig?.id !== 'sample-arabic-calligraphy-book' &&
        sheetsBooks.some((b) => b.id === activeConfig?.id);
      onActivateBook(
        {
          id: isExistingSheetBook && activeConfig ? activeConfig.id : `local-${Date.now().toString(36)}`,
          title: isExistingSheetBook && activeConfig ? activeConfig.title : file.name.replace(/\.pdf$/i, ''),
          subtitle: isExistingSheetBook && activeConfig ? activeConfig.subtitle : 'معاينة محلية مؤقتة',
          author: isExistingSheetBook && activeConfig ? activeConfig.author : '',
          direction: isExistingSheetBook && activeConfig ? activeConfig.direction : 'rtl',
          pdfSourceType: 'local',
          pdfFileName: file.name,
          published: activeConfig?.published ?? true,
          hotspots: isExistingSheetBook && activeConfig ? activeConfig.hotspots : [],
          updatedAt: new Date().toISOString(),
        },
        loaded.doc,
        loaded.numPages,
        loaded.aspectRatio
      );
      setStatusBanner({
        type: 'info',
        text: `تم فتح "${file.name}" للمعاينة المؤقتة على جهازك فقط. لمشاركته مع المشتركين، أضفه برابط Google Drive في تبويب «إدارة الكتب».`,
      });
    } catch (err) {
      setStatusBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'تعذر قراءة ملف PDF',
      });
    } finally {
      setSheetsBusy(false);
    }
  };

  const handleSaveHotspotsNow = async (): Promise<boolean> => {
    if (!adminToken || !activeConfig) return false;
    const isRegisteredBook = sheetsBooks.some((b) => b.id === activeConfig.id);
    if (activeConfig.pdfSourceType === 'local' && !isRegisteredBook) {
      setStatusBanner({
        type: 'error',
        text: 'هذا الكتاب مفتوح كمعاينة محلية فقط. أضفه أولاً مع رابط PDF من Google Drive في تبويب «إدارة الكتب» ثم افتحه لحفظ التفاعلات.',
      });
      return false;
    }
    setSheetsBusy(true);
    setStatusBanner(null);
    try {
      const res = await saveHotspotsToSheets(
        adminToken,
        activeConfig.id,
        activeConfig.hotspots,
        scriptUrlOverride
      );
      if (res.reauthRequired) {
        handleSessionExpired(res.error);
        return false;
      }
      if (!res.success) {
        setStatusBanner({
          type: 'error',
          text: res.error || 'تعذر حفظ التفاعلات في Google Sheets',
        });
        return false;
      }
      clearHotspotsDraft(activeConfig.id);
      setHasUnsavedHotspots(false);
      setPendingDraftRestore(null);
      setPendingLeaveAction(null);
      setStatusBanner({
        type: 'success',
        text: `تم حفظ ${res.savedCount ?? activeConfig.hotspots.length} نقطة تفاعلية في Google Sheets بنجاح.`,
      });
      return true;
    } catch (err) {
      setStatusBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'تعذر حفظ التفاعلات في Google Sheets',
      });
      return false;
    } finally {
      setSheetsBusy(false);
    }
  };

  const handleEditorHotspotsChange = (nextHotspots: HotspotItem[]) => {
    onUpdateHotspots(nextHotspots);
    setHasUnsavedHotspots(true);
    if (activeConfig?.id) {
      writeHotspotsDraft(activeConfig.id, nextHotspots);
    }
  };

  const handleUploadMediaFromEditor = async (
    file: File
  ): Promise<{ url: string | null; error?: string }> => {
    if (!adminToken) return { url: null, error: 'يرجى تسجيل الدخول أولاً' };
    if (file.size > 2.8 * 1024 * 1024) {
      return {
        url: null,
        error: 'حجم الملف يتجاوز ٢.٨ ميجابايت. ارفعه على Google Drive مباشرة ثم ألصق رابطه.',
      };
    }
    try {
      const base64Data = await fileToBase64(file);
      const effectiveFolderId = (settingsDraft.driveFolderId || siteSettings.driveFolderId || '').trim();
      const res = await uploadMediaToDrive(
        adminToken,
        {
          fileName: file.name,
          mimeType: file.type || 'application/octet-stream',
          base64Data,
          ...(effectiveFolderId ? { folderId: effectiveFolderId } : {}),
        },
        scriptUrlOverride
      );
      if (res.reauthRequired) {
        handleSessionExpired(res.error);
        return { url: null, error: res.error };
      }
      if (!res.success) {
        if ((res.error || '').includes('Unknown POST action')) {
          setScriptSupportsUpload(false);
          return {
            url: null,
            error:
              'نسخة Apps Script الحالية لا تدعم الرفع المباشر. انسخ الكود المحدّث من تبويب «ربط Google Sheets» وانشره مرة واحدة.',
          };
        }
        return { url: null, error: res.error || 'تعذر الرفع إلى Google Drive' };
      }
      setScriptSupportsUpload(true);
      return { url: res.viewUrl || res.directUrl || null };
    } catch (err) {
      return {
        url: null,
        error: err instanceof Error ? err.message : 'فشل رفع الملف',
      };
    }
  };

  const handleCheckMediaFromEditor = async (
    url: string,
    kind: 'image' | 'audio' | 'model3d'
  ): Promise<{ ok: boolean; message: string }> => {
    if (!adminToken) return { ok: false, message: 'يرجى تسجيل الدخول أولاً' };
    const res = await checkMediaLink(adminToken, url, kind);
    if (res.reauthRequired) {
      handleSessionExpired(res.error);
      return { ok: false, message: res.error || 'انتهت الجلسة' };
    }
    return {
      ok: res.ok,
      message: res.ok ? res.message || 'الرابط صالح' : res.error || 'تعذر فتح الرابط',
    };
  };

  const runWithUnsavedGuard = (action: () => void) => {
    if (hasUnsavedHotspots && tab === 'editor') {
      setPendingLeaveAction(() => action);
      return;
    }
    action();
  };

  const handleDeleteBook = async (bookId: string) => {
    if (!adminToken) return;
    setSheetsBusy(true);
    try {
      const res = await deleteBookFromSheets(adminToken, bookId, scriptUrlOverride);
      if (res.reauthRequired) {
        handleSessionExpired(res.error);
        return;
      }
      if (res.success) {
        setStatusBanner({ type: 'success', text: 'تم حذف الكتاب ونقاطه التفاعلية من الجدول.' });
        await refreshBooks();
      } else {
        setStatusBanner({ type: 'error', text: res.error || 'تعذر الحذف' });
      }
    } catch (err) {
      setStatusBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'تعذر حذف الكتاب',
      });
    } finally {
      setSheetsBusy(false);
    }
  };

  const handleCopySubscriberLink = async (bookId: string) => {
    const link = `${window.location.origin}/read?book=${encodeURIComponent(bookId)}`;
    await navigator.clipboard.writeText(link);
    setCopiedLinkId(bookId);
    setTimeout(() => setCopiedLinkId(null), 2000);
  };

  const handleTestSheets = async () => {
    if (!adminToken) return;
    setSheetsBusy(true);
    setStatusBanner(null);
    try {
      const res = await pingSheetsConnection(adminToken, scriptUrlOverride);
      if (res.reauthRequired) {
        handleSessionExpired(res.error);
        return;
      }
      if (res.success) {
        setScriptSupportsUpload(Boolean(res.supportsUpload));
        setStatusBanner({
          type: 'success',
          text: `الاتصال ناجح! عدد الكتب المسجلة حالياً: ${res.booksCount ?? 0}${
            res.supportsUpload ? ' · الرفع المباشر لـ Drive مفعّل' : ' · حدّث كود Apps Script لتفعيل الرفع المباشر لـ Drive'
          }`,
        });
        await refreshBooks();
      } else {
        setStatusBanner({
          type: 'error',
          text: res.error || 'فشل الاتصال بالرابط، تأكد من نشر السكربت بصلاحية Anyone',
        });
      }
    } catch (err) {
      setStatusBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'فشل الاتصال بـ Google Sheets',
      });
    } finally {
      setSheetsBusy(false);
    }
  };

  const handleInitSheets = async () => {
    if (!adminToken) return;
    setSheetsBusy(true);
    setStatusBanner(null);
    try {
      const res = await initSheetsStructure(adminToken, scriptUrlOverride);
      if (res.reauthRequired) {
        handleSessionExpired(res.error);
        return;
      }
      if (res.success) {
        setStatusBanner({
          type: 'success',
          text:
            res.message ||
            'تم إنشاء أوراق النظام بنجاح (Books, Hotspots, Settings, ID registrants, فيديو_الأسئلة, فيديو_الإجابات, فيديو_التصحيح).',
        });
      } else {
        setStatusBanner({ type: 'error', text: res.error || 'تعذر تهيئة الأوراق' });
      }
    } catch (err) {
      setStatusBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'تعذر تهيئة أوراق Google Sheets',
      });
    } finally {
      setSheetsBusy(false);
    }
  };

  const appsScriptCode = useMemo(
    () => buildGoogleAppsScriptCode(scriptSecretForTemplate),
    [scriptSecretForTemplate]
  );

  const handleCopyAppsScript = async () => {
    await navigator.clipboard.writeText(appsScriptCode);
    setCopiedScript(true);
    setTimeout(() => setCopiedScript(false), 2500);
  };

  if (authLoading) {
    return (
      <div dir="rtl" className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-6">
        <div className="flex items-center gap-3 text-slate-600 text-sm">
          <div className="w-5 h-5 rounded-full border-2 border-slate-300 border-t-sky-600 animate-spin" />
          <span>جارٍ التحقق من صلاحية المشرف...</span>
        </div>
      </div>
    );
  }

  if (!authStatus?.isAuthenticated) {
    return (
      <div dir="rtl" className="min-h-screen bg-[#F8FAFC] flex flex-col justify-center items-center p-4">
        <div className="w-full max-w-md bg-white rounded-2xl border border-slate-200 p-7 shadow-sm space-y-6">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-2 text-xs font-semibold text-sky-700">
              <Lock className="w-4 h-4" />
              <span>بوابة المشرف والإعدادات</span>
            </div>
            <h1 className="text-xl font-bold text-slate-900">
              {authStatus?.needsSetup
                ? 'إعداد كلمة مرور المشرف لأول مرة'
                : 'تسجيل دخول المشرف'}
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed">
              {authStatus?.needsSetup
                ? 'اختر كلمة مرور خاصة بك لحماية صفحة الإعدادات ومحرر الكتب. عند النشر على Vercel يجب إضافتها في متغير ADMIN_PASSCODE.'
                : 'أدخل كلمة مرور المشرف للوصول إلى إدارة الكتب، محرر التفاعلات، وربط Google Sheets.'}
            </p>
          </div>

          {authStatus?.serverlessUnconfiguredAuth && (
            <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 leading-relaxed">
              <strong>تنبيه Vercel:</strong> لم يقرأ الخادم متغير <span className="font-mono">ADMIN_PASSCODE</span> بعد. تأكد من إضافته في{' '}
              <span className="font-mono">Vercel → Settings → Environment Variables</span> لبيئة{' '}
              <span className="font-mono">Production</span> ثم عمل <strong>Redeploy</strong>؛ وإلا ستنتهي الجلسة بعد ثوانٍ بين دوال الخادم.
            </div>
          )}

          {authError && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
              {authError}
            </div>
          )}

          <form onSubmit={handleAuthSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                كلمة المرور
              </label>
              <div className="relative">
                <KeyRound className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  required
                  minLength={4}
                  value={passcodeInput}
                  onChange={(e) => setPasscodeInput(e.target.value)}
                  placeholder="٤ أحرف أو أرقام على الأقل"
                  className="w-full pr-10 pl-3 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-sky-600"
                />
              </div>
            </div>
            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 transition-colors cursor-pointer"
            >
              {authStatus?.needsSetup ? 'حفظ والدخول إلى الإعدادات' : 'دخول'}
            </button>
          </form>

          <div className="pt-4 border-t border-slate-100 text-center">
            <button
              type="button"
              onClick={() => onNavigateReader(activeConfig?.id)}
              className="text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
            >
              العودة إلى صفحة قراءة الكتاب
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div dir="rtl" className="min-h-screen flex flex-col bg-[#F8FAFC] text-slate-900">
      {/* Top Bar Contract: 3 zones */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          <span className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
            لوحة تحكم المكتبة
          </span>

          <nav className="flex items-center gap-4 sm:gap-6 text-xs sm:text-sm font-medium overflow-x-auto">
            <button
              type="button"
              onClick={() => runWithUnsavedGuard(() => setTab('books'))}
              className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                tab === 'books'
                  ? 'border-sky-600 text-slate-900 font-semibold'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              إدارة الكتب
            </button>
            <button
              type="button"
              onClick={() => setTab('editor')}
              className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                tab === 'editor'
                  ? 'border-sky-600 text-slate-900 font-semibold'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              محرر التفاعلات
            </button>
            <button
              type="button"
              onClick={() => runWithUnsavedGuard(() => setTab('programs'))}
              className={`inline-flex items-center gap-1.5 py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                tab === 'programs'
                  ? 'border-sky-600 text-slate-900 font-semibold'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>البرامج والجدول</span>
            </button>
            <button
              type="button"
              onClick={() => runWithUnsavedGuard(() => setTab('subscribers'))}
              className={`inline-flex items-center gap-1.5 py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                tab === 'subscribers'
                  ? 'border-sky-600 text-slate-900 font-semibold'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>المشتركين</span>
            </button>
            <button
              type="button"
              onClick={() => runWithUnsavedGuard(() => setTab('video'))}
              className={`inline-flex items-center gap-1.5 py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                tab === 'video'
                  ? 'border-sky-600 text-slate-900 font-semibold'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              <Film className="w-3.5 h-3.5" />
              <span>الفيديو التفاعلي</span>
            </button>
            <button
              type="button"
              onClick={() => runWithUnsavedGuard(() => setTab('matching'))}
              className={`inline-flex items-center gap-1.5 py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                tab === 'matching'
                  ? 'border-sky-600 text-slate-900 font-semibold'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              <Puzzle className="w-3.5 h-3.5" />
              <span>مطابقة الكلمات</span>
            </button>
            <button
              type="button"
              onClick={() => runWithUnsavedGuard(() => setTab('dictation'))}
              className={`inline-flex items-center gap-1.5 py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                tab === 'dictation'
                  ? 'border-indigo-600 text-slate-900 font-semibold'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              <Keyboard className="w-3.5 h-3.5" />
              <span>الإملاء والترتيب</span>
            </button>
            <button
              type="button"
              onClick={() => runWithUnsavedGuard(() => setTab('pronunciation'))}
              className={`inline-flex items-center gap-1.5 py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                tab === 'pronunciation'
                  ? 'border-teal-600 text-slate-900 font-semibold'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              <Mic className="w-3.5 h-3.5" />
              <span>النطق والمفردات</span>
            </button>
            <button
              type="button"
              onClick={() => runWithUnsavedGuard(() => setTab('catch'))}
              className={`inline-flex items-center gap-1.5 py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                tab === 'catch'
                  ? 'border-sky-600 text-slate-900 font-semibold'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              <Crosshair className="w-3.5 h-3.5" />
              <span>تحدي الصيد</span>
            </button>
            <button
              type="button"
              onClick={() => runWithUnsavedGuard(() => setTab('writing'))}
              className={`inline-flex items-center gap-1.5 py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                tab === 'writing'
                  ? 'border-violet-600 text-slate-900 font-semibold'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              <PenTool className="w-3.5 h-3.5" />
              <span>الكتابة AR</span>
            </button>
            <button
              type="button"
              onClick={() => runWithUnsavedGuard(() => setTab('marking'))}
              className={`inline-flex items-center gap-1.5 py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                tab === 'marking'
                  ? 'border-emerald-600 text-slate-900 font-semibold'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              <ClipboardCheck className="w-3.5 h-3.5" />
              <span>التصحيح والمتابعة</span>
            </button>
            <button
              type="button"
              onClick={() => runWithUnsavedGuard(() => setTab('portal'))}
              className={`inline-flex items-center gap-1.5 py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                tab === 'portal'
                  ? 'border-emerald-600 text-slate-900 font-semibold'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              <Globe className="w-3.5 h-3.5" />
              <span>الصفحة العامة والتسجيل</span>
            </button>
            <button
              type="button"
              onClick={() => runWithUnsavedGuard(() => setTab('homeContent'))}
              className={`inline-flex items-center gap-1.5 py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                tab === 'homeContent'
                  ? 'border-indigo-600 text-slate-900 font-semibold'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>محتوى الرئيسية</span>
            </button>
            <button
              type="button"
              onClick={() => runWithUnsavedGuard(() => setTab('telegram'))}
              className={`inline-flex items-center gap-1.5 py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                tab === 'telegram'
                  ? 'border-sky-600 text-slate-900 font-semibold'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              <Send className="w-3.5 h-3.5" />
              <span>تيليغرام</span>
            </button>
            <button
              type="button"
              onClick={() => runWithUnsavedGuard(() => setTab('ai'))}
              className={`inline-flex items-center gap-1.5 py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                tab === 'ai'
                  ? 'border-sky-600 text-slate-900 font-semibold'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              <Activity className="w-3.5 h-3.5" />
              <span>مراقب الذكاء</span>
            </button>
            <button
              type="button"
              onClick={() => runWithUnsavedGuard(() => setTab('reports'))}
              className={`inline-flex items-center gap-1.5 py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                tab === 'reports'
                  ? 'border-sky-600 text-slate-900 font-semibold'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              <Award className="w-3.5 h-3.5" />
              <span>التقارير والشهادات</span>
            </button>
            <button
              type="button"
              onClick={() => runWithUnsavedGuard(() => setTab('store'))}
              className={`inline-flex items-center gap-1.5 py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                tab === 'store'
                  ? 'border-sky-600 text-slate-900 font-semibold'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              <ShoppingBag className="w-3.5 h-3.5" />
              <span>المتجر</span>
            </button>
            <button
              type="button"
              onClick={() => runWithUnsavedGuard(() => setTab('display'))}
              className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                tab === 'display'
                  ? 'border-sky-600 text-slate-900 font-semibold'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              إعدادات العرض والموقع
            </button>
            <button
              type="button"
              onClick={() => runWithUnsavedGuard(() => setTab('settings'))}
              className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                tab === 'settings'
                  ? 'border-sky-600 text-slate-900 font-semibold'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              ربط Google Sheets
            </button>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => runWithUnsavedGuard(() => onNavigateLibrary())}
              className="hidden sm:inline-flex px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-xl hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              المكتبة العامة
            </button>
            <button
              type="button"
              onClick={() => runWithUnsavedGuard(() => onNavigateReader(activeConfig?.id))}
              className="px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-slate-900 rounded-xl hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              معاينة صفحة المشترك
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 space-y-6">
        {statusBanner && (
          <div
            className={`p-4 rounded-xl border text-sm flex items-center justify-between gap-4 ${
              statusBanner.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : statusBanner.type === 'error'
                  ? 'bg-red-50 border-red-200 text-red-700'
                  : 'bg-sky-50 border-sky-200 text-sky-800'
            }`}
          >
            <span>{statusBanner.text}</span>
            <button
              type="button"
              onClick={() => setStatusBanner(null)}
              className="text-xs underline shrink-0 cursor-pointer"
            >
              إخفاء
            </button>
          </div>
        )}

        {/* TAB 1: BOOKS MANAGER */}
        {tab === 'books' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Add / Edit Book Form */}
            <form
              onSubmit={handleSaveBook}
              className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-6 space-y-4"
            >
              <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2">
                  <BookPlus className="w-5 h-5 text-sky-600" />
                  <h2 className="text-base font-bold text-slate-900">
                    {editingBookId ? 'تعديل بيانات الكتاب' : 'إضافة كتاب جديد'}
                  </h2>
                </div>
                {editingBookId && (
                  <button
                    type="button"
                    onClick={resetBookForm}
                    className="text-xs font-semibold text-slate-600 hover:text-slate-900 underline cursor-pointer"
                  >
                    إلغاء التعديل
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    عنوان الكتاب *
                  </label>
                  <input
                    type="text"
                    required
                    value={bookTitleInput}
                    onChange={(e) => setBookTitleInput(e.target.value)}
                    placeholder="مثال: كراسة خط النسخ"
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:border-sky-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    معرّف الرابط (اختياري)
                  </label>
                  <input
                    type="text"
                    dir="ltr"
                    readOnly={Boolean(editingBookId)}
                    value={bookIdInput}
                    onChange={(e) => setBookIdInput(e.target.value.replace(/\s+/g, '-'))}
                    placeholder="naskh-level-1"
                    className={`w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono focus:outline-none focus:border-sky-600 ${
                      editingBookId ? 'bg-slate-50 text-slate-500' : ''
                    }`}
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700">
                  رابط ملف PDF (من Google Drive أو رابط مباشر) *
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    dir="ltr"
                    required
                    value={bookPdfUrlInput}
                    onChange={(e) => {
                      setBookPdfUrlInput(e.target.value);
                      setPdfCheckResult(null);
                    }}
                    placeholder="https://drive.google.com/file/d/.../view"
                    className="flex-1 px-3 py-2 rounded-lg border border-slate-200 text-xs focus:outline-none focus:border-sky-600"
                  />
                  <button
                    type="button"
                    disabled={pdfCheckBusy || !bookPdfUrlInput.trim()}
                    onClick={() => void handleCheckPdfLink()}
                    className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer shrink-0"
                  >
                    <ShieldCheck className="w-3.5 h-3.5 text-sky-600" />
                    <span>{pdfCheckBusy ? 'يفحص...' : 'فحص الرابط'}</span>
                  </button>
                </div>
                {pdfCheckResult && (
                  <div
                    className={`p-2.5 rounded-lg text-xs border ${
                      pdfCheckResult.ok
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                        : 'bg-red-50 border-red-200 text-red-700'
                    }`}
                  >
                    {pdfCheckResult.text}
                  </div>
                )}
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-slate-700">
                    صورة غلاف الكتاب (تظهر في مكتبة الكتب — اختياري)
                  </label>
                  <label className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:text-emerald-900 cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    <span>{coverUploading ? 'جارٍ الرفع...' : 'رفع غلاف لـ Drive'}</span>
                    <input
                      type="file"
                      accept="image/*"
                      disabled={coverUploading}
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        e.target.value = '';
                        if (!file) return;
                        setCoverUploading(true);
                        try {
                          const res = await handleUploadMediaFromEditor(file);
                          if (res.url) {
                            setBookCoverUrlInput(res.url);
                            setStatusBanner({
                              type: 'success',
                              text: 'تم رفع صورة غلاف الكتاب إلى Google Drive.',
                            });
                          } else if (res.error) {
                            setStatusBanner({ type: 'error', text: res.error });
                          }
                        } finally {
                          setCoverUploading(false);
                        }
                      }}
                      className="hidden"
                    />
                  </label>
                </div>
                <div className="flex items-center gap-2">
                  {bookCoverUrlInput && (
                    <div className="w-11 h-11 rounded-lg border border-slate-200 bg-slate-50 overflow-hidden shrink-0">
                      <ResilientImage
                        src={bookCoverUrlInput}
                        alt="معاينة الغلاف"
                        compactFallback
                        className="w-full h-full object-cover"
                      />
                    </div>
                  )}
                  <input
                    type="text"
                    dir="ltr"
                    value={bookCoverUrlInput}
                    onChange={(e) => setBookCoverUrlInput(e.target.value)}
                    placeholder="https://drive.google.com/file/d/.../view"
                    className="flex-1 px-3 py-2 rounded-lg border border-slate-200 text-xs focus:outline-none focus:border-sky-600"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    وصف مختصر
                  </label>
                  <input
                    type="text"
                    value={bookSubtitleInput}
                    onChange={(e) => setBookSubtitleInput(e.target.value)}
                    placeholder="كتاب تعليمي للمستوى الأول"
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:border-sky-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    اتجاه فتح الصفحات
                  </label>
                  <select
                    value={bookDirectionInput}
                    onChange={(e) => setBookDirectionInput(e.target.value as ReadingDirection)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm bg-white focus:outline-none focus:border-sky-600"
                  >
                    <option value="rtl">عربي — من اليمين لليسار (RTL)</option>
                    <option value="ltr">إنجليزي — من اليسار لليمين (LTR)</option>
                  </select>
                </div>
              </div>

              {/* Category + Primary Language + Multi-Language PDF Editions */}
              <div className="p-3.5 rounded-xl bg-sky-50/50 border border-sky-200 space-y-3">
                <div className="flex items-center gap-1.5 text-xs font-bold text-sky-900">
                  <Languages className="w-4 h-4 text-sky-600" />
                  <span>التصنيف والنسخ اللغوية للكتاب (PDF)</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      تصنيف الكتاب
                    </label>
                    <input
                      type="text"
                      list="book-categories-list"
                      value={bookCategoryInput}
                      onChange={(e) => setBookCategoryInput(e.target.value)}
                      placeholder="مثال: تأسيس، خط النسخ..."
                      className="w-full px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs focus:outline-none focus:border-sky-600"
                    />
                    <datalist id="book-categories-list">
                      {DEFAULT_BOOK_CATEGORIES.map((cat) => (
                        <option key={cat} value={cat} />
                      ))}
                    </datalist>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      لغة الكتاب الرئيسية
                    </label>
                    <select
                      value={bookPrimaryLangInput}
                      onChange={(e) => setBookPrimaryLangInput(e.target.value as BookLangFilter)}
                      className="w-full px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold focus:outline-none focus:border-sky-600"
                    >
                      <option value="all">متعدد / يظهر لجميع اللغات</option>
                      <option value="ar">عربي فقط (AR)</option>
                      <option value="en">إنجليزي فقط (EN)</option>
                      <option value="th">تايلاندي فقط (TH)</option>
                    </select>
                  </div>
                </div>

                <div className="space-y-2 pt-1 border-t border-sky-200/70">
                  <p className="text-[11px] text-slate-600">
                    اختياري: أضف رابط PDF منفصل لكل لغة ليفتح للمشترك الكتاب المناسب للغته تلقائياً (بنفس النقاط التفاعلية):
                  </p>
                  <div className="grid grid-cols-1 gap-2 bg-white rounded-lg border border-slate-200 p-2.5">
                    <div className="text-[11px] font-bold text-slate-800">النسخة الإنجليزية (EN)</div>
                    <input
                      type="text"
                      value={bookEnTitleInput}
                      onChange={(e) => setBookEnTitleInput(e.target.value)}
                      placeholder="عنوان الكتاب بالإنجليزية (اختياري)"
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs"
                    />
                    <input
                      type="text"
                      dir="ltr"
                      value={bookEnPdfInput}
                      onChange={(e) => setBookEnPdfInput(e.target.value)}
                      placeholder="English PDF URL (Drive or direct link)"
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs"
                    />
                  </div>
                  <div className="grid grid-cols-1 gap-2 bg-white rounded-lg border border-slate-200 p-2.5">
                    <div className="text-[11px] font-bold text-slate-800">النسخة التايلاندية (TH)</div>
                    <input
                      type="text"
                      value={bookThTitleInput}
                      onChange={(e) => setBookThTitleInput(e.target.value)}
                      placeholder="عنوان الكتاب بالتايلاندية (اختياري)"
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs"
                    />
                    <input
                      type="text"
                      dir="ltr"
                      value={bookThPdfInput}
                      onChange={(e) => setBookThPdfInput(e.target.value)}
                      placeholder="Thai PDF URL (Drive or direct link)"
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs"
                    />
                  </div>
                </div>

                <label className="flex items-start gap-2.5 p-2.5 rounded-xl bg-amber-50/80 border border-amber-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={bookIsPublicTrialInput}
                    onChange={(e) => setBookIsPublicTrialInput(e.target.checked)}
                    className="mt-0.5 accent-amber-600"
                  />
                  <div className="space-y-0.5">
                    <span className="block text-[11px] font-bold text-amber-900">
                      كتاب تجريبي / إعلاني عام (يفتح للجميع بدون تسجيل دخول)
                    </span>
                    <span className="block text-[10px] text-amber-800/80">
                      أي زائر يملك رابط الكتاب يمكنه التصفح والنقر على التفاعلات وتجربة التمارين دون حفظ إجابات.
                    </span>
                  </div>
                </label>
              </div>


              {/* 3-Mode Book Access Control (General / Strict 1-to-1 Program / Specific Student IDs) */}
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-800 inline-flex items-center gap-1.5">
                    <Layers className="w-3.5 h-3.5 text-sky-600" />
                    <span>صلاحية عرض الكتاب للمشتركين</span>
                  </span>
                </div>

                {/* Mode Selector */}
                <div className="grid grid-cols-3 gap-1.5 bg-white p-1 rounded-xl border border-slate-200">
                  {(
                    [
                      { id: 'general', label: 'عام للجميع', icon: Globe },
                      { id: 'program', label: 'برنامج (1 لـ 1)', icon: Layers },
                      { id: 'students', label: 'مشتركين بالـ ID', icon: UserCheck },
                    ] as const
                  ).map((opt) => {
                    const Icon = opt.icon;
                    const active = bookAccessMode === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          setBookAccessMode(opt.id);
                          if (opt.id === 'students' && !bookRegistrantsLoaded) {
                            void loadRegistrantsForBookPicker();
                          }
                        }}
                        className={`inline-flex items-center justify-center gap-1 px-2 py-2 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                          active
                            ? opt.id === 'general'
                              ? 'bg-slate-900 text-white'
                              : opt.id === 'program'
                                ? 'bg-sky-600 text-white'
                                : 'bg-amber-600 text-white'
                            : 'text-slate-600 hover:bg-slate-100'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">{opt.label}</span>
                      </button>
                    );
                  })}
                </div>

                {bookAccessMode === 'general' && (
                  <p className="text-[11px] text-slate-600 bg-white border border-slate-200 rounded-lg px-3 py-2">
                    يظهر هذا الكتاب لجميع المشتركين داخل قسم <strong>«المكتبة العامة»</strong>.
                  </p>
                )}

                {bookAccessMode === 'program' && (() => {
                  const programs = courseSchedule?.programs || [];
                  const linkedCount = programs.filter((p) => {
                    const owner = programBookMapForForm[p.id];
                    return Boolean(owner) || p.id === bookAccessProgramId;
                  }).length;
                  const unlinkedPrograms = programs.filter(
                    (p) => !programBookMapForForm[p.id] && p.id !== bookAccessProgramId
                  );
                  const selectedProg = programs.find((p) => p.id === bookAccessProgramId) || null;
                  const selectedColor = selectedProg
                    ? PROGRAM_COLOR_META[selectedProg.color || 'emerald'] || PROGRAM_COLOR_META.emerald
                    : null;

                  return (
                    <div className="space-y-2.5">
                      {programs.length > 0 ? (
                        <>
                          <div className="space-y-1">
                            <label className="block text-[11px] font-semibold text-slate-700">
                              اختر برنامجاً واحداً فقط (علاقة 1 لـ 1 مع الكتاب):
                            </label>
                            <select
                              value={bookAccessProgramId}
                              onChange={(e) => setBookAccessProgramId(e.target.value)}
                              className={`w-full px-3 py-2 rounded-lg border text-xs font-semibold transition-colors ${
                                bookAccessProgramId
                                  ? 'border-sky-500 bg-sky-50 text-sky-950'
                                  : 'border-slate-300 bg-white text-slate-800'
                              }`}
                            >
                              <option value="">— اختر البرنامج —</option>
                              {programs.map((prog) => {
                                const otherBook = programBookMapForForm[prog.id];
                                const isCurrent = prog.id === bookAccessProgramId;
                                const isTaken = Boolean(otherBook);
                                return (
                                  <option
                                    key={prog.id}
                                    value={prog.id}
                                    disabled={isTaken}
                                    style={
                                      isCurrent
                                        ? { backgroundColor: '#e0f2fe', color: '#0c4a6e', fontWeight: 700 }
                                        : isTaken
                                          ? { backgroundColor: '#fef3c7', color: '#92400e' }
                                          : { backgroundColor: '#ffffff', color: '#0f172a' }
                                    }
                                  >
                                    {isCurrent
                                      ? `★ ${prog.name} — (مرتبط بهذا الكتاب)`
                                      : isTaken
                                        ? `✓ ${prog.name} — (مرتبط بكتاب: ${otherBook.title})`
                                        : `○ ${prog.name} — (متاح)`}
                                  </option>
                                );
                              })}
                            </select>
                          </div>

                          {selectedProg && selectedColor ? (
                            <div
                              className={`flex items-center justify-between gap-2 px-3 py-2 rounded-lg border text-xs font-bold ${selectedColor.badgeCls}`}
                            >
                              <span className="inline-flex items-center gap-1.5 min-w-0">
                                <Check className="w-3.5 h-3.5 shrink-0" />
                                <span className={`w-2 h-2 rounded-full shrink-0 ${selectedColor.dotCls}`} />
                                <span className="truncate">مربوط بهذا الكتاب: {selectedProg.name}</span>
                              </span>
                              <button
                                type="button"
                                onClick={() => setBookAccessProgramId('')}
                                className="text-[11px] font-semibold underline shrink-0 cursor-pointer"
                              >
                                فك الربط
                              </button>
                            </div>
                          ) : (
                            <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-1.5">
                              لم يتم تحديد برنامج بعد — اختر برنامجاً متاحاً (○) من القائمة أعلاه.
                            </p>
                          )}

                          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 pt-0.5">
                            <span>
                              البرامج المحدَّد لها كتب:{' '}
                              <strong className="text-slate-900 tabular-nums">
                                {linkedCount} من {programs.length}
                              </strong>
                            </span>
                            <span className="inline-flex items-center gap-2 text-[10px]">
                              <span>○ متاح</span>
                              <span className="text-amber-700">✓ مرتبط بكتاب آخر</span>
                              <span className="text-sky-700">★ هذا الكتاب</span>
                            </span>
                          </div>

                          {unlinkedPrograms.length > 0 && (
                            <div className="text-[10px] text-slate-500 bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 leading-relaxed">
                              <strong className="text-slate-700">برامج بدون كتاب بعد:</strong>{' '}
                              {unlinkedPrograms.map((p) => p.name).join('، ')}
                            </div>
                          )}
                        </>
                      ) : (
                        <input
                          type="text"
                          value={bookAccessProgramId}
                          onChange={(e) => setBookAccessProgramId(e.target.value)}
                          placeholder="أضف البرامج أولاً من تبويب «البرامج والجدول» أو اكتب معرّف البرنامج"
                          className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs"
                        />
                      )}
                    </div>
                  );
                })()}

                {bookAccessMode === 'students' && (() => {
                  const q = bookStudentSearch.trim().toLowerCase();
                  const filteredRegs = bookRegistrants.filter(
                    (r) =>
                      !q ||
                      r.name.toLowerCase().includes(q) ||
                      r.id.toLowerCase().includes(q)
                  );
                  const regByKey = new Map(
                    bookRegistrants.map((r) => [normalizeSubscriberIdKey(r.id), r])
                  );

                  const toggleStudent = (rawId: string) => {
                    const key = normalizeSubscriberIdKey(rawId);
                    if (!key) return;
                    setBookAccessStudentIds((prev) => {
                      const exists = prev.some((x) => normalizeSubscriberIdKey(x) === key);
                      return exists
                        ? prev.filter((x) => normalizeSubscriberIdKey(x) !== key)
                        : [...prev, rawId.trim()];
                    });
                  };

                  return (
                    <div className="space-y-2.5">
                      <p className="text-[11px] text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-3 py-1.5">
                        يظهر هذا الكتاب للمشتركين المحددين فقط في قسم <strong>«كتب خاصة بك»</strong> (سواء كانوا في برنامج أو بدون برنامج).
                      </p>

                      {bookAccessStudentIds.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {bookAccessStudentIds.map((sid) => {
                            const reg = regByKey.get(normalizeSubscriberIdKey(sid));
                            return (
                              <span
                                key={sid}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-amber-100 border border-amber-300 text-amber-950 text-[11px] font-semibold"
                              >
                                <span className="font-mono">{sid}</span>
                                {reg?.name && <span className="max-w-[100px] truncate">— {reg.name}</span>}
                                <button
                                  type="button"
                                  onClick={() => toggleStudent(sid)}
                                  className="text-amber-700 hover:text-red-700 cursor-pointer"
                                  aria-label="إزالة المشترك"
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              </span>
                            );
                          })}
                        </div>
                      )}

                      <div className="flex gap-1.5">
                        <div className="relative flex-1">
                          <Search className="w-3.5 h-3.5 text-slate-400 pointer-events-none absolute top-1/2 -translate-y-1/2 right-2.5" />
                          <input
                            type="text"
                            value={bookStudentSearch}
                            onChange={(e) => setBookStudentSearch(e.target.value)}
                            placeholder="بحث بالاسم أو ID..."
                            className="w-full pr-8 pl-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => void loadRegistrantsForBookPicker()}
                          disabled={bookRegistrantsLoading}
                          className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-[11px] font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer shrink-0"
                        >
                          {bookRegistrantsLoading ? 'جارٍ...' : 'تحديث'}
                        </button>
                      </div>

                      {bookRegistrants.length > 0 && (
                        <div className="max-h-40 overflow-y-auto rounded-lg border border-slate-200 bg-white divide-y divide-slate-100">
                          {filteredRegs.slice(0, 60).map((reg) => {
                            const checked = bookAccessStudentIds.some(
                              (x) => normalizeSubscriberIdKey(x) === normalizeSubscriberIdKey(reg.id)
                            );
                            return (
                              <button
                                key={reg.id}
                                type="button"
                                onClick={() => toggleStudent(reg.id)}
                                className={`w-full px-3 py-2 text-right flex items-center justify-between gap-2 text-xs transition-colors cursor-pointer ${
                                  checked ? 'bg-amber-50 text-amber-950 font-bold' : 'hover:bg-slate-50 text-slate-700'
                                }`}
                              >
                                <span className="truncate">
                                  <span className="font-mono text-[11px] text-slate-500 ml-1.5">{reg.id}</span>
                                  {reg.name}
                                </span>
                                {checked && <Check className="w-3.5 h-3.5 text-amber-700 shrink-0" />}
                              </button>
                            );
                          })}
                          {filteredRegs.length === 0 && (
                            <div className="py-4 text-center text-[11px] text-slate-400">
                              لا توجد نتائج مطابقة
                            </div>
                          )}
                        </div>
                      )}

                      <div className="flex gap-1.5 pt-0.5">
                        <input
                          type="text"
                          value={bookManualStudentId}
                          onChange={(e) => setBookManualStudentId(e.target.value)}
                          placeholder="أو أضف ID يدوياً..."
                          className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-mono"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const clean = bookManualStudentId.trim();
                            if (!clean) return;
                            const exists = bookAccessStudentIds.some(
                              (x) => normalizeSubscriberIdKey(x) === normalizeSubscriberIdKey(clean)
                            );
                            if (!exists) setBookAccessStudentIds((prev) => [...prev, clean]);
                            setBookManualStudentId('');
                          }}
                          className="px-3 py-1.5 rounded-lg bg-slate-900 text-white text-[11px] font-semibold hover:bg-slate-800 cursor-pointer shrink-0"
                        >
                          إضافة
                        </button>
                      </div>
                    </div>
                  );
                })()}
              </div>

              <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={bookPublishedInput}
                  onChange={(e) => setBookPublishedInput(e.target.checked)}
                  className="rounded border-slate-300 text-sky-600"
                />
                <span>متاح للقراءة عبر رابط المشترك</span>
              </label>

              <button
                type="submit"
                disabled={sheetsBusy}
                className="w-full py-2.5 rounded-xl bg-sky-600 text-white text-sm font-semibold hover:bg-sky-700 disabled:opacity-50 transition-colors cursor-pointer"
              >
                {sheetsBusy
                  ? 'جارٍ الحفظ...'
                  : editingBookId
                    ? 'تحديث بيانات الكتاب في Google Sheets'
                    : 'حفظ الكتاب في Google Sheets'}
              </button>
            </form>

            {/* Saved Books List */}
            <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    الكتب المسجلة في Google Sheets ({sheetsBooks.length})
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    كل كتاب له رابط قراءة خاص بالمشتركين خالٍ من أدوات التحرير
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      await navigator.clipboard.writeText(`${window.location.origin}/library`);
                      setCopiedLibraryLink(true);
                      setTimeout(() => setCopiedLibraryLink(false), 2000);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-sky-700 hover:bg-sky-50 cursor-pointer"
                  >
                    {copiedLibraryLink ? (
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>{copiedLibraryLink ? 'تم نسخ رابط المكتبة' : 'نسخ رابط المكتبة'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void refreshBooks()}
                    disabled={sheetsBusy}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${sheetsBusy ? 'animate-spin' : ''}`} />
                    <span>تحديث</span>
                  </button>
                </div>
              </div>

              {/* Library Filters Bar */}
              {sheetsBooks.length > 0 && (() => {
                const dynamicCategories = Array.from(
                  new Set([
                    ...DEFAULT_BOOK_CATEGORIES,
                    ...sheetsBooks.map((b) => bookMetaMap[b.id]?.category || 'عام'),
                  ])
                );
                const filteredBooks = sheetsBooks.filter((book) => {
                  const meta = bookMetaMap[book.id];
                  const cat = meta?.category || 'عام';
                  const langs = getBookAvailableLangs(book, bookMetaMap);
                  if (booksFilterCat !== 'all' && cat !== booksFilterCat) return false;
                  if (booksFilterLang !== 'all' && !langs.includes(booksFilterLang)) return false;
                  if (booksFilterStatus === 'published' && !book.published) return false;
                  if (booksFilterStatus === 'draft' && book.published) return false;
                  if (booksSearch.trim()) {
                    const q = booksSearch.trim().toLowerCase();
                    const hay = `${book.title} ${book.id} ${cat} ${book.subtitle || ''}`.toLowerCase();
                    if (!hay.includes(q)) return false;
                  }
                  return true;
                });
                return (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center gap-2 p-3 rounded-xl bg-slate-50 border border-slate-200">
                      <div className="relative flex-1 min-w-[160px]">
                        <Search className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="text"
                          value={booksSearch}
                          onChange={(e) => setBooksSearch(e.target.value)}
                          placeholder="بحث باسم الكتاب أو التصنيف..."
                          className="w-full pr-8 pl-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs"
                        />
                      </div>
                      <select
                        value={booksFilterCat}
                        onChange={(e) => setBooksFilterCat(e.target.value)}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700"
                      >
                        <option value="all">كل التصنيفات</option>
                        {dynamicCategories.map((c) => (
                          <option key={c} value={c}>{c}</option>
                        ))}
                      </select>
                      <select
                        value={booksFilterLang}
                        onChange={(e) => setBooksFilterLang(e.target.value as 'all' | 'ar' | 'en' | 'th')}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700"
                      >
                        <option value="all">كل اللغات</option>
                        <option value="ar">AR</option>
                        <option value="en">EN</option>
                        <option value="th">TH</option>
                      </select>
                      <select
                        value={booksFilterStatus}
                        onChange={(e) => setBooksFilterStatus(e.target.value as 'all' | 'published' | 'draft')}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700"
                      >
                        <option value="all">الكل (منشور/مسودة)</option>
                        <option value="published">منشور</option>
                        <option value="draft">مسودة</option>
                      </select>
                    </div>

                    {filteredBooks.length === 0 ? (
                      <div className="py-10 px-4 text-center rounded-xl border border-dashed border-slate-300 bg-slate-50 text-xs text-slate-500">
                        لا توجد كتب مطابقة للفلاتر الحالية.
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {filteredBooks.map((book) => {
                          const meta = bookMetaMap[book.id];
                          const cat = meta?.category || 'عام';
                          const langs = getBookAvailableLangs(book, bookMetaMap);
                          return (
                            <div
                              key={book.id}
                              className="p-4 rounded-xl border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:border-slate-300 transition-colors"
                            >
                              <div className="min-w-0 space-y-1.5">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="font-bold text-slate-900 truncate">{book.title}</span>
                                  <span className="px-2 py-0.5 rounded-md bg-indigo-50 border border-indigo-200 text-indigo-800 text-[10px] font-bold">
                                    {cat}
                                  </span>
                                  <span
                                    className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${
                                      book.published
                                        ? 'bg-emerald-50 border border-emerald-200 text-emerald-700'
                                        : 'bg-slate-100 border border-slate-200 text-slate-600'
                                    }`}
                                  >
                                    {book.published ? 'منشور' : 'مسودة'}
                                  </span>
                                  {meta?.isPublicTrial && (
                                    <span className="px-2 py-0.5 rounded-md bg-amber-50 border border-amber-300 text-amber-800 text-[10px] font-bold">
                                      تجريبي عام (بدون دخول)
                                    </span>
                                  )}
                                </div>
                                <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                                  <span className="font-mono">{book.id}</span>
                                  <span aria-hidden="true">·</span>
                                  <span className="inline-flex items-center gap-1">
                                    {langs.map((l) => (
                                      <span
                                        key={l}
                                        className="px-1.5 py-0.5 rounded bg-sky-50 border border-sky-200 text-sky-800 text-[10px] font-bold uppercase"
                                      >
                                        {l}
                                      </span>
                                    ))}
                                  </span>
                                  <span aria-hidden="true">·</span>
                                  {(() => {
                                    const access = parseBookAccess(book.programId, courseSchedule);
                                    if (access.mode === 'general') {
                                      return (
                                        <span className="px-2 py-0.5 rounded-md bg-slate-100 border border-slate-200 text-slate-700 text-[11px] font-semibold">
                                          عام للجميع
                                        </span>
                                      );
                                    }
                                    if (access.mode === 'students') {
                                      return (
                                        <span className="px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-semibold">
                                          خاص لـ {(access.studentIds || []).length} مشترك
                                        </span>
                                      );
                                    }
                                    const prog = courseSchedule
                                      ? resolveCourseProgram(courseSchedule, access.programId)
                                      : null;
                                    const color =
                                      PROGRAM_COLOR_META[prog?.color || 'emerald'] || PROGRAM_COLOR_META.emerald;
                                    return (
                                      <span
                                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-semibold ${color.badgeCls}`}
                                      >
                                        <span className={`w-1.5 h-1.5 rounded-full ${color.dotCls}`} />
                                        <span>{prog ? prog.name : access.programId}</span>
                                      </span>
                                    );
                                  })()}
                                </div>
                              </div>

                              <div className="flex flex-wrap items-center gap-2 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => void handleOpenBookInEditor(book)}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 cursor-pointer"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                  <span>تعديل التفاعلات</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleStartEditBook(book)}
                                  aria-label="تعديل بيانات الكتاب"
                                  title="تعديل بيانات الكتاب والنسخ اللغوية"
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                  <span>البيانات</span>
                                </button>
                                <button
                                  type="button"
                                  disabled={sheetsBusy || !adminToken}
                                  onClick={async () => {
                                    if (!adminToken) return;
                                    setSheetsBusy(true);
                                    try {
                                      const res = await saveBookToSheets(
                                        adminToken,
                                        { ...book, published: !book.published, updatedAt: new Date().toISOString() },
                                        scriptUrlOverride
                                      );
                                      if (res.success) {
                                        setStatusBanner({
                                          type: 'success',
                                          text: !book.published ? `تم نشر «${book.title}».` : `تم تحويل «${book.title}» إلى مسودة.`,
                                        });
                                        await refreshBooks();
                                      }
                                    } finally {
                                      setSheetsBusy(false);
                                    }
                                  }}
                                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                                >
                                  {book.published ? 'إخفاء' : 'نشر'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleCopySubscriberLink(book.id)}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                                >
                                  {copiedLinkId === book.id ? (
                                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                                  ) : (
                                    <Copy className="w-3.5 h-3.5" />
                                  )}
                                  <span>{copiedLinkId === book.id ? 'تم النسخ' : 'رابط المشترك'}</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onNavigateReader(book.id)}
                                  aria-label="فتح للمشترك"
                                  className="p-2 rounded-lg border border-slate-200 text-sky-700 hover:bg-sky-50 cursor-pointer"
                                >
                                  <ExternalLink className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleDeleteBook(book.id)}
                                  aria-label="حذف الكتاب"
                                  className="p-2 rounded-lg border border-slate-200 text-red-600 hover:bg-red-50 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })()}

              {sheetsBooks.length === 0 && (
                <div className="py-12 px-4 text-center rounded-xl border border-dashed border-slate-300 bg-slate-50 space-y-2">
                  <p className="text-sm font-medium text-slate-700">
                    لا توجد كتب مسجلة في Google Sheets بعد
                  </p>
                  <p className="text-xs text-slate-500 max-w-md mx-auto">
                    أضف أول كتاب من النموذج المجاور بعد ضبط رابط السكربت في تبويب «ربط Google Sheets»، أو جرّب التحرير مباشرة على الكتاب التجريبي في تبويب «محرر التفاعلات».
                  </p>
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 2: HOTSPOT EDITOR */}
        {tab === 'editor' && (
          <div className="space-y-4">
            {pendingLeaveAction && (
              <div className="p-4 rounded-xl bg-amber-50 border border-amber-300 text-amber-900 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-2 font-semibold">
                  <AlertTriangle className="w-4 h-4 shrink-0 text-amber-700" />
                  <span>لديك نقاط تفاعلية غير محفوظة في Google Sheets. هل تريد حفظها قبل المغادرة؟</span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={sheetsBusy}
                    onClick={async () => {
                      const next = pendingLeaveAction;
                      const ok = await handleSaveHotspotsNow();
                      if (ok) next();
                    }}
                    className="px-3 py-1.5 rounded-lg bg-sky-600 text-white font-semibold hover:bg-sky-700 cursor-pointer"
                  >
                    حفظ والمتابعة
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const next = pendingLeaveAction;
                      setHasUnsavedHotspots(false);
                      setPendingLeaveAction(null);
                      next();
                    }}
                    className="px-3 py-1.5 rounded-lg border border-amber-300 bg-white text-amber-900 font-semibold hover:bg-amber-100 cursor-pointer"
                  >
                    متابعة بدون حفظ
                  </button>
                  <button
                    type="button"
                    onClick={() => setPendingLeaveAction(null)}
                    className="px-2 py-1.5 text-amber-800 underline cursor-pointer"
                  >
                    إلغاء
                  </button>
                </div>
              </div>
            )}

            {pendingDraftRestore && activeConfig?.id === pendingDraftRestore.bookId && (
              <div className="p-4 rounded-xl bg-sky-50 border border-sky-200 text-sky-900 flex flex-wrap items-center justify-between gap-3 text-xs">
                <span>
                  توجد مسودة محلية غير محفوظة ({pendingDraftRestore.hotspots.length} نقطة) على هذا الجهاز من جلسة سابقة.
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onUpdateHotspots(pendingDraftRestore.hotspots);
                      setHasUnsavedHotspots(true);
                      setPendingDraftRestore(null);
                    }}
                    className="px-3 py-1.5 rounded-lg bg-sky-600 text-white font-semibold hover:bg-sky-700 cursor-pointer"
                  >
                    استعادة المسودة
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      clearHotspotsDraft(pendingDraftRestore.bookId);
                      setPendingDraftRestore(null);
                    }}
                    className="px-3 py-1.5 rounded-lg border border-sky-200 bg-white text-sky-900 font-semibold hover:bg-sky-100 cursor-pointer"
                  >
                    تجاهل
                  </button>
                </div>
              </div>
            )}

            {activeConfig?.pdfSourceType === 'local' && (
              <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-start gap-2.5">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
                <span>
                  <strong>معاينة محلية فقط:</strong> ملف الـ PDF المحمّل من جهازك لن يظهر للمشتركين على الأجهزة الأخرى أو بعد تحديث الصفحة. لنشره للمشتركين، سجّل الكتاب مع رابط PDF من Google Drive في تبويب «إدارة الكتب».
                </span>
              </div>
            )}

            <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="text-xs text-slate-500">الكتاب المفتوح حالياً للتحرير</div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-base font-bold text-slate-900">
                    {activeConfig?.title || 'لم يتم تحديد كتاب'}
                  </span>
                  <span className="text-xs font-mono text-slate-500">
                    ({activeConfig?.hotspots.length || 0} نقطة تفاعلية)
                  </span>
                  {hasUnsavedHotspots && (
                    <span className="text-xs font-semibold text-amber-700">
                      · تعديلات غير محفوظة
                    </span>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {sheetsBooks.length > 0 && (
                  <select
                    aria-label="التبديل إلى كتاب محفوظ"
                    disabled={Boolean(openingBookTitle) || sheetsBusy}
                    value={sheetsBooks.some((b) => b.id === activeConfig?.id) ? activeConfig?.id : ''}
                    onChange={(e) => {
                      const target = sheetsBooks.find((b) => b.id === e.target.value);
                      if (target) {
                        runWithUnsavedGuard(() => void handleOpenBookInEditor(target));
                      }
                    }}
                    className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 focus:outline-none focus:border-sky-600 disabled:opacity-50 disabled:cursor-wait"
                  >
                    <option value="">اختر كتاباً من الجدول...</option>
                    {sheetsBooks.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.title}
                      </option>
                    ))}
                  </select>
                )}

                <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer">
                  <Upload className="w-3.5 h-3.5 text-sky-600" />
                  <span>رفع PDF محلي للمعاينة</span>
                  <input
                    type="file"
                    accept="application/pdf,.pdf"
                    onChange={handleUploadLocalPdfForEditor}
                    className="hidden"
                  />
                </label>

                <button
                  type="button"
                  disabled={!activePdfDoc || !activeConfig}
                  onClick={() => setPreviewBookOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-amber-300 bg-amber-50 text-amber-900 text-xs font-bold hover:bg-amber-100 disabled:opacity-40 cursor-pointer"
                  title="معاينة الكتاب وتجربة النقاط التفاعلية دون الخروج من محرر التفاعلات"
                >
                  <BookOpen className="w-3.5 h-3.5" />
                  <span>معاينة الكتاب</span>
                </button>

                <button
                  type="button"
                  disabled={
                    sheetsBusy ||
                    !activeConfig ||
                    activeConfig.id === 'sample-arabic-calligraphy-book'
                  }
                  onClick={() => void handleSaveHotspotsNow()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-sky-600 text-white text-xs font-semibold hover:bg-sky-700 disabled:opacity-50 cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{sheetsBusy ? 'جارٍ الحفظ...' : 'حفظ التفاعلات في Google Sheets'}</span>
                </button>
              </div>
            </div>

            {scriptSupportsUpload === false && (
              <div className="p-3 rounded-xl bg-sky-50 border border-sky-200 text-xs text-sky-900">
                لتفعيل زر «رفع لـ Drive» للصور والصوتيات، انسخ الكود الخلفي الجديد من تبويب «ربط Google Sheets» وألصقه في Apps Script مع نشر نسخة جديدة (New deployment).
              </div>
            )}

            {activeConfig && (
              <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 gap-1">
                <button
                  type="button"
                  onClick={() => setEditorSubTab('canvas')}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold cursor-pointer ${
                    editorSubTab === 'canvas'
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  <Pencil className="w-3.5 h-3.5" />
                  <span>التفاعلات على الصفحات</span>
                </button>
                <button
                  type="button"
                  onClick={() => setEditorSubTab('translations')}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold cursor-pointer ${
                    editorSubTab === 'translations'
                      ? 'bg-sky-600 text-white'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  <Languages className="w-3.5 h-3.5" />
                  <span>ترجمة النقاط والبطاقات</span>
                </button>
              </div>
            )}

            {editorSubTab === 'translations' && activeConfig && adminToken ? (
              <ExerciseTranslationsPanel
                moduleKey="hotspots"
                adminToken={adminToken}
                dynamicItems={activeConfig.hotspots.flatMap<ExerciseDynamicItem>((spot) => {
                  const group = `صفحة ${spot.pageNumber}`;
                  const items: ExerciseDynamicItem[] = [];
                  if (spot.title?.trim()) {
                    items.push({
                      key: `hs_${spot.id}_title`,
                      labelAr: `عنوان النقطة (${spot.kind})`,
                      group,
                      ar: spot.title.trim(),
                    });
                  }
                  if (spot.badgeLabel?.trim()) {
                    items.push({
                      key: `hs_${spot.id}_badge`,
                      labelAr: `نص الشارة فوق الصفحة`,
                      group,
                      ar: spot.badgeLabel.trim(),
                    });
                  }
                  if (spot.description?.trim()) {
                    items.push({
                      key: `hs_${spot.id}_desc`,
                      labelAr: `الوصف / الشرح`,
                      group,
                      ar: spot.description.trim(),
                    });
                  }
                  (spot.images || []).forEach((img, idx) => {
                    if (img.caption?.trim()) {
                      items.push({
                        key: `hs_${spot.id}_img_${idx}`,
                        labelAr: `تعليق صورة #${idx + 1}`,
                        group,
                        ar: img.caption.trim(),
                      });
                    }
                  });
                  if (spot.exercise?.label?.trim()) {
                    items.push({
                      key: `hs_${spot.id}_ex_label`,
                      labelAr: `اسم رابط التمرين الخارجي`,
                      group,
                      ar: spot.exercise.label.trim(),
                    });
                  }
                  return items;
                })}
              />
            ) : activePdfDoc && activeConfig ? (
              <HotspotEditor
                adminToken={adminToken}
                numPages={activeNumPages}
                currentPage={editorPage}
                renderedPages={mergedRendered}
                hotspots={activeConfig.hotspots}
                videoLessons={videoLessons}
                matchingSubjects={matchingSubjects}
                dictationSubjects={dictationSubjects}
                pronunciationSubjects={pronunciationSubjects}
                catchSubjects={catchSubjects}
                writingSubjects={writingSubjects}
                onPageChange={setEditorPage}
                onAddHotspot={(spot) => handleEditorHotspotsChange([...activeConfig.hotspots, spot])}
                onUpdateHotspot={(updated) =>
                  handleEditorHotspotsChange(
                    activeConfig.hotspots.map((h) => (h.id === updated.id ? updated : h))
                  )
                }
                onDeleteHotspot={(id) =>
                  handleEditorHotspotsChange(activeConfig.hotspots.filter((h) => h.id !== id))
                }
                onPreviewHotspot={setPreviewHotspot}
                onUploadMedia={handleUploadMediaFromEditor}
                onCheckMedia={handleCheckMediaFromEditor}
              />
            ) : (
              <div className="p-12 text-center bg-white rounded-2xl border border-slate-200 text-slate-500 text-sm">
                اختر كتاباً من القائمة أعلاه أو من تبويب «إدارة الكتب» لبدء رسم التفاعلات.
              </div>
            )}
          </div>
        )}

        {/* TAB: PROGRAMS, CLASSROOMS, GROUPS & DAILY SCHEDULE */}
        {tab === 'programs' && adminToken && (
          <Suspense fallback={<div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">جاري تحميل البرامج والجدول...</div>}>
            <ProgramsScheduleAdminTab
              adminToken={adminToken}
              schedule={courseSchedule}
              onScheduleChange={setCourseSchedule}
              videoLessons={videoLessons}
              matchingSubjects={matchingSubjects}
              books={sheetsBooks}
              onSessionExpired={handleSessionExpired}
              onNotice={(type, text) => setStatusBanner({ type, text })}
            />
          </Suspense>
        )}

        {/* TAB: SUBSCRIBERS */}
        {tab === 'subscribers' && adminToken && (
          <Suspense fallback={<div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">جاري تحميل المشتركين...</div>}>
            <SubscribersAdminTab
              adminToken={adminToken}
              availablePrograms={availablePrograms}
              courseSchedule={courseSchedule}
              onSessionExpired={handleSessionExpired}
              onNotice={(type, text) => setStatusBanner({ type, text })}
            />
          </Suspense>
        )}

        {/* TAB: INTERACTIVE VIDEO LESSONS & CORRECTIONS */}
        {tab === 'video' && adminToken && (
          <Suspense fallback={<div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">جاري تحميل دروس الفيديو التفاعلي...</div>}>
            <VideoLessonsAdminTab
              adminToken={adminToken}
              onSessionExpired={handleSessionExpired}
              onNotice={(type, text) => setStatusBanner({ type, text })}
              onLessonsUpdated={setVideoLessons}
              onUploadMedia={handleUploadMediaFromEditor}
              onPreviewLesson={(lesson) =>
                setPreviewHotspot({
                  id: `admin-test-video-${lesson.id}`,
                  pageNumber: 1,
                  x: 0.1,
                  y: 0.1,
                  width: 0.1,
                  height: 0.1,
                  kind: 'interactive_video',
                  indicatorStyle: 'badge',
                  title: lesson.title || 'اختبار درس فيديو تفاعلي',
                  description: lesson.instruction || '',
                  videoLessonId: lesson.id,
                })
              }
            />
          </Suspense>
        )}

        {/* TAB: WORD MATCHING (وصل / answers 2) */}
        {tab === 'matching' && adminToken && (
          <Suspense fallback={<div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">جاري تحميل مطابقة الكلمات...</div>}>
            <MatchingAdminTab
              adminToken={adminToken}
              onSessionExpired={handleSessionExpired}
              onSubjectsUpdated={setMatchingSubjects}
              onUploadMedia={handleUploadMediaFromEditor}
              onPreviewExercise={(subject, exercise) =>
                setPreviewHotspot({
                  id: `admin-test-matching-${subject.id}-${exercise.exerciseNumber}`,
                  pageNumber: 1,
                  x: 0.1,
                  y: 0.1,
                  width: 0.1,
                  height: 0.1,
                  kind: 'matching',
                  indicatorStyle: 'badge',
                  title: `${subject.subjectName} — تمرين #${exercise.exerciseNumber}`,
                  description: '',
                  matchingSubjectId: subject.id,
                  matchingExerciseNumber: exercise.exerciseNumber,
                })
              }
            />
          </Suspense>
        )}

        {/* TAB: DICTATION & REORDERING (كلمات / answers 3) */}
        {tab === 'dictation' && adminToken && (
          <Suspense fallback={<div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">جاري تحميل الإملاء والترتيب...</div>}>
            <DictationAdminTab
              adminToken={adminToken}
              onSessionExpired={handleSessionExpired}
              onSubjectsUpdated={setDictationSubjects}
              onUploadMedia={async (file) => (await handleUploadMediaFromEditor(file)).url}
              onPreviewExercise={(subject, exercise) =>
                setPreviewHotspot({
                  id: `admin-test-dictation-${subject.id}-${exercise.exerciseNumber}`,
                  pageNumber: 1,
                  x: 0.1,
                  y: 0.1,
                  width: 0.1,
                  height: 0.1,
                  kind: 'dictation',
                  indicatorStyle: 'badge',
                  title: `${subject.subjectName} — تمرين #${exercise.exerciseNumber}`,
                  description: '',
                  dictationSubjectId: subject.id,
                  dictationExerciseNumber: exercise.exerciseNumber,
                })
              }
            />
          </Suspense>
        )}

        {/* TAB: PRONUNCIATION & VOCABULARY (الدروس / answers 1) */}
        {tab === 'pronunciation' && adminToken && (
          <Suspense fallback={<div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">جاري تحميل النطق والمفردات...</div>}>
            <PronunciationAdminTab
              adminToken={adminToken}
              onSessionExpired={handleSessionExpired}
              onSubjectsUpdated={setPronunciationSubjects}
              onUploadMedia={async (file) => (await handleUploadMediaFromEditor(file)).url}
              onPreviewCard={(subject, card) =>
                setPreviewHotspot({
                  id: `admin-test-pron-${subject.id}-${card.cardNumber}`,
                  pageNumber: 1,
                  x: 0.1,
                  y: 0.1,
                  width: 0.1,
                  height: 0.1,
                  kind: 'pronunciation',
                  indicatorStyle: 'badge',
                  title: `${subject.subjectName} — ${card.word}`,
                  description: '',
                  pronunciationSubjectId: subject.id,
                  pronunciationCardNumber: card.cardNumber,
                })
              }
            />
          </Suspense>
        )}

        {/* TAB: CATCH CHALLENGE AR (صيد / اجابات صيد) */}
        {tab === 'catch' && adminToken && (
          <Suspense fallback={<div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">جاري تحميل تحدي الصيد...</div>}>
            <CatchAdminTab
              adminToken={adminToken}
              subjects={catchSubjects}
              onSubjectsUpdated={setCatchSubjects}
              onUploadMedia={async (file) => (await handleUploadMediaFromEditor(file)).url}
              onPreviewExercise={(subject, exercise) =>
                setPreviewHotspot({
                  id: `admin-test-catch-${subject.id}-${exercise.exerciseNumber}`,
                  pageNumber: 1,
                  x: 0.1,
                  y: 0.1,
                  width: 0.1,
                  height: 0.1,
                  kind: 'catch',
                  indicatorStyle: 'badge',
                  title: `${subject.subjectName} — تمرين ${exercise.exerciseNumber}`,
                  description: '',
                  catchSubjectId: subject.subjectName,
                  catchExerciseNumber: exercise.exerciseNumber,
                })
              }
            />
          </Suspense>
        )}

        {/* TAB: WRITING AR (ArabicLessons / answers 4) */}
        {tab === 'writing' && adminToken && (
          <Suspense fallback={<div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">جاري تحميل الكتابة AR...</div>}>
            <WritingAdminTab
              adminToken={adminToken}
              subjects={writingSubjects}
              onSubjectsUpdated={setWritingSubjects}
              onUploadMedia={async (file) => (await handleUploadMediaFromEditor(file)).url}
              onPreviewLesson={(subject, lesson) =>
                setPreviewHotspot({
                  id: `admin-test-writing-${subject.id}-${lesson.lessonNumber}`,
                  pageNumber: 1,
                  x: 0.1,
                  y: 0.1,
                  width: 0.1,
                  height: 0.1,
                  kind: 'writing',
                  indicatorStyle: 'badge',
                  title: `${subject.subjectName} — ${lesson.title}`,
                  description: '',
                  writingSubjectId: subject.subjectName,
                  writingLessonNumber: lesson.lessonNumber,
                })
              }
            />
          </Suspense>
        )}

        {/* TAB: MARKING & CORRECTION (تصحيح_الواجبات / فيديو_التصحيح) */}
        {tab === 'marking' && adminToken && (
          <Suspense
            fallback={
              <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
                جاري تحميل منصة التصحيح والمتابعة...
              </div>
            }
          >
            <MarkingAdminTab
              adminToken={adminToken}
              onSessionExpired={handleSessionExpired}
              videoLessons={videoLessons}
              writingSubjects={writingSubjects}
              pronunciationSubjects={pronunciationSubjects}
              courseSchedule={courseSchedule}
              platformTitle={siteSettings.siteTitle}
              homeLogoUrl={siteSettings.logoUrl}
              onOpenStandalone={onNavigateStandaloneMarking}
            />
          </Suspense>
        )}

        {/* TAB: PUBLIC PORTAL & SELF-REGISTRATION */}
        {tab === 'portal' && adminToken && (
          <Suspense
            fallback={
              <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
                جاري تحميل إدارة الصفحة العامة والتسجيل...
              </div>
            }
          >
            <PortalAdminTab
              adminToken={adminToken}
              onSessionExpired={handleSessionExpired}
              courseSchedule={courseSchedule}
            />
          </Suspense>
        )}

        {/* TAB: HOME CONTENT (post-login subscriber home merged with Library) */}
        {tab === 'homeContent' && adminToken && (
          <Suspense
            fallback={
              <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
                جاري تحميل إدارة محتوى الرئيسية...
              </div>
            }
          >
            <HomeContentAdminTab
              adminToken={adminToken}
              onSessionExpired={handleSessionExpired}
              courseSchedule={courseSchedule}
              books={sheetsBooks}
            />
          </Suspense>
        )}

        {/* TAB: TELEGRAM BOT & NOTIFICATIONS */}
        {tab === 'telegram' && adminToken && (
          <Suspense fallback={<div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">جاري تحميل إعدادات تيليغرام...</div>}>
            <TelegramAdminTab
              adminToken={adminToken}
              courseSchedule={courseSchedule}
              defaultWebhookUrl={scriptUrlOverride}
              onSessionExpired={handleSessionExpired}
              onNotice={(type, text) => setStatusBanner({ type, text })}
            />
          </Suspense>
        )}

        {/* TAB: AI USAGE MONITOR & FALLBACK */}
        {tab === 'ai' && adminToken && (
          <Suspense fallback={<div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">جاري تحميل مراقب الذكاء...</div>}>
            <AiUsageMonitorPanel
              adminToken={adminToken}
              onSessionExpired={handleSessionExpired}
            />
          </Suspense>
        )}

        {/* TAB: UNIFIED REPORTS, CERTIFICATES & PDF EXPORT */}
        {tab === 'reports' && adminToken && (
          <Suspense
            fallback={
              <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
                جاري تحميل التقارير والشهادات...
              </div>
            }
          >
            <ReportsCertificatesAdminTab
              adminToken={adminToken}
              siteTitle={siteSettings.siteTitle}
              courseSchedule={courseSchedule ?? undefined}
              onSessionExpired={handleSessionExpired}
            />
          </Suspense>
        )}

        {/* TAB: ONLINE STORE (WRITING TOOLS & PORTAL PROGRAMS) */}
        {tab === 'store' && adminToken && (
          <Suspense
            fallback={
              <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
                جاري تحميل إدارة المتجر...
              </div>
            }
          >
            <StoreAdminTab
              adminToken={adminToken}
              courseSchedule={courseSchedule}
              onSessionExpired={handleSessionExpired}
              onOpenStorefront={() => {
                if (onNavigateStore) {
                  onNavigateStore();
                } else {
                  window.history.pushState({}, '', '/?page=store');
                  window.dispatchEvent(new PopStateEvent('popstate'));
                }
              }}
            />
          </Suspense>
        )}

        {/* TAB 3: DISPLAY, LOGO & SOCIAL SETTINGS */}
        {tab === 'display' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-6 bg-white rounded-2xl border border-slate-200 p-6 space-y-5">
              <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
                <SlidersHorizontal className="w-5 h-5 text-sky-600" />
                <h2 className="text-base font-bold text-slate-900">إعدادات صفحة المشترك والمكتبة</h2>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  عنوان المكتبة الرئيسي (يظهر في صفحة المكتبة)
                </label>
                <input
                  type="text"
                  value={settingsDraft.siteTitle}
                  onChange={(e) =>
                    setSettingsDraft((prev) => ({ ...prev, siteTitle: e.target.value }))
                  }
                  placeholder="مكتبة الكتب التفاعلية"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:border-sky-600"
                />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-slate-700">
                    رابط الشعار (يظهر في الشريط العلوي لصفحة الكتاب والمكتبة)
                  </label>
                  <label className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:text-emerald-900 cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    <span>{logoUploading ? 'جارٍ الرفع...' : 'رفع شعار لـ Drive'}</span>
                    <input
                      type="file"
                      accept="image/*"
                      disabled={logoUploading}
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        e.target.value = '';
                        if (!file) return;
                        setLogoUploading(true);
                        try {
                          const res = await handleUploadMediaFromEditor(file);
                          if (res.url) {
                            setSettingsDraft((prev) => ({ ...prev, logoUrl: res.url || '' }));
                            setStatusBanner({ type: 'success', text: 'تم رفع الشعار إلى Google Drive.' });
                          } else if (res.error) {
                            setStatusBanner({ type: 'error', text: res.error });
                          }
                        } finally {
                          setLogoUploading(false);
                        }
                      }}
                      className="hidden"
                    />
                  </label>
                </div>
                <div className="flex items-center gap-3">
                  {settingsDraft.logoUrl && (
                    <div className="w-11 h-11 rounded-xl border border-slate-200 bg-slate-50 overflow-hidden shrink-0">
                      <ResilientImage
                        src={settingsDraft.logoUrl}
                        alt="معاينة الشعار"
                        compactFallback
                        className="w-full h-full object-contain"
                      />
                    </div>
                  )}
                  <input
                    type="text"
                    dir="ltr"
                    value={settingsDraft.logoUrl}
                    onChange={(e) =>
                      setSettingsDraft((prev) => ({ ...prev, logoUrl: e.target.value }))
                    }
                    placeholder="https://drive.google.com/file/d/.../view"
                    className="flex-1 px-3 py-2 rounded-lg border border-slate-200 text-xs focus:outline-none focus:border-sky-600"
                  />
                </div>
              </div>

              <div className="space-y-3">
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-slate-700">
                    معرّف مجلد الإدارة والمعلم في Google Drive (اختياري)
                  </label>
                  <input
                    type="text"
                    dir="ltr"
                    value={settingsDraft.driveFolderId || ''}
                    onChange={(e) =>
                      setSettingsDraft((prev) => ({ ...prev, driveFolderId: e.target.value }))
                    }
                    placeholder="مثال: 1AbCdEfGhIjKlMnOpQrStUvWxYz أو رابط المجلد"
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs font-mono focus:outline-none focus:border-sky-600"
                  />
                  <p className="text-[11px] text-slate-500 leading-relaxed">
                    مخصص لملفات الإدارة والمعلم: الأغلفة، الصور التعليمية، تسجيلات صوت المعلم، وملفات 3D. وإن تركته فارغاً يُستخدم مجلد <span className="font-mono">Flipbook_Media</span> تلقائياً.
                  </p>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-slate-700">
                    معرّف مجلد واجبات وتسجيلات المشتركين في Google Drive (اختياري)
                  </label>
                  <input
                    type="text"
                    dir="ltr"
                    value={settingsDraft.studentDriveFolderId || ''}
                    onChange={(e) =>
                      setSettingsDraft((prev) => ({
                        ...prev,
                        studentDriveFolderId: e.target.value,
                      }))
                    }
                    placeholder="مثال: 1XyZ... أو رابط مجلد المشتركين"
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs font-mono focus:outline-none focus:border-emerald-600"
                  />
                  <p className="text-[11px] text-slate-500 leading-relaxed">
                    مخصص لملفات الطلاب فقط: صور وواجبات الفيديو التفاعلي، وتسجيلات النطق الصوتي. وإن تركته فارغاً تُحفظ مؤقتاً في مجلد الإدارة الأول.
                  </p>
                </div>
              </div>


              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-100">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    اتجاه القراءة الافتراضي
                  </label>
                  <select
                    value={settingsDraft.defaultDirection}
                    onChange={(e) =>
                      setSettingsDraft((prev) => ({
                        ...prev,
                        defaultDirection: e.target.value as ReadingDirection,
                      }))
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm bg-white focus:outline-none focus:border-sky-600"
                  >
                    <option value="rtl">عربي — من اليمين لليسار (RTL)</option>
                    <option value="ltr">إنجليزي — من اليسار لليمين (LTR)</option>
                  </select>
                </div>

                <div className="flex items-end pb-1.5">
                  <label className="flex items-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={settingsDraft.defaultShowHotspots}
                      onChange={(e) =>
                        setSettingsDraft((prev) => ({
                          ...prev,
                          defaultShowHotspots: e.target.checked,
                        }))
                      }
                      className="rounded border-slate-300 text-sky-600"
                    />
                    <span>إظهار العلامات التفاعلية على الصفحات</span>
                  </label>
                </div>
              </div>

              <button
                type="button"
                disabled={sheetsBusy}
                onClick={async () => {
                  if (!adminToken) return;
                  setSheetsBusy(true);
                  setStatusBanner(null);
                  try {
                    const res = await saveSettingsToSheets(adminToken, settingsDraft, scriptUrlOverride);
                    if (res.reauthRequired) {
                      handleSessionExpired(res.error);
                      return;
                    }
                    if (!res.success) {
                      setStatusBanner({
                        type: 'error',
                        text: res.error || 'تعذر حفظ الإعدادات في Google Sheets (حدّث كود Apps Script أولاً)',
                      });
                      return;
                    }
                    onSiteSettingsChange(settingsDraft);
                    setStatusBanner({
                      type: 'success',
                      text: 'تم حفظ إعدادات العرض والشعار وقنوات التواصل في Google Sheets.',
                    });
                  } catch (err) {
                    setStatusBanner({
                      type: 'error',
                      text: err instanceof Error ? err.message : 'تعذر حفظ الإعدادات',
                    });
                  } finally {
                    setSheetsBusy(false);
                  }
                }}
                className="w-full py-2.5 rounded-xl bg-sky-600 text-white text-sm font-semibold hover:bg-sky-700 disabled:opacity-50 transition-colors cursor-pointer"
              >
                {sheetsBusy ? 'جارٍ الحفظ...' : 'حفظ الإعدادات في Google Sheets'}
              </button>
            </div>

            <div className="lg:col-span-6 bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    قنوات التواصل في الشريط السفلي
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    تظهر كأيقونات فقط في أسفل صفحة الكتاب والدخول
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setSettingsDraft((prev) => ({
                      ...prev,
                      socialLinks: [
                        ...prev.socialLinks,
                        { iconKey: 'whatsapp', url: '' },
                      ],
                    }))
                  }
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>إضافة قناة</span>
                </button>
              </div>

              {settingsDraft.socialLinks.length === 0 ? (
                <div className="py-8 text-center rounded-xl border border-dashed border-slate-300 bg-slate-50 text-xs text-slate-500">
                  لا توجد قنوات تواصل مضافة بعد. اضغط «إضافة قناة» لإظهارها في أسفل الصفحة.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {settingsDraft.socialLinks.map((item, idx) => (
                    <div
                      key={idx}
                      className="flex flex-wrap sm:flex-nowrap items-center gap-2 p-2.5 rounded-xl bg-slate-50 border border-slate-200"
                    >
                      <select
                        value={item.iconKey}
                        onChange={(e) => {
                          const iconKey = e.target.value as SocialIconKey;
                          setSettingsDraft((prev) => ({
                            ...prev,
                            socialLinks: prev.socialLinks.map((row, i) =>
                              i === idx ? { ...row, iconKey } : row
                            ),
                          }));
                        }}
                        className="px-2.5 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold"
                      >
                        <option value="whatsapp">واتساب</option>
                        <option value="telegram">تيليجرام</option>
                        <option value="line">لاين (LINE)</option>
                        <option value="youtube">يوتيوب</option>
                        <option value="instagram">إنستغرام</option>
                        <option value="twitter">إكس (تويتر)</option>
                        <option value="tiktok">تيك توك</option>
                        <option value="facebook">فيسبوك</option>
                        <option value="website">موقع إلكتروني</option>
                        <option value="email">بريد إلكتروني</option>
                      </select>
                      <input
                        type="text"
                        dir="ltr"
                        value={item.url}
                        onChange={(e) => {
                          const url = e.target.value;
                          setSettingsDraft((prev) => ({
                            ...prev,
                            socialLinks: prev.socialLinks.map((row, i) =>
                              i === idx ? { ...row, url } : row
                            ),
                          }));
                        }}
                        placeholder="https://wa.me/... أو رابط القناة"
                        className="flex-1 min-w-[180px] px-2.5 py-2 rounded-lg border border-slate-200 bg-white text-xs"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setSettingsDraft((prev) => ({
                            ...prev,
                            socialLinks: prev.socialLinks.filter((_, i) => i !== idx),
                          }))
                        }
                        aria-label="حذف القناة"
                        className="p-2 rounded-lg text-red-600 hover:bg-red-50 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {settingsDraft.socialLinks.some((s) => s.url.trim()) && (
                <div className="pt-2">
                  <div className="text-xs font-semibold text-slate-600 mb-2">معاينة الشريط السفلي:</div>
                  <div className="border border-slate-200 rounded-xl overflow-hidden">
                    <SocialFooter socialLinks={settingsDraft.socialLinks} />
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 4: GOOGLE SHEETS & DEPLOY SETTINGS */}
        {tab === 'settings' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-5 space-y-6">
              {/* Connection Card */}
              <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
                <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
                  <Database className="w-5 h-5 text-sky-600" />
                  <h2 className="text-base font-bold text-slate-900">اتصال Google Sheets</h2>
                </div>

                <div className="text-xs text-slate-600 space-y-1 bg-slate-50 p-3 rounded-xl border border-slate-200">
                  <div>
                    حالة ربط Google Sheets:{' '}
                    <span className="font-semibold text-slate-900">
                      {authStatus.sheetsConfiguredViaEnv
                        ? 'مفعّل عبر متغير البيئة SHEETS_WEBAPP_URL'
                        : authStatus.sheetsConfigured
                          ? 'مفعّل مباشرة بالرابط الافتراضي داخل الكود (جاهز للتجربة)'
                          : 'غير مضبوط بعد'}
                    </span>
                  </div>
                  <div>
                    حماية المشرف:{' '}
                    <span className="font-semibold text-slate-900">
                      {authStatus.configuredViaEnv
                        ? 'ADMIN_PASSCODE مضبوط من السيرفر'
                        : 'مفعل بكلمة المرور الأولية'}
                    </span>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    رابط بديل للاختبار فقط (اختياري — اتركه فارغاً لاستخدام الرابط الافتراضي)
                  </label>
                  <input
                    type="url"
                    dir="ltr"
                    value={scriptUrlOverride}
                    onChange={(e) => setScriptUrlOverride(e.target.value)}
                    placeholder="https://script.google.com/macros/s/.../exec"
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs focus:outline-none focus:border-sky-600"
                  />
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={sheetsBusy}
                    onClick={() => void handleTestSheets()}
                    className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
                  >
                    اختبار الاتصال
                  </button>
                  <button
                    type="button"
                    disabled={sheetsBusy}
                    onClick={() => void handleInitSheets()}
                    className="px-4 py-2 rounded-xl border border-slate-200 text-slate-700 text-xs font-semibold hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
                  >
                    تهيئة جميع أوراق النظام (الكتب، المشتركين، الفيديو، المطابقة، مراقب الذكاء)
                  </button>
                </div>
              </div>

              {/* Vercel Env Guide */}
              <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-3">
                <h3 className="text-sm font-bold text-slate-900">
                  متغيرات البيئة المطلوبة في Vercel ليعمل للمشتركين
                </h3>
                <p className="text-xs text-slate-600 leading-relaxed">
                  بعد نشر السكربت في Google Sheets، أضف هذه المتغيرات في لوحة Vercel تحت{' '}
                  <span className="font-mono">Settings → Environment Variables</span> ثم أعد النشر (Redeploy):
                </p>
                <div dir="ltr" className="p-3 rounded-xl bg-slate-900 text-slate-100 text-xs font-mono space-y-1">
                  <div>SHEETS_WEBAPP_URL=https://script.google.com/macros/s/.../exec</div>
                  <div>ADMIN_PASSCODE=your-admin-password</div>
                  <div>SHEETS_ADMIN_SECRET=optional-matching-secret</div>
                  <div>SESSION_SECRET=any-long-random-string</div>
                </div>
              </div>

              {/* Drive Authorization Plan A & Plan B */}
              <div className="bg-white rounded-2xl border border-amber-200 p-6 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-amber-900">
                    تفعيل إذن الرفع إلى Google Drive (مرة واحدة)
                  </h3>
                </div>
                <div className="text-xs text-slate-700 space-y-2 leading-relaxed">
                  <p>
                    <strong>الخطة الأولى (مباشرة):</strong> انسخ الكود المحدث، ثم داخل محرر Apps Script اختر الدالة{' '}
                    <span className="font-mono bg-slate-100 px-1 rounded">authorizeDrive</span> من القائمة العلوية، واضغط <strong>تشغيل (Run)</strong> ووافق على إذن الكتابة الكاملة (تأكد من ظهور{' '}
                    <span className="font-mono bg-slate-100 px-1 rounded">Drive WRITE authorized successfully</span> في السجل)، ثم انشر نسخة جديدة.
                  </p>
                  <p>
                    <strong>الخطة الثانية (إذا لم تظهر رسالة الأذونات):</strong> افتح إعدادات المشروع (أيقونة الترس) ← فعّل خيار <strong>إظهار ملف بيان appsscript.json</strong> ← افتحه من القائمة الجانبية واستبدل محتواه بالكود التالي، ثم احفظ وأعد تشغيل{' '}
                    <span className="font-mono bg-slate-100 px-1 rounded">authorizeDrive</span> ثم انشر نسخة جديدة:
                  </p>
                </div>
                <div className="relative">
                  <button
                    type="button"
                    onClick={async () => {
                      await navigator.clipboard.writeText(APPS_SCRIPT_MANIFEST_SNIPPET);
                      setCopiedManifest(true);
                      setTimeout(() => setCopiedManifest(false), 2000);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-600 text-white text-[11px] font-semibold hover:bg-amber-700 mb-2 cursor-pointer"
                  >
                    {copiedManifest ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedManifest ? 'تم النسخ!' : 'نسخ appsscript.json'}</span>
                  </button>
                  <pre
                    dir="ltr"
                    className="p-3 rounded-xl bg-slate-950 text-slate-200 text-[11px] font-mono overflow-x-auto leading-relaxed"
                  >
                    {APPS_SCRIPT_MANIFEST_SNIPPET}
                  </pre>
                </div>
              </div>
            </div>

            {/* Copyable Google Apps Script Code */}
            <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    الكود الخلفي للربط (Google Apps Script)
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    انسخ هذا الكود وألصقه في: الإضافات ← Apps Script داخل ملف Google Sheets جديد
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleCopyAppsScript()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-sky-600 text-white text-xs font-semibold hover:bg-sky-700 cursor-pointer"
                >
                  {copiedScript ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                  <span>{copiedScript ? 'تم نسخ الكود!' : 'نسخ الكود الخلفي'}</span>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    كلمة سر الحماية داخل السكربت (اختياري)
                  </label>
                  <input
                    type="text"
                    dir="ltr"
                    value={scriptSecretForTemplate}
                    onChange={(e) => setScriptSecretForTemplate(e.target.value)}
                    placeholder="تطابق SHEETS_ADMIN_SECRET"
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs font-mono"
                  />
                </div>
                <div className="text-xs text-slate-600 flex items-center">
                  عند النشر اختر: Deploy ← New deployment ← Web app ← Execute as: Me ← Who has access: Anyone.
                </div>
              </div>

              <pre
                dir="ltr"
                className="p-4 rounded-xl bg-slate-950 text-slate-200 text-[11px] font-mono overflow-x-auto max-h-[420px] leading-relaxed"
              >
                {appsScriptCode}
              </pre>
            </div>
          </div>
        )}
      </main>

      {/* Admin Book Preview Overlay inside Hotspot Editor (does not clutter public Library) */}
      {previewBookOpen && activePdfDoc && activeConfig && (
        <div
          dir="rtl"
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-40 flex flex-col bg-slate-950/90"
        >
          <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 bg-white border-b border-slate-200">
            <div className="flex items-center gap-2 min-w-0">
              <BookOpen className="w-4 h-4 text-amber-600 shrink-0" />
              <span className="text-sm font-bold text-slate-900 truncate">
                معاينة الكتاب (وضع الإدارة): {activeConfig.title}
              </span>
              <span className="text-[11px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full">
                ص. {editorPage} / {activeNumPages}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPreviewBookSinglePage((v) => !v)}
                className="px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                {previewBookSinglePage ? 'صفحتان' : 'صفحة واحدة'}
              </button>
              <button
                type="button"
                onClick={() => setPreviewBookOpen(false)}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                <span>إغلاق المعاينة</span>
              </button>
            </div>
          </div>

          <div className="flex-1 min-h-0 flex items-center justify-center overflow-auto p-3 sm:p-6">
            <FlipbookStage
              bookId={activeConfig.id}
              numPages={activeNumPages}
              aspectRatio={0.72}
              renderedPages={mergedRendered}
              hotspots={activeConfig.hotspots}
              direction={activeConfig.direction}
              singlePageMode={previewBookSinglePage}
              zoom={1}
              showHotspots={true}
              currentPage={editorPage}
              onPageChange={setEditorPage}
              onSelectHotspot={(spot) => setPreviewHotspot(spot)}
            />
          </div>
        </div>
      )}

      <HotspotModal
        key={previewHotspot?.id || 'admin-preview'}
        hotspot={previewHotspot}
        videoLessons={videoLessons}
        matchingSubjects={matchingSubjects}
        dictationSubjects={dictationSubjects}
        pronunciationSubjects={pronunciationSubjects}
        catchSubjects={catchSubjects}
        writingSubjects={writingSubjects}
        adminToken={adminToken}
        onClose={() => setPreviewHotspot(null)}
      />

      {openingBookTitle && (
        <div
          role="dialog"
          aria-modal="true"
          aria-busy="true"
          aria-live="assertive"
          onClick={(e) => e.stopPropagation()}
          onTouchStart={(e) => e.stopPropagation()}
          className="fixed inset-0 z-[9999] bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 select-none cursor-wait"
          dir="rtl"
        >
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-sm w-full p-6 text-center space-y-3 pointer-events-auto">
            <div className="mx-auto w-12 h-12 rounded-2xl bg-sky-50 border border-sky-200 flex items-center justify-center text-sky-600">
              <Loader2 className="w-6 h-6 animate-spin" />
            </div>
            <h3 className="text-base font-extrabold text-slate-900">
              جارٍ فتح الكتاب...
            </h3>
            <p className="text-xs font-bold text-sky-800 truncate px-2">
              {openingBookTitle}
            </p>
            <p className="text-xs text-slate-600">
              {openingBookStage || 'يرجى الانتظار...'}
            </p>
            <p className="text-[11px] font-medium text-amber-700 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
              يرجى الانتظار وعدم النقر أو اللمس حتى يكتمل تحميل صفحات الكتاب.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
