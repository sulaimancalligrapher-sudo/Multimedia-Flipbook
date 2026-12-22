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

export async function handleDictationRequest(req: ApiRequest, res: ApiResponse): Promise<void> {
  const method = (req.method || 'GET').toUpperCase();

  if (method === 'GET') {
    const action = getQueryParam(req, 'action') || 'exercises';

    if (action === 'exercises') {
      try {
        const result = await callOwnAppsScriptGet('getDictationExercises');
        if (!result.success) {
          res.status(200).json({
            success: false,
            subjects: [],
            error: String(result.error || 'تعذر قراءة تمارين الإملاء والترتيب من ورقة كلمات.'),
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
          error: err instanceof Error ? err.message : 'تعذر جلب تمارين الإملاء والترتيب',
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
          action: 'getDictationAnswers',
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
          error: err instanceof Error ? err.message : 'تعذر جلب سجل نتائج الإملاء والترتيب',
        });
      }
      return;
    }

    res.status(400).json({ success: false, error: `Unknown dictation GET action: ${action}` });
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
        action === 'saveExercise' ? 'saveDictationExercise' : 'deleteDictationExercise';
      const result = await callOwnAppsScriptPost({ ...body, action: mappedAction });
      res.status(result.success ? 200 : 400).json(result);
    } catch (err) {
      res.status(502).json({
        success: false,
        error: err instanceof Error ? err.message : 'تعذر الحفظ في ورقة كلمات',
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
        action: 'manageDictationSubject',
      });
      res.status(result.success ? 200 : 400).json(result);
    } catch (err) {
      res.status(502).json({
        success: false,
        error: err instanceof Error ? err.message : 'تعذر إدارة موضوعات الإملاء والترتيب',
      });
    }
    return;
  }

  if (action === 'submitAnswer') {
    const subscriber = resolveSubscriberOrAdminTest(req);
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
        action: 'submitDictationAnswer',
        studentId: subscriber.id,
        studentName: subscriber.name,
      });
      if (result.success) {
        try {
          const { notifyDictationExerciseCompleted } = await import('./_telegram.js');
          await notifyDictationExerciseCompleted({
            studentId: subscriber.id,
            studentName: subscriber.name,
            subjectName: String(body.subjectName || 'تمرين إملاء وترتيب'),
            exerciseNumber: Number(body.exerciseNumber) || 1,
            percentage: Number(body.percentage) || 0,
            studentAnswer: String(body.studentAnswer || ''),
            targetText: String(body.targetText || ''),
            modeLabel: String(body.modeLabel || 'إملاء وترتيب'),
            completedCountInSubject: Number(body.completedCountInSubject) || 1,
            totalExercisesInSubject: Number(body.totalExercisesInSubject) || 1,
            completionStatus: String(result.completionStatus || body.completionStatus || ''),
          });
        } catch (err) {
          console.error('[telegram] dictation hook error:', err);
        }
      }
      res.status(result.success ? 200 : 400).json(result);
    } catch (err) {
      res.status(502).json({
        success: false,
        error: err instanceof Error ? err.message : 'تعذر حفظ نتيجة الإملاء في ورقة answers 3',
      });
    }
    return;
  }

  res.status(400).json({ success: false, error: `Unknown dictation POST action: ${action}` });
}
