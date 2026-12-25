import React, { useEffect, useMemo, useState } from 'react';
import { Filter, Layers, Loader2, Save, Sparkles, Type } from 'lucide-react';
import { setPortalAuthContext } from '../portal/bridge/portalApi';
import { translateSingleWithAI } from '../portal/bridge/translations';
import {
  EXERCISE_MODULE_LABELS,
  EXERCISE_STATIC_METADATA,
  fetchExerciseTrFromSheets,
  getExerciseTrLocal,
  saveExerciseTrToSheets,
  type ExerciseDynamicItem,
  type ExerciseModuleKey,
  type ExerciseTranslationsData,
} from '../utils/exerciseTranslations';

interface ExerciseTranslationsPanelProps {
  moduleKey: ExerciseModuleKey;
  adminToken: string;
  dynamicItems: ExerciseDynamicItem[];
  darkTheme?: boolean;
  onNotice?: (type: 'success' | 'error', text: string) => void;
}

export default function ExerciseTranslationsPanel({
  moduleKey,
  adminToken,
  dynamicItems,
  darkTheme = false,
  onNotice,
}: ExerciseTranslationsPanelProps) {
  const [mode, setMode] = useState<'static' | 'dynamic'>('static');
  const [data, setData] = useState<ExerciseTranslationsData>(() =>
    getExerciseTrLocal(moduleKey)
  );
  const [onlyMissing, setOnlyMissing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [translating, setTranslating] = useState(false);
  const [localMsg, setLocalMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    setPortalAuthContext({ adminToken });
  }, [adminToken]);

  useEffect(() => {
    let cancelled = false;
    fetchExerciseTrFromSheets(moduleKey)
      .then((loaded) => {
        if (!cancelled) setData(loaded);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [moduleKey]);

  const notify = (type: 'success' | 'error', text: string) => {
    if (onNotice) onNotice(type, text);
    setLocalMsg({ type, text });
    window.setTimeout(() => setLocalMsg(null), 5000);
  };

  const staticMeta = EXERCISE_STATIC_METADATA[moduleKey];

  const staticMissingCount = useMemo(
    () =>
      staticMeta.filter((m) => {
        const row = data.staticTexts[m.key];
        return !row?.en?.trim() || !row?.th?.trim();
      }).length,
    [staticMeta, data.staticTexts]
  );

  const dynamicMissingCount = useMemo(
    () =>
      dynamicItems.filter((item) => {
        if (!item.ar.trim()) return false;
        const row = data.dynamicTexts[item.key];
        return !row?.en?.trim() || !row?.th?.trim();
      }).length,
    [dynamicItems, data.dynamicTexts]
  );

  const handleSave = async () => {
    setSaving(true);
    try {
      const res = await saveExerciseTrToSheets(adminToken, moduleKey, data);
      notify(res.success ? 'success' : 'error', res.message);
    } finally {
      setSaving(false);
    }
  };

  const handleAutoTranslate = async () => {
    setPortalAuthContext({ adminToken });
    setTranslating(true);
    try {
      if (mode === 'static') {
        const targets = staticMeta.filter((m) => {
          const row = data.staticTexts[m.key];
          return Boolean(row?.ar?.trim()) && (!row?.en?.trim() || !row?.th?.trim());
        });
        if (targets.length === 0) {
          notify('success', 'جميع النصوص الثابتة مترجمة بالفعل.');
          return;
        }
        const nextStatic = { ...data.staticTexts };
        for (const m of targets) {
          const row = nextStatic[m.key] || { ar: '', en: '', th: '' };
          const tr = await translateSingleWithAI(row.ar, '/api/portal', 'ar');
          nextStatic[m.key] = {
            ar: row.ar,
            en: row.en?.trim() || tr.en || '',
            th: row.th?.trim() || tr.th || '',
          };
        }
        setData((prev) => ({ ...prev, staticTexts: nextStatic }));
        notify('success', `تمت ترجمة ${targets.length} نصاً. اضغط حفظ لتثبيت التعديلات.`);
      } else {
        const targets = dynamicItems.filter((it) => {
          if (!it.ar.trim()) return false;
          const row = data.dynamicTexts[it.key];
          return !row?.en?.trim() || !row?.th?.trim();
        });
        if (targets.length === 0) {
          notify('success', 'جميع النصوص المتغيرة مترجمة بالفعل.');
          return;
        }
        const nextDyn = { ...data.dynamicTexts };
        for (const it of targets) {
          const row = nextDyn[it.key] || { ar: it.ar, en: '', th: '' };
          const tr = await translateSingleWithAI(it.ar, '/api/portal', 'ar');
          nextDyn[it.key] = {
            ar: it.ar,
            en: row.en?.trim() || tr.en || '',
            th: row.th?.trim() || tr.th || '',
          };
        }
        setData((prev) => ({ ...prev, dynamicTexts: nextDyn }));
        notify('success', `تمت ترجمة ${targets.length} عنصراً. اضغط حفظ لتثبيت التعديلات.`);
      }
    } catch {
      notify('error', 'تعذر إتمام الترجمة التلقائية. تأكد من صلاحية المشرف.');
    } finally {
      setTranslating(false);
    }
  };

  const cardCls = darkTheme
    ? 'bg-slate-900 border-slate-700 text-slate-100'
    : 'bg-white border-slate-200 text-slate-900';
  const subTextCls = darkTheme ? 'text-slate-400' : 'text-slate-500';
  const inputCls = darkTheme
    ? 'bg-slate-950 border-slate-700 text-slate-100 placeholder:text-slate-500'
    : 'bg-white border-slate-200 text-slate-900';

  const visibleStatic = staticMeta.filter((m) => {
    if (!onlyMissing) return true;
    const row = data.staticTexts[m.key];
    return !row?.en?.trim() || !row?.th?.trim();
  });
  const staticGroups = Array.from(new Set(visibleStatic.map((m) => m.group)));

  const visibleDynamic = dynamicItems.filter((it) => {
    if (!onlyMissing) return true;
    if (!it.ar.trim()) return false;
    const row = data.dynamicTexts[it.key];
    return !row?.en?.trim() || !row?.th?.trim();
  });
  const dynamicGroups = Array.from(new Set(visibleDynamic.map((it) => it.group)));

  return (
    <div className="space-y-4" dir="rtl">
      {/* Sub-mode switcher: Static vs Dynamic */}
      <div className={`rounded-2xl border p-2 flex flex-wrap items-center gap-2 ${cardCls}`}>
        <button
          type="button"
          onClick={() => setMode('static')}
          className={`flex-1 min-w-[190px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
            mode === 'static'
              ? 'bg-indigo-600 text-white'
              : darkTheme
              ? 'bg-slate-800 text-slate-200 hover:bg-slate-700'
              : 'bg-slate-50 text-slate-700 hover:bg-slate-100'
          }`}
        >
          <Type className="w-3.5 h-3.5" />
          <span>النصوص الثابتة (أزرار والواجهة)</span>
          {staticMissingCount > 0 && (
            <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-300 text-slate-950">
              {staticMissingCount} ناقص
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setMode('dynamic')}
          className={`flex-1 min-w-[190px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
            mode === 'dynamic'
              ? 'bg-slate-900 text-white border border-slate-600'
              : darkTheme
              ? 'bg-slate-800 text-slate-200 hover:bg-slate-700'
              : 'bg-slate-50 text-slate-700 hover:bg-slate-100'
          }`}
        >
          <Layers className="w-3.5 h-3.5" />
          <span>النصوص المتغيرة (الدروس والأسئلة)</span>
          {dynamicMissingCount > 0 && (
            <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-300 text-slate-950">
              {dynamicMissingCount} ناقص
            </span>
          )}
        </button>
      </div>

      {localMsg && (
        <div
          className={`px-4 py-2.5 rounded-xl border text-xs font-bold ${
            localMsg.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          {localMsg.text}
        </div>
      )}

      {/* Main Editor Card */}
      <div className={`rounded-2xl border p-5 space-y-5 ${cardCls}`}>
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-slate-200/20 pb-4">
          <div className="space-y-0.5">
            <h3 className="text-sm sm:text-base font-bold">
              ترجمة {EXERCISE_MODULE_LABELS[moduleKey]} —{' '}
              {mode === 'static' ? 'النصوص الثابتة' : 'النصوص المتغيرة'}
            </h3>
            <p className={`text-xs ${subTextCls}`}>
              تُحفظ تلقائياً داخل إعدادات النظام بدون إضافة أي أوراق جديدة وتظهر فوراً حسب لغة المشترك.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setOnlyMissing((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-bold cursor-pointer ${
                onlyMissing
                  ? 'bg-amber-100 border-amber-300 text-amber-900'
                  : darkTheme
                  ? 'bg-slate-800 border-slate-600 text-slate-200'
                  : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Filter className="w-3.5 h-3.5" />
              <span>عرض غير المترجم فقط</span>
            </button>
            <button
              type="button"
              disabled={translating}
              onClick={() => void handleAutoTranslate()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              {translating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
              <span>{translating ? 'جاري الترجمة...' : 'ترجمة غير المترجم تلقائياً'}</span>
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSave()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              <span>{saving ? 'جاري الحفظ...' : 'حفظ الترجمات'}</span>
            </button>
          </div>
        </div>

        {mode === 'static' ? (
          visibleStatic.length === 0 ? (
            <div className="py-10 text-center text-sm font-semibold text-emerald-700 bg-emerald-50 rounded-xl border border-emerald-200">
              جميع النصوص الثابتة لهذا التمرين مترجمة بالكامل.
            </div>
          ) : (
            <div className="space-y-5">
              {staticGroups.map((grp) => (
                <div key={grp} className="space-y-2.5">
                  <h4 className="text-xs font-extrabold opacity-80">{grp}</h4>
                  {visibleStatic
                    .filter((m) => m.group === grp)
                    .map((meta) => {
                      const row = data.staticTexts[meta.key] || { ar: '', en: '', th: '' };
                      const missing = !row.en.trim() || !row.th.trim();
                      return (
                        <div
                          key={meta.key}
                          className={`p-3 rounded-xl border space-y-2 ${
                            missing
                              ? darkTheme
                                ? 'bg-amber-950/30 border-amber-700/60'
                                : 'bg-amber-50/70 border-amber-200'
                              : darkTheme
                              ? 'bg-slate-800/50 border-slate-700'
                              : 'bg-slate-50/80 border-slate-200'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 text-[11px]">
                            <span className="font-bold">{meta.labelAr}</span>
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
                                setData((prev) => ({
                                  ...prev,
                                  staticTexts: {
                                    ...prev.staticTexts,
                                    [meta.key]: { ...row, ar: e.target.value },
                                  },
                                }))
                              }
                              placeholder="العربية"
                              className={`px-2.5 py-1.5 rounded-lg border text-xs ${inputCls}`}
                            />
                            <input
                              type="text"
                              dir="ltr"
                              value={row.en}
                              onChange={(e) =>
                                setData((prev) => ({
                                  ...prev,
                                  staticTexts: {
                                    ...prev.staticTexts,
                                    [meta.key]: { ...row, en: e.target.value },
                                  },
                                }))
                              }
                              placeholder="English"
                              className={`px-2.5 py-1.5 rounded-lg border text-xs ${inputCls}`}
                            />
                            <input
                              type="text"
                              dir="ltr"
                              value={row.th}
                              onChange={(e) =>
                                setData((prev) => ({
                                  ...prev,
                                  staticTexts: {
                                    ...prev.staticTexts,
                                    [meta.key]: { ...row, th: e.target.value },
                                  },
                                }))
                              }
                              placeholder="ไทย (Thai)"
                              className={`px-2.5 py-1.5 rounded-lg border text-xs ${inputCls}`}
                            />
                          </div>
                        </div>
                      );
                    })}
                </div>
              ))}
            </div>
          )
        ) : dynamicItems.length === 0 ? (
          <div className={`py-10 text-center text-sm ${subTextCls}`}>
            لا توجد دروس أو عناوين مضافة في هذا التمرين بعد. بمجرد إضافة أي تمرين سيظهر هنا تلقائياً لترجمته.
          </div>
        ) : visibleDynamic.length === 0 ? (
          <div className="py-10 text-center text-sm font-semibold text-emerald-700 bg-emerald-50 rounded-xl border border-emerald-200">
            جميع النصوص المتغيرة لهذا التمرين مترجمة بالكامل.
          </div>
        ) : (
          <div className="space-y-5">
            {dynamicGroups.map((grp) => (
              <div key={grp} className="space-y-2.5">
                <h4 className="text-xs font-extrabold opacity-80">{grp}</h4>
                {visibleDynamic
                  .filter((it) => it.group === grp)
                  .map((it) => {
                    const row = data.dynamicTexts[it.key] || { ar: it.ar, en: '', th: '' };
                    const missing = !row.en.trim() || !row.th.trim();
                    return (
                      <div
                        key={it.key}
                        className={`p-3 rounded-xl border space-y-2 ${
                          missing
                            ? darkTheme
                              ? 'bg-amber-950/30 border-amber-700/60'
                              : 'bg-amber-50/70 border-amber-200'
                            : darkTheme
                            ? 'bg-slate-800/50 border-slate-700'
                            : 'bg-slate-50/80 border-slate-200'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 text-[11px]">
                          <span className="font-bold">
                            {it.labelAr}: <span className="opacity-70">{it.ar}</span>
                          </span>
                          {missing && (
                            <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 font-bold text-[10px]">
                              بحاجة لترجمة
                            </span>
                          )}
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                          <input
                            type="text"
                            dir="ltr"
                            value={row.en}
                            onChange={(e) =>
                              setData((prev) => ({
                                ...prev,
                                dynamicTexts: {
                                  ...prev.dynamicTexts,
                                  [it.key]: { ar: it.ar, en: e.target.value, th: row.th || '' },
                                },
                              }))
                            }
                            placeholder="English"
                            className={`px-2.5 py-1.5 rounded-lg border text-xs ${inputCls}`}
                          />
                          <input
                            type="text"
                            dir="ltr"
                            value={row.th}
                            onChange={(e) =>
                              setData((prev) => ({
                                ...prev,
                                dynamicTexts: {
                                  ...prev.dynamicTexts,
                                  [it.key]: { ar: it.ar, en: row.en || '', th: e.target.value },
                                },
                              }))
                            }
                            placeholder="ไทย (Thai)"
                            className={`px-2.5 py-1.5 rounded-lg border text-xs ${inputCls}`}
                          />
                        </div>
                      </div>
                    );
                  })}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
