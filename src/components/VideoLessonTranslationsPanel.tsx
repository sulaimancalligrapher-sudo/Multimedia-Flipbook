import React, { useEffect, useMemo, useState } from 'react';
import {
  Captions,
  Film,
  Filter,
  Headphones,
  Languages,
  Loader2,
  Save,
  Sparkles,
  Type,
  Upload,
} from 'lucide-react';
import type {
  VideoLesson,
  VideoLessonTranslationLocale,
  VideoQuestionTranslation,
  VideoTimestampQuestion,
} from '../types/flipbook';
import { setPortalAuthContext } from '../portal/bridge/portalApi';
import { translateSingleWithAI } from '../portal/bridge/translations';
import {
  VIDEO_UI_TEXT_METADATA,
  fetchVideoUiTextsFromSheets,
  getLocalVideoUiTexts,
  saveVideoUiTextsToSheets,
  type VideoUiTextsMap,
} from '../utils/videoUiTexts';
import QuickAudioAction from './QuickAudioAction';

interface VideoLessonTranslationsPanelProps {
  adminToken: string;
  lessons: VideoLesson[];
  onSaveLesson: (lesson: VideoLesson) => Promise<boolean>;
  onUploadMedia?: (file: File) => Promise<{ url: string | null; error?: string }>;
  onNotice: (type: 'success' | 'error', text: string) => void;
}

type TargetLocale = 'en' | 'th';

const LOCALE_LABELS: Record<TargetLocale, { name: string; badge: string; dir: 'ltr' }> = {
  en: { name: 'الإنجليزية (English)', badge: 'EN', dir: 'ltr' },
  th: { name: 'التايلاندية (ไทย)', badge: 'TH', dir: 'ltr' },
};

function ensureLocale(
  lesson: VideoLesson,
  locale: TargetLocale
): VideoLessonTranslationLocale {
  return { ...(lesson.translations?.[locale] || {}) };
}

export default function VideoLessonTranslationsPanel({
  adminToken,
  lessons,
  onSaveLesson,
  onUploadMedia,
  onNotice,
}: VideoLessonTranslationsPanelProps) {
  const [panelMode, setPanelMode] = useState<'dynamic' | 'static'>('dynamic');
  const [selectedId, setSelectedId] = useState<string>(() => lessons[0]?.id || '');
  const [locale, setLocale] = useState<TargetLocale>('en');
  const [draft, setDraft] = useState<VideoLesson | null>(() => lessons[0] || null);
  const [saving, setSaving] = useState(false);
  const [translatingPart, setTranslatingPart] = useState<'basic' | 'questions' | null>(null);
  const [uploadingField, setUploadingField] = useState<string | null>(null);

  // Static Player UI Texts state
  const [uiTexts, setUiTexts] = useState<VideoUiTextsMap>(() => getLocalVideoUiTexts());
  const [savingUi, setSavingUi] = useState(false);
  const [translatingUi, setTranslatingUi] = useState(false);
  const [showOnlyMissingUi, setShowOnlyMissingUi] = useState(false);

  useEffect(() => {
    setPortalAuthContext({ adminToken });
  }, [adminToken]);

  useEffect(() => {
    let cancelled = false;
    fetchVideoUiTextsFromSheets()
      .then((loaded) => {
        if (!cancelled) setUiTexts(loaded);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!selectedId && lessons.length > 0) {
      setSelectedId(lessons[0].id);
      setDraft(lessons[0]);
      return;
    }
    const found = lessons.find((l) => l.id === selectedId);
    if (found) {
      setDraft(found);
    } else if (lessons.length > 0) {
      setSelectedId(lessons[0].id);
      setDraft(lessons[0]);
    } else {
      setDraft(null);
    }
  }, [selectedId, lessons]);

  const staticMissingCount = useMemo(() => {
    return VIDEO_UI_TEXT_METADATA.filter((m) => {
      const row = uiTexts[m.key];
      return !row?.en?.trim() || !row?.th?.trim();
    }).length;
  }, [uiTexts]);

  const dynamicMissingCount = useMemo(() => {
    let count = 0;
    for (const l of lessons) {
      if (l.title.trim() && (!l.translations?.en?.title?.trim() || !l.translations?.th?.title?.trim())) {
        count += 1;
      }
      if (
        l.instruction?.trim() &&
        (!l.translations?.en?.instruction?.trim() || !l.translations?.th?.instruction?.trim())
      ) {
        count += 1;
      }
      for (const q of [...l.questions, ...l.audioQuestions]) {
        const hasEn = l.translations?.en?.questions?.[q.id]?.question?.trim() ||
          l.translations?.en?.audioQuestions?.[q.id]?.question?.trim();
        const hasTh = l.translations?.th?.questions?.[q.id]?.question?.trim() ||
          l.translations?.th?.audioQuestions?.[q.id]?.question?.trim();
        if (q.question.trim() && (!hasEn || !hasTh)) count += 1;
      }
    }
    return count;
  }, [lessons]);

  const handleSaveStaticUi = async () => {
    setSavingUi(true);
    try {
      const res = await saveVideoUiTextsToSheets(adminToken, uiTexts);
      onNotice(res.success ? 'success' : 'error', res.message);
    } finally {
      setSavingUi(false);
    }
  };

  const handleAutoTranslateStaticUi = async () => {
    setPortalAuthContext({ adminToken });
    const targets = VIDEO_UI_TEXT_METADATA.filter((m) => {
      const row = uiTexts[m.key];
      return Boolean(row?.ar?.trim()) && (!row?.en?.trim() || !row?.th?.trim());
    });
    if (targets.length === 0) {
      onNotice('success', 'جميع النصوص الثابتة لمشغّل الفيديو مترجمة بالفعل.');
      return;
    }
    setTranslatingUi(true);
    try {
      const next: VideoUiTextsMap = { ...uiTexts };
      for (const meta of targets) {
        const row = next[meta.key] || { ar: '', en: '', th: '' };
        const tr = await translateSingleWithAI(row.ar, '/api/portal', 'ar');
        next[meta.key] = {
          ar: row.ar,
          en: row.en?.trim() || tr.en || '',
          th: row.th?.trim() || tr.th || '',
        };
      }
      setUiTexts(next);
      onNotice('success', `تمت ترجمة ${targets.length} نصاً. اضغط حفظ لتثبيت التعديلات.`);
    } catch {
      onNotice('error', 'تعذر إتمام الترجمة التلقائية. تأكد من صلاحية المشرف.');
    } finally {
      setTranslatingUi(false);
    }
  };

  const renderModeSwitcher = () => (
    <div className="bg-white rounded-2xl border border-slate-200 p-2 flex flex-wrap items-center gap-2">
      <button
        type="button"
        onClick={() => setPanelMode('dynamic')}
        className={`flex-1 min-w-[200px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
          panelMode === 'dynamic'
            ? 'bg-slate-900 text-white'
            : 'bg-slate-50 text-slate-700 hover:bg-slate-100'
        }`}
      >
        <Film className="w-3.5 h-3.5" />
        <span>النصوص المتغيرة (الدروس والأسئلة والدبلجة)</span>
        {dynamicMissingCount > 0 && (
          <span
            className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${
              panelMode === 'dynamic'
                ? 'bg-amber-400 text-slate-950'
                : 'bg-amber-100 text-amber-800'
            }`}
          >
            {dynamicMissingCount} ناقص
          </span>
        )}
      </button>
      <button
        type="button"
        onClick={() => setPanelMode('static')}
        className={`flex-1 min-w-[200px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
          panelMode === 'static'
            ? 'bg-indigo-600 text-white'
            : 'bg-slate-50 text-slate-700 hover:bg-slate-100'
        }`}
      >
        <Type className="w-3.5 h-3.5" />
        <span>النصوص الثابتة (واجهة المشغّل)</span>
        {staticMissingCount > 0 && (
          <span
            className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${
              panelMode === 'static'
                ? 'bg-amber-300 text-slate-950'
                : 'bg-amber-100 text-amber-800'
            }`}
          >
            {staticMissingCount} ناقص
          </span>
        )}
      </button>
    </div>
  );

  if (panelMode === 'static') {
    const visibleItems = VIDEO_UI_TEXT_METADATA.filter((m) => {
      if (!showOnlyMissingUi) return true;
      const row = uiTexts[m.key];
      return !row?.en?.trim() || !row?.th?.trim();
    });
    const groups = Array.from(new Set(visibleItems.map((m) => m.group)));

    return (
      <div className="space-y-4">
        {renderModeSwitcher()}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-5">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div className="space-y-0.5">
              <h3 className="text-sm sm:text-base font-bold text-slate-900 flex items-center gap-2">
                <Type className="w-4 h-4 text-indigo-600" />
                <span>ترجمة أزرار ونصوص مشغّل الفيديو الثابتة</span>
              </h3>
              <p className="text-xs text-slate-500">
                تتغير هذه النصوص تلقائياً داخل مشغّل الفيديو حسب لغة المشترك (عربي / إنجليزي / تايلاندي) وتُحفظ داخل نفس إعدادات النظام بدون أوراق إضافية.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setShowOnlyMissingUi((v) => !v)}
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-bold cursor-pointer transition-colors ${
                  showOnlyMissingUi
                    ? 'bg-amber-100 border-amber-300 text-amber-900'
                    : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                <Filter className="w-3.5 h-3.5" />
                <span>عرض غير المترجم فقط</span>
              </button>
              <button
                type="button"
                disabled={translatingUi}
                onClick={() => void handleAutoTranslateStaticUi()}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                {translatingUi ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                <span>{translatingUi ? 'جاري الترجمة...' : 'ترجمة غير المترجم تلقائياً'}</span>
              </button>
              <button
                type="button"
                disabled={savingUi}
                onClick={() => void handleSaveStaticUi()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                {savingUi ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                <span>{savingUi ? 'جاري الحفظ...' : 'حفظ ترجمات الواجهة'}</span>
              </button>
            </div>
          </div>

          {visibleItems.length === 0 ? (
            <div className="py-10 text-center text-sm font-semibold text-emerald-700 bg-emerald-50 rounded-xl border border-emerald-200">
              ممتاز! جميع النصوص الثابتة لمشغّل الفيديو مترجمة إلى الإنجليزية والتايلاندية.
            </div>
          ) : (
            <div className="space-y-5">
              {groups.map((grp) => (
                <div key={grp} className="space-y-2.5">
                  <h4 className="text-xs font-extrabold text-slate-800 border-b border-slate-100 pb-1.5">
                    {grp}
                  </h4>
                  <div className="space-y-2.5">
                    {visibleItems
                      .filter((m) => m.group === grp)
                      .map((meta) => {
                        const row = uiTexts[meta.key] || { ar: '', en: '', th: '' };
                        const missing = !row.en.trim() || !row.th.trim();
                        return (
                          <div
                            key={meta.key}
                            className={`p-3 rounded-xl border space-y-2 ${
                              missing
                                ? 'bg-amber-50/60 border-amber-200'
                                : 'bg-slate-50/70 border-slate-200'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2 text-[11px]">
                              <span className="font-bold text-slate-800">{meta.labelAr}</span>
                              {missing && (
                                <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 font-bold text-[10px]">
                                  بحاجة لترجمة
                                </span>
                              )}
                            </div>
                            <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                              <input
                                type="text"
                                dir="rtl"
                                value={row.ar}
                                onChange={(e) =>
                                  setUiTexts((prev) => ({
                                    ...prev,
                                    [meta.key]: { ...row, ar: e.target.value },
                                  }))
                                }
                                placeholder="العربية"
                                className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs"
                              />
                              <input
                                type="text"
                                dir="ltr"
                                value={row.en}
                                onChange={(e) =>
                                  setUiTexts((prev) => ({
                                    ...prev,
                                    [meta.key]: { ...row, en: e.target.value },
                                  }))
                                }
                                placeholder="English"
                                className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs"
                              />
                              <input
                                type="text"
                                dir="ltr"
                                value={row.th}
                                onChange={(e) =>
                                  setUiTexts((prev) => ({
                                    ...prev,
                                    [meta.key]: { ...row, th: e.target.value },
                                  }))
                                }
                                placeholder="ไทย (Thai)"
                                className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs"
                              />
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
    );
  }

  if (lessons.length === 0 || !draft) {
    return (
      <div className="space-y-4">
        {renderModeSwitcher()}
        <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-sm text-slate-500">
          أضف درس فيديو تفاعلي أولاً من تبويب «دروس الفيديو والأسئلة» لتتمكن من ترجمته أو إضافة روابط دبلجة وترجمة له.
        </div>
      </div>
    );
  }

  const locData = ensureLocale(draft, locale);

  const updateLocaleField = <K extends keyof VideoLessonTranslationLocale>(
    field: K,
    value: VideoLessonTranslationLocale[K]
  ) => {
    setDraft((prev) => {
      if (!prev) return prev;
      const current = ensureLocale(prev, locale);
      return {
        ...prev,
        translations: {
          ...(prev.translations || {}),
          [locale]: {
            ...current,
            [field]: value,
          },
        },
      };
    });
  };

  const updateQuestionTrans = (
    listKey: 'questions' | 'audioQuestions',
    qId: string,
    patch: Partial<VideoQuestionTranslation>
  ) => {
    setDraft((prev) => {
      if (!prev) return prev;
      const current = ensureLocale(prev, locale);
      const map = { ...(current[listKey] || {}) };
      map[qId] = { ...(map[qId] || {}), ...patch };
      return {
        ...prev,
        translations: {
          ...(prev.translations || {}),
          [locale]: {
            ...current,
            [listKey]: map,
          },
        },
      };
    });
  };

  const handleUpload = async (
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
        onNotice('success', 'تم رفع الملف بنجاح.');
      } else {
        onNotice('error', res.error || 'تعذر رفع الملف.');
      }
    } finally {
      setUploadingField(null);
    }
  };

  const handleAutoTranslateBasic = async () => {
    setPortalAuthContext({ adminToken });
    setTranslatingPart('basic');
    try {
      const nextLoc: VideoLessonTranslationLocale = { ...ensureLocale(draft, locale) };
      const pick = (tr: { en: string; th: string }) => (locale === 'en' ? tr.en : tr.th);

      if (draft.title.trim()) {
        nextLoc.title = pick(await translateSingleWithAI(draft.title, '/api/portal', 'ar'));
      }
      if (draft.topic.trim()) {
        nextLoc.topic = pick(await translateSingleWithAI(draft.topic, '/api/portal', 'ar'));
      }
      if (draft.instruction?.trim()) {
        nextLoc.instruction = pick(await translateSingleWithAI(draft.instruction, '/api/portal', 'ar'));
      }
      if (draft.uploadTitle?.trim()) {
        nextLoc.uploadTitle = pick(await translateSingleWithAI(draft.uploadTitle, '/api/portal', 'ar'));
      }

      setDraft((prev) =>
        prev
          ? {
              ...prev,
              translations: {
                ...(prev.translations || {}),
                [locale]: nextLoc,
              },
            }
          : prev
      );
      onNotice('success', `تمت ترجمة البيانات الأساسية إلى ${LOCALE_LABELS[locale].name}. اضغط حفظ لتثبيت التعديلات.`);
    } catch {
      onNotice('error', 'تعذر ترجمة البيانات الأساسية حالياً.');
    } finally {
      setTranslatingPart(null);
    }
  };

  const handleAutoTranslateQuestions = async () => {
    if (draft.questions.length === 0 && draft.audioQuestions.length === 0) {
      onNotice('error', 'لا توجد أسئلة فيديو أو أسئلة صوت في هذا الدرس لترجمتها.');
      return;
    }
    setPortalAuthContext({ adminToken });
    setTranslatingPart('questions');
    try {
      const nextLoc: VideoLessonTranslationLocale = { ...ensureLocale(draft, locale) };
      const pick = (tr: { en: string; th: string }) => (locale === 'en' ? tr.en : tr.th);

      const translateList = async (list: VideoTimestampQuestion[]) => {
        const out: Record<string, VideoQuestionTranslation> = {};
        for (const q of list) {
          const qText = q.question.trim()
            ? pick(await translateSingleWithAI(q.question, '/api/portal', 'ar'))
            : '';
          const opts: string[] = [];
          for (const opt of q.options) {
            opts.push(opt.trim() ? pick(await translateSingleWithAI(opt, '/api/portal', 'ar')) : '');
          }
          const ansIdx = q.options.findIndex((o) => o === q.correctAnswer);
          const correctAnswer =
            ansIdx >= 0 && opts[ansIdx]
              ? opts[ansIdx]
              : q.correctAnswer.trim()
                ? pick(await translateSingleWithAI(q.correctAnswer, '/api/portal', 'ar'))
                : '';
          out[q.id] = { question: qText, options: opts, correctAnswer };
        }
        return out;
      };

      if (draft.questions.length > 0) {
        nextLoc.questions = await translateList(draft.questions);
      }
      if (draft.audioQuestions.length > 0) {
        nextLoc.audioQuestions = await translateList(draft.audioQuestions);
      }

      setDraft((prev) =>
        prev
          ? {
              ...prev,
              translations: {
                ...(prev.translations || {}),
                [locale]: nextLoc,
              },
            }
          : prev
      );
      onNotice('success', `تمت ترجمة الأسئلة والخيارات إلى ${LOCALE_LABELS[locale].name}. اضغط حفظ لتثبيت التعديلات.`);
    } catch {
      onNotice('error', 'تعذر ترجمة الأسئلة والخيارات حالياً.');
    } finally {
      setTranslatingPart(null);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const ok = await onSaveLesson(draft);
      if (ok) {
        onNotice('success', 'تم حفظ ترجمات وروابط الدبلجة الخاصة بدرس الفيديو.');
      }
    } finally {
      setSaving(false);
    }
  };

  const renderQuestionsSection = (
    listKey: 'questions' | 'audioQuestions',
    heading: string
  ) => {
    const list = draft[listKey];
    if (list.length === 0) return null;
    const tMap = locData[listKey] || {};
    return (
      <div className="space-y-3 pt-4 border-t border-slate-100">
        <h4 className="text-xs font-bold text-slate-800">{heading} ({list.length})</h4>
        {list.map((q, idx) => {
          const qt = tMap[q.id] || {};
          const opts = Array.isArray(qt.options) ? qt.options : q.options.map(() => '');
          return (
            <div
              key={q.id}
              className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5"
            >
              <div className="flex items-center justify-between gap-2 text-[11px] font-bold text-slate-600">
                <span>سؤال {idx + 1} (عند الثانية {q.time})</span>
                <span className="text-slate-400 truncate max-w-[60%]">الأصل: {q.question}</span>
              </div>
              <input
                type="text"
                dir="ltr"
                value={qt.question || ''}
                onChange={(e) => updateQuestionTrans(listKey, q.id, { question: e.target.value })}
                placeholder={`Translated question (${LOCALE_LABELS[locale].badge})`}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs"
              />
              {q.options.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {q.options.map((origOpt, oi) => (
                    <div key={`${q.id}_o_${oi}`} className="space-y-0.5">
                      <span className="text-[10px] text-slate-500 block truncate">
                        خيار {oi + 1}: {origOpt}
                        {origOpt === q.correctAnswer ? ' ✓' : ''}
                      </span>
                      <input
                        type="text"
                        dir="ltr"
                        value={opts[oi] || ''}
                        onChange={(e) => {
                          const nextOpts = q.options.map((_, k) =>
                            k === oi ? e.target.value : opts[k] || ''
                          );
                          const patch: Partial<VideoQuestionTranslation> = { options: nextOpts };
                          if (origOpt === q.correctAnswer) {
                            patch.correctAnswer = e.target.value;
                          }
                          updateQuestionTrans(listKey, q.id, patch);
                        }}
                        placeholder={`Option ${oi + 1}`}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs"
                      />
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {renderModeSwitcher()}
      <form onSubmit={handleSave} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-5">
      {/* Header & Lesson Selector */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-slate-100 pb-4">
        <div className="space-y-0.5">
          <h3 className="text-sm sm:text-base font-bold text-slate-900 flex items-center gap-2">
            <Languages className="w-4 h-4 text-indigo-600" />
            <span>الترجمة والدبلجة الخاصة بالفيديو التفاعلي</span>
          </h3>
          <p className="text-xs text-slate-500">
            يمكنك إضافة رابط فيديو مدبلج خاص بكل لغة (يوتيوب أو خارجي)، أو ملف ترجمة نصية (.vtt)، أو صوت شرح مترجم.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
          >
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            <span>{saving ? 'جاري الحفظ...' : 'حفظ الترجمة والدبلجة'}</span>
          </button>
        </div>
      </div>

      {/* Lesson picker + Locale tabs */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 items-end">
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">اختر درس الفيديو</label>
          <select
            value={selectedId}
            onChange={(e) => setSelectedId(e.target.value)}
            className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold"
          >
            {lessons.map((l) => (
              <option key={l.id} value={l.id}>
                {l.topic ? `[${l.topic}] ` : ''}{l.title}
              </option>
            ))}
          </select>
        </div>
        <div className="flex items-center gap-2">
          {(['en', 'th'] as TargetLocale[]).map((code) => (
            <button
              key={code}
              type="button"
              onClick={() => setLocale(code)}
              className={`flex-1 px-3 py-2 rounded-xl border text-xs font-bold cursor-pointer transition-colors ${
                locale === code
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {LOCALE_LABELS[code].name}
            </button>
          ))}
        </div>
      </div>

      {/* Arabic Default Subtitle (.vtt) */}
      <div className="p-3.5 rounded-xl bg-amber-50/70 border border-amber-200/80 space-y-1.5">
        <label className="text-xs font-bold text-amber-900 flex items-center gap-1.5">
          <Captions className="w-3.5 h-3.5" />
          <span>ملف الترجمة النصية العربي الافتراضي (.vtt) — اختياري للفيديو الخارجي</span>
        </label>
        <input
          type="url"
          dir="ltr"
          value={draft.subtitleUrl || ''}
          onChange={(e) => setDraft((p) => (p ? { ...p, subtitleUrl: e.target.value } : p))}
          placeholder="https://.../subtitles-ar.vtt"
          className="w-full px-3 py-2 rounded-lg border border-amber-200 bg-white text-xs font-mono"
        />
      </div>

      {/* Localized Dubbing Video, Audio & Subtitles */}
      <div className="p-4 rounded-2xl bg-sky-50/60 border border-sky-200/80 space-y-3">
        <div className="text-xs font-extrabold text-sky-950 flex items-center gap-1.5">
          <Film className="w-4 h-4 text-sky-700" />
          <span>الفيديو المدبلج والصوت والترجمة النصية للغة {LOCALE_LABELS[locale].name}</span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div className="md:col-span-2 space-y-1">
            <label className="block text-[11px] font-semibold text-slate-700">
              رابط فيديو بديل/مدبلج لهذه اللغة (YouTube أو MP4 / Drive / Cloudinary)
            </label>
            <input
              type="url"
              dir="ltr"
              value={locData.videoUrl || ''}
              onChange={(e) => updateLocaleField('videoUrl', e.target.value)}
              placeholder={draft.videoUrl || 'https://youtube.com/... or https://.../video.mp4'}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-mono"
            />
            <p className="text-[10px] text-slate-500">
              إذا تُرك فارغاً، يُشغَّل الفيديو العربي مع تفعيل ترجمة يوتيوب التلقائية (`cc_lang_pref`) إن توفرت.
            </p>
          </div>
          <div className="space-y-1">
            <label className="text-[11px] font-semibold text-slate-700 flex items-center gap-1">
              <Captions className="w-3.5 h-3.5 text-slate-500" />
              <span>ملف ترجمة نصية (.vtt) للفيديو الخارجي</span>
            </label>
            <input
              type="url"
              dir="ltr"
              value={locData.subtitleUrl || ''}
              onChange={(e) => updateLocaleField('subtitleUrl', e.target.value)}
              placeholder={`https://.../subtitles-${locale}.vtt`}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-mono"
            />
          </div>
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2">
              <label className="text-[11px] font-semibold text-slate-700 flex items-center gap-1">
                <Headphones className="w-3.5 h-3.5 text-slate-500" />
                <span>صوت شرح بديل لهذه اللغة</span>
              </label>
              {onUploadMedia && (
                <label className="inline-flex items-center gap-1 text-[10px] font-bold text-sky-700 hover:text-sky-900 cursor-pointer">
                  <Upload className="w-3 h-3" />
                  <span>{uploadingField === 'explainSound' ? 'جاري الرفع...' : 'رفع صوت'}</span>
                  <input
                    type="file"
                    accept="audio/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.target.value = '';
                      if (f) void handleUpload(f, 'explainSound', (url) => updateLocaleField('explainSound', url));
                    }}
                  />
                </label>
              )}
            </div>
            <input
              type="url"
              dir="ltr"
              value={locData.explainSound || ''}
              onChange={(e) => updateLocaleField('explainSound', e.target.value)}
              placeholder="https://.../explain-audio.mp3"
              className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-mono"
            />
            <QuickAudioAction
              adminToken={adminToken}
              textToRead={draft.instruction || draft.title || ''}
              translationText={locData.instruction || ''}
              onTranslationChange={(val) => updateLocaleField('instruction', val)}
              defaultSpeakMode="translation_only"
              lang={locale}
              audioUrl={locData.explainSound || ''}
              filePrefix={`vid_${draft.id}_explain`}
              onAudioSaved={(url) => updateLocaleField('explainSound', url)}
            />
          </div>
          <div className="md:col-span-2 pt-2 border-t border-sky-200/70">
            <label className="block text-[11px] font-semibold text-slate-700 mb-1.5">
              وضع عرض النص للغة {LOCALE_LABELS[locale].name}
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => updateLocaleField('keepArabicText', false)}
                className={`px-3 py-2 rounded-xl border text-[11px] font-bold text-right cursor-pointer transition-colors ${
                  !locData.keepArabicText
                    ? 'bg-sky-700 text-white border-sky-700'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                عرض النص مترجماً + صوت اللغة
              </button>
              <button
                type="button"
                onClick={() => updateLocaleField('keepArabicText', true)}
                className={`px-3 py-2 rounded-xl border text-[11px] font-bold text-right cursor-pointer transition-colors ${
                  Boolean(locData.keepArabicText)
                    ? 'bg-emerald-700 text-white border-emerald-700'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                تثبيت النص العربي + صوت اللغة فقط
              </button>
            </div>
            <p className="text-[10px] text-slate-500 mt-1">
              عند اختيار «تثبيت النص العربي»، يبقى عنوان الدرس والتعليمات والأسئلة باللغة العربية بينما يعمل صوت الشرح والفيديو المدبلج حسب لغة المشترك.
            </p>
          </div>
        </div>
      </div>

      {/* Section 1: Basic Info Translations */}
      <div className="p-4 rounded-2xl border border-slate-200 bg-slate-50/50 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 pb-2.5">
          <div>
            <h4 className="text-xs font-extrabold text-slate-900">القسم الأول: ترجمة البيانات الأساسية</h4>
            <p className="text-[10px] text-slate-500">العنوان، الموضوع، التعليمات، وعنوان رفع الواجب</p>
          </div>
          <button
            type="button"
            disabled={translatingPart !== null}
            onClick={() => void handleAutoTranslateBasic()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-[11px] font-bold cursor-pointer disabled:opacity-50"
          >
            {translatingPart === 'basic' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
            <span>{translatingPart === 'basic' ? 'جاري ترجمة الأساسية...' : `ترجمة البيانات الأساسية (${LOCALE_LABELS[locale].badge})`}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1">
            <label className="block text-[11px] font-semibold text-slate-700">
              عنوان الدرس <span className="text-slate-400">({draft.title})</span>
            </label>
            <input
              type="text"
              dir="ltr"
              value={locData.title || ''}
              onChange={(e) => updateLocaleField('title', e.target.value)}
              placeholder={`Lesson title (${LOCALE_LABELS[locale].badge})`}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs"
            />
          </div>
          <div className="space-y-1">
            <label className="block text-[11px] font-semibold text-slate-700">
              الموضوع / الوحدة <span className="text-slate-400">({draft.topic || '—'})</span>
            </label>
            <input
              type="text"
              dir="ltr"
              value={locData.topic || ''}
              onChange={(e) => updateLocaleField('topic', e.target.value)}
              placeholder={`Topic (${LOCALE_LABELS[locale].badge})`}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs"
            />
          </div>
          <div className="sm:col-span-2 space-y-1">
            <label className="block text-[11px] font-semibold text-slate-700">
              التعليمات <span className="text-slate-400">({draft.instruction || '—'})</span>
            </label>
            <textarea
              dir="ltr"
              rows={2}
              value={locData.instruction || ''}
              onChange={(e) => updateLocaleField('instruction', e.target.value)}
              placeholder={`Lesson instructions (${LOCALE_LABELS[locale].badge})`}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs"
            />
          </div>
          <div className="space-y-1">
            <label className="block text-[11px] font-semibold text-slate-700">
              عنوان رفع الواجب <span className="text-slate-400">({draft.uploadTitle || '—'})</span>
            </label>
            <input
              type="text"
              dir="ltr"
              value={locData.uploadTitle || ''}
              onChange={(e) => updateLocaleField('uploadTitle', e.target.value)}
              placeholder={`Upload homework title (${LOCALE_LABELS[locale].badge})`}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs"
            />
          </div>
        </div>
      </div>

      {/* Section 2: Questions & Options Translations */}
      {(draft.questions.length > 0 || draft.audioQuestions.length > 0) && (
        <div className="p-4 rounded-2xl border border-slate-200 bg-slate-50/50 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 pb-2.5">
            <div>
              <h4 className="text-xs font-extrabold text-slate-900">القسم الثاني: ترجمة الأسئلة والخيارات</h4>
              <p className="text-[10px] text-slate-500">أسئلة التوقف في الفيديو وأسئلة الشرح الصوتي مع جميع خياراتها</p>
            </div>
            <button
              type="button"
              disabled={translatingPart !== null}
              onClick={() => void handleAutoTranslateQuestions()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-sky-50 hover:bg-sky-100 text-sky-700 border border-sky-200 text-[11px] font-bold cursor-pointer disabled:opacity-50"
            >
              {translatingPart === 'questions' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
              <span>{translatingPart === 'questions' ? 'جاري ترجمة الأسئلة...' : `ترجمة الأسئلة والخيارات (${LOCALE_LABELS[locale].badge})`}</span>
            </button>
          </div>
          {renderQuestionsSection('questions', 'ترجمة أسئلة التوقف في الفيديو')}
          {renderQuestionsSection('audioQuestions', 'ترجمة أسئلة الشرح الصوتي')}
        </div>
      )}
      </form>
    </div>
  );
}
