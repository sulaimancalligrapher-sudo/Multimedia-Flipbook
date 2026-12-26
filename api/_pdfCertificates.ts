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
  'get_pdf_settings',
  'save_pdf_settings',
  'update_registrant_pdf_fields',
  'send_pdf_document_email',
  'send_student_pdf_telegram',
  'export_student_pdf_files',
]);

/**
 * Authenticated proxy for the full spoke-2 Certificates & PDF Reports backend.
 * Syncs with the exact "إعدادات_PDF" sheet and dispatches email/Telegram/PDF-ZIP exports via Apps Script.
 */
export async function handlePdfCertificatesRequest(
  req: ApiRequest,
  res: ApiResponse
): Promise<void> {
  const method = (req.method || 'GET').toUpperCase();

  if (method === 'GET') {
    const action = getQueryParam(req, 'action') || 'get_pdf_settings';
    if (action !== 'get_pdf_settings') {
      res.status(400).json({ success: false, error: `Unsupported action: ${action}` });
      return;
    }
    try {
      const result = await callOwnAppsScriptGet('get_pdf_settings', {});
      res.status(200).json(result);
    } catch (err) {
      res.status(502).json({
        success: false,
        supported: false,
        error: err instanceof Error ? err.message : 'تعذر قراءة إعدادات الشهادات من Google Sheets.',
      });
    }
    return;
  }

  if (method !== 'POST') {
    res.status(405).json({ success: false, error: 'Method not allowed' });
    return;
  }

  const admin = verifyAdminToken(req);
  if (!admin) {
    res.status(401).json({ success: false, error: 'انتهت جلسة الإدارة. يرجى تسجيل الدخول مجدداً.' });
    return;
  }

  const body = (await readJsonBody(req)) as Record<string, unknown>;
  const action = String(body.action || '').trim();
  if (!ADMIN_POST_ACTIONS.has(action)) {
    res.status(400).json({ success: false, error: `Unsupported action: ${action}` });
    return;
  }

  try {
    const result = await callOwnAppsScriptPost(body);
    res.status(result.success === false ? 400 : 200).json(result);
  } catch (err) {
    res.status(502).json({
      success: false,
      error: err instanceof Error ? err.message : 'تعذر الاتصال بخادم Google Apps Script.',
    });
  }
}
