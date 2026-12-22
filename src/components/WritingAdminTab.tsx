import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Crown,
  ExternalLink,
  Eye,
  LayoutGrid,
  PenTool,
  Pencil,
  Plus,
  RefreshCw,
  Save,
  Search,
  Settings2,
  Sliders,
  Sparkles,
  Table2,
  Trash2,
  Upload,
  Volume2,
  X,
} from 'lucide-react';
import type {
  ARRewardTier,
  WritingBoardStyle,
  WritingDifficultyLevel,
  WritingHistoryItem,
  WritingLesson,
  WritingLessonStep,
  WritingLessonSubject,
} from '../types/flipbook';
import {
  DEFAULT_WRITING_CATEGORIES,
  deleteWritingLessonAdmin,
  fetchWritingARRewards,
  fetchWritingCategories,
  fetchWritingHistory,
  fetchWritingSubjects,
  loadWritingBoardPrefs,
  manageWritingSubjectAdmin,
  parseWritingStepsSafe,
  saveWritingARRewardsAdmin,
  saveWritingBoardPrefs,
  saveWritingCategoriesAdmin,
  saveWritingLessonAdmin,
  type WritingBoardPreferences,
} from '../utils/writingClient';
import {
  AR_INTRO_ID,
  AR_REWARD_PRESETS,
  formatDirectImageUrl,
  getDefaultARIntroReward,
  getDefaultARRewards,
  getStoredARIntroReward,
  getStoredARRewards,
  saveStoredARIntroReward,
  saveStoredARRewards,
  splitARRewardsPayload,
} from '../arWriting/arRewardsService';
import { StepMakerModal } from '../arWriting/StepMakerModal';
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

type AdminInnerTab = 'lessons' | 'table' | 'board' | 'ar_rewards';

export default function WritingAdminTab({
  adminToken,
  subjects,
  onSubjectsUpdated,
  onUploadMedia,
  onPreviewLesson,
}: WritingAdminTabProps) {
  const [innerTab, setInnerTab] = useState<AdminInnerTab>('lessons');

  // Shared subjects / categories / history
  const [selectedSubject, setSelectedSubject] = useState(subjects[0]?.subjectName || '');
  const [searchQuery, setSearchQuery] = useState('');
  const [categories, setCategories] = useState<string[]>(DEFAULT_WRITING_CATEGORIES);
  const [history, setHistory] = useState<WritingHistoryItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Manage modals
  const [showSubjectModal, setShowSubjectModal] = useState(false);
  const [newSubjectInput, setNewSubjectInput] = useState('');
  const [renameDraft, setRenameDraft] = useState<{ old: string; val: string } | null>(null);
  const [showCategoryModal, setShowCategoryModal] = useState(false);
  const [newCategoryInput, setNewCategoryInput] = useState('');

  // Lesson editor state
  const [editingLessonNum, setEditingLessonNum] = useState<number | null>(null);
  const [lessonNumber, setLessonNumber] = useState<number>(1);
  const [category, setCategory] = useState<string>(DEFAULT_WRITING_CATEGORIES[0]);
  const [title, setTitle] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [autoReadText, setAutoReadText] = useState('');
  const [repeatCount, setRepeatCount] = useState(1);
  const [difficultyLevel, setDifficultyLevel] = useState<WritingDifficultyLevel>('easy');
  const [hideDots, setHideDots] = useState(false);
  const [hideImage, setHideImage] = useState(false);
  const [steps, setSteps] = useState<WritingLessonStep[]>([]);
  const [strokeStepsNote, setStrokeStepsNote] = useState('');
  const [retryMode, setRetryMode] = useState<RetryPolicyMode>('unlimited');
  const [maxRetriesNum, setMaxRetriesNum] = useState(DEFAULT_MAX_RETRIES);
  const [saving, setSaving] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);

  // Modals
  const [stepMakerOpen, setStepMakerOpen] = useState(false);
  const [previewLesson, setPreviewLesson] = useState<{
    subject: WritingLessonSubject;
    lesson: WritingLesson;
  } | null>(null);

  // Board Preferences
  const [boardPrefs, setBoardPrefs] = useState<WritingBoardPreferences>(() =>
    loadWritingBoardPrefs()
  );

  // AR Rewards Studio state
  const [introReward, setIntroReward] = useState<ARRewardTier>(() => getStoredARIntroReward());
  const [rewardTiers, setRewardTiers] = useState<ARRewardTier[]>(() => getStoredARRewards());
  const [syncingRewards, setSyncingRewards] = useState(false);
  const [uploadingRewardId, setUploadingRewardId] = useState<string | null>(null);

  useEffect(() => {
    if (!selectedSubject && subjects.length > 0) {
      setSelectedSubject(subjects[0].subjectName);
    }
  }, [selectedSubject, subjects]);

  const currentSubjectObj = useMemo(
    () => subjects.find((s) => s.subjectName === selectedSubject) || null,
    [selectedSubject, subjects]
  );

  const resetFormForNextLesson = useCallback(
    (subjObj: WritingLessonSubject | null) => {
      const maxNum = (subjObj?.lessons || []).reduce(
        (m, l) => Math.max(m, Number(l.lessonNumber) || 0),
        0
      );
      setEditingLessonNum(null);
      setLessonNumber(maxNum + 1);
      setCategory(categories[0] || DEFAULT_WRITING_CATEGORIES[0]);
      setTitle('');
      setImageUrl('');
      setAutoReadText('');
      setRepeatCount(1);
      setDifficultyLevel('easy');
      setHideDots(false);
      setHideImage(false);
      setSteps([]);
      setStrokeStepsNote('');
      setRetryMode('unlimited');
      setMaxRetriesNum(DEFAULT_MAX_RETRIES);
    },
    [categories]
  );

  const refreshAll = useCallback(async () => {
    setLoading(true);
    try {
      const [subjRes, catRes, histRes] = await Promise.all([
        fetchWritingSubjects(),
        fetchWritingCategories(),
        fetchWritingHistory(adminToken),
      ]);
      if (subjRes.success) onSubjectsUpdated(subjRes.subjects);
      setCategories(catRes);
      if (histRes.success) setHistory(histRes.history);
    } finally {
      setLoading(false);
    }
  }, [adminToken, onSubjectsUpdated]);

  const loadARRewardsFromSheet = useCallback(async (showToast = false) => {
    setSyncingRewards(true);
    try {
      const res = await fetchWritingARRewards();
      if (res.success && res.rewards.length > 0) {
        const { intro, tiers } = splitARRewardsPayload(res.rewards);
        setRewardTiers(tiers);
        saveStoredARRewards(tiers);
        if (intro) {
          setIntroReward(intro);
          saveStoredARIntroReward(intro);
        }
        if (showToast) {
          setNotice({ type: 'ok', text: 'تم جلب مكافآت الواقع المعزز من ورقة AR Rewards بنجاح.' });
        }
      } else if (showToast) {
        setNotice({
          type: 'ok',
          text: 'ورقة AR Rewards فارغة حالياً — تم عرض القوالب الافتراضية الجاهزة.',
        });
      }
    } catch {
      if (showToast) setNotice({ type: 'err', text: 'تعذر جلب مكافآت الواقع المعزز.' });
    } finally {
      setSyncingRewards(false);
    }
  }, []);

  useEffect(() => {
    void refreshAll();
    void loadARRewardsFromSheet(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleEditLesson = (lesson: WritingLesson) => {
    setEditingLessonNum(lesson.lessonNumber);
    setLessonNumber(lesson.lessonNumber);
    setCategory(lesson.category || categories[0] || 'حرف');
    setTitle(lesson.title || '');
    setImageUrl(lesson.imageUrl || '');
    setAutoReadText(lesson.autoReadText || '');
    setRepeatCount(Math.max(1, Number(lesson.repeatCount) || 1));
    setDifficultyLevel(lesson.difficultyLevel || 'easy');
    setHideDots(Boolean(lesson.hideDots));
    setHideImage(Boolean(lesson.hideImage));
    const parsedSteps =
      lesson.steps && lesson.steps.length > 0
        ? lesson.steps
        : parseWritingStepsSafe(lesson.strokeSteps);
    setSteps(parsedSteps);
    setStrokeStepsNote(parsedSteps.length > 0 ? '' : lesson.strokeSteps || '');
    setRetryMode(getRetryPolicyMode(lesson));
    setMaxRetriesNum(
      typeof lesson.maxRetries === 'number' && lesson.maxRetries > 0
        ? lesson.maxRetries
        : DEFAULT_MAX_RETRIES
    );
    setInnerTab('lessons');
    setNotice(null);
  };

  const handleSaveLesson = async () => {
    const cleanSubject = selectedSubject.trim();
    if (!cleanSubject) {
      setNotice({ type: 'err', text: 'يرجى اختيار أو إضافة موضوع درس أولاً.' });
      return;
    }
    if (!title.trim()) {
      setNotice({ type: 'err', text: 'يرجى كتابة عنوان الصورة / الحرف.' });
      return;
    }

    const computedMaxRetries =
      retryMode === 'disabled' ? 0 : retryMode === 'unlimited' ? -1 : Math.max(1, maxRetriesNum);
    const serializedSteps =
      steps.length > 0 ? JSON.stringify(steps) : strokeStepsNote.trim();

    const payload: WritingLesson = {
      id: `w_${lessonNumber}`,
      lessonNumber: editingLessonNum ?? lessonNumber,
      category: category.trim() || 'حرف',
      title: title.trim(),
      imageUrl: imageUrl.trim(),
      autoReadText: autoReadText.trim() || title.trim(),
      repeatCount: Math.max(1, Number(repeatCount) || 1),
      difficultyLevel,
      hideDots,
      hideImage,
      strokeSteps: serializedSteps,
      steps,
      allowRetry: retryMode !== 'disabled',
      maxRetries: computedMaxRetries,
    };

    setSaving(true);
    setNotice(null);
    try {
      const res = await saveWritingLessonAdmin(adminToken, cleanSubject, payload);
      if (!res.success) {
        setNotice({ type: 'err', text: res.error || 'تعذر حفظ الدرس.' });
        return;
      }
      if (res.subjects) {
        onSubjectsUpdated(res.subjects);
        const updated = res.subjects.find((s) => s.subjectName === cleanSubject) || null;
        resetFormForNextLesson(updated);
      }
      setNotice({ type: 'ok', text: `تم حفظ الدرس «${payload.title}» في ورقة ArabicLessons.` });
    } catch {
      setNotice({ type: 'err', text: 'تعذر الاتصال بالخادم.' });
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteLesson = async (subjName: string, num: number) => {
    setNotice(null);
    const res = await deleteWritingLessonAdmin(adminToken, subjName, num);
    if (!res.success) {
      setNotice({ type: 'err', text: res.error || 'تعذر حذف الدرس.' });
      return;
    }
    if (res.subjects) onSubjectsUpdated(res.subjects);
    if (editingLessonNum === num && subjName === selectedSubject) {
      resetFormForNextLesson(
        (res.subjects || []).find((s) => s.subjectName === selectedSubject) || null
      );
    }
    setNotice({ type: 'ok', text: `تم حذف الدرس رقم ${num}.` });
  };

  const handleImageUpload = async (file: File | undefined) => {
    if (!file) return;
    setUploadingImage(true);
    try {
      const url = await onUploadMedia(file);
      if (url) {
        setImageUrl(url);
        setNotice({ type: 'ok', text: 'تم رفع صورة الحرف بنجاح.' });
      }
    } finally {
      setUploadingImage(false);
    }
  };

  const handleAddSubject = () => {
    const clean = newSubjectInput.trim();
    if (!clean) return;
    if (!subjects.some((s) => s.subjectName === clean)) {
      onSubjectsUpdated([
        ...subjects,
        { id: `ws_${Date.now()}`, subjectName: clean, lessons: [] },
      ]);
    }
    setSelectedSubject(clean);
    setNewSubjectInput('');
    setShowSubjectModal(false);
    resetFormForNextLesson(null);
  };

  const handleRenameSubject = async (oldName: string, newName: string) => {
    const clean = newName.trim();
    if (!clean || clean === oldName) {
      setRenameDraft(null);
      return;
    }
    const res = await manageWritingSubjectAdmin(adminToken, {
      op: 'rename',
      subjectName: oldName,
      newName: clean,
    });
    if (res.success && res.subjects) {
      onSubjectsUpdated(res.subjects);
      if (selectedSubject === oldName) setSelectedSubject(clean);
      setNotice({ type: 'ok', text: `تم تعديل اسم الموضوع إلى «${clean}».` });
    } else {
      setNotice({ type: 'err', text: res.error || 'تعذر إعادة التسمية.' });
    }
    setRenameDraft(null);
  };

  const handleDeleteSubject = async (name: string) => {
    const res = await manageWritingSubjectAdmin(adminToken, { op: 'delete', subjectName: name });
    if (res.success && res.subjects) {
      onSubjectsUpdated(res.subjects);
      if (selectedSubject === name) setSelectedSubject(res.subjects[0]?.subjectName || '');
      setNotice({ type: 'ok', text: `تم حذف الموضوع «${name}».` });
    } else {
      setNotice({ type: 'err', text: res.error || 'تعذر حذف الموضوع.' });
    }
  };

  const handleReorderSubject = async (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= subjects.length) return;
    const names = subjects.map((s) => s.subjectName);
    const [moved] = names.splice(idx, 1);
    names.splice(target, 0, moved);
    const res = await manageWritingSubjectAdmin(adminToken, {
      op: 'reorder',
      orderedNames: names,
    });
    if (res.success && res.subjects) onSubjectsUpdated(res.subjects);
  };

  const handleSaveCategories = async (next: string[]) => {
    const res = await saveWritingCategoriesAdmin(adminToken, next);
    setCategories(res.categories);
    if (!res.categories.includes(category)) setCategory(res.categories[0] || 'حرف');
  };

  // Board Preferences change
  const updateBoardPref = <K extends keyof WritingBoardPreferences>(
    key: K,
    val: WritingBoardPreferences[K]
  ) => {
    const next = { ...boardPrefs, [key]: val };
    setBoardPrefs(next);
    saveWritingBoardPrefs(next);
    setNotice({ type: 'ok', text: 'تم حفظ إعدادات السبورة والكاميرا.' });
  };

  // AR Rewards Studio handlers
  const handleSaveARRewards = async () => {
    setSyncingRewards(true);
    setNotice(null);
    try {
      const payload: ARRewardTier[] = [
        { ...introReward, id: AR_INTRO_ID, minScore: 0, maxScore: 0 },
        ...rewardTiers.filter((t) => t.id !== AR_INTRO_ID),
      ];
      saveStoredARIntroReward(introReward);
      saveStoredARRewards(rewardTiers);
      const res = await saveWritingARRewardsAdmin(adminToken, payload);
      if (!res.success) {
        setNotice({
          type: 'err',
          text:
            res.error ||
            'تم الحفظ محلياً، لكن تعذرت المزامنة مع ورقة AR Rewards (تأكد من تحديث Apps Script).',
        });
        return;
      }
      if (res.rewards && res.rewards.length > 0) {
        const { intro, tiers } = splitARRewardsPayload(res.rewards);
        setRewardTiers(tiers);
        saveStoredARRewards(tiers);
        if (intro) {
          setIntroReward(intro);
          saveStoredARIntroReward(intro);
        }
      }
      setNotice({ type: 'ok', text: 'تم حفظ ومزامنة مكافآت الواقع المعزز مع ورقة AR Rewards!' });
    } catch {
      setNotice({ type: 'err', text: 'حدث خطأ أثناء حفظ المكافآت.' });
    } finally {
      setSyncingRewards(false);
    }
  };

  const handleRewardImageUpload = async (tierId: string, file: File | undefined) => {
    if (!file) return;
    setUploadingRewardId(tierId);
    try {
      const url = await onUploadMedia(file);
      if (!url) return;
      if (tierId === AR_INTRO_ID) {
        setIntroReward((prev) => ({ ...prev, presetId: undefined, imageUrl: url }));
      } else {
        setRewardTiers((prev) =>
          prev.map((t) => (t.id === tierId ? { ...t, presetId: undefined, imageUrl: url } : t))
        );
      }
      setNotice({ type: 'ok', text: 'تم رفع صورة المكافأة بنجاح — اضغط «حفظ ومزامنة» لتثبيتها.' });
    } finally {
      setUploadingRewardId(null);
    }
  };

  const handleAddRewardTier = () => {
    const preset = AR_REWARD_PRESETS[0];
    setRewardTiers((prev) => [
      ...prev,
      {
        id: `tier_${Date.now()}`,
        title: '🌟 وسام جديد',
        minScore: 50,
        maxScore: 59,
        presetId: preset.id,
        imageUrl: preset.imageUrl,
        scaleRatio: preset.defaultScaleRatio,
        offsetYRatio: preset.defaultOffsetYRatio,
        enabled: true,
      },
    ]);
  };

  const filteredLessons = useMemo(() => {
    const list = currentSubjectObj?.lessons || [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (l) =>
        (l.title || '').toLowerCase().includes(q) ||
        (l.category || '').toLowerCase().includes(q) ||
        String(l.lessonNumber).includes(q)
    );
  }, [currentSubjectObj, searchQuery]);

  const allLessonRows = useMemo(() => {
    return subjects.flatMap((s) =>
      s.lessons.map((l) => ({ subjectName: s.subjectName, lesson: l }))
    );
  }, [subjects]);

  return (
    <div className="space-y-4" dir="rtl">
      {/* Header + 4 spoke-2 Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
        <div>
          <h2 className="flex items-center gap-2 text-base font-black text-slate-900">
            <PenTool className="h-5 w-5 text-indigo-600" />
            إدارة استوديو الكتابة AR
          </h2>
          <p className="text-[11px] text-slate-500">
            الأوراق المستقلة: <span className="font-mono font-bold">ArabicLessons</span> ·{' '}
            <span className="font-mono font-bold">answers 4</span> ·{' '}
            <span className="font-mono font-bold">AR Rewards</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'lessons', label: 'الدروس وصانع الخطوات', icon: LayoutGrid },
              { id: 'table', label: 'الجدول والتسليمات', icon: Table2 },
              { id: 'board', label: 'إعدادات السبورة', icon: Sliders },
              { id: 'ar_rewards', label: 'مكافآت الواقع المعزز', icon: Crown },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            const active = innerTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setInnerTab(t.id)}
                className={`flex cursor-pointer items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold transition ${
                  active
                    ? t.id === 'ar_rewards'
                      ? 'bg-amber-500 text-slate-950 shadow-xs'
                      : 'bg-indigo-600 text-white shadow-xs'
                    : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {t.label}
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => void refreshAll()}
            className="cursor-pointer rounded-xl border border-slate-200 bg-white p-2 text-slate-600 hover:bg-slate-50"
            title="تحديث البيانات"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Notice Banner */}
      {notice && (
        <div
          className={`flex items-center justify-between gap-2 rounded-2xl border px-4 py-2.5 text-xs font-bold ${
            notice.type === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-rose-200 bg-rose-50 text-rose-800'
          }`}
        >
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            {notice.text}
          </span>
          <button type="button" onClick={() => setNotice(null)} className="cursor-pointer">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* TAB 1: LESSONS & STEP MAKER */}
      {innerTab === 'lessons' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* Form Column */}
          <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs lg:col-span-5">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black text-slate-900">
                {editingLessonNum !== null
                  ? `تعديل الدرس #${editingLessonNum}`
                  : 'إضافة درس كتابة جديد'}
              </h3>
              {editingLessonNum !== null && (
                <button
                  type="button"
                  onClick={() => resetFormForNextLesson(currentSubjectObj)}
                  className="cursor-pointer text-[11px] font-bold text-indigo-600 hover:underline"
                >
                  + درس جديد
                </button>
              )}
            </div>

            {/* Subject dropdown + manage */}
            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <label className="text-[11px] font-bold text-slate-700">موضوع الدرس</label>
                <button
                  type="button"
                  onClick={() => setShowSubjectModal(true)}
                  className="flex cursor-pointer items-center gap-1 text-[11px] font-bold text-indigo-600 hover:underline"
                >
                  <Settings2 className="h-3.5 w-3.5" />
                  إدارة الدروس
                </button>
              </div>
              <select
                value={selectedSubject}
                onChange={(e) => {
                  setSelectedSubject(e.target.value);
                  const found = subjects.find((s) => s.subjectName === e.target.value) || null;
                  resetFormForNextLesson(found);
                }}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-800"
              >
                <option value="">— اختر موضوع الدرس —</option>
                {subjects.map((s) => (
                  <option key={s.id} value={s.subjectName}>
                    {s.subjectName} ({s.lessons.length})
                  </option>
                ))}
              </select>
            </div>

            {/* Category dropdown + manage */}
            <div className="grid grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-bold text-slate-700">الفئة</label>
                  <button
                    type="button"
                    onClick={() => setShowCategoryModal(true)}
                    className="cursor-pointer text-[11px] font-bold text-indigo-600 hover:underline"
                  >
                    إدارة
                  </button>
                </div>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-800"
                >
                  {categories.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-bold text-slate-700">مستوى الصعوبة</label>
                <select
                  value={difficultyLevel}
                  onChange={(e) => setDifficultyLevel(e.target.value as WritingDifficultyLevel)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-800"
                >
                  <option value="easy">سهل</option>
                  <option value="medium">متوسط</option>
                  <option value="hard">متقدم</option>
                </select>
              </div>
            </div>

            {/* Title */}
            <div className="space-y-1">
              <label className="text-[11px] font-bold text-slate-700">عنوان الصورة / الحرف *</label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="مثال: حرف الألف (أ)"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
              />
            </div>

            {/* Image URL + Upload + Preview */}
            <div className="space-y-1">
              <label className="text-[11px] font-bold text-slate-700">صورة الحرف المرجعية</label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={imageUrl}
                  onChange={(e) => setImageUrl(e.target.value)}
                  placeholder="https://... أو ارفع صورة"
                  className="min-w-0 flex-1 rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-800 focus:border-indigo-500 focus:outline-none"
                />
                <label className="flex shrink-0 cursor-pointer items-center gap-1 rounded-xl bg-slate-900 px-3 py-2 text-xs font-bold text-white hover:bg-slate-800">
                  <Upload className="h-3.5 w-3.5" />
                  {uploadingImage ? '...' : 'رفع'}
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => void handleImageUpload(e.target.files?.[0])}
                  />
                </label>
              </div>
              {imageUrl && (
                <img
                  src={formatDirectImageUrl(imageUrl)}
                  alt="معاينة"
                  className="mt-1.5 h-24 w-full rounded-xl border border-slate-200 bg-slate-50 object-contain p-1"
                />
              )}
            </div>

            {/* Auto-read text + Listen */}
            <div className="space-y-1">
              <label className="text-[11px] font-bold text-slate-700">نص القراءة الآلية</label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={autoReadText}
                  onChange={(e) => setAutoReadText(e.target.value)}
                  placeholder="النص الذي يُنطق للمشترك"
                  className="min-w-0 flex-1 rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-800"
                />
                <button
                  type="button"
                  onClick={() =>
                    void playArabicLessonAudio({
                      text: autoReadText.trim() || title.trim() || 'حرف الألف',
                    })
                  }
                  className="flex shrink-0 cursor-pointer items-center gap-1 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-500"
                >
                  <Volume2 className="h-4 w-4" />
                  استماع
                </button>
              </div>
            </div>

            {/* Repeat & Retry Policy */}
            <div className="grid grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-slate-700">عدد التكرار</label>
                <input
                  type="number"
                  min={1}
                  max={20}
                  value={repeatCount}
                  onChange={(e) => setRepeatCount(Math.max(1, Number(e.target.value) || 1))}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-bold"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-slate-700">محاولات الإعادة</label>
                <select
                  value={retryMode}
                  onChange={(e) => setRetryMode(e.target.value as RetryPolicyMode)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-xs font-bold"
                >
                  <option value="unlimited">غير محدود</option>
                  <option value="limited">عدد محدد</option>
                  <option value="disabled">منع الإعادة</option>
                </select>
              </div>
            </div>
            {retryMode === 'limited' && (
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-slate-700">الحد الأقصى للمحاولات</label>
                <input
                  type="number"
                  min={1}
                  max={50}
                  value={maxRetriesNum}
                  onChange={(e) => setMaxRetriesNum(Math.max(1, Number(e.target.value) || 1))}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-bold"
                />
              </div>
            )}

            {/* spoke-2 flags: hideDots & hideImage */}
            <div className="grid grid-cols-2 gap-2 rounded-xl border border-slate-200 bg-slate-50 p-2.5">
              <label className="flex cursor-pointer items-center gap-2 text-[11px] font-bold text-slate-700">
                <input
                  type="checkbox"
                  checked={hideDots}
                  onChange={(e) => setHideDots(e.target.checked)}
                  className="h-4 w-4 accent-indigo-600"
                />
                إخفاء نقاط البداية/النهاية
              </label>
              <label className="flex cursor-pointer items-center gap-2 text-[11px] font-bold text-slate-700">
                <input
                  type="checkbox"
                  checked={hideImage}
                  onChange={(e) => setHideImage(e.target.checked)}
                  className="h-4 w-4 accent-rose-600"
                />
                إخفاء الصورة (ذاكرة)
              </label>
            </div>

            {/* Step Maker Launch Button */}
            <button
              type="button"
              onClick={() => setStepMakerOpen(true)}
              className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl border-2 border-amber-400 bg-amber-50 px-4 py-2.5 text-xs font-black text-amber-900 hover:bg-amber-100"
            >
              <Sparkles className="h-4 w-4 text-amber-600" />
              صانع خطوات الحرف التفاعلي ({steps.length} خطوة)
            </button>

            <button
              type="button"
              onClick={() => void handleSaveLesson()}
              disabled={saving}
              className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-black text-white shadow-sm hover:bg-indigo-500 disabled:opacity-60"
            >
              <Save className="h-4 w-4" />
              {saving ? 'جاري الحفظ...' : editingLessonNum !== null ? 'تحديث الدرس' : 'حفظ الدرس'}
            </button>
          </div>

          {/* Saved Lessons List */}
          <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs lg:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-black text-slate-900">
                دروس «{selectedSubject || '—'}» ({filteredLessons.length})
              </h3>
              <div className="relative w-full sm:w-56">
                <Search className="pointer-events-none absolute top-2.5 right-3 h-3.5 w-3.5 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="بحث عن درس..."
                  className="w-full rounded-xl border border-slate-300 py-1.5 pr-8 pl-3 text-xs"
                />
              </div>
            </div>

            {filteredLessons.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 py-12 text-center text-xs text-slate-500">
                لا توجد دروس في هذا الموضوع بعد.
              </div>
            ) : (
              <div className="space-y-2.5">
                {filteredLessons.map((lesson) => {
                  const lessonSteps =
                    lesson.steps && lesson.steps.length > 0
                      ? lesson.steps
                      : parseWritingStepsSafe(lesson.strokeSteps);
                  return (
                    <div
                      key={lesson.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-3"
                    >
                      <div className="flex items-center gap-3">
                        {lesson.imageUrl ? (
                          <img
                            src={formatDirectImageUrl(lesson.imageUrl)}
                            alt={lesson.title}
                            className="h-12 w-12 rounded-xl border border-slate-200 bg-white object-contain p-1"
                          />
                        ) : (
                          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-indigo-100 text-sm font-black text-indigo-700">
                            {lesson.lessonNumber}
                          </div>
                        )}
                        <div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-xs font-black text-slate-900">{lesson.title}</span>
                            <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                              {lesson.category}
                            </span>
                            {lessonSteps.length > 0 && (
                              <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                                {lessonSteps.length} خطوات
                              </span>
                            )}
                            {lesson.hideDots && (
                              <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-bold text-slate-700">
                                بدون نقاط
                              </span>
                            )}
                            {lesson.hideImage && (
                              <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-700">
                                ذاكرة
                              </span>
                            )}
                          </div>
                          <p className="mt-0.5 text-[11px] text-slate-500">
                            درس #{lesson.lessonNumber} · {getRetryPolicyLabel(lesson)}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            if (!currentSubjectObj) return;
                            if (onPreviewLesson) onPreviewLesson(currentSubjectObj, lesson);
                            else setPreviewLesson({ subject: currentSubjectObj, lesson });
                          }}
                          className="flex cursor-pointer items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-500"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          اختبار
                        </button>
                        <button
                          type="button"
                          onClick={() => handleEditLesson(lesson)}
                          className="cursor-pointer rounded-lg border border-slate-300 bg-white p-1.5 text-slate-700 hover:bg-slate-100"
                          title="تعديل"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteLesson(selectedSubject, lesson.lessonNumber)}
                          className="cursor-pointer rounded-lg border border-rose-200 bg-rose-50 p-1.5 text-rose-700 hover:bg-rose-100"
                          title="حذف"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: SPREADSHEET TABLE & SUBMISSIONS */}
      {innerTab === 'table' && (
        <div className="space-y-4">
          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
            <div className="border-b border-slate-200 bg-slate-50 px-4 py-3 text-xs font-black text-slate-800">
              جدول دروس ArabicLessons ({allLessonRows.length} درس)
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-right text-xs">
                <thead className="bg-slate-100 text-[11px] text-slate-600">
                  <tr>
                    <th className="px-3 py-2">الموضوع</th>
                    <th className="px-3 py-2">#</th>
                    <th className="px-3 py-2">الفئة</th>
                    <th className="px-3 py-2">العنوان</th>
                    <th className="px-3 py-2">الخطوات</th>
                    <th className="px-3 py-2">الخيارات</th>
                    <th className="px-3 py-2">إجراء</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {allLessonRows.map(({ subjectName, lesson }) => {
                    const count =
                      lesson.steps?.length || parseWritingStepsSafe(lesson.strokeSteps).length;
                    return (
                      <tr key={`${subjectName}-${lesson.lessonNumber}`} className="hover:bg-slate-50">
                        <td className="px-3 py-2 font-bold text-indigo-700">{subjectName}</td>
                        <td className="px-3 py-2 font-mono">{lesson.lessonNumber}</td>
                        <td className="px-3 py-2">{lesson.category}</td>
                        <td className="px-3 py-2 font-bold">{lesson.title}</td>
                        <td className="px-3 py-2">{count} خطوة</td>
                        <td className="px-3 py-2 text-[11px] text-slate-500">
                          {lesson.hideDots ? 'بدون نقاط ' : ''}
                          {lesson.hideImage ? 'ذاكرة ' : ''}
                          {!lesson.hideDots && !lesson.hideImage ? 'كامل' : ''}
                        </td>
                        <td className="px-3 py-2">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedSubject(subjectName);
                              handleEditLesson(lesson);
                            }}
                            className="cursor-pointer rounded-lg bg-indigo-50 px-2 py-1 text-[11px] font-bold text-indigo-700 hover:bg-indigo-100"
                          >
                            تعديل
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
            <div className="border-b border-slate-200 bg-slate-50 px-4 py-3 text-xs font-black text-slate-800">
              سجل تسليمات المشتركين — ورقة answers 4 ({history.length})
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-right text-xs">
                <thead className="bg-slate-100 text-[11px] text-slate-600">
                  <tr>
                    <th className="px-3 py-2">المشترك</th>
                    <th className="px-3 py-2">الموضوع</th>
                    <th className="px-3 py-2">الدرس</th>
                    <th className="px-3 py-2">الدرجة</th>
                    <th className="px-3 py-2">التفاصيل</th>
                    <th className="px-3 py-2">الصورة</th>
                    <th className="px-3 py-2">التاريخ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {history.map((h, i) => (
                    <tr key={`${h.studentId}-${h.lessonNumber}-${i}`} className="hover:bg-slate-50">
                      <td className="px-3 py-2 font-bold">{h.studentName || h.studentId}</td>
                      <td className="px-3 py-2">{h.subjectName}</td>
                      <td className="px-3 py-2">{h.text || `#${h.lessonNumber}`}</td>
                      <td className="px-3 py-2 font-mono font-bold text-emerald-700">{h.score}%</td>
                      <td className="px-3 py-2 text-[11px] text-slate-500">{h.details}</td>
                      <td className="px-3 py-2">
                        {h.imageLink ? (
                          <a
                            href={h.imageLink}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 font-bold text-indigo-600 hover:underline"
                          >
                            فتح <ExternalLink className="h-3 w-3" />
                          </a>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="px-3 py-2 font-mono text-[11px] text-slate-500">
                        {h.updatedAt || '—'}
                      </td>
                    </tr>
                  ))}
                  {history.length === 0 && (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-xs text-slate-400">
                        لا توجد تسليمات مسجلة بعد.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: BOARD & PRIVACY SETTINGS */}
      {innerTab === 'board' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <h3 className="text-sm font-black text-slate-900">إعدادات السبورة الافتراضية</h3>

            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-700">النمط الافتراضي للسبورة</label>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                {(
                  [
                    { id: 'white', label: 'أبيض' },
                    { id: 'grid', label: 'شبكة' },
                    { id: 'dark', label: 'أسود' },
                    { id: 'green', label: 'أخضر' },
                    { id: 'ar_camera', label: 'كاميرا AR' },
                  ] as Array<{ id: WritingBoardStyle; label: string }>
                ).map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => updateBoardPref('defaultBoardStyle', st.id)}
                    className={`cursor-pointer rounded-xl px-2 py-2 text-xs font-bold ${
                      boardPrefs.defaultBoardStyle === st.id
                        ? 'bg-indigo-600 text-white'
                        : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {st.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-700">لون الدليل الإرشادي الافتراضي</label>
              <div className="flex flex-wrap gap-2">
                {(
                  [
                    { id: 'yellow', label: 'أصفر' },
                    { id: 'green', label: 'أخضر' },
                    { id: 'cyan', label: 'سماوي' },
                    { id: 'white', label: 'أبيض' },
                    { id: 'black', label: 'أسود' },
                  ] as const
                ).map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => updateBoardPref('defaultGuideColor', c.id)}
                    className={`cursor-pointer rounded-xl px-3 py-1.5 text-xs font-bold ${
                      boardPrefs.defaultGuideColor === c.id
                        ? 'bg-slate-900 text-white'
                        : 'border border-slate-200 bg-white text-slate-700'
                    }`}
                  >
                    {c.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Camera Composite Toggle (Default ON per Q2) */}
            <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4">
              <label className="flex cursor-pointer items-start gap-3">
                <input
                  type="checkbox"
                  checked={boardPrefs.compositeCameraInSubmission}
                  onChange={(e) =>
                    updateBoardPref('compositeCameraInSubmission', e.target.checked)
                  }
                  className="mt-0.5 h-5 w-5 accent-amber-600"
                />
                <div>
                  <div className="text-xs font-black text-amber-950">
                    دمج صورة الكاميرا + التاج + الرسم عند الإرسال (افتراضي)
                  </div>
                  <p className="mt-0.5 text-[11px] leading-relaxed text-amber-800">
                    عند التفعيل، تُحفظ وتُرسل صورة واحدة تجمع لقطة المشترك مع التاج/الوسام وخطوطه في
                    وضع AR. يمكنك إيقافه للخصوصية لإرسال الرسم فقط.
                  </p>
                </div>
              </label>
            </div>
          </div>

          <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <h3 className="mb-3 text-sm font-black text-slate-900">معاينة النمط الافتراضي</h3>
            <div
              className={`flex h-60 items-center justify-center rounded-2xl border-2 text-7xl font-black ${
                boardPrefs.defaultBoardStyle === 'dark'
                  ? 'border-slate-700 bg-slate-900 text-white/35'
                  : boardPrefs.defaultBoardStyle === 'green'
                    ? 'border-emerald-700 bg-emerald-950 text-white/35'
                    : boardPrefs.defaultBoardStyle === 'ar_camera'
                      ? 'border-amber-400 bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 text-amber-300/60'
                      : boardPrefs.defaultBoardStyle === 'grid'
                        ? 'border-amber-200 bg-amber-50/40 text-slate-400/50'
                        : 'border-slate-200 bg-white text-slate-400/50'
              }`}
            >
              ض
            </div>
            <p className="mt-3 text-[11px] text-slate-500">
              النمط المختار يُطبق تلقائياً عند فتح المشترك لأي تمرين كتابة جديد.
            </p>
          </div>
        </div>
      )}

      {/* TAB 4: AR REWARDS STUDIO (exact 9-col AR Rewards sheet) */}
      {innerTab === 'ar_rewards' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-200 bg-amber-50/70 p-4">
            <div>
              <h3 className="flex items-center gap-2 text-sm font-black text-amber-950">
                <Crown className="h-4 w-4 text-amber-600" />
                استوديو مكافآت وتيجان الواقع المعزز (ورقة AR Rewards)
              </h3>
              <p className="text-[11px] text-amber-900/80">
                الأعمدة المطابقة: المعرف | العنوان | من درجة | إلى درجة | التصميم الجاهز | رابط
                الصورة | الحجم | الإزاحة | مفعّل
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void loadARRewardsFromSheet(true)}
                disabled={syncingRewards}
                className="flex cursor-pointer items-center gap-1.5 rounded-xl border border-amber-300 bg-white px-3 py-2 text-xs font-bold text-amber-900 hover:bg-amber-100"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${syncingRewards ? 'animate-spin' : ''}`} />
                جلب من الورقة
              </button>
              <button
                type="button"
                onClick={handleAddRewardTier}
                className="flex cursor-pointer items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-bold text-indigo-800 hover:bg-indigo-100"
              >
                <Plus className="h-3.5 w-3.5" />
                إضافة مكافأة
              </button>
              <button
                type="button"
                onClick={() => void handleSaveARRewards()}
                disabled={syncingRewards}
                className="flex cursor-pointer items-center gap-1.5 rounded-xl bg-amber-500 px-4 py-2 text-xs font-black text-slate-950 shadow-xs hover:bg-amber-400 disabled:opacity-60"
              >
                <Save className="h-4 w-4" />
                حفظ ومزامنة
              </button>
            </div>
          </div>

          {/* Intro Reward Card */}
          <div className="rounded-2xl border-2 border-indigo-200 bg-indigo-50/40 p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <span className="flex items-center gap-2 text-xs font-black text-indigo-900">
                <Sparkles className="h-4 w-4 text-indigo-600" />
                مكافأة الترحيب أثناء الكتابة (__ar_intro__)
              </span>
              <label className="flex cursor-pointer items-center gap-2 text-xs font-bold text-indigo-900">
                <input
                  type="checkbox"
                  checked={introReward.enabled}
                  onChange={(e) => setIntroReward((p) => ({ ...p, enabled: e.target.checked }))}
                  className="h-4 w-4 accent-indigo-600"
                />
                مفعّلة
              </label>
            </div>
            <RewardCardEditor
              tier={introReward}
              isIntro
              uploading={uploadingRewardId === AR_INTRO_ID}
              onChange={setIntroReward}
              onUpload={(file) => void handleRewardImageUpload(AR_INTRO_ID, file)}
              onResetDefault={() => setIntroReward(getDefaultARIntroReward())}
            />
          </div>

          {/* Score Range Tiers */}
          <div className="space-y-3">
            {rewardTiers.map((tier) => (
              <div
                key={tier.id}
                className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs"
              >
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-black text-slate-800">
                    <span>
                      نطاق الدرجة: {tier.minScore}% – {tier.maxScore}%
                    </span>
                  </div>
                  <div className="flex items-center gap-3">
                    <label className="flex cursor-pointer items-center gap-1.5 text-xs font-bold text-slate-700">
                      <input
                        type="checkbox"
                        checked={tier.enabled}
                        onChange={(e) =>
                          setRewardTiers((prev) =>
                            prev.map((t) =>
                              t.id === tier.id ? { ...t, enabled: e.target.checked } : t
                            )
                          )
                        }
                        className="h-4 w-4 accent-emerald-600"
                      />
                      مفعّل
                    </label>
                    <button
                      type="button"
                      onClick={() => setRewardTiers((prev) => prev.filter((t) => t.id !== tier.id))}
                      className="cursor-pointer rounded-lg bg-rose-50 p-1.5 text-rose-700 hover:bg-rose-100"
                      title="حذف المكافأة"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
                <RewardCardEditor
                  tier={tier}
                  uploading={uploadingRewardId === tier.id}
                  onChange={(updated) =>
                    setRewardTiers((prev) => prev.map((t) => (t.id === tier.id ? updated : t)))
                  }
                  onUpload={(file) => void handleRewardImageUpload(tier.id, file)}
                />
              </div>
            ))}

            {rewardTiers.length === 0 && (
              <button
                type="button"
                onClick={() => setRewardTiers(getDefaultARRewards())}
                className="w-full cursor-pointer rounded-2xl border border-dashed border-amber-400 bg-amber-50 py-6 text-xs font-bold text-amber-900"
              >
                استعادة المكافآت الافتراضية (تاج ذهبي / عمامة / إكليل)
              </button>
            )}
          </div>
        </div>
      )}

      {/* Manage Subjects Modal */}
      {showSubjectModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
          dir="rtl"
        >
          <div className="w-full max-w-md space-y-4 rounded-3xl bg-white p-5 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black text-slate-900">إدارة موضوعات دروس الكتابة</h3>
              <button
                type="button"
                onClick={() => setShowSubjectModal(false)}
                className="cursor-pointer rounded-lg p-1 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={newSubjectInput}
                onChange={(e) => setNewSubjectInput(e.target.value)}
                placeholder="اسم موضوع جديد..."
                className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
              <button
                type="button"
                onClick={handleAddSubject}
                className="cursor-pointer rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white"
              >
                إضافة
              </button>
            </div>
            <div className="max-h-72 space-y-2 overflow-y-auto">
              {subjects.map((s, idx) => (
                <div
                  key={s.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2"
                >
                  {renameDraft?.old === s.subjectName ? (
                    <input
                      autoFocus
                      value={renameDraft.val}
                      onChange={(e) => setRenameDraft({ ...renameDraft, val: e.target.value })}
                      onBlur={() => void handleRenameSubject(s.subjectName, renameDraft.val)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          void handleRenameSubject(s.subjectName, renameDraft.val);
                        }
                      }}
                      className="flex-1 rounded-lg border border-indigo-400 bg-white px-2 py-1 text-xs"
                    />
                  ) : (
                    <span className="text-xs font-bold text-slate-800">
                      {s.subjectName} ({s.lessons.length})
                    </span>
                  )}
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => void handleReorderSubject(idx, -1)}
                      className="cursor-pointer rounded p-1 hover:bg-slate-200"
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleReorderSubject(idx, 1)}
                      className="cursor-pointer rounded p-1 hover:bg-slate-200"
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setRenameDraft({ old: s.subjectName, val: s.subjectName })
                      }
                      className="cursor-pointer rounded p-1 hover:bg-slate-200"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeleteSubject(s.subjectName)}
                      className="cursor-pointer rounded p-1 text-rose-600 hover:bg-rose-100"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Manage Categories Modal */}
      {showCategoryModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
          dir="rtl"
        >
          <div className="w-full max-w-sm space-y-4 rounded-3xl bg-white p-5 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black text-slate-900">إدارة فئات الكتابة</h3>
              <button
                type="button"
                onClick={() => setShowCategoryModal(false)}
                className="cursor-pointer rounded-lg p-1 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={newCategoryInput}
                onChange={(e) => setNewCategoryInput(e.target.value)}
                placeholder="فئة جديدة (مثل: رقم)"
                className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
              <button
                type="button"
                onClick={() => {
                  const clean = newCategoryInput.trim();
                  if (!clean) return;
                  void handleSaveCategories([...categories, clean]);
                  setNewCategoryInput('');
                }}
                className="cursor-pointer rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white"
              >
                إضافة
              </button>
            </div>
            <div className="space-y-1.5">
              {categories.map((cat) => (
                <div
                  key={cat}
                  className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold"
                >
                  <span>{cat}</span>
                  <button
                    type="button"
                    onClick={() =>
                      void handleSaveCategories(categories.filter((c) => c !== cat))
                    }
                    className="cursor-pointer text-rose-600 hover:opacity-75"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Interactive Step Maker Modal */}
      <StepMakerModal
        isOpen={stepMakerOpen}
        onClose={() => setStepMakerOpen(false)}
        lesson={{ title, imageUrl, steps, strokeSteps: JSON.stringify(steps) }}
        onSaveSteps={(nextSteps) => {
          setSteps(nextSteps);
          setNotice({
            type: 'ok',
            text: `تم تحديث ${nextSteps.length} خطوة — اضغط «حفظ الدرس» لاعتمادها في الجدول.`,
          });
        }}
      />

      {/* Fallback Preview Modal */}
      {previewLesson && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-3 backdrop-blur-sm sm:p-6"
          dir="rtl"
        >
          <div className="max-h-[94vh] w-full max-w-4xl overflow-y-auto rounded-3xl bg-white p-4 shadow-2xl sm:p-6">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-sm font-black text-slate-900">
                معاينة حية: {previewLesson.lesson.title}
              </h3>
              <button
                type="button"
                onClick={() => setPreviewLesson(null)}
                className="cursor-pointer rounded-xl bg-slate-100 p-2 text-slate-600 hover:bg-slate-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <WritingArena
              subject={previewLesson.subject}
              lesson={previewLesson.lesson}
              isPreview
            />
          </div>
        </div>
      )}
    </div>
  );
}

interface RewardCardEditorProps {
  tier: ARRewardTier;
  isIntro?: boolean;
  uploading: boolean;
  onChange: (updated: ARRewardTier) => void;
  onUpload: (file: File | undefined) => void;
  onResetDefault?: () => void;
}

function RewardCardEditor({
  tier,
  isIntro = false,
  uploading,
  onChange,
  onUpload,
  onResetDefault,
}: RewardCardEditorProps) {
  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
      {/* Live Crown Preview */}
      <div className="flex flex-col items-center justify-center rounded-2xl border border-slate-200 bg-slate-900 p-3 md:col-span-3">
        <div className="relative flex h-28 w-28 items-center justify-center">
          <div className="mt-8 h-14 w-12 rounded-full bg-slate-700/80 ring-2 ring-slate-600" />
          <img
            src={formatDirectImageUrl(tier.imageUrl)}
            alt={tier.title}
            className="pointer-events-none absolute top-0 left-1/2 max-w-none object-contain transition-transform"
            style={{
              width: `${Math.round(52 * tier.scaleRatio)}px`,
              transform: `translate(-50%, ${Math.round(tier.offsetYRatio * 34)}px)`,
            }}
          />
        </div>
        <span className="mt-1 truncate text-[10px] font-bold text-amber-300">
          {tier.title}
        </span>
      </div>

      {/* Controls */}
      <div className="space-y-2.5 md:col-span-9">
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <input
            type="text"
            value={tier.title}
            onChange={(e) => onChange({ ...tier, title: e.target.value })}
            placeholder="عنوان الوسام / الشعار"
            className="rounded-xl border border-slate-300 px-3 py-1.5 text-xs font-bold sm:col-span-2"
          />
          {!isIntro ? (
            <div className="flex items-center gap-1.5">
              <input
                type="number"
                min={0}
                max={100}
                value={tier.minScore}
                onChange={(e) =>
                  onChange({ ...tier, minScore: Math.max(0, Math.min(100, Number(e.target.value) || 0)) })
                }
                className="w-full rounded-xl border border-slate-300 px-2 py-1.5 text-center font-mono text-xs font-bold"
                title="من درجة"
              />
              <span className="text-xs text-slate-400">–</span>
              <input
                type="number"
                min={0}
                max={100}
                value={tier.maxScore}
                onChange={(e) =>
                  onChange({ ...tier, maxScore: Math.max(0, Math.min(100, Number(e.target.value) || 0)) })
                }
                className="w-full rounded-xl border border-slate-300 px-2 py-1.5 text-center font-mono text-xs font-bold"
                title="إلى درجة"
              />
            </div>
          ) : (
            onResetDefault && (
              <button
                type="button"
                onClick={onResetDefault}
                className="cursor-pointer rounded-xl border border-indigo-300 bg-white px-2.5 py-1.5 text-[11px] font-bold text-indigo-700"
              >
                استعادة الافتراضي
              </button>
            )
          )}
        </div>

        {/* Preset Picker */}
        <div className="flex flex-wrap items-center gap-1.5">
          {AR_REWARD_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() =>
                onChange({
                  ...tier,
                  presetId: preset.id,
                  imageUrl: preset.imageUrl,
                  scaleRatio: preset.defaultScaleRatio,
                  offsetYRatio: preset.defaultOffsetYRatio,
                })
              }
              className={`flex cursor-pointer items-center gap-1 rounded-xl border px-2 py-1 text-[10px] font-bold ${
                tier.presetId === preset.id
                  ? 'border-amber-500 bg-amber-100 text-amber-950'
                  : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
              }`}
            >
              <img src={preset.imageUrl} alt={preset.name} className="h-4 w-5 object-contain" />
              {preset.name.split(' ')[0]}
            </button>
          ))}
        </div>

        {/* Custom image upload / URL */}
        <div className="flex gap-2">
          <input
            type="text"
            value={tier.presetId ? '' : tier.imageUrl}
            onChange={(e) =>
              onChange({ ...tier, presetId: undefined, imageUrl: e.target.value })
            }
            placeholder="رابط صورة مخصصة شفافة PNG (اختياري)"
            className="min-w-0 flex-1 rounded-xl border border-slate-300 px-3 py-1.5 text-[11px]"
          />
          <label className="flex shrink-0 cursor-pointer items-center gap-1 rounded-xl bg-slate-900 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-slate-800">
            <Upload className="h-3.5 w-3.5" />
            {uploading ? '...' : 'رفع PNG'}
            <input
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => onUpload(e.target.files?.[0])}
            />
          </label>
        </div>

        {/* Scale & Offset sliders */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="space-y-1 text-[11px] font-bold text-slate-600">
            <div className="flex justify-between">
              <span>الحجم</span>
              <span className="font-mono">{tier.scaleRatio.toFixed(2)}x</span>
            </div>
            <input
              type="range"
              min={0.7}
              max={2.2}
              step={0.05}
              value={tier.scaleRatio}
              onChange={(e) => onChange({ ...tier, scaleRatio: Number(e.target.value) })}
              className="w-full accent-amber-500"
            />
          </label>
          <label className="space-y-1 text-[11px] font-bold text-slate-600">
            <div className="flex justify-between">
              <span>الإزاحة العمودية</span>
              <span className="font-mono">{tier.offsetYRatio.toFixed(2)}</span>
            </div>
            <input
              type="range"
              min={-0.95}
              max={0.45}
              step={0.05}
              value={tier.offsetYRatio}
              onChange={(e) => onChange({ ...tier, offsetYRatio: Number(e.target.value) })}
              className="w-full accent-indigo-600"
            />
          </label>
        </div>
      </div>
    </div>
  );
}
