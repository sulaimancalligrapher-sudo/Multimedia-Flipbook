import {
  callOwnAppsScriptGet,
  callOwnAppsScriptPost,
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

const PUBLIC_GET_ACTIONS = new Set([
  'get_portal_data',
  'get_registration_questions',
  'get_home_content',
]);

const ADMIN_GET_ACTIONS = new Set([
  'get_portal_registrants',
  'get_registration_submissions',
  'get_program_requests',
]);

const PUBLIC_POST_ACTIONS = new Set([
  'get_portal_data',
  'get_registration_questions',
  'get_home_content',
  'submit_portal_registration',
  'submit_program_request',
  'upload_portal_file',
]);

const ADMIN_POST_ACTIONS = new Set([
  'save_portal_data',
  'save_home_content',
  'save_registration_questions',
  'get_registration_submissions',
  'transfer_registration_stage',
  'delete_registration_submission',
  'get_program_requests',
  'update_program_request_status',
  'delete_program_request',
  'save_portal_schedule',
  'diagnose_email_status',
  'test_welcome_email',
  'send_custom_email',
  'translate_portal_text',
]);

/**
 * Local proxy for the self-contained Public Portal, Registration & Home Content module.
 * Public actions serve visitors & registration forms; mutating/review actions strictly require admin JWT.
 */
export async function handlePortalRequest(req: ApiRequest, res: ApiResponse): Promise<void> {
  const method = (req.method || 'GET').toUpperCase();

  if (method === 'GET') {
    const action = getQueryParam(req, 'action') || 'get_portal_data';

    if (action === 'get_home_content') {
      // Allowed for subscribers & admins (and public landing preview)
      try {
        const result = await callOwnAppsScriptGet(action, {});
        res.status(200).json(result);
      } catch (err) {
        res.status(502).json({
          success: false,
          homeContentHandled: false,
          blocks: [],
          error: err instanceof Error ? err.message : 'تعذر قراءة محتوى الرئيسية من Google Sheets.',
        });
      }
      return;
    }

    if (PUBLIC_GET_ACTIONS.has(action)) {
      try {
        const result = await callOwnAppsScriptGet(action, {});
        res.status(200).json(result);
      } catch (err) {
        res.status(502).json({
          success: false,
          error: err instanceof Error ? err.message : 'تعذر قراءة بيانات الصفحة العامة.',
        });
      }
      return;
    }

    if (!ADMIN_GET_ACTIONS.has(action)) {
      res.status(400).json({ success: false, error: `Unknown portal GET action: ${action}` });
      return;
    }

    if (!verifyAdminToken(req)) {
      res.status(401).json({
        success: false,
        reauthRequired: true,
        error: 'يتطلب صلاحية المشرف للوصول إلى هذه البيانات.',
      });
      return;
    }

    try {
      const result = await callOwnAppsScriptGet(action, {});
      res.status(200).json(result);
    } catch (err) {
      res.status(502).json({
        success: false,
        error: err instanceof Error ? err.message : 'تعذر قراءة بيانات البوابة من Google Sheets.',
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

  if (PUBLIC_POST_ACTIONS.has(action)) {
    // Special guard: upload_portal_file allows public registration attachment uploads or authenticated users
    if (action === 'submit_program_request') {
      // Optionally tag authenticated subscriber if token present
      const sub = verifySubscriberToken(req);
      if (sub && !body.studentId) {
        body.studentId = sub.id;
      }
    }
    try {
      const result = await callOwnAppsScriptPost(body);
      res.status(result.success === false ? 400 : 200).json(result);
    } catch (err) {
      res.status(502).json({
        success: false,
        error: err instanceof Error ? err.message : 'تعذر تنفيذ الطلب عبر Google Sheets.',
      });
    }
    return;
  }

  if (!ADMIN_POST_ACTIONS.has(action)) {
    res.status(400).json({ success: false, error: `Unknown portal POST action: ${action}` });
    return;
  }

  if (!verifyAdminToken(req)) {
    res.status(401).json({
      success: false,
      reauthRequired: true,
      error: 'يتطلب صلاحية المشرف لتعديل إعدادات الصفحة العامة أو الطلبات.',
    });
    return;
  }

  try {
    const result = await callOwnAppsScriptPost(body);
    res.status(result.success === false ? 400 : 200).json(result);
  } catch (err) {
    res.status(502).json({
      success: false,
      error: err instanceof Error ? err.message : 'تعذر حفظ بيانات البوابة في Google Sheets.',
    });
  }
}
