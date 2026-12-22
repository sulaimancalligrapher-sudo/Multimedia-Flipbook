import { useCallback, useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Crosshair,
  Eye,
  Pencil,
  Plus,
  RefreshCw,
  Save,
  Settings2,
  Sparkles,
  Trash2,
  Upload,
  Volume2,
  X,
} from 'lucide-react';
import type {
  CatchExercise,
  CatchHistoryItem,
  CatchInputMode,
  CatchLessonSubject,
} from '../types/flipbook';
import {
  deleteCatchExerciseAdmin,
  fetchCatchHistory,
  fetchCatchSubjects,
  generateCatchPool,
  manageCatchSubjectAdmin,
  saveCatchExerciseAdmin,
} from '../utils/catchClient';
import { playArabicLessonAudio } from '../utils/arabicAudio';
import {
  DEFAULT_MAX_RETRIES,
  getRetryPolicyLabel,
  getRetryPolicyMode,
  type RetryPolicyMode,
} from '../utils/retryLimit';
import CatchArena from './CatchArena';
import TeacherAudioRecorder from './TeacherAudioRecorder';

interface CatchAdminTabProps {
  adminToken: string;
  subjects: CatchLessonSubject[];
  onSubjectsUpdated: (subjects: CatchLessonSubject[]) => void;
  onUploadMedia: (file: File) => Promise<string | null>;
  onPreviewExercise?: (subject: CatchLessonSubject, exercise: CatchExercise) => void;
}

export default function CatchAdminTab({
  adminToken,
  subjects,
  onSubjectsUpdated,
  onUploadMedia,
  onPreviewExercise,
}: CatchAdminTabProps) {
  const [selectedSubject, setSelectedSubject] = useState(subjects[0]?.subjectName || '');
  const [exerciseNumber, setExerciseNumber] = useState(1);
  const [questionText, setQuestionText] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [audioUrl, setAudioUrl] = useState('');
  const [targetText, setTargetText] = useState('');
  const [scrambledPool, setScrambledPool] = useState('');
  const [inputMode, setInputMode] = useState<CatchInputMode>('both');
  const [speed, setSpeed] = useState<'slow' | 'normal' | 'fast'>('normal');
  const [durationSeconds, setDurationSeconds] = useState(30);
  const [lockOnMistake, setLockOnMistake] = useState(false);
  const [ignoreDiacritics, setIgnoreDiacritics] = useState(true);
  const [retryMode, setRetryMode] = useState<RetryPolicyMode>('limited');
  const [retryCountInput, setRetryCountInput] = useState(DEFAULT_MAX_RETRIES);

  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [history, setHistory] = useState<CatchHistoryItem[]>([]);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [localPreview, setLocalPreview] = useState<{
    subject: CatchLessonSubject;
    exercise: CatchExercise;
  } | null>(null);

  // Subject management modal
  const [subjectModalOpen, setSubjectModalOpen] = useState(false);
  const [newSubjectName, setNewSubjectName] = useState('');
  const [editingSubjectName, setEditingSubjectName] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');

  useEffect(() => {
    if (!selectedSubject && subjects.length > 0) {
      setSelectedSubject(subjects[0].subjectName);
    }
  }, [subjects, selectedSubject]);

  const activeSubjectObj = subjects.find((s) => s.subjectName === selectedSubject) || null;

  const refreshAll = useCallback(async () => {
    setLoading(true);
    try {
      const [subRes, histRes] = await Promise.all([
        fetchCatchSubjects(),
        fetchCatchHistory(adminToken),
      ]);
      if (subRes.success) onSubjectsUpdated(subRes.subjects);
      if (histRes.success) setHistory(histRes.history);
    } finally {
      setLoading(false);
    }
  }, [adminToken, onSubjectsUpdated]);

  useEffect(() => {
    void fetchCatchHistory(adminToken).then((r) => {
      if (r.success) setHistory(r.history);
    });
  }, [adminToken]);

  const resetForm = (nextExNum?: number) => {
    setExerciseNumber(nextExNum ?? ((activeSubjectObj?.exercises.length || 0) + 1));
    setQuestionText('');
    setImageUrl('');
    setAudioUrl('');
    setTargetText('');
    setScrambledPool('');
    setInputMode('both');
    setSpeed('normal');
    setDurationSeconds(30);
    setLockOnMistake(false);
    setIgnoreDiacritics(true);
    setRetryMode('limited');
    setRetryCountInput(DEFAULT_MAX_RETRIES);
  };

  const loadExerciseForEdit = (subjName: string, ex: CatchExercise) => {
    setSelectedSubject(subjName);
    setExerciseNumber(ex.exerciseNumber);
    setQuestionText(ex.questionText);
    setImageUrl(ex.imageUrl || '');
    setAudioUrl(ex.audioUrl || '');
    setTargetText(ex.targetText);
    setScrambledPool(ex.scrambledPool);
    setInputMode(ex.inputMode || 'both');
    setSpeed(ex.speed || 'normal');
    setDurationSeconds(ex.durationSeconds || 30);
    setLockOnMistake(Boolean(ex.lockOnMistake));
    setIgnoreDiacritics(ex.ignoreDiacritics !== false);
    const mode = getRetryPolicyMode(ex);
    setRetryMode(mode);
    setRetryCountInput(
      mode === 'limited' ? Math.max(1, ex.maxRetries || DEFAULT_MAX_RETRIES) : DEFAULT_MAX_RETRIES
    );
    setNotice(null);
  };

  const handleSave = async () => {
    const cleanSubj = selectedSubject.trim();
    const cleanTarget = targetText.trim();
    if (!cleanSubj || !cleanTarget) {
      setNotice({ ok: false, text: 'يرجى تحديد موضوع الدرس وإدخال الإجابة الصحيحة.' });
      return;
    }
    const maxRetries =
      retryMode === 'unlimited' ? -1 : retryMode === 'disabled' ? 0 : Math.max(1, retryCountInput);
    const exercise: CatchExercise = {
      id: `catch-${cleanSubj}-${exerciseNumber}`,
      exerciseNumber: Math.max(1, exerciseNumber),
      questionText: questionText.trim() || `اصطد الإجابة الصحيحة ${exerciseNumber}`,
      imageUrl: imageUrl.trim(),
      audioUrl: audioUrl.trim(),
      targetText: cleanTarget,
      scrambledPool: scrambledPool.trim() || generateCatchPool(cleanTarget, 3),
      inputMode,
      speed,
      durationSeconds: Math.max(10, Number(durationSeconds) || 30),
      lockOnMistake,
      ignoreDiacritics,
      allowRetry: maxRetries !== 0,
      maxRetries,
    };
    setSaving(true);
    setNotice(null);
    try {
      const res = await saveCatchExerciseAdmin(adminToken, cleanSubj, exercise);
      if (res.success && res.subjects) {
        onSubjectsUpdated(res.subjects);
        setNotice({ ok: true, text: `تم حفظ التمرين ${exercise.exerciseNumber} في ورقة «صيد» بنجاح.` });
        if (!scrambledPool.trim()) setScrambledPool(exercise.scrambledPool);
      } else {
        setNotice({ ok: false, text: res.error || 'تعذر حفظ التمرين.' });
      }
    } catch {
      setNotice({ ok: false, text: 'تعذر الاتصال بالخادم.' });
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteExercise = async (subjName: string, exNum: number) => {
    setSaving(true);
    try {
      const res = await deleteCatchExerciseAdmin(adminToken, subjName, exNum);
      if (res.success && res.subjects) {
        onSubjectsUpdated(res.subjects);
        setNotice({ ok: true, text: `تم حذف التمرين ${exNum}.` });
      } else {
        setNotice({ ok: false, text: res.error || 'تعذر حذف التمرين.' });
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
    const res = await manageCatchSubjectAdmin(adminToken, {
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
    const res = await manageCatchSubjectAdmin(adminToken, { op: 'delete', subjectName: subjName });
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
    const res = await manageCatchSubjectAdmin(adminToken, { op: 'reorder', orderedNames: names });
    if (res.success && res.subjects) onSubjectsUpdated(res.subjects);
  };

  const triggerPreview = (subj: CatchLessonSubject, ex: CatchExercise) => {
    if (onPreviewExercise) {
      onPreviewExercise(subj, ex);
    } else {
      setLocalPreview({ subject: subj, exercise: ex });
    }
  };

  return (
    <div dir="rtl" className="space-y-6">
      {/* Header */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-sky-100 text-sky-700 flex items-center justify-center">
            <Crosshair className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-extrabold text-slate-900">تحدي الصيد AR (ورقة «صيد»)</h2>
            <p className="text-xs text-slate-500">
              متوافق تماماً مع بنية أوراق spoke-2: <code>صيد</code> و<code>اجابات صيد</code>.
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
            <span>سجل النتائج ({history.length})</span>
          </button>
          <button
            type="button"
            onClick={() => void refreshAll()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-sky-200 bg-sky-50 text-sky-700 hover:bg-sky-100 text-xs font-bold cursor-pointer disabled:opacity-50"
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

      {/* Exercise Form */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <h3 className="text-sm font-extrabold text-slate-900">إضافة / تعديل تمرين صيد</h3>
          <button
            type="button"
            onClick={() => resetForm()}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>تمرين جديد</span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="md:col-span-2 space-y-1.5">
            <label className="block text-xs font-bold text-slate-700">موضوع الدرس</label>
            <div className="flex items-center gap-2">
              <select
                value={selectedSubject}
                onChange={(e) => setSelectedSubject(e.target.value)}
                className="flex-1 px-3 py-2 rounded-lg border border-slate-200 text-xs bg-white focus:outline-none focus:border-sky-500"
              >
                <option value="">— اختر موضوعاً —</option>
                {subjects.map((s) => (
                  <option key={s.id} value={s.subjectName}>
                    {s.subjectName} ({s.exercises.length})
                  </option>
                ))}
                {selectedSubject && !subjects.some((s) => s.subjectName === selectedSubject) && (
                  <option value={selectedSubject}>{selectedSubject} (جديد)</option>
                )}
              </select>
              <button
                type="button"
                onClick={() => setSubjectModalOpen(true)}
                className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-sky-200 bg-sky-50 text-sky-700 hover:bg-sky-100 text-xs font-bold cursor-pointer shrink-0"
              >
                <Settings2 className="w-3.5 h-3.5" />
                <span>إدارة الدروس</span>
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-bold text-slate-700">رقم التمرين (الأفقي)</label>
            <input
              type="number"
              min={1}
              value={exerciseNumber}
              onChange={(e) => setExerciseNumber(Math.max(1, Number(e.target.value) || 1))}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs focus:outline-none focus:border-sky-500"
            />
          </div>
        </div>

        {/* Question text + Image + Audio directly underneath */}
        <div className="space-y-3 rounded-xl border border-slate-100 bg-slate-50/70 p-3.5">
          <div className="space-y-1.5">
            <label className="block text-xs font-bold text-slate-700">نص السؤال</label>
            <input
              type="text"
              value={questionText}
              onChange={(e) => setQuestionText(e.target.value)}
              placeholder="مثال: اصطد حروف كلمة مدرسة بالترتيب الصحيح"
              className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs focus:outline-none focus:border-sky-500"
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-700">رابط الصورة (اختياري)</label>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={imageUrl}
                  onChange={(e) => setImageUrl(e.target.value)}
                  placeholder="https://..."
                  className="flex-1 px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs focus:outline-none focus:border-sky-500"
                />
                <label className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 cursor-pointer shrink-0">
                  <Upload className="w-3.5 h-3.5" />
                  <span>{uploadingImage ? '...' : 'رفع'}</span>
                  <input type="file" accept="image/*" className="hidden" onChange={handleImageFile} />
                </label>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-700">رابط صوت المعلم (اختياري)</label>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={audioUrl}
                  onChange={(e) => setAudioUrl(e.target.value)}
                  placeholder="https://..."
                  className="flex-1 px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs focus:outline-none focus:border-sky-500"
                />
                <TeacherAudioRecorder
                  defaultFileName={`صيد_${selectedSubject || 'تمرين'}_${exerciseNumber}`}
                  accent="indigo"
                  onUploadMedia={onUploadMedia}
                  onAudioSaved={(url) => setAudioUrl(url)}
                />
                <button
                  type="button"
                  onClick={() =>
                    void playArabicLessonAudio({
                      audioUrl: audioUrl.trim(),
                      text: targetText.trim() || questionText.trim() || 'اختبار الصوت',
                    })
                  }
                  className="p-2 rounded-lg border border-sky-200 bg-sky-50 text-sky-700 hover:bg-sky-100 cursor-pointer"
                  title="تجربة الصوت"
                >
                  <Volume2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Target & Pool */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label className="block text-xs font-bold text-slate-700">الإجابة الصحيحة (كلمة أو جملة)</label>
            <input
              type="text"
              value={targetText}
              onChange={(e) => setTargetText(e.target.value)}
              placeholder="مثال: كتاب أو ذهب محمد إلى المدرسة"
              className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs focus:outline-none focus:border-sky-500"
            />
          </div>
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-slate-700">البطاقات والمشتتات (مفصولة بـ |)</label>
              <button
                type="button"
                onClick={() => {
                  if (targetText.trim()) setScrambledPool(generateCatchPool(targetText.trim(), 3));
                }}
                className="inline-flex items-center gap-1 text-[11px] font-bold text-sky-700 hover:underline cursor-pointer"
              >
                <Sparkles className="w-3 h-3" />
                <span>توليد تلقائي</span>
              </button>
            </div>
            <input
              type="text"
              value={scrambledPool}
              onChange={(e) => setScrambledPool(e.target.value)}
              placeholder="مثال: ك | ت | ا | ب | س | ر | م"
              className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs focus:outline-none focus:border-sky-500"
            />
          </div>
        </div>

        {/* Options */}
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
          <div className="space-y-1">
            <label className="block text-[11px] font-bold text-slate-600">سرعة السقوط</label>
            <select
              value={speed}
              onChange={(e) => setSpeed(e.target.value as 'slow' | 'normal' | 'fast')}
              className="w-full px-2.5 py-2 rounded-lg border border-slate-200 text-xs bg-white"
            >
              <option value="slow">بطيء</option>
              <option value="normal">متوسط</option>
              <option value="fast">سريع</option>
            </select>
          </div>
          <div className="space-y-1">
            <label className="block text-[11px] font-bold text-slate-600">طريقة الإدخال</label>
            <select
              value={inputMode}
              onChange={(e) => setInputMode(e.target.value as CatchInputMode)}
              className="w-full px-2.5 py-2 rounded-lg border border-slate-200 text-xs bg-white"
            >
              <option value="both">فأرة ولمس</option>
              <option value="click_only">نقر فقط</option>
            </select>
          </div>
          <div className="space-y-1">
            <label className="block text-[11px] font-bold text-slate-600">خيار التراجع</label>
            <select
              value={lockOnMistake ? 'lock' : 'allow'}
              onChange={(e) => setLockOnMistake(e.target.value === 'lock')}
              className="w-full px-2.5 py-2 rounded-lg border border-slate-200 text-xs bg-white"
            >
              <option value="allow">إتاحة المحاولة</option>
              <option value="lock">لا يمكن التراجع</option>
            </select>
          </div>
          <div className="space-y-1">
            <label className="block text-[11px] font-bold text-slate-600">المدة (ثواني)</label>
            <input
              type="number"
              min={10}
              max={180}
              value={durationSeconds}
              onChange={(e) => setDurationSeconds(Math.max(10, Number(e.target.value) || 30))}
              className="w-full px-2.5 py-2 rounded-lg border border-slate-200 text-xs"
            />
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

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
          <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={ignoreDiacritics}
              onChange={(e) => setIgnoreDiacritics(e.target.checked)}
              className="rounded border-slate-300"
            />
            <span>تجاهل التشكيل عند التحقق</span>
          </label>
          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={saving}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
          >
            <Save className="w-4 h-4" />
            <span>{saving ? 'جارٍ الحفظ...' : 'حفظ التمرين في ورقة صيد'}</span>
          </button>
        </div>
      </div>

      {/* Saved Exercises */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
        <h3 className="text-sm font-extrabold text-slate-900">
          التمارين المحفوظة ({activeSubjectObj?.exercises.length || 0})
        </h3>
        {!activeSubjectObj || activeSubjectObj.exercises.length === 0 ? (
          <p className="text-xs text-slate-500 py-4 text-center">
            لا توجد تمارين صيد لهذا الموضوع بعد. أضف أول تمرين من النموذج أعلاه.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {activeSubjectObj.exercises.map((ex) => (
              <div
                key={ex.id}
                className="rounded-xl border border-slate-200 p-3.5 flex flex-col gap-2 bg-slate-50/40"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="inline-block text-[10px] font-bold text-sky-700 bg-sky-100 px-2 py-0.5 rounded-md">
                      تمرين {ex.exerciseNumber}
                    </span>
                    <p className="text-xs font-extrabold text-slate-900 mt-1">{ex.questionText}</p>
                    <p className="text-[11px] text-slate-600 mt-0.5">
                      الهدف: <strong>{ex.targetText}</strong> • {ex.durationSeconds || 30}ث • {getRetryPolicyLabel(ex)}
                    </p>
                  </div>
                </div>
                <div className="flex items-center justify-end gap-1.5 pt-1 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => triggerPreview(activeSubjectObj, ex)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-sky-600 text-white hover:bg-sky-700 text-[11px] font-bold cursor-pointer"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>اختبار</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => loadExerciseForEdit(activeSubjectObj.subjectName, ex)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 text-[11px] font-bold cursor-pointer"
                  >
                    <Pencil className="w-3 h-3" />
                    <span>تعديل</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDeleteExercise(activeSubjectObj.subjectName, ex.exerciseNumber)}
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
            <h3 className="text-sm font-extrabold text-slate-900">سجل النتائج (اجابات صيد)</h3>
            <button
              type="button"
              onClick={() => setHistoryOpen(false)}
              className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          {history.length === 0 ? (
            <p className="text-xs text-slate-500 text-center py-4">لا توجد إجابات مسجلة بعد.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-right border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-2 px-2">الوقت</th>
                    <th className="py-2 px-2">المشترك</th>
                    <th className="py-2 px-2">الموضوع</th>
                    <th className="py-2 px-2">تمرين</th>
                    <th className="py-2 px-2">النتيجة</th>
                    <th className="py-2 px-2">التفاصيل</th>
                  </tr>
                </thead>
                <tbody>
                  {history.slice(0, 60).map((h, i) => (
                    <tr key={`${h.studentId}-${h.subjectName}-${h.exerciseNumber}-${i}`} className="border-b border-slate-100">
                      <td className="py-2 px-2 text-slate-500 whitespace-nowrap">{h.updatedAt}</td>
                      <td className="py-2 px-2 font-bold text-slate-800">{h.studentName || h.studentId}</td>
                      <td className="py-2 px-2">{h.subjectName}</td>
                      <td className="py-2 px-2">{h.exerciseNumber}</td>
                      <td className="py-2 px-2 font-extrabold text-sky-700">{h.percentage}%</td>
                      <td className="py-2 px-2 text-slate-600">{h.formulaString || h.completionStatus}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Subject Management Modal */}
      {subjectModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-sm font-extrabold text-slate-900">إدارة موضوعات تحدي الصيد</h3>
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
                className="px-3 py-2 rounded-lg bg-sky-600 text-white text-xs font-bold cursor-pointer"
              >
                إضافة
              </button>
            </div>
            <div className="max-h-64 overflow-y-auto space-y-2">
              {subjects.map((s, idx) => (
                <div
                  key={s.id}
                  className="flex items-center gap-2 rounded-xl border border-slate-200 p-2 bg-slate-50"
                >
                  {editingSubjectName === s.subjectName ? (
                    <>
                      <input
                        type="text"
                        value={renameDraft}
                        onChange={(e) => setRenameDraft(e.target.value)}
                        className="flex-1 px-2 py-1 rounded border border-sky-300 text-xs bg-white"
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
                        {s.subjectName} ({s.exercises.length})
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
                        className="p-1 text-sky-600 hover:text-sky-800 cursor-pointer"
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

      {/* Fallback local preview modal if parent didn't pass onPreviewExercise */}
      {localPreview && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-5 space-y-3">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <span className="text-sm font-extrabold text-slate-900">معاينة تحدي الصيد</span>
              <button
                type="button"
                onClick={() => setLocalPreview(null)}
                className="p-1 rounded-lg hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <CatchArena
              subject={localPreview.subject}
              exercise={localPreview.exercise}
              isPreview
            />
          </div>
        </div>
      )}
    </div>
  );
}
