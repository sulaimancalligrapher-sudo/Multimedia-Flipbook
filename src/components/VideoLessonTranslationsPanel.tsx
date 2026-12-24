import React, { useEffect, useState } from 'react';
import {
  Captions,
  Film,
  Headphones,
  Languages,
  Loader2,
  Save,
  Sparkles,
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
  const [selectedId, setSelectedId] = useState<string>(() => lessons[0]?.id || '');
  const [locale, setLocale] = useState<TargetLocale>('en');
  const [draft, setDraft] = useState<VideoLesson | null>(() => lessons[0] || null);
  const [saving, setSaving] = useState(false);
  const [translating, setTranslating] = useState(false);
  const [uploadingField, setUploadingField] = useState<string | null>(null);

  useEffect(() => {
    setPortalAuthContext({ adminToken });
  }, [adminToken]);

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

  if (lessons.length === 0 || !draft) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-sm text-slate-500">
        أضف درس فيديو تفاعلي أولاً من تبويب «دروس الفيديو والأسئلة» لتتمكن من ترجمته أو إضافة روابط دبلجة وترجمة له.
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

  const handleAutoTranslateAll = async () => {
    setPortalAuthContext({ adminToken });
    setTranslating(true);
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
      onNotice('success', `تمت الترجمة التلقائية إلى ${LOCALE_LABELS[locale].name}. اضغط حفظ لتثبيت التعديلات.`);
    } catch {
      onNotice('error', 'تعذر إتمام الترجمة التلقائية. تأكد من صلاحية المشرف وتحديث كود Apps Script.');
    } finally {
      setTranslating(false);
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
            type="button"
            disabled={translating}
            onClick={() => void handleAutoTranslateAll()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-xs font-bold cursor-pointer disabled:opacity-50"
          >
            {translating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
            <span>{translating ? 'جاري الترجمة...' : `ترجمة النصوص تلقائياً (${LOCALE_LABELS[locale].badge})`}</span>
          </button>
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
          </div>
        </div>
      </div>

      {/* Text Fields */}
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
            className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs"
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
            className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs"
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
            className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs"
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
            className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs"
          />
        </div>
      </div>

      {/* Question Translations */}
      {renderQuestionsSection('questions', 'ترجمة أسئلة التوقف في الفيديو')}
      {renderQuestionsSection('audioQuestions', 'ترجمة أسئلة الشرح الصوتي')}
    </form>
  );
}
