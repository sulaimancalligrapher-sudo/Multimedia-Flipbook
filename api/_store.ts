import {
  callOwnAppsScriptGet,
  callOwnAppsScriptPost,
  readJsonBody,
  verifyAdminToken,
  type ApiRequest,
  type ApiResponse,
} from './_shared.js';

function getQueryParam(req: ApiRequest, key: string): string {
  const val = req.query?.[key];
  if (typeof val === 'string') return val.trim();
  if (Array.isArray(val) && val[0]) return String(val[0]).trim();
  return '';
}

const ADMIN_POST_ACTIONS = new Set([
  'save_store_data',
  'update_store_order_status',
  'delete_store_order',
  'get_store_admin_data',
]);

const PUBLIC_POST_ACTIONS = new Set([
  'create_store_order',
  'track_store_order',
]);

/**
 * Proxy for the online calligraphy tools & programs Store (exact spoke-2 متجر_* sheets, no POS/accounting).
 */
export async function handleStoreRequest(req: ApiRequest, res: ApiResponse): Promise<void> {
  const method = (req.method || 'GET').toUpperCase();

  if (method === 'GET') {
    const action = getQueryParam(req, 'action') || 'get_store_data';
    if (action === 'get_store_admin_data') {
      const admin = verifyAdminToken(req);
      if (!admin) {
        res.status(401).json({ success: false, error: 'انتهت جلسة الإدارة. يرجى تسجيل الدخول مجدداً.' });
        return;
      }
      try {
        const result = await callOwnAppsScriptGet('get_store_data', { includeOrders: '1' });
        res.status(200).json(result);
      } catch (err) {
        res.status(502).json({
          success: false,
          supported: false,
          error: err instanceof Error ? err.message : 'تعذر قراءة بيانات المتجر من Google Sheets.',
        });
      }
      return;
    }

    if (action !== 'get_store_data') {
      res.status(400).json({ success: false, error: `Unsupported action: ${action}` });
      return;
    }
    try {
      const result = await callOwnAppsScriptGet('get_store_data', {});
      res.status(200).json(result);
    } catch (err) {
      res.status(502).json({
        success: false,
        supported: false,
        error: err instanceof Error ? err.message : 'تعذر قراءة بيانات المتجر من Google Sheets.',
      });
    }
    return;
  }

  if (method !== 'POST') {
    res.status(405).json({ success: false, error: 'Method not allowed' });
    return;
  }

  const body = (await readJsonBody(req)) as Record<string, unknown>;
  const action = String(body.action || '').trim();

  if (ADMIN_POST_ACTIONS.has(action)) {
    const admin = verifyAdminToken(req);
    if (!admin) {
      res.status(401).json({ success: false, error: 'انتهت جلسة الإدارة. يرجى تسجيل الدخول مجدداً.' });
      return;
    }
    try {
      const result = await callOwnAppsScriptPost(
        action === 'get_store_admin_data'
          ? { action: 'get_store_data', includeOrders: true }
          : body
      );
      res.status(result.success === false ? 400 : 200).json(result);
    } catch (err) {
      res.status(502).json({
        success: false,
        error: err instanceof Error ? err.message : 'تعذر الاتصال بخادم Google Apps Script.',
      });
    }
    return;
  }

  if (PUBLIC_POST_ACTIONS.has(action)) {
    try {
      const result = await callOwnAppsScriptPost(body);
      res.status(result.success === false ? 400 : 200).json(result);
    } catch (err) {
      res.status(502).json({
        success: false,
        error: err instanceof Error ? err.message : 'تعذر إرسال الطلب إلى Google Sheets.',
      });
    }
    return;
  }

  res.status(400).json({ success: false, error: `Unsupported action: ${action}` });
}
