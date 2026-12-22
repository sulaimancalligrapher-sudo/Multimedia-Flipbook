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
  student_video_completed:
    '<b>أحسنت يا {studentName}!</b>\nتم إنهاء أسئلة الفيديو التفاعلي بنجاح.\nالدرس: <b>{lessonTitle}</b>\nالدرجة: <code>{score}</code>\nالحالة: {status}',
  student_image_received:
    '<b>تم استلام صورة واجبك بنجاح</b>\nشكراً لك يا {studentName}!\nالدرس: <b>{lessonTitle}</b>\nالصورة وصلت للمعلم وهي الآن بانتظار المراجعة والتصحيح.',
  student_audio_received:
    '<b>تم استلام تسجيلك الصوتي بنجاح</b>\nشكراً لك يا {studentName}!\nالدرس: <b>{lessonTitle}</b>\nالتسجيل وصل للمعلم وهو الآن بانتظار المراجعة والتصحيح.',
  student_matching_completed:
    '<b>تم استلام إجابة تمرين «وصل»</b>\nالمشترك: {studentName}\nالموضوع: <b>{subjectName}</b> (تمرين {exerciseNumber})\nالنتيجة: <code>{score}</code> ({details})\nالتقدم: {progress}',
  student_homework_graded:
    '<b>تم تصحيح واجبك يا {studentName}</b>\nالدرس: <b>{lessonTitle}</b>\nالدرجة: <code>{score}</code>\nملاحظة المعلم: {feedback}',
  admin_video_completed:
    '<b>إتمام أسئلة فيديو تفاعلي</b>\nالمشترك: {studentName} (<code>{studentId}</code>)\nالدرس: <b>{lessonTitle}</b>\nالدرجة: <code>{score}</code>\nالحالة: {status}',
  admin_image_submitted:
    '<b>واجب صورة جديد</b>\nالمشترك: {studentName} (<code>{studentId}</code>)\nالدرس: <b>{lessonTitle}</b>\nالرابط: {fileUrl}',
  admin_audio_submitted:
    '<b>واجب صوتي جديد</b>\nالمشترك: {studentName} (<code>{studentId}</code>)\nالدرس: <b>{lessonTitle}</b>\nالرابط: {fileUrl}',
  admin_matching_completed:
    '<b>إجابة تمرين «وصل»</b>\nالمشترك: {studentName} (<code>{studentId}</code>)\nالموضوع: <b>{subjectName}</b> (تمرين {exerciseNumber})\nالنتيجة: <code>{score}</code> ({details})\nالتقدم: {progress}',
  student_dictation_completed:
    '<b>تم استلام إجابة تمرين الإملاء والترتيب</b>\nالمشترك: {studentName}\nالموضوع: <b>{subjectName}</b> (تمرين {exerciseNumber} — {modeLabel})\nالنتيجة: <code>{score}</code>\nالتقدم: {progress}',
  admin_dictation_completed:
    '<b>إجابة تمرين إملاء وترتيب</b>\nالمشترك: {studentName} (<code>{studentId}</code>)\nالموضوع: <b>{subjectName}</b> (تمرين {exerciseNumber} — {modeLabel})\nالإجابة: {studentAnswer}\nالنتيجة: <code>{score}</code>\nالتقدم: {progress}',
  student_pronunciation_submitted:
    '<b>تم استلام تسجيل النطق بنجاح</b>\nشكراً لك يا {studentName}!\nالموضوع: <b>{subjectName}</b>\nالكلمة: <b>{word}</b>\nوصل التسجيل للمعلم بنجاح.',
  admin_pronunciation_submitted:
    '<b>تسجيل نطق جديد</b>\nالمشترك: {studentName} (<code>{studentId}</code>)\nالموضوع: <b>{subjectName}</b>\nالكلمة: <b>{word}</b>\nالرابط: {fileUrl}',
  student_catch_completed:
    '<b>أحسنت في تحدي الصيد!</b>\nالمشترك: {studentName}\nالموضوع: <b>{subjectName}</b> (تمرين {exerciseNumber})\nالنتيجة: <code>{score}</code>\nالتقدم: {progress}',
  admin_catch_completed:
    '<b>نتيجة تحدي الصيد</b>\nالمشترك: {studentName} (<code>{studentId}</code>)\nالموضوع: <b>{subjectName}</b> (تمرين {exerciseNumber})\nالإجابة: {studentAnswer}\nالنتيجة: <code>{score}</code>\nالتقدم: {progress}',
  student_writing_submitted:
    '<b>تم استلام تمرين الكتابة بنجاح</b>\nشكراً لك يا {studentName}!\nالموضوع: <b>{subjectName}</b>\nالدرس: <b>{text}</b> ({category})\nوصلت الصورة للمعلم بنجاح.',
  admin_writing_submitted:
    '<b>تمرين كتابة جديد</b>\nالمشترك: {studentName} (<code>{studentId}</code>)\nالموضوع: <b>{subjectName}</b>\nالدرس: <b>{text}</b> ({category})\nالدرجة التقديرية: <code>{score}</code>\nالرابط: {fileUrl}',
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

function clipTelegramCaption(htmlText: string, maxLen = 1020): string {
  const s = String(htmlText || '');
  return s.length > maxLen ? `${s.slice(0, maxLen - 3)}...` : s;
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

async function findLinkedStudentChatId(studentId: string): Promise<{
  chatId: string;
  studentName: string;
} | null> {
  const cleanId = normalizeDigits(studentId).toLowerCase();
  if (!cleanId) return null;
  const usersRes = await callOwnAppsScriptGet('getTelegramUsers');
  const users = (Array.isArray(usersRes.users) ? usersRes.users : []) as RawTelegramUser[];
  const match = users.find(
    (u) =>
      u.enabled !== false &&
      normalizeDigits(String(u.studentId || '')).toLowerCase() === cleanId
  );
  if (!match || !match.chatId) return null;
  return { chatId: match.chatId, studentName: match.studentName };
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

async function sendTelegramMediaFileDirect(params: {
  botToken: string;
  chatId: string;
  kind: 'image' | 'audio';
  base64Data: string;
  mimeType: string;
  fileName: string;
  captionHtml: string;
  title?: string;
}): Promise<{ ok: boolean; description?: string }> {
  const { botToken, chatId, kind, base64Data, mimeType, fileName, captionHtml, title } = params;
  if (!botToken || !chatId) return { ok: false, description: 'missing parameters' };

  const cleanBase64 = base64Data.includes(',') ? base64Data.split(',')[1] : base64Data;
  let bytes: Buffer;
  try {
    bytes = Buffer.from(cleanBase64, 'base64');
  } catch {
    return sendTelegramMessageDirect(botToken, chatId, captionHtml);
  }
  if (!bytes || bytes.length === 0) {
    return sendTelegramMessageDirect(botToken, chatId, captionHtml);
  }

  const caption = clipTelegramCaption(captionHtml);
  const uploadForm = async (method: 'sendPhoto' | 'sendAudio' | 'sendDocument', field: string) => {
    const form = new FormData();
    form.append('chat_id', chatId);
    form.append('caption', caption);
    form.append('parse_mode', 'HTML');
    if (method === 'sendAudio' && title) {
      form.append('title', title.slice(0, 64));
    }
    const blob = new Blob([new Uint8Array(bytes)], {
      type: mimeType || (kind === 'image' ? 'image/jpeg' : 'audio/webm'),
    });
    form.append(field, blob, fileName || (kind === 'image' ? 'homework.jpg' : 'homework.webm'));
    const resp = await fetch(
      `https://api.telegram.org/bot${encodeURIComponent(botToken)}/${method}`,
      { method: 'POST', body: form }
    );
    return (await resp.json()) as { ok?: boolean; description?: string };
  };

  try {
    if (kind === 'image') {
      const photoRes = await uploadForm('sendPhoto', 'photo');
      if (photoRes.ok) return { ok: true };
      const docRes = await uploadForm('sendDocument', 'document');
      if (docRes.ok) return { ok: true };
      return sendTelegramMessageDirect(botToken, chatId, captionHtml);
    }

    const audioRes = await uploadForm('sendAudio', 'audio');
    if (audioRes.ok) return { ok: true };
    const docRes = await uploadForm('sendDocument', 'document');
    if (docRes.ok) return { ok: true };
    return sendTelegramMessageDirect(botToken, chatId, captionHtml);
  } catch (err) {
    console.error('[telegram] direct media send failed:', err);
    return sendTelegramMessageDirect(botToken, chatId, captionHtml);
  }
}

/**
 * Notify subscriber (receipt) AND admin (direct photo/audio file) when homework media is uploaded.
 * Never throws so Drive uploads always succeed even if Telegram fails.
 */
export async function notifyHomeworkMediaSubmitted(params: {
  studentId: string;
  studentName: string;
  lessonTitle: string;
  kind: 'image' | 'audio';
  base64Data: string;
  mimeType: string;
  fileName: string;
  fileUrl: string;
}): Promise<void> {
  try {
    const [cfg, linked] = await Promise.all([
      readTelegramConfigFromSheets(),
      findLinkedStudentChatId(params.studentId).catch(() => null),
    ]);
    if (!cfg.enabled || !cfg.botToken) return;

    const studentNameEsc = escapeHtml(params.studentName || linked?.studentName || params.studentId);
    const studentIdEsc = escapeHtml(params.studentId);
    const lessonTitleEsc = escapeHtml(params.lessonTitle || 'الدرس');
    const fileUrlEsc = escapeHtml(params.fileUrl || '—');

    const tasks: Promise<unknown>[] = [];

    const isAdminTest = String(params.studentId || '').toUpperCase() === 'ADMIN';
    const studentKey = params.kind === 'image' ? 'student_image_received' : 'student_audio_received';
    const studentMsg = renderTemplate(cfg, studentKey, {
      studentName: studentNameEsc,
      studentId: studentIdEsc,
      lessonTitle: lessonTitleEsc,
    });
    if (linked?.chatId && studentMsg) {
      tasks.push(sendTelegramMessageDirect(cfg.botToken, linked.chatId, studentMsg));
    } else if (isAdminTest && cfg.adminChatId && studentMsg) {
      tasks.push(
        sendTelegramMessageDirect(
          cfg.botToken,
          cfg.adminChatId,
          `🧪 <i>[نسخة تجربة — رسالة المشترك]</i>\n\n${studentMsg}`
        )
      );
    }

    if (cfg.adminChatId) {
      const adminKey = params.kind === 'image' ? 'admin_image_submitted' : 'admin_audio_submitted';
      const adminCaption = renderTemplate(cfg, adminKey, {
        studentName: studentNameEsc,
        studentId: studentIdEsc,
        lessonTitle: lessonTitleEsc,
        fileUrl: fileUrlEsc,
      });
      if (adminCaption) {
        tasks.push(
          sendTelegramMediaFileDirect({
            botToken: cfg.botToken,
            chatId: cfg.adminChatId,
            kind: params.kind,
            base64Data: params.base64Data,
            mimeType: params.mimeType,
            fileName: params.fileName,
            captionHtml: adminCaption,
            title: params.lessonTitle || 'واجب صوتي',
          })
        );
      }
    }

    await Promise.allSettled(tasks);
  } catch (err) {
    console.error('[telegram] notifyHomeworkMediaSubmitted failed:', err);
  }
}

/**
 * Notify subscriber AND admin when interactive video questions/lesson are completed.
 * Never throws so lesson completion always succeeds.
 */
export async function notifyVideoCompleted(params: {
  studentId: string;
  studentName: string;
  lessonTitle: string;
  score: string;
  status: string;
}): Promise<void> {
  try {
    const [cfg, linked] = await Promise.all([
      readTelegramConfigFromSheets(),
      findLinkedStudentChatId(params.studentId).catch(() => null),
    ]);
    if (!cfg.enabled || !cfg.botToken) return;

    const vars = {
      studentName: escapeHtml(params.studentName || linked?.studentName || params.studentId),
      studentId: escapeHtml(params.studentId),
      lessonTitle: escapeHtml(params.lessonTitle || 'درس فيديو تفاعلي'),
      score: escapeHtml(params.score || '—'),
      status: escapeHtml(params.status || 'مكتمل'),
    };

    const tasks: Promise<unknown>[] = [];

    const isAdminTest = String(params.studentId || '').toUpperCase() === 'ADMIN';
    const sText = renderTemplate(cfg, 'student_video_completed', vars);
    if (linked?.chatId && sText) {
      tasks.push(sendTelegramMessageDirect(cfg.botToken, linked.chatId, sText));
    } else if (isAdminTest && cfg.adminChatId && sText) {
      tasks.push(
        sendTelegramMessageDirect(
          cfg.botToken,
          cfg.adminChatId,
          `🧪 <i>[نسخة تجربة — رسالة المشترك]</i>\n\n${sText}`
        )
      );
    }

    if (cfg.adminChatId) {
      const aText = renderTemplate(cfg, 'admin_video_completed', vars);
      if (aText) tasks.push(sendTelegramMessageDirect(cfg.botToken, cfg.adminChatId, aText));
    }

    await Promise.allSettled(tasks);
  } catch (err) {
    console.error('[telegram] notifyVideoCompleted failed:', err);
  }
}

/**
 * Notify subscriber AND admin when a Word Matching ("وصل") exercise is completed.
 * Never throws so exercise saving always succeeds.
 */
export async function notifyMatchingExerciseCompleted(params: {
  studentId: string;
  studentName: string;
  subjectName: string;
  exerciseNumber: number;
  correctCount: number;
  wrongCount: number;
  totalPairs: number;
  percentage: number;
  overallPercentage: number;
  completedCountInSubject: number;
  totalExercisesInSubject: number;
  completionStatus: string;
}): Promise<void> {
  try {
    const [cfg, linked] = await Promise.all([
      readTelegramConfigFromSheets(),
      findLinkedStudentChatId(params.studentId).catch(() => null),
    ]);
    if (!cfg.enabled || !cfg.botToken) return;

    const details = `${params.correctCount} صحيح / ${params.wrongCount} خطأ من أصل ${params.totalPairs}`;
    const progressText =
      params.completionStatus ||
      `${params.completedCountInSubject} من ${params.totalExercisesInSubject} تمارين (التراكمي: ${params.overallPercentage}%)`;

    const vars = {
      studentName: escapeHtml(params.studentName || linked?.studentName || params.studentId),
      studentId: escapeHtml(params.studentId),
      subjectName: escapeHtml(params.subjectName || 'تمرين وصل'),
      exerciseNumber: escapeHtml(String(params.exerciseNumber || 1)),
      score: escapeHtml(`${params.percentage}%`),
      details: escapeHtml(details),
      progress: escapeHtml(progressText),
    };

    const tasks: Promise<unknown>[] = [];

    const isAdminTest = String(params.studentId || '').toUpperCase() === 'ADMIN';
    const sText = renderTemplate(cfg, 'student_matching_completed', vars);
    if (linked?.chatId && sText) {
      tasks.push(sendTelegramMessageDirect(cfg.botToken, linked.chatId, sText));
    } else if (isAdminTest && cfg.adminChatId && sText) {
      tasks.push(
        sendTelegramMessageDirect(
          cfg.botToken,
          cfg.adminChatId,
          `🧪 <i>[نسخة تجربة — رسالة المشترك]</i>\n\n${sText}`
        )
      );
    }

    if (cfg.adminChatId) {
      const aText = renderTemplate(cfg, 'admin_matching_completed', vars);
      if (aText) tasks.push(sendTelegramMessageDirect(cfg.botToken, cfg.adminChatId, aText));
    }

    await Promise.allSettled(tasks);
  } catch (err) {
    console.error('[telegram] notifyMatchingExerciseCompleted failed:', err);
  }
}

/**
 * Notify subscriber AND admin when a Dictation / Reordering exercise is submitted.
 */
export async function notifyDictationExerciseCompleted(params: {
  studentId: string;
  studentName: string;
  subjectName: string;
  exerciseNumber: number;
  percentage: number;
  studentAnswer: string;
  targetText: string;
  modeLabel: string;
  completedCountInSubject: number;
  totalExercisesInSubject: number;
  completionStatus: string;
}): Promise<void> {
  try {
    const [cfg, linked] = await Promise.all([
      readTelegramConfigFromSheets(),
      findLinkedStudentChatId(params.studentId).catch(() => null),
    ]);
    if (!cfg.enabled || !cfg.botToken) return;

    const vars = {
      studentName: escapeHtml(params.studentName || linked?.studentName || params.studentId),
      studentId: escapeHtml(params.studentId),
      subjectName: escapeHtml(params.subjectName || 'تمرين إملاء وترتيب'),
      exerciseNumber: escapeHtml(String(params.exerciseNumber || 1)),
      modeLabel: escapeHtml(params.modeLabel || 'إملاء وترتيب'),
      score: escapeHtml(`${params.percentage}%`),
      studentAnswer: escapeHtml(params.studentAnswer || '—'),
      progress: escapeHtml(
        params.completionStatus ||
          `${params.completedCountInSubject} من ${params.totalExercisesInSubject} تمارين`
      ),
    };

    const tasks: Promise<unknown>[] = [];
    const isAdminTest = String(params.studentId || '').toUpperCase() === 'ADMIN';
    const sText = renderTemplate(cfg, 'student_dictation_completed', vars);
    if (linked?.chatId && sText) {
      tasks.push(sendTelegramMessageDirect(cfg.botToken, linked.chatId, sText));
    } else if (isAdminTest && cfg.adminChatId && sText) {
      tasks.push(
        sendTelegramMessageDirect(
          cfg.botToken,
          cfg.adminChatId,
          `🧪 <i>[نسخة تجربة — رسالة المشترك]</i>\n\n${sText}`
        )
      );
    }
    if (cfg.adminChatId) {
      const aText = renderTemplate(cfg, 'admin_dictation_completed', vars);
      if (aText) tasks.push(sendTelegramMessageDirect(cfg.botToken, cfg.adminChatId, aText));
    }
    await Promise.allSettled(tasks);
  } catch (err) {
    console.error('[telegram] notifyDictationExerciseCompleted failed:', err);
  }
}

/**
 * Notify subscriber (receipt) AND admin (direct audio file) when a Pronunciation recording is sent.
 */
export async function notifyPronunciationSubmitted(params: {
  studentId: string;
  studentName: string;
  subjectName: string;
  word: string;
  cardNumber: number;
  base64Data: string;
  mimeType: string;
  fileName: string;
  fileUrl: string;
}): Promise<void> {
  try {
    const [cfg, linked] = await Promise.all([
      readTelegramConfigFromSheets(),
      findLinkedStudentChatId(params.studentId).catch(() => null),
    ]);
    if (!cfg.enabled || !cfg.botToken) return;

    const vars = {
      studentName: escapeHtml(params.studentName || linked?.studentName || params.studentId),
      studentId: escapeHtml(params.studentId),
      subjectName: escapeHtml(params.subjectName || 'النطق والمفردات'),
      word: escapeHtml(params.word || ''),
      fileUrl: escapeHtml(params.fileUrl || '—'),
    };

    const tasks: Promise<unknown>[] = [];
    const isAdminTest = String(params.studentId || '').toUpperCase() === 'ADMIN';
    const sText = renderTemplate(cfg, 'student_pronunciation_submitted', vars);
    if (linked?.chatId && sText) {
      tasks.push(sendTelegramMessageDirect(cfg.botToken, linked.chatId, sText));
    } else if (isAdminTest && cfg.adminChatId && sText) {
      tasks.push(
        sendTelegramMessageDirect(
          cfg.botToken,
          cfg.adminChatId,
          `🧪 <i>[نسخة تجربة — رسالة المشترك]</i>\n\n${sText}`
        )
      );
    }
    if (cfg.adminChatId) {
      const aCaption = renderTemplate(cfg, 'admin_pronunciation_submitted', vars);
      if (aCaption) {
        tasks.push(
          sendTelegramMediaFileDirect({
            botToken: cfg.botToken,
            chatId: cfg.adminChatId,
            kind: 'audio',
            base64Data: params.base64Data,
            mimeType: params.mimeType,
            fileName: params.fileName,
            captionHtml: aCaption,
            title: params.word || 'تسجيل نطق',
          })
        );
      }
    }
    await Promise.allSettled(tasks);
  } catch (err) {
    console.error('[telegram] notifyPronunciationSubmitted failed:', err);
  }
}

/**
 * Notify subscriber AND admin when a Catch Challenge exercise is completed.
 */
export async function notifyCatchExerciseCompleted(params: {
  studentId: string;
  studentName: string;
  subjectName: string;
  exerciseNumber: number;
  percentage: number;
  studentAnswer: string;
  completedCountInSubject: number;
  totalExercisesInSubject: number;
  completionStatus: string;
}): Promise<void> {
  try {
    const [cfg, linked] = await Promise.all([
      readTelegramConfigFromSheets(),
      findLinkedStudentChatId(params.studentId).catch(() => null),
    ]);
    if (!cfg.enabled || !cfg.botToken) return;

    const vars = {
      studentName: escapeHtml(params.studentName || linked?.studentName || params.studentId),
      studentId: escapeHtml(params.studentId),
      subjectName: escapeHtml(params.subjectName || 'تحدي الصيد'),
      exerciseNumber: escapeHtml(String(params.exerciseNumber || 1)),
      score: escapeHtml(`${params.percentage}%`),
      studentAnswer: escapeHtml(params.studentAnswer || '—'),
      progress: escapeHtml(
        params.completionStatus ||
          `${params.completedCountInSubject} من ${params.totalExercisesInSubject} تمارين`
      ),
    };

    const tasks: Promise<unknown>[] = [];
    const isAdminTest = String(params.studentId || '').toUpperCase() === 'ADMIN';
    const sText = renderTemplate(cfg, 'student_catch_completed', vars);
    if (linked?.chatId && sText) {
      tasks.push(sendTelegramMessageDirect(cfg.botToken, linked.chatId, sText));
    } else if (isAdminTest && cfg.adminChatId && sText) {
      tasks.push(
        sendTelegramMessageDirect(
          cfg.botToken,
          cfg.adminChatId,
          `🧪 <i>[نسخة تجربة — رسالة المشترك]</i>\n\n${sText}`
        )
      );
    }
    if (cfg.adminChatId) {
      const aText = renderTemplate(cfg, 'admin_catch_completed', vars);
      if (aText) tasks.push(sendTelegramMessageDirect(cfg.botToken, cfg.adminChatId, aText));
    }
    await Promise.allSettled(tasks);
  } catch (err) {
    console.error('[telegram] notifyCatchExerciseCompleted failed:', err);
  }
}

/**
 * Notify subscriber (receipt) AND admin (direct PNG photo) when a Writing AR drawing is submitted.
 */
export async function notifyWritingSubmitted(params: {
  studentId: string;
  studentName: string;
  subjectName: string;
  category: string;
  text: string;
  lessonNumber: number;
  score: number;
  details: string;
  base64Data: string;
  mimeType: string;
  fileName: string;
  fileUrl: string;
}): Promise<void> {
  try {
    const [cfg, linked] = await Promise.all([
      readTelegramConfigFromSheets(),
      findLinkedStudentChatId(params.studentId).catch(() => null),
    ]);
    if (!cfg.enabled || !cfg.botToken) return;

    const vars = {
      studentName: escapeHtml(params.studentName || linked?.studentName || params.studentId),
      studentId: escapeHtml(params.studentId),
      subjectName: escapeHtml(params.subjectName || 'الكتابة العربية'),
      category: escapeHtml(params.category || 'حرف'),
      text: escapeHtml(params.text || ''),
      score: escapeHtml(`${params.score}%`),
      fileUrl: escapeHtml(params.fileUrl || '—'),
    };

    const tasks: Promise<unknown>[] = [];
    const isAdminTest = String(params.studentId || '').toUpperCase() === 'ADMIN';
    const sText = renderTemplate(cfg, 'student_writing_submitted', vars);
    if (linked?.chatId && sText) {
      tasks.push(sendTelegramMessageDirect(cfg.botToken, linked.chatId, sText));
    } else if (isAdminTest && cfg.adminChatId && sText) {
      tasks.push(
        sendTelegramMessageDirect(
          cfg.botToken,
          cfg.adminChatId,
          `🧪 <i>[نسخة تجربة — رسالة المشترك]</i>\n\n${sText}`
        )
      );
    }
    if (cfg.adminChatId) {
      const aCaption = renderTemplate(cfg, 'admin_writing_submitted', vars);
      if (aCaption) {
        tasks.push(
          sendTelegramMediaFileDirect({
            botToken: cfg.botToken,
            chatId: cfg.adminChatId,
            kind: 'image',
            base64Data: params.base64Data,
            mimeType: params.mimeType,
            fileName: params.fileName,
            captionHtml: clipTelegramCaption(aCaption),
            title: params.text || 'تمرين كتابة',
          })
        );
      }
    }
    await Promise.allSettled(tasks);
  } catch (err) {
    console.error('[telegram] notifyWritingSubmitted failed:', err);
  }
}

/**
 * Legacy fallback alert to Admin when a subscriber submits generic homework.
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
  } catch (err) {
    console.error('[telegram] notifyAdminHomeworkSubmitted failed:', err);
  }
}

/**
 * Alert Subscriber when the teacher saves a correction/grade.
 */
export async function notifyStudentHomeworkGraded(params: {
  studentId: string;
  studentName: string;
  lessonTitle: string;
  score: string;
  feedback: string;
}): Promise<void> {
  try {
    const [cfg, linked] = await Promise.all([
      readTelegramConfigFromSheets(),
      findLinkedStudentChatId(params.studentId).catch(() => null),
    ]);
    if (!cfg.enabled || !cfg.botToken || !linked?.chatId) return;
    const text = renderTemplate(cfg, 'student_homework_graded', {
      studentName: escapeHtml(params.studentName || linked.studentName),
      lessonTitle: escapeHtml(params.lessonTitle),
      score: escapeHtml(params.score || '—'),
      feedback: escapeHtml(params.feedback || 'تمت المراجعة بنجاح'),
    });
    if (!text) return;
    await sendTelegramMessageDirect(cfg.botToken, linked.chatId, text);
  } catch (err) {
    console.error('[telegram] notifyStudentHomeworkGraded failed:', err);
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
