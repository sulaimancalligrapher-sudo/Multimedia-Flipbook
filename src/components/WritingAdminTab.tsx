import { useCallback, useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  ExternalLink,
  Eye,
  PenTool,
  Pencil,
  Plus,
  RefreshCw,
  Save,
  Settings2,
  Trash2,
  Upload,
  Volume2,
  X,
} from 'lucide-react';
import type {
  WritingDifficultyLevel,
  WritingHistoryItem,
  WritingLesson,
  WritingLessonSubject,
} from '../types/flipbook';
import {
  DEFAULT_WRITING_CATEGORIES,
  deleteWritingLessonAdmin,
  fetchWritingCategories,
  fetchWritingHistory,
  fetchWritingSubjects,
  manageWritingSubjectAdmin,
  saveWritingCategoriesAdmin,
  saveWritingLessonAdmin,
} from '../utils/writingClient';
import { playArabicLessonAudio } from '../utils/arabicAudio';
import {
  DEFAULT_MAX_RETRIES,
  getRetryPolicyLabel,
  getRetryPolicyMode,
  type RetryPolicyMode,
} from '../utils/retryLimit';
import WritingArena from './WritingArena';

interface WritingAdminTabProps {
  adminToken: string;
  subjects: WritingLessonSubject[];
  onSubjectsUpdated: (subjects: WritingLessonSubject[]) => void;
  onUploadMedia: (file: File) => Promise<string | null>;
  onPreviewLesson?: (subject: WritingLessonSubject, lesson: WritingLesson) => void;
}

export default function WritingAdminTab({
  adminToken,
  subjects,
  onSubjectsUpdated,
  onUploadMedia,
  onPreviewLesson,
}: WritingAdminTabProps) {
  const [selectedSubject, setSelectedSubject] = useState(subjects[0]?.subjectName || '');
  const [categories, setCategories] = useState<string[]>(DEFAULT_WRITING_CATEGORIES);
  const [lessonNumber, setLessonNumber] = useState(1);
  const [category, setCategory] = useState('حرف');
  const [title, setTitle] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [autoReadText, setAutoReadText] = useState('');
  const [repeatCount, setRepeatCount] = useState(3);
  const [difficultyLevel, setDifficultyLevel] = useState<WritingDifficultyLevel>('medium');
  const [strokeSteps, setStrokeSteps] = useState('');
  const [retryMode, setRetryMode] = useState<RetryPolicyMode>('limited');
  const [retryCountInput, setRetryCountInput] = useState(DEFAULT_MAX_RETRIES);

  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [history, setHistory] = useState<WritingHistoryItem[]>([]);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [localPreview, setLocalPreview] = useState<{
    subject: WritingLessonSubject;
    lesson: WritingLesson;
  } | null>(null);

  // Subject & Category modals
  const [subjectModalOpen, setSubjectModalOpen] = useState(false);
  const [newSubjectName, setNewSubjectName] = useState('');
  const [editingSubjectName, setEditingSubjectName] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');

  const [categoryModalOpen, setCategoryModalOpen] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');

  useEffect(() => {
    if (!selectedSubject && subjects.length > 0) {
      setSelectedSubject(subjects[0].subjectName);
    }
  }, [subjects, selectedSubject]);

  useEffect(() => {
    void fetchWritingCategories().then((cats) => {
      if (cats.length > 0) {
        setCategories(cats);
        setCategory((cur) => (cats.includes(cur) ? cur : cats[0]));
      }
    });
    void fetchWritingHistory(adminToken).then((r) => {
      if (r.success) setHistory(r.history);
    });
  }, [adminToken]);

  const activeSubjectObj = subjects.find((s) => s.subjectName === selectedSubject) || null;

  const refreshAll = useCallback(async () => {
    setLoading(true);
    try {
      const [subRes, histRes, cats] = await Promise.all([
        fetchWritingSubjects(),
        fetchWritingHistory(adminToken),
        fetchWritingCategories(),
      ]);
      if (subRes.success) onSubjectsUpdated(subRes.subjects);
      if (histRes.success) setHistory(histRes.history);
      if (cats.length > 0) setCategories(cats);
    } finally {
      setLoading(false);
    }
  }, [adminToken, onSubjectsUpdated]);

  const resetForm = (nextNum?: number) => {
    setLessonNumber(nextNum ?? ((activeSubjectObj?.lessons.length || 0) + 1));
    setCategory(categories[0] || 'حرف');
    setTitle('');
    setImageUrl('');
    setAutoReadText('');
    setRepeatCount(3);
    setDifficultyLevel('medium');
    setStrokeSteps('');
    setRetryMode('limited');
    setRetryCountInput(DEFAULT_MAX_RETRIES);
  };

  const loadLessonForEdit = (subjName: string, l: WritingLesson) => {
    setSelectedSubject(subjName);
    setLessonNumber(l.lessonNumber);
    setCategory(l.category || 'حرف');
    setTitle(l.title);
    setImageUrl(l.imageUrl || '');
    setAutoReadText(l.autoReadText || '');
    setRepeatCount(l.repeatCount || 3);
    setDifficultyLevel(l.difficultyLevel || 'medium');
    setStrokeSteps(l.strokeSteps || '');
    const mode = getRetryPolicyMode(l);
    setRetryMode(mode);
    setRetryCountInput(
      mode === 'limited' ? Math.max(1, l.maxRetries || DEFAULT_MAX_RETRIES) : DEFAULT_MAX_RETRIES
    );
    setNotice(null);
  };

  const handleSave = async () => {
    const cleanSubj = selectedSubject.trim();
    const cleanTitle = title.trim();
    if (!cleanSubj || !cleanTitle) {
      setNotice({ ok: false, text: 'يرجى تحديد موضوع الدرس وإدخال عنوان الصورة / الحرف.' });
      return;
    }
    const maxRetries =
      retryMode === 'unlimited' ? -1 : retryMode === 'disabled' ? 0 : Math.max(1, retryCountInput);
    const lesson: WritingLesson = {
      id: `writing-${cleanSubj}-${lessonNumber}`,
      lessonNumber: Math.max(1, lessonNumber),
      category: category.trim() || 'حرف',
      imageUrl: imageUrl.trim(),
      title: cleanTitle,
      autoReadText: autoReadText.trim() || cleanTitle,
      repeatCount: Math.max(1, Number(repeatCount) || 3),
      difficultyLevel,
      strokeSteps: strokeSteps.trim(),
      allowRetry: maxRetries !== 0,
      maxRetries,
    };
    setSaving(true);
    setNotice(null);
    try {
      const res = await saveWritingLessonAdmin(adminToken, cleanSubj, lesson);
      if (res.success && res.subjects) {
        onSubjectsUpdated(res.subjects);
        setNotice({ ok: true, text: `تم حفظ الدرس ${lesson.lessonNumber} في ورقة «ArabicLessons».` });
      } else {
        setNotice({ ok: false, text: res.error || 'تعذر حفظ الدرس.' });
      }
    } catch {
      setNotice({ ok: false, text: 'تعذر الاتصال بالخادم.' });
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteLesson = async (subjName: string, lNum: number) => {
    setSaving(true);
    try {
      const res = await deleteWritingLessonAdmin(adminToken, subjName, lNum);
      if (res.success && res.subjects) {
        onSubjectsUpdated(res.subjects);
        setNotice({ ok: true, text: `تم حذف الدرس ${lNum}.` });
      } else {
        setNotice({ ok: false, text: res.error || 'تعذر حذف الدرس.' });
      }
    } finally {
      setSaving(false);
    }
  };

  const handleImageFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingImage(true);
    try {
      const url = await onUploadMedia(file);
      if (url) setImageUrl(url);
    } finally {
      setUploadingImage(false);
    }
  };

  const handleRenameSubject = async (oldName: string) => {
    const cleanNew = renameDraft.trim();
    if (!cleanNew || cleanNew === oldName) {
      setEditingSubjectName(null);
      return;
    }
    const res = await manageWritingSubjectAdmin(adminToken, {
      op: 'rename',
      subjectName: oldName,
      newName: cleanNew,
    });
    if (res.success && res.subjects) {
      onSubjectsUpdated(res.subjects);
      if (selectedSubject === oldName) setSelectedSubject(cleanNew);
      setEditingSubjectName(null);
      setRenameDraft('');
    }
  };

  const handleDeleteSubject = async (subjName: string) => {
    const res = await manageWritingSubjectAdmin(adminToken, { op: 'delete', subjectName: subjName });
    if (res.success && res.subjects) {
      onSubjectsUpdated(res.subjects);
      if (selectedSubject === subjName) {
        setSelectedSubject(res.subjects[0]?.subjectName || '');
      }
    }
  };

  const handleMoveSubject = async (index: number, delta: number) => {
    const nextIdx = index + delta;
    if (nextIdx < 0 || nextIdx >= subjects.length) return;
    const names = subjects.map((s) => s.subjectName);
    [names[index], names[nextIdx]] = [names[nextIdx], names[index]];
    const res = await manageWritingSubjectAdmin(adminToken, { op: 'reorder', orderedNames: names });
    if (res.success && res.subjects) onSubjectsUpdated(res.subjects);
  };

  const handleAddCategory = async () => {
    const clean = newCategoryName.trim();
    if (!clean) return;
    const updated = Array.from(new Set([...categories, clean]));
    const res = await saveWritingCategoriesAdmin(adminToken, updated);
    setCategories(res.categories);
    setCategory(clean);
    setNewCategoryName('');
  };

  const handleDeleteCategory = async (cat: string) => {
    const updated = categories.filter((c) => c !== cat);
    const res = await saveWritingCategoriesAdmin(
      adminToken,
      updated.length > 0 ? updated : DEFAULT_WRITING_CATEGORIES
    );
    setCategories(res.categories);
    if (category === cat) setCategory(res.categories[0] || 'حرف');
  };

  const triggerPreview = (subj: WritingLessonSubject, l: WritingLesson) => {
    if (onPreviewLesson) {
      onPreviewLesson(subj, l);
    } else {
      setLocalPreview({ subject: subj, lesson: l });
    }
  };

  return (
    <div dir="rtl" className="space-y-6">
      {/* Header */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-violet-100 text-violet-700 flex items-center justify-center">
            <PenTool className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-extrabold text-slate-900">الكتابة AR (ورقة «ArabicLessons»)</h2>
            <p className="text-xs text-slate-500">
              متوافق تماماً مع بنية أوراق spoke-2: <code>ArabicLessons</code> و<code>answers 4</code>.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setHistoryOpen((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 text-xs font-bold cursor-pointer"
          >
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
            <span>سجل التسليمات ({history.length})</span>
          </button>
          <button
            type="button"
            onClick={() => void refreshAll()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-violet-200 bg-violet-50 text-violet-700 hover:bg-violet-100 text-xs font-bold cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>تحديث</span>
          </button>
        </div>
      </div>

      {notice && (
        <div
          className={`rounded-xl border px-4 py-2.5 text-xs font-bold ${
            notice.ok
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-rose-200 bg-rose-50 text-rose-800'
          }`}
        >
          {notice.text}
        </div>
      )}

      {/* Lesson Form */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <h3 className="text-sm font-extrabold text-slate-900">إضافة / تعديل درس كتابة</h3>
          <button
            type="button"
            onClick={() => resetForm()}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>درس جديد</span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="md:col-span-2 space-y-1.5">
            <label className="block text-xs font-bold text-slate-700">الموضوع (العمود A)</label>
            <div className="flex items-center gap-2">
              <select
                value={selectedSubject}
                onChange={(e) => setSelectedSubject(e.target.value)}
                className="flex-1 px-3 py-2 rounded-lg border border-slate-200 text-xs bg-white focus:outline-none focus:border-violet-500"
              >
                <option value="">— اختر موضوعاً —</option>
                {subjects.map((s) => (
                  <option key={s.id} value={s.subjectName}>
                    {s.subjectName} ({s.lessons.length})
                  </option>
                ))}
                {selectedSubject && !subjects.some((s) => s.subjectName === selectedSubject) && (
                  <option value={selectedSubject}>{selectedSubject} (جديد)</option>
                )}
              </select>
              <button
                type="button"
                onClick={() => setSubjectModalOpen(true)}
                className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-violet-200 bg-violet-50 text-violet-700 hover:bg-violet-100 text-xs font-bold cursor-pointer shrink-0"
              >
                <Settings2 className="w-3.5 h-3.5" />
                <span>إدارة الدروس</span>
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-bold text-slate-700">رقم الدرس (الأفقي)</label>
            <input
              type="number"
              min={1}
              value={lessonNumber}
              onChange={(e) => setLessonNumber(Math.max(1, Number(e.target.value) || 1))}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs focus:outline-none focus:border-violet-500"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label className="block text-xs font-bold text-slate-700">الفئة</label>
            <div className="flex items-center gap-2">
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="flex-1 px-3 py-2 rounded-lg border border-slate-200 text-xs bg-white"
              >
                {categories.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => setCategoryModalOpen(true)}
                className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 text-xs font-bold cursor-pointer shrink-0"
              >
                <Settings2 className="w-3.5 h-3.5" />
                <span>إدارة</span>
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-bold text-slate-700">عنوان الصورة / الحرف للكتابة</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="مثال: أ  أو  أسد"
              className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs focus:outline-none focus:border-violet-500"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label className="block text-xs font-bold text-slate-700">رابط الصورة الإرشادية (اختياري)</label>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={imageUrl}
                onChange={(e) => setImageUrl(e.target.value)}
                placeholder="https://..."
                className="flex-1 px-3 py-2 rounded-lg border border-slate-200 text-xs"
              />
              <label className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 cursor-pointer shrink-0">
                <Upload className="w-3.5 h-3.5" />
                <span>{uploadingImage ? '...' : 'رفع'}</span>
                <input type="file" accept="image/*" className="hidden" onChange={handleImageFile} />
              </label>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-bold text-slate-700">نص للقراءة الآلية</label>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={autoReadText}
                onChange={(e) => setAutoReadText(e.target.value)}
                placeholder="مثال: حرف الألف، أسد"
                className="flex-1 px-3 py-2 rounded-lg border border-slate-200 text-xs"
              />
              <button
                type="button"
                onClick={() =>
                  void playArabicLessonAudio({ text: autoReadText.trim() || title.trim() || 'حرف الألف' })
                }
                className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-violet-200 bg-violet-50 text-violet-700 hover:bg-violet-100 text-xs font-bold cursor-pointer shrink-0"
              >
                <Volume2 className="w-3.5 h-3.5" />
                <span>استماع</span>
              </button>
            </div>
          </div>
        </div>

        <div className="space-y-1.5">
          <label className="block text-xs font-bold text-slate-700">خطوات رسم الحرف (توجيه للمتعلم)</label>
          <textarea
            rows={2}
            value={strokeSteps}
            onChange={(e) => setStrokeSteps(e.target.value)}
            placeholder="مثال: 1) ارسم خطاً عمودياً من الأعلى إلى السطر. 2) أضف الهمزة فوق الخط."
            className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs focus:outline-none focus:border-violet-500"
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div className="space-y-1">
            <label className="block text-[11px] font-bold text-slate-600">عدد التكرار المقترح</label>
            <input
              type="number"
              min={1}
              max={20}
              value={repeatCount}
              onChange={(e) => setRepeatCount(Math.max(1, Number(e.target.value) || 3))}
              className="w-full px-2.5 py-2 rounded-lg border border-slate-200 text-xs"
            />
          </div>
          <div className="space-y-1">
            <label className="block text-[11px] font-bold text-slate-600">المستوى</label>
            <select
              value={difficultyLevel}
              onChange={(e) => setDifficultyLevel(e.target.value as WritingDifficultyLevel)}
              className="w-full px-2.5 py-2 rounded-lg border border-slate-200 text-xs bg-white"
            >
              <option value="easy">سهل</option>
              <option value="medium">متوسط</option>
              <option value="hard">متقدم</option>
            </select>
          </div>
          <div className="space-y-1">
            <label className="block text-[11px] font-bold text-slate-600">سياسة الإعادة</label>
            <div className="flex items-center gap-1">
              <select
                value={retryMode}
                onChange={(e) => setRetryMode(e.target.value as RetryPolicyMode)}
                className="flex-1 px-2 py-2 rounded-lg border border-slate-200 text-xs bg-white"
              >
                <option value="limited">عدد محدد</option>
                <option value="unlimited">غير محدد</option>
                <option value="disabled">منع الإعادة</option>
              </select>
              {retryMode === 'limited' && (
                <input
                  type="number"
                  min={1}
                  max={20}
                  value={retryCountInput}
                  onChange={(e) => setRetryCountInput(Math.max(1, Number(e.target.value) || 1))}
                  className="w-12 px-1.5 py-2 rounded-lg border border-slate-200 text-xs text-center"
                />
              )}
            </div>
          </div>
        </div>

        <div className="flex justify-end pt-2">
          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={saving}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
          >
            <Save className="w-4 h-4" />
            <span>{saving ? 'جارٍ الحفظ...' : 'حفظ الدرس في ورقة ArabicLessons'}</span>
          </button>
        </div>
      </div>

      {/* Saved Lessons */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
        <h3 className="text-sm font-extrabold text-slate-900">
          دروس الكتابة المحفوظة ({activeSubjectObj?.lessons.length || 0})
        </h3>
        {!activeSubjectObj || activeSubjectObj.lessons.length === 0 ? (
          <p className="text-xs text-slate-500 py-4 text-center">
            لا توجد دروس كتابة لهذا الموضوع بعد. أضف أول درس من النموذج أعلاه.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {activeSubjectObj.lessons.map((l) => (
              <div
                key={l.id}
                className="rounded-xl border border-slate-200 p-3.5 flex flex-col gap-2 bg-slate-50/40"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="inline-block text-[10px] font-bold text-violet-700 bg-violet-100 px-2 py-0.5 rounded-md">
                      درس {l.lessonNumber} • {l.category}
                    </span>
                    <p className="text-base font-extrabold text-slate-900 mt-1">{l.title}</p>
                    <p className="text-[11px] text-slate-600 mt-0.5">
                      تكرار: {l.repeatCount || 3} • {getRetryPolicyLabel(l)}
                    </p>
                  </div>
                </div>
                <div className="flex items-center justify-end gap-1.5 pt-1 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => triggerPreview(activeSubjectObj, l)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-violet-600 text-white hover:bg-violet-700 text-[11px] font-bold cursor-pointer"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>اختبار</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => loadLessonForEdit(activeSubjectObj.subjectName, l)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 text-[11px] font-bold cursor-pointer"
                  >
                    <Pencil className="w-3 h-3" />
                    <span>تعديل</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDeleteLesson(activeSubjectObj.subjectName, l.lessonNumber)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 text-[11px] font-bold cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Results Table */}
      {historyOpen && (
        <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-extrabold text-slate-900">سجل التسليمات (answers 4)</h3>
            <button
              type="button"
              onClick={() => setHistoryOpen(false)}
              className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          {history.length === 0 ? (
            <p className="text-xs text-slate-500 text-center py-4">لا توجد تسليمات كتابة بعد.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-right border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-2 px-2">الوقت</th>
                    <th className="py-2 px-2">المشترك</th>
                    <th className="py-2 px-2">الموضوع</th>
                    <th className="py-2 px-2">النص</th>
                    <th className="py-2 px-2">الدرجة</th>
                    <th className="py-2 px-2">الصورة</th>
                    <th className="py-2 px-2">تفاصيل</th>
                  </tr>
                </thead>
                <tbody>
                  {history.slice(0, 60).map((h, i) => (
                    <tr key={`${h.studentId}-${h.subjectName}-${h.lessonNumber}-${i}`} className="border-b border-slate-100">
                      <td className="py-2 px-2 text-slate-500 whitespace-nowrap">{h.updatedAt}</td>
                      <td className="py-2 px-2 font-bold text-slate-800">{h.studentName || h.studentId}</td>
                      <td className="py-2 px-2">{h.subjectName}</td>
                      <td className="py-2 px-2 font-bold">{h.text}</td>
                      <td className="py-2 px-2 font-extrabold text-violet-700">{h.score}%</td>
                      <td className="py-2 px-2">
                        {h.imageLink ? (
                          <a
                            href={h.imageLink}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-violet-700 hover:underline font-bold"
                          >
                            <span>فتح</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="py-2 px-2 text-slate-600">{h.details}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Subject Modal */}
      {subjectModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-sm font-extrabold text-slate-900">إدارة موضوعات الكتابة AR</h3>
              <button
                type="button"
                onClick={() => setSubjectModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={newSubjectName}
                onChange={(e) => setNewSubjectName(e.target.value)}
                placeholder="اسم موضوع جديد..."
                className="flex-1 px-3 py-2 rounded-lg border border-slate-200 text-xs"
              />
              <button
                type="button"
                onClick={() => {
                  const clean = newSubjectName.trim();
                  if (!clean) return;
                  setSelectedSubject(clean);
                  setNewSubjectName('');
                  setSubjectModalOpen(false);
                }}
                className="px-3 py-2 rounded-lg bg-violet-600 text-white text-xs font-bold cursor-pointer"
              >
                إضافة
              </button>
            </div>
            <div className="max-h-64 overflow-y-auto space-y-2">
              {subjects.map((s, idx) => (
                <div key={s.id} className="flex items-center gap-2 rounded-xl border border-slate-200 p-2 bg-slate-50">
                  {editingSubjectName === s.subjectName ? (
                    <>
                      <input
                        type="text"
                        value={renameDraft}
                        onChange={(e) => setRenameDraft(e.target.value)}
                        className="flex-1 px-2 py-1 rounded border border-violet-300 text-xs bg-white"
                      />
                      <button
                        type="button"
                        onClick={() => void handleRenameSubject(s.subjectName)}
                        className="px-2 py-1 rounded bg-emerald-600 text-white text-[11px] font-bold cursor-pointer"
                      >
                        حفظ
                      </button>
                    </>
                  ) : (
                    <>
                      <span className="flex-1 text-xs font-bold text-slate-800 truncate">
                        {s.subjectName} ({s.lessons.length})
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleMoveSubject(idx, -1)}
                        disabled={idx === 0}
                        className="p-1 text-slate-500 hover:text-slate-900 disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleMoveSubject(idx, 1)}
                        disabled={idx === subjects.length - 1}
                        className="p-1 text-slate-500 hover:text-slate-900 disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingSubjectName(s.subjectName);
                          setRenameDraft(s.subjectName);
                        }}
                        className="p-1 text-violet-600 hover:text-violet-800 cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteSubject(s.subjectName)}
                        className="p-1 text-rose-600 hover:text-rose-800 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Category Modal */}
      {categoryModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-sm p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-sm font-extrabold text-slate-900">إدارة فئات الكتابة</h3>
              <button
                type="button"
                onClick={() => setCategoryModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={newCategoryName}
                onChange={(e) => setNewCategoryName(e.target.value)}
                placeholder="فئة جديدة (مثل: رقم، مقطع)..."
                className="flex-1 px-3 py-2 rounded-lg border border-slate-200 text-xs"
              />
              <button
                type="button"
                onClick={() => void handleAddCategory()}
                className="px-3 py-2 rounded-lg bg-violet-600 text-white text-xs font-bold cursor-pointer"
              >
                إضافة
              </button>
            </div>
            <div className="space-y-1.5 max-h-56 overflow-y-auto">
              {categories.map((cat) => (
                <div key={cat} className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 bg-slate-50">
                  <span className="text-xs font-bold text-slate-800">{cat}</span>
                  <button
                    type="button"
                    onClick={() => void handleDeleteCategory(cat)}
                    className="text-rose-600 hover:text-rose-800 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Fallback local preview modal */}
      {localPreview && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-5 space-y-3">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <span className="text-sm font-extrabold text-slate-900">معاينة الكتابة AR</span>
              <button
                type="button"
                onClick={() => setLocalPreview(null)}
                className="p-1 rounded-lg hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <WritingArena
              subject={localPreview.subject}
              lesson={localPreview.lesson}
              isPreview
            />
          </div>
        </div>
      )}
    </div>
  );
}
