import { useState } from 'react';
import { FileUp, Link as LinkIcon, RotateCcw, Upload, X } from 'lucide-react';

interface LoadPdfModalProps {
  isOpen: boolean;
  onClose: () => void;
  onLoadFile: (file: File) => Promise<void>;
  onLoadUrl: (url: string) => Promise<void>;
  onImportJson: (file: File) => Promise<void>;
  onResetSample: () => Promise<void>;
}

export default function LoadPdfModal({
  isOpen,
  onClose,
  onLoadFile,
  onLoadUrl,
  onImportJson,
  onResetSample,
}: LoadPdfModalProps) {
  const [pdfUrl, setPdfUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setLoading(true);
    try {
      await onLoadFile(file);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر قراءة ملف PDF');
    } finally {
      setLoading(false);
    }
  };

  const handleUrlSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pdfUrl.trim()) return;
    setError(null);
    setLoading(true);
    try {
      await onLoadUrl(pdfUrl.trim());
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر تحميل ملف PDF من الرابط');
    } finally {
      setLoading(false);
    }
  };

  const handleJsonChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    try {
      await onImportJson(file);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ملف JSON غير صالح');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-[2px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="w-full max-w-xl rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
        dir="rtl"
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <h2 className="text-lg font-bold text-slate-900">تحميل كتاب PDF أو ملف مشروع</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="w-9 h-9 inline-flex items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-6">
          {error && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 leading-relaxed">
              {error}
            </div>
          )}

          {/* Local PDF Upload */}
          <div className="space-y-2">
            <label className="block text-sm font-semibold text-slate-900">
              ١. رفع ملف PDF من جهازك
            </label>
            <label className="flex flex-col items-center justify-center gap-2 p-6 rounded-xl border-2 border-dashed border-slate-300 hover:border-sky-500 hover:bg-sky-50/40 transition-colors cursor-pointer text-center">
              <Upload className="w-6 h-6 text-sky-600" />
              <span className="text-sm font-medium text-slate-800">
                {loading ? 'جارٍ معالجة الكتاب...' : 'اضغط لاختيار ملف PDF من الحاسوب'}
              </span>
              <span className="text-xs text-slate-500">
                يُعالج محلياً داخل المتصفح بسرعة كاملة دون انتظار رفع
              </span>
              <input
                type="file"
                accept="application/pdf,.pdf"
                onChange={handleFileChange}
                disabled={loading}
                className="hidden"
              />
            </label>
          </div>

          {/* URL or Google Drive Link */}
          <form onSubmit={handleUrlSubmit} className="space-y-2">
            <label className="block text-sm font-semibold text-slate-900">
              ٢. أو لصق رابط PDF (يدعم Google Drive عبر الوسيط المدمج)
            </label>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <LinkIcon className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  dir="ltr"
                  value={pdfUrl}
                  onChange={(e) => setPdfUrl(e.target.value)}
                  placeholder="https://drive.google.com/file/d/.../view"
                  className="w-full pr-9 pl-3 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-sky-600"
                />
              </div>
              <button
                type="submit"
                disabled={loading || !pdfUrl.trim()}
                className="px-4 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 disabled:opacity-50 cursor-pointer whitespace-nowrap"
              >
                تحميل
              </button>
            </div>
            <p className="text-xs text-slate-500">
              عند استخدام رابط Google Drive تأكد أن المشاركة مضبوطة على "أي شخص لديه الرابط".
            </p>
          </form>

          {/* Import JSON Config + Restore Sample */}
          <div className="pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <label className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer">
              <FileUp className="w-4 h-4 text-sky-600" />
              <span>استيراد تفاعلات JSON</span>
              <input
                type="file"
                accept="application/json,.json"
                onChange={handleJsonChange}
                className="hidden"
              />
            </label>

            <button
              type="button"
              onClick={async () => {
                setLoading(true);
                await onResetSample();
                setLoading(false);
                onClose();
              }}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              <span>استعادة الكتاب التجريبي</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
