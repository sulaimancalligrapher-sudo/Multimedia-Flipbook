import { useRef, useState } from 'react';
import { Loader2, Sparkles, Square, Upload, Volume2 } from 'lucide-react';
import {
  generateAndSaveTtsAudio,
  getPreferredAudioStorage,
  resolvePlayableAudioUrl,
  setPreferredAudioStorage,
  uploadAudioBlobToStorage,
  type AudioStorageTarget,
} from '../utils/audioStudio';
import type { ExerciseLang } from '../utils/exerciseTranslations';

interface QuickAudioActionProps {
  adminToken: string;
  textToRead: string;
  lang?: ExerciseLang;
  audioUrl?: string;
  filePrefix?: string;
  onAudioSaved: (url: string) => void;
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
  compact = false,
  dark = false,
}: QuickAudioActionProps) {
  const [storage, setStorage] = useState<AudioStorageTarget>(() => getPreferredAudioStorage());
  const [busy, setBusy] = useState<'gen' | 'up' | null>(null);
  const [playing, setPlaying] = useState(false);
  const [status, setStatus] = useState<{ ok: boolean; msg: string } | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const changeStorage = (next: AudioStorageTarget) => {
    setStorage(next);
    setPreferredAudioStorage(next);
  };

  const handleGenerate = async () => {
    if (!textToRead.trim()) {
      setStatus({ ok: false, msg: 'اكتب النص أولاً' });
      return;
    }
    setBusy('gen');
    setStatus(null);
    try {
      const res = await generateAndSaveTtsAudio({
        text: textToRead,
        lang,
        adminToken,
        storage,
        filePrefix,
      });
      if (!res.success || !res.url) {
        setStatus({ ok: false, msg: res.error || 'تعذر التوليد' });
        return;
      }
      onAudioSaved(res.url);
      setStatus({
        ok: true,
        msg:
          res.storage === 'cloudinary'
            ? 'تم التوليد والحفظ في Cloudinary'
            : 'تم التوليد والحفظ في Drive',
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

  return (
    <div className="space-y-1">
      <div className="flex flex-wrap items-center gap-1.5">
        <select
          value={storage}
          onChange={(e) => changeStorage(e.target.value as AudioStorageTarget)}
          title="مكان حفظ ملف الصوت"
          className={`rounded-lg border px-1.5 py-1 text-[10px] font-bold cursor-pointer ${btnCls}`}
        >
          <option value="drive">Drive</option>
          <option value="cloudinary">Cloudinary</option>
        </select>

        <button
          type="button"
          onClick={() => void handleGenerate()}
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
        <p
          className={`text-[10px] font-medium ${
            status.ok ? (dark ? 'text-emerald-400' : 'text-emerald-700') : 'text-rose-500'
          }`}
        >
          {status.msg}
        </p>
      )}
    </div>
  );
}
