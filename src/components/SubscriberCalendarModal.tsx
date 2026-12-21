import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  List,
  MapPin,
  Video,
  X,
} from 'lucide-react';
import type {
  BookSummary,
  CourseScheduleData,
  CourseScheduleDay,
  HotspotItem,
  MatchingLessonSubject,
  ScheduleLessonRef,
  SubscriberProfile,
  VideoLesson,
} from '../types/flipbook';
import {
  ARABIC_WEEKDAY_SHORT,
  SCHEDULE_DAY_TYPE_META,
  SCHEDULE_LESSON_TYPE_META,
  buildMonthGridCells,
  findBookForProgram,
  formatMonthTitleAr,
  formatScheduleDateLabel,
  getLocalDeviceTimezone,
  getTodayLocalISO,
  isCustomOnlyClassroomValue,
  normalizeScheduleLabel,
  resolveCourseClassroom,
  resolveCourseProgram,
  resolveCustomSchedulePlan,
} from '../utils/courseSchedule';
import { fetchBookByIdFromSheets } from '../utils/sheetsClient';
import HotspotModal from './HotspotModal';

interface SubscriberCalendarModalProps {
  open: boolean;
  onClose: () => void;
  schedule: CourseScheduleData;
  subscriber: SubscriberProfile;
  subscriberToken?: string | null;
  books: BookSummary[];
  videoLessons?: VideoLesson[];
  matchingSubjects?: MatchingLessonSubject[];
  onOpenBook: (bookId: string, page?: number, lesson?: ScheduleLessonRef) => void;
}

type ModalTab = 'calendar' | 'days';

function buildDirectHotspotForLesson(
  lesson: ScheduleLessonRef,
  matchingSubjects: MatchingLessonSubject[]
): HotspotItem {
  const base = {
    id: `cal_direct_${lesson.key}`,
    pageNumber: 1,
    x: 0.5,
    y: 0.5,
    width: 0.1,
    height: 0.1,
    title: lesson.topicName,
    indicatorStyle: 'badge' as const,
  };

  if (lesson.exerciseType === 'matching') {
    const normTopic = normalizeScheduleLabel(lesson.subjectName || lesson.topicName);
    const subj = matchingSubjects.find(
      (s) =>
        normalizeScheduleLabel(s.subjectName) === normTopic ||
        normalizeScheduleLabel(s.id) === normTopic
    );
    return {
      ...base,
      kind: 'matching',
      matchingSubjectId: subj?.id || lesson.subjectName || lesson.topicName,
      matchingExerciseNumber: subj?.exercises?.[0]?.exerciseNumber || 1,
    };
  }

  if (lesson.exerciseType === 'image_homework') {
    return {
      ...base,
      kind: 'image_homework',
      videoLessonId: lesson.lessonId,
    };
  }

  if (lesson.exerciseType === 'audio_homework') {
    return {
      ...base,
      kind: 'audio_homework',
      videoLessonId: lesson.lessonId,
    };
  }

  return {
    ...base,
    kind: 'interactive_video',
    videoLessonId: lesson.lessonId,
  };
}

export default function SubscriberCalendarModal({
  open,
  onClose,
  schedule,
  subscriber,
  subscriberToken,
  books,
  videoLessons = [],
  matchingSubjects = [],
  onOpenBook,
}: SubscriberCalendarModalProps) {
  const [activeTab, setActiveTab] = useState<ModalTab>('calendar');
  const [notice, setNotice] = useState<string | null>(null);
  const [activeLessonHotspot, setActiveLessonHotspot] = useState<HotspotItem | null>(null);
  const [linkedBookHotspots, setLinkedBookHotspots] = useState<HotspotItem[] | null>(null);

  // Keep latest onClose in a ref so the history effect never re-pushes entries on re-render
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const pushedHistoryRef = useRef(false);
  const loadedHotspotsBookIdRef = useRef<string | null>(null);

  // Resolve subscriber's active program, custom plan, or classroom
  const resolved = useMemo(() => {
    const activeProg = resolveCourseProgram(schedule, subscriber.programId);
    const customPlan = resolveCustomSchedulePlan(schedule, subscriber.id, activeProg.id);
    const isCustomOnly = isCustomOnlyClassroomValue(subscriber.classroomId);
    const activeCls = customPlan
      ? null
      : resolveCourseClassroom(schedule, activeProg.id, subscriber.classroomId);
    const settings = customPlan
      ? customPlan.settings
      : activeCls
        ? activeCls.settings
        : activeProg.settings;
    const tz = (settings?.timezone || '').trim() || getLocalDeviceTimezone();
    const todayISO = getTodayLocalISO(tz);
    const rawDays: CourseScheduleDay[] = customPlan
      ? customPlan.days
      : isCustomOnly
        ? []
        : schedule.days.filter(
            (d) =>
              (d.programId || activeProg.id) === activeProg.id &&
              (!activeCls || d.classroomId === activeCls.id)
          );
    const sortedDays = [...rawDays].sort((a, b) => a.date.localeCompare(b.date));
    const linkedBook = findBookForProgram(books, activeProg.id, schedule);

    return {
      activeProg,
      customPlan,
      activeCls,
      settings,
      todayISO,
      days: sortedDays,
      linkedBook,
      label: customPlan
        ? `${activeProg.name} · ${customPlan.name}`
        : activeCls
          ? `${activeProg.name} · ${activeCls.name}`
          : activeProg.name,
    };
  }, [schedule, subscriber, books]);

  const [viewMonth, setViewMonth] = useState<{ year: number; month: number }>(() => {
    const [y, m] = resolved.todayISO.split('-').map(Number);
    return { year: y || new Date().getFullYear(), month: (m || 1) - 1 };
  });
  const [selectedDate, setSelectedDate] = useState<string>(resolved.todayISO);

  // Silently fetch linked book hotspots once when calendar opens so «فتح في الكتاب» jumps straight to the lesson's page
  useEffect(() => {
    if (!open || !resolved.linkedBook) return;
    const bid = resolved.linkedBook.id;
    if (loadedHotspotsBookIdRef.current === bid) return;
    loadedHotspotsBookIdRef.current = bid;
    let active = true;
    void fetchBookByIdFromSheets(bid)
      .then((res) => {
        if (active && res.success && res.book) {
          setLinkedBookHotspots(res.book.hotspots || []);
        }
      })
      .catch(() => {
        // Fallback: open page 1 of linked book
      });
    return () => {
      active = false;
    };
  }, [open, resolved.linkedBook]);

  // Mobile back button closes the modal cleanly (pushes EXACTLY ONE history entry per open)
  useEffect(() => {
    if (!open) {
      setActiveLessonHotspot(null);
      return;
    }
    setNotice(null);
    const stateKey = 'flipbook_calendar_modal';
    if (!pushedHistoryRef.current) {
      window.history.pushState({ ...(window.history.state || {}), [stateKey]: true }, '');
      pushedHistoryRef.current = true;
    }

    const handlePop = () => {
      pushedHistoryRef.current = false;
      setActiveLessonHotspot(null);
      onCloseRef.current();
    };
    window.addEventListener('popstate', handlePop);
    return () => {
      window.removeEventListener('popstate', handlePop);
    };
  }, [open]);

  // Always close immediately in React state first, then cleanly unwind the single history entry
  const handleClose = useCallback(() => {
    setActiveLessonHotspot(null);
    setNotice(null);
    onCloseRef.current();
    if (pushedHistoryRef.current) {
      pushedHistoryRef.current = false;
      const st = window.history.state as { flipbook_calendar_modal?: boolean } | null;
      if (st?.flipbook_calendar_modal) {
        window.history.back();
      }
    }
  }, []);

  const groupMap = useMemo(
    () => new Map(schedule.groups.map((g) => [g.id, g])),
    [schedule.groups]
  );

  const daysByDate = useMemo(() => {
    const map: Record<string, CourseScheduleDay[]> = {};
    for (const d of resolved.days) {
      if (!map[d.date]) map[d.date] = [];
      map[d.date].push(d);
    }
    return map;
  }, [resolved.days]);

  const cells = useMemo(
    () => buildMonthGridCells(viewMonth.year, viewMonth.month),
    [viewMonth]
  );

  const shiftMonth = (delta: number) => {
    setViewMonth((prev) => {
      const dt = new Date(Date.UTC(prev.year, prev.month + delta, 1, 12, 0, 0));
      return { year: dt.getUTCFullYear(), month: dt.getUTCMonth() };
    });
  };

  // Find which page of the linked book hosts a hotspot for this lesson
  const findLessonPageInBook = useCallback(
    (lesson: ScheduleLessonRef): number | undefined => {
      if (!linkedBookHotspots || linkedBookHotspots.length === 0) return undefined;
      if (lesson.exerciseType === 'matching') {
        const targetNorm = normalizeScheduleLabel(lesson.subjectName || lesson.topicName);
        const match = linkedBookHotspots.find((h) => {
          if (h.kind !== 'matching') return false;
          const raw = String(h.matchingSubjectId || '').trim();
          if (normalizeScheduleLabel(raw) === targetNorm) return true;
          const subj = matchingSubjects.find((s) => s.id === raw || s.subjectName === raw);
          return Boolean(
            subj &&
              (normalizeScheduleLabel(subj.subjectName) === targetNorm ||
                normalizeScheduleLabel(subj.id) === targetNorm)
          );
        });
        return match?.pageNumber;
      }

      if (lesson.lessonId) {
        const exact = linkedBookHotspots.find(
          (h) =>
            h.videoLessonId === lesson.lessonId &&
            ((lesson.exerciseType === 'image_homework' && h.kind === 'image_homework') ||
              (lesson.exerciseType === 'audio_homework' && h.kind === 'audio_homework') ||
              (lesson.exerciseType === 'video' &&
                (h.kind === 'interactive_video' || h.kind === 'spoke_video')))
        );
        if (exact) return exact.pageNumber;
        const anyForVideo = linkedBookHotspots.find((h) => h.videoLessonId === lesson.lessonId);
        return anyForVideo?.pageNumber;
      }
      return undefined;
    },
    [linkedBookHotspots, matchingSubjects]
  );

  const handleLessonClick = (day: CourseScheduleDay, lesson: ScheduleLessonRef) => {
    if (resolved.settings?.lockFutureDays && day.date > resolved.todayISO) {
      setNotice(
        `سيظهر هذا الدرس في اليوم المحدد حسب برنامجك التدريبي: ${formatScheduleDateLabel(day.date)} (${day.date}).`
      );
      return;
    }
    setNotice(null);
    setActiveLessonHotspot(buildDirectHotspotForLesson(lesson, matchingSubjects));
  };

  const handleOpenLessonInBook = (day: CourseScheduleDay, lesson: ScheduleLessonRef) => {
    if (!resolved.linkedBook) {
      setNotice('لم يُربَط كتاب بهذا البرنامج بعد. افتح الكتاب من المكتبة الرئيسية.');
      return;
    }
    if (resolved.settings?.lockFutureDays && day.date > resolved.todayISO) {
      setNotice(
        `سيظهر هذا الدرس في اليوم المحدد حسب برنامجك التدريبي: ${formatScheduleDateLabel(day.date)} (${day.date}).`
      );
      return;
    }
    const targetPage = findLessonPageInBook(lesson);
    const bookId = resolved.linkedBook.id;
    // Close calendar cleanly without racing pushState/back during navigation
    setActiveLessonHotspot(null);
    setNotice(null);
    pushedHistoryRef.current = false;
    onCloseRef.current();
    onOpenBook(bookId, targetPage, lesson);
  };

  if (!open) return null;

  const selectedDayEntries = daysByDate[selectedDate] || [];

  return (
    <>
      <div
        dir="rtl"
        className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-2 sm:p-4"
        onClick={handleClose}
      >
        <div
          className="w-full max-w-4xl max-h-[92vh] bg-white rounded-2xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div className="px-4 sm:px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3 bg-slate-50/70">
            <div className="min-w-0 space-y-0.5">
              <div className="flex items-center gap-2">
                <CalendarIcon className="w-5 h-5 text-sky-600 shrink-0" />
                <h2 className="text-base sm:text-lg font-bold text-slate-900 truncate">
                  تقويم دروسي
                </h2>
              </div>
              <p className="text-xs text-slate-500 truncate">{resolved.label}</p>
            </div>
            <button
              type="button"
              onClick={handleClose}
              aria-label="إغلاق التقويم"
              className="p-2 rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Sub-tabs */}
          <div className="px-4 sm:px-6 py-2.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2 bg-white">
            <div className="inline-flex rounded-xl bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setActiveTab('calendar')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                  activeTab === 'calendar' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
                }`}
              >
                <CalendarIcon className="w-3.5 h-3.5" />
                <span>التقويم</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('days')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                  activeTab === 'days' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
                }`}
              >
                <List className="w-3.5 h-3.5" />
                <span>أيام الدروس ({resolved.days.length})</span>
              </button>
            </div>

            {activeTab === 'calendar' && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => shiftMonth(-1)}
                  className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 cursor-pointer"
                  aria-label="الشهر السابق"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
                <span className="text-xs font-bold text-slate-900 min-w-[105px] text-center">
                  {formatMonthTitleAr(viewMonth.year, viewMonth.month)}
                </span>
                <button
                  type="button"
                  onClick={() => shiftMonth(1)}
                  className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 cursor-pointer"
                  aria-label="الشهر التالي"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const [y, m] = resolved.todayISO.split('-').map(Number);
                    setViewMonth({ year: y, month: m - 1 });
                    setSelectedDate(resolved.todayISO);
                  }}
                  className="px-2.5 py-1 rounded-lg border border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
                >
                  اليوم
                </button>
              </div>
            )}
          </div>

          {/* Calm Future-Date Notice */}
          {notice && (
            <div className="mx-4 sm:mx-6 mt-3 px-4 py-2.5 rounded-xl bg-sky-50 border border-sky-200 text-sky-900 text-xs font-semibold flex items-center justify-between gap-2">
              <span>{notice}</span>
              <button
                type="button"
                onClick={() => setNotice(null)}
                className="text-sky-700 hover:text-sky-950 cursor-pointer shrink-0"
                aria-label="إخفاء"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Body */}
          <div className="flex-1 overflow-y-auto p-4 sm:p-6">
            {resolved.days.length === 0 ? (
              <div className="py-12 text-center space-y-2 border border-dashed border-slate-200 rounded-2xl bg-slate-50">
                <CalendarIcon className="w-8 h-8 text-slate-400 mx-auto" />
                <p className="text-sm font-bold text-slate-700">لا توجد أيام مجدولة لك بعد</p>
                <p className="text-xs text-slate-500">
                  بمجرد إضافة الجدول من الإدارة ستظهر دروسك ومواعيدها هنا تلقائياً.
                </p>
              </div>
            ) : activeTab === 'calendar' ? (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                {/* Monthly Grid */}
                <div className="lg:col-span-7 space-y-3">
                  <div className="grid grid-cols-7 gap-1">
                    {ARABIC_WEEKDAY_SHORT.map((name) => (
                      <div
                        key={name}
                        className="text-center text-[10px] sm:text-[11px] font-bold text-slate-500 py-1"
                      >
                        {name}
                      </div>
                    ))}
                    {cells.map((iso, idx) => {
                      if (!iso) {
                        return (
                          <div key={`pad-${idx}`} className="aspect-square rounded-lg bg-slate-50/60" />
                        );
                      }
                      const dayEntries = daysByDate[iso] || [];
                      const first = dayEntries[0];
                      const meta = first
                        ? SCHEDULE_DAY_TYPE_META[first.dayType] || SCHEDULE_DAY_TYPE_META.lesson
                        : null;
                      const isToday = iso === resolved.todayISO;
                      const isSelected = iso === selectedDate;
                      const dayNum = Number(iso.slice(-2));

                      return (
                        <button
                          key={iso}
                          type="button"
                          onClick={() => {
                            setSelectedDate(iso);
                            setNotice(null);
                          }}
                          className={`aspect-square rounded-xl border p-1 flex flex-col items-center justify-center gap-0.5 transition-all cursor-pointer ${
                            isSelected
                              ? 'ring-2 ring-sky-500 border-sky-500 bg-sky-50'
                              : first && meta
                                ? meta.cardCls
                                : 'border-slate-100 bg-white hover:bg-slate-50'
                          }`}
                        >
                          <span
                            className={`text-xs font-bold tabular-nums px-1.5 py-0.5 rounded-md ${
                              isToday ? 'bg-sky-600 text-white' : 'text-slate-800'
                            }`}
                          >
                            {dayNum}
                          </span>
                          {first && meta && (
                            <span className="text-[9px] font-bold text-slate-700 leading-none truncate max-w-full">
                              {meta.labelAr}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>

                  {/* Legend */}
                  <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100 text-[10px]">
                    {Object.entries(SCHEDULE_DAY_TYPE_META).map(([key, meta]) => (
                      <span
                        key={key}
                        className={`px-2 py-0.5 rounded border font-semibold ${meta.badgeCls}`}
                      >
                        {meta.labelAr}
                      </span>
                    ))}
                  </div>
                </div>

                {/* Selected Day Panel */}
                <div className="lg:col-span-5 rounded-2xl border border-slate-200 bg-slate-50/60 p-4 space-y-3">
                  <div className="border-b border-slate-200/80 pb-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-900">
                        {formatScheduleDateLabel(selectedDate)}
                      </span>
                      {selectedDate === resolved.todayISO && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-sky-600 text-white">
                          اليوم
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] font-mono text-slate-500 mt-0.5">{selectedDate}</div>
                  </div>

                  {selectedDayEntries.length === 0 ? (
                    <p className="text-xs text-slate-500 py-6 text-center">
                      لا توجد دروس مجدولة في هذا اليوم.
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {selectedDayEntries.map((day) => {
                        const meta =
                          SCHEDULE_DAY_TYPE_META[day.dayType] || SCHEDULE_DAY_TYPE_META.lesson;
                        const isFuture =
                          resolved.settings?.lockFutureDays && day.date > resolved.todayISO;
                        const groups = day.groupIds
                          .map((gid) => groupMap.get(gid))
                          .filter((g): g is NonNullable<typeof g> => Boolean(g));

                        return (
                          <div
                            key={day.id}
                            className="rounded-xl bg-white border border-slate-200 p-3.5 space-y-2.5"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-1.5">
                              <span
                                className={`text-[10px] font-bold px-2 py-0.5 rounded border ${meta.badgeCls}`}
                              >
                                {meta.labelAr}
                              </span>
                              {day.startTime && (
                                <span className="inline-flex items-center gap-1 text-[11px] font-mono text-slate-600">
                                  <Clock className="w-3 h-3" />
                                  {day.startTime}
                                </span>
                              )}
                            </div>

                            {day.customTitle && (
                              <div className="text-xs font-bold text-slate-900">{day.customTitle}</div>
                            )}

                            {day.notes && (
                              <p className="text-[11px] text-slate-600 leading-relaxed">{day.notes}</p>
                            )}

                            {(day.liveUrl || day.classroomLocation) && (
                              <div className="flex flex-wrap gap-2 text-[11px]">
                                {day.liveUrl && !isFuture && (
                                  <a
                                    href={day.liveUrl}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-sky-50 border border-sky-200 text-sky-700 font-semibold hover:bg-sky-100"
                                  >
                                    <Video className="w-3 h-3" />
                                    <span>دخول البث المباشر</span>
                                    <ExternalLink className="w-3 h-3" />
                                  </a>
                                )}
                                {day.classroomLocation && (
                                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 font-semibold">
                                    <MapPin className="w-3 h-3" />
                                    <span>{day.classroomLocation}</span>
                                  </span>
                                )}
                              </div>
                            )}

                            {groups.length > 0 && (
                              <div className="space-y-2 pt-1 border-t border-slate-100">
                                {groups.map((grp) => (
                                  <div key={grp.id} className="space-y-1.5">
                                    <div className="text-[11px] font-bold text-slate-700">
                                      {grp.name}
                                    </div>
                                    {grp.lessons.map((ref) => {
                                      const lMeta = SCHEDULE_LESSON_TYPE_META[ref.exerciseType];
                                      const pageInBook = findLessonPageInBook(ref);
                                      return (
                                        <div
                                          key={ref.key}
                                          className="rounded-lg border border-slate-200 bg-slate-50 overflow-hidden"
                                        >
                                          <button
                                            type="button"
                                            onClick={() => handleLessonClick(day, ref)}
                                            className="w-full text-right px-2.5 py-2 hover:bg-sky-50 flex items-center justify-between gap-2 transition-colors cursor-pointer"
                                          >
                                            <div className="min-w-0 flex items-center gap-1.5">
                                              <span
                                                className={`shrink-0 text-[9px] font-bold px-1.5 py-0.5 rounded border ${lMeta.badgeCls}`}
                                              >
                                                {lMeta.shortAr}
                                              </span>
                                              <span className="text-xs font-semibold text-slate-800 truncate">
                                                {ref.topicName}
                                              </span>
                                            </div>
                                            <ArrowLeft className="w-3.5 h-3.5 text-sky-600 shrink-0" />
                                          </button>
                                          {resolved.linkedBook && !isFuture && (
                                            <button
                                              type="button"
                                              onClick={() => handleOpenLessonInBook(day, ref)}
                                              className="w-full px-2.5 py-1 border-t border-slate-200/80 bg-white hover:bg-slate-100 text-[10px] font-semibold text-slate-600 inline-flex items-center justify-between gap-1 cursor-pointer"
                                            >
                                              <span className="inline-flex items-center gap-1">
                                                <BookOpen className="w-3 h-3 text-slate-500" />
                                                <span>
                                                  فتح في الكتاب
                                                  {pageInBook ? ` (صفحة ${pageInBook})` : ''}
                                                </span>
                                              </span>
                                              <ChevronLeft className="w-3 h-3 text-slate-400" />
                                            </button>
                                          )}
                                        </div>
                                      );
                                    })}
                                  </div>
                                ))}
                              </div>
                            )}

                            {resolved.linkedBook && !isFuture && (
                              <button
                                type="button"
                                onClick={() => {
                                  const bid = resolved.linkedBook!.id;
                                  setActiveLessonHotspot(null);
                                  pushedHistoryRef.current = false;
                                  onCloseRef.current();
                                  onOpenBook(bid);
                                }}
                                className="w-full inline-flex items-center justify-center gap-1.5 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 cursor-pointer"
                              >
                                <BookOpen className="w-3.5 h-3.5" />
                                <span>فتح الكتاب كاملاً ({resolved.linkedBook.title})</span>
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            ) : (
              /* TAB: Chronological Lesson Days List */
              <div className="space-y-3">
                {resolved.days.map((day) => {
                  const meta = SCHEDULE_DAY_TYPE_META[day.dayType] || SCHEDULE_DAY_TYPE_META.lesson;
                  const isToday = day.date === resolved.todayISO;
                  const isFuture =
                    resolved.settings?.lockFutureDays && day.date > resolved.todayISO;
                  const groups = day.groupIds
                    .map((gid) => groupMap.get(gid))
                    .filter((g): g is NonNullable<typeof g> => Boolean(g));
                  const lessonCount = groups.reduce((acc, g) => acc + g.lessons.length, 0);

                  return (
                    <div
                      key={day.id}
                      className={`rounded-xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                        isToday
                          ? 'ring-2 ring-sky-500 border-sky-400 bg-sky-50/40'
                          : meta.cardCls
                      }`}
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-bold bg-white px-2 py-0.5 rounded border border-slate-200">
                            {day.date}
                          </span>
                          <span className="text-xs font-bold text-slate-900">
                            {formatScheduleDateLabel(day.date)}
                          </span>
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded border ${meta.badgeCls}`}
                          >
                            {meta.labelAr}
                          </span>
                          {isToday && (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-sky-600 text-white">
                              اليوم
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-slate-600">
                          {groups.length > 0
                            ? `${groups.map((g) => g.name).join('، ')} · ${lessonCount} دروس`
                            : day.customTitle || 'يوم مجدول'}
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          setSelectedDate(day.date);
                          const [y, m] = day.date.split('-').map(Number);
                          setViewMonth({ year: y, month: m - 1 });
                          setActiveTab('calendar');
                        }}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-slate-200 text-xs font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer shrink-0"
                      >
                        <span>{isFuture ? 'عرض الموعد' : 'عرض الدروس'}</span>
                        <ArrowLeft className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Direct Lesson / Exercise Modal launched straight from the calendar (zero PDF wait!) */}
      <HotspotModal
        key={activeLessonHotspot?.id || 'cal-closed'}
        hotspot={activeLessonHotspot}
        videoLessons={videoLessons}
        matchingSubjects={matchingSubjects}
        courseSchedule={schedule}
        subscriber={subscriber}
        subscriberToken={subscriberToken}
        onClose={() => setActiveLessonHotspot(null)}
      />
    </>
  );
}
