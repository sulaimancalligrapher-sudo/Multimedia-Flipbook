import { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Calendar,
  ClipboardCheck,
  ExternalLink,
  Globe,
  Layers,
  LogOut,
  Search,
  Send,
  UserCheck,
  X,
} from 'lucide-react';
import type {
  BookSummary,
  CourseScheduleData,
  MatchingLessonSubject,
  ReadingDirection,
  ScheduleLessonRef,
  SiteSettings,
  SubscriberProfile,
  TelegramPublicInfo,
  VideoLesson,
} from '../types/flipbook';
import { evaluateBookAccessForSubscriber } from '../utils/courseSchedule';
import {
  DEFAULT_HOME_LAYOUT_CONFIG,
  extractHomeLayoutConfig,
  extractHomeUiTexts,
  fetchHomeContentFromSheets,
  getLocalHomeContentBlocks,
  getLocalHomeLayoutConfig,
  stripSystemHomeBlocks,
  type HomeLayoutConfig,
  type HomeSectionId,
  type LibraryGroupId,
} from '../portal/bridge/homeContent';
import type { HomeContentBlock } from '../portal/bridge/types';
import {
  DEFAULT_WEBHOOK_URL as MARKING_URL,
  setMarkingAuthContext,
} from '../correction/bridge/markingApi';
import { fetchStudentMarkingCorrections } from '../correction/utils/markingSheets';
import type { TeacherCorrectionRecord } from '../correction/bridge/types';
import ResilientImage from './ResilientImage';
import SocialFooter from './SocialFooter';
import SubscriberCalendarModal from './SubscriberCalendarModal';

const HomeContentShowcase = lazy(() =>
  import('../portal/components/HomeContentManager').then((m) => ({
    default: m.HomeContentShowcase,
  }))
);

const StudentCorrectionsModal = lazy(() =>
  import('../correction/components/StudentCorrectionsModal').then((m) => ({
    default: m.StudentCorrectionsModal,
  }))
);

interface LibraryViewProps {
  books: BookSummary[];
  loading: boolean;
  siteSettings: SiteSettings;
  subscriber?: SubscriberProfile | null;
  subscriberToken?: string | null;
  courseSchedule?: CourseScheduleData | null;
  telegramPublicInfo?: TelegramPublicInfo | null;
  videoLessons?: VideoLesson[];
  matchingSubjects?: MatchingLessonSubject[];
  subscriberName?: string;
  programLabel?: string;
  onLogout?: () => void;
  onOpenPublicPortal?: () => void;
  onOpenBook: (bookId: string, page?: number, lesson?: ScheduleLessonRef) => void;
  onOpenSample: () => void;
}

const COVER_PALETTES = [
  'from-slate-900 via-slate-800 to-sky-950',
  'from-sky-950 via-slate-900 to-slate-800',
  'from-zinc-900 via-slate-900 to-sky-900',
  'from-slate-800 via-sky-950 to-slate-950',
];

function BookCoverArt({
  book,
  index,
  priority = false,
}: {
  book: BookSummary;
  index: number;
  priority?: boolean;
}) {
  const palette = COVER_PALETTES[index % COVER_PALETTES.length];
  const isRtl = book.direction === 'rtl';

  return (
    <div
      className={`relative aspect-[3/4] w-full overflow-hidden rounded-lg bg-slate-100 shadow-[0_12px_28px_-10px_rgba(15,23,42,0.28)] ring-1 ring-slate-900/10 transition-all duration-300 ${
        priority
          ? 'group-hover:shadow-[0_18px_36px_-10px_rgba(15,23,42,0.34)]'
          : 'group-hover:-translate-y-1 group-hover:shadow-[0_18px_34px_-12px_rgba(15,23,42,0.34)]'
      }`}
    >
      {book.coverUrl ? (
        <ResilientImage
          src={book.coverUrl}
          alt={book.title}
          compactFallback
          className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
        />
      ) : (
        <div
          className={`w-full h-full bg-gradient-to-br ${palette} p-4 sm:p-5 flex flex-col justify-between text-white relative`}
        >
          <div className="pointer-events-none absolute inset-2.5 sm:inset-3 rounded border border-white/15" />

          <div className="relative flex items-center justify-between text-sky-200/90">
            <BookOpen className="w-4 h-4 sm:w-5 sm:h-5" />
            <span className="text-[10px] font-semibold tracking-wide text-white/75">
              {isRtl ? 'عربي' : 'EN'}
            </span>
          </div>

          <div className="relative space-y-1.5 text-center px-1">
            <h4
              className="text-base sm:text-lg font-bold leading-snug line-clamp-3 text-white"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {book.title}
            </h4>
            {book.author && (
              <p className="text-[10px] sm:text-xs text-sky-200/80 line-clamp-1">
                {book.author}
              </p>
            )}
          </div>

          <div className="relative h-px w-10 bg-sky-300/45 mx-auto" />
        </div>
      )}

      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-y-0 w-4 ${
          isRtl
            ? 'right-0 bg-gradient-to-l from-slate-950/28 via-slate-950/8 to-transparent'
            : 'left-0 bg-gradient-to-r from-slate-950/28 via-slate-950/8 to-transparent'
        }`}
      />
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-y-0 w-px bg-white/35 ${
          isRtl ? 'left-0' : 'right-0'
        }`}
      />
    </div>
  );
}

function sortBooksByCustomOrder(list: BookSummary[], bookOrder: string[]): BookSummary[] {
  if (!bookOrder || bookOrder.length === 0) return list;
  const orderMap = new Map<string, number>();
  bookOrder.forEach((id, idx) => orderMap.set(id, idx));
  return [...list].sort((a, b) => {
    const ai = orderMap.has(a.id) ? (orderMap.get(a.id) as number) : Number.MAX_SAFE_INTEGER;
    const bi = orderMap.has(b.id) ? (orderMap.get(b.id) as number) : Number.MAX_SAFE_INTEGER;
    return ai - bi;
  });
}

export default function LibraryView({
  books,
  loading,
  siteSettings,
  subscriber,
  subscriberToken,
  courseSchedule,
  telegramPublicInfo,
  videoLessons = [],
  matchingSubjects = [],
  subscriberName,
  programLabel,
  onLogout,
  onOpenPublicPortal,
  onOpenBook,
  onOpenSample,
}: LibraryViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [directionFilter, setDirectionFilter] = useState<'all' | ReadingDirection>('all');
  const [calendarOpen, setCalendarOpen] = useState(false);
  const handleCloseCalendar = useCallback(() => setCalendarOpen(false), []);

  // Unified Home Content & Layout Config (stored inside محتوى_الرئيسية — zero extra sheets!)
  const [homeBlocks, setHomeBlocks] = useState<HomeContentBlock[]>(() =>
    getLocalHomeContentBlocks()
  );
  const [layout, setLayout] = useState<HomeLayoutConfig>(() =>
    getLocalHomeLayoutConfig()
  );
  const [corrections, setCorrections] = useState<TeacherCorrectionRecord[]>([]);
  const [corrOpen, setCorrOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetchHomeContentFromSheets()
      .then((res) => {
        if (!cancelled && Array.isArray(res.blocks) && res.blocks.length > 0) {
          setHomeBlocks(res.blocks);
          setLayout(extractHomeLayoutConfig(res.blocks));
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const loadCorrections = useCallback(async () => {
    if (!subscriber?.id) return;
    setMarkingAuthContext({ subscriberToken });
    const list = await fetchStudentMarkingCorrections(
      MARKING_URL,
      subscriber.id,
      subscriber.name
    );
    setCorrections(Array.isArray(list) ? list : []);
  }, [subscriber?.id, subscriber?.name, subscriberToken]);

  useEffect(() => {
    if (!subscriber?.id || !subscriberToken) return;
    void loadCorrections();
  }, [subscriber?.id, subscriberToken, loadCorrections]);

  const title = siteSettings.siteTitle?.trim() || 'مكتبة الكتب التفاعلية';

  const activeContentBlocks = useMemo(() => {
    return stripSystemHomeBlocks(homeBlocks).filter((b) => {
      if (!b.enabled) return false;
      const targets = (b.programIds || []).filter((id) => id && id !== 'all');
      if (targets.length === 0) return true;
      return subscriber?.programId ? targets.includes(subscriber.programId) : false;
    });
  }, [homeBlocks, subscriber?.programId]);

  const orderedBooks = useMemo(
    () => sortBooksByCustomOrder(books, layout.bookOrder),
    [books, layout.bookOrder]
  );

  const hasMixedDirections = useMemo(() => {
    const dirs = new Set(orderedBooks.map((b) => b.direction));
    return dirs.size > 1;
  }, [orderedBooks]);

  const showToolbar = orderedBooks.length >= 3 || hasMixedDirections;

  const filteredBooks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return orderedBooks.filter((book) => {
      if (directionFilter !== 'all' && book.direction !== directionFilter) return false;
      if (!q) return true;
      const haystack = `${book.title} ${book.author || ''} ${book.subtitle || ''}`.toLowerCase();
      return haystack.includes(q);
    });
  }, [orderedBooks, searchQuery, directionFilter]);

  const groupedSections = useMemo(() => {
    if (!subscriber) return null;
    const programBooks: BookSummary[] = [];
    const studentBooks: BookSummary[] = [];
    const generalBooks: BookSummary[] = [];
    for (const book of filteredBooks) {
      const mode = evaluateBookAccessForSubscriber(book.programId, subscriber, courseSchedule);
      if (mode === 'program') programBooks.push(book);
      else if (mode === 'students') studentBooks.push(book);
      else if (mode === 'general') generalBooks.push(book);
    }
    return {
      program: programBooks,
      students: studentBooks,
      general: generalBooks,
    };
  }, [filteredBooks, subscriber, courseSchedule]);

  const isFiltering = searchQuery.trim().length > 0 || directionFilter !== 'all';
  const featuredBook =
    !groupedSections && !loading && !isFiltering && orderedBooks.length >= 2
      ? orderedBooks[0]
      : null;
  const shelfBooks = featuredBook ? filteredBooks.slice(1) : filteredBooks;

  const telegramHref =
    subscriber && telegramPublicInfo?.enabled && telegramPublicInfo.botUsername
      ? `https://t.me/${encodeURIComponent(
          telegramPublicInfo.botUsername.replace(/^@/, '')
        )}?start=${encodeURIComponent(subscriber.id)}`
      : null;

  const gridColsClass =
    layout.libraryColumns === 3
      ? 'grid-cols-2 sm:grid-cols-2 lg:grid-cols-3'
      : 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-4';

  const groupMeta: Record<
    LibraryGroupId,
    { title: string; subtitle: string; icon: typeof Layers; accentCls: string }
  > = {
    program: {
      title: 'برنامجي وكتبي',
      subtitle: programLabel || 'الكتب المخصصة لبرنامجك التدريبي',
      icon: Layers,
      accentCls: 'bg-sky-50 text-sky-700 border-sky-200',
    },
    students: {
      title: 'كتب خاصة بك',
      subtitle: 'كتب مخصصة لحسابك بشكل مباشر',
      icon: UserCheck,
      accentCls: 'bg-amber-50 text-amber-800 border-amber-200',
    },
    general: {
      title: 'المكتبة العامة',
      subtitle: 'كتب متاحة لجميع المشتركين',
      icon: Globe,
      accentCls: 'bg-slate-100 text-slate-700 border-slate-200',
    },
  };

  const renderBookCard = (book: BookSummary, idx: number) => {
    if (layout.libraryDisplayMode === 'compact') {
      return (
        <article
          key={book.id}
          onClick={() => onOpenBook(book.id)}
          className="group flex items-center gap-3.5 rounded-2xl bg-white border border-slate-200/90 p-3 hover:border-sky-300 hover:shadow-sm transition-all cursor-pointer"
        >
          <div className="w-16 sm:w-20 shrink-0">
            <BookCoverArt book={book} index={idx} />
          </div>
          <div className="min-w-0 flex-1 space-y-1">
            <h4
              className="text-sm sm:text-base font-bold text-slate-900 group-hover:text-sky-700 transition-colors line-clamp-2 leading-snug"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {book.title}
            </h4>
            <div className="flex flex-wrap items-center gap-x-2 text-[11px] text-slate-500">
              {book.author && <span className="truncate">{book.author}</span>}
              {book.author && <span aria-hidden="true">·</span>}
              <span>{book.direction === 'rtl' ? 'عربي' : 'إنجليزي'}</span>
            </div>
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-sky-700 pt-0.5">
              <span>فتح الكتاب</span>
              <ArrowLeft className="w-3 h-3 transition-transform duration-200 group-hover:-translate-x-0.5" />
            </span>
          </div>
        </article>
      );
    }

    return (
      <article
        key={book.id}
        onClick={() => onOpenBook(book.id)}
        className="group flex flex-col cursor-pointer"
      >
        <BookCoverArt book={book} index={idx} />
        <div className="pt-3.5 flex-1 flex flex-col justify-between gap-2">
          <div className="space-y-1">
            <h4
              className="text-base sm:text-lg font-bold text-slate-900 group-hover:text-sky-700 transition-colors line-clamp-2 leading-snug"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {book.title}
            </h4>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] sm:text-xs text-slate-500">
              {book.author && <span className="truncate">{book.author}</span>}
              {book.author && <span aria-hidden="true">·</span>}
              <span>{book.direction === 'rtl' ? 'عربي' : 'إنجليزي'}</span>
            </div>
          </div>
          <div className="pt-1">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800 group-hover:text-sky-700 transition-colors">
              <span>فتح الكتاب</span>
              <ArrowLeft className="w-3.5 h-3.5 transition-transform duration-200 group-hover:-translate-x-1" />
            </span>
          </div>
        </div>
      </article>
    );
  };

  const renderSection = (secId: HomeSectionId) => {
    if (secId === 'welcome') {
      if (!layout.showWelcomeCard || !subscriber) return null;
      return (
        <section
          key="welcome"
          className="rounded-2xl bg-gradient-to-l from-slate-900 via-slate-800 to-sky-950 text-white p-5 sm:p-6 shadow-sm border border-slate-800"
        >
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="space-y-1 min-w-0">
              <div className="text-[11px] font-semibold text-sky-200/90">
                الصفحة الرئيسية للمشترك
              </div>
              <h2
                className="text-xl sm:text-2xl font-bold tracking-tight truncate"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                مرحباً، {subscriber.name}
              </h2>
              {programLabel && (
                <p className="text-xs sm:text-sm text-slate-200/90 truncate">{programLabel}</p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {courseSchedule && (
                <button
                  type="button"
                  onClick={() => setCalendarOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-sky-500 hover:bg-sky-400 text-white text-xs font-bold transition-colors cursor-pointer"
                >
                  <Calendar className="w-3.5 h-3.5" />
                  <span>تقويم دروسي</span>
                </button>
              )}
              {layout.showCorrectionsButton && (
                <button
                  type="button"
                  onClick={() => {
                    setCorrOpen(true);
                    void loadCorrections();
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition-colors cursor-pointer"
                >
                  <ClipboardCheck className="w-3.5 h-3.5" />
                  <span>تصحيحات المعلم</span>
                  {corrections.length > 0 && (
                    <span className="inline-flex items-center justify-center rounded-full bg-white/20 px-1.5 py-0.5 text-[10px] font-bold">
                      {corrections.length}
                    </span>
                  )}
                </button>
              )}
              {telegramHref && (
                <a
                  href={telegramHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-white text-xs font-bold transition-colors"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>ربط تيليغرام</span>
                </a>
              )}
              {layout.showPublicPortalButton && onOpenPublicPortal && (
                <button
                  type="button"
                  onClick={onOpenPublicPortal}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-white text-xs font-bold transition-colors cursor-pointer"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>الصفحة العامة</span>
                </button>
              )}
            </div>
          </div>
        </section>
      );
    }

    if (secId === 'content') {
      if (!layout.showContentBlocks || activeContentBlocks.length === 0) return null;
      return (
        <section key="content" className="w-full">
          <Suspense fallback={null}>
            <HomeContentShowcase
              blocks={homeBlocks}
              activeProgramId={subscriber?.programId}
              programsList={courseSchedule?.programs || []}
              lang={(() => {
                const subLang = String(subscriber?.preferredLang || '').trim().toLowerCase();
                if (subLang === 'ar' || subLang === 'en' || subLang === 'th') return subLang;
                try {
                  const saved = localStorage.getItem('flipbook_portal_lang');
                  if (saved === 'ar' || saved === 'en' || saved === 'th') return saved;
                } catch {}
                return 'ar';
              })()}
              uiTexts={extractHomeUiTexts(homeBlocks)}
            />
          </Suspense>
        </section>
      );
    }

    if (secId === 'library') {
      if (!layout.showLibrarySection) return null;
      const heading = layout.libraryHeading || DEFAULT_HOME_LAYOUT_CONFIG.libraryHeading;
      const subheading = layout.librarySubheading;
      return (
        <section key="library" className="space-y-6">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div className="space-y-1">
              <h2
                className="text-2xl sm:text-3xl font-bold text-slate-900"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                {heading}
              </h2>
              {subheading && (
                <p className="text-sm text-slate-600 max-w-xl">{subheading}</p>
              )}
            </div>

            {showToolbar && !loading && (
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 pointer-events-none absolute top-1/2 -translate-y-1/2 right-3" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="ابحث عن كتاب أو مؤلف..."
                    className="w-full sm:w-56 pr-9 pl-8 py-2 rounded-xl bg-white border border-slate-200 text-xs sm:text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-sky-600"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      aria-label="مسح البحث"
                      className="absolute top-1/2 -translate-y-1/2 left-2.5 text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {hasMixedDirections && (
                  <div className="inline-flex rounded-xl bg-slate-200/70 p-1 shrink-0">
                    {(
                      [
                        { id: 'all', label: 'الكل' },
                        { id: 'rtl', label: 'عربي' },
                        { id: 'ltr', label: 'إنجليزي' },
                      ] as const
                    ).map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setDirectionFilter(item.id)}
                        className={`px-3 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                          directionFilter === item.id
                            ? 'bg-white text-slate-900 shadow-2xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {loading ? (
            <div className={`grid ${gridColsClass} gap-4 sm:gap-6`}>
              {[1, 2, 3, 4].map((item) => (
                <div key={item} className="space-y-3 animate-pulse">
                  <div className="aspect-[3/4] w-full rounded-lg bg-slate-200" />
                  <div className="h-4 w-4/5 bg-slate-200 rounded" />
                  <div className="h-3 w-1/2 bg-slate-100 rounded" />
                </div>
              ))}
            </div>
          ) : orderedBooks.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-8 sm:p-10 text-center space-y-4 max-w-xl mx-auto">
              <div className="w-12 h-12 rounded-2xl bg-sky-50 text-sky-600 flex items-center justify-center mx-auto">
                <BookOpen className="w-6 h-6" />
              </div>
              <div className="space-y-1.5">
                <h3 className="text-lg font-bold text-slate-900">لا توجد كتب منشورة حالياً</h3>
                <p className="text-sm text-slate-600">
                  يمكنك تصفح الكتاب التعليمي التجريبي لاستعراض تجربة القراءة التفاعلية والوسائط.
                </p>
              </div>
              <button
                type="button"
                onClick={onOpenSample}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <span>فتح الكتاب التجريبي التفاعلي</span>
                <ArrowLeft className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <>
              {featuredBook && (
                <div
                  onClick={() => onOpenBook(featuredBook.id)}
                  className="group relative rounded-2xl bg-white border border-slate-200/90 p-5 sm:p-7 md:p-8 shadow-xs hover:border-sky-300 hover:shadow-md transition-all cursor-pointer overflow-hidden"
                >
                  <div className="pointer-events-none absolute -top-24 -left-24 w-64 h-64 rounded-full bg-sky-50/80 blur-2xl" />
                  <div className="relative flex flex-col sm:flex-row items-center gap-6 sm:gap-8 md:gap-10">
                    <div className="w-40 sm:w-44 md:w-48 shrink-0">
                      <BookCoverArt book={featuredBook} index={0} priority />
                    </div>
                    <div className="flex-1 text-center sm:text-right space-y-3 min-w-0">
                      <div className="flex items-center justify-center sm:justify-start gap-2 text-xs text-slate-500 font-medium">
                        <span className="text-sky-700 font-semibold">أحدث إصدار</span>
                        <span aria-hidden="true">·</span>
                        <span>{featuredBook.direction === 'rtl' ? 'تصفح عربي' : 'تصفح إنجليزي'}</span>
                      </div>
                      <h3
                        className="text-2xl sm:text-3xl font-bold text-slate-900 group-hover:text-sky-800 transition-colors leading-snug"
                        style={{ fontFamily: 'var(--font-display)' }}
                      >
                        {featuredBook.title}
                      </h3>
                      {featuredBook.author && (
                        <p className="text-sm font-medium text-slate-500">{featuredBook.author}</p>
                      )}
                      {featuredBook.subtitle && (
                        <p className="text-sm sm:text-[15px] text-slate-600 leading-relaxed max-w-2xl line-clamp-3">
                          {featuredBook.subtitle}
                        </p>
                      )}
                      <div className="pt-2">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenBook(featuredBook.id);
                          }}
                          className="inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-semibold group-hover:bg-sky-600 transition-colors cursor-pointer"
                        >
                          <span>اقرأ الكتاب الآن</span>
                          <ArrowLeft className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {filteredBooks.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-300 bg-white py-12 px-4 text-center space-y-2">
                  <p className="text-sm font-semibold text-slate-700">
                    لا توجد كتب مطابقة للبحث الحالي
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setDirectionFilter('all');
                    }}
                    className="text-xs font-semibold text-sky-700 hover:text-sky-900 underline cursor-pointer"
                  >
                    عرض جميع الكتب
                  </button>
                </div>
              ) : groupedSections ? (
                <div className="space-y-10">
                  {layout.libraryGroupOrder
                    .filter((gid) => layout.visibleLibraryGroups[gid] !== false)
                    .map((gid, secIdx) => {
                      const items = groupedSections[gid];
                      if (!items || items.length === 0) return null;
                      const meta = groupMeta[gid];
                      const SecIcon = meta.icon;
                      return (
                        <div key={gid} className="space-y-4">
                          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 pb-3">
                            <div className="flex items-center gap-2.5">
                              <div
                                className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 ${meta.accentCls}`}
                              >
                                <SecIcon className="w-4 h-4" />
                              </div>
                              <div>
                                <h3
                                  className="text-lg font-bold text-slate-900 leading-tight"
                                  style={{ fontFamily: 'var(--font-display)' }}
                                >
                                  {meta.title}
                                </h3>
                                <p className="text-xs text-slate-500">{meta.subtitle}</p>
                              </div>
                            </div>
                            <span className="text-xs font-semibold text-slate-500 tabular-nums">
                              {items.length} {items.length === 1 ? 'كتاب' : 'كتب'}
                            </span>
                          </div>

                          <div
                            className={
                              layout.libraryDisplayMode === 'compact'
                                ? 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5'
                                : `grid ${gridColsClass} gap-x-4 gap-y-7 sm:gap-x-6 sm:gap-y-9`
                            }
                          >
                            {items.map((book, idx) => renderBookCard(book, secIdx * 3 + idx))}
                          </div>
                        </div>
                      );
                    })}
                </div>
              ) : shelfBooks.length > 0 ? (
                <div className="space-y-4">
                  {featuredBook && (
                    <h3 className="text-sm font-bold text-slate-700">جميع الإصدارات</h3>
                  )}
                  <div
                    className={
                      layout.libraryDisplayMode === 'compact'
                        ? 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5'
                        : `grid ${gridColsClass} gap-x-4 gap-y-7 sm:gap-x-6 sm:gap-y-9`
                    }
                  >
                    {shelfBooks.map((book, idx) =>
                      renderBookCard(book, featuredBook ? idx + 1 : idx)
                    )}
                  </div>
                </div>
              ) : null}
            </>
          )}
        </section>
      );
    }

    return null;
  };

  return (
    <div dir="rtl" className="min-h-screen flex flex-col bg-[#F8FAFC] text-slate-900">
      {/* ONE Unified Sticky Header */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200/90">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            {siteSettings.logoUrl ? (
              <div className="w-10 h-10 rounded-xl border border-slate-200 bg-white overflow-hidden shrink-0 flex items-center justify-center p-1">
                <ResilientImage
                  src={siteSettings.logoUrl}
                  alt={title}
                  compactFallback
                  className="w-full h-full object-contain"
                />
              </div>
            ) : (
              <div className="w-10 h-10 rounded-xl bg-slate-900 text-white flex items-center justify-center shrink-0">
                <BookOpen className="w-5 h-5" />
              </div>
            )}
            <h1
              className="text-lg sm:text-xl font-bold tracking-tight text-slate-900 truncate"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {title}
            </h1>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <span className="hidden sm:inline text-xs font-medium text-slate-500 whitespace-nowrap tabular-nums">
              {loading
                ? 'جارٍ التحديث...'
                : `${orderedBooks.length} ${orderedBooks.length === 1 ? 'كتاب' : 'كتب'}`}
            </span>
            {subscriberName && (
              <div className="hidden md:flex flex-col items-end leading-tight max-w-[180px]">
                <span className="text-xs font-semibold text-slate-800 truncate w-full text-left">
                  {subscriberName}
                </span>
                {programLabel && (
                  <span className="text-[10px] text-sky-700 font-medium truncate w-full text-left">
                    {programLabel}
                  </span>
                )}
              </div>
            )}
            {onLogout && (
              <button
                type="button"
                onClick={onLogout}
                title="تسجيل خروج"
                aria-label="تسجيل خروج"
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-red-50 hover:text-red-600 hover:border-red-200 text-xs font-semibold transition-colors cursor-pointer shrink-0"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">خروج</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Unified Configurable Home + Library Body */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-8">
        {layout.sectionOrder.map((secId) => renderSection(secId))}
      </main>

      {subscriber && courseSchedule && (
        <SubscriberCalendarModal
          open={calendarOpen}
          onClose={handleCloseCalendar}
          schedule={courseSchedule}
          subscriber={subscriber}
          subscriberToken={subscriberToken}
          books={orderedBooks}
          videoLessons={videoLessons}
          matchingSubjects={matchingSubjects}
          onOpenBook={onOpenBook}
        />
      )}

      {corrOpen && subscriber && (
        <Suspense fallback={null}>
          <StudentCorrectionsModal
            isOpen={corrOpen}
            onClose={() => setCorrOpen(false)}
            studentId={subscriber.id}
            studentName={subscriber.name}
            corrections={corrections}
            onRefresh={loadCorrections}
            currentLang="ar"
          />
        </Suspense>
      )}

      <SocialFooter socialLinks={siteSettings.socialLinks} />
    </div>
  );
}
