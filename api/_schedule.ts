import {
  callOwnAppsScriptGet,
  callOwnAppsScriptPost,
  readJsonBody,
  verifyAdminToken,
  type ApiRequest,
  type ApiResponse,
} from './_shared.js';

export async function handleScheduleRequest(req: ApiRequest, res: ApiResponse): Promise<void> {
  const method = (req.method || 'GET').toUpperCase();

  if (method === 'GET') {
    try {
      const result = await callOwnAppsScriptGet('getCourseSchedule');
      if (!result.success) {
        res.status(200).json({
          success: false,
          error: String(
            result.error ||
              'تعذر قراءة البرامج والجدول اليومي. تأكد من تحديث Apps Script وتشغيل تهيئة الأوراق.'
          ),
        });
        return;
      }
      res.status(200).json({
        success: true,
        programs: Array.isArray(result.programs) ? result.programs : [],
        classrooms: Array.isArray(result.classrooms) ? result.classrooms : [],
        groups: Array.isArray(result.groups) ? result.groups : [],
        days: Array.isArray(result.days) ? result.days : [],
        customSchedules: Array.isArray(result.customSchedules) ? result.customSchedules : [],
        settings: result.settings && typeof result.settings === 'object' ? result.settings : {},
      });
    } catch (err) {
      res.status(502).json({
        success: false,
        error: err instanceof Error ? err.message : 'تعذر جلب البرامج والجدول اليومي',
      });
    }
    return;
  }

  if (method !== 'POST') {
    res.status(405).json({ success: false, error: 'Method not allowed' });
    return;
  }

  if (!verifyAdminToken(req)) {
    res.status(401).json({
      success: false,
      reauthRequired: true,
      error: 'انتهت جلسة المشرف. يرجى تسجيل الدخول مرة أخرى.',
    });
    return;
  }

  const body = await readJsonBody(req);
  try {
    const result = await callOwnAppsScriptPost({
      action: 'saveCourseSchedule',
      programs: Array.isArray(body.programs) ? body.programs : [],
      classrooms: Array.isArray(body.classrooms) ? body.classrooms : [],
      groups: Array.isArray(body.groups) ? body.groups : [],
      days: Array.isArray(body.days) ? body.days : [],
      customSchedules: Array.isArray(body.customSchedules) ? body.customSchedules : [],
      settings: body.settings && typeof body.settings === 'object' ? body.settings : {},
    });
    res.status(result.success ? 200 : 400).json(result);
  } catch (err) {
    res.status(502).json({
      success: false,
      error: err instanceof Error ? err.message : 'تعذر حفظ البرامج والجدول اليومي في Google Sheets',
    });
  }
}
