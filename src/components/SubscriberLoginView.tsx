import { useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  BookOpen,
  ExternalLink,
  KeyRound,
  LogOut,
  User,
} from 'lucide-react';
import type { SiteSettings, SubscriberProfile } from '../types/flipbook';
import ResilientImage from './ResilientImage';
import SocialFooter from './SocialFooter';

interface SubscriberLoginViewProps {
  siteSettings: SiteSettings;
  spokeLoginUrl: string;
  loading?: boolean;
  autoChecking?: boolean;
  initialError?: string | null;
  onLogin: (studentName: string, studentId: string) => Promise<void>;
}

export default function SubscriberLoginView({
  siteSettings,
  spokeLoginUrl,
  loading = false,
  autoChecking = false,
  initialError = null,
  onLogin,
}: SubscriberLoginViewProps) {
  const [studentName, setStudentName] = useState('');
  const [studentId, setStudentId] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const title = siteSettings.siteTitle?.trim() || 'الكتاب التفاعلي';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!studentName.trim() || !studentId.trim() || submitting) return;
    setSubmitting(true);
    try {
      await onLogin(studentName.trim(), studentId.trim());
    } finally {
      setSubmitting(false);
    }
  };

  if (autoChecking) {
    return (
      <div
        dir="rtl"
        className="min-h-screen flex flex-col items-center justify-center bg-[#F8FAFC] p-4 gap-4"
      >
        <div className="w-10 h-10 rounded-full border-3 border-slate-200 border-t-sky-600 animate-spin" />
        <p className="text-sm font-semibold text-slate-700">
          جارٍ التحقق من اشتراكك وفتح كتابك...
        </p>
      </div>
    );
  }

  return (
    <div dir="rtl" className="min-h-screen flex flex-col bg-[#F8FAFC] text-slate-900">
      <main className="flex-1 flex items-center justify-center px-4 py-10">
        <div className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-sm p-6 sm:p-8 space-y-6">
          <div className="flex flex-col items-center text-center space-y-3">
            {siteSettings.logoUrl ? (
              <div className="w-16 h-16 rounded-2xl border border-slate-200 bg-white overflow-hidden flex items-center justify-center p-1.5 shadow-2xs">
                <ResilientImage
                  src={siteSettings.logoUrl}
                  alt={title}
                  compactFallback
                  className="w-full h-full object-contain"
                />
              </div>
            ) : (
              <div className="w-14 h-14 rounded-2xl bg-slate-900 text-white flex items-center justify-center shadow-sm">
                <BookOpen className="w-7 h-7" />
              </div>
            )}
            <div className="space-y-1">
              <h1
                className="text-2xl font-bold text-slate-900"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                {title}
              </h1>
              <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                أدخل اسم المشترك ورقم ID المسجّل في منصة <span dir="ltr" className="font-mono font-semibold">spoke-2</span> لفتح كتاب برنامجك مباشرة.
              </p>
            </div>
          </div>

          {initialError && (
            <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs sm:text-sm leading-relaxed">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
              <span>{initialError}</span>
            </div>
          )}

          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700">
                اسم المشترك
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-slate-400 pointer-events-none absolute top-1/2 -translate-y-1/2 right-3" />
                <input
                  type="text"
                  required
                  autoComplete="name"
                  value={studentName}
                  onChange={(e) => setStudentName(e.target.value)}
                  placeholder="الاسم كما هو مسجّل في spoke-2"
                  className="w-full pr-9 pl-3 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-sky-600"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700">
                رقم المشترك (ID)
              </label>
              <div className="relative">
                <KeyRound className="w-4 h-4 text-slate-400 pointer-events-none absolute top-1/2 -translate-y-1/2 right-3" />
                <input
                  type="text"
                  required
                  dir="ltr"
                  inputMode="numeric"
                  value={studentId}
                  onChange={(e) => setStudentId(e.target.value)}
                  placeholder="مثال: 1001"
                  className="w-full pr-9 pl-3 py-2.5 rounded-xl border border-slate-200 text-sm font-mono text-left focus:outline-none focus:border-sky-600"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting || loading}
              className="w-full py-3 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-sky-600 disabled:opacity-50 transition-colors cursor-pointer"
            >
              {submitting || loading ? 'جارٍ التحقق...' : 'دخول وفتح الكتاب'}
            </button>
          </form>

          <div className="pt-4 border-t border-slate-100 text-center space-y-2">
            <a
              href={spokeLoginUrl}
              className="inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-sky-700 hover:text-sky-900"
            >
              <span>الدخول عبر بوابة spoke-2</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        </div>
      </main>

      <SocialFooter socialLinks={siteSettings.socialLinks} />
    </div>
  );
}

interface NoAssignedBookViewProps {
  subscriber: SubscriberProfile;
  siteSettings: SiteSettings;
  spokeReturnUrl: string;
  onLogout: () => void;
}

export function NoAssignedBookView({
  subscriber,
  siteSettings,
  spokeReturnUrl,
  onLogout,
}: NoAssignedBookViewProps) {
  return (
    <div dir="rtl" className="min-h-screen flex flex-col bg-[#F8FAFC] text-slate-900">
      <main className="flex-1 flex items-center justify-center px-4 py-10">
        <div className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-sm p-7 text-center space-y-5">
          <div className="w-12 h-12 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center mx-auto">
            <BookOpen className="w-6 h-6" />
          </div>
          <div className="space-y-1.5">
            <h2
              className="text-xl font-bold text-slate-900"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              مرحباً {subscriber.name}
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              لا يوجد كتاب تفاعلي مخصص لبرنامجك الحالي بعد.
            </p>
            {subscriber.programId && (
              <p className="text-[11px] font-mono text-slate-400">
                Program ID: {subscriber.programId}
              </p>
            )}
          </div>

          <div className="flex flex-col gap-2.5 pt-2">
            <a
              href={spokeReturnUrl}
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-sky-600 transition-colors"
            >
              <ArrowRight className="w-4 h-4" />
              <span>العودة إلى حسابي في spoke-2</span>
            </a>
            <button
              type="button"
              onClick={onLogout}
              className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl border border-slate-200 text-slate-700 text-xs font-semibold hover:bg-slate-50 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>تسجيل خروج</span>
            </button>
          </div>
        </div>
      </main>

      <SocialFooter socialLinks={siteSettings.socialLinks} />
    </div>
  );
}
