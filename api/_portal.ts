import {
  ai,
  extractGeminiHttpStatus,
  recordAiCall,
} from './_aiUsage.js';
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

  if (action === 'translate_portal_text') {
    const text = String(body.text || '').trim();
    const sourceLang = String(body.sourceLang || 'ar').trim().toLowerCase();
    const targetLang = String(body.targetLang || 'en').trim().toLowerCase();
    if (!text || sourceLang === targetLang) {
      res.status(200).json({ success: true, translatedText: text });
      return;
    }

    const langName = (code: string) => {
      if (code === 'en') return 'English';
      if (code === 'th') return 'Thai';
      if (code === 'ar') return 'Arabic';
      return code;
    };

    if (process.env.GEMINI_API_KEY?.trim()) {
      try {
        const prompt = `Translate the following ${langName(sourceLang)} text accurately and naturally into ${langName(targetLang)}. Preserve the exact meaning for a language-learning lesson. Return ONLY the translated text with no quotes, no explanation, and no extra words.\n\nText:\n${text}`;
        const interaction = await ai.interactions.create({
          model: 'gemini-3.5-flash-lite',
          input: prompt,
          store: false,
        });
        const usage = (interaction as { usage?: Record<string, unknown> } | null)?.usage || {};
        const promptTokens = Number(usage.input_tokens ?? usage.prompt_tokens ?? 0) || 0;
        const candidatesTokens = Number(usage.output_tokens ?? usage.completion_tokens ?? 0) || 0;
        const totalTokens = Number(usage.total_tokens ?? promptTokens + candidatesTokens) || 0;
        recordAiCall({
          model: 'gemini-3.5-flash-lite',
          feature: 'other',
          ok: true,
          statusCode: 200,
          promptTokens,
          candidatesTokens,
          totalTokens,
        });
        const translatedText = String(interaction.output_text || '').trim().replace(/^["'«»“”]+|["'«»“”]+$/g, '').trim();
        if (translatedText) {
          res.status(200).json({ success: true, translatedText, provider: 'gemini' });
          return;
        }
      } catch (err) {
        recordAiCall({
          model: 'gemini-3.5-flash-lite',
          feature: 'other',
          ok: false,
          statusCode: extractGeminiHttpStatus(err),
          errorMessage: err instanceof Error ? err.message : 'translation error',
        });
      }
    }

    // Fallback to Google Apps Script LanguageApp.translate if Gemini unavailable
    try {
      const result = await callOwnAppsScriptPost(body);
      const translatedText = String(result.translatedText || '').trim();
      if (result.success !== false && translatedText && translatedText !== text) {
        res.status(200).json({ ...result, success: true, translatedText, provider: 'apps_script' });
        return;
      }
      res.status(400).json({
        success: false,
        error: String(result.error || 'تعذر تنفيذ الترجمة التلقائية حالياً. تأكد من مفتاح Gemini أو تحديث Apps Script.'),
      });
    } catch (err) {
      res.status(502).json({
        success: false,
        error: err instanceof Error ? err.message : 'تعذر تنفيذ الترجمة التلقائية.',
      });
    }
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
