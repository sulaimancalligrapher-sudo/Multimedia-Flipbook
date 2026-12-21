import {
  callOwnAppsScriptGet,
  callOwnAppsScriptPost,
  normalizeDigits,
  readJsonBody,
  verifyAdminToken,
  type ApiRequest,
  type ApiResponse,
} from './_shared.js';

function escapeHtml(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

interface RawTelegramTemplate {
  enabled?: boolean;
  text?: string;
}

interface RawTelegramConfig {
  enabled: boolean;
  botToken: string;
  botUsername: string;
  adminChatId: string;
  webhookUrl: string;
  templates: Record<string, RawTelegramTemplate>;
}

interface RawTelegramUser {
  studentId: string;
  studentName: string;
  chatId: string;
  telegramUsername?: string;
  enabled: boolean;
}

const DEFAULT_FALLBACKS: Record<string, string> = {
  student_homework_graded:
    '<b>تم تصحيح واجبك يا {studentName}</b>\nالدرس: <b>{lessonTitle}</b>\nالدرجة: <code>{score}</code>\nملاحظة المعلم: {feedback}',
  admin_homework_submitted:
    '<b>واجب جديد مُسلَّم</b>\nالمشترك: {studentName} (<code>{studentId}</code>)\nالدرس: <b>{lessonTitle}</b>\nالنوع: {homeworkType}',
};

function renderTemplate(
  cfg: RawTelegramConfig,
  key: string,
  vars: Record<string, string>
): string | null {
  const entry = cfg.templates?.[key];
  if (entry && entry.enabled === false) return null;
  let text = entry?.text && entry.text.trim() ? entry.text : DEFAULT_FALLBACKS[key] || '';
  if (!text) return null;
  for (const [k, v] of Object.entries(vars)) {
    text = text.replace(new RegExp(`\\{${k}\\}`, 'g'), v);
  }
  return text;
}

async function readTelegramConfigFromSheets(): Promise<RawTelegramConfig> {
  const result = await callOwnAppsScriptGet('getTelegramConfig');
  const raw = (result.config && typeof result.config === 'object' ? result.config : {}) as Record<
    string,
    unknown
  >;
  return {
    enabled: Boolean(raw.enabled),
    botToken: String(raw.botToken || '').trim(),
    botUsername: String(raw.botUsername || '').trim().replace(/^@/, ''),
    adminChatId: String(raw.adminChatId || '').trim(),
    webhookUrl: String(raw.webhookUrl || '').trim(),
    templates: (raw.templates && typeof raw.templates === 'object'
      ? raw.templates
      : {}) as Record<string, RawTelegramTemplate>,
  };
}

async function sendTelegramMessageDirect(
  botToken: string,
  chatId: string,
  htmlText: string
): Promise<{ ok: boolean; description?: string }> {
  if (!botToken || !chatId || !htmlText) {
    return { ok: false, description: 'missing parameters' };
  }
  try {
    const resp = await fetch(
      `https://api.telegram.org/bot${encodeURIComponent(botToken)}/sendMessage`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: chatId,
          text: htmlText,
          parse_mode: 'HTML',
          disable_web_page_preview: true,
        }),
      }
    );
    const data = (await resp.json()) as { ok?: boolean; description?: string };
    return { ok: Boolean(data.ok), description: data.description };
  } catch (err) {
    return { ok: false, description: err instanceof Error ? err.message : String(err) };
  }
}

/**
 * Fire-and-forget alert to Admin when a subscriber submits homework.
 */
export async function notifyAdminHomeworkSubmitted(params: {
  studentId: string;
  studentName: string;
  lessonTitle: string;
  homeworkType: string;
}): Promise<void> {
  try {
    const cfg = await readTelegramConfigFromSheets();
    if (!cfg.enabled || !cfg.botToken || !cfg.adminChatId) return;
    const text = renderTemplate(cfg, 'admin_homework_submitted', {
      studentName: escapeHtml(params.studentName),
      studentId: escapeHtml(params.studentId),
      lessonTitle: escapeHtml(params.lessonTitle),
      homeworkType: escapeHtml(params.homeworkType),
    });
    if (!text) return;
    await sendTelegramMessageDirect(cfg.botToken, cfg.adminChatId, text);
  } catch {
    // Non-blocking: never break homework submission if Telegram fails
  }
}

/**
 * Fire-and-forget alert to Subscriber when the teacher saves a correction/grade.
 */
export async function notifyStudentHomeworkGraded(params: {
  studentId: string;
  studentName: string;
  lessonTitle: string;
  score: string;
  feedback: string;
}): Promise<void> {
  try {
    const cfg = await readTelegramConfigFromSheets();
    if (!cfg.enabled || !cfg.botToken) return;
    const usersRes = await callOwnAppsScriptGet('getTelegramUsers');
    const users = (Array.isArray(usersRes.users) ? usersRes.users : []) as RawTelegramUser[];
    const targetNorm = normalizeDigits(params.studentId).toLowerCase();
    const match = users.find(
      (u) =>
        u.enabled !== false &&
        normalizeDigits(String(u.studentId || '')).toLowerCase() === targetNorm
    );
    if (!match || !match.chatId) return;
    const text = renderTemplate(cfg, 'student_homework_graded', {
      studentName: escapeHtml(params.studentName || match.studentName),
      lessonTitle: escapeHtml(params.lessonTitle),
      score: escapeHtml(params.score || '—'),
      feedback: escapeHtml(params.feedback || 'تمت المراجعة بنجاح'),
    });
    if (!text) return;
    await sendTelegramMessageDirect(cfg.botToken, match.chatId, text);
  } catch {
    // Non-blocking: never break grading save if Telegram fails
  }
}

export async function handleTelegramRequest(req: ApiRequest, res: ApiResponse): Promise<void> {
  const method = (req.method || 'GET').toUpperCase();

  if (method === 'GET') {
    const action = String(
      (Array.isArray(req.query?.action) ? req.query?.action[0] : req.query?.action) || 'publicInfo'
    ).trim();

    // Public endpoint: ONLY exposes enabled + botUsername (never botToken or adminChatId!)
    if (action === 'publicInfo') {
      try {
        const cfg = await readTelegramConfigFromSheets();
        res.status(200).json({
          success: true,
          enabled: cfg.enabled && Boolean(cfg.botUsername),
          botUsername: cfg.botUsername,
        });
      } catch {
        res.status(200).json({ success: true, enabled: false, botUsername: '' });
      }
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

    try {
      if (action === 'config') {
        const cfg = await readTelegramConfigFromSheets();
        res.status(200).json({ success: true, config: cfg });
        return;
      }
      if (action === 'users') {
        const usersRes = await callOwnAppsScriptGet('getTelegramUsers');
        res.status(200).json({
          success: Boolean(usersRes.success),
          users: Array.isArray(usersRes.users) ? usersRes.users : [],
          error: usersRes.error,
        });
        return;
      }
      res.status(400).json({ success: false, error: `Unknown telegram GET action: ${action}` });
    } catch (err) {
      res.status(502).json({
        success: false,
        error: err instanceof Error ? err.message : 'تعذر قراءة بيانات تيليغرام',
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
  const action = String(body.action || '').trim();

  try {
    if (action === 'saveConfig') {
      const result = await callOwnAppsScriptPost({
        action: 'saveTelegramConfig',
        config: body.config || {},
      });
      res.status(result.success ? 200 : 400).json(result);
      return;
    }

    if (action === 'linkUser' || action === 'toggleUser' || action === 'deleteUser') {
      const mapped =
        action === 'linkUser'
          ? 'linkTelegramUser'
          : action === 'toggleUser'
            ? 'toggleTelegramUser'
            : 'deleteTelegramUser';
      const result = await callOwnAppsScriptPost({ ...body, action: mapped });
      res.status(result.success ? 200 : 400).json(result);
      return;
    }

    if (action === 'testBot') {
      const botToken = String(body.botToken || '').trim();
      if (!botToken) {
        res.status(400).json({ success: false, error: 'يرجى إدخال رمز البوت (Bot Token) أولاً.' });
        return;
      }
      const resp = await fetch(`https://api.telegram.org/bot${encodeURIComponent(botToken)}/getMe`);
      const data = (await resp.json()) as {
        ok?: boolean;
        description?: string;
        result?: { username?: string; first_name?: string };
      };
      if (!data.ok || !data.result) {
        res.status(400).json({
          success: false,
          error: data.description || 'تعذر التحقق من رمز البوت. تأكد من نسخه بشكل صحيح من BotFather.',
        });
        return;
      }
      res.status(200).json({
        success: true,
        botUsername: data.result.username || '',
        firstName: data.result.first_name || '',
      });
      return;
    }

    if (action === 'setWebhook') {
      const botToken = String(body.botToken || '').trim();
      const targetUrl = String(body.webhookUrl || '').trim();
      if (!botToken || !targetUrl) {
        res.status(400).json({
          success: false,
          error: 'رمز البوت ورابط Apps Script مطلوبان لربط Webhook.',
        });
        return;
      }
      if (!targetUrl.startsWith('https://')) {
        res.status(400).json({
          success: false,
          error: 'يجب أن يبدأ رابط Webhook بـ https://',
        });
        return;
      }
      const resp = await fetch(
        `https://api.telegram.org/bot${encodeURIComponent(botToken)}/setWebhook`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url: targetUrl }),
        }
      );
      const data = (await resp.json()) as { ok?: boolean; description?: string };
      if (!data.ok) {
        res.status(400).json({
          success: false,
          error: data.description || 'فشل تسجيل Webhook لدى تيليغرام.',
        });
        return;
      }
      res.status(200).json({
        success: true,
        webhookUrl: targetUrl,
        description: data.description || 'تم ربط Webhook البوت بنجاح!',
      });
      return;
    }

    if (action === 'send') {
      const message = String(body.message || '').trim();
      if (!message) {
        res.status(400).json({ success: false, error: 'نص الرسالة فارغ.' });
        return;
      }
      const cfg = await readTelegramConfigFromSheets();
      if (!cfg.botToken) {
        res.status(400).json({ success: false, error: 'يرجى حفظ رمز البوت أولاً في الإعدادات.' });
        return;
      }

      const directChatId = String(body.chatId || '').trim();
      if (directChatId) {
        const sent = await sendTelegramMessageDirect(cfg.botToken, directChatId, message);
        res.status(sent.ok ? 200 : 400).json({
          success: sent.ok,
          sentCount: sent.ok ? 1 : 0,
          failedCount: sent.ok ? 0 : 1,
          error: sent.ok ? undefined : sent.description || 'تعذر إرسال الرسالة.',
          message: sent.ok ? 'تم إرسال الرسالة بنجاح!' : undefined,
        });
        return;
      }

      const usersRes = await callOwnAppsScriptGet('getTelegramUsers');
      const allUsers = (Array.isArray(usersRes.users) ? usersRes.users : []) as RawTelegramUser[];
      const enabledUsers = allUsers.filter((u) => u.enabled !== false && u.chatId);

      const broadcastAll = Boolean(body.broadcastAll);
      const rawStudentIds = Array.isArray(body.studentIds) ? body.studentIds : [];
      const targetSet = new Set(
        rawStudentIds.map((id) => normalizeDigits(String(id)).toLowerCase())
      );

      const recipients = broadcastAll
        ? enabledUsers
        : enabledUsers.filter((u) =>
            targetSet.has(normalizeDigits(String(u.studentId || '')).toLowerCase())
          );

      if (recipients.length === 0) {
        res.status(400).json({
          success: false,
          error: 'لا يوجد مشتركين مربوطين ومفعّلين ضمن الفئة المحددة.',
        });
        return;
      }

      let sentCount = 0;
      let failedCount = 0;
      for (const recipient of recipients) {
        const r = await sendTelegramMessageDirect(cfg.botToken, recipient.chatId, message);
        if (r.ok) sentCount++;
        else failedCount++;
      }

      res.status(200).json({
        success: sentCount > 0,
        sentCount,
        failedCount,
        message: `تم إرسال الرسالة إلى ${sentCount} مشترك${failedCount > 0 ? ` (تعذر الإرسال إلى ${failedCount})` : ''}.`,
      });
      return;
    }

    res.status(400).json({ success: false, error: `Unknown telegram POST action: ${action}` });
  } catch (err) {
    res.status(502).json({
      success: false,
      error: err instanceof Error ? err.message : 'تعذر تنفيذ عملية تيليغرام',
    });
  }
}
