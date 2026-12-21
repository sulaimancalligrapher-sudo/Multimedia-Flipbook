import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Calendar,
  CalendarDays,
  CalendarPlus,
  Check,
  Copy,
  FolderKanban,
  Layers,
  Plus,
  RefreshCw,
  Save,
  Search,
  Sparkles,
  Trash2,
  UserCheck,
  Users,
} from 'lucide-react';
import type {
  BookSummary,
  CourseClassroom,
  CourseCustomSchedulePlan,
  CourseGroup,
  CourseProgram,
  CourseScheduleData,
  CourseScheduleDay,
  HotspotItem,
  MatchingLessonSubject,
  ProgramColorKey,
  ScheduleDayType,
  ScheduleLessonRef,
  SubscriberRegistrant,
  VideoLesson,
} from '../types/flipbook';
import {
  CUSTOM_ONLY_CLASSROOM_SHEET_LABEL,
  PROGRAM_COLOR_META,
  SCHEDULE_DAY_TYPE_META,
  SCHEDULE_LESSON_TYPE_META,
  buildScheduleLessonKey,
  createDefaultCourseClassroomForProgram,
  createDefaultCourseProgram,
  createDefaultScheduleSettings,
  createEmptyCourseSchedule,
  findBookForProgram,
  formatScheduleDateLabel,
  generateCalendarDays,
  getTodayLocalISO,
  isCustomOnlyClassroomValue,
  normalizeScheduleDigits,
  normalizeScheduleLabel,
  resolveCourseClassroom,
  resolveCourseProgram,
} from '../utils/courseSchedule';
import { fetchCourseSchedule, saveCourseScheduleAdmin } from '../utils/scheduleClient';
import {
  fetchBookByIdFromSheets,
  fetchRegistrantsAdmin,
  saveRegistrantAdmin,
} from '../utils/sheetsClient';
import MasterCalendarPanel from './MasterCalendarPanel';

interface ProgramsScheduleAdminTabProps {
  adminToken: string;
  schedule: CourseScheduleData | null;
  onScheduleChange: (next: CourseScheduleData) => void;
  videoLessons: VideoLesson[];
  matchingSubjects: MatchingLessonSubject[];
  books?: BookSummary[];
  onSessionExpired: (message?: string) => void;
  onNotice: (type: 'success' | 'error', text: string) => void;
}

type SectionTab = 'programs' | 'groups' | 'calendar' | 'custom' | 'master_calendar';

const WEEKDAYS_AR = [
  { id: 6, label: 'السبت' },
  { id: 0, label: 'الأحد' },
  { id: 1, label: 'الاثنين' },
  { id: 2, label: 'الثلاثاء' },
  { id: 3, label: 'الأربعاء' },
  { id: 4, label: 'الخميس' },
  { id: 5, label: 'الجمعة' },
];

export default function ProgramsScheduleAdminTab({
  adminToken,
  schedule,
  onScheduleChange,
  videoLessons,
  matchingSubjects,
  books = [],
  onSessionExpired,
  onNotice,
}: ProgramsScheduleAdminTabProps) {
  const [section, setSection] = useState<SectionTab>('programs');
  const [showOtherBookLessons, setShowOtherBookLessons] = useState(false);
  const [bookHotspotsCache, setBookHotspotsCache] = useState<Record<string, HotspotItem[]>>({});
  const [loadingBookHotspotsId, setLoadingBookHotspotsId] = useState<string | null>(null);
  const [draft, setDraft] = useState<CourseScheduleData>(() =>
    schedule ? schedule : createEmptyCourseSchedule()
  );
  const [dirty, setDirty] = useState(false);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  const [registrants, setRegistrants] = useState<SubscriberRegistrant[]>([]);
  const [studentSearch, setStudentSearch] = useState('');
  const [studentBusyId, setStudentBusyId] = useState<string | null>(null);

  const [activeProgramId, setActiveProgramId] = useState<string>(
    () => (schedule?.programs.find((p) => p.isDefault) || schedule?.programs[0])?.id || 'prog_default'
  );
  const [activeClassroomId, setActiveClassroomId] = useState<string>('');
  const [activeGroupId, setActiveGroupId] = useState<string>('');
  const [activeCustomId, setActiveCustomId] = useState<string>('');

  // New Program form state
  const [showNewProgram, setShowNewProgram] = useState(false);
  const [newProgName, setNewProgName] = useState('');
  const [newProgColor, setNewProgColor] = useState<ProgramColorKey>('indigo');
  const [newProgCloneFrom, setNewProgCloneFrom] = useState('');

  // New Classroom form state
  const [newClsName, setNewClsName] = useState('');

  // New Group form state
  const [newGroupName, setNewGroupName] = useState('');
  const [newGroupDesc, setNewGroupDesc] = useState('');

  // Generator state (shared for classroom & custom schedule)
  const [genStart, setGenStart] = useState(() => getTodayLocalISO());
  const [genEnd, setGenEnd] = useState(() => getTodayLocalISO());
  const [genWeekdays, setGenWeekdays] = useState<number[]>([6, 0, 1, 2, 3]);
  const [genDayType, setGenDayType] = useState<ScheduleDayType>('lesson');
  const [genGroupsPerDay, setGenGroupsPerDay] = useState(1);
  const [genMode, setGenMode] = useState<'replace' | 'append'>('replace');

  // Single day add form
  const [singleDayDate, setSingleDayDate] = useState(() => getTodayLocalISO());
  const [singleDayType, setSingleDayType] = useState<ScheduleDayType>('lesson');

  // New Custom schedule form
  const [newCustomName, setNewCustomName] = useState('');
  const [newCustomNotes, setNewCustomNotes] = useState('');

  // Sync draft when prop schedule first loads from App/AdminWorkspace
  useEffect(() => {
    if (schedule && !dirty) {
      setDraft(schedule);
      const defP = schedule.programs.find((p) => p.isDefault) || schedule.programs[0];
      if (defP && !schedule.programs.some((p) => p.id === activeProgramId)) {
        setActiveProgramId(defP.id);
      }
    }
  }, [schedule, dirty, activeProgramId]);

  const loadFromSheets = useCallback(async () => {
    setLoading(true);
    try {
      const [schedRes, regRes] = await Promise.all([
        fetchCourseSchedule(),
        fetchRegistrantsAdmin(adminToken),
      ]);
      if (schedRes.success && schedRes.schedule) {
        setDraft(schedRes.schedule);
        onScheduleChange(schedRes.schedule);
        setDirty(false);
        const defP =
          schedRes.schedule.programs.find((p) => p.isDefault) || schedRes.schedule.programs[0];
        if (defP) setActiveProgramId(defP.id);
        onNotice('success', 'تم جلب البرامج والفصول والمجموعات والجدول من Google Sheets.');
      } else {
        onNotice('error', schedRes.error || 'تعذر جلب البرامج والجدول.');
      }
      if (regRes.reauthRequired) {
        onSessionExpired(regRes.error);
        return;
      }
      if (regRes.success) {
        setRegistrants(regRes.registrants);
      }
    } finally {
      setLoading(false);
    }
  }, [adminToken, onNotice, onScheduleChange, onSessionExpired]);

  useEffect(() => {
    void fetchRegistrantsAdmin(adminToken).then((res) => {
      if (res.reauthRequired) {
        onSessionExpired(res.error);
        return;
      }
      if (res.success) setRegistrants(res.registrants);
    });
  }, [adminToken, onSessionExpired]);

  const updateDraft = useCallback(
    (updater: (prev: CourseScheduleData) => CourseScheduleData) => {
      setDraft((prev) => updater(prev));
      setDirty(true);
    },
    []
  );

  const handleSaveToSheets = async () => {
    setSaving(true);
    try {
      const res = await saveCourseScheduleAdmin(adminToken, draft);
      if (res.reauthRequired) {
        onSessionExpired(res.error);
        return;
      }
      if (!res.success) {
        onNotice('error', res.error || 'تعذر حفظ البرامج والجدول في Google Sheets.');
        return;
      }
      onScheduleChange(draft);
      setDirty(false);
      onNotice('success', res.message || 'تم حفظ البرامج والفصول والمجموعات والجدول بنجاح!');
    } finally {
      setSaving(false);
    }
  };

  const activeProgram = useMemo(
    () => draft.programs.find((p) => p.id === activeProgramId) || draft.programs[0],
    [draft.programs, activeProgramId]
  );

  const programClassrooms = useMemo(
    () => draft.classrooms.filter((c) => c.programId === activeProgram?.id),
    [draft.classrooms, activeProgram?.id]
  );

  const activeClassroom = useMemo(() => {
    if (!programClassrooms.length) return null;
    return (
      programClassrooms.find((c) => c.id === activeClassroomId) ||
      programClassrooms.find((c) => c.isDefault) ||
      programClassrooms[0]
    );
  }, [programClassrooms, activeClassroomId]);

  const programGroups = useMemo(
    () => draft.groups.filter((g) => (g.programId || draft.programs[0]?.id) === activeProgram?.id),
    [draft.groups, draft.programs, activeProgram?.id]
  );

  const activeGroup = useMemo(() => {
    if (!programGroups.length) return null;
    return programGroups.find((g) => g.id === activeGroupId) || programGroups[0];
  }, [programGroups, activeGroupId]);

  const classroomDays = useMemo(() => {
    if (!activeProgram || !activeClassroom) return [];
    return draft.days
      .filter(
        (d) =>
          (d.programId || draft.programs[0]?.id) === activeProgram.id &&
          d.classroomId === activeClassroom.id
      )
      .sort((a, b) => a.date.localeCompare(b.date));
  }, [draft.days, draft.programs, activeProgram, activeClassroom]);

  const programCustomPlans = useMemo(
    () => draft.customSchedules.filter((p) => p.programId === activeProgram?.id),
    [draft.customSchedules, activeProgram?.id]
  );

  const activeCustomPlan = useMemo(() => {
    if (!programCustomPlans.length) return null;
    return programCustomPlans.find((p) => p.id === activeCustomId) || programCustomPlans[0];
  }, [programCustomPlans, activeCustomId]);

  // Keep activeClassroomId synced when activeProgram changes
  useEffect(() => {
    if (!activeProgram) return;
    if (!programClassrooms.some((c) => c.id === activeClassroomId)) {
      const def = programClassrooms.find((c) => c.isDefault) || programClassrooms[0];
      if (def) setActiveClassroomId(def.id);
    }
  }, [activeProgram, programClassrooms, activeClassroomId]);

  // Linked book for active program (strict 1-to-1)
  const linkedBookForActiveProgram = useMemo(() => {
    if (!activeProgram) return null;
    return findBookForProgram(books, activeProgram.id, draft);
  }, [books, activeProgram, draft]);

  // Fetch hotspots of the linked book once when Groups tab is viewed
  useEffect(() => {
    if (section !== 'groups' || !linkedBookForActiveProgram) return;
    const bid = linkedBookForActiveProgram.id;
    if (bookHotspotsCache[bid] || loadingBookHotspotsId === bid) return;
    setLoadingBookHotspotsId(bid);
    void fetchBookByIdFromSheets(bid)
      .then((res) => {
        if (res.success && res.book) {
          setBookHotspotsCache((prev) => ({ ...prev, [bid]: res.book!.hotspots || [] }));
        } else {
          setBookHotspotsCache((prev) => ({ ...prev, [bid]: [] }));
        }
      })
      .catch(() => {
        setBookHotspotsCache((prev) => ({ ...prev, [bid]: [] }));
      })
      .finally(() => {
        setLoadingBookHotspotsId((prev) => (prev === bid ? null : prev));
      });
  }, [section, linkedBookForActiveProgram, bookHotspotsCache, loadingBookHotspotsId]);

  // Build available lessons catalog from Flipbook's real Video Lessons + Word Matching subjects
  const availableLessonRefs = useMemo<ScheduleLessonRef[]>(() => {
    const out: ScheduleLessonRef[] = [];
    for (const v of videoLessons) {
      const baseTitle = v.title || v.topic || v.id;
      out.push({
        key: buildScheduleLessonKey('video', baseTitle, v.id),
        exerciseType: 'video',
        topicName: baseTitle,
        lessonId: v.id,
      });
      if (v.allowUpload !== 'لا') {
        out.push({
          key: buildScheduleLessonKey('image_homework', baseTitle, v.id),
          exerciseType: 'image_homework',
          topicName: `${baseTitle} (واجب صورة)`,
          lessonId: v.id,
        });
      }
      if (v.allowRecording !== 'لا') {
        out.push({
          key: buildScheduleLessonKey('audio_homework', baseTitle, v.id),
          exerciseType: 'audio_homework',
          topicName: `${baseTitle} (واجب صوت)`,
          lessonId: v.id,
        });
      }
    }
    for (const s of matchingSubjects) {
      out.push({
        key: buildScheduleLessonKey('matching', s.subjectName),
        exerciseType: 'matching',
        topicName: s.subjectName,
        subjectName: s.subjectName,
      });
    }
    return out;
  }, [videoLessons, matchingSubjects]);

  // Automatically filter lessons to the program's 1-to-1 linked book unless admin toggles "show others"
  const { displayedLessonRefs, linkedBookMatchedCount } = useMemo(() => {
    if (!linkedBookForActiveProgram) {
      return {
        displayedLessonRefs: availableLessonRefs,
        linkedBookMatchedCount: 0,
      };
    }
    const hotspots = bookHotspotsCache[linkedBookForActiveProgram.id];
    if (!hotspots) {
      return {
        displayedLessonRefs: availableLessonRefs,
        linkedBookMatchedCount: 0,
      };
    }
    const vidIds = new Set<string>();
    const matchNorms = new Set<string>();
    for (const h of hotspots) {
      if (h.videoLessonId) vidIds.add(String(h.videoLessonId).trim());
      if (h.matchingSubjectId) {
        const raw = String(h.matchingSubjectId).trim();
        matchNorms.add(normalizeScheduleLabel(raw));
        const subj = matchingSubjects.find((s) => s.id === raw || s.subjectName === raw);
        if (subj) {
          matchNorms.add(normalizeScheduleLabel(subj.subjectName));
          matchNorms.add(normalizeScheduleLabel(subj.id));
        }
      }
    }
    const filtered = availableLessonRefs.filter((ref) => {
      if (ref.lessonId && vidIds.has(ref.lessonId)) return true;
      if (ref.exerciseType === 'matching') {
        if (matchNorms.has(normalizeScheduleLabel(ref.subjectName))) return true;
        if (matchNorms.has(normalizeScheduleLabel(ref.topicName))) return true;
      }
      return false;
    });
    if (filtered.length === 0 || showOtherBookLessons) {
      return {
        displayedLessonRefs: availableLessonRefs,
        linkedBookMatchedCount: filtered.length,
      };
    }
    return {
      displayedLessonRefs: filtered,
      linkedBookMatchedCount: filtered.length,
    };
  }, [
    linkedBookForActiveProgram,
    bookHotspotsCache,
    availableLessonRefs,
    matchingSubjects,
    showOtherBookLessons,
  ]);

  // Map subscriber count per program & classroom
  const subscriberCounts = useMemo(() => {
    const byProg: Record<string, number> = {};
    const byCls: Record<string, number> = {};
    for (const r of registrants) {
      const p = resolveCourseProgram(draft, r.programId);
      byProg[p.id] = (byProg[p.id] || 0) + 1;
      if (!isCustomOnlyClassroomValue(r.classroomId)) {
        const c = resolveCourseClassroom(draft, p.id, r.classroomId);
        if (c) byCls[c.id] = (byCls[c.id] || 0) + 1;
      }
    }
    return { byProg, byCls };
  }, [draft, registrants]);

  // Handlers: Programs
  const handleCreateProgram = () => {
    const cleanName = newProgName.trim() || `برنامج ${draft.programs.length + 1}`;
    const newId = `prog_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`;
    const newProg: CourseProgram = createDefaultCourseProgram({
      id: newId,
      name: cleanName,
      color: newProgColor,
      isDefault: false,
      settings: createDefaultScheduleSettings(`جدول ${cleanName}`),
      createdAt: getTodayLocalISO(),
    });
    const newCls = createDefaultCourseClassroomForProgram(newProg);
    const clonedGroups: CourseGroup[] = [];
    if (newProgCloneFrom) {
      const srcGroups = draft.groups.filter((g) => g.programId === newProgCloneFrom);
      for (const sg of srcGroups) {
        clonedGroups.push({
          ...sg,
          id: `grp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          programId: newId,
          createdAt: getTodayLocalISO(),
        });
      }
    }
    updateDraft((prev) => ({
      ...prev,
      programs: [...prev.programs, newProg],
      classrooms: [...prev.classrooms, newCls],
      groups: [...prev.groups, ...clonedGroups],
    }));
    setActiveProgramId(newId);
    setActiveClassroomId(newCls.id);
    setNewProgName('');
    setNewProgCloneFrom('');
    setShowNewProgram(false);
    onNotice(
      'success',
      clonedGroups.length > 0
        ? `تم إنشاء برنامج «${cleanName}» مع نسخ ${clonedGroups.length} مجموعة.`
        : `تم إنشاء برنامج «${cleanName}» وفصله الافتراضي.`
    );
  };

  const handleDeleteProgram = (prog: CourseProgram) => {
    if (draft.programs.length <= 1) {
      onNotice('error', 'يجب الإبقاء على برنامج واحد على الأقل.');
      return;
    }
    updateDraft((prev) => {
      const remainingPrograms = prev.programs.filter((p) => p.id !== prog.id);
      if (!remainingPrograms.some((p) => p.isDefault)) {
        remainingPrograms[0] = { ...remainingPrograms[0], isDefault: true };
      }
      return {
        ...prev,
        programs: remainingPrograms,
        classrooms: prev.classrooms.filter((c) => c.programId !== prog.id),
        groups: prev.groups.filter((g) => g.programId !== prog.id),
        days: prev.days.filter((d) => d.programId !== prog.id),
        customSchedules: prev.customSchedules.filter((p) => p.programId !== prog.id),
      };
    });
    const nextProg = draft.programs.find((p) => p.id !== prog.id);
    if (nextProg) setActiveProgramId(nextProg.id);
    onNotice('success', `تم حذف برنامج «${prog.name}» محلياً. اضغط «حفظ ومزامنة إلى الشيت» لتثبيت التغيير.`);
  };

  const handleSetDefaultProgram = (progId: string) => {
    updateDraft((prev) => ({
      ...prev,
      programs: prev.programs.map((p) => ({ ...p, isDefault: p.id === progId })),
    }));
  };

  // Handlers: Classrooms
  const handleAddClassroom = () => {
    if (!activeProgram) return;
    const cleanName = newClsName.trim() || `فصل ${programClassrooms.length + 1}`;
    const newCls: CourseClassroom = {
      id: `cls_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      programId: activeProgram.id,
      name: cleanName,
      isDefault: programClassrooms.length === 0,
      settings: {
        ...createDefaultScheduleSettings(`${activeProgram.name} — ${cleanName}`),
        ...activeProgram.settings,
      },
      createdAt: getTodayLocalISO(),
    };
    updateDraft((prev) => ({
      ...prev,
      classrooms: [...prev.classrooms, newCls],
    }));
    setActiveClassroomId(newCls.id);
    setNewClsName('');
    onNotice('success', `تم إنشاء فصل «${cleanName}» داخل برنامج «${activeProgram.name}».`);
  };

  const handleDeleteClassroom = (cls: CourseClassroom) => {
    if (programClassrooms.length <= 1) {
      onNotice('error', 'يجب أن يحتوي كل برنامج على فصل واحد على الأقل.');
      return;
    }
    updateDraft((prev) => {
      const remaining = prev.classrooms.filter((c) => c.id !== cls.id);
      const sameProg = remaining.filter((c) => c.programId === cls.programId);
      if (sameProg.length > 0 && !sameProg.some((c) => c.isDefault)) {
        const idx = remaining.findIndex((c) => c.id === sameProg[0].id);
        if (idx >= 0) remaining[idx] = { ...remaining[idx], isDefault: true };
      }
      return {
        ...prev,
        classrooms: remaining,
        days: prev.days.filter((d) => d.classroomId !== cls.id),
      };
    });
  };

  // Handlers: Groups
  const handleAddGroup = () => {
    if (!activeProgram) return;
    const cleanName = newGroupName.trim() || `مجموعة ${programGroups.length + 1}`;
    const grp: CourseGroup = {
      id: `grp_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      name: cleanName,
      description: newGroupDesc.trim(),
      lessons: [],
      createdAt: getTodayLocalISO(),
      programId: activeProgram.id,
    };
    updateDraft((prev) => ({ ...prev, groups: [...prev.groups, grp] }));
    setActiveGroupId(grp.id);
    setNewGroupName('');
    setNewGroupDesc('');
  };

  const handleToggleLessonInGroup = (groupId: string, ref: ScheduleLessonRef) => {
    updateDraft((prev) => ({
      ...prev,
      groups: prev.groups.map((g) => {
        if (g.id !== groupId) return g;
        const exists = g.lessons.some((l) => l.key === ref.key);
        return {
          ...g,
          lessons: exists ? g.lessons.filter((l) => l.key !== ref.key) : [...g.lessons, ref],
        };
      }),
    }));
  };

  // Handlers: Daily schedule generator & single day
  const handleGenerateDays = (target: 'classroom' | 'custom') => {
    if (!activeProgram) return;
    if (target === 'classroom' && !activeClassroom) return;
    if (target === 'custom' && !activeCustomPlan) return;

    const pool = programGroups.map((g) => g.id);
    const existing = target === 'classroom' ? classroomDays : activeCustomPlan!.days;
    const generated = generateCalendarDays({
      startDate: genStart,
      endDate: genEnd,
      weekdays: genWeekdays,
      dayType: genDayType,
      groupIdsPool: pool,
      groupsPerDay: genGroupsPerDay,
      programId: activeProgram.id,
      classroomId: target === 'classroom' ? activeClassroom!.id : undefined,
      existingDays: existing,
      mode: genMode,
    });

    if (target === 'classroom') {
      updateDraft((prev) => ({
        ...prev,
        days: [
          ...prev.days.filter(
            (d) => !(d.programId === activeProgram.id && d.classroomId === activeClassroom!.id)
          ),
          ...generated,
        ],
      }));
    } else {
      updateDraft((prev) => ({
        ...prev,
        customSchedules: prev.customSchedules.map((p) =>
          p.id === activeCustomPlan!.id ? { ...p, days: generated, updatedAt: getTodayLocalISO() } : p
        ),
      }));
    }
    onNotice('success', `تم توليد ${generated.length} يوماً في الجدول بنجاح. اضغط «حفظ ومزامنة إلى الشيت».`);
  };

  const handleAddSingleDay = (target: 'classroom' | 'custom') => {
    if (!activeProgram || !singleDayDate) return;
    const existing = target === 'classroom' ? classroomDays : activeCustomPlan?.days || [];
    if (existing.some((d) => d.date === singleDayDate)) {
      onNotice('error', `التاريخ ${singleDayDate} موجود مسبقاً في هذا الجدول.`);
      return;
    }
    const newDay: CourseScheduleDay = {
      id: `day_${singleDayDate}_${Math.random().toString(36).slice(2, 5)}`,
      date: singleDayDate,
      dayType: singleDayType,
      groupIds: [],
      groupId: '',
      programId: activeProgram.id,
      classroomId: target === 'classroom' ? activeClassroom?.id : undefined,
    };
    if (target === 'classroom' && activeClassroom) {
      updateDraft((prev) => ({
        ...prev,
        days: [...prev.days, newDay].sort((a, b) => a.date.localeCompare(b.date)),
      }));
    } else if (target === 'custom' && activeCustomPlan) {
      updateDraft((prev) => ({
        ...prev,
        customSchedules: prev.customSchedules.map((p) =>
          p.id === activeCustomPlan.id
            ? { ...p, days: [...p.days, newDay].sort((a, b) => a.date.localeCompare(b.date)) }
            : p
        ),
      }));
    }
  };

  const updateDayEntry = (
    target: 'classroom' | 'custom',
    dayId: string,
    patch: Partial<CourseScheduleDay>
  ) => {
    if (target === 'classroom') {
      updateDraft((prev) => ({
        ...prev,
        days: prev.days.map((d) => (d.id === dayId ? { ...d, ...patch } : d)),
      }));
    } else if (activeCustomPlan) {
      updateDraft((prev) => ({
        ...prev,
        customSchedules: prev.customSchedules.map((p) =>
          p.id === activeCustomPlan.id
            ? { ...p, days: p.days.map((d) => (d.id === dayId ? { ...d, ...patch } : d)) }
            : p
        ),
      }));
    }
  };

  const deleteDayEntry = (target: 'classroom' | 'custom', dayId: string) => {
    if (target === 'classroom') {
      updateDraft((prev) => ({ ...prev, days: prev.days.filter((d) => d.id !== dayId) }));
    } else if (activeCustomPlan) {
      updateDraft((prev) => ({
        ...prev,
        customSchedules: prev.customSchedules.map((p) =>
          p.id === activeCustomPlan.id
            ? { ...p, days: p.days.filter((d) => d.id !== dayId) }
            : p
        ),
      }));
    }
  };

  // Handlers: Custom schedules
  const handleCreateCustomPlan = () => {
    if (!activeProgram) return;
    const cleanName = newCustomName.trim() || `جدول خاص — ${activeProgram.name}`;
    const plan: CourseCustomSchedulePlan = {
      id: `custom_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      name: cleanName,
      programId: activeProgram.id,
      studentIds: [],
      studentNames: {},
      notes: newCustomNotes.trim(),
      enabled: true,
      settings: {
        ...createDefaultScheduleSettings(cleanName),
        ...activeProgram.settings,
      },
      days: [],
      createdAt: getTodayLocalISO(),
      updatedAt: getTodayLocalISO(),
    };
    updateDraft((prev) => ({
      ...prev,
      customSchedules: [...prev.customSchedules, plan],
    }));
    setActiveCustomId(plan.id);
    setNewCustomName('');
    setNewCustomNotes('');
    onNotice('success', `تم إنشاء الجدول الخاص «${cleanName}».`);
  };

  const handleToggleStudentInCustomPlan = (plan: CourseCustomSchedulePlan, reg: SubscriberRegistrant) => {
    const sid = normalizeScheduleDigits(reg.id);
    const exists = plan.studentIds.some((id) => normalizeScheduleDigits(id) === sid);
    updateDraft((prev) => ({
      ...prev,
      customSchedules: prev.customSchedules.map((p) => {
        if (p.id !== plan.id) return p;
        const nextIds = exists
          ? p.studentIds.filter((id) => normalizeScheduleDigits(id) !== sid)
          : [...p.studentIds, sid];
        const nextNames = { ...(p.studentNames || {}) };
        if (exists) delete nextNames[sid];
        else nextNames[sid] = reg.name;
        return { ...p, studentIds: nextIds, studentNames: nextNames, updatedAt: getTodayLocalISO() };
      }),
    }));
  };

  const handleSetSubscriberCustomOnly = async (reg: SubscriberRegistrant, makeCustomOnly: boolean) => {
    if (!activeProgram) return;
    setStudentBusyId(reg.id);
    try {
      const defCls =
        programClassrooms.find((c) => c.isDefault) || programClassrooms[0];
      const nextClassroomLabel = makeCustomOnly
        ? CUSTOM_ONLY_CLASSROOM_SHEET_LABEL
        : defCls?.name || 'الفصل الأساسي (الافتراضي)';
      const res = await saveRegistrantAdmin(adminToken, {
        ...reg,
        programId: activeProgram.name,
        classroomId: nextClassroomLabel,
      });
      if (res.reauthRequired) {
        onSessionExpired(res.error);
        return;
      }
      if (!res.success) {
        onNotice('error', res.error || 'تعذر تحديث فصل المشترك.');
        return;
      }
      setRegistrants(res.registrants);
      onNotice(
        'success',
        makeCustomOnly
          ? `تم تحويل «${reg.name}» إلى «${CUSTOM_ONLY_CLASSROOM_SHEET_LABEL}» في ورقة المشتركين.`
          : `تمت إعادة «${reg.name}» إلى فصل «${nextClassroomLabel}».`
      );
    } finally {
      setStudentBusyId(null);
    }
  };

  const filteredRegistrants = useMemo(() => {
    const q = studentSearch.trim().toLowerCase();
    return registrants.filter(
      (r) => !q || r.name.toLowerCase().includes(q) || r.id.toLowerCase().includes(q)
    );
  }, [registrants, studentSearch]);

  const renderDaysEditor = (target: 'classroom' | 'custom', daysList: CourseScheduleDay[]) => (
    <div className="space-y-4">
      {/* Auto-Generator Card */}
      <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
        <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
          <Sparkles className="w-4 h-4 text-sky-600" />
          <span>توليد الجدول تلقائياً بين تاريخين</span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">من تاريخ</label>
            <input
              type="date"
              value={genStart}
              onChange={(e) => setGenStart(e.target.value)}
              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-mono"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">إلى تاريخ</label>
            <input
              type="date"
              value={genEnd}
              onChange={(e) => setGenEnd(e.target.value)}
              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-mono"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">نوع اليوم</label>
            <select
              value={genDayType}
              onChange={(e) => setGenDayType(e.target.value as ScheduleDayType)}
              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs"
            >
              <option value="lesson">درس عادي</option>
              <option value="review">مراجعة</option>
              <option value="exam">امتحان</option>
              <option value="attendance">حصة حضور</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">مجموعات / يوم</label>
            <input
              type="number"
              min={0}
              max={5}
              value={genGroupsPerDay}
              onChange={(e) => setGenGroupsPerDay(Math.max(0, Math.min(5, Number(e.target.value) || 0)))}
              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-mono"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-semibold text-slate-600 ml-1">أيام الدراسة:</span>
          {WEEKDAYS_AR.map((w) => {
            const active = genWeekdays.includes(w.id);
            return (
              <button
                key={w.id}
                type="button"
                onClick={() =>
                  setGenWeekdays((prev) =>
                    active ? prev.filter((x) => x !== w.id) : [...prev, w.id]
                  )
                }
                className={`px-2.5 py-1 rounded-lg border text-xs font-semibold cursor-pointer ${
                  active
                    ? 'bg-sky-600 text-white border-sky-600'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {w.label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="flex items-center gap-3 text-xs">
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="radio"
                checked={genMode === 'replace'}
                onChange={() => setGenMode('replace')}
              />
              <span>استبدال الأيام الحالية</span>
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="radio"
                checked={genMode === 'append'}
                onChange={() => setGenMode('append')}
              />
              <span>إضافة على الحالي</span>
            </label>
          </div>
          <button
            type="button"
            onClick={() => handleGenerateDays(target)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>توليد الأيام</span>
          </button>
        </div>
      </div>

      {/* Add single day */}
      <div className="flex flex-wrap items-center gap-2 bg-white border border-slate-200 rounded-xl p-3">
        <span className="text-xs font-bold text-slate-700 inline-flex items-center gap-1.5">
          <CalendarPlus className="w-4 h-4 text-sky-600" />
          إضافة يوم يدوي:
        </span>
        <input
          type="date"
          value={singleDayDate}
          onChange={(e) => setSingleDayDate(e.target.value)}
          className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-mono"
        />
        <select
          value={singleDayType}
          onChange={(e) => setSingleDayType(e.target.value as ScheduleDayType)}
          className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs bg-white"
        >
          <option value="lesson">درس عادي</option>
          <option value="review">مراجعة</option>
          <option value="exam">امتحان</option>
          <option value="attendance">حصة حضور</option>
        </select>
        <button
          type="button"
          onClick={() => handleAddSingleDay(target)}
          className="px-3 py-1.5 rounded-lg bg-sky-600 text-white text-xs font-semibold hover:bg-sky-700 cursor-pointer"
        >
          إضافة اليوم
        </button>
      </div>

      {/* Days list */}
      {daysList.length === 0 ? (
        <div className="py-10 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-xl bg-white">
          لا توجد أيام مجدولة بعد. استخدم «توليد الأيام» أو أضف يوماً يدوياً.
        </div>
      ) : (
        <div className="space-y-2.5">
          {daysList.map((day) => {
            const meta = SCHEDULE_DAY_TYPE_META[day.dayType] || SCHEDULE_DAY_TYPE_META.lesson;
            return (
              <div
                key={day.id}
                className={`rounded-xl border p-3.5 space-y-2.5 ${meta.cardCls}`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-bold text-slate-900 bg-white px-2.5 py-1 rounded-lg border border-slate-200">
                      {day.date}
                    </span>
                    <span className="text-xs font-semibold text-slate-700">
                      {formatScheduleDateLabel(day.date)}
                    </span>
                    <select
                      value={day.dayType}
                      onChange={(e) =>
                        updateDayEntry(target, day.id, {
                          dayType: e.target.value as ScheduleDayType,
                        })
                      }
                      className={`px-2 py-1 rounded-lg border text-[11px] font-semibold bg-white ${meta.badgeCls}`}
                    >
                      <option value="lesson">درس عادي</option>
                      <option value="review">مراجعة</option>
                      <option value="exam">امتحان</option>
                      <option value="attendance">حصة حضور</option>
                    </select>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="time"
                      value={day.startTime || ''}
                      onChange={(e) =>
                        updateDayEntry(target, day.id, { startTime: e.target.value || undefined })
                      }
                      title="وقت الحصة (اختياري)"
                      className="px-2 py-1 rounded-lg border border-slate-200 bg-white text-[11px] font-mono"
                    />
                    <button
                      type="button"
                      onClick={() => deleteDayEntry(target, day.id)}
                      aria-label="حذف اليوم"
                      className="p-1.5 rounded-lg text-red-600 hover:bg-red-100 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Group assignment checkboxes */}
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-semibold text-slate-600 ml-1">المجموعات:</span>
                  {programGroups.length === 0 ? (
                    <span className="text-[11px] text-amber-800">
                      أنشئ مجموعات أولاً من قسم «المجموعات»
                    </span>
                  ) : (
                    programGroups.map((g) => {
                      const checked = day.groupIds.includes(g.id);
                      return (
                        <button
                          key={g.id}
                          type="button"
                          onClick={() => {
                            const nextIds = checked
                              ? day.groupIds.filter((id) => id !== g.id)
                              : [...day.groupIds, g.id];
                            updateDayEntry(target, day.id, {
                              groupIds: nextIds,
                              groupId: nextIds[0] || '',
                            });
                          }}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-xs font-semibold cursor-pointer ${
                            checked
                              ? 'bg-slate-900 text-white border-slate-900'
                              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                          }`}
                        >
                          {checked && <Check className="w-3 h-3" />}
                          <span>{g.name}</span>
                        </button>
                      );
                    })
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={day.customTitle || ''}
                    onChange={(e) =>
                      updateDayEntry(target, day.id, { customTitle: e.target.value })
                    }
                    placeholder="عنوان مخصص لليوم (اختياري)"
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs"
                  />
                  <input
                    type="text"
                    value={day.notes || ''}
                    onChange={(e) => updateDayEntry(target, day.id, { notes: e.target.value })}
                    placeholder="ملاحظات (اختياري)"
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs"
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );

  return (
    <div className="space-y-6">
      {/* Top Action Bar */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
            <Layers className="w-5 h-5 text-sky-600" />
            <span>البرامج والفصول والمجموعات والجدول اليومي</span>
          </h2>
          <p className="text-xs text-slate-500">
            متوافق مع أوراق <span className="font-mono">مجموعات_الجدول</span> و
            <span className="font-mono"> الجدول_اليومي</span> بنفس هيكل <span className="font-mono">spoke-2</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {dirty && (
            <span className="px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-xs font-semibold">
              تغييرات غير محفوظة
            </span>
          )}
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadFromSheets()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>تحديث من الشيت</span>
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSaveToSheets()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-sky-600 text-white text-xs font-semibold hover:bg-sky-700 cursor-pointer disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{saving ? 'جارٍ الحفظ...' : 'حفظ ومزامنة إلى الشيت'}</span>
          </button>
        </div>
      </div>

      {/* Active Program Selector */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-bold text-slate-700">
            البرامج التدريبية ({draft.programs.length}):
          </span>
          <button
            type="button"
            onClick={() => setShowNewProgram((v) => !v)}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>إضافة برنامج جديد</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {draft.programs.map((prog) => {
            const color = PROGRAM_COLOR_META[prog.color || 'emerald'] || PROGRAM_COLOR_META.emerald;
            const isSelected = prog.id === activeProgram?.id;
            const count = subscriberCounts.byProg[prog.id] || 0;
            return (
              <button
                key={prog.id}
                type="button"
                onClick={() => setActiveProgramId(prog.id)}
                className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border text-xs font-bold transition-colors cursor-pointer ${
                  isSelected ? color.activeBtnCls : `${color.badgeCls} hover:opacity-90`
                }`}
              >
                <span className={`w-2 h-2 rounded-full ${isSelected ? 'bg-white' : color.dotCls}`} />
                <span>{prog.name}</span>
                {prog.isDefault && (
                  <span className={`text-[10px] ${isSelected ? 'text-white/80' : 'opacity-70'}`}>
                    (افتراضي)
                  </span>
                )}
                <span
                  className={`font-mono text-[10px] px-1.5 py-0.5 rounded ${
                    isSelected ? 'bg-white/20 text-white' : 'bg-white/70 text-slate-700'
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        {showNewProgram && (
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">اسم البرنامج</label>
              <input
                type="text"
                value={newProgName}
                onChange={(e) => setNewProgName(e.target.value)}
                placeholder="مثال: المستوى المتوسط"
                className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">اللون</label>
              <select
                value={newProgColor}
                onChange={(e) => setNewProgColor(e.target.value as ProgramColorKey)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs"
              >
                {Object.entries(PROGRAM_COLOR_META).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v.labelAr}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">نسخ مجموعات من</label>
              <select
                value={newProgCloneFrom}
                onChange={(e) => setNewProgCloneFrom(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs"
              >
                <option value="">بدء فارغاً</option>
                {draft.programs.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-4 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowNewProgram(false)}
                className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-600 cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={handleCreateProgram}
                className="px-4 py-1.5 rounded-lg bg-sky-600 text-white text-xs font-semibold hover:bg-sky-700 cursor-pointer"
              >
                إنشاء البرنامج
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Sub-Navigation */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        {(
          [
            { id: 'programs', label: 'إعدادات البرنامج والفصول', icon: Layers },
            { id: 'groups', label: `المجموعات (${programGroups.length})`, icon: FolderKanban },
            { id: 'calendar', label: `الجدول اليومي (${classroomDays.length})`, icon: Calendar },
            { id: 'custom', label: `الجداول الخاصة (${programCustomPlans.length})`, icon: UserCheck },
            { id: 'master_calendar', label: 'التقويم الشامل', icon: CalendarDays },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = section === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setSection(item.id)}
              className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                active
                  ? 'bg-slate-900 text-white'
                  : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {/* SECTION 1: PROGRAM SETTINGS & MULTIPLE CLASSROOMS */}
      {section === 'programs' && activeProgram && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Program Settings */}
          <div className="lg:col-span-6 bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-sm font-bold text-slate-900">إعدادات برنامج «{activeProgram.name}»</h3>
              <div className="flex items-center gap-2">
                {!activeProgram.isDefault && (
                  <button
                    type="button"
                    onClick={() => handleSetDefaultProgram(activeProgram.id)}
                    className="px-2.5 py-1 rounded-lg border border-sky-200 bg-sky-50 text-sky-700 text-[11px] font-semibold cursor-pointer"
                  >
                    تعيين كافتراضي
                  </button>
                )}
                {draft.programs.length > 1 && (
                  <button
                    type="button"
                    onClick={() => handleDeleteProgram(activeProgram)}
                    className="p-1.5 rounded-lg text-red-600 hover:bg-red-50 cursor-pointer"
                    title="حذف البرنامج"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">اسم البرنامج</label>
                <input
                  type="text"
                  value={activeProgram.name}
                  onChange={(e) =>
                    updateDraft((prev) => ({
                      ...prev,
                      programs: prev.programs.map((p) =>
                        p.id === activeProgram.id ? { ...p, name: e.target.value } : p
                      ),
                    }))
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">لون البرنامج</label>
                <select
                  value={activeProgram.color || 'emerald'}
                  onChange={(e) =>
                    updateDraft((prev) => ({
                      ...prev,
                      programs: prev.programs.map((p) =>
                        p.id === activeProgram.id
                          ? { ...p, color: e.target.value as ProgramColorKey }
                          : p
                      ),
                    }))
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs bg-white"
                >
                  {Object.entries(PROGRAM_COLOR_META).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v.labelAr}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">وصف مختصر</label>
              <input
                type="text"
                value={activeProgram.description || ''}
                onChange={(e) =>
                  updateDraft((prev) => ({
                    ...prev,
                    programs: prev.programs.map((p) =>
                      p.id === activeProgram.id ? { ...p, description: e.target.value } : p
                    ),
                  }))
                }
                placeholder="مثال: برنامج تأسيسي للمشتركين الجدد"
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">تاريخ البدء</label>
                <input
                  type="date"
                  value={activeProgram.settings.programStartDate || ''}
                  onChange={(e) =>
                    updateDraft((prev) => ({
                      ...prev,
                      programs: prev.programs.map((p) =>
                        p.id === activeProgram.id
                          ? { ...p, settings: { ...p.settings, programStartDate: e.target.value } }
                          : p
                      ),
                    }))
                  }
                  className="w-full px-2.5 py-2 rounded-lg border border-slate-200 text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">تاريخ الانتهاء</label>
                <input
                  type="date"
                  value={activeProgram.settings.programEndDate || ''}
                  onChange={(e) =>
                    updateDraft((prev) => ({
                      ...prev,
                      programs: prev.programs.map((p) =>
                        p.id === activeProgram.id
                          ? { ...p, settings: { ...p.settings, programEndDate: e.target.value } }
                          : p
                      ),
                    }))
                  }
                  className="w-full px-2.5 py-2 rounded-lg border border-slate-200 text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">تاريخ الأرشفة</label>
                <input
                  type="date"
                  value={activeProgram.settings.archiveDate || ''}
                  onChange={(e) =>
                    updateDraft((prev) => ({
                      ...prev,
                      programs: prev.programs.map((p) =>
                        p.id === activeProgram.id
                          ? { ...p, settings: { ...p.settings, archiveDate: e.target.value } }
                          : p
                      ),
                    }))
                  }
                  className="w-full px-2.5 py-2 rounded-lg border border-slate-200 text-xs font-mono"
                />
              </div>
            </div>

            <label className="flex items-start gap-2.5 p-3 rounded-xl bg-sky-50/70 border border-sky-200 cursor-pointer">
              <input
                type="checkbox"
                checked={activeProgram.settings.lockFutureDays}
                onChange={(e) =>
                  updateDraft((prev) => ({
                    ...prev,
                    programs: prev.programs.map((p) =>
                      p.id === activeProgram.id
                        ? { ...p, settings: { ...p.settings, lockFutureDays: e.target.checked } }
                        : p
                    ),
                  }))
                }
                className="mt-0.5"
              />
              <span className="text-xs text-slate-800">
                <strong className="block">تفعيل التحكم بالجدول (إظهار رسالة الموعد قبل حلول اليوم)</strong>
                عند نقر المشترك على نقطة تفاعلية لدرس مستقبلي أو غير مجدول، تظهر له رسالة «سيظهر هذا الدرس في اليوم المحدد حسب برنامجك التدريبي» بدون إظهار قفل فوق الصفحة.
              </span>
            </label>
          </div>

          {/* Multiple Classrooms inside active program */}
          <div className="lg:col-span-6 bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
            <div className="border-b border-slate-100 pb-3">
              <h3 className="text-sm font-bold text-slate-900">
                فصول برنامج «{activeProgram.name}» ({programClassrooms.length})
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                تشترك الفصول في مجموعات ودروس البرنامج، ولكل فصل تقويمه وتواريخه المستقلة.
              </p>
            </div>

            <div className="flex gap-2">
              <input
                type="text"
                value={newClsName}
                onChange={(e) => setNewClsName(e.target.value)}
                placeholder="اسم فصل جديد (مثال: الفصل المسائي B)"
                className="flex-1 px-3 py-2 rounded-lg border border-slate-200 text-xs"
              />
              <button
                type="button"
                onClick={handleAddClassroom}
                className="inline-flex items-center gap-1 px-3.5 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 cursor-pointer shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>إضافة فصل</span>
              </button>
            </div>

            <div className="space-y-3">
              {programClassrooms.map((cls) => {
                const isSelected = cls.id === activeClassroom?.id;
                const cCount = subscriberCounts.byCls[cls.id] || 0;
                const dCount = draft.days.filter(
                  (d) => d.programId === activeProgram.id && d.classroomId === cls.id
                ).length;
                return (
                  <div
                    key={cls.id}
                    className={`rounded-xl border p-3.5 space-y-2.5 ${
                      isSelected ? 'border-sky-400 bg-sky-50/40' : 'border-slate-200 bg-slate-50/50'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0 flex-1">
                        <input
                          type="text"
                          value={cls.name}
                          onChange={(e) =>
                            updateDraft((prev) => ({
                              ...prev,
                              classrooms: prev.classrooms.map((c) =>
                                c.id === cls.id ? { ...c, name: e.target.value } : c
                              ),
                            }))
                          }
                          className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-xs font-bold text-slate-900 flex-1 min-w-[140px]"
                        />
                        <span className="text-[11px] font-mono text-slate-500 shrink-0">
                          {cCount} مشترك · {dCount} يوم
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        {!cls.isDefault && (
                          <button
                            type="button"
                            onClick={() =>
                              updateDraft((prev) => ({
                                ...prev,
                                classrooms: prev.classrooms.map((c) =>
                                  c.programId === activeProgram.id
                                    ? { ...c, isDefault: c.id === cls.id }
                                    : c
                                ),
                              }))
                            }
                            className="px-2 py-1 rounded-lg border border-slate-200 bg-white text-[10px] font-semibold text-slate-700 cursor-pointer"
                          >
                            افتراضي
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setActiveClassroomId(cls.id);
                            setSection('calendar');
                          }}
                          className="px-2.5 py-1 rounded-lg bg-sky-600 text-white text-[10px] font-semibold cursor-pointer"
                        >
                          الجدول
                        </button>
                        {programClassrooms.length > 1 && (
                          <button
                            type="button"
                            onClick={() => handleDeleteClassroom(cls)}
                            className="p-1 rounded-lg text-red-600 hover:bg-red-50 cursor-pointer"
                            title="حذف الفصل"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 text-[11px]">
                      <label className="inline-flex items-center gap-1.5 cursor-pointer text-slate-700">
                        <input
                          type="checkbox"
                          checked={cls.settings.lockFutureDays}
                          onChange={(e) =>
                            updateDraft((prev) => ({
                              ...prev,
                              classrooms: prev.classrooms.map((c) =>
                                c.id === cls.id
                                  ? { ...c, settings: { ...c.settings, lockFutureDays: e.target.checked } }
                                  : c
                              ),
                            }))
                          }
                        />
                        <span>تقييد الأيام القادمة</span>
                      </label>
                      <label className="inline-flex items-center gap-1.5 text-slate-600">
                        <span>الأرشفة:</span>
                        <input
                          type="date"
                          value={cls.settings.archiveDate || ''}
                          onChange={(e) =>
                            updateDraft((prev) => ({
                              ...prev,
                              classrooms: prev.classrooms.map((c) =>
                                c.id === cls.id
                                  ? { ...c, settings: { ...c.settings, archiveDate: e.target.value } }
                                  : c
                              ),
                            }))
                          }
                          className="px-2 py-0.5 rounded border border-slate-200 bg-white font-mono text-[11px]"
                        />
                      </label>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* SECTION 2: GROUPS (LESSONS -> GROUPS) */}
      {section === 'groups' && activeProgram && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-4 bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
            <h3 className="text-sm font-bold text-slate-900">
              مجموعات «{activeProgram.name}» ({programGroups.length})
            </h3>
            <div className="space-y-2">
              <input
                type="text"
                value={newGroupName}
                onChange={(e) => setNewGroupName(e.target.value)}
                placeholder="اسم المجموعة (مثال: المجموعة 1)"
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs"
              />
              <input
                type="text"
                value={newGroupDesc}
                onChange={(e) => setNewGroupDesc(e.target.value)}
                placeholder="وصف مختصر (اختياري)"
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs"
              />
              <button
                type="button"
                onClick={handleAddGroup}
                className="w-full py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 cursor-pointer inline-flex items-center justify-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>إضافة مجموعة</span>
              </button>
            </div>

            <div className="space-y-2 pt-2 border-t border-slate-100">
              {programGroups.length === 0 ? (
                <p className="text-xs text-slate-500 text-center py-6">
                  لا توجد مجموعات في هذا البرنامج بعد.
                </p>
              ) : (
                programGroups.map((g) => {
                  const isSel = g.id === activeGroup?.id;
                  return (
                    <div
                      key={g.id}
                      onClick={() => setActiveGroupId(g.id)}
                      className={`p-3 rounded-xl border flex items-center justify-between gap-2 cursor-pointer ${
                        isSel
                          ? 'bg-sky-50 border-sky-400 text-sky-950'
                          : 'bg-slate-50 border-slate-200 text-slate-800 hover:bg-slate-100'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-bold truncate">{g.name}</div>
                        <div className="text-[11px] text-slate-500">{g.lessons.length} دروس</div>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          updateDraft((prev) => ({
                            ...prev,
                            groups: prev.groups.filter((x) => x.id !== g.id),
                            days: prev.days.map((d) => ({
                              ...d,
                              groupIds: d.groupIds.filter((id) => id !== g.id),
                            })),
                          }));
                        }}
                        className="p-1.5 rounded-lg text-red-600 hover:bg-red-100 cursor-pointer"
                        title="حذف المجموعة"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          <div className="lg:col-span-8 bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
            {!activeGroup ? (
              <div className="py-12 text-center text-sm text-slate-500">
                اختر أو أنشئ مجموعة من القائمة الجانبية لإضافة الدروس إليها.
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
                  <div className="space-y-0.5">
                    <h3 className="text-sm font-bold text-slate-900">
                      تحديد دروس «{activeGroup.name}»
                    </h3>
                    <p className="text-xs text-slate-500">
                      اختر من دروس الفيديو التفاعلي وواجبات الصورة/الصوت وتمارين مطابقة الكلمات.
                    </p>
                  </div>
                  <span className="text-xs font-mono font-bold text-sky-700 bg-sky-50 px-2.5 py-1 rounded-lg border border-sky-200">
                    {activeGroup.lessons.length} مختارة
                  </span>
                </div>

                {/* Automatic Linked-Book Filter Bar (1-to-1) */}
                <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs">
                  {linkedBookForActiveProgram ? (
                    <>
                      <span className="inline-flex items-center gap-1.5 text-slate-700 font-semibold">
                        <BookOpen className="w-3.5 h-3.5 text-sky-600 shrink-0" />
                        <span>
                          الكتاب المرتبط تلقائياً:{' '}
                          <strong className="text-slate-900">{linkedBookForActiveProgram.title}</strong>
                          {loadingBookHotspotsId === linkedBookForActiveProgram.id
                            ? ' (جارٍ قراءة دروس الكتاب...)'
                            : linkedBookMatchedCount > 0
                              ? ` (${linkedBookMatchedCount} درس/تمرين)`
                              : ' — لا توجد نقاط دروس مربوطة بهذا الكتاب بعد، تُعرض كل الدروس'}
                        </span>
                      </span>
                      {linkedBookMatchedCount > 0 && (
                        <button
                          type="button"
                          onClick={() => setShowOtherBookLessons((v) => !v)}
                          className="text-[11px] font-bold text-sky-700 hover:underline cursor-pointer shrink-0"
                        >
                          {showOtherBookLessons
                            ? 'عرض دروس هذا الكتاب فقط'
                            : 'عرض دروس الكتب الأخرى أيضاً'}
                        </button>
                      )}
                    </>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 text-slate-500">
                      <BookOpen className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        لم يُربَط كتاب بهذا البرنامج بعد (من تبويب «إدارة الكتب») — تُعرض حالياً جميع الدروس.
                      </span>
                    </span>
                  )}
                </div>

                {displayedLessonRefs.length === 0 ? (
                  <div className="py-10 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-xl">
                    لا توجد دروس فيديو أو تمارين مطابقة مضافة بعد. أضفها من تبويب «الفيديو التفاعلي» أو «مطابقة الكلمات».
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {displayedLessonRefs.map((ref) => {
                      const inCurrent = activeGroup.lessons.some((l) => l.key === ref.key);
                      const otherGroup = programGroups.find(
                        (g) => g.id !== activeGroup.id && g.lessons.some((l) => l.key === ref.key)
                      );
                      const meta = SCHEDULE_LESSON_TYPE_META[ref.exerciseType];
                      return (
                        <button
                          key={ref.key}
                          type="button"
                          onClick={() => handleToggleLessonInGroup(activeGroup.id, ref)}
                          className={`p-3 rounded-xl border text-right flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                            inCurrent
                              ? 'bg-emerald-50 border-emerald-400 text-emerald-950'
                              : otherGroup
                                ? 'bg-amber-50/70 border-amber-200 text-slate-800 hover:bg-amber-100/70'
                                : 'bg-white border-slate-200 text-slate-800 hover:bg-slate-50'
                          }`}
                        >
                          <div className="min-w-0 space-y-1">
                            <span
                              className={`inline-block text-[10px] font-bold px-2 py-0.5 rounded border ${meta.badgeCls}`}
                            >
                              {meta.shortAr}
                            </span>
                            <div className="text-xs font-semibold truncate">{ref.topicName}</div>
                          </div>
                          <div className="shrink-0 text-[10px] font-bold">
                            {inCurrent ? (
                              <span className="text-emerald-700 inline-flex items-center gap-1">
                                <Check className="w-3.5 h-3.5" />
                                مختار
                              </span>
                            ) : otherGroup ? (
                              <span className="text-amber-800">في: {otherGroup.name}</span>
                            ) : (
                              <span className="text-slate-400">متاح</span>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {/* SECTION 3: DAILY SCHEDULE PER CLASSROOM */}
      {section === 'calendar' && activeProgram && (
        <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold text-slate-700">الفصل:</span>
              {programClassrooms.map((cls) => (
                <button
                  key={cls.id}
                  type="button"
                  onClick={() => setActiveClassroomId(cls.id)}
                  className={`px-3 py-1.5 rounded-lg border text-xs font-bold cursor-pointer ${
                    cls.id === activeClassroom?.id
                      ? 'bg-sky-600 text-white border-sky-600'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {cls.name}
                </button>
              ))}
            </div>
            <span className="text-xs text-slate-500 font-mono">
              {classroomDays.length} يوم مجدول
            </span>
          </div>

          {activeClassroom && renderDaysEditor('classroom', classroomDays)}
        </div>
      )}

      {/* SECTION 4: CUSTOM SCHEDULES */}
      {section === 'custom' && activeProgram && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-4 bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
            <div className="space-y-1">
              <h3 className="text-sm font-bold text-slate-900">
                الجداول الخاصة — «{activeProgram.name}»
              </h3>
              <p className="text-[11px] text-slate-500">
                خطة مستقلة لمشترك أو أكثر تتجاوز تقويم الفصل العام.
              </p>
            </div>
            <div className="space-y-2">
              <input
                type="text"
                value={newCustomName}
                onChange={(e) => setNewCustomName(e.target.value)}
                placeholder="اسم الجدول الخاص"
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs"
              />
              <input
                type="text"
                value={newCustomNotes}
                onChange={(e) => setNewCustomNotes(e.target.value)}
                placeholder="ملاحظة (اختياري)"
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs"
              />
              <button
                type="button"
                onClick={handleCreateCustomPlan}
                className="w-full py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 cursor-pointer inline-flex items-center justify-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>إنشاء جدول خاص</span>
              </button>
            </div>

            <div className="space-y-2 border-t border-slate-100 pt-3">
              {programCustomPlans.length === 0 ? (
                <p className="text-xs text-slate-500 text-center py-6">لا توجد جداول خاصة بعد.</p>
              ) : (
                programCustomPlans.map((plan) => (
                  <div
                    key={plan.id}
                    onClick={() => setActiveCustomId(plan.id)}
                    className={`p-3 rounded-xl border flex items-center justify-between gap-2 cursor-pointer ${
                      plan.id === activeCustomPlan?.id
                        ? 'bg-sky-50 border-sky-400'
                        : 'bg-slate-50 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-900 truncate">{plan.name}</div>
                      <div className="text-[11px] text-slate-500">
                        {plan.studentIds.length} مشترك · {plan.days.length} يوم
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        updateDraft((prev) => ({
                          ...prev,
                          customSchedules: prev.customSchedules.filter((x) => x.id !== plan.id),
                        }));
                      }}
                      className="p-1.5 rounded-lg text-red-600 hover:bg-red-100 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="lg:col-span-8 bg-white rounded-2xl border border-slate-200 p-5 space-y-5">
            {!activeCustomPlan ? (
              <div className="py-12 text-center text-sm text-slate-500">
                اختر أو أنشئ جدولاً خاصاً لربط المشتركين وتحديد أيامهم.
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">{activeCustomPlan.name}</h3>
                    <p className="text-xs text-slate-500">
                      اختر المشتركين، ويمكنك تحويل أي مشترك إلى «جدول خاص فقط» لإخراجه من الفصل العام.
                    </p>
                  </div>
                  <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={activeCustomPlan.enabled !== false}
                      onChange={(e) =>
                        updateDraft((prev) => ({
                          ...prev,
                          customSchedules: prev.customSchedules.map((p) =>
                            p.id === activeCustomPlan.id ? { ...p, enabled: e.target.checked } : p
                          ),
                        }))
                      }
                    />
                    <span>مفعّل</span>
                  </label>
                </div>

                {/* Subscribers Picker */}
                <div className="space-y-2.5 p-4 rounded-xl bg-slate-50 border border-slate-200">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-800 inline-flex items-center gap-1.5">
                      <Users className="w-3.5 h-3.5 text-sky-600" />
                      المشتركون في هذا الجدول ({activeCustomPlan.studentIds.length})
                    </span>
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={studentSearch}
                        onChange={(e) => setStudentSearch(e.target.value)}
                        placeholder="بحث بالاسم أو ID..."
                        className="pr-8 pl-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs"
                      />
                    </div>
                  </div>

                  <div className="max-h-56 overflow-y-auto space-y-1.5">
                    {filteredRegistrants.map((reg) => {
                      const sid = normalizeScheduleDigits(reg.id);
                      const inPlan = activeCustomPlan.studentIds.some(
                        (id) => normalizeScheduleDigits(id) === sid
                      );
                      const isCustomOnly = isCustomOnlyClassroomValue(reg.classroomId);
                      return (
                        <div
                          key={reg.id}
                          className={`p-2.5 rounded-lg border flex flex-wrap items-center justify-between gap-2 ${
                            inPlan ? 'bg-sky-50 border-sky-300' : 'bg-white border-slate-200'
                          }`}
                        >
                          <label className="flex items-center gap-2 cursor-pointer min-w-0 flex-1">
                            <input
                              type="checkbox"
                              checked={inPlan}
                              onChange={() => handleToggleStudentInCustomPlan(activeCustomPlan, reg)}
                            />
                            <span className="text-xs font-bold text-slate-900 truncate">
                              {reg.name}
                            </span>
                            <span className="text-[11px] font-mono text-slate-500">({reg.id})</span>
                          </label>
                          {inPlan && (
                            <button
                              type="button"
                              disabled={studentBusyId === reg.id}
                              onClick={() =>
                                void handleSetSubscriberCustomOnly(reg, !isCustomOnly)
                              }
                              className={`px-2.5 py-1 rounded-lg text-[10px] font-bold border cursor-pointer disabled:opacity-50 ${
                                isCustomOnly
                                  ? 'bg-purple-100 text-purple-900 border-purple-300'
                                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                              }`}
                            >
                              {studentBusyId === reg.id
                                ? 'جارٍ التحديث...'
                                : isCustomOnly
                                  ? 'جدول خاص فقط (اضغط للإعادة للفصل)'
                                  : 'تحويل إلى جدول خاص فقط'}
                            </button>
                          )}
                        </div>
                      );
                    })}
                    {filteredRegistrants.length === 0 && (
                      <div className="text-xs text-slate-500 text-center py-4">
                        لا يوجد مشتركون مطابقون.
                      </div>
                    )}
                  </div>
                </div>

                {/* Custom Schedule Settings */}
                <div className="flex flex-wrap items-center gap-4 text-xs">
                  <label className="inline-flex items-center gap-2 cursor-pointer text-slate-700 font-semibold">
                    <input
                      type="checkbox"
                      checked={activeCustomPlan.settings.lockFutureDays}
                      onChange={(e) =>
                        updateDraft((prev) => ({
                          ...prev,
                          customSchedules: prev.customSchedules.map((p) =>
                            p.id === activeCustomPlan.id
                              ? { ...p, settings: { ...p.settings, lockFutureDays: e.target.checked } }
                              : p
                          ),
                        }))
                      }
                    />
                    <span>تقييد الأيام القادمة في هذا الجدول الخاص</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      updateDraft((prev) => ({
                        ...prev,
                        customSchedules: prev.customSchedules.map((p) =>
                          p.id === activeCustomPlan.id
                            ? { ...p, days: classroomDays.map((d) => ({ ...d, id: `c_${d.id}_${Date.now()}` })) }
                            : p
                        ),
                      }));
                      onNotice('success', 'تم نسخ أيام الفصل الافتراضي إلى الجدول الخاص.');
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 font-semibold cursor-pointer"
                  >
                    <Copy className="w-3 h-3" />
                    <span>نسخ من جدول الفصل الحالي</span>
                  </button>
                </div>

                {renderDaysEditor('custom', activeCustomPlan.days)}
              </>
            )}
          </div>
        </div>
      )}

      {/* SECTION 5: MASTER ADMINISTRATIVE CALENDAR (ALL PROGRAMS + CLASSROOMS + CUSTOM) */}
      {section === 'master_calendar' && (
        <MasterCalendarPanel schedule={draft} books={books} />
      )}
    </div>
  );
}
