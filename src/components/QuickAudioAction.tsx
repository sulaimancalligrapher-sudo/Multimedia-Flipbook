import { useEffect, useRef, useState } from 'react';
import { Languages, Loader2, Sparkles, Square, Upload, Volume2 } from 'lucide-react';
import {
  fetchTtsEngineAvailability,
  generateAndSaveBilingualTtsAudio,
  generateAndSaveTtsAudio,
  getPreferredAudioStorage,
  getPreferredTtsEngine,
  getTtsEngineLabel,
  resolvePlayableAudioUrl,
  setPreferredAudioStorage,
  setPreferredTtsEngine,
  uploadAudioBlobToStorage,
  type AudioStorageTarget,
  type TtsEngineAvailability,
  type TtsEngineChoice,
  type TtsEngineSource,
} from '../utils/audioStudio';
import { setPortalAuthContext } from '../portal/bridge/portalApi';
import { translateTextStrict } from '../portal/bridge/translations';
import type { ExerciseLang } from '../utils/exerciseTranslations';

interface QuickAudioActionProps {
  adminToken: string;
  /** Original Arabic text (read verbatim for AR; translated source + spoken second clip for EN/TH bilingual mode). */
  textToRead: string;
  lang?: ExerciseLang;
  audioUrl?: string;
  filePrefix?: string;
  onAudioSaved: (url: string) => void;
  /** Optional controlled translation text for EN/TH review-before-generate flow. */
  translationText?: string;
  onTranslationChange?: (val: string) => void;
  /** Default speaking mode for EN/TH: 'bilingual' (translation then Arabic) or 'translation_only'. */
  defaultSpeakMode?: 'bilingual' | 'translation_only';
  compact?: boolean;
  dark?: boolean;
}

export default function QuickAudioAction({
  adminToken,
  textToRead,
  lang = 'ar',
  audioUrl = '',
  filePrefix = 'audio',
  onAudioSaved,
  translationText,
  onTranslationChange,
  defaultSpeakMode = 'bilingual',
  compact = false,
  dark = false,
}: QuickAudioActionProps) {
  const isForeign = lang === 'en' || lang === 'th';
  const [storage, setStorage] = useState<AudioStorageTarget>(() => getPreferredAudioStorage());
  const [engine, setEngine] = useState<TtsEngineChoice>(() => getPreferredTtsEngine());
  const [availability, setAvailability] = useState<TtsEngineAvailability | null>(null);
  const [localTrText, setLocalTrText] = useState(translationText || '');
  const [speakMode, setSpeakMode] = useState<'bilingual' | 'translation_only'>(defaultSpeakMode);
  const [busy, setBusy] = useState<'tr' | 'gen' | 'up' | null>(null);
  const [playing, setPlaying] = useState(false);
  const [status, setStatus] = useState<{ ok: boolean; msg: string; offerFallback?: boolean } | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    let active = true;
    void fetchTtsEngineAvailability().then((res) => {
      if (active) setAvailability(res);
    });
    return () => {
      active = false;
    };
  }, []);

  const changeEngine = (next: TtsEngineChoice) => {
    setEngine(next);
    setPreferredTtsEngine(next);
  };

  const sourceLabel = (src?: TtsEngineSource) => getTtsEngineLabel(src);

  useEffect(() => {
    if (translationText !== undefined) {
      setLocalTrText(translationText);
    }
  }, [translationText]);

  const effectiveTrText = translationText !== undefined ? translationText : localTrText;
  const updateTrText = (val: string) => {
    setLocalTrText(val);
    onTranslationChange?.(val);
  };

  const changeStorage = (next: AudioStorageTarget) => {
    setStorage(next);
    setPreferredAudioStorage(next);
  };

  useEffect(() => {
    if (adminToken) {
      setPortalAuthContext({ adminToken });
    }
  }, [adminToken]);

  const handleTranslate = async () => {
    const src = textToRead.trim();
    if (!src) {
      setStatus({ ok: false, msg: 'اكتب النص العربي أولاً للترجمة' });
      return;
    }
    if (adminToken) {
      setPortalAuthContext({ adminToken });
    }
    setBusy('tr');
    setStatus(null);
    try {
      const targetLang = lang === 'th' ? 'th' : 'en';
      const res = await translateTextStrict(src, targetLang, 'ar');
      if (!res.ok || !res.text.trim()) {
        setStatus({ ok: false, msg: res.error || 'تعذرت الترجمة التلقائية' });
        return;
      }
      updateTrText(res.text.trim());
      setStatus({ ok: true, msg: 'تمت الترجمة — راجعها أو عدّلها ثم اضغط توليد' });
    } catch {
      setStatus({ ok: false, msg: 'تعذر الاتصال بخدمة الترجمة' });
    } finally {
      setBusy(null);
    }
  };

  const handleGenerate = async (allowStreamFallback = false) => {
    if (isForeign) {
      if (!effectiveTrText.trim()) {
        setStatus({ ok: false, msg: 'اضغط «ترجم» أو اكتب الترجمة أولاً ثم اضغط توليد' });
        return;
      }
      setBusy('gen');
      setStatus(null);
      try {
        const res = await generateAndSaveBilingualTtsAudio({
          translationText: effectiveTrText.trim(),
          arabicText: textToRead.trim(),
          lang,
          includeArabic: speakMode === 'bilingual' && Boolean(textToRead.trim()),
          engine,
          allowStreamFallback,
          adminToken,
          storage,
          filePrefix,
        });
        if (!res.success || !res.url) {
          setStatus({
            ok: false,
            msg: res.error || 'تعذر التوليد',
            offerFallback: Boolean(res.quotaExhausted || !allowStreamFallback),
          });
          return;
        }
        onAudioSaved(res.url);
        const targetLabel = res.storage === 'cloudinary' ? 'Cloudinary' : 'Drive';
        const engineText =
          res.merged && res.arabicSource && res.arabicSource !== res.source
            ? `${sourceLabel(res.source)} + ${sourceLabel(res.arabicSource)}`
            : sourceLabel(res.source);
        setStatus({
          ok: true,
          msg: res.merged
            ? `تم دمج (الترجمة + العربي) عبر ${engineText} وحفظه في ${targetLabel}`
            : `تم التوليد عبر ${engineText} والحفظ في ${targetLabel}`,
        });
      } finally {
        setBusy(null);
      }
      return;
    }

    if (!textToRead.trim()) {
      setStatus({ ok: false, msg: 'اكتب النص أولاً' });
      return;
    }
    setBusy('gen');
    setStatus(null);
    try {
      const res = await generateAndSaveTtsAudio({
        text: textToRead,
        lang: 'ar',
        engine,
        allowStreamFallback,
        adminToken,
        storage,
        filePrefix,
      });
      if (!res.success || !res.url) {
        setStatus({
          ok: false,
          msg: res.error || 'تعذر التوليد',
          offerFallback: Boolean(res.quotaExhausted || !allowStreamFallback),
        });
        return;
      }
      onAudioSaved(res.url);
      const targetLabel = res.storage === 'cloudinary' ? 'Cloudinary' : 'Drive';
      setStatus({
        ok: true,
        msg: `تم التوليد عبر ${sourceLabel(res.source)} والحفظ في ${targetLabel}`,
      });
    } finally {
      setBusy(null);
    }
  };

  const handleFileUpload = async (file: File) => {
    setBusy('up');
    setStatus(null);
    try {
      const safeName = `${filePrefix}_${lang}_${Date.now()}_${file.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
      const res = await uploadAudioBlobToStorage({
        blob: file,
        fileName: safeName,
        adminToken,
        storage,
      });
      if (!res.success || !res.url) {
        setStatus({ ok: false, msg: res.error || 'تعذر الرفع' });
        return;
      }
      onAudioSaved(res.url);
      setStatus({
        ok: true,
        msg: res.storage === 'cloudinary' ? 'تم الرفع إلى Cloudinary' : 'تم الرفع إلى Drive',
      });
    } finally {
      setBusy(null);
    }
  };

  const togglePlay = () => {
    if (playing) {
      audioRef.current?.pause();
      setPlaying(false);
      return;
    }
    const url = resolvePlayableAudioUrl(audioUrl);
    if (!url) return;
    const el = new Audio(url);
    audioRef.current = el;
    el.onended = () => setPlaying(false);
    el.onerror = () => {
      setPlaying(false);
      setStatus({ ok: false, msg: 'تعذر تشغيل الملف' });
    };
    setPlaying(true);
    void el.play().catch(() => {
      setPlaying(false);
      setStatus({ ok: false, msg: 'تعذر التشغيل' });
    });
  };

  const btnCls = dark
    ? 'border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700'
    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50';

  const inputCls = dark
    ? 'border-slate-700 bg-slate-900 text-slate-100 placeholder-slate-500'
    : 'border-slate-200 bg-white text-slate-800 placeholder-slate-400';

  return (
    <div className="space-y-1.5">
      {isForeign && (
        <div className="space-y-1">
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              dir="ltr"
              value={effectiveTrText}
              onChange={(e) => updateTrText(e.target.value)}
              placeholder={
                lang === 'th'
                  ? 'คำแปลภาษาไทย (اضغط «ترجم» أو اكتبها هنا)'
                  : 'English translation (click «ترجم» or type here)'
              }
              className={`flex-1 min-w-0 rounded-lg border px-2 py-1 text-[11px] focus:outline-none focus:border-sky-500 ${inputCls}`}
            />
            <button
              type="button"
              onClick={() => void handleTranslate()}
              disabled={busy !== null}
              className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[10px] font-bold shrink-0 cursor-pointer disabled:opacity-50 ${
                dark
                  ? 'border-indigo-500/40 bg-indigo-500/15 text-indigo-300 hover:bg-indigo-500/25'
                  : 'border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100'
              }`}
            >
              {busy === 'tr' ? (
                <Loader2 className="w-3 h-3 animate-spin" />
              ) : (
                <Languages className="w-3 h-3" />
              )}
              <span>ترجم</span>
            </button>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-1.5">
        <select
          value={engine}
          onChange={(e) => changeEngine(e.target.value as TtsEngineChoice)}
          title="اختر محرك توليد الصوت"
          className={`rounded-lg border px-1.5 py-1 text-[10px] font-bold cursor-pointer ${btnCls}`}
        >
          <option value="auto">تلقائي (Gemini ← Azure ← Groq)</option>
          <option value="gemini">
            Gemini (10/يوم){availability && !availability.gemini ? ' — غير مضبوط' : ''}
          </option>
          <option value="azure">
            Azure Speech (500K/شهر){availability && !availability.azure ? ' — يحتاج مفتاح' : ''}
          </option>
          <option value="edge">Edge TTS (مجاني بدون مفتاح — تجريبي)</option>
          <option value="groq">
            Groq عربي (100/يوم){availability && !availability.groq ? ' — يحتاج مفتاح' : ''}
          </option>
          <option value="stream">البث البديل (Google آلي)</option>
        </select>

        <select
          value={storage}
          onChange={(e) => changeStorage(e.target.value as AudioStorageTarget)}
          title="مكان حفظ ملف الصوت"
          className={`rounded-lg border px-1.5 py-1 text-[10px] font-bold cursor-pointer ${btnCls}`}
        >
          <option value="drive">Drive</option>
          <option value="cloudinary">Cloudinary</option>
        </select>

        {isForeign && (
          <select
            value={speakMode}
            onChange={(e) => setSpeakMode(e.target.value as 'bilingual' | 'translation_only')}
            title="طريقة النطق"
            className={`rounded-lg border px-1.5 py-1 text-[10px] font-bold cursor-pointer ${btnCls}`}
          >
            <option value="bilingual">الترجمة ثم العربي</option>
            <option value="translation_only">الترجمة فقط</option>
          </select>
        )}

        <button
          type="button"
          onClick={() => void handleGenerate(false)}
          disabled={busy !== null}
          className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[10px] font-bold cursor-pointer disabled:opacity-50 ${
            dark
              ? 'border-amber-500/40 bg-amber-500/15 text-amber-300 hover:bg-amber-500/25'
              : 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
          }`}
        >
          {busy === 'gen' ? (
            <Loader2 className="w-3 h-3 animate-spin" />
          ) : (
            <Sparkles className="w-3 h-3" />
          )}
          <span>{compact ? 'توليد' : 'توليد وحفظ الصوت'}</span>
        </button>

        <label
          className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[10px] font-bold cursor-pointer ${btnCls} ${
            busy !== null ? 'opacity-50 pointer-events-none' : ''
          }`}
        >
          {busy === 'up' ? (
            <Loader2 className="w-3 h-3 animate-spin" />
          ) : (
            <Upload className="w-3 h-3" />
          )}
          <span>{compact ? 'رفع' : 'رفع صوت'}</span>
          <input
            type="file"
            accept="audio/*"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f) void handleFileUpload(f);
            }}
          />
        </label>

        {audioUrl?.trim() && (
          <button
            type="button"
            onClick={togglePlay}
            className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[10px] font-bold cursor-pointer ${btnCls}`}
          >
            {playing ? <Square className="w-3 h-3" /> : <Volume2 className="w-3 h-3" />}
            <span>{playing ? 'إيقاف' : 'استماع'}</span>
          </button>
        )}
      </div>

      {status && (
        <div className="flex flex-wrap items-center gap-2">
          <p
            className={`text-[10px] font-medium ${
              status.ok ? (dark ? 'text-emerald-400' : 'text-emerald-700') : 'text-rose-500'
            }`}
          >
            {status.msg}
          </p>
          {!status.ok && status.offerFallback && (
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => void handleGenerate(true)}
              className={`rounded-md border px-2 py-0.5 text-[10px] font-bold cursor-pointer disabled:opacity-50 ${
                dark
                  ? 'border-amber-500/40 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25'
                  : 'border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100'
              }`}
            >
              استخدم البث البديل
            </button>
          )}
        </div>
      )}
    </div>
  );
}
