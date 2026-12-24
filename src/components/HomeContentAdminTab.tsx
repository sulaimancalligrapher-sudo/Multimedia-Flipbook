import { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  BookOpen,
  CheckCircle2,
  Eye,
  EyeOff,
  LayoutGrid,
  List,
  Save,
} from 'lucide-react';
import type { BookSummary, CourseScheduleData } from '../types/flipbook';
import { DEFAULT_WEBHOOK_URL, setPortalAuthContext } from '../portal/bridge/portalApi';
import type { HomeContentBlock } from '../portal/bridge/types';
import {
  extractHomeLayoutConfig,
  fetchHomeContentFromSheets,
  getLocalHomeContentBlocks,
  getLocalHomeLayoutConfig,
  mergeHomeLayoutIntoBlocks,
  saveHomeContentToSheets,
  saveLocalHomeContentBlocks,
  stripSystemHomeBlocks,
  type HomeLayoutConfig,
  type HomeSectionId,
  type LibraryGroupId,
} from '../portal/bridge/homeContent';
import { HomeContentAdminManager } from '../portal/components/HomeContentManager';

export interface HomeContentAdminTabProps {
  adminToken: string;
  onSessionExpired?: (message?: string) => void;
  courseSchedule: CourseScheduleData | null;
  books?: BookSummary[];
}

const SECTION_LABELS: Record<HomeSectionId, { title: string; desc: string }> = {
  welcome: {
    title: 'بطاقة الترحيب والأزرار السريعة',
    desc: 'اسم المشترك والبرنامج وأزرار التقويم وتصحيحات المعلم وتيليغرام والصفحة العامة',
  },
  content: {
    title: 'كتل محتوى الرئيسية',
    desc: 'الإعلانات ومعرض الشرائح والفيديو والروابط المدارة أسفل هذه اللوحة',
  },
  library: {
    title: 'مكتبة الكتب التفاعلية',
    desc: 'أرفف الكتب التفاعلية ومربع البحث والتصفية',
  },
};

const GROUP_LABELS: Record<LibraryGroupId, string> = {
  program: 'برنامجي وكتبي',
  students: 'كتب خاصة بك',
  general: 'المكتبة العامة',
};

function moveItem<T>(arr: T[], idx: number, dir: -1 | 1): T[] {
  const next = [...arr];
  const target = idx + dir;
  if (target < 0 || target >= next.length) return next;
  const tmp = next[idx];
  next[idx] = next[target];
  next[target] = tmp;
  return next;
}

export default function HomeContentAdminTab({
  adminToken,
  onSessionExpired,
  courseSchedule,
  books = [],
}: HomeContentAdminTabProps) {
  setPortalAuthContext({
    adminToken,
    onSessionExpired: onSessionExpired ? () => onSessionExpired() : undefined,
  });

  const [allBlocks, setAllBlocks] = useState<HomeContentBlock[]>(() =>
    getLocalHomeContentBlocks()
  );
  const [layout, setLayout] = useState<HomeLayoutConfig>(() =>
    getLocalHomeLayoutConfig()
  );
  const [savingLayout, setSavingLayout] = useState(false);
  const [layoutNotice, setLayoutNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [layoutOpen, setLayoutOpen] = useState(true);

  useEffect(() => {
    setPortalAuthContext({
      adminToken,
      onSessionExpired: onSessionExpired ? () => onSessionExpired() : undefined,
    });
    let cancelled = false;
    fetchHomeContentFromSheets()
      .then((res) => {
        if (!cancelled && Array.isArray(res.blocks)) {
          setAllBlocks(res.blocks);
          setLayout(extractHomeLayoutConfig(res.blocks));
          saveLocalHomeContentBlocks(res.blocks);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [adminToken, onSessionExpired]);

  const orderedAdminBooks = useMemo(() => {
    const published = books.filter((b) => b.published);
    const list = published.length > 0 ? published : books;
    const orderMap = new Map<string, number>();
    layout.bookOrder.forEach((id, idx) => orderMap.set(id, idx));
    return [...list].sort((a, b) => {
      const ai = orderMap.has(a.id) ? (orderMap.get(a.id) as number) : Number.MAX_SAFE_INTEGER;
      const bi = orderMap.has(b.id) ? (orderMap.get(b.id) as number) : Number.MAX_SAFE_INTEGER;
      return ai - bi;
    });
  }, [books, layout.bookOrder]);

  const handleMoveBook = (idx: number, dir: -1 | 1) => {
    const ids = orderedAdminBooks.map((b) => b.id);
    const nextIds = moveItem(ids, idx, dir);
    setLayout((prev) => ({ ...prev, bookOrder: nextIds }));
  };

  const handleSaveLayout = async () => {
    setSavingLayout(true);
    setLayoutNotice(null);
    try {
      const merged = mergeHomeLayoutIntoBlocks(allBlocks, layout);
      setAllBlocks(merged);
      saveLocalHomeContentBlocks(merged);
      const res = await saveHomeContentToSheets(DEFAULT_WEBHOOK_URL, merged);
      if (res.success) {
        setLayoutNotice({
          type: 'ok',
          text: 'تم حفظ ترتيب وإعدادات الصفحة الرئيسية والمكتبة في ورقة محتوى_الرئيسية بنجاح.',
        });
      } else {
        setLayoutNotice({
          type: 'err',
          text: res.message || 'تم الحفظ محلياً، تعذرت المزامنة مع السحابة.',
        });
      }
    } catch (err) {
      setLayoutNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'تعذر حفظ الترتيب.',
      });
    } finally {
      setSavingLayout(false);
    }
  };

  const sectionVisible = (id: HomeSectionId) =>
    id === 'welcome'
      ? layout.showWelcomeCard
      : id === 'content'
      ? layout.showContentBlocks
      : layout.showLibrarySection;

  const toggleSection = (id: HomeSectionId) => {
    setLayout((prev) => {
      if (id === 'welcome') return { ...prev, showWelcomeCard: !prev.showWelcomeCard };
      if (id === 'content') return { ...prev, showContentBlocks: !prev.showContentBlocks };
      return { ...prev, showLibrarySection: !prev.showLibrarySection };
    });
  };

  return (
    <div dir="rtl" className="w-full space-y-6">
      {/* Unified Post-Login Home & Library Layout Control */}
      <section className="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-slate-100 bg-slate-50/70">
          <div className="space-y-0.5">
            <h3 className="text-sm sm:text-base font-extrabold text-slate-900">
              ترتيب الصفحة الرئيسية والمكتبة (بعد تسجيل الدخول)
            </h3>
            <p className="text-xs text-slate-500">
              تحكم بترتيب الأقسام وأرفف الكتب وترتيب الكتب وطريقة عرضها — يُحفظ داخل ورقة محتوى_الرئيسية مباشرة.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setLayoutOpen((v) => !v)}
              className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              {layoutOpen ? 'طي الإعدادات' : 'فتح الإعدادات'}
            </button>
            <button
              type="button"
              disabled={savingLayout}
              onClick={() => void handleSaveLayout()}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-slate-900 hover:bg-sky-700 disabled:opacity-50 text-white text-xs font-bold transition-colors cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{savingLayout ? 'جارٍ الحفظ...' : 'حفظ الترتيب'}</span>
            </button>
          </div>
        </div>

        {layoutNotice && (
          <div
            className={`mx-5 mt-4 flex items-center gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-bold ${
              layoutNotice.type === 'ok'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                : 'border-amber-200 bg-amber-50 text-amber-900'
            }`}
          >
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{layoutNotice.text}</span>
          </div>
        )}

        {layoutOpen && (
          <div className="p-5 grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Column 1: Main sections order + welcome buttons */}
            <div className="space-y-5">
              <div className="space-y-2">
                <h4 className="text-xs font-extrabold text-slate-700">ترتيب الأقسام الرئيسية وإظهارها</h4>
                <div className="space-y-2">
                  {layout.sectionOrder.map((secId, idx) => {
                    const vis = sectionVisible(secId);
                    const meta = SECTION_LABELS[secId];
                    return (
                      <div
                        key={secId}
                        className={`flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 ${
                          vis ? 'border-slate-200 bg-white' : 'border-dashed border-slate-200 bg-slate-50 opacity-70'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-extrabold text-slate-900">{meta.title}</div>
                          <div className="text-[11px] text-slate-500 truncate">{meta.desc}</div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => toggleSection(secId)}
                            title={vis ? 'إخفاء القسم' : 'إظهار القسم'}
                            className={`p-1.5 rounded-lg border cursor-pointer ${
                              vis
                                ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                                : 'border-slate-200 bg-white text-slate-400'
                            }`}
                          >
                            {vis ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                          </button>
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() =>
                              setLayout((prev) => ({
                                ...prev,
                                sectionOrder: moveItem(prev.sectionOrder, idx, -1),
                              }))
                            }
                            aria-label="تحريك لأعلى"
                            className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 disabled:opacity-30 cursor-pointer"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === layout.sectionOrder.length - 1}
                            onClick={() =>
                              setLayout((prev) => ({
                                ...prev,
                                sectionOrder: moveItem(prev.sectionOrder, idx, 1),
                              }))
                            }
                            aria-label="تحريك لأسفل"
                            className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 disabled:opacity-30 cursor-pointer"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2">
                <h4 className="text-xs font-extrabold text-slate-700">أزرار بطاقة الترحيب وعنوان المكتبة</h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <label className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs font-bold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={layout.showCorrectionsButton}
                      onChange={(e) =>
                        setLayout((prev) => ({ ...prev, showCorrectionsButton: e.target.checked }))
                      }
                      className="rounded border-slate-300"
                    />
                    <span>زر «تصحيحات المعلم»</span>
                  </label>
                  <label className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs font-bold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={layout.showPublicPortalButton}
                      onChange={(e) =>
                        setLayout((prev) => ({ ...prev, showPublicPortalButton: e.target.checked }))
                      }
                      className="rounded border-slate-300"
                    />
                    <span>زر «الصفحة العامة»</span>
                  </label>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                  <input
                    type="text"
                    value={layout.libraryHeading}
                    onChange={(e) =>
                      setLayout((prev) => ({ ...prev, libraryHeading: e.target.value }))
                    }
                    placeholder="عنوان قسم المكتبة"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-800 focus:outline-none focus:border-sky-600"
                  />
                  <input
                    type="text"
                    value={layout.librarySubheading}
                    onChange={(e) =>
                      setLayout((prev) => ({ ...prev, librarySubheading: e.target.value }))
                    }
                    placeholder="وصف مختصر تحت العنوان"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-700 focus:outline-none focus:border-sky-600"
                  />
                </div>
              </div>
            </div>

            {/* Column 2: Library group order + display mode + book order */}
            <div className="space-y-5">
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-xs font-extrabold text-slate-700">ترتيب مجموعات الكتب وطريقة العرض</h4>
                  <div className="inline-flex items-center gap-1 rounded-lg bg-slate-100 p-0.5">
                    <button
                      type="button"
                      onClick={() => setLayout((prev) => ({ ...prev, libraryDisplayMode: 'grid' }))}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-bold cursor-pointer ${
                        layout.libraryDisplayMode === 'grid'
                          ? 'bg-white text-slate-900 shadow-2xs'
                          : 'text-slate-500'
                      }`}
                    >
                      <LayoutGrid className="w-3 h-3" />
                      <span>أغلفة</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setLayout((prev) => ({ ...prev, libraryDisplayMode: 'compact' }))}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-bold cursor-pointer ${
                        layout.libraryDisplayMode === 'compact'
                          ? 'bg-white text-slate-900 shadow-2xs'
                          : 'text-slate-500'
                      }`}
                    >
                      <List className="w-3 h-3" />
                      <span>مدمج</span>
                    </button>
                  </div>
                </div>

                {layout.libraryDisplayMode === 'grid' && (
                  <div className="flex items-center gap-2 text-[11px] font-bold text-slate-600">
                    <span>عدد الأعمدة على الكمبيوتر:</span>
                    {([3, 4] as const).map((cols) => (
                      <button
                        key={cols}
                        type="button"
                        onClick={() => setLayout((prev) => ({ ...prev, libraryColumns: cols }))}
                        className={`px-2.5 py-1 rounded-lg border cursor-pointer ${
                          layout.libraryColumns === cols
                            ? 'border-sky-600 bg-sky-50 text-sky-800'
                            : 'border-slate-200 bg-white text-slate-600'
                        }`}
                      >
                        {cols} أعمدة
                      </button>
                    ))}
                  </div>
                )}

                <div className="space-y-2 pt-1">
                  {layout.libraryGroupOrder.map((gid, idx) => {
                    const vis = layout.visibleLibraryGroups[gid] !== false;
                    return (
                      <div
                        key={gid}
                        className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 ${
                          vis ? 'border-slate-200 bg-white' : 'border-dashed border-slate-200 bg-slate-50 opacity-70'
                        }`}
                      >
                        <span className="text-xs font-bold text-slate-800">{GROUP_LABELS[gid]}</span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() =>
                              setLayout((prev) => ({
                                ...prev,
                                visibleLibraryGroups: {
                                  ...prev.visibleLibraryGroups,
                                  [gid]: !vis,
                                },
                              }))
                            }
                            className={`p-1.5 rounded-lg border cursor-pointer ${
                              vis
                                ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                                : 'border-slate-200 bg-white text-slate-400'
                            }`}
                          >
                            {vis ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                          </button>
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() =>
                              setLayout((prev) => ({
                                ...prev,
                                libraryGroupOrder: moveItem(prev.libraryGroupOrder, idx, -1),
                              }))
                            }
                            className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 disabled:opacity-30 cursor-pointer"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === layout.libraryGroupOrder.length - 1}
                            onClick={() =>
                              setLayout((prev) => ({
                                ...prev,
                                libraryGroupOrder: moveItem(prev.libraryGroupOrder, idx, 1),
                              }))
                            }
                            className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 disabled:opacity-30 cursor-pointer"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {orderedAdminBooks.length > 1 && (
                <div className="space-y-2">
                  <h4 className="text-xs font-extrabold text-slate-700 flex items-center gap-1.5">
                    <BookOpen className="w-3.5 h-3.5 text-sky-700" />
                    <span>ترتيب عرض الكتب ({orderedAdminBooks.length})</span>
                  </h4>
                  <div className="max-h-48 overflow-y-auto space-y-1.5 pr-0.5">
                    {orderedAdminBooks.map((book, idx) => (
                      <div
                        key={book.id}
                        className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-1.5"
                      >
                        <div className="min-w-0 flex items-center gap-2">
                          <span className="text-[11px] font-mono text-slate-400 w-5">{idx + 1}.</span>
                          <span className="text-xs font-bold text-slate-800 truncate">{book.title}</span>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => handleMoveBook(idx, -1)}
                            className="p-1 rounded border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 disabled:opacity-30 cursor-pointer"
                          >
                            <ArrowUp className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === orderedAdminBooks.length - 1}
                            onClick={() => handleMoveBook(idx, 1)}
                            className="p-1 rounded border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 disabled:opacity-30 cursor-pointer"
                          >
                            <ArrowDown className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Existing Home Content Blocks Manager */}
      <HomeContentAdminManager
        webhookUrl={DEFAULT_WEBHOOK_URL}
        blocks={stripSystemHomeBlocks(allBlocks)}
        onUpdateBlocks={(next: HomeContentBlock[]) => {
          const withLayout = mergeHomeLayoutIntoBlocks(next, layout);
          setAllBlocks(withLayout);
          saveLocalHomeContentBlocks(withLayout);
        }}
        coursePrograms={courseSchedule?.programs || []}
        courseSchedule={courseSchedule || undefined}
      />
    </div>
  );
}
