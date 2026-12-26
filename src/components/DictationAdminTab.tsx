import { useCallback, useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Eye,
  Keyboard,
  Languages,
  Pencil,
  Plus,
  RefreshCw,
  Save,
  Settings2,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import ExerciseTranslationsPanel from './ExerciseTranslationsPanel';
import QuickAudioAction from './QuickAudioAction';
import ExtraLangAudioDrawer from './ExtraLangAudioDrawer';
import {
  makeExerciseAudioKey,
  type ExerciseDynamicItem,
} from '../utils/exerciseTranslations';
import type {
  DictationExercise,
  DictationExerciseMode,
  DictationHistoryItem,
  DictationInputMode,
  DictationLessonSubject,
} from '../types/flipbook';
import {
  deleteDictationExerciseAdmin,
  detectDictationType,
  fetchDictationHistory,
  fetchDictationSubjects,
  getDictationModeLabel,
  getDictationTypeLabel,
  manageDictationSubjectAdmin,
  parseDictationQuestionBlocks,
  saveDictationExerciseAdmin,
  splitDictationTokens,
} from '../utils/dictationClient';
import {
  DEFAULT_MAX_RETRIES,
  getRetryPolicyLabel,
  getRetryPolicyMode,
  type RetryPolicyMode,
} from '../utils/retryLimit';
import DictationArena from './DictationArena';
import TeacherAudioRecorder from './TeacherAudioRecorder';

interface DictationAdminTabProps {
  adminToken: string;
  onSessionExpired: (message?: string) => void;
  onSubjectsUpdated: (subjects: DictationLessonSubject[]) => void;
  onUploadMedia?: (file: File) => Promise<string | null>;
  onPreviewExercise?: (subject: DictationLessonSubject, exercise: DictationExercise) => void;
}

const EMPTY_EXERCISE = (num = 1): DictationExercise => ({
  id: `dict-${num}`,
  exerciseNumber: num,
  questionText: 'رتّب الكلمات لتكوين الجملة الصحيحة',
  imageUrl: '',
  scrambledPool: '',
  targetText: '',
  inputMode: 'both',
  durationSeconds: 5,
  lockOnMistake: false,
  audioUrl: '',
  hint: '',
  mode: 'arrange_words',
  ignoreDiacritics: true,
  allowRetry: true,
  maxRetries: DEFAULT_MAX_RETRIES,
});

export default function DictationAdminTab({
  adminToken,
  onSessionExpired,
  onSubjectsUpdated,
  onUploadMedia,
  onPreviewExercise,
}: DictationAdminTabProps) {
  const [subTab, setSubTab] = useState<'manage' | 'results' | 'translations'>('manage');
  const [subjects, setSubjects] = useState<DictationLessonSubject[]>([]);
  const [history, setHistory] = useState<DictationHistoryItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploadingField, setUploadingField] = useState<'image' | 'audio' | null>(null);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  const [subjectName, setSubjectName] = useState('');
  const [extraSubjects, setExtraSubjects] = useState<string[]>([]);
  const [draft, setDraft] = useState<DictationExercise>(() => EMPTY_EXERCISE(1));
  const [previewing, setPreviewing] = useState(false);
  const [ttsSource, setTtsSource] = useState<'question' | 'target'>('question');

  // Subject Manager Modal
  const [subjectModalOpen, setSubjectModalOpen] = useState(false);
  const [newSubjectInput, setNewSubjectInput] = useState('');
  const [editingSubjectOld, setEditingSubjectOld] = useState<string | null>(null);
  const [editingSubjectNew, setEditingSubjectNew] = useState('');
  const [busySubject, setBusySubject] = useState(false);

  const allSubjectNames = Array.from(
    new Set([...subjects.map((s) => s.subjectName), ...extraSubjects].filter(Boolean))
  );

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [subRes, histRes] = await Promise.all([
        fetchDictationSubjects(),
        fetchDictationHistory(adminToken),
      ]);
      if (subRes.success) {
        setSubjects(subRes.subjects);
        onSubjectsUpdated(subRes.subjects);
        if (subRes.subjects.length > 0 && !subjectName) {
          setSubjectName(subRes.subjects[0].subjectName);
        }
      }
      if (histRes.success) setHistory(histRes.history);
    } finally {
      setLoading(false);
    }
  }, [adminToken, onSubjectsUpdated, subjectName]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleSave = async () => {
    const cleanSubj = subjectName.trim();
    const cleanTarget = draft.targetText.trim();
    if (!cleanSubj || !cleanTarget) {
      setNotice({ ok: false, text: 'يرجى اختيار أو إضافة موضوع الدرس وكتابة الإجابة الصحيحة.' });
      return;
    }
    setSaving(true);
    setNotice(null);
    try {
      const maxRetriesVal = draft.maxRetries ?? DEFAULT_MAX_RETRIES;
      const res = await saveDictationExerciseAdmin(adminToken, cleanSubj, {
        ...draft,
        targetText: cleanTarget,
        imageUrl: (draft.imageUrl || '').trim(),
        inputMode: draft.inputMode || 'both',
        durationSeconds: Math.max(2, Number(draft.durationSeconds) || 5),
        lockOnMistake: Boolean(draft.lockOnMistake),
        allowRetry: maxRetriesVal !== 0,
        maxRetries: maxRetriesVal,
        settingsString: '',
      });
      if (res.reauthRequired) {
        onSessionExpired(res.error);
        return;
      }
      if (res.success && res.subjects) {
        setSubjects(res.subjects);
        onSubjectsUpdated(res.subjects);
        setExtraSubjects((prev) => prev.filter((x) => x !== cleanSubj));
        setNotice({ ok: true, text: 'تم حفظ التمرين وإعداداته في ورقة «كلمات» بنجاح!' });
      } else {
        setNotice({ ok: false, text: res.error || 'تعذر الحفظ في ورقة كلمات.' });
      }
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (subjName: string, exNum: number) => {
    setNotice(null);
    const res = await deleteDictationExerciseAdmin(adminToken, subjName, exNum);
    if (res.reauthRequired) {
      onSessionExpired(res.error);
      return;
    }
    if (res.success && res.subjects) {
      setSubjects(res.subjects);
      onSubjectsUpdated(res.subjects);
      setNotice({ ok: true, text: `تم حذف تمرين #${exNum} من «${subjName}».` });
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
          text: field === 'image' ? 'تم رفع الصورة بنجاح!' : 'تم رفع الملف الصوتي بنجاح!',
        });
      }
    } finally {
      setUploadingField(null);
    }
  };

  // Subject Manager Actions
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
      const res = await manageDictationSubjectAdmin(adminToken, {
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
      const res = await manageDictationSubjectAdmin(adminToken, {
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
      const res = await manageDictationSubjectAdmin(adminToken, {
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
          <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-700 border border-indigo-200 flex items-center justify-center shrink-0">
            <Keyboard className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900">
              تمارين الإملاء والترتيب (كلمات / answers 3)
            </h2>
            <p className="text-xs text-slate-500">
              أنشئ تمارين ترتيب الكلمات أو الحروف أو الإكمال مع خيارات الصوت والتراجع والمحاولات.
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
              إدارة التمارين
            </button>
            <button
              type="button"
              onClick={() => setSubTab('results')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                subTab === 'results' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
              }`}
            >
              النتائج ({history.length})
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
              <h3 className="text-sm font-bold text-slate-900">إضافة / تعديل تمرين</h3>
              <button
                type="button"
                onClick={() => {
                  const existing = subjects.find((s) => s.subjectName === subjectName.trim());
                  const nextNum = existing
                    ? Math.max(0, ...existing.exercises.map((e) => e.exerciseNumber)) + 1
                    : 1;
                  setDraft(EMPTY_EXERCISE(nextNum));
                }}
                className="inline-flex items-center gap-1 text-xs font-bold text-indigo-700 hover:underline cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>تمرين جديد</span>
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
                    className="inline-flex items-center gap-1 text-[10px] font-bold text-indigo-700 hover:underline cursor-pointer"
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
                  رقم التمرين
                </label>
                <input
                  type="number"
                  min={1}
                  value={draft.exerciseNumber}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      exerciseNumber: Math.max(1, Number(e.target.value) || 1),
                    }))
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">نوع التمرين</label>
              <select
                value={draft.mode}
                onChange={(e) =>
                  setDraft((p) => ({ ...p, mode: e.target.value as DictationExerciseMode }))
                }
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs bg-white"
              >
                <option value="arrange_words">ترتيب الكلمات (تكوين جملة)</option>
                <option value="arrange_letters">ترتيب الحروف (تكوين كلمة)</option>
                <option value="type_dictation">إملاء كتابي (كتابة ما يسمعه المشترك)</option>
              </select>
            </div>

            {/* Question Text + Image URL + Audio URL stacked directly underneath (spoke-2 layout!) */}
            <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/60 p-3">
              <div>
                <label className="block text-xs font-bold text-slate-800 mb-1">
                  نص السؤال / التعليمة
                </label>
                <input
                  type="text"
                  value={draft.questionText}
                  onChange={(e) => setDraft((p) => ({ ...p, questionText: e.target.value }))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs bg-white"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-semibold text-slate-700">
                  رابط الصورة (اختياري — تظهر مع السؤال)
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={draft.imageUrl || ''}
                    onChange={(e) => setDraft((p) => ({ ...p, imageUrl: e.target.value }))}
                    placeholder="https://..."
                    className="flex-1 px-3 py-2 rounded-lg border border-slate-200 text-xs bg-white"
                  />
                  {onUploadMedia && (
                    <label className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-xs font-bold cursor-pointer shrink-0">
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

              <div className="space-y-1">
                <label className="block text-xs font-semibold text-slate-700">
                  رابط الصوت (اختياري — يُنطق آلياً عند تركه فارغاً)
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={draft.audioUrl || ''}
                    onChange={(e) => setDraft((p) => ({ ...p, audioUrl: e.target.value }))}
                    placeholder="https://..."
                    className="flex-1 px-3 py-2 rounded-lg border border-slate-200 text-xs bg-white"
                  />
                  {onUploadMedia && (
                    <>
                      <TeacherAudioRecorder
                        defaultFileName={draft.targetText.replace(/\|/g, '').trim().slice(0, 40) || 'صوت_إملاء'}
                        accent="indigo"
                        onUploadMedia={onUploadMedia}
                        onAudioSaved={(url) => {
                          setDraft((p) => ({ ...p, audioUrl: url }));
                          setNotice({
                            ok: true,
                            text: 'تم تسجيل صوت المعلم ورفعه إلى Google Drive ووضع الرابط تلقائياً!',
                          });
                        }}
                      />
                      <label className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-xs font-bold cursor-pointer shrink-0">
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
                <div className="pt-1.5 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[10px] font-bold text-slate-600">مصدر التوليد والترجمة الصوتية:</span>
                    <button
                      type="button"
                      onClick={() => setTtsSource('question')}
                      className={`px-2 py-0.5 rounded-lg border text-[10px] font-bold cursor-pointer transition-colors ${
                        ttsSource === 'question'
                          ? 'bg-indigo-600 text-white border-indigo-600'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      قراءة نص السؤال
                    </button>
                    <button
                      type="button"
                      onClick={() => setTtsSource('target')}
                      className={`px-2 py-0.5 rounded-lg border text-[10px] font-bold cursor-pointer transition-colors ${
                        ttsSource === 'target'
                          ? 'bg-indigo-600 text-white border-indigo-600'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      قراءة الإجابة
                    </button>
                  </div>
                  <QuickAudioAction
                    adminToken={adminToken}
                    textToRead={
                      ttsSource === 'question'
                        ? draft.questionText.trim() || draft.targetText.replace(/\|/g, ' ').trim()
                        : draft.targetText.replace(/\|/g, ' ').trim() || draft.questionText.trim()
                    }
                    lang="ar"
                    audioUrl={draft.audioUrl || ''}
                    filePrefix={`dict_${draft.exerciseNumber}_${ttsSource}`}
                    onAudioSaved={(url) => setDraft((p) => ({ ...p, audioUrl: url }))}
                  />
                  <ExtraLangAudioDrawer
                    adminToken={adminToken}
                    moduleKey="dictation"
                    itemKey={makeExerciseAudioKey(subjectName, draft.exerciseNumber, 'q')}
                    arabicText={
                      ttsSource === 'question'
                        ? draft.questionText.trim() || draft.targetText.replace(/\|/g, ' ').trim()
                        : draft.targetText.replace(/\|/g, ' ').trim() || draft.questionText.trim()
                    }
                    filePrefix={`dict_${draft.exerciseNumber}_${ttsSource}`}
                  />
                </div>
              </div>
            </div>

            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                <label className="block text-xs font-semibold text-slate-700">
                  الإجابة الصحيحة (الكلمة أو الجملة الكاملة) *
                </label>
                {draft.targetText.trim() && (
                  <span className="text-[10px] font-bold text-indigo-700 bg-indigo-50 border border-indigo-200 px-2 py-0.5 rounded-full">
                    النمط المكتشف:{' '}
                    {getDictationTypeLabel(
                      detectDictationType(draft.scrambledPool || '', draft.targetText)
                    )}
                  </span>
                )}
              </div>
              <textarea
                rows={2}
                value={draft.targetText}
                onChange={(e) => setDraft((p) => ({ ...p, targetText: e.target.value }))}
                placeholder="مثال: السلام عليكم | أو لحرف ناقص: ك|ـتـ|اب | أو لكلمة ناقصة: ذهب |محمد| إلى المدرسة"
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs"
              />
              <p className="text-[10px] text-slate-500 mt-1">
                لإضافة فراغ (حرف أو كلمة ناقصة) ضعه بين علامتي <span className="font-mono font-bold">|...|</span> تماماً كما في <span className="font-mono">spoke-2</span> (مثل: <span className="font-bold">ك|ـتـ|اب</span> أو <span className="font-bold">ذهب |الولد| إلى المدرسة</span>).
              </p>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-semibold text-slate-700">
                  الحروف والكلمات المشتتة (مطابق لعمود spoke-2 — اختياري)
                </label>
                <button
                  type="button"
                  onClick={() => {
                    const tokens = splitDictationTokens(draft.targetText, draft.mode);
                    if (tokens.length === 0) return;
                    const shuffled = [...tokens].sort(() => Math.random() - 0.5);
                    setDraft((p) => ({ ...p, scrambledPool: shuffled.join(' | ') }));
                  }}
                  className="text-[11px] font-bold text-indigo-700 hover:underline cursor-pointer"
                >
                  توليد تلقائي
                </button>
              </div>
              <input
                type="text"
                value={draft.scrambledPool || ''}
                onChange={(e) => setDraft((p) => ({ ...p, scrambledPool: e.target.value }))}
                placeholder="مثال: الله | السلام | ورحمة | عليكم"
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                تلميح اختياري
              </label>
              <input
                type="text"
                value={draft.hint || ''}
                onChange={(e) => setDraft((p) => ({ ...p, hint: e.target.value }))}
                placeholder="مثال: جملة ترحيب عربية مشهورة"
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs"
              />
            </div>

            {/* Answer Method Options (exact spoke-2 Dictation settings!) */}
            <div className="rounded-xl border border-indigo-100 bg-indigo-50/40 p-3 space-y-3">
              <div className="text-xs font-bold text-indigo-950">خيارات طريقة الإجابة</div>

              {/* Input Mode: Both vs Voice Only */}
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  الإدخال المتاح
                </label>
                <div className="grid grid-cols-2 gap-1.5">
                  {(
                    [
                      { id: 'both', label: 'صوت وفأرة' },
                      { id: 'voice_only', label: 'صوت فقط' },
                    ] as Array<{ id: DictationInputMode; label: string }>
                  ).map((opt) => {
                    const active = (draft.inputMode || 'both') === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setDraft((p) => ({ ...p, inputMode: opt.id }))}
                        className={`py-2 px-2 rounded-xl border text-xs font-bold cursor-pointer transition-colors ${
                          active
                            ? 'bg-indigo-600 text-white border-indigo-600'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Lock / Undo Option */}
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  خيارات التراجع
                </label>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setDraft((p) => ({ ...p, lockOnMistake: false }))}
                    className={`py-2 px-2 rounded-xl border text-[11px] font-bold cursor-pointer transition-colors ${
                      !draft.lockOnMistake
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    إتاحة المحاولة
                  </button>
                  <button
                    type="button"
                    onClick={() => setDraft((p) => ({ ...p, lockOnMistake: true }))}
                    className={`py-2 px-2 rounded-xl border text-[11px] font-bold cursor-pointer transition-colors ${
                      draft.lockOnMistake
                        ? 'bg-rose-600 text-white border-rose-600'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    لا يمكن التراجع
                  </button>
                </div>
              </div>

              {/* Duration + Retry Limit Policy */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    مدة التسجيل (ثانية)
                  </label>
                  <input
                    type="number"
                    min={2}
                    max={120}
                    value={draft.durationSeconds || 5}
                    onChange={(e) =>
                      setDraft((p) => ({
                        ...p,
                        durationSeconds: Math.max(2, Math.min(120, Number(e.target.value) || 5)),
                      }))
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs bg-white font-bold tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    محاولات إعادة التمرين
                  </label>
                  <select
                    value={retryPolicyMode}
                    onChange={(e) => setRetryPolicyMode(e.target.value as RetryPolicyMode)}
                    className="w-full px-2.5 py-2 rounded-lg border border-slate-200 text-xs bg-white font-semibold"
                  >
                    <option value="limited">عدد محدد</option>
                    <option value="unlimited">غير محدود</option>
                    <option value="disabled">منع الإعادة</option>
                  </select>
                </div>
              </div>

              {retryPolicyMode === 'limited' && (
                <div className="flex items-center justify-between gap-2 bg-white rounded-lg border border-slate-200 px-3 py-2">
                  <span className="text-xs font-semibold text-slate-700">عدد المحاولات:</span>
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

              <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer pt-0.5">
                <input
                  type="checkbox"
                  checked={draft.ignoreDiacritics}
                  onChange={(e) => setDraft((p) => ({ ...p, ignoreDiacritics: e.target.checked }))}
                />
                <span>تجاهل التشكيل عند التصحيح</span>
              </label>
            </div>

            <div className="flex items-center gap-2 pt-2">
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSave()}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-indigo-600 text-white hover:bg-indigo-700 text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                <Save className="w-4 h-4" />
                <span>{saving ? 'جارٍ الحفظ...' : 'حفظ في ورقة كلمات'}</span>
              </button>
              <button
                type="button"
                onClick={() => setPreviewing((v) => !v)}
                disabled={!draft.targetText.trim()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 text-xs font-bold cursor-pointer disabled:opacity-40"
              >
                <Eye className="w-4 h-4" />
                <span>معاينة</span>
              </button>
            </div>
          </div>

          {/* Saved Subjects List + Preview */}
          <div className="lg:col-span-7 space-y-4">
            {previewing && draft.targetText.trim() && (
              <div className="bg-slate-100 rounded-2xl border border-indigo-200 p-3">
                <DictationArena
                  subject={{
                    id: 'preview',
                    subjectName: subjectName || 'معاينة',
                    exercises: [draft],
                  }}
                  exercise={draft}
                  adminToken={adminToken}
                />
              </div>
            )}

            <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
              <h3 className="text-sm font-bold text-slate-900">
                التمارين المحفوظة ({subjects.reduce((s, x) => s + x.exercises.length, 0)})
              </h3>
              {subjects.length === 0 ? (
                <p className="text-xs text-slate-500 py-8 text-center">
                  لا توجد تمارين إملاء أو ترتيب بعد. أضف أول تمرين من النموذج الجانبي.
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
                        {subj.exercises.map((ex) => {
                          const parsedQ = parseDictationQuestionBlocks(ex.questionText);
                          const imgUrl = ex.imageUrl || parsedQ.imageUrl;
                          return (
                            <div
                              key={`${subj.id}-${ex.exerciseNumber}`}
                              className="bg-white rounded-lg border border-slate-200 px-3 py-2 flex items-center justify-between gap-2"
                            >
                              <div className="min-w-0 space-y-1">
                                <div className="text-xs font-bold text-slate-800 truncate">
                                  #{ex.exerciseNumber} — {ex.targetText}
                                </div>
                                <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                                  <span className="text-indigo-700 bg-indigo-50 border border-indigo-100 px-1.5 py-0.5 rounded font-semibold">
                                    {getDictationTypeLabel(
                                      detectDictationType(ex.scrambledPool || '', ex.targetText)
                                    ) || getDictationModeLabel(ex.mode)}
                                  </span>
                                  <span className="text-slate-600 bg-slate-100 px-1.5 py-0.5 rounded font-semibold">
                                    {ex.inputMode === 'voice_only' ? 'صوت فقط' : 'صوت وفأرة'}
                                  </span>
                                  {ex.lockOnMistake && (
                                    <span className="text-rose-700 bg-rose-50 border border-rose-200 px-1.5 py-0.5 rounded font-bold">
                                      لا تراجع
                                    </span>
                                  )}
                                  <span className="text-slate-600 bg-slate-100 px-1.5 py-0.5 rounded font-semibold tabular-nums">
                                    {ex.durationSeconds || 5} ث
                                  </span>
                                  <span className="text-slate-600 bg-slate-100 px-1.5 py-0.5 rounded font-semibold">
                                    {getRetryPolicyLabel(ex)}
                                  </span>
                                  {imgUrl && (
                                    <span className="text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded font-semibold">
                                      صورة
                                    </span>
                                  )}
                                </div>
                              </div>
                              <div className="flex items-center gap-1 shrink-0">
                                {onPreviewExercise && (
                                  <button
                                    type="button"
                                    onClick={() => onPreviewExercise(subj, ex)}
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
                                      ...ex,
                                      questionText: parsedQ.text || ex.questionText,
                                      imageUrl: imgUrl || '',
                                      audioUrl: ex.audioUrl || parsedQ.audioUrl || '',
                                      inputMode: ex.inputMode || 'both',
                                      durationSeconds: ex.durationSeconds || 5,
                                      lockOnMistake: Boolean(ex.lockOnMistake),
                                      maxRetries: ex.maxRetries ?? DEFAULT_MAX_RETRIES,
                                      allowRetry: (ex.maxRetries ?? DEFAULT_MAX_RETRIES) !== 0,
                                    });
                                  }}
                                  className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 hover:bg-indigo-100 hover:text-indigo-800 text-[11px] font-bold cursor-pointer"
                                >
                                  تعديل
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleDelete(subj.subjectName, ex.exerciseNumber)}
                                  className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 cursor-pointer"
                                  title="حذف التمرين"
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
                  <th className="px-4 py-3 font-bold">الموضوع</th>
                  <th className="px-4 py-3 font-bold">تمرين</th>
                  <th className="px-4 py-3 font-bold">إجابة المشترك</th>
                  <th className="px-4 py-3 font-bold">النتيجة</th>
                  <th className="px-4 py-3 font-bold">الحالة</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {history.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                      لا توجد نتائج محفوظة في ورقة answers 3 بعد.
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
                      <td className="px-4 py-2.5 tabular-nums">#{row.exerciseNumber}</td>
                      <td className="px-4 py-2.5 text-slate-700 max-w-xs truncate">
                        {row.formulaString || row.studentAnswer || '—'}
                      </td>
                      <td className="px-4 py-2.5 font-bold text-indigo-700 tabular-nums">
                        {row.percentage}%
                      </td>
                      <td className="px-4 py-2.5 text-slate-600 text-[11px]">
                        {row.completionStatus || '—'}
                      </td>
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
                <h3 className="text-sm font-bold text-slate-900">إدارة موضوعات الإملاء والترتيب</h3>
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
                  className="px-3.5 py-2 rounded-lg bg-indigo-600 text-white text-xs font-bold hover:bg-indigo-700 cursor-pointer"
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
                              className="flex-1 px-2 py-1 rounded border border-indigo-400 text-xs bg-white"
                              autoFocus
                            />
                            <button
                              type="button"
                              disabled={busySubject}
                              onClick={() => void handleRenameSubject(name)}
                              className="px-2.5 py-1 rounded bg-indigo-600 text-white text-[11px] font-bold cursor-pointer"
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
      {subTab === 'translations' && (
        <ExerciseTranslationsPanel
          moduleKey="dictation"
          adminToken={adminToken}
          dynamicItems={subjects.flatMap<ExerciseDynamicItem>((subj) => [
            {
              key: `subj_${subj.id || subj.subjectName}`,
              labelAr: 'عنوان الموضوع',
              group: subj.subjectName,
              ar: subj.subjectName,
            },
            ...subj.exercises.flatMap<ExerciseDynamicItem>((ex) => {
              const list: ExerciseDynamicItem[] = [];
              if (ex.questionText?.trim()) {
                list.push({
                  key: `ex_${ex.id || `${subj.subjectName}_${ex.exerciseNumber}`}_q`,
                  labelAr: `سؤال تمرين #${ex.exerciseNumber}`,
                  group: subj.subjectName,
                  ar: ex.questionText.trim(),
                });
              }
              if (ex.hint?.trim()) {
                list.push({
                  key: `ex_${ex.id || `${subj.subjectName}_${ex.exerciseNumber}`}_hint`,
                  labelAr: `تلميح تمرين #${ex.exerciseNumber}`,
                  group: subj.subjectName,
                  ar: ex.hint.trim(),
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
