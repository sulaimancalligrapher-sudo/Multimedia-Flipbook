import type { CourseScheduleData } from '../types/flipbook';
import { normalizeCourseScheduleData } from './courseSchedule';

export async function fetchCourseSchedule(): Promise<{
  success: boolean;
  schedule: CourseScheduleData | null;
  error?: string;
}> {
  try {
    const res = await fetch('/api/schedule');
    const data = (await res.json()) as {
      success?: boolean;
      error?: string;
      programs?: unknown;
      classrooms?: unknown;
      groups?: unknown;
      days?: unknown;
      customSchedules?: unknown;
      settings?: unknown;
    };
    if (!data.success) {
      return {
        success: false,
        schedule: null,
        error: data.error || 'تعذر قراءة بيانات البرامج والجدول اليومي.',
      };
    }
    return {
      success: true,
      schedule: normalizeCourseScheduleData(data),
    };
  } catch {
    return {
      success: false,
      schedule: null,
      error: 'تعذر الاتصال بخادم البرامج والجدول.',
    };
  }
}

export async function saveCourseScheduleAdmin(
  adminToken: string,
  schedule: CourseScheduleData
): Promise<{
  success: boolean;
  reauthRequired?: boolean;
  message?: string;
  error?: string;
}> {
  const res = await fetch('/api/schedule', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
    },
    body: JSON.stringify({
      programs: schedule.programs,
      classrooms: schedule.classrooms,
      groups: schedule.groups,
      days: schedule.days,
      customSchedules: schedule.customSchedules,
      settings: schedule.settings,
    }),
  });
  return (await res.json().catch(() => ({
    success: false,
    error: 'تعذر قراءة رد الخادم أثناء حفظ البرامج والجدول.',
  }))) as {
    success: boolean;
    reauthRequired?: boolean;
    message?: string;
    error?: string;
  };
}
