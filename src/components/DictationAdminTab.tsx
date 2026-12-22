import { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  Keyboard,
  Plus,
  RefreshCw,
  Save,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  DictationExercise,
  DictationExerciseMode,
  DictationHistoryItem,
  DictationLessonSubject,
} from '../types/flipbook';
import {
  deleteDictationExerciseAdmin,
  detectDictationType,
  fetchDictationHistory,
  fetchDictationSubjects,
  getDictationModeLabel,
  getDictationTypeLabel,
  saveDictationExerciseAdmin,
  splitDictationTokens,
} from '../utils/dictationClient';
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
  scrambledPool: '',
  targetText: '',
  durationSeconds: 5,
  audioUrl: '',
  hint: '',
  mode: 'arrange_words',
  ignoreDiacritics: true,
  allowRetry: true,
  maxRetries: 3,
});

export default function DictationAdminTab({
  adminToken,
  onSessionExpired,
  onSubjectsUpdated,
  onUploadMedia,
  onPreviewExercise,
}: DictationAdminTabProps) {
  const [subTab, setSubTab] = useState<'manage' | 'results'>('manage');
  const [subjects, setSubjects] = useState<DictationLessonSubject[]>([]);
  const [history, setHistory] = useState<DictationHistoryItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploadingAudio, setUploadingAudio] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  const [subjectName, setSubjectName] = useState('');
  const [draft, setDraft] = useState<DictationExercise>(() => EMPTY_EXERCISE(1));
  const [previewing, setPreviewing] = useState(false);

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
      }
      if (histRes.success) setHistory(histRes.history);
    } finally {
      setLoading(false);
    }
  }, [adminToken, onSubjectsUpdated]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleSave = async () => {
    const cleanSubj = subjectName.trim();
    const cleanTarget = draft.targetText.trim();
    if (!cleanSubj || !cleanTarget) {
      setNotice({ ok: false, text: 'يرجى إدخال اسم الموضوع والنص الصحيح للتمرين.' });
      return;
    }
    setSaving(true);
    setNotice(null);
    try {
      const res = await saveDictationExerciseAdmin(adminToken, cleanSubj, {
        ...draft,
        targetText: cleanTarget,
      });
      if (res.reauthRequired) {
        onSessionExpired(res.error);
        return;
      }
      if (res.success && res.subjects) {
        setSubjects(res.subjects);
        onSubjectsUpdated(res.subjects);
        setNotice({ ok: true, text: 'تم حفظ التمرين في ورقة «كلمات» بنجاح!' });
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

  const handleAudioUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !onUploadMedia) return;
    setUploadingAudio(true);
    try {
      const url = await onUploadMedia(file);
      if (url) {
        setDraft((p) => ({ ...p, audioUrl: url }));
        setNotice({ ok: true, text: 'تم رفع الملف الصوتي بنجاح!' });
      }
    } finally {
      setUploadingAudio(false);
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
              أنشئ تمارين ترتيب الكلمات أو الحروف أو الإملاء الكتابي وربطها مباشرة بصفحات الكتاب.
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

            <div className="grid grid-cols-3 gap-3">
              <div className="col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  موضوع الدرس *
                </label>
                <input
                  type="text"
                  value={subjectName}
                  onChange={(e) => setSubjectName(e.target.value)}
                  placeholder="مثال: الدرس الأول - التحية"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs focus:outline-none focus:border-indigo-600"
                />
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

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                نص السؤال / التعليمة
              </label>
              <input
                type="text"
                value={draft.questionText}
                onChange={(e) => setDraft((p) => ({ ...p, questionText: e.target.value }))}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs"
              />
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

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700">
                رابط الصوت (اختياري — إذا تُرك فارغاً ينطقها المتصفح تلقائياً)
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
                    <label className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-bold cursor-pointer shrink-0">
                      <Upload className="w-3.5 h-3.5" />
                      <span>{uploadingAudio ? '...' : 'رفع'}</span>
                      <input
                        type="file"
                        accept="audio/*"
                        className="hidden"
                        onChange={handleAudioUpload}
                      />
                    </label>
                  </>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 pt-1">
              <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={draft.ignoreDiacritics}
                  onChange={(e) => setDraft((p) => ({ ...p, ignoreDiacritics: e.target.checked }))}
                />
                <span>تجاهل التشكيل</span>
              </label>
              <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={draft.allowRetry}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      allowRetry: e.target.checked,
                      maxRetries: e.target.checked ? Math.max(1, p.maxRetries || 3) : 0,
                    }))
                  }
                />
                <span>السماح بإعادة المحاولة</span>
              </label>
            </div>

            {draft.allowRetry && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  عدد المحاولات (-1 لغير محدود)
                </label>
                <input
                  type="number"
                  min={-1}
                  value={draft.maxRetries}
                  onChange={(e) => setDraft((p) => ({ ...p, maxRetries: Number(e.target.value) }))}
                  className="w-32 px-3 py-1.5 rounded-lg border border-slate-200 text-xs"
                />
              </div>
            )}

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
                        {subj.exercises.map((ex) => (
                          <div
                            key={`${subj.id}-${ex.exerciseNumber}`}
                            className="bg-white rounded-lg border border-slate-200 px-3 py-2 flex items-center justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-slate-800 truncate">
                                #{ex.exerciseNumber} — {ex.targetText}
                              </div>
                              <div className="text-[10px] text-slate-500">
                                {getDictationTypeLabel(
                                  detectDictationType(ex.scrambledPool || '', ex.targetText)
                                ) || getDictationModeLabel(ex.mode)}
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
                                  setDraft({ ...ex });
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
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      ) : (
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
      )}
    </div>
  );
}
