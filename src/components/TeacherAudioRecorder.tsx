import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Mic, Square, Trash2, UploadCloud, X } from 'lucide-react';

interface TeacherAudioRecorderProps {
  defaultFileName?: string;
  accent?: 'teal' | 'indigo';
  onUploadMedia: (file: File) => Promise<string | null>;
  onAudioSaved: (audioUrl: string) => void;
}

export default function TeacherAudioRecorder({
  defaultFileName = 'صوت_المعلم',
  accent = 'teal',
  onUploadMedia,
  onAudioSaved,
}: TeacherAudioRecorderProps) {
  const [open, setOpen] = useState(false);
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [blob, setBlob] = useState<Blob | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [fileName, setFileName] = useState('');
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedOk, setSavedOk] = useState(false);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<number | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  const stopTimer = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
  };

  const cleanupStream = () => {
    stopTimer();
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      cleanupStream();
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const handleOpen = () => {
    setFileName(defaultFileName.trim().slice(0, 60) || 'صوت_المعلم');
    setError(null);
    setSavedOk(false);
    setOpen(true);
  };

  const handleClose = () => {
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    }
    cleanupStream();
    setRecording(false);
    setOpen(false);
  };

  const startRecording = async () => {
    setError(null);
    setSavedOk(false);
    if (!navigator.mediaDevices?.getUserMedia) {
      setError('المتصفح لا يدعم تسجيل الصوت.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      chunksRef.current = [];
      const mr = new MediaRecorder(stream);
      recorderRef.current = mr;

      mr.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      mr.onstop = () => {
        cleanupStream();
        const mime = mr.mimeType || 'audio/webm';
        const recorded = new Blob(chunksRef.current, { type: mime });
        if (previewUrl) URL.revokeObjectURL(previewUrl);
        setBlob(recorded);
        setPreviewUrl(URL.createObjectURL(recorded));
        setRecording(false);
      };

      mr.start();
      setRecording(true);
      setSeconds(0);
      timerRef.current = window.setInterval(() => {
        setSeconds((s) => s + 1);
      }, 1000);
    } catch {
      setError('تعذر الوصول إلى الميكروفون. يرجى السماح بالوصول والمحاولة مرة أخرى.');
    }
  };

  const stopRecording = () => {
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    }
  };

  const resetRecording = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setBlob(null);
    setPreviewUrl(null);
    setSeconds(0);
    setError(null);
    setSavedOk(false);
  };

  const handleUpload = async () => {
    if (!blob || uploading) return;
    setUploading(true);
    setError(null);
    try {
      const mime = blob.type || 'audio/webm';
      const ext = mime.includes('mp4') ? 'm4a' : mime.includes('ogg') ? 'ogg' : 'webm';
      const cleanBase = (fileName.trim() || defaultFileName.trim() || 'teacher_audio')
        .replace(/[\\/:*?"<>|]+/g, '_')
        .slice(0, 60);
      const file = new File([blob], `${cleanBase}.${ext}`, { type: mime });
      const url = await onUploadMedia(file);
      if (url) {
        onAudioSaved(url);
        setSavedOk(true);
        window.setTimeout(() => {
          resetRecording();
          setOpen(false);
        }, 650);
      } else {
        setError('تعذر رفع التسجيل الصوتي إلى Google Drive. تأكد من الإعدادات وحاول مجدداً.');
      }
    } catch {
      setError('حدث خطأ أثناء رفع التسجيل إلى Google Drive.');
    } finally {
      setUploading(false);
    }
  };

  const btnClasses =
    accent === 'indigo'
      ? 'border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100'
      : 'border-teal-200 bg-teal-50 text-teal-700 hover:bg-teal-100';

  const saveClasses =
    accent === 'indigo'
      ? 'bg-indigo-600 hover:bg-indigo-700'
      : 'bg-teal-600 hover:bg-teal-700';

  return (
    <>
      <button
        type="button"
        onClick={handleOpen}
        className={`inline-flex items-center gap-1 px-3 py-2 rounded-lg border text-xs font-bold cursor-pointer shrink-0 transition-colors ${btnClasses}`}
        title="تسجيل صوت المعلم مباشرة ورفعه إلى Google Drive"
      >
        <Mic className="w-3.5 h-3.5" />
        <span>تسجيل</span>
      </button>

      {open && (
        <div
          dir="rtl"
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[2px] flex items-center justify-center p-4"
        >
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <Mic className={`w-4 h-4 ${accent === 'indigo' ? 'text-indigo-600' : 'text-teal-600'}`} />
                <h3 className="text-sm font-bold text-slate-900">تسجيل صوت المعلم ورفعه إلى Drive</h3>
              </div>
              <button
                type="button"
                onClick={handleClose}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
                aria-label="إغلاق"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700">
                اسم الملف الصوتي (يُحفظ في مجلد الإدارة)
              </label>
              <input
                type="text"
                value={fileName}
                onChange={(e) => setFileName(e.target.value)}
                placeholder="مثال: نطق_كلمة_مدرسة"
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs focus:outline-none focus:border-slate-500"
              />
            </div>

            <div className="flex flex-col items-center gap-3 py-3 rounded-xl bg-slate-50 border border-slate-200">
              {!recording && !previewUrl && (
                <button
                  type="button"
                  onClick={() => void startRecording()}
                  className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-slate-900 text-white hover:bg-slate-800 text-xs font-bold cursor-pointer"
                >
                  <Mic className="w-4 h-4" />
                  <span>ابدأ التسجيل</span>
                </button>
              )}

              {recording && (
                <div className="flex flex-col items-center gap-2.5">
                  <div className="text-base font-extrabold text-rose-600 tabular-nums flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-rose-600 animate-ping" />
                    <span>{seconds} ثانية</span>
                  </div>
                  <button
                    type="button"
                    onClick={stopRecording}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-rose-600 text-white hover:bg-rose-700 text-xs font-bold cursor-pointer"
                  >
                    <Square className="w-3.5 h-3.5 fill-current" />
                    <span>إيقاف التسجيل</span>
                  </button>
                </div>
              )}

              {previewUrl && !recording && (
                <div className="w-full px-3 space-y-3">
                  <audio src={previewUrl} controls className="w-full" />
                  <div className="flex items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={resetRecording}
                      disabled={uploading}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 text-xs font-bold cursor-pointer disabled:opacity-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>إعادة التسجيل</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleUpload()}
                      disabled={uploading}
                      className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-white text-xs font-bold cursor-pointer disabled:opacity-50 ${saveClasses}`}
                    >
                      <UploadCloud className="w-4 h-4" />
                      <span>{uploading ? 'جارٍ الرفع إلى Drive...' : 'حفظ ورفع إلى Drive'}</span>
                    </button>
                  </div>
                </div>
              )}
            </div>

            {savedOk && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-800 px-3 py-2 text-xs font-bold flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>تم رفع التسجيل ووضع الرابط تلقائياً!</span>
              </div>
            )}

            {error && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 text-rose-800 px-3 py-2 text-xs font-semibold">
                {error}
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
