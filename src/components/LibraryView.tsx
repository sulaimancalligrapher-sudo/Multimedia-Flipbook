import { ArrowLeft, BookOpen } from 'lucide-react';
import type { BookSummary, SiteSettings } from '../types/flipbook';
import ResilientImage from './ResilientImage';
import SocialFooter from './SocialFooter';

interface LibraryViewProps {
  books: BookSummary[];
  loading: boolean;
  siteSettings: SiteSettings;
  onOpenBook: (bookId: string) => void;
  onOpenSample: () => void;
}

export default function LibraryView({
  books,
  loading,
  siteSettings,
  onOpenBook,
  onOpenSample,
}: LibraryViewProps) {
  const title = siteSettings.siteTitle?.trim() || 'مكتبة الكتب التفاعلية';

  return (
    <div dir="rtl" className="min-h-screen flex flex-col bg-[#F8FAFC] text-slate-900">
      {/* Clean Library Header */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200">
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

          <span className="text-xs font-medium text-slate-500 whitespace-nowrap shrink-0">
            {loading ? 'جارٍ التحديث...' : `${books.length} ${books.length === 1 ? 'كتاب' : 'كتب'}`}
          </span>
        </div>
      </header>

      {/* Main Books Shelf */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-8">
        <div className="space-y-1.5">
          <h2
            className="text-2xl sm:text-3xl font-bold text-slate-900"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            الإصدارات التفاعلية
          </h2>
          <p className="text-sm text-slate-600 max-w-2xl">
            اختر الكتاب لفتح الصفحات التفاعلية مع الشروحات والوسائط والتمارين.
          </p>
        </div>

        {loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {[1, 2, 3].map((item) => (
              <div
                key={item}
                className="h-56 rounded-2xl border border-slate-200 bg-white p-6 flex flex-col justify-between animate-pulse"
              >
                <div className="space-y-3">
                  <div className="h-4 w-20 bg-slate-200 rounded" />
                  <div className="h-6 w-3/4 bg-slate-200 rounded" />
                  <div className="h-4 w-full bg-slate-100 rounded" />
                </div>
                <div className="h-10 w-full bg-slate-200 rounded-xl" />
              </div>
            ))}
          </div>
        ) : books.length === 0 ? (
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
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {books.map((book) => (
              <article
                key={book.id}
                onClick={() => onOpenBook(book.id)}
                className="group bg-white rounded-2xl border border-slate-200 overflow-hidden flex flex-col justify-between hover:border-sky-300 hover:shadow-md transition-all cursor-pointer"
              >
                <div>
                  <div className="relative aspect-[4/3] w-full bg-slate-100 border-b border-slate-100 overflow-hidden">
                    {book.coverUrl ? (
                      <ResilientImage
                        src={book.coverUrl}
                        alt={book.title}
                        compactFallback
                        className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                      />
                    ) : (
                      <div className="w-full h-full bg-gradient-to-br from-slate-800 via-slate-900 to-sky-950 p-5 flex flex-col justify-between text-white">
                        <div className="flex items-center justify-between text-sky-300/90">
                          <BookOpen className="w-5 h-5" />
                          <span className="text-[11px] font-semibold">
                            {book.direction === 'rtl' ? 'عربي' : 'إنجليزي'}
                          </span>
                        </div>
                        <div
                          className="text-lg font-bold line-clamp-2 leading-snug"
                          style={{ fontFamily: 'var(--font-display)' }}
                        >
                          {book.title}
                        </div>
                      </div>
                    )}
                    <span className="absolute top-3 left-3 text-[11px] font-semibold text-slate-800 bg-white/95 border border-slate-200/80 px-2.5 py-0.5 rounded-lg shadow-2xs">
                      {book.direction === 'rtl' ? 'تصفح عربي' : 'تصفح إنجليزي'}
                    </span>
                  </div>

                  <div className="p-5 pb-3 space-y-1.5">
                    <h3
                      className="text-xl font-bold text-slate-900 group-hover:text-sky-700 transition-colors line-clamp-2"
                      style={{ fontFamily: 'var(--font-display)' }}
                    >
                      {book.title}
                    </h3>
                    {book.author && (
                      <p className="text-xs font-medium text-slate-500">{book.author}</p>
                    )}
                    {book.subtitle && (
                      <p className="text-sm text-slate-600 leading-relaxed line-clamp-2">
                        {book.subtitle}
                      </p>
                    )}
                  </div>
                </div>

                <div className="px-5 pb-5 pt-2">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenBook(book.id);
                    }}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-semibold group-hover:bg-sky-600 transition-colors cursor-pointer"
                  >
                    <span>فتح الكتاب</span>
                    <ArrowLeft className="w-4 h-4" />
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </main>

      <SocialFooter socialLinks={siteSettings.socialLinks} />
    </div>
  );
}
