import { FormEvent, useEffect, useMemo, useState } from 'react';
import { ArrowRight, ClipboardCheck, Loader2, Lock } from 'lucide-react';
import type {
  CourseScheduleData,
  PronunciationLessonSubject,
  VideoLesson,
  WritingLessonSubject,
} from '../types/flipbook';
import { subjectsToTemplates } from '../arWriting/bridge/types';
import { normalizeCourseScheduleData } from '../utils/courseSchedule';
import { loginAdminPasscode } from '../utils/sheetsClient';
import { fetchVideoLessons } from '../utils/videoClient';
import { fetchWritingSubjects } from '../utils/writingClient';
import { fetchPronunciationSubjects } from '../utils/pronunciationClient';
import { fetchCourseSchedule } from '../utils/scheduleClient';
import { DEFAULT_WEBHOOK_URL, setMarkingAuthContext } from '../correction/bridge/markingApi';
import { getStoredAdminSession, saveAdminSession } from '../correction/bridge/adminAuth';
import type { WordItem } from '../correction/bridge/types';
import { MarkingWorkspace } from '../correction/components/MarkingWorkspace';

export interface StandaloneMarkingPageProps {
  adminToken: string | null;
  onSetAdminToken: (token: string | null) => void;
  initialSubmissionKey?: string;
  platformTitle?: string;
  homeLogoUrl?: string;
  onBackToHome: () => void;
  videoLessons?: VideoLesson[];
  writingSubjects?: WritingLessonSubject[];
  pronunciationSubjects?: PronunciationLessonSubject[];
  courseSchedule?: CourseScheduleData | null;
}

export default function StandaloneMarkingPage({
  adminToken,
  onSetAdminToken,
  initialSubmissionKey,
  platformTitle,
  homeLogoUrl,
  onBackToHome,
  videoLessons: propVideoLessons,
  writingSubjects: propWritingSubjects,
  pronunciationSubjects: propPronunciationSubjects,
  courseSchedule: propCourseSchedule,
}: StandaloneMarkingPageProps) {
  const [passcode, setPasscode] = useState('');
  const [loginBusy, setLoginBusy] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);

  const [loadedVideos, setLoadedVideos] = useState<VideoLesson[]>(propVideoLessons || []);
  const [loadedWriting, setLoadedWriting] = useState<WritingLessonSubject[]>(propWritingSubjects || []);
  const [loadedPron, setLoadedPron] = useState<PronunciationLessonSubject[]>(propPronunciationSubjects || []);
  const [loadedSchedule, setLoadedSchedule] = useState<CourseScheduleData | null>(propCourseSchedule || null);

  useEffect(() => {
    if (propVideoLessons && propVideoLessons.length > 0) setLoadedVideos(propVideoLessons);
  }, [propVideoLessons]);
  useEffect(() => {
    if (propWritingSubjects && propWritingSubjects.length > 0) setLoadedWriting(propWritingSubjects);
  }, [propWritingSubjects]);
  useEffect(() => {
    if (propPronunciationSubjects && propPronunciationSubjects.length > 0) setLoadedPron(propPronunciationSubjects);
  }, [propPronunciationSubjects]);
  useEffect(() => {
    if (propCourseSchedule) setLoadedSchedule(propCourseSchedule);
  }, [propCourseSchedule]);

  if (adminToken) {
    setMarkingAuthContext({
      adminToken,
      onSessionExpired: () => onSetAdminToken(null),
    });
    if (!getStoredAdminSession().authed) {
      saveAdminSession('المشرف', 1);
    }
  }

  useEffect(() => {
    if (!adminToken) return;
    setMarkingAuthContext({
      adminToken,
      onSessionExpired: () => onSetAdminToken(null),
    });
    saveAdminSession('المشرف', 1);

    let cancelled = false;
    Promise.allSettled([
      loadedVideos.length === 0 ? fetchVideoLessons() : Promise.resolve(null),
      loadedWriting.length === 0 ? fetchWritingSubjects() : Promise.resolve(null),
      loadedPron.length === 0 ? fetchPronunciationSubjects() : Promise.resolve(null),
      !loadedSchedule ? fetchCourseSchedule() : Promise.resolve(null),
    ]).then(([vRes, wRes, pRes, sRes]) => {
      if (cancelled) return;
      if (vRes.status === 'fulfilled' && vRes.value && Array.isArray((vRes.value as { lessons?: VideoLesson[] }).lessons)) {
        setLoadedVideos((vRes.value as { lessons: VideoLesson[] }).lessons);
      }
      if (wRes.status === 'fulfilled' && wRes.value && Array.isArray((wRes.value as { subjects?: WritingLessonSubject[] }).subjects)) {
        setLoadedWriting((wRes.value as { subjects: WritingLessonSubject[] }).subjects);
      }
      if (pRes.status === 'fulfilled' && pRes.value && Array.isArray((pRes.value as { subjects?: PronunciationLessonSubject[] }).subjects)) {
        setLoadedPron((pRes.value as { subjects: PronunciationLessonSubject[] }).subjects);
      }
      if (sRes.status === 'fulfilled' && sRes.value && (sRes.value as { schedule?: CourseScheduleData }).schedule) {
        setLoadedSchedule((sRes.value as { schedule: CourseScheduleData }).schedule);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [adminToken, onSetAdminToken]);

  const normalizedSchedule = useMemo(
    () => normalizeCourseScheduleData(loadedSchedule || {}),
    [loadedSchedule]
  );

  const writingTemplates = useMemo(
    () => subjectsToTemplates(loadedWriting || []),
    [loadedWriting]
  );

  const curriculumWords = useMemo<WordItem[]>(() => {
    const out: WordItem[] = [];
    for (const subj of loadedPron || []) {
      for (const card of subj.cards || []) {
        const plainWord = card.word.replace(/[\u064B-\u065F\u0670]/g, '').trim();
        out.push({
          id: card.id || `${subj.id}_${card.cardNumber}`,
          word: card.word,
          plainWord: plainWord || card.word,
          meaning: card.meaning || '',
          category: card.category || 'كلمة',
          lessonSubject: subj.subjectName,
          imageUrl: card.imageUrl || undefined,
          audioUrl: card.audioUrl || undefined,
          autoReadText: card.autoReadText || card.word,
          makhrajTip: card.makhrajTip || '',
          repeatCount: card.repeatCount || 1,
        });
      }
    }
    return out;
  }, [loadedPron]);

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    if (!passcode.trim()) return;
    setLoginBusy(true);
    setLoginError(null);
    try {
      const token = await loginAdminPasscode(passcode.trim());
      saveAdminSession('المشرف', 1);
      onSetAdminToken(token);
      setPasscode('');
    } catch (err) {
      setLoginError(err instanceof Error ? err.message : 'رمز الدخول غير صحيح.');
    } finally {
      setLoginBusy(false);
    }
  };

  if (!adminToken) {
    return (
      <div dir="rtl" className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="w-full max-w-md rounded-3xl bg-white border border-slate-200 shadow-sm p-6 sm:p-8 space-y-5">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
              <ClipboardCheck className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-lg font-extrabold text-slate-900">صفحة التصحيح المستقلة</h1>
              <p className="text-xs text-slate-500">
                أدخل رمز دخول المشرف لفتح استوديو التصحيح والمتابعة
              </p>
            </div>
          </div>

          <form onSubmit={handleLogin} className="space-y-3">
            <label className="block text-xs font-bold text-slate-700">
              رمز دخول المشرف
              <div className="relative mt-1.5">
                <Lock className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  value={passcode}
                  onChange={(e) => setPasscode(e.target.value)}
                  placeholder="أدخل رمز الإدارة..."
                  className="w-full rounded-xl border border-slate-300 bg-white pr-9 pl-3 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  autoFocus
                />
              </div>
            </label>

            {loginError && (
              <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs font-bold text-rose-800">
                {loginError}
              </div>
            )}

            <button
              type="submit"
              disabled={loginBusy || !passcode.trim()}
              className="w-full rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white py-2.5 text-sm font-extrabold flex items-center justify-center gap-2 cursor-pointer"
            >
              {loginBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
              <span>دخول إلى استوديو التصحيح</span>
            </button>
          </form>

          <button
            type="button"
            onClick={onBackToHome}
            className="w-full rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 py-2 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <ArrowRight className="w-3.5 h-3.5" />
            <span>العودة إلى الرئيسية</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div dir="rtl" className="min-h-screen bg-slate-50">
      <MarkingWorkspace
        webhookUrl={DEFAULT_WEBHOOK_URL}
        curriculum={curriculumWords}
        writingTemplates={writingTemplates}
        videoLessons={loadedVideos}
        courseSchedule={normalizedSchedule}
        platformTitle={platformTitle}
        homeLogoUrl={homeLogoUrl}
        isStandalonePage={true}
        initialSubmissionKey={initialSubmissionKey}
        onBackToHome={onBackToHome}
      />
    </div>
  );
}
