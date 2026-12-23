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

const ADMIN_GET_ACTIONS = new Set([
  'get_marking_workspace_data',
  'get_student_achievement_summary',
  'list_marking_media_files',
]);

const ADMIN_POST_ACTIONS = new Set([
  'save_marking_correction',
  'save_marking_batch',
  'clear_marking_correction',
  'clear_marking_batch',
  'save_marking_config',
  'upload_marking_media',
  'delete_marking_media_file',
  'translate_marking_text',
]);

/**
 * Local proxy for the self-contained spoke-2 Marking/Correction module.
 * Preserves the exact Google Sheets schema & action names (تصحيح_الواجبات / فيديو_التصحيح / etc.).
 */
export async function handleMarkingRequest(req: ApiRequest, res: ApiResponse): Promise<void> {
  const method = (req.method || 'GET').toUpperCase();

  if (method === 'GET') {
    const action = getQueryParam(req, 'action') || 'get_marking_workspace_data';

    if (action === 'get_student_corrections') {
      const subscriber = verifySubscriberToken(req);
      const isAdmin = verifyAdminToken(req);
      if (!subscriber && !isAdmin) {
        res.status(401).json({ success: false, error: 'يتطلب تسجيل الدخول.' });
        return;
      }
      const studentId = subscriber
        ? subscriber.id
        : normalizeDigits(getQueryParam(req, 'studentId'));
      const studentName = subscriber
        ? subscriber.name
        : getQueryParam(req, 'studentName');
      try {
        const result = await callOwnAppsScriptGet('get_student_corrections', {
          studentId: studentId || '',
          studentName: studentName || '',
        });
        res.status(200).json(result);
      } catch (err) {
        res.status(502).json({
          success: false,
          corrections: [],
          error: err instanceof Error ? err.message : 'تعذر جلب تصحيحات المعلم.',
        });
      }
      return;
    }

    if (!ADMIN_GET_ACTIONS.has(action)) {
      res.status(400).json({ success: false, error: `Unknown marking GET action: ${action}` });
      return;
    }

    if (!verifyAdminToken(req)) {
      res.status(401).json({
        success: false,
        reauthRequired: true,
        error: 'يتطلب صلاحية المشرف للوصول إلى منصة التصحيح.',
      });
      return;
    }

    const extraParams: Record<string, string> = {};
    if (req.query) {
      for (const [k, v] of Object.entries(req.query)) {
        if (k === 'action' || k === 'route' || k === '_t') continue;
        if (typeof v === 'string') extraParams[k] = v;
        else if (Array.isArray(v) && v[0]) extraParams[k] = String(v[0]);
      }
    }

    try {
      const result = await callOwnAppsScriptGet(action, extraParams);
      res.status(200).json(result);
    } catch (err) {
      res.status(502).json({
        success: false,
        error: err instanceof Error ? err.message : 'تعذر قراءة بيانات التصحيح من Google Sheets.',
      });
    }
    return;
  }

  if (method !== 'POST') {
    res.status(405).json({ success: false, error: 'Method not allowed' });
    return;
  }

  const body = await readJsonBody(req);
  const action = String(body.action || '').trim();

  if (!ADMIN_POST_ACTIONS.has(action)) {
    res.status(400).json({ success: false, error: `Unknown marking POST action: ${action}` });
    return;
  }

  if (!verifyAdminToken(req)) {
    res.status(401).json({
      success: false,
      reauthRequired: true,
      error: 'يتطلب صلاحية المشرف لتنفيذ عمليات التصحيح.',
    });
    return;
  }

  try {
    const result = await callOwnAppsScriptPost(body);
    res.status(result.success === false ? 400 : 200).json(result);
  } catch (err) {
    res.status(502).json({
      success: false,
      error: err instanceof Error ? err.message : 'تعذر حفظ بيانات التصحيح في Google Sheets.',
    });
  }
}
