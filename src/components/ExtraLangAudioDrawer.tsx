import { useEffect, useState } from 'react';
import { ChevronDown, ChevronUp, Languages, Loader2, Save } from 'lucide-react';
import QuickAudioAction from './QuickAudioAction';
import {
  fetchExerciseTrFromSheets,
  getExerciseTrLocal,
  saveExerciseTrLocal,
  saveExerciseTrToSheets,
  type ExerciseModuleKey,
  type ExerciseTranslationsData,
} from '../utils/exerciseTranslations';

interface ExtraLangAudioDrawerProps {
  adminToken: string;
  moduleKey: ExerciseModuleKey;
  itemKey: string;
  arabicText: string;
  filePrefix: string;
  defaultSpeakMode?: 'bilingual' | 'translation_only';
  dark?: boolean;
}

export default function ExtraLangAudioDrawer({
  adminToken,
  moduleKey,
  itemKey,
  arabicText,
  filePrefix,
  defaultSpeakMode = 'bilingual',
  dark = false,
}: ExtraLangAudioDrawerProps) {
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveMsg, setSaveMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [audEn, setAudEn] = useState('');
  const [audTh, setAudTh] = useState('');
  const [trEn, setTrEn] = useState('');
  const [trTh, setTrTh] = useState('');

  const audKey = `${itemKey}__aud`;
  const trKey = `${itemKey}__tr`;

  const applyFromData = (data: ExerciseTranslationsData) => {
    const a = data.dynamicTexts?.[audKey];
    const t = data.dynamicTexts?.[trKey];
    setAudEn(a?.en || '');
    setAudTh(a?.th || '');
    setTrEn(t?.en || '');
    setTrTh(t?.th || '');
  };

  useEffect(() => {
    applyFromData(getExerciseTrLocal(moduleKey));
  }, [moduleKey, itemKey]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    void fetchExerciseTrFromSheets(moduleKey).then((loaded) => {
      if (!cancelled) applyFromData(loaded);
    });
    return () => {
      cancelled = true;
    };
  }, [open, moduleKey, itemKey]);

  const persistValues = async (next: {
    audEn: string;
    audTh: string;
    trEn: string;
    trTh: string;
  }) => {
    setSaving(true);
    setSaveMsg(null);
    try {
      const current = await fetchExerciseTrFromSheets(moduleKey);
      const updated: ExerciseTranslationsData = {
        staticTexts: { ...current.staticTexts },
        dynamicTexts: {
          ...current.dynamicTexts,
          [audKey]: {
            ar: '',
            en: next.audEn.trim(),
            th: next.audTh.trim(),
          },
          [trKey]: {
            ar: '',
            en: next.trEn.trim(),
            th: next.trTh.trim(),
          },
        },
      };
      saveExerciseTrLocal(moduleKey, updated);
      if (adminToken.trim()) {
        const res = await saveExerciseTrToSheets(adminToken, moduleKey, updated);
        setSaveMsg({
          ok: res.success,
          text: res.success ? 'تم حفظ أصوات EN/TH ومزامنتها' : res.message,
        });
      } else {
        setSaveMsg({ ok: true, text: 'تم الحفظ محلياً' });
      }
    } catch {
      setSaveMsg({ ok: false, text: 'تعذرت المزامنة — تم الحفظ محلياً' });
    } finally {
      setSaving(false);
    }
  };

  const count = (audEn.trim() ? 1 : 0) + (audTh.trim() ? 1 : 0);

  return (
    <div
      className={`rounded-lg border transition-colors ${
        dark
          ? 'border-slate-700/80 bg-slate-900/60'
          : 'border-indigo-100 bg-indigo-50/40'
      }`}
    >
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 text-[11px] font-bold cursor-pointer ${
          dark ? 'text-indigo-300 hover:bg-slate-800/70' : 'text-indigo-800 hover:bg-indigo-50'
        }`}
      >
        <span className="inline-flex items-center gap-1.5">
          <Languages className="w-3.5 h-3.5" />
          <span>أصوات إضافية (EN / TH)</span>
          {count > 0 && (
            <span
              className={`px-1.5 py-0.5 rounded-full text-[9px] font-extrabold ${
                dark
                  ? 'bg-emerald-500/20 text-emerald-300'
                  : 'bg-emerald-100 text-emerald-800'
              }`}
            >
              {count}/2
            </span>
          )}
        </span>
        {open ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
      </button>

      {open && (
        <div
          className={`px-2.5 pb-2.5 pt-1.5 space-y-2.5 border-t ${
            dark ? 'border-slate-700/70' : 'border-indigo-100'
          }`}
        >
          {/* EN */}
          <div className="space-y-1">
            <label
              className={`block text-[10px] font-bold ${
                dark ? 'text-slate-300' : 'text-slate-700'
              }`}
            >
              الإنجليزية (EN)
            </label>
            <input
              type="text"
              dir="ltr"
              value={audEn}
              onChange={(e) => setAudEn(e.target.value)}
              placeholder="رابط الصوت الإنجليزي (يُملأ تلقائياً بعد التوليد)"
              className={`w-full rounded-lg border px-2 py-1 text-[10px] font-mono ${
                dark
                  ? 'border-slate-700 bg-slate-950 text-slate-200'
                  : 'border-slate-200 bg-white text-slate-700'
              }`}
            />
            <QuickAudioAction
              adminToken={adminToken}
              textToRead={arabicText}
              lang="en"
              audioUrl={audEn}
              translationText={trEn}
              onTranslationChange={setTrEn}
              defaultSpeakMode={defaultSpeakMode}
              filePrefix={`${filePrefix}_en`}
              onAudioSaved={(url) => {
                setAudEn(url);
                void persistValues({ audEn: url, audTh, trEn, trTh });
              }}
              compact
              dark={dark}
            />
          </div>

          {/* TH */}
          <div
            className={`space-y-1 pt-2 border-t ${
              dark ? 'border-slate-800' : 'border-indigo-100/80'
            }`}
          >
            <label
              className={`block text-[10px] font-bold ${
                dark ? 'text-slate-300' : 'text-slate-700'
              }`}
            >
              التايلندية (TH)
            </label>
            <input
              type="text"
              dir="ltr"
              value={audTh}
              onChange={(e) => setAudTh(e.target.value)}
              placeholder="رابط الصوت التايلندي (يُملأ تلقائياً بعد التوليد)"
              className={`w-full rounded-lg border px-2 py-1 text-[10px] font-mono ${
                dark
                  ? 'border-slate-700 bg-slate-950 text-slate-200'
                  : 'border-slate-200 bg-white text-slate-700'
              }`}
            />
            <QuickAudioAction
              adminToken={adminToken}
              textToRead={arabicText}
              lang="th"
              audioUrl={audTh}
              translationText={trTh}
              onTranslationChange={setTrTh}
              defaultSpeakMode={defaultSpeakMode}
              filePrefix={`${filePrefix}_th`}
              onAudioSaved={(url) => {
                setAudTh(url);
                void persistValues({ audEn, audTh: url, trEn, trTh });
              }}
              compact
              dark={dark}
            />
          </div>

          <div className="flex items-center justify-between gap-2 pt-1">
            {saveMsg ? (
              <span
                className={`text-[10px] font-medium ${
                  saveMsg.ok
                    ? dark
                      ? 'text-emerald-400'
                      : 'text-emerald-700'
                    : 'text-rose-500'
                }`}
              >
                {saveMsg.text}
              </span>
            ) : (
              <span className="text-[10px] text-slate-400">
                يُحفظ تلقائياً عند التوليد أو اضغط حفظ
              </span>
            )}
            <button
              type="button"
              disabled={saving}
              onClick={() => void persistValues({ audEn, audTh, trEn, trTh })}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[10px] font-bold cursor-pointer disabled:opacity-50 ${
                dark
                  ? 'bg-indigo-600 text-white hover:bg-indigo-500'
                  : 'bg-indigo-600 text-white hover:bg-indigo-700'
              }`}
            >
              {saving ? (
                <Loader2 className="w-3 h-3 animate-spin" />
              ) : (
                <Save className="w-3 h-3" />
              )}
              <span>حفظ الروابط</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
