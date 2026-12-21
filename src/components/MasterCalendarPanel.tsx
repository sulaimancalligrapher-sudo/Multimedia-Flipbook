import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Clock,
  Layers,
  MapPin,
  UserCheck,
  Video,
} from 'lucide-react';
import type {
  BookSummary,
  CourseScheduleData,
  CourseScheduleDay,
} from '../types/flipbook';
import {
  ARABIC_WEEKDAY_SHORT,
  PROGRAM_COLOR_META,
  SCHEDULE_DAY_TYPE_META,
  buildMonthGridCells,
  findBookForProgram,
  formatMinutesToHHMM,
  formatMonthTitleAr,
  formatScheduleDateLabel,
  getTodayLocalISO,
  parseStartTimeMinutes,
} from '../utils/courseSchedule';

interface MasterCalendarPanelProps {
  schedule: CourseScheduleData;
  books?: BookSummary[];
}

interface UnifiedEvent {
  id: string;
  date: string;
  source: 'classroom' | 'custom';
  programId: string;
  programName: string;
  programColorKey: string;
  label: string;
  day: CourseScheduleDay;
  groupNames: string[];
  startTime: string;
  durationMinutes: number;
  startMin: number | null;
  endMin: number | null;
  attendanceMode?: string;
  liveUrl?: string;
  location?: string;
  hasOverlap: boolean;
  overlapWith: string[];
}

export default function MasterCalendarPanel({ schedule, books = [] }: MasterCalendarPanelProps) {
  const todayISO = useMemo(() => getTodayLocalISO(), []);
  const [viewMonth, setViewMonth] = useState<{ year: number; month: number }>(() => {
    const [y, m] = todayISO.split('-').map(Number);
    return { year: y || new Date().getFullYear(), month: (m || 1) - 1 };
  });
  const [filterScope, setFilterScope] = useState<string>('all'); // 'all' | 'custom' | programId
  const [selectedDate, setSelectedDate] = useState<string>(todayISO);

  const monthPrefix = useMemo(
    () => `${viewMonth.year}-${String(viewMonth.month + 1).padStart(2, '0')}-`,
    [viewMonth]
  );

  const cells = useMemo(
    () => buildMonthGridCells(viewMonth.year, viewMonth.month),
    [viewMonth]
  );

  const groupMap = useMemo(
    () => new Map(schedule.groups.map((g) => [g.id, g])),
    [schedule.groups]
  );

  const progMap = useMemo(
    () => new Map(schedule.programs.map((p) => [p.id, p])),
    [schedule.programs]
  );

  const clsMap = useMemo(
    () => new Map(schedule.classrooms.map((c) => [c.id, c])),
    [schedule.classrooms]
  );

  // Aggregate all events across programs, classrooms, and custom schedule plans
  const allEventsByDate = useMemo(() => {
    const map: Record<string, UnifiedEvent[]> = {};

    const pushEvent = (ev: UnifiedEvent) => {
      if (filterScope === 'custom' && ev.source !== 'custom') return;
      if (
        filterScope !== 'all' &&
        filterScope !== 'custom' &&
        ev.programId !== filterScope
      ) {
        return;
      }
      if (!map[ev.date]) map[ev.date] = [];
      map[ev.date].push(ev);
    };

    // Regular program/classroom days
    for (const day of schedule.days) {
      if (!day.date) continue;
      const prog = progMap.get(day.programId || '') || schedule.programs[0];
      if (!prog) continue;
      const cls = day.classroomId ? clsMap.get(day.classroomId) : undefined;
      const startTime =
        (day.startTime || '').trim() ||
        (cls?.settings.defaultStartTime || '').trim() ||
        (prog.settings.defaultStartTime || '').trim();
      const durationMinutes =
        day.durationMinutes ||
        cls?.settings.durationMinutes ||
        prog.settings.durationMinutes ||
        60;
      const startMin = parseStartTimeMinutes(startTime);
      const endMin = startMin !== null ? startMin + durationMinutes : null;
      const groupNames = day.groupIds
        .map((gid) => groupMap.get(gid)?.name)
        .filter((x): x is string => Boolean(x));

      pushEvent({
        id: `cls_${day.id}`,
        date: day.date,
        source: 'classroom',
        programId: prog.id,
        programName: prog.name,
        programColorKey: prog.color || 'emerald',
        label: cls ? `${prog.name} · ${cls.name}` : prog.name,
        day,
        groupNames,
        startTime,
        durationMinutes,
        startMin,
        endMin,
        attendanceMode: day.attendanceMode || cls?.settings.defaultAttendanceMode,
        liveUrl: day.liveUrl || cls?.settings.defaultLiveUrl,
        location: day.classroomLocation || cls?.settings.defaultClassroomLocation,
        hasOverlap: false,
        overlapWith: [],
      });
    }

    // Custom schedules
    for (const plan of schedule.customSchedules) {
      if (plan.enabled === false) continue;
      const prog = progMap.get(plan.programId) || schedule.programs[0];
      for (const day of plan.days) {
        if (!day.date) continue;
        const startTime =
          (day.startTime || '').trim() ||
          (plan.settings.defaultStartTime || '').trim() ||
          (prog?.settings.defaultStartTime || '').trim();
        const durationMinutes =
          day.durationMinutes ||
          plan.settings.durationMinutes ||
          prog?.settings.durationMinutes ||
          60;
        const startMin = parseStartTimeMinutes(startTime);
        const endMin = startMin !== null ? startMin + durationMinutes : null;
        const groupNames = day.groupIds
          .map((gid) => groupMap.get(gid)?.name)
          .filter((x): x is string => Boolean(x));

        pushEvent({
          id: `cst_${plan.id}_${day.id}`,
          date: day.date,
          source: 'custom',
          programId: prog?.id || plan.programId,
          programName: prog?.name || 'برنامج',
          programColorKey: prog?.color || 'amber',
          label: `جدول خاص: ${plan.name}`,
          day,
          groupNames,
          startTime,
          durationMinutes,
          startMin,
          endMin,
          attendanceMode: day.attendanceMode || plan.settings.defaultAttendanceMode,
          liveUrl: day.liveUrl || plan.settings.defaultLiveUrl,
          location: day.classroomLocation || plan.settings.defaultClassroomLocation,
          hasOverlap: false,
          overlapWith: [],
        });
      }
    }

    // Sort by time and detect overlaps on every date
    for (const date of Object.keys(map)) {
      const list = map[date];
      list.sort((a, b) => {
        if (a.startMin !== null && b.startMin !== null) return a.startMin - b.startMin;
        if (a.startMin !== null) return -1;
        if (b.startMin !== null) return 1;
        return a.label.localeCompare(b.label, 'ar');
      });

      for (let i = 0; i < list.length; i++) {
        for (let j = i + 1; j < list.length; j++) {
          const evA = list[i];
          const evB = list[j];
          if (
            evA.startMin !== null &&
            evA.endMin !== null &&
            evB.startMin !== null &&
            evB.endMin !== null &&
            evA.startMin < evB.endMin &&
            evB.startMin < evA.endMin
          ) {
            evA.hasOverlap = true;
            evB.hasOverlap = true;
            if (!evA.overlapWith.includes(evB.label)) evA.overlapWith.push(evB.label);
            if (!evB.overlapWith.includes(evA.label)) evB.overlapWith.push(evA.label);
          }
        }
      }
    }

    return map;
  }, [schedule, progMap, clsMap, groupMap, filterScope]);

  const monthStats = useMemo(() => {
    let totalSessions = 0;
    let customSessions = 0;
    let busyDays = 0;
    let overlapDays = 0;
    const validDaysInMonth = cells.filter((d): d is string => Boolean(d));
    let occupiedDays = 0;

    for (const iso of validDaysInMonth) {
      const evs = allEventsByDate[iso] || [];
      if (evs.length > 0) occupiedDays++;
      totalSessions += evs.length;
      customSessions += evs.filter((e) => e.source === 'custom').length;
      const hasConflict = evs.some((e) => e.hasOverlap);
      if (hasConflict) overlapDays++;
      if (evs.length >= 3 || hasConflict) busyDays++;
    }

    return {
      totalSessions,
      customSessions,
      emptyDays: Math.max(0, validDaysInMonth.length - occupiedDays),
      busyDays,
      overlapDays,
    };
  }, [cells, allEventsByDate]);

  const selectedEvents = useMemo(
    () => allEventsByDate[selectedDate] || [],
    [allEventsByDate, selectedDate]
  );

  const shiftMonth = (delta: number) => {
    setViewMonth((prev) => {
      const dt = new Date(Date.UTC(prev.year, prev.month + delta, 1, 12, 0, 0));
      return { year: dt.getUTCFullYear(), month: dt.getUTCMonth() };
    });
  };

  const goToday = () => {
    const [y, m] = todayISO.split('-').map(Number);
    setViewMonth({ year: y, month: m - 1 });
    setSelectedDate(todayISO);
  };

  return (
    <div className="space-y-5">
      {/* Header & Month Navigation */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <h3 className="text-base font-bold text-slate-900 inline-flex items-center gap-2">
              <CalendarIcon className="w-4 h-4 text-sky-600" />
              <span>التقويم الإداري الشامل</span>
            </h3>
            <p className="text-xs text-slate-500">
              عرض موحّد لجميع البرامج والفصول والجداول الخاصة مع كشف تلقائي لتداخل الأوقات.
            </p>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => shiftMonth(-1)}
              className="p-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 cursor-pointer"
              aria-label="الشهر السابق"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
            <span className="min-w-[130px] text-center text-sm font-bold text-slate-900">
              {formatMonthTitleAr(viewMonth.year, viewMonth.month)}
            </span>
            <button
              type="button"
              onClick={() => shiftMonth(1)}
              className="p-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 cursor-pointer"
              aria-label="الشهر التالي"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={goToday}
              className="px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 cursor-pointer"
            >
              اليوم
            </button>
          </div>
        </div>

        {/* Scope Filter Bar */}
        <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-slate-100">
          <button
            type="button"
            onClick={() => setFilterScope('all')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer border ${
              filterScope === 'all'
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            الكل
          </button>
          {schedule.programs.map((prog) => {
            const color =
              PROGRAM_COLOR_META[prog.color || 'emerald'] || PROGRAM_COLOR_META.emerald;
            const active = filterScope === prog.id;
            return (
              <button
                key={prog.id}
                type="button"
                onClick={() => setFilterScope(prog.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer border ${
                  active ? color.activeBtnCls : `${color.badgeCls} hover:opacity-90`
                }`}
              >
                <span className={`w-2 h-2 rounded-full ${active ? 'bg-white' : color.dotCls}`} />
                <span>{prog.name}</span>
              </button>
            );
          })}
          {schedule.customSchedules.length > 0 && (
            <button
              type="button"
              onClick={() => setFilterScope('custom')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer border ${
                filterScope === 'custom'
                  ? 'bg-amber-600 text-white border-amber-600'
                  : 'bg-amber-50 text-amber-900 border-amber-200 hover:bg-amber-100'
              }`}
            >
              <UserCheck className="w-3.5 h-3.5" />
              <span>الجداول الخاصة</span>
            </button>
          )}
        </div>

        {/* Monthly Stats */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
          <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5">
            <div className="text-[11px] text-slate-500 font-semibold">إجمالي حصص الشهر</div>
            <div className="text-xl font-bold text-slate-900 tabular-nums mt-0.5">
              {monthStats.totalSessions}
            </div>
          </div>
          <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-3.5 py-2.5">
            <div className="text-[11px] text-amber-800 font-semibold">حصص الجداول الخاصة</div>
            <div className="text-xl font-bold text-amber-950 tabular-nums mt-0.5">
              {monthStats.customSessions}
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5">
            <div className="text-[11px] text-slate-500 font-semibold">الأيام الخالية</div>
            <div className="text-xl font-bold text-slate-700 tabular-nums mt-0.5">
              {monthStats.emptyDays}
            </div>
          </div>
          <div
            className={`rounded-xl border px-3.5 py-2.5 ${
              monthStats.overlapDays > 0
                ? 'border-rose-300 bg-rose-50'
                : 'border-slate-200 bg-white'
            }`}
          >
            <div
              className={`text-[11px] font-semibold inline-flex items-center gap-1 ${
                monthStats.overlapDays > 0 ? 'text-rose-800' : 'text-slate-500'
              }`}
            >
              {monthStats.overlapDays > 0 && <AlertTriangle className="w-3.5 h-3.5" />}
              <span>مزدحمة / متداخلة</span>
            </div>
            <div
              className={`text-xl font-bold tabular-nums mt-0.5 ${
                monthStats.overlapDays > 0 ? 'text-rose-900' : 'text-slate-700'
              }`}
            >
              {monthStats.busyDays}
              {monthStats.overlapDays > 0 && (
                <span className="text-[11px] font-semibold text-rose-700 mr-1.5">
                  ({monthStats.overlapDays} تداخل)
                </span>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Calendar Grid + Selected Day Details */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-8 bg-white rounded-2xl border border-slate-200 p-4 overflow-x-auto">
          <div className="min-w-[540px]">
            <div className="grid grid-cols-7 gap-1.5 mb-2">
              {ARABIC_WEEKDAY_SHORT.map((dayName) => (
                <div
                  key={dayName}
                  className="text-center text-[11px] font-bold text-slate-500 py-1.5"
                >
                  {dayName}
                </div>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-1.5">
              {cells.map((iso, idx) => {
                if (!iso) {
                  return (
                    <div
                      key={`empty-${idx}`}
                      className="min-h-[82px] rounded-xl bg-slate-50/60 border border-slate-100"
                    />
                  );
                }
                const dayNum = Number(iso.slice(-2));
                const evs = allEventsByDate[iso] || [];
                const hasOverlap = evs.some((e) => e.hasOverlap);
                const isBusy = evs.length >= 3;
                const isToday = iso === todayISO;
                const isSelected = iso === selectedDate;
                const inMonth = iso.startsWith(monthPrefix);

                return (
                  <button
                    key={iso}
                    type="button"
                    onClick={() => setSelectedDate(iso)}
                    className={`min-h-[82px] rounded-xl border p-1.5 text-right flex flex-col gap-1 transition-all cursor-pointer ${
                      isSelected
                        ? 'ring-2 ring-sky-500 border-sky-400 bg-sky-50/60'
                        : hasOverlap
                          ? 'border-rose-300 bg-rose-50/60 hover:bg-rose-50'
                          : isBusy
                            ? 'border-amber-300 bg-amber-50/40 hover:bg-amber-50/70'
                            : evs.length > 0
                              ? 'border-slate-200 bg-white hover:bg-slate-50'
                              : 'border-slate-100 bg-slate-50/40 hover:bg-slate-100/70'
                    } ${!inMonth ? 'opacity-50' : ''}`}
                  >
                    <div className="flex items-center justify-between gap-1 w-full">
                      <span
                        className={`text-[11px] font-bold tabular-nums px-1.5 py-0.5 rounded-md ${
                          isToday
                            ? 'bg-sky-600 text-white'
                            : 'text-slate-700'
                        }`}
                      >
                        {dayNum}
                      </span>
                      {hasOverlap && (
                        <AlertTriangle
                          className="w-3.5 h-3.5 text-rose-600 shrink-0"
                          aria-label="تداخل وقت"
                        />
                      )}
                      {!hasOverlap && evs.length > 0 && (
                        <span className="text-[10px] font-mono text-slate-400">
                          {evs.length}
                        </span>
                      )}
                    </div>

                    <div className="space-y-0.5 w-full">
                      {evs.slice(0, 3).map((ev) => {
                        const color =
                          PROGRAM_COLOR_META[ev.programColorKey as keyof typeof PROGRAM_COLOR_META] ||
                          PROGRAM_COLOR_META.emerald;
                        return (
                          <div
                            key={ev.id}
                            className={`text-[9px] font-semibold px-1 py-0.5 rounded truncate border ${
                              ev.hasOverlap
                                ? 'bg-rose-100 text-rose-900 border-rose-300'
                                : ev.source === 'custom'
                                  ? 'bg-amber-100 text-amber-950 border-amber-300'
                                  : color.badgeCls
                            }`}
                          >
                            {ev.startTime ? `${ev.startTime} ` : ''}
                            {ev.source === 'custom' ? 'خاص' : ev.programName}
                          </div>
                        );
                      })}
                      {evs.length > 3 && (
                        <div className="text-[9px] font-bold text-slate-500 text-center">
                          +{evs.length - 3} أخرى
                        </div>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Selected Day Details Panel */}
        <div className="lg:col-span-4 bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
          <div className="border-b border-slate-100 pb-3 space-y-0.5">
            <div className="text-xs font-mono text-slate-400">{selectedDate}</div>
            <h4 className="text-sm font-bold text-slate-900">
              {formatScheduleDateLabel(selectedDate)}
            </h4>
          </div>

          {selectedEvents.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-xl bg-slate-50/50">
              لا توجد حصص مجدولة في هذا اليوم ضمن الفلتر الحالي.
            </div>
          ) : (
            <div className="space-y-3">
              {selectedEvents.map((ev) => {
                const typeMeta =
                  SCHEDULE_DAY_TYPE_META[ev.day.dayType] || SCHEDULE_DAY_TYPE_META.lesson;
                const color =
                  PROGRAM_COLOR_META[ev.programColorKey as keyof typeof PROGRAM_COLOR_META] ||
                  PROGRAM_COLOR_META.emerald;
                const linkedBook = findBookForProgram(books, ev.programId, schedule);

                return (
                  <div
                    key={ev.id}
                    className={`rounded-xl border p-3.5 space-y-2 ${
                      ev.hasOverlap ? 'border-rose-300 bg-rose-50/50' : 'border-slate-200 bg-slate-50/50'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <span
                        className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded border ${
                          ev.source === 'custom'
                            ? 'bg-amber-100 text-amber-950 border-amber-300'
                            : color.badgeCls
                        }`}
                      >
                        {ev.source === 'custom' ? (
                          <UserCheck className="w-3 h-3" />
                        ) : (
                          <Layers className="w-3 h-3" />
                        )}
                        <span>{ev.label}</span>
                      </span>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded border ${typeMeta.badgeCls}`}
                      >
                        {typeMeta.labelAr}
                      </span>
                    </div>

                    {linkedBook && (
                      <div className="text-[11px] text-slate-600">
                        الكتاب: <strong className="text-slate-800">{linkedBook.title}</strong>
                      </div>
                    )}

                    {ev.startTime && (
                      <div className="flex items-center gap-1.5 text-[11px] font-mono text-slate-700">
                        <Clock className="w-3.5 h-3.5 text-slate-400" />
                        <span>
                          {ev.startTime}
                          {ev.endMin !== null ? ` — ${formatMinutesToHHMM(ev.endMin)}` : ''}
                          {' '}({ev.durationMinutes} د)
                        </span>
                      </div>
                    )}

                    {ev.groupNames.length > 0 && (
                      <div className="text-[11px] text-slate-700">
                        <span className="text-slate-500">المجموعات: </span>
                        <span className="font-semibold">{ev.groupNames.join('، ')}</span>
                      </div>
                    )}

                    {(ev.liveUrl || ev.location) && (
                      <div className="flex flex-wrap gap-2 text-[11px] text-slate-600 pt-0.5">
                        {ev.liveUrl && (
                          <span className="inline-flex items-center gap-1 text-sky-700 font-semibold">
                            <Video className="w-3 h-3" />
                            <span>بث مباشر</span>
                          </span>
                        )}
                        {ev.location && (
                          <span className="inline-flex items-center gap-1 text-slate-700 font-semibold">
                            <MapPin className="w-3 h-3" />
                            <span>{ev.location}</span>
                          </span>
                        )}
                      </div>
                    )}

                    {ev.hasOverlap && (
                      <div className="flex items-start gap-1.5 text-[11px] font-semibold text-rose-800 bg-rose-100/80 border border-rose-200 rounded-lg px-2.5 py-1.5">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                        <span>تداخل زمني مع: {ev.overlapWith.join('، ')}</span>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
