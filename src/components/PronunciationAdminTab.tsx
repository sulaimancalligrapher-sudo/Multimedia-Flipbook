import { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  Eye,
  Mic,
  Plus,
  RefreshCw,
  Save,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  PronunciationCard,
  PronunciationHistoryItem,
  PronunciationLessonSubject,
} from '../types/flipbook';
import {
  deletePronunciationCardAdmin,
  fetchPronunciationHistory,
  fetchPronunciationSubjects,
  savePronunciationCardAdmin,
} from '../utils/pronunciationClient';
import PronunciationArena from './PronunciationArena';
import TeacherAudioRecorder from './TeacherAudioRecorder';

interface PronunciationAdminTabProps {
  adminToken: string;
  onSessionExpired: (message?: string) => void;
  onSubjectsUpdated: (subjects: PronunciationLessonSubject[]) => void;
  onUploadMedia?: (file: File) => Promise<string | null>;
  onPreviewCard?: (subject: PronunciationLessonSubject, card: PronunciationCard) => void;
}

const EMPTY_CARD = (num = 1): PronunciationCard => ({
  id: `pron-${num}`,
  cardNumber: num,
  category: 'الكلمة',
  word: '',
  meaning: '',
  makhrajTip: '',
  autoReadText: '',
  repeatCount: 1,
  exampleSentence: '',
  imageUrl: '',
  audioUrl: '',
  notes: '',
  maxRecordingSeconds: 30,
});

export default function PronunciationAdminTab({
  adminToken,
  onSessionExpired,
  onSubjectsUpdated,
  onUploadMedia,
  onPreviewCard,
}: PronunciationAdminTabProps) {
  const [subTab, setSubTab] = useState<'manage' | 'results'>('manage');
  const [subjects, setSubjects] = useState<PronunciationLessonSubject[]>([]);
  const [history, setHistory] = useState<PronunciationHistoryItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploadingField, setUploadingField] = useState<'image' | 'audio' | null>(null);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  const [subjectName, setSubjectName] = useState('');
  const [draft, setDraft] = useState<PronunciationCard>(() => EMPTY_CARD(1));
  const [previewing, setPreviewing] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [subRes, histRes] = await Promise.all([
        fetchPronunciationSubjects(),
        fetchPronunciationHistory(adminToken),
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
    const cleanWord = draft.word.trim();
    if (!cleanSubj || !cleanWord) {
      setNotice({ ok: false, text: 'يرجى إدخال اسم الموضوع والكلمة المطلوب نطقها.' });
      return;
    }
    setSaving(true);
    setNotice(null);
    try {
      const res = await savePronunciationCardAdmin(adminToken, cleanSubj, {
        ...draft,
        word: cleanWord,
      });
      if (res.reauthRequired) {
        onSessionExpired(res.error);
        return;
      }
      if (res.success && res.subjects) {
        setSubjects(res.subjects);
        onSubjectsUpdated(res.subjects);
        setNotice({ ok: true, text: 'تم حفظ البطاقة في ورقة «الدروس» بنجاح!' });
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
              أضف بطاقات الكلمات مع النطق النموذجي والصورة لتدريب المشتركين وحفظ تسجيلاتهم مباشرة.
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
                  setDraft(EMPTY_CARD(nextNum));
                }}
                className="inline-flex items-center gap-1 text-xs font-bold text-teal-700 hover:underline cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>بطاقة جديدة</span>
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
                  placeholder="مثال: الحروف اللثوية"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs"
                />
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

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  الفئة
                </label>
                <select
                  value={draft.category || 'الكلمة'}
                  onChange={(e) => setDraft((p) => ({ ...p, category: e.target.value }))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs bg-white"
                >
                  <option value="الكلمة">الكلمة</option>
                  <option value="الحرف">الحرف</option>
                  <option value="الجملة">الجملة</option>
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

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                نص للقراءة الآلية (اختياري — يُستخدم للنطق الآلي إذا لا يوجد ملف صوت)
              </label>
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
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs"
              />
            </div>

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

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700">
                النطق النموذجي (اختياري — يُنطق تلقائياً بالمتصفح عند تركه فارغاً)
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
            </div>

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
                        {subj.cards.map((c) => (
                          <div
                            key={`${subj.id}-${c.cardNumber}`}
                            className="bg-white rounded-lg border border-slate-200 px-3 py-2 flex items-center justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <div className="text-sm font-bold text-slate-900 truncate">
                                #{c.cardNumber} — {c.word}
                              </div>
                              {c.meaning && (
                                <div className="text-[10px] text-slate-500 truncate">
                                  {c.meaning}
                                </div>
                              )}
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
                                  setDraft({ ...c });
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
      )}
    </div>
  );
}
