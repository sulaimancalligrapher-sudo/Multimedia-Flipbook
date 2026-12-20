import {
  callOwnAppsScriptGet,
  callOwnAppsScriptPost,
  normalizeDigits,
  readJsonBody,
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

export async function handleMatchingRequest(req: ApiRequest, res: ApiResponse): Promise<void> {
  const method = (req.method || 'GET').toUpperCase();

  if (method === 'GET') {
    const action = getQueryParam(req, 'action') || 'exercises';

    if (action === 'exercises') {
      try {
        const result = await callOwnAppsScriptGet('getMatchingExercises');
        if (!result.success) {
          res.status(200).json({
            success: false,
            subjects: [],
            error: String(result.error || 'تعذر قراءة تمارين المطابقة من ورقة وصل.'),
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
          error: err instanceof Error ? err.message : 'تعذر جلب تمارين مطابقة الكلمات',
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
          action: 'getMatchingAnswers',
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
          error: err instanceof Error ? err.message : 'تعذر جلب سجل نتائج المطابقة',
        });
      }
      return;
    }

    res.status(400).json({ success: false, error: `Unknown matching GET action: ${action}` });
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
        action === 'saveExercise' ? 'saveMatchingExercise' : 'deleteMatchingExercise';
      const result = await callOwnAppsScriptPost({ ...body, action: mappedAction });
      res.status(result.success ? 200 : 400).json(result);
    } catch (err) {
      res.status(502).json({
        success: false,
        error: err instanceof Error ? err.message : 'تعذر الحفظ في ورقة وصل',
      });
    }
    return;
  }

  if (action === 'submitAnswer') {
    const subscriber = verifySubscriberToken(req);
    if (!subscriber) {
      res.status(401).json({
        success: false,
        error: 'يرجى تسجيل دخول المشترك لحفظ نتيجة التمرين.',
      });
      return;
    }
    try {
      const result = await callOwnAppsScriptPost({
        ...body,
        action: 'submitMatchingAnswer',
        studentId: subscriber.id,
        studentName: subscriber.name,
      });
      res.status(result.success ? 200 : 400).json(result);
    } catch (err) {
      res.status(502).json({
        success: false,
        error: err instanceof Error ? err.message : 'تعذر حفظ نتيجة المطابقة في ورقة answers 2',
      });
    }
    return;
  }

  res.status(400).json({ success: false, error: `Unknown matching POST action: ${action}` });
}
