import { useCallback, useEffect, useMemo, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import {
  BookPlus,
  Check,
  Copy,
  Database,
  ExternalLink,
  KeyRound,
  Lock,
  Pencil,
  RefreshCw,
  Save,
  Trash2,
  Upload,
} from 'lucide-react';
import type { BookSummary, FlipbookConfig, HotspotItem, ReadingDirection } from '../types/flipbook';
import { buildGoogleAppsScriptCode } from '../utils/appsScriptTemplate';
import { resolvePdfFetchUrl } from '../utils/mediaLinks';
import { loadPdfFromBytes, renderPdfPageToImage } from '../utils/pdfEngine';
import {
  claimAdminPasscode,
  deleteBookFromSheets,
  fetchAdminStatus,
  fetchBookByIdFromSheets,
  fetchBooksFromSheets,
  initSheetsStructure,
  loginAdminPasscode,
  pingSheetsConnection,
  saveBookToSheets,
  saveHotspotsToSheets,
  type AdminAuthStatus,
} from '../utils/sheetsClient';
import HotspotEditor from './HotspotEditor';
import HotspotModal from './HotspotModal';

interface AdminWorkspaceProps {
  adminToken: string | null;
  onSetAdminToken: (token: string | null) => void;
  activeConfig: FlipbookConfig | null;
  activePdfDoc: PDFDocumentProxy | null;
  activeNumPages: number;
  activeRenderedPages: Record<number, string>;
  onActivateBook: (
    config: FlipbookConfig,
    pdfDoc: PDFDocumentProxy,
    numPages: number,
    aspectRatio: number
  ) => void;
  onUpdateHotspots: (hotspots: HotspotItem[]) => void;
  onNavigateReader: (bookId?: string) => void;
}

type AdminTab = 'books' | 'editor' | 'settings';

export default function AdminWorkspace({
  adminToken,
  onSetAdminToken,
  activeConfig,
  activePdfDoc,
  activeNumPages,
  activeRenderedPages,
  onActivateBook,
  onUpdateHotspots,
  onNavigateReader,
}: AdminWorkspaceProps) {
  const [authStatus, setAuthStatus] = useState<AdminAuthStatus | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [passcodeInput, setPasscodeInput] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);

  const [tab, setTab] = useState<AdminTab>('books');
  const [scriptUrlOverride, setScriptUrlOverride] = useState('');
  const [scriptSecretForTemplate, setScriptSecretForTemplate] = useState('');
  const [copiedScript, setCopiedScript] = useState(false);
  const [copiedLinkId, setCopiedLinkId] = useState<string | null>(null);

  const [sheetsBooks, setSheetsBooks] = useState<BookSummary[]>([]);
  const [sheetsBusy, setSheetsBusy] = useState(false);
  const [statusBanner, setStatusBanner] = useState<{
    type: 'success' | 'error' | 'info';
    text: string;
  } | null>(null);

  // Book form state
  const [bookIdInput, setBookIdInput] = useState('');
  const [bookTitleInput, setBookTitleInput] = useState('');
  const [bookSubtitleInput, setBookSubtitleInput] = useState('');
  const [bookAuthorInput, setBookAuthorInput] = useState('');
  const [bookPdfUrlInput, setBookPdfUrlInput] = useState('');
  const [bookDirectionInput, setBookDirectionInput] = useState<ReadingDirection>('rtl');
  const [bookPublishedInput, setBookPublishedInput] = useState(true);

  // Editor state
  const [editorPage, setEditorPage] = useState(1);
  const [previewHotspot, setPreviewHotspot] = useState<HotspotItem | null>(null);
  const [localRendered, setLocalRendered] = useState<Record<number, string>>({});

  const mergedRendered = useMemo(
    () => ({ ...activeRenderedPages, ...localRendered }),
    [activeRenderedPages, localRendered]
  );

  // Ensure current editor page is rendered when stepping inside admin
  useEffect(() => {
    if (tab !== 'editor' || !activePdfDoc || activeNumPages === 0) return;
    if (mergedRendered[editorPage]) return;

    let cancelled = false;
    renderPdfPageToImage(activePdfDoc, editorPage, 960)
      .then((url) => {
        if (!cancelled) {
          setLocalRendered((prev) => ({ ...prev, [editorPage]: url }));
        }
      })
      .catch(() => {
        // ignore
      });
    return () => {
      cancelled = true;
    };
  }, [tab, activePdfDoc, activeNumPages, editorPage, mergedRendered]);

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
    } catch {
      // keep existing list if temporary error
    } finally {
      setSheetsBusy(false);
    }
  }, [adminToken, handleSessionExpired]);

  useEffect(() => {
    if (authStatus?.isAuthenticated && adminToken) {
      void refreshBooks();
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

  const handleSaveBook = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminToken) return;
    const cleanTitle = bookTitleInput.trim();
    if (!cleanTitle) {
      setStatusBanner({ type: 'error', text: 'يرجى كتابة عنوان الكتاب' });
      return;
    }

    const generatedId =
      bookIdInput.trim() ||
      `book-${Date.now().toString(36)}`;

    const summary: BookSummary = {
      id: generatedId,
      title: cleanTitle,
      subtitle: bookSubtitleInput.trim(),
      author: bookAuthorInput.trim(),
      pdfUrl: bookPdfUrlInput.trim(),
      direction: bookDirectionInput,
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
      setStatusBanner({ type: 'success', text: `تم حفظ الكتاب "${cleanTitle}" في Google Sheets.` });
      setBookIdInput('');
      setBookTitleInput('');
      setBookSubtitleInput('');
      setBookAuthorInput('');
      setBookPdfUrlInput('');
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
    setSheetsBusy(true);
    try {
      const sheetRes = await fetchBookByIdFromSheets(book.id, adminToken, scriptUrlOverride);
      const hotspots = sheetRes.success && sheetRes.book ? sheetRes.book.hotspots : [];
      const pdfLink = (sheetRes.book?.pdfUrl || book.pdfUrl || '').trim();

      if (!pdfLink) {
        setStatusBanner({
          type: 'info',
          text: `تم اختيار "${book.title}". ارفع ملف PDF من جهازك أو أضف رابط PDF للكتاب لبدء رسم التفاعلات.`,
        });
        setTab('editor');
        return;
      }

      const fetchUrl = resolvePdfFetchUrl(pdfLink);
      const pdfRes = await fetch(fetchUrl);
      if (!pdfRes.ok) {
        throw new Error('تعذر جلب ملف PDF من الرابط؛ تأكد أن مشاركة Drive مضبوطة على "أي شخص لديه الرابط"');
      }
      const buffer = await pdfRes.arrayBuffer();
      const loaded = await loadPdfFromBytes(new Uint8Array(buffer));
      setLocalRendered({});
      setEditorPage(1);
      onActivateBook(
        {
          id: book.id,
          title: book.title,
          subtitle: book.subtitle,
          author: book.author,
          direction: book.direction,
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
    }
  };

  const handleUploadLocalPdfForEditor = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setSheetsBusy(true);
    setStatusBanner(null);
    try {
      const buffer = await file.arrayBuffer();
      const loaded = await loadPdfFromBytes(new Uint8Array(buffer));
      setLocalRendered({});
      setEditorPage(1);
      onActivateBook(
        {
          id: activeConfig?.id || `book-${file.name.replace(/\.pdf$/i, '')}`,
          title: activeConfig?.title || file.name.replace(/\.pdf$/i, ''),
          subtitle: activeConfig?.subtitle || 'معاينة محلية للتحرير',
          author: activeConfig?.author || '',
          direction: activeConfig?.direction || 'rtl',
          pdfSourceType: 'local',
          pdfFileName: file.name,
          published: activeConfig?.published ?? true,
          hotspots: activeConfig?.hotspots || [],
          updatedAt: new Date().toISOString(),
        },
        loaded.doc,
        loaded.numPages,
        loaded.aspectRatio
      );
      setStatusBanner({ type: 'success', text: `تم تحميل "${file.name}" في المحرر.` });
    } catch (err) {
      setStatusBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'تعذر قراءة ملف PDF',
      });
    } finally {
      setSheetsBusy(false);
    }
  };

  const handleSaveHotspotsNow = async () => {
    if (!adminToken || !activeConfig) return;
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
        return;
      }
      if (!res.success) {
        setStatusBanner({
          type: 'error',
          text: res.error || 'تعذر حفظ التفاعلات في Google Sheets',
        });
        return;
      }
      setStatusBanner({
        type: 'success',
        text: `تم حفظ ${res.savedCount ?? activeConfig.hotspots.length} نقطة تفاعلية في Google Sheets بنجاح.`,
      });
    } catch (err) {
      setStatusBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'تعذر حفظ التفاعلات في Google Sheets',
      });
    } finally {
      setSheetsBusy(false);
    }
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
        setStatusBanner({
          type: 'success',
          text: `الاتصال ناجح! عدد الكتب المسجلة حالياً: ${res.booksCount ?? 0}`,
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
          text: res.message || 'تم إنشاء أوراق Books و Hotspots في ملف Google Sheets بنجاح.',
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

          <nav className="flex items-center gap-6 text-sm font-medium">
            <button
              type="button"
              onClick={() => setTab('books')}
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
              onClick={() => setTab('settings')}
              className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                tab === 'settings'
                  ? 'border-sky-600 text-slate-900 font-semibold'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              ربط Google Sheets
            </button>
          </nav>

          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => onNavigateReader(activeConfig?.id)}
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
              <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
                <BookPlus className="w-5 h-5 text-sky-600" />
                <h2 className="text-base font-bold text-slate-900">إضافة أو تحديث كتاب</h2>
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
                    value={bookIdInput}
                    onChange={(e) => setBookIdInput(e.target.value.replace(/\s+/g, '-'))}
                    placeholder="naskh-level-1"
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono focus:outline-none focus:border-sky-600"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  رابط ملف PDF (من Google Drive أو رابط مباشر) *
                </label>
                <input
                  type="text"
                  dir="ltr"
                  required
                  value={bookPdfUrlInput}
                  onChange={(e) => setBookPdfUrlInput(e.target.value)}
                  placeholder="https://drive.google.com/file/d/.../view"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs focus:outline-none focus:border-sky-600"
                />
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
                {sheetsBusy ? 'جارٍ الحفظ...' : 'حفظ الكتاب في Google Sheets'}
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

              {sheetsBooks.length === 0 ? (
                <div className="py-12 px-4 text-center rounded-xl border border-dashed border-slate-300 bg-slate-50 space-y-2">
                  <p className="text-sm font-medium text-slate-700">
                    لا توجد كتب مسجلة في Google Sheets بعد
                  </p>
                  <p className="text-xs text-slate-500 max-w-md mx-auto">
                    أضف أول كتاب من النموذج المجاور بعد ضبط رابط السكربت في تبويب «ربط Google Sheets»، أو جرّب التحرير مباشرة على الكتاب التجريبي في تبويب «محرر التفاعلات».
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {sheetsBooks.map((book) => (
                    <div
                      key={book.id}
                      className="p-4 rounded-xl border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:border-slate-300 transition-colors"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="font-bold text-slate-900 truncate">{book.title}</div>
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                          <span className="font-mono">{book.id}</span>
                          <span aria-hidden="true">·</span>
                          <span>{book.direction === 'rtl' ? 'عربي RTL' : 'إنجليزي LTR'}</span>
                          <span aria-hidden="true">·</span>
                          <span>{book.published ? 'منشور للمشتركين' : 'مسودة'}</span>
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
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 2: HOTSPOT EDITOR */}
        {tab === 'editor' && (
          <div className="space-y-4">
            <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-4">
              <div>
                <div className="text-xs text-slate-500">الكتاب المفتوح حالياً للتحرير</div>
                <div className="text-base font-bold text-slate-900">
                  {activeConfig?.title || 'لم يتم تحديد كتاب'}
                  <span className="mr-2 text-xs font-mono font-normal text-slate-500">
                    ({activeConfig?.hotspots.length || 0} نقطة تفاعلية)
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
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
                  disabled={sheetsBusy || !activeConfig}
                  onClick={() => void handleSaveHotspotsNow()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-sky-600 text-white text-xs font-semibold hover:bg-sky-700 disabled:opacity-50 cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{sheetsBusy ? 'جارٍ الحفظ...' : 'حفظ التفاعلات في Google Sheets'}</span>
                </button>
              </div>
            </div>

            {activePdfDoc && activeConfig ? (
              <HotspotEditor
                numPages={activeNumPages}
                currentPage={editorPage}
                renderedPages={mergedRendered}
                hotspots={activeConfig.hotspots}
                onPageChange={setEditorPage}
                onAddHotspot={(spot) => onUpdateHotspots([...activeConfig.hotspots, spot])}
                onUpdateHotspot={(updated) =>
                  onUpdateHotspots(
                    activeConfig.hotspots.map((h) => (h.id === updated.id ? updated : h))
                  )
                }
                onDeleteHotspot={(id) =>
                  onUpdateHotspots(activeConfig.hotspots.filter((h) => h.id !== id))
                }
                onPreviewHotspot={setPreviewHotspot}
              />
            ) : (
              <div className="p-12 text-center bg-white rounded-2xl border border-slate-200 text-slate-500 text-sm">
                اختر كتاباً من تبويب «إدارة الكتب» أو ارفع ملف PDF محلياً لبدء رسم التفاعلات.
              </div>
            )}
          </div>
        )}

        {/* TAB 3: GOOGLE SHEETS & DEPLOY SETTINGS */}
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
                    إنشاء أوراق Books و Hotspots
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

      <HotspotModal
        key={previewHotspot?.id || 'admin-preview'}
        hotspot={previewHotspot}
        onClose={() => setPreviewHotspot(null)}
      />
    </div>
  );
}
