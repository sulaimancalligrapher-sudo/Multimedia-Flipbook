import {
  callOwnAppsScriptGet,
  callOwnAppsScriptPost,
  normalizeDigits,
  readJsonBody,
  resolveSubscriberOrAdminTest,
  verifyAdminToken,
  verifySubscriberToken,
  type ApiRequest,
  type ApiResponse,
} from './_shared.js';

function getQueryParam(req: ApiRequest, key: string): string {
  const val = req.query?.[key];
  if (typeof val === 'string') return val.trim();
  if (Array.isArray(val) && val[0]) return String(val[0]).trim();
  return '';
}

export async function handleCatchRequest(req: ApiRequest, res: ApiResponse): Promise<void> {
  const method = (req.method || 'GET').toUpperCase();

  if (method === 'GET') {
    const action = getQueryParam(req, 'action') || 'exercises';

    if (action === 'exercises') {
      try {
        const result = await callOwnAppsScriptGet('getCatchExercises');
        if (!result.success) {
          res.status(200).json({
            success: false,
            subjects: [],
            error: String(result.error || 'تعذر قراءة تمارين تحدي الصيد من ورقة صيد.'),
          });
          return;
        }
        res.status(200).json({
          success: true,
          subjects: Array.isArray(result.subjects) ? result.subjects : [],
        });
      } catch (err) {
        res.status(502).json({
          success: false,
          subjects: [],
          error: err instanceof Error ? err.message : 'تعذر جلب تمارين تحدي الصيد',
        });
      }
      return;
    }

    if (action === 'history') {
      const subscriber = verifySubscriberToken(req);
      const isAdmin = verifyAdminToken(req);
      if (!subscriber && !isAdmin) {
        res.status(401).json({ success: false, error: 'يتطلب تسجيل الدخول.' });
        return;
      }
      const studentId = subscriber ? subscriber.id : normalizeDigits(getQueryParam(req, 'studentId'));
      try {
        const result = await callOwnAppsScriptPost({
          action: 'getCatchAnswers',
          studentId: studentId || '',
        });
        res.status(200).json({
          success: Boolean(result.success),
          history: Array.isArray(result.history) ? result.history : [],
          error: result.success ? undefined : String(result.error || ''),
        });
      } catch (err) {
        res.status(502).json({
          success: false,
          history: [],
          error: err instanceof Error ? err.message : 'تعذر جلب سجل نتائج تحدي الصيد',
        });
      }
      return;
    }

    res.status(400).json({ success: false, error: `Unknown catch GET action: ${action}` });
    return;
  }

  if (method !== 'POST') {
    res.status(405).json({ success: false, error: 'Method not allowed' });
    return;
  }

  const body = await readJsonBody(req);
  const action = String(body.action || '').trim();

  if (action === 'saveExercise' || action === 'deleteExercise') {
    if (!verifyAdminToken(req)) {
      res.status(401).json({
        success: false,
        reauthRequired: true,
        error: 'يتطلب صلاحية المشرف.',
      });
      return;
    }
    try {
      const mappedAction =
        action === 'saveExercise' ? 'saveCatchExercise' : 'deleteCatchExercise';
      const result = await callOwnAppsScriptPost({ ...body, action: mappedAction });
      res.status(result.success ? 200 : 400).json(result);
    } catch (err) {
      res.status(502).json({
        success: false,
        error: err instanceof Error ? err.message : 'تعذر الحفظ في ورقة صيد',
      });
    }
    return;
  }

  if (action === 'manageSubject') {
    if (!verifyAdminToken(req)) {
      res.status(401).json({
        success: false,
        reauthRequired: true,
        error: 'يتطلب صلاحية المشرف.',
      });
      return;
    }
    try {
      const result = await callOwnAppsScriptPost({
        ...body,
        action: 'manageCatchSubject',
      });
      res.status(result.success ? 200 : 400).json(result);
    } catch (err) {
      res.status(502).json({
        success: false,
        error: err instanceof Error ? err.message : 'تعذر إدارة موضوعات تحدي الصيد',
      });
    }
    return;
  }

  if (action === 'submitAnswer') {
    const subscriber = resolveSubscriberOrAdminTest(req);
    if (!subscriber) {
      res.status(401).json({
        success: false,
        error: 'يرجى تسجيل دخول المشترك لحفظ نتيجة تحدي الصيد.',
      });
      return;
    }
    try {
      const result = await callOwnAppsScriptPost({
        ...body,
        action: 'submitCatchAnswer',
        studentId: subscriber.id,
        studentName: subscriber.name,
      });
      if (result.success) {
        try {
          const { notifyCatchExerciseCompleted } = await import('./_telegram.js');
          await notifyCatchExerciseCompleted({
            studentId: subscriber.id,
            studentName: subscriber.name,
            subjectName: String(body.subjectName || 'تحدي الصيد'),
            exerciseNumber: Number(body.exerciseNumber) || 1,
            percentage: Number(body.percentage) || 0,
            studentAnswer: String(body.studentAnswer || ''),
            completedCountInSubject: Number(body.completedCountInSubject) || 1,
            totalExercisesInSubject: Number(body.totalExercisesInSubject) || 1,
            completionStatus: String(result.completionStatus || body.completionStatus || ''),
          });
        } catch (err) {
          console.error('[telegram] catch hook error:', err);
        }
      }
      res.status(result.success ? 200 : 400).json(result);
    } catch (err) {
      res.status(502).json({
        success: false,
        error: err instanceof Error ? err.message : 'تعذر حفظ نتيجة تحدي الصيد في ورقة اجابات صيد',
      });
    }
    return;
  }

  res.status(400).json({ success: false, error: `Unknown catch POST action: ${action}` });
}
