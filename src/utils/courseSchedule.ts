import type {
  BookSummary,
  CourseClassroom,
  CourseCustomSchedulePlan,
  CourseProgram,
  CourseScheduleData,
  CourseScheduleDay,
  CourseScheduleSettings,
  HotspotItem,
  MatchingLessonSubject,
  ProgramColorKey,
  ScheduleDayType,
  ScheduleLessonRef,
  ScheduleLessonType,
  SubscriberProfile,
  VideoLesson,
} from '../types/flipbook';

export const DEFAULT_PROGRAM_ID = 'prog_default';
export const DEFAULT_CLASSROOM_ID = 'cls_default';
export const CUSTOM_ONLY_CLASSROOM_KEY = '__CUSTOM_ONLY__';
export const CUSTOM_ONLY_CLASSROOM_SHEET_LABEL = 'جدول خاص فقط';

export const PROGRAM_COLOR_META: Record<
  ProgramColorKey,
  {
    labelAr: string;
    badgeCls: string;
    activeBtnCls: string;
    dotCls: string;
  }
> = {
  emerald: {
    labelAr: 'أخضر زمردي',
    badgeCls: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    activeBtnCls: 'bg-emerald-600 text-white border-emerald-600',
    dotCls: 'bg-emerald-500',
  },
  indigo: {
    labelAr: 'أزرق نيلي',
    badgeCls: 'bg-indigo-50 text-indigo-800 border-indigo-200',
    activeBtnCls: 'bg-indigo-600 text-white border-indigo-600',
    dotCls: 'bg-indigo-500',
  },
  amber: {
    labelAr: 'ذهبي كهرماني',
    badgeCls: 'bg-amber-50 text-amber-900 border-amber-200',
    activeBtnCls: 'bg-amber-600 text-white border-amber-600',
    dotCls: 'bg-amber-500',
  },
  rose: {
    labelAr: 'وردي قرمزي',
    badgeCls: 'bg-rose-50 text-rose-800 border-rose-200',
    activeBtnCls: 'bg-rose-600 text-white border-rose-600',
    dotCls: 'bg-rose-500',
  },
  sky: {
    labelAr: 'سماوي',
    badgeCls: 'bg-sky-50 text-sky-800 border-sky-200',
    activeBtnCls: 'bg-sky-600 text-white border-sky-600',
    dotCls: 'bg-sky-500',
  },
  purple: {
    labelAr: 'بنفسجي',
    badgeCls: 'bg-purple-50 text-purple-800 border-purple-200',
    activeBtnCls: 'bg-purple-600 text-white border-purple-600',
    dotCls: 'bg-purple-500',
  },
};

export const SCHEDULE_DAY_TYPE_META: Record<
  ScheduleDayType,
  {
    labelAr: string;
    cardCls: string;
    badgeCls: string;
  }
> = {
  lesson: {
    labelAr: 'درس عادي',
    cardCls: 'bg-emerald-50/70 border-emerald-200',
    badgeCls: 'bg-emerald-100 text-emerald-900 border-emerald-300',
  },
  review: {
    labelAr: 'مراجعة',
    cardCls: 'bg-sky-50/70 border-sky-200',
    badgeCls: 'bg-sky-100 text-sky-900 border-sky-300',
  },
  exam: {
    labelAr: 'امتحان',
    cardCls: 'bg-rose-50/70 border-rose-200',
    badgeCls: 'bg-rose-100 text-rose-900 border-rose-300',
  },
  attendance: {
    labelAr: 'حصة حضور',
    cardCls: 'bg-purple-50/70 border-purple-200',
    badgeCls: 'bg-purple-100 text-purple-900 border-purple-300',
  },
};

export const SCHEDULE_LESSON_TYPE_META: Record<
  ScheduleLessonType,
  {
    labelAr: string;
    shortAr: string;
    badgeCls: string;
  }
> = {
  video: {
    labelAr: 'فيديو تفاعلي',
    shortAr: 'فيديو',
    badgeCls: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  },
  image_homework: {
    labelAr: 'تصوير صورة',
    shortAr: 'صورة',
    badgeCls: 'bg-sky-50 text-sky-800 border-sky-200',
  },
  audio_homework: {
    labelAr: 'تسجيل صوت',
    shortAr: 'صوت',
    badgeCls: 'bg-amber-50 text-amber-900 border-amber-200',
  },
  matching: {
    labelAr: 'مطابقة الكلمات',
    shortAr: 'وصل',
    badgeCls: 'bg-purple-50 text-purple-800 border-purple-200',
  },
};

export function normalizeScheduleDigits(input: string): string {
  return String(input || '')
    .replace(/[\u0660-\u0669]/g, (c) => String(c.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (c) => String(c.charCodeAt(0) - 0x06f0))
    .trim();
}

export function normalizeScheduleLabel(input?: string): string {
  return String(input || '')
    .replace(/[\u0617-\u061A\u064B-\u0652\u0670]/g, '')
    .toLowerCase()
    .replace(/[إأآا]/g, 'ا')
    .replace(/[ىي]/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/\s+/g, ' ')
    .trim();
}

export function isCustomOnlyClassroomValue(val?: string): boolean {
  const norm = String(val || '').trim().toLowerCase();
  return (
    norm === CUSTOM_ONLY_CLASSROOM_KEY.toLowerCase() ||
    norm === CUSTOM_ONLY_CLASSROOM_SHEET_LABEL ||
    norm === 'بدون فصل' ||
    norm === 'بدون فصل (جدول خاص)' ||
    norm === 'custom_only'
  );
}

export function getDefaultClassroomIdForProgram(programId?: string): string {
  const clean = String(programId || '').trim() || DEFAULT_PROGRAM_ID;
  return clean === DEFAULT_PROGRAM_ID ? DEFAULT_CLASSROOM_ID : `cls_${clean}_default`;
}

export function getLocalDeviceTimezone(): string {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (tz && tz.trim()) return tz.trim();
  } catch {
    // ignore
  }
  return 'Asia/Riyadh';
}

export function getTodayLocalISO(timezone?: string): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: (timezone || '').trim() || getLocalDeviceTimezone(),
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(new Date());
    const y = parts.find((p) => p.type === 'year')?.value;
    const m = parts.find((p) => p.type === 'month')?.value;
    const d = parts.find((p) => p.type === 'day')?.value;
    if (y && m && d) return `${y}-${m}-${d}`;
  } catch {
    // fallback
  }
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')}`;
}

export function normalizeDateISO(raw?: string): string {
  const s = normalizeScheduleDigits(String(raw || '').trim());
  if (!s) return '';
  const m = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (m) {
    return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  }
  return '';
}

export function formatScheduleDateLabel(iso?: string): string {
  const clean = normalizeDateISO(iso);
  if (!clean) return '';
  const [y, m, d] = clean.split('-').map(Number);
  if (!y || !m || !d) return clean;
  try {
    const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
    return new Intl.DateTimeFormat('ar-SA', {
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      timeZone: 'UTC',
    }).format(dt);
  } catch {
    return clean;
  }
}

export function createDefaultScheduleSettings(courseTitle = 'جدول الدورة اليومي'): CourseScheduleSettings {
  return {
    lockFutureDays: true,
    courseTitle,
    defaultStartTime: '',
    durationMinutes: 60,
    timezone: getLocalDeviceTimezone(),
    graceMinutes: 10,
    reminderMinutesBefore: 15,
    absenceGraceMinutes: 30,
    autoSendReminders: false,
    autoMarkAbsent: false,
    programStartDate: '',
    programEndDate: '',
    archiveDate: '',
    genWeekdays: [6, 0, 1, 2, 3],
    genDayType: 'lesson',
    genGroupsPerDay: '1',
    genMode: 'replace',
    defaultAttendanceMode: 'live',
    defaultLiveUrl: '',
    defaultClassroomLocation: '',
  };
}

export function createDefaultCourseProgram(
  overrides?: Partial<CourseProgram>
): CourseProgram {
  return {
    id: DEFAULT_PROGRAM_ID,
    name: 'البرنامج الافتراضي',
    description: '',
    color: 'emerald',
    isDefault: true,
    settings: createDefaultScheduleSettings('جدول البرنامج الافتراضي'),
    createdAt: getTodayLocalISO(),
    ...overrides,
  };
}

export function createDefaultCourseClassroomForProgram(
  program: Pick<CourseProgram, 'id' | 'name' | 'settings'>
): CourseClassroom {
  return {
    id: getDefaultClassroomIdForProgram(program.id),
    programId: program.id,
    name: 'الفصل الأساسي (الافتراضي)',
    description: '',
    isDefault: true,
    settings: { ...createDefaultScheduleSettings(program.settings?.courseTitle || program.name), ...program.settings },
    createdAt: getTodayLocalISO(),
  };
}

export function createEmptyCourseSchedule(): CourseScheduleData {
  const defProg = createDefaultCourseProgram();
  const defCls = createDefaultCourseClassroomForProgram(defProg);
  return {
    programs: [defProg],
    classrooms: [defCls],
    groups: [],
    days: [],
    customSchedules: [],
    settings: { ...defProg.settings },
  };
}

export function buildScheduleLessonKey(
  exerciseType: ScheduleLessonType,
  topicName: string,
  lessonId?: string
): string {
  if (
    (exerciseType === 'video' ||
      exerciseType === 'image_homework' ||
      exerciseType === 'audio_homework') &&
    lessonId
  ) {
    return `${exerciseType}::${lessonId.trim()}`;
  }
  return `${exerciseType}::${topicName.trim()}`;
}

export function parseScheduleGroupIds(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw.map((x) => String(x || '').trim()).filter(Boolean);
  }
  const s = String(raw || '').trim();
  if (!s) return [];
  if (s.startsWith('[')) {
    try {
      const parsed = JSON.parse(s) as unknown;
      if (Array.isArray(parsed)) {
        return parsed.map((x) => String(x || '').trim()).filter(Boolean);
      }
    } catch {
      // ignore
    }
  }
  return s
    .split(/[,|]+/)
    .map((x) => x.trim())
    .filter(Boolean);
}

export function normalizeCourseScheduleData(raw: unknown): CourseScheduleData {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const rawSettings =
    obj.settings && typeof obj.settings === 'object'
      ? (obj.settings as Partial<CourseScheduleSettings>)
      : {};
  const baseSettings: CourseScheduleSettings = {
    ...createDefaultScheduleSettings(),
    ...rawSettings,
  };

  let programs: CourseProgram[] = Array.isArray(obj.programs)
    ? (obj.programs as Array<Record<string, unknown>>)
        .map((p, idx) => ({
          id: String(p.id || `prog_${idx + 1}`).trim(),
          name: String(p.name || `برنامج ${idx + 1}`).trim(),
          description: String(p.description || '').trim(),
          welcomeTitle: String(p.welcomeTitle || '').trim(),
          welcomeMessage: String(p.welcomeMessage || '').trim(),
          color: (p.color as ProgramColorKey) || 'emerald',
          isDefault: Boolean(p.isDefault),
          settings: {
            ...createDefaultScheduleSettings(String(p.name || 'جدول الدورة اليومي')),
            ...(p.settings && typeof p.settings === 'object'
              ? (p.settings as Partial<CourseScheduleSettings>)
              : {}),
          },
          createdAt: String(p.createdAt || '').trim(),
        }))
        .filter((p) => p.id && p.name)
    : [];

  if (programs.length === 0) {
    programs = [createDefaultCourseProgram({ settings: baseSettings })];
  }
  if (!programs.some((p) => p.isDefault)) {
    programs[0].isDefault = true;
  }

  const defaultProgram = programs.find((p) => p.isDefault) || programs[0];

  let classrooms: CourseClassroom[] = Array.isArray(obj.classrooms)
    ? (obj.classrooms as Array<Record<string, unknown>>)
        .map((c, idx) => {
          const pid = String(c.programId || defaultProgram.id).trim();
          const prog = programs.find((p) => p.id === pid) || defaultProgram;
          return {
            id: String(c.id || `cls_${idx + 1}`).trim(),
            programId: prog.id,
            name: String(c.name || `فصل ${idx + 1}`).trim(),
            description: String(c.description || '').trim(),
            isDefault: Boolean(c.isDefault),
            settings: {
              ...createDefaultScheduleSettings(prog.settings.courseTitle || prog.name),
              ...prog.settings,
              ...(c.settings && typeof c.settings === 'object'
                ? (c.settings as Partial<CourseScheduleSettings>)
                : {}),
            },
            createdAt: String(c.createdAt || '').trim(),
          };
        })
        .filter((c) => c.id && c.name)
    : [];

  // Ensure every program has at least one classroom and one marked default
  for (const prog of programs) {
    const pClasses = classrooms.filter((c) => c.programId === prog.id);
    if (pClasses.length === 0) {
      classrooms.push(createDefaultCourseClassroomForProgram(prog));
    } else if (!pClasses.some((c) => c.isDefault)) {
      pClasses[0].isDefault = true;
    }
  }

  const groups = Array.isArray(obj.groups)
    ? (obj.groups as Array<Record<string, unknown>>).map((g, idx) => ({
        id: String(g.id || `grp_${idx + 1}`).trim(),
        name: String(g.name || `مجموعة ${idx + 1}`).trim(),
        description: String(g.description || '').trim(),
        lessons: Array.isArray(g.lessons) ? (g.lessons as ScheduleLessonRef[]) : [],
        createdAt: String(g.createdAt || '').trim(),
        programId: String(g.programId || defaultProgram.id).trim() || defaultProgram.id,
      }))
    : [];

  const days = Array.isArray(obj.days)
    ? (obj.days as Array<Record<string, unknown>>)
        .map((d) => {
          const date = normalizeDateISO(String(d.date || ''));
          if (!date) return null;
          const pid = String(d.programId || defaultProgram.id).trim() || defaultProgram.id;
          const progDefaultCls =
            classrooms.find((c) => c.programId === pid && c.isDefault) ||
            classrooms.find((c) => c.programId === pid) ||
            classrooms[0];
          const gIds = parseScheduleGroupIds(d.groupIds ?? d.groupId);
          return {
            id: String(d.id || `day_${date}`).trim(),
            date,
            dayType: (String(d.dayType || 'lesson').trim() as ScheduleDayType) || 'lesson',
            groupIds: gIds,
            groupId: gIds[0] || '',
            customTitle: String(d.customTitle || '').trim(),
            notes: String(d.notes || '').trim(),
            programId: pid,
            classroomId: String(d.classroomId || '').trim() || progDefaultCls?.id || DEFAULT_CLASSROOM_ID,
            startTime: String(d.startTime || '').trim() || undefined,
            durationMinutes:
              d.durationMinutes !== undefined && d.durationMinutes !== '' && Number(d.durationMinutes) > 0
                ? Number(d.durationMinutes)
                : undefined,
            attendanceMode:
              d.attendanceMode === 'in_person'
                ? 'in_person'
                : d.attendanceMode === 'live'
                  ? 'live'
                  : undefined,
            liveUrl: String(d.liveUrl || '').trim() || undefined,
            classroomLocation: String(d.classroomLocation || '').trim() || undefined,
          } as CourseScheduleDay;
        })
        .filter((x): x is CourseScheduleDay => Boolean(x))
    : [];

  const customSchedules: CourseCustomSchedulePlan[] = Array.isArray(obj.customSchedules)
    ? (obj.customSchedules as Array<Record<string, unknown>>)
        .map((plan, idx) => {
          const pid = String(plan.programId || defaultProgram.id).trim() || defaultProgram.id;
          const prog = programs.find((p) => p.id === pid) || defaultProgram;
          const studentIds = Array.isArray(plan.studentIds)
            ? plan.studentIds.map((id) => normalizeScheduleDigits(String(id))).filter(Boolean)
            : [];
          const pDays = Array.isArray(plan.days)
            ? (plan.days as Array<Record<string, unknown>>)
                .map((d) => {
                  const date = normalizeDateISO(String(d.date || ''));
                  if (!date) return null;
                  const gIds = parseScheduleGroupIds(d.groupIds ?? d.groupId);
                  return {
                    id: String(d.id || `cday_${date}_${idx}`).trim(),
                    date,
                    dayType: (String(d.dayType || 'lesson').trim() as ScheduleDayType) || 'lesson',
                    groupIds: gIds,
                    groupId: gIds[0] || '',
                    customTitle: String(d.customTitle || '').trim(),
                    notes: String(d.notes || '').trim(),
                    programId: prog.id,
                    startTime: String(d.startTime || '').trim() || undefined,
                    durationMinutes:
                      d.durationMinutes !== undefined && Number(d.durationMinutes) > 0
                        ? Number(d.durationMinutes)
                        : undefined,
                  } as CourseScheduleDay;
                })
                .filter((x): x is CourseScheduleDay => Boolean(x))
            : [];
          return {
            id: String(plan.id || `custom_${idx + 1}`).trim(),
            name: String(plan.name || `جدول خاص ${idx + 1}`).trim(),
            programId: prog.id,
            studentIds,
            studentNames:
              plan.studentNames && typeof plan.studentNames === 'object'
                ? (plan.studentNames as Record<string, string>)
                : {},
            notes: String(plan.notes || '').trim(),
            enabled: plan.enabled !== false,
            settings: {
              ...createDefaultScheduleSettings(String(plan.name || prog.name)),
              ...(plan.settings && typeof plan.settings === 'object'
                ? (plan.settings as Partial<CourseScheduleSettings>)
                : {}),
            },
            days: pDays,
            createdAt: String(plan.createdAt || '').trim(),
            updatedAt: String(plan.updatedAt || '').trim(),
          };
        })
        .filter((p) => p.id && p.name)
    : [];

  return {
    programs,
    classrooms,
    groups,
    days,
    customSchedules,
    settings: baseSettings,
  };
}

export function resolveCourseProgram(
  schedule: CourseScheduleData,
  rawProgramRef?: string
): CourseProgram {
  const programs = schedule.programs.length > 0 ? schedule.programs : [createDefaultCourseProgram()];
  const ref = String(rawProgramRef || '').trim();
  if (ref) {
    const byId = programs.find((p) => p.id === ref);
    if (byId) return byId;
    const normRef = normalizeScheduleLabel(ref);
    const byName = programs.find((p) => normalizeScheduleLabel(p.name) === normRef);
    if (byName) return byName;
  }
  return programs.find((p) => p.isDefault) || programs[0];
}

export function resolveCourseClassroom(
  schedule: CourseScheduleData,
  programId: string,
  rawClassroomRef?: string
): CourseClassroom | null {
  if (isCustomOnlyClassroomValue(rawClassroomRef)) return null;
  const pClasses = schedule.classrooms.filter((c) => c.programId === programId);
  const ref = String(rawClassroomRef || '').trim();
  if (ref) {
    const byId = pClasses.find((c) => c.id === ref);
    if (byId) return byId;
    const normRef = normalizeScheduleLabel(ref);
    const byName = pClasses.find((c) => normalizeScheduleLabel(c.name) === normRef);
    if (byName) return byName;
  }
  return pClasses.find((c) => c.isDefault) || pClasses[0] || null;
}

export function resolveCustomSchedulePlan(
  schedule: CourseScheduleData,
  studentId?: string,
  programId?: string
): CourseCustomSchedulePlan | null {
  const cleanId = normalizeScheduleDigits(studentId || '');
  if (!cleanId) return null;
  const plans = schedule.customSchedules.filter(
    (p) => p.enabled !== false && p.studentIds.some((sid) => normalizeScheduleDigits(sid) === cleanId)
  );
  if (plans.length === 0) return null;
  if (programId) {
    const sameProg = plans.find((p) => p.programId === programId);
    if (sameProg) return sameProg;
  }
  return plans[0];
}

/**
 * 3-mode book access rule stored inside Books.programId (zero sheet column shift).
 * - general:  "" (open to all subscribers)
 * - program:  JSON { mode: "program", programId: "<stableId>" } (strict 1-to-1 per program)
 * - students: JSON { mode: "students", studentIds: ["101", "202"] } (private by subscriber ID)
 * Legacy plain strings or comma-separated program names/IDs are still read cleanly.
 */
export type BookAccessMode = 'general' | 'program' | 'students';

export interface BookAccessConfig {
  mode: BookAccessMode;
  programId?: string;
  studentIds?: string[];
  legacyProgramTokens?: string[];
}

export function normalizeSubscriberIdKey(raw?: string): string {
  return normalizeScheduleDigits(String(raw || '').trim()).toLowerCase();
}

export function resolveProgramTokenToId(
  token: string,
  schedule?: CourseScheduleData | null
): string {
  const clean = String(token || '').trim();
  if (!clean) return '';
  if (!schedule || schedule.programs.length === 0) return clean;
  const norm = normalizeScheduleLabel(clean);
  const found = schedule.programs.find(
    (p) => p.id === clean || normalizeScheduleLabel(p.name) === norm
  );
  return found ? found.id : clean;
}

export function parseBookAccess(
  raw?: string,
  schedule?: CourseScheduleData | null
): BookAccessConfig {
  const trimmed = String(raw || '').trim();
  if (!trimmed || trimmed.toLowerCase() === 'all') {
    return { mode: 'general' };
  }

  if (trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed) as {
        mode?: string;
        programId?: string;
        studentIds?: unknown;
      };
      if (parsed && parsed.mode === 'students') {
        const rawIds = Array.isArray(parsed.studentIds) ? parsed.studentIds : [];
        const seen = new Set<string>();
        const studentIds: string[] = [];
        for (const item of rawIds) {
          const id = String(item || '').trim();
          const key = normalizeSubscriberIdKey(id);
          if (id && key && !seen.has(key)) {
            seen.add(key);
            studentIds.push(id);
          }
        }
        return { mode: 'students', studentIds };
      }
      if (parsed && parsed.mode === 'program') {
        const pid = resolveProgramTokenToId(String(parsed.programId || ''), schedule);
        if (!pid) return { mode: 'general' };
        return { mode: 'program', programId: pid };
      }
    } catch {
      // Fall through to legacy parser
    }
  }

  // Legacy plain / comma-separated program IDs or names
  const legacyTokens = parseBookProgramIds(trimmed);
  if (legacyTokens.length === 0) return { mode: 'general' };
  const primaryId = resolveProgramTokenToId(legacyTokens[0], schedule);
  return {
    mode: 'program',
    programId: primaryId,
    legacyProgramTokens: legacyTokens,
  };
}

export function serializeBookAccess(config: BookAccessConfig): string {
  if (config.mode === 'general') return '';
  if (config.mode === 'program') {
    const pid = String(config.programId || '').trim();
    if (!pid) return '';
    return JSON.stringify({ mode: 'program', programId: pid });
  }
  const seen = new Set<string>();
  const studentIds: string[] = [];
  for (const rawId of config.studentIds || []) {
    const id = String(rawId || '').trim();
    const key = normalizeSubscriberIdKey(id);
    if (id && key && !seen.has(key)) {
      seen.add(key);
      studentIds.push(id);
    }
  }
  return JSON.stringify({ mode: 'students', studentIds });
}

/**
 * Returns a map of stable programId -> linked BookSummary (strict 1-to-1 lookup).
 */
export function buildProgramBookMap(
  books: BookSummary[],
  schedule?: CourseScheduleData | null,
  excludeBookId?: string
): Record<string, BookSummary> {
  const map: Record<string, BookSummary> = {};
  for (const book of books) {
    if (excludeBookId && book.id === excludeBookId) continue;
    const access = parseBookAccess(book.programId, schedule);
    if (access.mode === 'program' && access.programId) {
      if (!map[access.programId]) {
        map[access.programId] = book;
      }
    }
  }
  return map;
}

export function findBookForProgram(
  books: BookSummary[],
  programId: string,
  schedule?: CourseScheduleData | null,
  excludeBookId?: string
): BookSummary | null {
  const targetId = resolveProgramTokenToId(programId, schedule);
  if (!targetId) return null;
  const map = buildProgramBookMap(books, schedule, excludeBookId);
  return map[targetId] || null;
}

/**
 * Evaluates which home section a book belongs to for a given subscriber:
 * - 'program'  -> «برنامجي وكتبي»
 * - 'students' -> «كتب خاصة بك»
 * - 'general'  -> «المكتبة العامة»
 * - null       -> hidden / restricted
 */
export function evaluateBookAccessForSubscriber(
  bookProgramIdRaw: string | undefined,
  subscriber: Pick<SubscriberProfile, 'id' | 'programId'> | null | undefined,
  schedule?: CourseScheduleData | null
): BookAccessMode | null {
  const access = parseBookAccess(bookProgramIdRaw, schedule);
  if (access.mode === 'general') return 'general';
  if (!subscriber) return null;

  if (access.mode === 'students') {
    const subKey = normalizeSubscriberIdKey(subscriber.id);
    if (!subKey) return null;
    const allowed = (access.studentIds || []).some(
      (id) => normalizeSubscriberIdKey(id) === subKey
    );
    return allowed ? 'students' : null;
  }

  // program mode (supports legacy multi-token reading if present)
  const subRaw = String(subscriber.programId || '').trim();
  const subProg =
    schedule && schedule.programs.length > 0
      ? resolveCourseProgram(schedule, subRaw)
      : null;

  const subCandidates = new Set<string>();
  if (subRaw) {
    subCandidates.add(subRaw.toLowerCase());
    subCandidates.add(normalizeScheduleLabel(subRaw));
  }
  if (subProg) {
    subCandidates.add(subProg.id.toLowerCase());
    subCandidates.add(normalizeScheduleLabel(subProg.name));
  }
  if (subCandidates.size === 0) return null;

  const tokensToMatch =
    access.legacyProgramTokens && access.legacyProgramTokens.length > 0
      ? access.legacyProgramTokens
      : access.programId
        ? [access.programId]
        : [];

  const matched = tokensToMatch.some((token) => {
    const lower = token.toLowerCase();
    const norm = normalizeScheduleLabel(token);
    if (subCandidates.has(lower) || subCandidates.has(norm)) return true;
    if (schedule && schedule.programs.length > 0) {
      const bookProg = schedule.programs.find(
        (p) => p.id === token || normalizeScheduleLabel(p.name) === norm
      );
      if (bookProg && subProg && bookProg.id === subProg.id) return true;
    }
    return false;
  });

  return matched ? 'program' : null;
}

/**
 * Parse comma-separated program IDs/names from a legacy book's `programId` cell.
 * Empty string means "available to all programs".
 */
export function parseBookProgramIds(raw?: string): string[] {
  const trimmed = String(raw || '').trim();
  if (!trimmed || trimmed.startsWith('{')) return [];
  return trimmed
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s && s.toLowerCase() !== 'all');
}

export function bookMatchesProgram(
  bookProgramIdRaw: string | undefined,
  subscriberProgramRef: string | undefined,
  schedule?: CourseScheduleData | null,
  subscriberId?: string
): boolean {
  const section = evaluateBookAccessForSubscriber(
    bookProgramIdRaw,
    { id: subscriberId || '', programId: subscriberProgramRef || '' },
    schedule
  );
  return section !== null;
}

// ==========================================
// Calendar Grid & Time Overlap Helpers
// ==========================================
export const ARABIC_WEEKDAY_SHORT = [
  'السبت',
  'الأحد',
  'الاثنين',
  'الثلاثاء',
  'الأربعاء',
  'الخميس',
  'الجمعة',
];

const ARABIC_MONTHS = [
  'يناير',
  'فبراير',
  'مارس',
  'أبريل',
  'مايو',
  'يونيو',
  'يوليو',
  'أغسطس',
  'سبتمبر',
  'أكتوبر',
  'نوفمبر',
  'ديسمبر',
];

export function formatMonthTitleAr(year: number, monthIndex: number): string {
  const m = ARABIC_MONTHS[((monthIndex % 12) + 12) % 12] || '';
  return `${m} ${year}`;
}

/**
 * Generates Saturday-first monthly calendar cells (null = leading empty padding).
 */
export function buildMonthGridCells(year: number, monthIndex: number): (string | null)[] {
  const firstDay = new Date(Date.UTC(year, monthIndex, 1, 12, 0, 0));
  const daysInMonth = new Date(Date.UTC(year, monthIndex + 1, 0, 12, 0, 0)).getUTCDate();
  // JS getUTCDay(): 0=Sun, 1=Mon, ..., 6=Sat -> map Sat to index 0
  const startOffset = (firstDay.getUTCDay() + 1) % 7;
  const cells: (string | null)[] = [];
  for (let i = 0; i < startOffset; i++) cells.push(null);
  const mm = String(monthIndex + 1).padStart(2, '0');
  for (let d = 1; d <= daysInMonth; d++) {
    cells.push(`${year}-${mm}-${String(d).padStart(2, '0')}`);
  }
  while (cells.length % 7 !== 0) cells.push(null);
  return cells;
}

export function parseStartTimeMinutes(hhmm?: string): number | null {
  const raw = normalizeScheduleDigits(String(hhmm || '').trim());
  const match = raw.match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return null;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (h < 0 || h > 23 || m < 0 || m > 59) return null;
  return h * 60 + m;
}

export function formatMinutesToHHMM(totalMinutes: number): string {
  const clamped = ((totalMinutes % 1440) + 1440) % 1440;
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}


export function generateCalendarDays(params: {
  startDate: string;
  endDate: string;
  weekdays: number[]; // 0=Sun..6=Sat
  dayType: ScheduleDayType;
  groupIdsPool: string[];
  groupsPerDay: number;
  programId: string;
  classroomId?: string;
  existingDays?: CourseScheduleDay[];
  mode: 'replace' | 'append';
}): CourseScheduleDay[] {
  const start = normalizeDateISO(params.startDate);
  const end = normalizeDateISO(params.endDate);
  if (!start || !end || start > end) return params.existingDays || [];
  const weekdaysSet = new Set(params.weekdays.length > 0 ? params.weekdays : [6, 0, 1, 2, 3]);
  const existing = params.mode === 'append' ? [...(params.existingDays || [])] : [];
  const existingDates = new Set(existing.map((d) => d.date));

  const [sy, sm, sd] = start.split('-').map(Number);
  const [ey, em, ed] = end.split('-').map(Number);
  const cur = new Date(Date.UTC(sy, sm - 1, sd, 12, 0, 0));
  const endDt = new Date(Date.UTC(ey, em - 1, ed, 12, 0, 0));

  let usedCount = 0;
  if (params.mode === 'append') {
    for (const d of existing) usedCount += d.groupIds.length;
  }

  const additions: CourseScheduleDay[] = [];
  let safety = 0;
  while (cur <= endDt && safety < 400) {
    safety++;
    const dow = cur.getUTCDay();
    const iso = `${cur.getUTCFullYear()}-${String(cur.getUTCMonth() + 1).padStart(2, '0')}-${String(
      cur.getUTCDate()
    ).padStart(2, '0')}`;
    if (weekdaysSet.has(dow) && !existingDates.has(iso)) {
      const assigned: string[] = [];
      if (params.groupsPerDay > 0 && params.groupIdsPool.length > 0) {
        for (let k = 0; k < params.groupsPerDay; k++) {
          const idx = usedCount + k;
          if (idx < params.groupIdsPool.length) {
            assigned.push(params.groupIdsPool[idx]);
          }
        }
        usedCount += assigned.length;
      }
      additions.push({
        id: `day_${iso}_${Math.random().toString(36).slice(2, 6)}`,
        date: iso,
        dayType: params.dayType,
        groupIds: assigned,
        groupId: assigned[0] || '',
        programId: params.programId,
        classroomId: params.classroomId,
      });
    }
    cur.setUTCDate(cur.getUTCDate() + 1);
  }

  return [...existing, ...additions].sort((a, b) => a.date.localeCompare(b.date));
}

export interface HotspotScheduleAccessResult {
  allowed: boolean;
  reason?: 'future' | 'unscheduled' | 'archived';
  openDate?: string;
  openDateLabel?: string;
  programName?: string;
  classroomName?: string;
  message?: string;
}

/**
 * Checks whether a subscriber can open a lesson-linked hotspot right now.
 * Admin always has full access. Non-lesson hotspots (rich/image/video/audio/3D) are always open.
 */
export function evaluateHotspotScheduleAccess(params: {
  hotspot: HotspotItem;
  schedule: CourseScheduleData | null;
  subscriber?: SubscriberProfile | null;
  isAdmin: boolean;
  videoLessons?: VideoLesson[];
  matchingSubjects?: MatchingLessonSubject[];
}): HotspotScheduleAccessResult {
  const { hotspot, schedule, subscriber, isAdmin, videoLessons = [], matchingSubjects = [] } = params;

  if (isAdmin || !subscriber || !schedule) return { allowed: true };

  // Only restrict lesson-linked hotspots (interactive video / photo homework / audio homework / matching)
  const isVideoKind =
    hotspot.kind === 'interactive_video' ||
    hotspot.kind === 'spoke_video' ||
    hotspot.kind === 'image_homework' ||
    hotspot.kind === 'audio_homework';
  const isMatchingKind = hotspot.kind === 'matching';
  if (!isVideoKind && !isMatchingKind) return { allowed: true };

  // Find active program, custom schedule, or classroom
  const activeProg = resolveCourseProgram(schedule, subscriber.programId);
  const customPlan = resolveCustomSchedulePlan(schedule, subscriber.id, activeProg.id);
  const isCustomOnly = isCustomOnlyClassroomValue(subscriber.classroomId);
  const activeCls = customPlan
    ? null
    : resolveCourseClassroom(schedule, activeProg.id, subscriber.classroomId);

  const effectiveSettings = customPlan
    ? customPlan.settings
    : activeCls
      ? activeCls.settings
      : activeProg.settings;

  const tz = (effectiveSettings?.timezone || '').trim() || getLocalDeviceTimezone();
  const todayISO = getTodayLocalISO(tz);
  const archiveDate = normalizeDateISO(effectiveSettings?.archiveDate);

  // If program/classroom/custom plan has reached its archive date
  if (archiveDate && todayISO >= archiveDate) {
    return {
      allowed: false,
      reason: 'archived',
      openDate: archiveDate,
      openDateLabel: formatScheduleDateLabel(archiveDate),
      programName: activeProg.name,
      classroomName: customPlan ? customPlan.name : activeCls?.name,
      message: 'انتهت فترة هذا البرنامج التدريبي.',
    };
  }

  // If future-day locking is disabled, everything is open
  if (!effectiveSettings?.lockFutureDays) {
    return { allowed: true };
  }

  // Which days belong to this subscriber?
  const targetDays: CourseScheduleDay[] = customPlan
    ? customPlan.days
    : isCustomOnly
      ? []
      : schedule.days.filter(
          (d) =>
            (d.programId || activeProg.id) === activeProg.id &&
            (!activeCls || d.classroomId === activeCls.id)
        );

  // If there are no scheduled days at all yet, don't accidentally lock the whole book before setup
  if (targetDays.length === 0 && !isCustomOnly) {
    return { allowed: true };
  }

  const groupMap = new Map(schedule.groups.map((g) => [g.id, g]));

  // Determine the lesson target keys for this hotspot
  const targetKeys = new Set<string>();
  const targetMatchingNames = new Set<string>();
  let resolvedVideoId = (hotspot.videoLessonId || '').trim();
  if (!resolvedVideoId && isVideoKind && videoLessons.length > 0) {
    resolvedVideoId = videoLessons[0].id;
  }

  if (isVideoKind && resolvedVideoId) {
    // Allow if scheduled as any of the video-based lesson types for the same lessonId
    targetKeys.add(`video::${resolvedVideoId}`);
    targetKeys.add(`image_homework::${resolvedVideoId}`);
    targetKeys.add(`audio_homework::${resolvedVideoId}`);
  }

  if (isMatchingKind) {
    const rawSubj = (hotspot.matchingSubjectId || '').trim();
    const matchedSubj =
      matchingSubjects.find((s) => s.id === rawSubj || s.subjectName === rawSubj) ||
      matchingSubjects[0];
    if (matchedSubj) {
      targetMatchingNames.add(normalizeScheduleLabel(matchedSubj.subjectName));
      targetMatchingNames.add(normalizeScheduleLabel(matchedSubj.id));
    } else if (rawSubj) {
      targetMatchingNames.add(normalizeScheduleLabel(rawSubj));
    }
  }

  const matchedDates: string[] = [];
  for (const day of targetDays) {
    for (const gid of day.groupIds) {
      const grp = groupMap.get(gid);
      if (!grp) continue;
      const hasMatch = grp.lessons.some((ref) => {
        if (isVideoKind) {
          if (ref.lessonId && resolvedVideoId && ref.lessonId === resolvedVideoId) return true;
          if (targetKeys.has(ref.key)) return true;
        }
        if (isMatchingKind && ref.exerciseType === 'matching') {
          const n1 = normalizeScheduleLabel(ref.topicName);
          const n2 = normalizeScheduleLabel(ref.subjectName);
          if (targetMatchingNames.has(n1) || targetMatchingNames.has(n2)) return true;
        }
        return false;
      });
      if (hasMatch && day.date) {
        matchedDates.push(day.date);
      }
    }
  }

  if (matchedDates.length === 0) {
    return {
      allowed: false,
      reason: 'unscheduled',
      programName: activeProg.name,
      classroomName: customPlan ? customPlan.name : activeCls?.name,
      message: 'سيظهر هذا الدرس في اليوم المحدد حسب برنامجك التدريبي.',
    };
  }

  matchedDates.sort();
  const earliestDate = matchedDates[0];
  if (earliestDate <= todayISO) {
    return { allowed: true };
  }

  return {
    allowed: false,
    reason: 'future',
    openDate: earliestDate,
    openDateLabel: formatScheduleDateLabel(earliestDate),
    programName: activeProg.name,
    classroomName: customPlan ? customPlan.name : activeCls?.name,
    message: 'سيظهر هذا الدرس في اليوم المحدد حسب برنامجك التدريبي.',
  };
}
