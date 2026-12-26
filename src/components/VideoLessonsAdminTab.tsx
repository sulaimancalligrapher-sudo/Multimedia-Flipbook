import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Award,
  CheckCircle2,
  ClipboardList,
  ExternalLink,
  Eye,
  Film,
  Headphones,
  Languages,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
  Upload,
} from 'lucide-react';
import VideoLessonTranslationsPanel from './VideoLessonTranslationsPanel';
import QuickAudioAction from './QuickAudioAction';
import type {
  VideoCorrectionEntry,
  VideoLesson,
  VideoStudentSubmissionRow,
  VideoTimestampQuestion,
} from '../types/flipbook';
import {
  deleteVideoLessonAdmin,
  fetchVideoLessons,
  fetchVideoSubmissionsAdmin,
  saveVideoCorrectionAdmin,
  saveVideoLessonAdmin,
} from '../utils/videoClient';

interface VideoLessonsAdminTabProps {
  adminToken: string;
  onSessionExpired: (message?: string) => void;
  onNotice: (type: 'success' | 'error', text: string) => void;
  onLessonsUpdated: (lessons: VideoLesson[]) => void;
  onUploadMedia?: (file: File) => Promise<{ url: string | null; error?: string }>;
  onPreviewLesson?: (lesson: VideoLesson) => void;
}

function createEmptyLesson(): VideoLesson {
  return {
    id: `vid_${Date.now()}`,
    topic: '',
    title: '',
    instruction: '',
    videoUrl: '',
    explainSound: '',
    image: '',
    showResult: 'نعم',
    allowRecording: 'نعم',
    maxRecordingTime: 60,
    audioHomeworkMode: 'free',
    audioHomeworkPrompt: '',
    audioHomeworkTarget: '',
    allowUpload: 'نعم',
    uploadTitle: 'تصوير الواجب',
    retryCount: 2,
    startDate: '',
    endDate: '',
    expireAfterDays: '',
    questions: [],
    audioQuestions: [],
  };
}

function createEmptyQuestion(slotIndex: number, prefix: string): VideoTimestampQuestion {
  return {
    id: `${prefix}_${Date.now()}_${slotIndex}`,
    slotIndex,
    time: 5,
    question: '',
    image: '',
    audio: '',
    options: ['', '', '', ''],
    correctAnswer: '',
  };
}

export default function VideoLessonsAdminTab({
  adminToken,
  onSessionExpired,
  onNotice,
  onLessonsUpdated,
  onUploadMedia,
  onPreviewLesson,
}: VideoLessonsAdminTabProps) {
  const [subTab, setSubTab] = useState<'lessons' | 'submissions' | 'translations'>('lessons');
  const [lessons, setLessons] = useState<VideoLesson[]>([]);
  const [submissions, setSubmissions] = useState<VideoStudentSubmissionRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploadingField, setUploadingField] = useState<string | null>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<VideoLesson>(createEmptyLesson);
  const [editingCorrection, setEditingCorrection] = useState<VideoCorrectionEntry | null>(null);

  const onNoticeRef = useRef(onNotice);
  const onLessonsUpdatedRef = useRef(onLessonsUpdated);
  const onSessionExpiredRef = useRef(onSessionExpired);

  useEffect(() => {
    onNoticeRef.current = onNotice;
    onLessonsUpdatedRef.current = onLessonsUpdated;
    onSessionExpiredRef.current = onSessionExpired;
  }, [onNotice, onLessonsUpdated, onSessionExpired]);

  const loadLessons = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchVideoLessons();
      if (!res.success && res.error) {
        onNoticeRef.current('error', res.error);
      }
      setLessons(res.lessons);
      onLessonsUpdatedRef.current(res.lessons);
    } finally {
      setLoading(false);
    }
  }, []);

  const loadSubmissions = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchVideoSubmissionsAdmin(adminToken);
      if (res.reauthRequired) {
        onSessionExpiredRef.current(res.error);
        return;
      }
      if (!res.success) {
        onNoticeRef.current('error', res.error || 'تعذر جلب إجابات الطلاب.');
        return;
      }
      setSubmissions(res.submissions);
    } finally {
      setLoading(false);
    }
  }, [adminToken]);

  useEffect(() => {
    void loadLessons();
  }, [loadLessons]);

  useEffect(() => {
    if (subTab === 'submissions') {
      void loadSubmissions();
    }
  }, [subTab, loadSubmissions]);

  const handleSaveLesson = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.id.trim() || !draft.title.trim()) {
      onNotice('error', 'يرجى إدخال معرّف وعنوان درس الفيديو.');
      return;
    }
    setSaving(true);
    try {
      const cleaned: VideoLesson = {
        ...draft,
        questions: draft.questions
          .filter((q) => q.question.trim())
          .map((q, idx) => ({
            ...q,
            slotIndex: idx,
            time: Math.max(0, Number(q.time) || 0),
            options: q.options.map((o) => o.trim()).filter(Boolean),
          }))
          .sort((a, b) => a.time - b.time),
        audioQuestions: draft.audioQuestions
          .filter((q) => q.question.trim())
          .map((q, idx) => ({
            ...q,
            slotIndex: idx,
            time: Math.max(0, Number(q.time) || 0),
            options: q.options.map((o) => o.trim()).filter(Boolean),
          }))
          .sort((a, b) => a.time - b.time),
      };

      const res = await saveVideoLessonAdmin(adminToken, cleaned);
      if (res.reauthRequired) {
        onSessionExpired(res.error);
        return;
      }
      if (!res.success) {
        onNotice('error', res.error || 'تعذر حفظ درس الفيديو.');
        return;
      }
      setLessons(res.lessons);
      onLessonsUpdated(res.lessons);
      onNotice('success', editingId ? 'تم تحديث درس الفيديو وأسئلته.' : 'تمت إضافة درس الفيديو إلى ورقة فيديو_الأسئلة.');
      setEditingId(null);
      setDraft(createEmptyLesson());
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteLesson = async (lesson: VideoLesson) => {
    setSaving(true);
    try {
      const res = await deleteVideoLessonAdmin(adminToken, lesson.id);
      if (res.reauthRequired) {
        onSessionExpired(res.error);
        return;
      }
      if (!res.success) {
        onNotice('error', res.error || 'تعذر حذف الدرس.');
        return;
      }
      setLessons(res.lessons);
      onLessonsUpdated(res.lessons);
      if (editingId === lesson.id) {
        setEditingId(null);
        setDraft(createEmptyLesson());
      }
      onNotice('success', `تم حذف الدرس «${lesson.title}».`);
    } finally {
      setSaving(false);
    }
  };

  const handleUploadAsset = async (
    file: File,
    fieldKey: string,
    onUrl: (url: string) => void
  ) => {
    if (!onUploadMedia) return;
    setUploadingField(fieldKey);
    try {
      const res = await onUploadMedia(file);
      if (res.url) {
        onUrl(res.url);
        onNotice('success', 'تم رفع الملف إلى Google Drive.');
      } else {
        onNotice('error', res.error || 'تعذر رفع الملف.');
      }
    } finally {
      setUploadingField(null);
    }
  };

  const updateQuestionList = (
    listKey: 'questions' | 'audioQuestions',
    idx: number,
    patch: Partial<VideoTimestampQuestion>
  ) => {
    setDraft((prev) => ({
      ...prev,
      [listKey]: prev[listKey].map((q, i) => (i === idx ? { ...q, ...patch } : q)),
    }));
  };

  const updateQuestionOption = (
    listKey: 'questions' | 'audioQuestions',
    qIdx: number,
    optIdx: number,
    val: string
  ) => {
    setDraft((prev) => ({
      ...prev,
      [listKey]: prev[listKey].map((q, i) => {
        if (i !== qIdx) return q;
        const nextOpts = [...q.options];
        nextOpts[optIdx] = val;
        return { ...q, options: nextOpts };
      }),
    }));
  };

  const handleSaveCorrection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCorrection) return;
    setSaving(true);
    try {
      const res = await saveVideoCorrectionAdmin(adminToken, editingCorrection);
      if (res.reauthRequired) {
        onSessionExpired(res.error);
        return;
      }
      if (!res.success) {
        onNotice('error', res.error || 'تعذر حفظ التصحيح.');
        return;
      }
      onNotice('success', 'تم حفظ تصحيح المعلم في ورقة فيديو_التصحيح.');
      setEditingCorrection(null);
      await loadSubmissions();
    } finally {
      setSaving(false);
    }
  };

  const renderQuestionBuilder = (
    listKey: 'questions' | 'audioQuestions',
    heading: string,
    icon: React.ReactNode
  ) => (
    <div className="space-y-3 pt-3 border-t border-slate-100">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
          {icon}
          <span>
            {heading} ({draft[listKey].length})
          </span>
        </h3>
        <button
          type="button"
          onClick={() =>
            setDraft((prev) => ({
              ...prev,
              [listKey]: [
                ...prev[listKey],
                createEmptyQuestion(prev[listKey].length, listKey === 'questions' ? 'vq' : 'aq'),
              ],
            }))
          }
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-sky-50 text-sky-700 hover:bg-sky-100 text-xs font-semibold cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>إضافة سؤال</span>
        </button>
      </div>

      {draft[listKey].map((q, qIdx) => (
        <div
          key={q.id}
          className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-slate-700">سؤال {qIdx + 1}</span>
              <label className="inline-flex items-center gap-1 text-[11px] text-slate-600">
                <span>عند الثانية:</span>
                <input
                  type="number"
                  min={0}
                  value={q.time}
                  onChange={(e) =>
                    updateQuestionList(listKey, qIdx, { time: Number(e.target.value) || 0 })
                  }
                  className="w-16 px-2 py-1 rounded border border-slate-200 bg-white text-xs font-mono text-center"
                />
              </label>
            </div>
            <button
              type="button"
              onClick={() =>
                setDraft((prev) => ({
                  ...prev,
                  [listKey]: prev[listKey].filter((_, i) => i !== qIdx),
                }))
              }
              className="p-1.5 rounded-lg text-red-600 hover:bg-red-50 cursor-pointer"
              title="حذف السؤال"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>

          <input
            type="text"
            value={q.question}
            onChange={(e) => updateQuestionList(listKey, qIdx, { question: e.target.value })}
            placeholder="نص السؤال..."
            className="w-full px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs focus:outline-none focus:border-sky-600"
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {[0, 1, 2, 3].map((optIdx) => (
              <input
                key={optIdx}
                type="text"
                value={q.options[optIdx] || ''}
                onChange={(e) => updateQuestionOption(listKey, qIdx, optIdx, e.target.value)}
                placeholder={`خيار ${optIdx + 1}`}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs"
              />
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <select
              value={q.correctAnswer}
              onChange={(e) => updateQuestionList(listKey, qIdx, { correctAnswer: e.target.value })}
              className="px-2.5 py-1.5 rounded-lg border border-emerald-200 bg-white text-xs"
            >
              <option value="">— الإجابة الصحيحة —</option>
              {q.options
                .map((o) => o.trim())
                .filter(Boolean)
                .map((opt, idx) => (
                  <option key={idx} value={opt}>
                    {opt}
                  </option>
                ))}
            </select>
            <input
              type="text"
              dir="ltr"
              value={q.image || ''}
              onChange={(e) => updateQuestionList(listKey, qIdx, { image: e.target.value })}
              placeholder="رابط صورة للسؤال (اختياري)"
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs"
            />
            <input
              type="text"
              dir="ltr"
              value={q.audio || ''}
              onChange={(e) => updateQuestionList(listKey, qIdx, { audio: e.target.value })}
              placeholder="رابط صوت للسؤال (اختياري)"
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs"
            />
          </div>
        </div>
      ))}
    </div>
  );

  return (
    <div className="space-y-5">
      {/* Sub-tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-xl bg-white border border-slate-200 p-1 gap-1">
          <button
            type="button"
            onClick={() => setSubTab('lessons')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold cursor-pointer ${
              subTab === 'lessons'
                ? 'bg-slate-900 text-white'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <Film className="w-3.5 h-3.5" />
            <span>دروس الفيديو والأسئلة ({lessons.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('submissions')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold cursor-pointer ${
              subTab === 'submissions'
                ? 'bg-slate-900 text-white'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <ClipboardList className="w-3.5 h-3.5" />
            <span>إجابات وتصحيح الطلاب</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('translations')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold cursor-pointer ${
              subTab === 'translations'
                ? 'bg-indigo-600 text-white'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <Languages className="w-3.5 h-3.5" />
            <span>الترجمة والدبلجة</span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => void (subTab === 'submissions' ? loadSubmissions() : loadLessons())}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>تحديث</span>
        </button>
      </div>

      {subTab === 'lessons' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Lesson Editor Form */}
          <form
            onSubmit={handleSaveLesson}
            className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-5 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="text-base font-bold text-slate-900">
                {editingId ? 'تعديل درس الفيديو التفاعلي' : 'إضافة درس فيديو تفاعلي جديد'}
              </h2>
              {editingId && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingId(null);
                    setDraft(createEmptyLesson());
                  }}
                  className="text-xs font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
                >
                  درس جديد
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">معرّف الدرس (id)</label>
                <input
                  type="text"
                  dir="ltr"
                  required
                  disabled={Boolean(editingId)}
                  value={draft.id}
                  onChange={(e) => setDraft((p) => ({ ...p, id: e.target.value }))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs font-mono disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">الموضوع</label>
                <input
                  type="text"
                  value={draft.topic}
                  onChange={(e) => setDraft((p) => ({ ...p, topic: e.target.value }))}
                  placeholder="مثال: مخارج الحروف الأساسية"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs focus:outline-none focus:border-sky-600"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">عنوان الدرس</label>
              <input
                type="text"
                required
                value={draft.title}
                onChange={(e) => setDraft((p) => ({ ...p, title: e.target.value }))}
                placeholder="مثال: الدرس التفاعلي 1: مخارج الحروف والمدود"
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:border-sky-600"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">رابط الفيديو (YouTube أو Google Drive أو MP4)</label>
              <input
                type="text"
                dir="ltr"
                value={draft.videoUrl}
                onChange={(e) => setDraft((p) => ({ ...p, videoUrl: e.target.value }))}
                placeholder="https://www.youtube.com/watch?v=..."
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs focus:outline-none focus:border-sky-600"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">التعليمات / الشرح</label>
              <textarea
                rows={2}
                value={draft.instruction || ''}
                onChange={(e) => setDraft((p) => ({ ...p, instruction: e.target.value }))}
                placeholder="شاهد الفيديو بتركيز وسيظهر لك السؤال تلقائياً عند الثانية المحددة..."
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs focus:outline-none focus:border-sky-600"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-semibold text-slate-700">الصورة المساعدة (اختياري)</label>
                  {onUploadMedia && (
                    <label className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 cursor-pointer">
                      <Upload className="w-3 h-3" />
                      <span>{uploadingField === 'image' ? 'جارٍ الرفع...' : 'رفع'}</span>
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          e.target.value = '';
                          if (f) void handleUploadAsset(f, 'image', (url) => setDraft((p) => ({ ...p, image: url })));
                        }}
                      />
                    </label>
                  )}
                </div>
                <input
                  type="text"
                  dir="ltr"
                  value={draft.image || ''}
                  onChange={(e) => setDraft((p) => ({ ...p, image: e.target.value }))}
                  placeholder="https://..."
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-semibold text-slate-700">الصوت التوضيحي (اختياري)</label>
                  {onUploadMedia && (
                    <label className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 cursor-pointer">
                      <Upload className="w-3 h-3" />
                      <span>{uploadingField === 'audio' ? 'جارٍ الرفع...' : 'رفع'}</span>
                      <input
                        type="file"
                        accept="audio/*"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          e.target.value = '';
                          if (f) void handleUploadAsset(f, 'audio', (url) => setDraft((p) => ({ ...p, explainSound: url })));
                        }}
                      />
                    </label>
                  )}
                </div>
                <input
                  type="text"
                  dir="ltr"
                  value={draft.explainSound || ''}
                  onChange={(e) => setDraft((p) => ({ ...p, explainSound: e.target.value }))}
                  placeholder="https://..."
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs"
                />
                <div className="pt-1.5">
                  <QuickAudioAction
                    adminToken={adminToken}
                    textToRead={draft.instruction || draft.title || ''}
                    lang="ar"
                    audioUrl={draft.explainSound || ''}
                    filePrefix={`vid_${draft.id}_explain_ar`}
                    onAudioSaved={(url) => setDraft((p) => ({ ...p, explainSound: url }))}
                    compact
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-slate-100">
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">إظهار النتيجة</label>
                <select
                  value={draft.showResult}
                  onChange={(e) => setDraft((p) => ({ ...p, showResult: e.target.value as 'نعم' | 'لا' }))}
                  className="w-full px-2 py-1.5 rounded-lg border border-slate-200 text-xs bg-white"
                >
                  <option value="نعم">نعم</option>
                  <option value="لا">لا</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">تسجيل صوتي</label>
                <select
                  value={draft.allowRecording}
                  onChange={(e) => setDraft((p) => ({ ...p, allowRecording: e.target.value as 'نعم' | 'لا' }))}
                  className="w-full px-2 py-1.5 rounded-lg border border-slate-200 text-xs bg-white"
                >
                  <option value="نعم">نعم</option>
                  <option value="لا">لا</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">رفع صورة واجب</label>
                <select
                  value={draft.allowUpload}
                  onChange={(e) => setDraft((p) => ({ ...p, allowUpload: e.target.value as 'نعم' | 'لا' }))}
                  className="w-full px-2 py-1.5 rounded-lg border border-slate-200 text-xs bg-white"
                >
                  <option value="نعم">نعم</option>
                  <option value="لا">لا</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">المحاولات</label>
                <input
                  type="number"
                  min={0}
                  max={20}
                  value={draft.retryCount}
                  onChange={(e) => setDraft((p) => ({ ...p, retryCount: Number(e.target.value) || 0 }))}
                  className="w-full px-2 py-1.5 rounded-lg border border-slate-200 text-xs font-mono text-center"
                />
              </div>
            </div>

            {draft.allowUpload === 'نعم' && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">عنوان واجب الصورة</label>
                <input
                  type="text"
                  value={draft.uploadTitle || ''}
                  onChange={(e) => setDraft((p) => ({ ...p, uploadTitle: e.target.value }))}
                  placeholder="مثال: تصوير واجب كتابة الحروف"
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-200 text-xs"
                />
              </div>
            )}

            {draft.allowRecording === 'نعم' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">توجيه الواجب الصوتي</label>
                  <input
                    type="text"
                    value={draft.audioHomeworkPrompt || ''}
                    onChange={(e) => setDraft((p) => ({ ...p, audioHomeworkPrompt: e.target.value }))}
                    placeholder="اقرأ الحروف بصوت واضح..."
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-200 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">أقصى مدة للتسجيل (ثانية)</label>
                  <input
                    type="number"
                    min={10}
                    max={600}
                    value={draft.maxRecordingTime}
                    onChange={(e) =>
                      setDraft((p) => ({ ...p, maxRecordingTime: Math.max(10, Number(e.target.value) || 60) }))
                    }
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-mono"
                  />
                </div>
              </div>
            )}

            {renderQuestionBuilder('questions', 'أسئلة الفيديو الموقّتة', <Film className="w-3.5 h-3.5 text-sky-600" />)}
            {renderQuestionBuilder('audioQuestions', 'أسئلة الصوت التوضيحي الموقّتة', <Headphones className="w-3.5 h-3.5 text-emerald-600" />)}

            <button
              type="submit"
              disabled={saving}
              className="w-full py-2.5 rounded-xl bg-sky-600 text-white text-sm font-semibold hover:bg-sky-700 disabled:opacity-50 cursor-pointer inline-flex items-center justify-center gap-2"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>{saving ? 'جارٍ الحفظ...' : editingId ? 'تحديث درس الفيديو' : 'حفظ درس الفيديو'}</span>
            </button>
          </form>

          {/* Saved Lessons List */}
          <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
            <h2 className="text-base font-bold text-slate-900">
              دروس الفيديو المحفوظة ({lessons.length})
            </h2>
            {lessons.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-xl bg-slate-50">
                لا توجد دروس فيديو بعد. أضف أول درس من النموذج المجاور.
              </div>
            ) : (
              <div className="space-y-2.5">
                {lessons.map((l) => (
                  <div
                    key={l.id}
                    className={`p-3.5 rounded-xl border space-y-1.5 ${
                      editingId === l.id
                        ? 'border-sky-500 bg-sky-50/40'
                        : 'border-slate-200 bg-slate-50'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        {l.topic && <div className="text-[11px] font-semibold text-sky-700">{l.topic}</div>}
                        <div className="text-sm font-bold text-slate-900 truncate">{l.title}</div>
                        <div className="text-[11px] text-slate-500 font-mono mt-0.5">
                          {l.id} · {l.questions.length} سؤال فيديو · {l.audioQuestions.length} سؤال صوت
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {onPreviewLesson && (
                          <button
                            type="button"
                            onClick={() => onPreviewLesson(l)}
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
                            setEditingId(l.id);
                            setDraft({
                              ...l,
                              questions: l.questions.map((q) => ({ ...q, options: [...(q.options || [])] })),
                              audioQuestions: l.audioQuestions.map((q) => ({ ...q, options: [...(q.options || [])] })),
                            });
                          }}
                          className="p-1.5 rounded-lg text-slate-600 hover:bg-white hover:text-sky-700 cursor-pointer"
                          title="تعديل"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => void handleDeleteLesson(l)}
                          className="p-1.5 rounded-lg text-red-600 hover:bg-red-50 cursor-pointer"
                          title="حذف"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : subTab === 'submissions' ? (
        /* Student Submissions & Teacher Corrections */
        <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
          <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <Award className="w-5 h-5 text-amber-500" />
            <span>إجابات وتصحيح واجبات الفيديو</span>
          </h2>

          {editingCorrection && (
            <form
              onSubmit={handleSaveCorrection}
              className="p-4 rounded-xl bg-amber-50 border border-amber-200 space-y-3"
            >
              <div className="flex items-center justify-between">
                <div className="text-sm font-bold text-slate-900">
                  تصحيح: {editingCorrection.studentName} — {editingCorrection.lessonTitle}
                </div>
                <button
                  type="button"
                  onClick={() => setEditingCorrection(null)}
                  className="text-xs text-slate-600 hover:text-slate-900 cursor-pointer"
                >
                  إلغاء
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-2 p-3 rounded-lg bg-white border border-amber-100">
                  <div className="text-xs font-bold text-slate-800">تصحيح الصورة</div>
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      value={editingCorrection.imageStatus}
                      onChange={(e) =>
                        setEditingCorrection((p) => (p ? { ...p, imageStatus: e.target.value } : p))
                      }
                      className="px-2 py-1.5 rounded border border-slate-200 text-xs bg-white"
                    >
                      <option value="">— الحالة —</option>
                      <option value="ممتاز">ممتاز</option>
                      <option value="جيد جداً">جيد جداً</option>
                      <option value="يحتاج إعادة">يحتاج إعادة</option>
                    </select>
                    <input
                      type="text"
                      value={editingCorrection.imageScore}
                      onChange={(e) =>
                        setEditingCorrection((p) => (p ? { ...p, imageScore: e.target.value } : p))
                      }
                      placeholder="الدرجة (مثال: 9/10)"
                      className="px-2 py-1.5 rounded border border-slate-200 text-xs"
                    />
                  </div>
                  <input
                    type="text"
                    dir="ltr"
                    value={editingCorrection.correctedImage}
                    onChange={(e) =>
                      setEditingCorrection((p) => (p ? { ...p, correctedImage: e.target.value } : p))
                    }
                    placeholder="رابط الصورة المصححة (اختياري)"
                    className="w-full px-2 py-1.5 rounded border border-slate-200 text-xs"
                  />
                  <textarea
                    rows={2}
                    value={editingCorrection.imageNotes || ''}
                    onChange={(e) =>
                      setEditingCorrection((p) => (p ? { ...p, imageNotes: e.target.value } : p))
                    }
                    placeholder="ملاحظات المعلم على الصورة..."
                    className="w-full px-2 py-1.5 rounded border border-slate-200 text-xs"
                  />
                </div>

                <div className="space-y-2 p-3 rounded-lg bg-white border border-amber-100">
                  <div className="text-xs font-bold text-slate-800">تصحيح التسجيل الصوتي</div>
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      value={editingCorrection.audioStatus}
                      onChange={(e) =>
                        setEditingCorrection((p) => (p ? { ...p, audioStatus: e.target.value } : p))
                      }
                      className="px-2 py-1.5 rounded border border-slate-200 text-xs bg-white"
                    >
                      <option value="">— الحالة —</option>
                      <option value="ممتاز">ممتاز</option>
                      <option value="جيد جداً">جيد جداً</option>
                      <option value="يحتاج إعادة">يحتاج إعادة</option>
                    </select>
                    <input
                      type="text"
                      value={editingCorrection.audioScore}
                      onChange={(e) =>
                        setEditingCorrection((p) => (p ? { ...p, audioScore: e.target.value } : p))
                      }
                      placeholder="الدرجة (مثال: 9/10)"
                      className="px-2 py-1.5 rounded border border-slate-200 text-xs"
                    />
                  </div>
                  <textarea
                    rows={3}
                    value={editingCorrection.audioNotes || ''}
                    onChange={(e) =>
                      setEditingCorrection((p) => (p ? { ...p, audioNotes: e.target.value } : p))
                    }
                    placeholder="ملاحظات المعلم على الصوت..."
                    className="w-full px-2 py-1.5 rounded border border-slate-200 text-xs"
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 rounded-xl bg-amber-600 text-white text-xs font-bold hover:bg-amber-700 cursor-pointer disabled:opacity-50"
              >
                {saving ? 'جارٍ الحفظ...' : 'حفظ التصحيح'}
              </button>
            </form>
          )}

          {submissions.length === 0 ? (
            <div className="py-12 text-center text-sm text-slate-500 border border-dashed border-slate-200 rounded-xl bg-slate-50">
              لا توجد إجابات مرسلة من الطلاب بعد.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-right text-xs border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-2.5 px-2 font-semibold">الطالب</th>
                    <th className="py-2.5 px-2 font-semibold">الدرس</th>
                    <th className="py-2.5 px-2 font-semibold">الحالة / الدرجة</th>
                    <th className="py-2.5 px-2 font-semibold">الواجبات</th>
                    <th className="py-2.5 px-2 font-semibold text-left">تصحيح</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {submissions.map((sub, i) => (
                    <tr key={`${sub.studentId}-${sub.lessonId}-${i}`} className="hover:bg-slate-50">
                      <td className="py-2.5 px-2">
                        <div className="font-semibold text-slate-900">{sub.studentName}</div>
                        <div className="font-mono text-[11px] text-slate-400">{sub.studentId}</div>
                      </td>
                      <td className="py-2.5 px-2 font-medium text-slate-800">{sub.title || sub.lessonId}</td>
                      <td className="py-2.5 px-2 font-mono">
                        {sub.completed || 'جاري'} · {sub.videoScore}%
                      </td>
                      <td className="py-2.5 px-2">
                        <div className="flex flex-wrap gap-2">
                          {sub.imageLink && (
                            <a
                              href={sub.imageLink}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-sky-700 underline"
                            >
                              <span>صورة</span>
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          )}
                          {sub.recordingLink && (
                            <a
                              href={sub.recordingLink}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-emerald-700 underline"
                            >
                              <span>صوت</span>
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          )}
                          {!sub.imageLink && !sub.recordingLink && <span className="text-slate-400">—</span>}
                        </div>
                      </td>
                      <td className="py-2.5 px-2 text-left">
                        <button
                          type="button"
                          onClick={() =>
                            setEditingCorrection(
                              sub.correction || {
                                lessonTitle: sub.title || sub.lessonId,
                                studentName: sub.studentName,
                                studentId: sub.studentId,
                                imageStatus: '',
                                imageScore: '',
                                correctedImage: '',
                                additionalImages: [],
                                imageNotes: '',
                                audioStatus: '',
                                audioScore: '',
                                teacherAudios: [],
                                teacherVideos: [],
                                audioNotes: '',
                              }
                            )
                          }
                          className="px-3 py-1 rounded-lg bg-amber-50 text-amber-800 border border-amber-200 font-semibold hover:bg-amber-100 cursor-pointer"
                        >
                          {sub.correction ? 'تعديل التصحيح' : 'إضافة تصحيح'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : null}
      {subTab === 'translations' && (
        <VideoLessonTranslationsPanel
          adminToken={adminToken}
          lessons={lessons}
          onUploadMedia={onUploadMedia}
          onNotice={onNotice}
          onSaveLesson={async (updated) => {
            const res = await saveVideoLessonAdmin(adminToken, updated);
            if (res.reauthRequired) {
              onSessionExpired(res.error);
              return false;
            }
            if (!res.success) {
              onNotice('error', res.error || 'تعذر حفظ الترجمة.');
              return false;
            }
            setLessons(res.lessons);
            onLessonsUpdated(res.lessons);
            return true;
          }}
        />
      )}
    </div>
  );
}
