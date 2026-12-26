import { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Edit3,
  Eye,
  Languages,
  Plus,
  Puzzle,
  RefreshCw,
  Save,
  Trash2,
  Upload,
  Users,
} from 'lucide-react';
import ExerciseTranslationsPanel from './ExerciseTranslationsPanel';
import {
  makeExerciseAudioKey,
  type ExerciseDynamicItem,
} from '../utils/exerciseTranslations';
import type {
  MatchingExercise,
  MatchingHistoryItem,
  MatchingLessonSubject,
  MatchingPair,
} from '../types/flipbook';
import {
  deleteMatchingExerciseOnServer,
  fetchMatchingHistory,
  fetchMatchingSubjects,
  saveMatchingExerciseOnServer,
} from '../utils/matchingClient';
import {
  formatMatchingCardValue,
  formatQuestionBlocks,
  getCardAdminPreview,
  getQuestionPlainText,
  parseMatchingCardValue,
  parseQuestionBlocks,
  type QuestionBlock,
} from '../utils/matchingMedia';
import QuickAudioAction from './QuickAudioAction';
import ExtraLangAudioDrawer from './ExtraLangAudioDrawer';

interface EditablePairRow {
  id: string;
  rightText: string;
  rightImageUrl: string;
  rightAudioUrl: string;
  leftText: string;
  leftImageUrl: string;
  leftAudioUrl: string;
}

function emptyPairRow(idx: number): EditablePairRow {
  return {
    id: `p-${Date.now().toString(36)}-${idx}`,
    rightText: '',
    rightImageUrl: '',
    rightAudioUrl: '',
    leftText: '',
    leftImageUrl: '',
    leftAudioUrl: '',
  };
}

interface MatchingAdminTabProps {
  adminToken: string;
  onSessionExpired: (message?: string) => void;
  onSubjectsUpdated: (subjects: MatchingLessonSubject[]) => void;
  onUploadMedia?: (file: File) => Promise<{ url: string | null; error?: string }>;
  onPreviewExercise?: (subject: MatchingLessonSubject, exercise: MatchingExercise) => void;
}

export default function MatchingAdminTab({
  adminToken,
  onSessionExpired,
  onSubjectsUpdated,
  onUploadMedia,
  onPreviewExercise,
}: MatchingAdminTabProps) {
  const [subView, setSubView] = useState<'exercises' | 'results' | 'translations'>('exercises');
  const [subjects, setSubjects] = useState<MatchingLessonSubject[]>([]);
  const [history, setHistory] = useState<MatchingHistoryItem[]>([]);
  const [busy, setBusy] = useState(false);
  const [uploadingKey, setUploadingKey] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  // Form state
  const [subjectName, setSubjectName] = useState('');
  const [exerciseNumber, setExerciseNumber] = useState(1);
  const [questionText, setQuestionText] = useState('صِلْ بَيْنَ الكَلِمَةِ وَمَا يُنَاسِبُهَا');
  const [questionImageUrl, setQuestionImageUrl] = useState('');
  const [questionAudioUrl, setQuestionAudioUrl] = useState('');
  const [inputMode, setInputMode] = useState<'both' | 'voice_only'>('both');
  const [durationSeconds, setDurationSeconds] = useState(4);
  const [lockOnMistake, setLockOnMistake] = useState(false);
  const [showMistakeFeedback, setShowMistakeFeedback] = useState(true);
  const [allowSmartReassign, setAllowSmartReassign] = useState(false);
  const [allowRetry, setAllowRetry] = useState(true);
  const [maxRetries, setMaxRetries] = useState(3);
  const [pairs, setPairs] = useState<EditablePairRow[]>([emptyPairRow(1), emptyPairRow(2), emptyPairRow(3)]);

  const loadData = useCallback(async () => {
    setBusy(true);
    try {
      const [exRes, histRes] = await Promise.all([
        fetchMatchingSubjects(),
        fetchMatchingHistory(adminToken),
      ]);
      if (exRes.success) {
        setSubjects(exRes.subjects);
        onSubjectsUpdated(exRes.subjects);
      }
      if (histRes.success) {
        setHistory(histRes.history);
      }
    } finally {
      setBusy(false);
    }
  }, [adminToken, onSubjectsUpdated]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const resetForm = () => {
    setSubjectName('');
    setExerciseNumber(1);
    setQuestionText('صِلْ بَيْنَ الكَلِمَةِ وَمَا يُنَاسِبُهَا');
    setQuestionImageUrl('');
    setQuestionAudioUrl('');
    setInputMode('both');
    setDurationSeconds(4);
    setLockOnMistake(false);
    setShowMistakeFeedback(true);
    setAllowSmartReassign(false);
    setAllowRetry(true);
    setMaxRetries(3);
    setPairs([emptyPairRow(1), emptyPairRow(2), emptyPairRow(3)]);
  };

  const loadExerciseIntoForm = (subj: MatchingLessonSubject, ex: MatchingExercise) => {
    setSubjectName(subj.subjectName);
    setExerciseNumber(ex.exerciseNumber);
    const qBlocks = parseQuestionBlocks(ex.questionText);
    const qTexts = qBlocks.filter((b) => b.type === 'text').map((b) => b.value);
    const qImg = qBlocks.find((b) => b.type === 'image')?.value || '';
    const qAud = qBlocks.find((b) => b.type === 'audio')?.value || '';
    setQuestionText(qTexts.join(' — ') || (qImg || qAud ? '' : ex.questionText));
    setQuestionImageUrl(qImg);
    setQuestionAudioUrl(qAud);
    setInputMode(ex.inputMode === 'voice_only' ? 'voice_only' : 'both');
    setDurationSeconds(Number(ex.durationSeconds) > 0 ? Number(ex.durationSeconds) : 4);
    setLockOnMistake(Boolean(ex.lockOnMistake));
    setShowMistakeFeedback(ex.showMistakeFeedback !== false);
    setAllowSmartReassign(Boolean(ex.allowSmartReassign));
    setAllowRetry(ex.allowRetry !== false);
    setMaxRetries(typeof ex.maxRetries === 'number' ? ex.maxRetries : 3);
    setPairs(
      ex.pairs.map((p, idx) => {
        const r = parseMatchingCardValue(p.rightText);
        const l = parseMatchingCardValue(p.leftText);
        return {
          id: p.id || `p-${idx}`,
          rightText: r.text,
          rightImageUrl: r.imageUrl,
          rightAudioUrl: r.audioUrl,
          leftText: l.text,
          leftImageUrl: l.imageUrl,
          leftAudioUrl: l.audioUrl,
        };
      })
    );
    setNotice({
      ok: true,
      text: `جارٍ تعديل «${subj.subjectName}» — تمرين #${ex.exerciseNumber}`,
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanSubject = subjectName.trim();
    if (!cleanSubject) {
      setNotice({ ok: false, text: 'يرجى كتابة اسم الموضوع.' });
      return;
    }
    const serializedPairs: MatchingPair[] = pairs
      .map((row, idx) => ({
        id: row.id || `p-${idx + 1}`,
        rightText: formatMatchingCardValue({
          text: row.rightText,
          imageUrl: row.rightImageUrl,
          audioUrl: row.rightAudioUrl,
        }),
        leftText: formatMatchingCardValue({
          text: row.leftText,
          imageUrl: row.leftImageUrl,
          audioUrl: row.leftAudioUrl,
        }),
      }))
      .filter((p) => p.rightText || p.leftText);

    const completePairsCount = serializedPairs.filter((p) => p.rightText && p.leftText).length;
    if (completePairsCount < 2) {
      setNotice({ ok: false, text: 'أضف زوجين مكتملين على الأقل (البطاقات المفردة تُحسب كبطاقات زائدة للمشترك).' });
      return;
    }

    const qBlocks: QuestionBlock[] = [];
    if (questionText.trim()) qBlocks.push({ type: 'text', value: questionText.trim() });
    if (questionImageUrl.trim()) qBlocks.push({ type: 'image', value: questionImageUrl.trim() });
    if (questionAudioUrl.trim()) qBlocks.push({ type: 'audio', value: questionAudioUrl.trim() });
    const serializedQuestion =
      qBlocks.length > 0
        ? formatQuestionBlocks(qBlocks)
        : 'صِلْ بَيْنَ الكَلِمَةِ وَمَا يُنَاسِبُهَا';

    const exPayload: MatchingExercise = {
      id: `${cleanSubject}-${exerciseNumber}`,
      exerciseNumber: Math.max(1, Number(exerciseNumber) || 1),
      questionText: serializedQuestion,
      pairs: serializedPairs,
      inputMode,
      durationSeconds: Math.max(2, Number(durationSeconds) || 4),
      lockOnMistake,
      showMistakeFeedback,
      allowSmartReassign,
      allowRetry,
      maxRetries: Number(maxRetries),
    };

    setBusy(true);
    setNotice(null);
    try {
      const res = await saveMatchingExerciseOnServer(adminToken, cleanSubject, exPayload);
      if (res.reauthRequired) {
        onSessionExpired(res.error);
        return;
      }
      if (!res.success) {
        setNotice({ ok: false, text: res.error || 'تعذر حفظ التمرين في ورقة وصل.' });
        return;
      }
      if (Array.isArray(res.subjects)) {
        setSubjects(res.subjects);
        onSubjectsUpdated(res.subjects);
      }
      setNotice({
        ok: true,
        text: `تم حفظ «${cleanSubject}» — تمرين #${exPayload.exerciseNumber} في ورقة وصل.`,
      });
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (subjName: string, exNum: number) => {
    setBusy(true);
    setNotice(null);
    try {
      const res = await deleteMatchingExerciseOnServer(adminToken, subjName, exNum);
      if (res.reauthRequired) {
        onSessionExpired(res.error);
        return;
      }
      if (!res.success) {
        setNotice({ ok: false, text: res.error || 'تعذر الحذف.' });
        return;
      }
      if (Array.isArray(res.subjects)) {
        setSubjects(res.subjects);
        onSubjectsUpdated(res.subjects);
      }
      setNotice({ ok: true, text: `تم حذف التمرين #${exNum} من «${subjName}».` });
    } finally {
      setBusy(false);
    }
  };

  const handleUploadCardImage = async (
    rowIdx: number,
    side: 'right' | 'left',
    file: File
  ) => {
    if (!onUploadMedia) return;
    const key = `${rowIdx}-${side}-img`;
    setUploadingKey(key);
    try {
      const res = await onUploadMedia(file);
      if (res.url) {
        setPairs((prev) =>
          prev.map((row, idx) =>
            idx !== rowIdx
              ? row
              : side === 'right'
                ? { ...row, rightImageUrl: res.url || '' }
                : { ...row, leftImageUrl: res.url || '' }
          )
        );
        setNotice({ ok: true, text: 'تم رفع الصورة وربطها بالبطاقة.' });
      } else {
        setNotice({ ok: false, text: res.error || 'تعذر رفع الصورة' });
      }
    } finally {
      setUploadingKey(null);
    }
  };

  const handleUploadQuestionImage = async (file: File) => {
    if (!onUploadMedia) return;
    setUploadingKey('question-img');
    try {
      const res = await onUploadMedia(file);
      if (res.url) {
        setQuestionImageUrl(res.url);
        setNotice({ ok: true, text: 'تم رفع صورة السؤال وربطها بالتمرين.' });
      } else {
        setNotice({ ok: false, text: res.error || 'تعذر رفع صورة السؤال' });
      }
    } finally {
      setUploadingKey(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Sub-navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white rounded-2xl border border-slate-200 p-4">
        <div className="flex items-center gap-2">
          <Puzzle className="w-5 h-5 text-sky-600" />
          <h2 className="text-base font-bold text-slate-900">
            إدارة تمارين مطابقة الكلمات (ورقة وصل / answers 2)
          </h2>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setSubView('exercises')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
              subView === 'exercises'
                ? 'bg-slate-900 text-white'
                : 'border border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            التمارين ({subjects.reduce((acc, s) => acc + s.exercises.length, 0)})
          </button>
          <button
            type="button"
            onClick={() => setSubView('results')}
            className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
              subView === 'results'
                ? 'bg-slate-900 text-white'
                : 'border border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            <span>نتائج المشتركين ({history.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setSubView('translations')}
            className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
              subView === 'translations'
                ? 'bg-indigo-600 text-white'
                : 'border border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100'
            }`}
          >
            <Languages className="w-3.5 h-3.5" />
            <span>الترجمة</span>
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void loadData()}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />
            <span>تحديث</span>
          </button>
        </div>
      </div>

      {notice && (
        <div
          className={`p-3 rounded-xl border text-xs ${
            notice.ok
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-700'
          }`}
        >
          {notice.text}
        </div>
      )}

      {subView === 'exercises' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Form */}
          <form
            onSubmit={handleSave}
            className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-6 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-sm font-bold text-slate-900">إضافة / تعديل تمرين مطابقة</h3>
              <button
                type="button"
                onClick={resetForm}
                className="text-xs font-semibold text-slate-600 underline cursor-pointer"
              >
                تمرين جديد
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">اسم الموضوع *</label>
                <input
                  type="text"
                  required
                  value={subjectName}
                  onChange={(e) => setSubjectName(e.target.value)}
                  placeholder="مثال: الكلمة وضدها"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">رقم التمرين *</label>
                <input
                  type="number"
                  min={1}
                  value={exerciseNumber}
                  onChange={(e) => setExerciseNumber(Math.max(1, Number(e.target.value) || 1))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm font-mono"
                />
              </div>
            </div>

            <div className="space-y-2.5 p-3 rounded-xl bg-slate-50 border border-slate-200">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  نص السؤال (تُحفظ الصورة والصوت مع النص في خلية واحدة تلقائياً)
                </label>
                <input
                  type="text"
                  value={questionText}
                  onChange={(e) => setQuestionText(e.target.value)}
                  placeholder="صِلْ بَيْنَ الكَلِمَةِ وَمَا يُنَاسِبُهَا"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <label className="block text-[11px] font-semibold text-slate-700">
                    رابط صورة السؤال (اختياري)
                  </label>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      dir="ltr"
                      value={questionImageUrl}
                      onChange={(e) => setQuestionImageUrl(e.target.value)}
                      placeholder="https://.../question.jpg"
                      className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs"
                    />
                    {onUploadMedia && (
                      <label className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-slate-700 text-[10px] font-bold cursor-pointer shrink-0 inline-flex items-center gap-1 hover:bg-slate-100">
                        <Upload className="w-3 h-3" />
                        <span>{uploadingKey === 'question-img' ? '...' : 'رفع'}</span>
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            e.target.value = '';
                            if (f) void handleUploadQuestionImage(f);
                          }}
                        />
                      </label>
                    )}
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="block text-[11px] font-semibold text-slate-700">
                    رابط صوت السؤال (اختياري)
                  </label>
                  <input
                    type="text"
                    dir="ltr"
                    value={questionAudioUrl}
                    onChange={(e) => setQuestionAudioUrl(e.target.value)}
                    placeholder="https://.../question.mp3"
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs"
                  />
                  <QuickAudioAction
                    adminToken={adminToken}
                    textToRead={questionText}
                    lang="ar"
                    audioUrl={questionAudioUrl}
                    filePrefix={`match_q_${exerciseNumber}`}
                    onAudioSaved={setQuestionAudioUrl}
                    compact
                  />
                  <ExtraLangAudioDrawer
                    adminToken={adminToken}
                    moduleKey="matching"
                    itemKey={makeExerciseAudioKey(subjectName.trim() || 'subj', exerciseNumber, 'q')}
                    arabicText={questionText}
                    filePrefix={`match_q_${exerciseNumber}`}
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">طريقة الإجابة</label>
                <select
                  value={inputMode}
                  onChange={(e) => setInputMode(e.target.value as 'both' | 'voice_only')}
                  className="w-full px-2.5 py-2 rounded-lg border border-slate-200 bg-white"
                >
                  <option value="both">نقر + صوت</option>
                  <option value="voice_only">صوت فقط</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">مدة التسجيل الصوتي (ثوانٍ)</label>
                <input
                  type="number"
                  min={2}
                  max={30}
                  value={durationSeconds}
                  onChange={(e) => setDurationSeconds(Math.max(2, Number(e.target.value) || 4))}
                  className="w-full px-2.5 py-2 rounded-lg border border-slate-200 font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">مرات الإعادة (-1=مفتوح)</label>
                <input
                  type="number"
                  min={-1}
                  value={maxRetries}
                  onChange={(e) => setMaxRetries(Number(e.target.value))}
                  className="w-full px-2.5 py-2 rounded-lg border border-slate-200 font-mono"
                />
              </div>
              <div className="flex flex-col justify-end gap-1 pb-0.5 col-span-2 sm:col-span-1">
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={lockOnMistake}
                    onChange={(e) => setLockOnMistake(e.target.checked)}
                  />
                  <span>لا تراجع عند الخطأ</span>
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showMistakeFeedback}
                    onChange={(e) => setShowMistakeFeedback(e.target.checked)}
                  />
                  <span>إظهار الخطأ</span>
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={allowSmartReassign}
                    onChange={(e) => setAllowSmartReassign(e.target.checked)}
                  />
                  <span>تصحيح ذكي</span>
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={allowRetry}
                    onChange={(e) => setAllowRetry(e.target.checked)}
                  />
                  <span>سماح بإعادة</span>
                </label>
              </div>
            </div>

            {/* Pairs editor */}
            <div className="space-y-2.5 pt-2 border-t border-slate-100">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-800">الأزواج ({pairs.length})</span>
                <button
                  type="button"
                  onClick={() => setPairs((prev) => [...prev, emptyPairRow(prev.length + 1)])}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 text-white text-xs font-semibold cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>إضافة زوج</span>
                </button>
              </div>

              {pairs.map((row, idx) => {
                const hasRight = Boolean(row.rightText.trim() || row.rightImageUrl.trim() || row.rightAudioUrl.trim());
                const hasLeft = Boolean(row.leftText.trim() || row.leftImageUrl.trim() || row.leftAudioUrl.trim());
                const isDistractor = (hasRight && !hasLeft) || (!hasRight && hasLeft);
                return (
                <div
                  key={row.id}
                  className={`p-3 rounded-xl border space-y-2 ${
                    isDistractor ? 'bg-amber-50/70 border-amber-200' : 'bg-slate-50 border-slate-200'
                  }`}
                >
                  <div className="flex items-center justify-between text-[11px] font-bold text-slate-500">
                    <div className="flex items-center gap-2">
                      <span>زوج #{idx + 1}</span>
                      {isDistractor && (
                        <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-300 text-[10px] font-bold">
                          بطاقة زائدة ({hasRight ? 'يمين فقط' : 'يسار فقط'})
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => setPairs((prev) => prev.filter((_, i) => i !== idx))}
                      className="text-red-600 hover:underline inline-flex items-center gap-0.5 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>حذف</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {/* Right side */}
                    <div className="space-y-2 bg-white p-2.5 rounded-lg border border-slate-200">
                      <span className="block text-[10px] font-bold text-slate-600">اليمين</span>
                      <input
                        type="text"
                        value={row.rightText}
                        onChange={(e) =>
                          setPairs((prev) =>
                            prev.map((r, i) => (i === idx ? { ...r, rightText: e.target.value } : r))
                          )
                        }
                        placeholder="النص / الكلمة (أو النص المخفي للصوت)"
                        className="w-full px-2 py-1.5 rounded border border-slate-200 text-xs"
                      />
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          dir="ltr"
                          value={row.rightImageUrl}
                          onChange={(e) =>
                            setPairs((prev) =>
                              prev.map((r, i) =>
                                i === idx ? { ...r, rightImageUrl: e.target.value } : r
                              )
                            )
                          }
                          placeholder="رابط الصورة (اختياري)"
                          className="flex-1 px-2 py-1 rounded border border-slate-200 text-[11px]"
                        />
                        {onUploadMedia && (
                          <label className="px-2 py-1 rounded bg-slate-50 border border-slate-200 text-slate-700 text-[10px] font-bold cursor-pointer shrink-0 inline-flex items-center gap-0.5 hover:bg-slate-100">
                            <Upload className="w-3 h-3" />
                            <span>{uploadingKey === `${idx}-right-img` ? '...' : 'صورة'}</span>
                            <input
                              type="file"
                              accept="image/*"
                              className="hidden"
                              onChange={(e) => {
                                const f = e.target.files?.[0];
                                e.target.value = '';
                                if (f) void handleUploadCardImage(idx, 'right', f);
                              }}
                            />
                          </label>
                        )}
                      </div>
                      <input
                        type="text"
                        dir="ltr"
                        value={row.rightAudioUrl}
                        onChange={(e) =>
                          setPairs((prev) =>
                            prev.map((r, i) =>
                              i === idx ? { ...r, rightAudioUrl: e.target.value } : r
                            )
                          )
                        }
                        placeholder="رابط الصوت (اختياري)"
                        className="w-full px-2 py-1 rounded border border-slate-200 text-[11px]"
                      />
                      <QuickAudioAction
                        adminToken={adminToken}
                        textToRead={row.rightText}
                        lang="ar"
                        audioUrl={row.rightAudioUrl}
                        filePrefix={`match_r_${idx + 1}`}
                        onAudioSaved={(url) =>
                          setPairs((prev) =>
                            prev.map((r, i) => (i === idx ? { ...r, rightAudioUrl: url } : r))
                          )
                        }
                        compact
                      />
                      <ExtraLangAudioDrawer
                        adminToken={adminToken}
                        moduleKey="matching"
                        itemKey={makeExerciseAudioKey(subjectName.trim() || 'subj', exerciseNumber, `p${idx + 1}_r`)}
                        arabicText={row.rightText}
                        filePrefix={`match_${exerciseNumber}_p${idx + 1}_r`}
                      />
                    </div>

                    {/* Left side */}
                    <div className="space-y-2 bg-white p-2.5 rounded-lg border border-slate-200">
                      <span className="block text-[10px] font-bold text-slate-600">اليسار (المطابق)</span>
                      <input
                        type="text"
                        value={row.leftText}
                        onChange={(e) =>
                          setPairs((prev) =>
                            prev.map((r, i) => (i === idx ? { ...r, leftText: e.target.value } : r))
                          )
                        }
                        placeholder="النص / الكلمة (أو النص المخفي للصوت)"
                        className="w-full px-2 py-1.5 rounded border border-slate-200 text-xs"
                      />
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          dir="ltr"
                          value={row.leftImageUrl}
                          onChange={(e) =>
                            setPairs((prev) =>
                              prev.map((r, i) =>
                                i === idx ? { ...r, leftImageUrl: e.target.value } : r
                              )
                            )
                          }
                          placeholder="رابط الصورة (اختياري)"
                          className="flex-1 px-2 py-1 rounded border border-slate-200 text-[11px]"
                        />
                        {onUploadMedia && (
                          <label className="px-2 py-1 rounded bg-slate-50 border border-slate-200 text-slate-700 text-[10px] font-bold cursor-pointer shrink-0 inline-flex items-center gap-0.5 hover:bg-slate-100">
                            <Upload className="w-3 h-3" />
                            <span>{uploadingKey === `${idx}-left-img` ? '...' : 'صورة'}</span>
                            <input
                              type="file"
                              accept="image/*"
                              className="hidden"
                              onChange={(e) => {
                                const f = e.target.files?.[0];
                                e.target.value = '';
                                if (f) void handleUploadCardImage(idx, 'left', f);
                              }}
                            />
                          </label>
                        )}
                      </div>
                      <input
                        type="text"
                        dir="ltr"
                        value={row.leftAudioUrl}
                        onChange={(e) =>
                          setPairs((prev) =>
                            prev.map((r, i) =>
                              i === idx ? { ...r, leftAudioUrl: e.target.value } : r
                            )
                          )
                        }
                        placeholder="رابط الصوت (اختياري)"
                        className="w-full px-2 py-1 rounded border border-slate-200 text-[11px]"
                      />
                      <QuickAudioAction
                        adminToken={adminToken}
                        textToRead={row.leftText}
                        lang="ar"
                        audioUrl={row.leftAudioUrl}
                        filePrefix={`match_l_${idx + 1}`}
                        onAudioSaved={(url) =>
                          setPairs((prev) =>
                            prev.map((r, i) => (i === idx ? { ...r, leftAudioUrl: url } : r))
                          )
                        }
                        compact
                      />
                      <ExtraLangAudioDrawer
                        adminToken={adminToken}
                        moduleKey="matching"
                        itemKey={makeExerciseAudioKey(subjectName.trim() || 'subj', exerciseNumber, `p${idx + 1}_l`)}
                        arabicText={row.leftText}
                        filePrefix={`match_${exerciseNumber}_p${idx + 1}_l`}
                      />
                    </div>
                  </div>
                </div>
                );
              })}
            </div>

            <button
              type="submit"
              disabled={busy}
              className="w-full py-2.5 rounded-xl bg-sky-600 text-white text-sm font-bold hover:bg-sky-700 disabled:opacity-50 inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <Save className="w-4 h-4" />
              <span>{busy ? 'جارٍ الحفظ...' : 'حفظ التمرين في ورقة وصل'}</span>
            </button>
          </form>

          {/* Existing exercises list */}
          <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
            <h3 className="text-sm font-bold text-slate-900 border-b border-slate-100 pb-3">
              المواضيع والتمارين المحفوظة
            </h3>

            {subjects.length === 0 ? (
              <div className="p-8 text-center rounded-xl border border-dashed border-slate-300 text-xs text-slate-500">
                لا توجد تمارين مطابقة محفوظة بعد. أضف أول تمرين من النموذج المجاور (وتأكد من تحديث كود Apps Script).
              </div>
            ) : (
              <div className="space-y-4 max-h-[640px] overflow-y-auto">
                {subjects.map((subj) => (
                  <div key={subj.id} className="space-y-2">
                    <div className="text-xs font-extrabold text-sky-900 bg-sky-50 border border-sky-200 rounded-lg px-3 py-1.5">
                      {subj.subjectName} ({subj.exercises.length})
                    </div>
                    {subj.exercises.map((ex) => (
                      <div
                        key={ex.id}
                        className="p-3 rounded-xl border border-slate-200 bg-slate-50 space-y-2"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-slate-900">
                              تمرين #{ex.exerciseNumber} — {ex.pairs.length} أزواج
                            </div>
                            <div className="text-[11px] text-slate-500 truncate mt-0.5">
                              {getQuestionPlainText(ex.questionText)}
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
                              onClick={() => loadExerciseIntoForm(subj, ex)}
                              className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-sky-50 cursor-pointer"
                              aria-label="تعديل"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDelete(subj.subjectName, ex.exerciseNumber)}
                              className="p-1.5 rounded-lg border border-red-200 bg-white text-red-600 hover:bg-red-50 cursor-pointer"
                              aria-label="حذف"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                        <div className="flex flex-wrap gap-1">
                          {ex.pairs.slice(0, 4).map((p, i) => (
                            <span
                              key={i}
                              className="text-[10px] px-1.5 py-0.5 rounded bg-white border border-slate-200 text-slate-600"
                            >
                              {getCardAdminPreview(p.rightText)} ↔ {getCardAdminPreview(p.leftText)}
                            </span>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : subView === 'results' ? (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
          {history.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-500">
              لا توجد نتائج مطابقة مسجلة في ورقة answers 2 بعد.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-right">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="px-4 py-3 font-bold">المشترك</th>
                    <th className="px-4 py-3 font-bold">الموضوع</th>
                    <th className="px-4 py-3 font-bold">التمرين</th>
                    <th className="px-4 py-3 font-bold">النتيجة</th>
                    <th className="px-4 py-3 font-bold">النسبة</th>
                    <th className="px-4 py-3 font-bold">الإنجاز</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {history.map((row, idx) => (
                    <tr key={`${row.studentId}-${row.subjectName}-${row.exerciseNumber}-${idx}`}>
                      <td className="px-4 py-3 font-semibold text-slate-900">
                        {row.studentName} <span className="text-slate-400 font-mono">({row.studentId})</span>
                      </td>
                      <td className="px-4 py-3">{row.subjectName}</td>
                      <td className="px-4 py-3 font-mono">#{row.exerciseNumber}</td>
                      <td className="px-4 py-3 text-slate-700">{row.formulaString}</td>
                      <td className="px-4 py-3">
                        <span className="inline-flex items-center gap-1 font-bold text-emerald-700">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          {row.percentage}%
                        </span>
                      </td>
                      <td className="px-4 py-3 text-slate-500">{row.completionStatus}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        <ExerciseTranslationsPanel
          moduleKey="matching"
          adminToken={adminToken}
          dynamicItems={subjects.flatMap<ExerciseDynamicItem>((subj) => [
            {
              key: `subj_${subj.id || subj.subjectName}`,
              labelAr: 'عنوان الموضوع',
              group: subj.subjectName,
              ar: subj.subjectName,
            },
            ...subj.exercises
              .filter((ex) => ex.questionText?.trim())
              .map((ex) => ({
                key: `ex_${ex.id || `${subj.subjectName}_${ex.exerciseNumber}`}_q`,
                labelAr: `سؤال تمرين #${ex.exerciseNumber}`,
                group: subj.subjectName,
                ar: ex.questionText.trim(),
              })),
          ])}
        />
      )}
    </div>
  );
}
