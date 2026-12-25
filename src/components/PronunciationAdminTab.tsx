import { useCallback, useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  ExternalLink,
  Eye,
  Languages,
  Mic,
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
import ExerciseTranslationsPanel from './ExerciseTranslationsPanel';
import QuickAudioAction from './QuickAudioAction';
import ExtraLangAudioDrawer from './ExtraLangAudioDrawer';
import type { ExerciseDynamicItem } from '../utils/exerciseTranslations';
import type {
  PronunciationCard,
  PronunciationDifficultyLevel,
  PronunciationHistoryItem,
  PronunciationLessonSubject,
} from '../types/flipbook';
import {
  DEFAULT_PRONUNCIATION_CATEGORIES,
  deletePronunciationCardAdmin,
  fetchPronunciationCategories,
  fetchPronunciationHistory,
  fetchPronunciationSubjects,
  managePronunciationSubjectAdmin,
  savePronunciationCardAdmin,
  savePronunciationCategoriesAdmin,
} from '../utils/pronunciationClient';
import { playArabicLessonAudio, stopAllAudio } from '../utils/arabicAudio';
import {
  DEFAULT_MAX_RETRIES,
  getRetryPolicyLabel,
  getRetryPolicyMode,
  type RetryPolicyMode,
} from '../utils/retryLimit';
import PronunciationArena from './PronunciationArena';
import TeacherAudioRecorder from './TeacherAudioRecorder';

interface PronunciationAdminTabProps {
  adminToken: string;
  onSessionExpired: (message?: string) => void;
  onSubjectsUpdated: (subjects: PronunciationLessonSubject[]) => void;
  onUploadMedia?: (file: File) => Promise<string | null>;
  onPreviewCard?: (subject: PronunciationLessonSubject, card: PronunciationCard) => void;
}

const EMPTY_CARD = (num = 1, defaultCategory = 'الكلمة'): PronunciationCard => ({
  id: `pron-${num}`,
  cardNumber: num,
  category: defaultCategory,
  word: '',
  meaning: '',
  makhrajTip: '',
  autoReadText: '',
  repeatCount: 1,
  difficultyLevel: 'medium',
  exampleSentence: '',
  imageUrl: '',
  audioUrl: '',
  notes: '',
  maxRecordingSeconds: 5,
  allowRetry: true,
  maxRetries: DEFAULT_MAX_RETRIES,
});

const DIFFICULTY_META: Record<
  PronunciationDifficultyLevel,
  { label: string; badge: string; active: string; hint: string }
> = {
  easy: {
    label: 'سهل',
    badge: 'bg-emerald-100 text-emerald-800 border-emerald-300',
    active: 'bg-emerald-600 text-white border-emerald-600',
    hint: 'مرن للمبتدئين (عتبة النجاح 55%)',
  },
  medium: {
    label: 'متوسط',
    badge: 'bg-sky-100 text-sky-800 border-sky-300',
    active: 'bg-sky-600 text-white border-sky-600',
    hint: 'متوازن (عتبة النجاح 70%)',
  },
  hard: {
    label: 'متقدم',
    badge: 'bg-purple-100 text-purple-800 border-purple-300',
    active: 'bg-purple-600 text-white border-purple-600',
    hint: 'صارم مع مراعاة التشكيل (عتبة النجاح 85%)',
  },
};

export default function PronunciationAdminTab({
  adminToken,
  onSessionExpired,
  onSubjectsUpdated,
  onUploadMedia,
  onPreviewCard,
}: PronunciationAdminTabProps) {
  const [subTab, setSubTab] = useState<'manage' | 'results' | 'translations'>('manage');
  const [subjects, setSubjects] = useState<PronunciationLessonSubject[]>([]);
  const [categories, setCategories] = useState<string[]>([...DEFAULT_PRONUNCIATION_CATEGORIES]);
  const [history, setHistory] = useState<PronunciationHistoryItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploadingField, setUploadingField] = useState<'image' | 'audio' | null>(null);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  const [subjectName, setSubjectName] = useState('');
  const [extraSubjects, setExtraSubjects] = useState<string[]>([]);
  const [draft, setDraft] = useState<PronunciationCard>(() => EMPTY_CARD(1));
  const [previewing, setPreviewing] = useState(false);
  const [testingAutoRead, setTestingAutoRead] = useState(false);

  // Subject Manager Modal
  const [subjectModalOpen, setSubjectModalOpen] = useState(false);
  const [newSubjectInput, setNewSubjectInput] = useState('');
  const [editingSubjectOld, setEditingSubjectOld] = useState<string | null>(null);
  const [editingSubjectNew, setEditingSubjectNew] = useState('');
  const [busySubject, setBusySubject] = useState(false);

  // Category Manager Modal
  const [categoryModalOpen, setCategoryModalOpen] = useState(false);
  const [newCategoryInput, setNewCategoryInput] = useState('');
  const [editingCatOld, setEditingCatOld] = useState<string | null>(null);
  const [editingCatNew, setEditingCatNew] = useState('');

  const allSubjectNames = Array.from(
    new Set([...subjects.map((s) => s.subjectName), ...extraSubjects].filter(Boolean))
  );

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [subRes, histRes, catList] = await Promise.all([
        fetchPronunciationSubjects(),
        fetchPronunciationHistory(adminToken),
        fetchPronunciationCategories(),
      ]);
      if (subRes.success) {
        setSubjects(subRes.subjects);
        onSubjectsUpdated(subRes.subjects);
        if (subRes.subjects.length > 0 && !subjectName) {
          setSubjectName(subRes.subjects[0].subjectName);
        }
      }
      if (histRes.success) setHistory(histRes.history);
      if (catList.length > 0) setCategories(catList);
    } finally {
      setLoading(false);
    }
  }, [adminToken, onSubjectsUpdated, subjectName]);

  useEffect(() => {
    void loadData();
    return () => {
      stopAllAudio();
    };
  }, [loadData]);

  const handleSave = async () => {
    const cleanSubj = subjectName.trim();
    const cleanWord = draft.word.trim();
    if (!cleanSubj || !cleanWord) {
      setNotice({ ok: false, text: 'يرجى اختيار أو إضافة موضوع الدرس وكتابة الكلمة المطلوب نطقها.' });
      return;
    }
    setSaving(true);
    setNotice(null);
    try {
      const res = await savePronunciationCardAdmin(adminToken, cleanSubj, {
        ...draft,
        word: cleanWord,
        difficultyLevel: draft.difficultyLevel || 'medium',
        maxRecordingSeconds: Math.max(2, Number(draft.maxRecordingSeconds) || 5),
        allowRetry: (draft.maxRetries ?? DEFAULT_MAX_RETRIES) !== 0,
        maxRetries: draft.maxRetries ?? DEFAULT_MAX_RETRIES,
      });
      if (res.reauthRequired) {
        onSessionExpired(res.error);
        return;
      }
      if (res.success && res.subjects) {
        setSubjects(res.subjects);
        onSubjectsUpdated(res.subjects);
        setExtraSubjects((prev) => prev.filter((n) => n !== cleanSubj));
        setNotice({ ok: true, text: 'تم حفظ البطاقة وإعداداتها في ورقة «الدروس» بنجاح!' });
      } else {
        setNotice({ ok: false, text: res.error || 'تعذر الحفظ في ورقة الدروس.' });
      }
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (subjName: string, cardNum: number) => {
    setNotice(null);
    const res = await deletePronunciationCardAdmin(adminToken, subjName, cardNum);
    if (res.reauthRequired) {
      onSessionExpired(res.error);
      return;
    }
    if (res.success && res.subjects) {
      setSubjects(res.subjects);
      onSubjectsUpdated(res.subjects);
      setNotice({ ok: true, text: `تم حذف بطاقة #${cardNum} من «${subjName}».` });
    } else {
      setNotice({ ok: false, text: res.error || 'تعذر الحذف.' });
    }
  };

  const handleUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
    field: 'image' | 'audio'
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !onUploadMedia) return;
    setUploadingField(field);
    try {
      const url = await onUploadMedia(file);
      if (url) {
        setDraft((p) => (field === 'image' ? { ...p, imageUrl: url } : { ...p, audioUrl: url }));
        setNotice({
          ok: true,
          text: field === 'image' ? 'تم رفع الصورة بنجاح!' : 'تم رفع الصوت النموذجي بنجاح!',
        });
      }
    } finally {
      setUploadingField(null);
    }
  };

  const handleTestAutoRead = () => {
    const text = (draft.autoReadText || draft.exampleSentence || draft.word || '').trim();
    if (!text) return;
    if (testingAutoRead) {
      stopAllAudio();
      setTestingAutoRead(false);
      return;
    }
    setTestingAutoRead(true);
    void playArabicLessonAudio({
      text,
      callbacks: {
        onStart: () => setTestingAutoRead(true),
        onEnd: () => setTestingAutoRead(false),
        onError: (msg) => {
          setTestingAutoRead(false);
          setNotice({ ok: false, text: msg });
        },
      },
    });
  };

  // Subject manager actions
  const handleAddSubject = () => {
    const name = newSubjectInput.trim();
    if (!name) return;
    if (!allSubjectNames.includes(name)) {
      setExtraSubjects((prev) => [...prev, name]);
    }
    setSubjectName(name);
    setNewSubjectInput('');
  };

  const handleRenameSubject = async (oldName: string) => {
    const newName = editingSubjectNew.trim();
    if (!newName || newName === oldName) {
      setEditingSubjectOld(null);
      return;
    }
    const isSaved = subjects.some((s) => s.subjectName === oldName);
    if (!isSaved) {
      setExtraSubjects((prev) => prev.map((x) => (x === oldName ? newName : x)));
      if (subjectName === oldName) setSubjectName(newName);
      setEditingSubjectOld(null);
      return;
    }
    setBusySubject(true);
    try {
      const res = await managePronunciationSubjectAdmin(adminToken, {
        op: 'rename',
        subjectName: oldName,
        newName,
      });
      if (res.reauthRequired) {
        onSessionExpired(res.error);
        return;
      }
      if (res.success && res.subjects) {
        setSubjects(res.subjects);
        onSubjectsUpdated(res.subjects);
        if (subjectName === oldName) setSubjectName(newName);
        setNotice({ ok: true, text: `تم تغيير اسم الدرس إلى «${newName}».` });
      } else {
        setNotice({ ok: false, text: res.error || 'تعذر إعادة التسمية.' });
      }
    } finally {
      setBusySubject(false);
      setEditingSubjectOld(null);
    }
  };

  const handleDeleteSubject = async (name: string) => {
    const isSaved = subjects.some((s) => s.subjectName === name);
    if (!isSaved) {
      setExtraSubjects((prev) => prev.filter((x) => x !== name));
      if (subjectName === name) setSubjectName(allSubjectNames.find((x) => x !== name) || '');
      return;
    }
    setBusySubject(true);
    try {
      const res = await managePronunciationSubjectAdmin(adminToken, {
        op: 'delete',
        subjectName: name,
      });
      if (res.reauthRequired) {
        onSessionExpired(res.error);
        return;
      }
      if (res.success && res.subjects) {
        setSubjects(res.subjects);
        onSubjectsUpdated(res.subjects);
        if (subjectName === name) setSubjectName(res.subjects[0]?.subjectName || '');
        setNotice({ ok: true, text: `تم حذف الدرس «${name}».` });
      } else {
        setNotice({ ok: false, text: res.error || 'تعذر حذف الدرس.' });
      }
    } finally {
      setBusySubject(false);
    }
  };

  const handleReorderSubject = async (index: number, direction: -1 | 1) => {
    const savedNames = subjects.map((s) => s.subjectName);
    const targetIdx = index + direction;
    if (index < 0 || targetIdx < 0 || targetIdx >= savedNames.length) return;
    const nextOrder = [...savedNames];
    [nextOrder[index], nextOrder[targetIdx]] = [nextOrder[targetIdx], nextOrder[index]];
    setBusySubject(true);
    try {
      const res = await managePronunciationSubjectAdmin(adminToken, {
        op: 'reorder',
        orderedNames: nextOrder,
      });
      if (res.reauthRequired) {
        onSessionExpired(res.error);
        return;
      }
      if (res.success && res.subjects) {
        setSubjects(res.subjects);
        onSubjectsUpdated(res.subjects);
      } else {
        setNotice({ ok: false, text: res.error || 'تعذر إعادة ترتيب الدروس.' });
      }
    } finally {
      setBusySubject(false);
    }
  };

  // Category manager actions
  const persistCategories = async (next: string[]) => {
    const res = await savePronunciationCategoriesAdmin(adminToken, next);
    setCategories(res.categories);
    if (res.error) setNotice({ ok: false, text: res.error });
  };

  const handleAddCategory = async () => {
    const name = newCategoryInput.trim();
    if (!name) return;
    if (!categories.includes(name)) {
      await persistCategories([...categories, name]);
    }
    setDraft((p) => ({ ...p, category: name }));
    setNewCategoryInput('');
  };

  const handleRenameCategory = async (oldName: string) => {
    const newName = editingCatNew.trim();
    if (!newName || newName === oldName) {
      setEditingCatOld(null);
      return;
    }
    const next = categories.map((c) => (c === oldName ? newName : c));
    await persistCategories(next);
    if (draft.category === oldName) setDraft((p) => ({ ...p, category: newName }));
    setEditingCatOld(null);
  };

  const handleDeleteCategory = async (name: string) => {
    if (categories.length <= 1) return;
    const next = categories.filter((c) => c !== name);
    await persistCategories(next);
    if (draft.category === name) setDraft((p) => ({ ...p, category: next[0] || 'الكلمة' }));
  };

  const retryPolicyMode: RetryPolicyMode = getRetryPolicyMode(draft);

  const setRetryPolicyMode = (mode: RetryPolicyMode) => {
    if (mode === 'unlimited') {
      setDraft((p) => ({ ...p, allowRetry: true, maxRetries: -1 }));
    } else if (mode === 'disabled') {
      setDraft((p) => ({ ...p, allowRetry: false, maxRetries: 0 }));
    } else {
      setDraft((p) => ({
        ...p,
        allowRetry: true,
        maxRetries: p.maxRetries && p.maxRetries > 0 ? p.maxRetries : DEFAULT_MAX_RETRIES,
      }));
    }
  };

  return (
    <div dir="rtl" className="space-y-5">
      {/* Header */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-10 h-10 rounded-xl bg-teal-50 text-teal-700 border border-teal-200 flex items-center justify-center shrink-0">
            <Mic className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900">
              النطق والمفردات (الدروس / answers 1)
            </h2>
            <p className="text-xs text-slate-500">
              أضف بطاقات الكلمات مع النطق النموذجي ومستوى التدقيق ومدة التسجيل وعدد المحاولات.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-xl bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => setSubTab('manage')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                subTab === 'manage' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
              }`}
            >
              إدارة البطاقات
            </button>
            <button
              type="button"
              onClick={() => setSubTab('results')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                subTab === 'results' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
              }`}
            >
              التسجيلات ({history.length})
            </button>
            <button
              type="button"
              onClick={() => setSubTab('translations')}
              className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                subTab === 'translations'
                  ? 'bg-indigo-600 text-white shadow-2xs'
                  : 'text-indigo-700 hover:bg-indigo-50'
              }`}
            >
              <Languages className="w-3.5 h-3.5" />
              <span>الترجمة</span>
            </button>
          </div>
          <button
            type="button"
            onClick={() => void loadData()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>تحديث</span>
          </button>
        </div>
      </div>

      {notice && (
        <div
          className={`rounded-xl border px-4 py-2.5 text-xs font-semibold flex items-center gap-2 ${
            notice.ok
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice.text}</span>
        </div>
      )}

      {subTab === 'manage' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Editor */}
          <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <h3 className="text-sm font-bold text-slate-900">إضافة / تعديل بطاقة</h3>
              <button
                type="button"
                onClick={() => {
                  const existing = subjects.find((s) => s.subjectName === subjectName.trim());
                  const nextNum = existing
                    ? Math.max(0, ...existing.cards.map((c) => c.cardNumber)) + 1
                    : 1;
                  setDraft(EMPTY_CARD(nextNum, categories[0] || 'الكلمة'));
                }}
                className="inline-flex items-center gap-1 text-xs font-bold text-teal-700 hover:underline cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>بطاقة جديدة</span>
              </button>
            </div>

            {/* Subject Dropdown + Manage Button */}
            <div className="grid grid-cols-3 gap-3">
              <div className="col-span-2">
                <div className="flex items-center justify-between gap-1 mb-1">
                  <label className="text-xs font-semibold text-slate-700">موضوع الدرس *</label>
                  <button
                    type="button"
                    onClick={() => setSubjectModalOpen(true)}
                    className="inline-flex items-center gap-1 text-[10px] font-bold text-teal-700 hover:underline cursor-pointer"
                  >
                    <Settings2 className="w-3 h-3" />
                    <span>إدارة/تعديل/ترتيب</span>
                  </button>
                </div>
                <select
                  value={subjectName}
                  onChange={(e) => setSubjectName(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs bg-white font-semibold"
                >
                  <option value="">— اختر موضوع الدرس أو أضف جديداً —</option>
                  {allSubjectNames.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  رقم البطاقة
                </label>
                <input
                  type="number"
                  min={1}
                  value={draft.cardNumber}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      cardNumber: Math.max(1, Number(e.target.value) || 1),
                    }))
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs"
                />
              </div>
            </div>

            {/* Category Dropdown + Manage Button + Word */}
            <div className="grid grid-cols-3 gap-3">
              <div>
                <div className="flex items-center justify-between gap-1 mb-1">
                  <label className="text-xs font-semibold text-slate-700">الفئة</label>
                  <button
                    type="button"
                    onClick={() => setCategoryModalOpen(true)}
                    className="inline-flex items-center gap-0.5 text-[10px] font-bold text-teal-700 hover:underline cursor-pointer"
                    title="إدارة الفئات"
                  >
                    <Settings2 className="w-3 h-3" />
                    <span>إدارة</span>
                  </button>
                </div>
                <select
                  value={draft.category || categories[0] || 'الكلمة'}
                  onChange={(e) => setDraft((p) => ({ ...p, category: e.target.value }))}
                  className="w-full px-2.5 py-2 rounded-lg border border-slate-200 text-xs bg-white"
                >
                  {Array.from(
                    new Set([...categories, ...(draft.category ? [draft.category] : [])])
                  ).map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>
              <div className="col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  نص الدرس (الكلمة أو العبارة المطلوب نطقها) *
                </label>
                <input
                  type="text"
                  value={draft.word}
                  onChange={(e) => setDraft((p) => ({ ...p, word: e.target.value }))}
                  placeholder="مثال: اَلْحَمْدُ لِلَّهِ"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-bold"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                المعنى والتوضيح (اختياري)
              </label>
              <input
                type="text"
                value={draft.meaning || ''}
                onChange={(e) => setDraft((p) => ({ ...p, meaning: e.target.value }))}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs"
              />
            </div>

            {/* Auto-Read Text with Test-Listen Button */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                نص للقراءة الآلية (اختياري — يُنطق آلياً إذا لا يوجد ملف صوت)
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={draft.autoReadText ?? draft.exampleSentence ?? ''}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      autoReadText: e.target.value,
                      exampleSentence: e.target.value,
                    }))
                  }
                  placeholder="اتركه فارغاً لقراءة نص الدرس نفسه"
                  className="flex-1 px-3 py-2 rounded-lg border border-slate-200 text-xs"
                />
                <button
                  type="button"
                  onClick={handleTestAutoRead}
                  disabled={!(draft.autoReadText || draft.exampleSentence || draft.word).trim()}
                  className={`inline-flex items-center gap-1 px-3 py-2 rounded-lg border text-xs font-bold shrink-0 cursor-pointer disabled:opacity-40 ${
                    testingAutoRead
                      ? 'bg-teal-600 text-white border-teal-600'
                      : 'bg-teal-50 text-teal-800 border-teal-200 hover:bg-teal-100'
                  }`}
                  title="استماع للقراءة الآلية"
                >
                  <Volume2 className={`w-3.5 h-3.5 ${testingAutoRead ? 'animate-pulse' : ''}`} />
                  <span>{testingAutoRead ? 'إيقاف' : 'استماع'}</span>
                </button>
              </div>
            </div>

            {/* Image URL */}
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700">
                صورة توضيحية (اختياري)
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={draft.imageUrl || ''}
                  onChange={(e) => setDraft((p) => ({ ...p, imageUrl: e.target.value }))}
                  placeholder="https://..."
                  className="flex-1 px-3 py-2 rounded-lg border border-slate-200 text-xs"
                />
                {onUploadMedia && (
                  <label className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-bold cursor-pointer shrink-0">
                    <Upload className="w-3.5 h-3.5" />
                    <span>{uploadingField === 'image' ? '...' : 'رفع'}</span>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => void handleUpload(e, 'image')}
                    />
                  </label>
                )}
              </div>
            </div>

            {/* Audio URL + Inline Recorder */}
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700">
                النطق النموذجي (اختياري — يُنطق آلياً عند تركه فارغاً)
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={draft.audioUrl || ''}
                  onChange={(e) => setDraft((p) => ({ ...p, audioUrl: e.target.value }))}
                  placeholder="https://..."
                  className="flex-1 px-3 py-2 rounded-lg border border-slate-200 text-xs"
                />
                {onUploadMedia && (
                  <>
                    <TeacherAudioRecorder
                      defaultFileName={draft.word.trim() || 'نطق_المعلم'}
                      accent="teal"
                      onUploadMedia={onUploadMedia}
                      onAudioSaved={(url) => {
                        setDraft((p) => ({ ...p, audioUrl: url }));
                        setNotice({
                          ok: true,
                          text: 'تم تسجيل صوت المعلم ورفعه إلى Google Drive ووضع الرابط تلقائياً!',
                        });
                      }}
                    />
                    <label className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-bold cursor-pointer shrink-0">
                      <Upload className="w-3.5 h-3.5" />
                      <span>{uploadingField === 'audio' ? '...' : 'رفع'}</span>
                      <input
                        type="file"
                        accept="audio/*"
                        className="hidden"
                        onChange={(e) => void handleUpload(e, 'audio')}
                      />
                    </label>
                  </>
                )}
              </div>
              <QuickAudioAction
                adminToken={adminToken}
                textToRead={draft.autoReadText || draft.word || ''}
                lang="ar"
                audioUrl={draft.audioUrl || ''}
                filePrefix={`pron_${draft.cardNumber}`}
                onAudioSaved={(url) => setDraft((p) => ({ ...p, audioUrl: url }))}
              />
              <ExtraLangAudioDrawer
                adminToken={adminToken}
                moduleKey="pronunciation"
                itemKey={`card_${draft.id || draft.cardNumber}`}
                arabicText={draft.autoReadText || draft.word || ''}
                filePrefix={`pron_${draft.cardNumber}`}
              />
            </div>

            {/* Makhraj Tip + Repeat Count */}
            <div className="grid grid-cols-3 gap-3">
              <div className="col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  إرشادات المخرج (اختياري)
                </label>
                <input
                  type="text"
                  value={draft.makhrajTip ?? draft.notes ?? ''}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      makhrajTip: e.target.value,
                      notes: e.target.value,
                    }))
                  }
                  placeholder="انتبه لمخرج الحرف..."
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  عدد التكرار
                </label>
                <input
                  type="number"
                  min={1}
                  max={20}
                  value={draft.repeatCount ?? 1}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      repeatCount: Math.max(1, Math.min(20, Number(e.target.value) || 1)),
                    }))
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs"
                />
              </div>
            </div>

            {/* Evaluation Difficulty (3 levels) + Duration (default 5s) + Retry Policy */}
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-3">
              <div>
                <label className="block text-xs font-bold text-slate-800 mb-1.5">
                  مستوى التقييم والتدقيق
                </label>
                <div className="grid grid-cols-3 gap-1.5">
                  {(['easy', 'medium', 'hard'] as PronunciationDifficultyLevel[]).map((lvl) => {
                    const selected = (draft.difficultyLevel || 'medium') === lvl;
                    const meta = DIFFICULTY_META[lvl];
                    return (
                      <button
                        key={lvl}
                        type="button"
                        onClick={() => setDraft((p) => ({ ...p, difficultyLevel: lvl }))}
                        title={meta.hint}
                        className={`py-2 px-2 rounded-xl border text-xs font-bold cursor-pointer transition-colors ${
                          selected
                            ? meta.active
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        {meta.label}
                      </button>
                    );
                  })}
                </div>
                <p className="text-[10px] text-slate-500 mt-1">
                  {DIFFICULTY_META[draft.difficultyLevel || 'medium'].hint}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-800 mb-1">
                    مدة التسجيل (ثانية)
                  </label>
                  <input
                    type="number"
                    min={2}
                    max={120}
                    value={draft.maxRecordingSeconds || 5}
                    onChange={(e) =>
                      setDraft((p) => ({
                        ...p,
                        maxRecordingSeconds: Math.max(2, Math.min(120, Number(e.target.value) || 5)),
                      }))
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs bg-white font-bold tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-800 mb-1">
                    خيار المحاولات
                  </label>
                  <select
                    value={retryPolicyMode}
                    onChange={(e) => setRetryPolicyMode(e.target.value as RetryPolicyMode)}
                    className="w-full px-2.5 py-2 rounded-lg border border-slate-200 text-xs bg-white font-semibold"
                  >
                    <option value="limited">عدد محدد</option>
                    <option value="unlimited">غير محدد</option>
                    <option value="disabled">منع الإعادة</option>
                  </select>
                </div>
              </div>

              {retryPolicyMode === 'limited' && (
                <div className="flex items-center justify-between gap-2 bg-white rounded-lg border border-slate-200 px-3 py-2">
                  <span className="text-xs font-semibold text-slate-700">عدد المحاولات المسموحة:</span>
                  <input
                    type="number"
                    min={1}
                    max={50}
                    value={draft.maxRetries && draft.maxRetries > 0 ? draft.maxRetries : DEFAULT_MAX_RETRIES}
                    onChange={(e) =>
                      setDraft((p) => ({
                        ...p,
                        allowRetry: true,
                        maxRetries: Math.max(1, Math.min(50, Number(e.target.value) || 1)),
                      }))
                    }
                    className="w-20 px-2.5 py-1 rounded-lg border border-slate-300 text-xs font-bold text-center tabular-nums"
                  />
                </div>
              )}
            </div>

            <div className="flex items-center gap-2 pt-2">
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSave()}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-teal-600 text-white hover:bg-teal-700 text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                <Save className="w-4 h-4" />
                <span>{saving ? 'جارٍ الحفظ...' : 'حفظ في ورقة الدروس'}</span>
              </button>
              <button
                type="button"
                onClick={() => setPreviewing((v) => !v)}
                disabled={!draft.word.trim()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 text-xs font-bold cursor-pointer disabled:opacity-40"
              >
                <Eye className="w-4 h-4" />
                <span>معاينة</span>
              </button>
            </div>
          </div>

          {/* Saved Cards + Preview */}
          <div className="lg:col-span-7 space-y-4">
            {previewing && draft.word.trim() && (
              <div className="bg-slate-100 rounded-2xl border border-teal-200 p-3">
                <PronunciationArena
                  subject={{
                    id: 'preview',
                    subjectName: subjectName || 'معاينة',
                    cards: [draft],
                  }}
                  card={draft}
                  adminToken={adminToken}
                />
              </div>
            )}

            <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
              <h3 className="text-sm font-bold text-slate-900">
                البطاقات المحفوظة ({subjects.reduce((s, x) => s + x.cards.length, 0)})
              </h3>
              {subjects.length === 0 ? (
                <p className="text-xs text-slate-500 py-8 text-center">
                  لا توجد بطاقات نطق ومفردات بعد. أضف أول بطاقة من النموذج الجانبي.
                </p>
              ) : (
                <div className="space-y-3">
                  {subjects.map((subj) => (
                    <div
                      key={subj.id}
                      className="rounded-xl border border-slate-200 bg-slate-50/50 p-3 space-y-2"
                    >
                      <div className="text-xs font-bold text-slate-900">{subj.subjectName}</div>
                      <div className="space-y-1.5">
                        {subj.cards.map((c) => {
                          const diffMeta = DIFFICULTY_META[c.difficultyLevel || 'medium'];
                          return (
                            <div
                              key={`${subj.id}-${c.cardNumber}`}
                              className="bg-white rounded-lg border border-slate-200 px-3 py-2 flex items-center justify-between gap-2"
                            >
                              <div className="min-w-0 space-y-1">
                                <div className="text-sm font-bold text-slate-900 truncate">
                                  #{c.cardNumber} — {c.word}
                                </div>
                                <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                                  <span className={`px-1.5 py-0.5 rounded border font-bold ${diffMeta.badge}`}>
                                    {diffMeta.label}
                                  </span>
                                  <span className="text-slate-600 bg-slate-100 px-1.5 py-0.5 rounded font-semibold tabular-nums">
                                    {c.maxRecordingSeconds || 5} ث
                                  </span>
                                  <span className="text-slate-600 bg-slate-100 px-1.5 py-0.5 rounded font-semibold">
                                    {getRetryPolicyLabel(c)}
                                  </span>
                                  {c.category && (
                                    <span className="text-teal-700 font-semibold">{c.category}</span>
                                  )}
                                </div>
                              </div>
                              <div className="flex items-center gap-1 shrink-0">
                                {onPreviewCard && (
                                  <button
                                    type="button"
                                    onClick={() => onPreviewCard(subj, c)}
                                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 hover:bg-amber-100 text-[11px] font-bold cursor-pointer"
                                    title="معاينة / اختبار باسم الإدارة"
                                  >
                                    <Eye className="w-3.5 h-3.5" />
                                    <span>اختبار</span>
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSubjectName(subj.subjectName);
                                    setDraft({
                                      ...c,
                                      difficultyLevel: c.difficultyLevel || 'medium',
                                      maxRecordingSeconds: c.maxRecordingSeconds || 5,
                                      maxRetries: c.maxRetries ?? DEFAULT_MAX_RETRIES,
                                      allowRetry: (c.maxRetries ?? DEFAULT_MAX_RETRIES) !== 0,
                                    });
                                  }}
                                  className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 hover:bg-teal-100 hover:text-teal-800 text-[11px] font-bold cursor-pointer"
                                >
                                  تعديل
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleDelete(subj.subjectName, c.cardNumber)}
                                  className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 cursor-pointer"
                                  title="حذف البطاقة"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      ) : subTab === 'results' ? (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="px-4 py-3 font-bold">المشترك</th>
                  <th className="px-4 py-3 font-bold">موضوع الدرس</th>
                  <th className="px-4 py-3 font-bold">الكلمة المستهدفة</th>
                  <th className="px-4 py-3 font-bold">التسجيل</th>
                  <th className="px-4 py-3 font-bold">الدرجة</th>
                  <th className="px-4 py-3 font-bold">التقدير</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {history.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                      لا توجد تسجيلات نطق محفوظة في ورقة answers 1 بعد.
                    </td>
                  </tr>
                ) : (
                  history.map((row, idx) => (
                    <tr key={`${row.studentId}-${row.updatedAt}-${idx}`} className="hover:bg-slate-50">
                      <td className="px-4 py-2.5 font-semibold text-slate-900">
                        {row.studentName}{' '}
                        <span className="text-[10px] text-slate-400 font-mono">({row.studentId})</span>
                      </td>
                      <td className="px-4 py-2.5 text-slate-700">{row.subjectName}</td>
                      <td className="px-4 py-2.5 font-bold text-slate-900">
                        {row.word}
                        {row.spokenText && (
                          <div className="text-[10px] font-normal text-slate-500">
                            {row.spokenText}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-2.5">
                        {row.audioLink ? (
                          <a
                            href={row.audioLink}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-teal-700 font-bold hover:underline"
                          >
                            <span>استماع</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="px-4 py-2.5 font-bold text-teal-700 tabular-nums">
                        {row.selfScore > 0 ? `${row.selfScore}%` : '—'}
                      </td>
                      <td className="px-4 py-2.5 text-slate-600">{row.grade || row.status || 'تم الإرسال'}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      {/* Manage Subjects Modal */}
      {subjectModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 w-full max-w-md max-h-[80vh] flex flex-col shadow-xl">
            <div className="p-4 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900">إدارة موضوعات الدروس</h3>
                <p className="text-[11px] text-slate-500">إضافة، تعديل الاسم، حذف، أو إعادة ترتيب</p>
              </div>
              <button
                type="button"
                onClick={() => setSubjectModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-3 overflow-y-auto flex-1">
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newSubjectInput}
                  onChange={(e) => setNewSubjectInput(e.target.value)}
                  placeholder="اسم درس جديد..."
                  className="flex-1 px-3 py-2 rounded-lg border border-slate-200 text-xs"
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleAddSubject();
                  }}
                />
                <button
                  type="button"
                  onClick={handleAddSubject}
                  className="px-3.5 py-2 rounded-lg bg-teal-600 text-white text-xs font-bold hover:bg-teal-700 cursor-pointer"
                >
                  إضافة
                </button>
              </div>

              <div className="space-y-1.5">
                {allSubjectNames.length === 0 ? (
                  <p className="text-xs text-slate-400 text-center py-4">لا توجد دروس بعد.</p>
                ) : (
                  allSubjectNames.map((name) => {
                    const savedIdx = subjects.findIndex((s) => s.subjectName === name);
                    const isEditing = editingSubjectOld === name;
                    return (
                      <div
                        key={name}
                        className="flex items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2"
                      >
                        {isEditing ? (
                          <div className="flex-1 flex gap-1.5">
                            <input
                              type="text"
                              value={editingSubjectNew}
                              onChange={(e) => setEditingSubjectNew(e.target.value)}
                              className="flex-1 px-2 py-1 rounded border border-teal-400 text-xs bg-white"
                              autoFocus
                            />
                            <button
                              type="button"
                              disabled={busySubject}
                              onClick={() => void handleRenameSubject(name)}
                              className="px-2.5 py-1 rounded bg-teal-600 text-white text-[11px] font-bold cursor-pointer"
                            >
                              حفظ
                            </button>
                          </div>
                        ) : (
                          <span className="text-xs font-bold text-slate-800 truncate flex-1">{name}</span>
                        )}
                        <div className="flex items-center gap-0.5 shrink-0">
                          {savedIdx >= 0 && (
                            <>
                              <button
                                type="button"
                                disabled={busySubject || savedIdx === 0}
                                onClick={() => void handleReorderSubject(savedIdx, -1)}
                                className="p-1 rounded hover:bg-slate-200 disabled:opacity-30 cursor-pointer"
                                title="تحريك لأعلى"
                              >
                                <ArrowUp className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={busySubject || savedIdx === subjects.length - 1}
                                onClick={() => void handleReorderSubject(savedIdx, 1)}
                                className="p-1 rounded hover:bg-slate-200 disabled:opacity-30 cursor-pointer"
                                title="تحريك لأسفل"
                              >
                                <ArrowDown className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setEditingSubjectOld(name);
                              setEditingSubjectNew(name);
                            }}
                            className="p-1 rounded text-slate-600 hover:bg-slate-200 cursor-pointer"
                            title="تعديل الاسم"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={busySubject}
                            onClick={() => void handleDeleteSubject(name)}
                            className="p-1 rounded text-rose-600 hover:bg-rose-100 cursor-pointer"
                            title="حذف الدرس"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Manage Categories Modal */}
      {categoryModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 w-full max-w-md max-h-[80vh] flex flex-col shadow-xl">
            <div className="p-4 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900">إدارة الفئات</h3>
                <p className="text-[11px] text-slate-500">تعديل الاسم أو إضافة أو حذف الفئة</p>
              </div>
              <button
                type="button"
                onClick={() => setCategoryModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-3 overflow-y-auto flex-1">
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newCategoryInput}
                  onChange={(e) => setNewCategoryInput(e.target.value)}
                  placeholder="اسم فئة جديدة (مثل: الحروف اللثوية)"
                  className="flex-1 px-3 py-2 rounded-lg border border-slate-200 text-xs"
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void handleAddCategory();
                  }}
                />
                <button
                  type="button"
                  onClick={() => void handleAddCategory()}
                  className="px-3.5 py-2 rounded-lg bg-teal-600 text-white text-xs font-bold hover:bg-teal-700 cursor-pointer"
                >
                  إضافة
                </button>
              </div>

              <div className="space-y-1.5">
                {categories.map((cat) => {
                  const isEditing = editingCatOld === cat;
                  return (
                    <div
                      key={cat}
                      className="flex items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2"
                    >
                      {isEditing ? (
                        <div className="flex-1 flex gap-1.5">
                          <input
                            type="text"
                            value={editingCatNew}
                            onChange={(e) => setEditingCatNew(e.target.value)}
                            className="flex-1 px-2 py-1 rounded border border-teal-400 text-xs bg-white"
                            autoFocus
                          />
                          <button
                            type="button"
                            onClick={() => void handleRenameCategory(cat)}
                            className="px-2.5 py-1 rounded bg-teal-600 text-white text-[11px] font-bold cursor-pointer"
                          >
                            حفظ
                          </button>
                        </div>
                      ) : (
                        <span className="text-xs font-bold text-slate-800 flex-1">{cat}</span>
                      )}
                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingCatOld(cat);
                            setEditingCatNew(cat);
                          }}
                          className="p-1 rounded text-slate-600 hover:bg-slate-200 cursor-pointer"
                          title="تعديل الفئة"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={categories.length <= 1}
                          onClick={() => void handleDeleteCategory(cat)}
                          className="p-1 rounded text-rose-600 hover:bg-rose-100 disabled:opacity-30 cursor-pointer"
                          title="حذف الفئة"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}
      {subTab === 'translations' && (
        <ExerciseTranslationsPanel
          moduleKey="pronunciation"
          adminToken={adminToken}
          dynamicItems={subjects.flatMap<ExerciseDynamicItem>((subj) => [
            {
              key: `subj_${subj.id || subj.subjectName}`,
              labelAr: 'عنوان الموضوع',
              group: subj.subjectName,
              ar: subj.subjectName,
            },
            ...subj.cards.flatMap<ExerciseDynamicItem>((card) => {
              const list: ExerciseDynamicItem[] = [];
              if (card.meaning?.trim()) {
                list.push({
                  key: `card_${card.id || card.cardNumber}_meaning`,
                  labelAr: `معنى «${card.word}»`,
                  group: subj.subjectName,
                  ar: card.meaning.trim(),
                });
              }
              if (card.makhrajTip?.trim()) {
                list.push({
                  key: `card_${card.id || card.cardNumber}_tip`,
                  labelAr: `إرشاد مخرج «${card.word}»`,
                  group: subj.subjectName,
                  ar: card.makhrajTip.trim(),
                });
              }
              if (card.exampleSentence?.trim()) {
                list.push({
                  key: `card_${card.id || card.cardNumber}_ex`,
                  labelAr: `مثال «${card.word}»`,
                  group: subj.subjectName,
                  ar: card.exampleSentence.trim(),
                });
              }
              return list;
            }),
          ])}
        />
      )}
    </div>
  );
}
