import type {
  TelegramConfig,
  TelegramPublicInfo,
  TelegramStudentLink,
  TelegramTemplateEntry,
  TelegramTemplateKey,
} from '../types/flipbook';

export interface TelegramTemplateMeta {
  key: TelegramTemplateKey;
  audience: 'student' | 'admin';
  labelAr: string;
  descriptionAr: string;
  defaultEnabled: boolean;
  defaultText: string;
  variables: { token: string; label: string }[];
}

export const TELEGRAM_TEMPLATE_META: TelegramTemplateMeta[] = [
  {
    key: 'student_welcome',
    audience: 'student',
    labelAr: 'ترحيب ربط البوت بالمشترك',
    descriptionAr: 'تُرسل تلقائياً للمشترك فور إرسال رقم الـ ID أو الضغط على رابط الربط في البوت.',
    defaultEnabled: true,
    variables: [
      { token: '{studentName}', label: 'اسم المشترك' },
      { token: '{studentId}', label: 'رقم المشترك' },
    ],
    defaultText:
      'مرحباً بك يا <b>{studentName}</b>!\nتم ربط حسابك بنجاح لتلقي إشعارات الدروس وتصحيحات المعلم.\nرقم المشترك: <code>{studentId}</code>',
  },
  {
    key: 'student_id_not_found',
    audience: 'student',
    labelAr: 'رقم المشترك غير موجود',
    descriptionAr: 'تُرسل إذا أرسل المستخدم رقماً غير مسجل في ورقة ID registrants.',
    defaultEnabled: true,
    variables: [{ token: '{studentId}', label: 'الرقم المُرسل' }],
    defaultText: 'لم يتم العثور على رقم المشترك (<code>{studentId}</code>). يرجى إرسال رقم الـ ID الصحيح للربط.',
  },
  {
    key: 'student_disabled',
    audience: 'student',
    labelAr: 'تنبيه الحساب المعطّل',
    descriptionAr: 'تُرسل إذا حاول مشترك موقوف حسابه ربط البوت.',
    defaultEnabled: true,
    variables: [{ token: '{studentName}', label: 'اسم المشترك' }],
    defaultText: 'عذراً {studentName}، هذا الحساب معطّل حالياً. يرجى التواصل مع الإدارة.',
  },
  {
    key: 'student_video_completed',
    audience: 'student',
    labelAr: 'إتمام أسئلة الفيديو التفاعلي (للمشترك)',
    descriptionAr: 'تُرسل للمشترك مرة واحدة عند إنهاء أسئلة الفيديو التفاعلي مع مجموع الدرجات.',
    defaultEnabled: true,
    variables: [
      { token: '{studentName}', label: 'اسم المشترك' },
      { token: '{lessonTitle}', label: 'عنوان الدرس' },
      { token: '{score}', label: 'درجة أسئلة الفيديو' },
      { token: '{status}', label: 'حالة الدرس' },
    ],
    defaultText:
      '<b>أحسنت يا {studentName}!</b>\nتم إنهاء أسئلة الفيديو التفاعلي بنجاح.\nالدرس: <b>{lessonTitle}</b>\nالدرجة: <code>{score}</code>\nالحالة: {status}',
  },
  {
    key: 'student_image_received',
    audience: 'student',
    labelAr: 'تأكيد استلام صورة الواجب (للمشترك)',
    descriptionAr: 'تُرسل تلقائياً للمشترك فور رفع صورة الواجب بنجاح.',
    defaultEnabled: true,
    variables: [
      { token: '{studentName}', label: 'اسم المشترك' },
      { token: '{lessonTitle}', label: 'عنوان الدرس' },
    ],
    defaultText:
      '<b>تم استلام صورة واجبك بنجاح</b>\nشكراً لك يا {studentName}!\nالدرس: <b>{lessonTitle}</b>\nالصورة وصلت للمعلم وهي الآن بانتظار المراجعة والتصحيح.',
  },
  {
    key: 'student_audio_received',
    audience: 'student',
    labelAr: 'تأكيد استلام التسجيل الصوتي (للمشترك)',
    descriptionAr: 'تُرسل تلقائياً للمشترك فور إرسال التسجيل الصوتي بنجاح.',
    defaultEnabled: true,
    variables: [
      { token: '{studentName}', label: 'اسم المشترك' },
      { token: '{lessonTitle}', label: 'عنوان الدرس' },
    ],
    defaultText:
      '<b>تم استلام تسجيلك الصوتي بنجاح</b>\nشكراً لك يا {studentName}!\nالدرس: <b>{lessonTitle}</b>\nالتسجيل وصل للمعلم وهو الآن بانتظار المراجعة والتصحيح.',
  },
  {
    key: 'student_matching_completed',
    audience: 'student',
    labelAr: 'إتمام تمرين المطابقة «وصل» (للمشترك)',
    descriptionAr: 'تُرسل تلقائياً للمشترك بعد إنهاء وحفظ أي تمرين من تمارين «وصل».',
    defaultEnabled: true,
    variables: [
      { token: '{studentName}', label: 'اسم المشترك' },
      { token: '{subjectName}', label: 'اسم الموضوع' },
      { token: '{exerciseNumber}', label: 'رقم التمرين' },
      { token: '{score}', label: 'النتيجة' },
      { token: '{details}', label: 'تفاصيل الصحيح والخطأ' },
      { token: '{progress}', label: 'التقدم التراكمي' },
    ],
    defaultText:
      '<b>تم استلام إجابة تمرين «وصل»</b>\nالمشترك: {studentName}\nالموضوع: <b>{subjectName}</b> (تمرين {exerciseNumber})\nالنتيجة: <code>{score}</code> ({details})\nالتقدم: {progress}',
  },
  {
    key: 'student_dictation_completed',
    audience: 'student',
    labelAr: 'إتمام تمرين الإملاء والترتيب (للمشترك)',
    descriptionAr: 'تُرسل للمشترك تلقائياً بعد حل تمرين في قسم «الإملاء والترتيب».',
    defaultEnabled: true,
    variables: [
      { token: '{studentName}', label: 'اسم المشترك' },
      { token: '{subjectName}', label: 'اسم الموضوع' },
      { token: '{exerciseNumber}', label: 'رقم التمرين' },
      { token: '{modeLabel}', label: 'نوع التمرين' },
      { token: '{score}', label: 'النتيجة' },
      { token: '{progress}', label: 'التقدم التراكمي' },
    ],
    defaultText:
      '<b>تم استلام إجابة تمرين الإملاء والترتيب</b>\nالمشترك: {studentName}\nالموضوع: <b>{subjectName}</b> (تمرين {exerciseNumber} — {modeLabel})\nالنتيجة: <code>{score}</code>\nالتقدم: {progress}',
  },
  {
    key: 'student_pronunciation_submitted',
    audience: 'student',
    labelAr: 'تأكيد استلام تسجيل النطق (للمشترك)',
    descriptionAr: 'تُرسل للمشترك فور إرسال تسجيله في قسم «النطق والمفردات».',
    defaultEnabled: true,
    variables: [
      { token: '{studentName}', label: 'اسم المشترك' },
      { token: '{subjectName}', label: 'اسم الموضوع' },
      { token: '{word}', label: 'الكلمة' },
    ],
    defaultText:
      '<b>تم استلام تسجيل النطق بنجاح</b>\nشكراً لك يا {studentName}!\nالموضوع: <b>{subjectName}</b>\nالكلمة: <b>{word}</b>\nوصل التسجيل للمعلم بنجاح.',
  },
  {
    key: 'student_catch_completed',
    audience: 'student',
    labelAr: 'إتمام تمرين تحدي الصيد (للمشترك)',
    descriptionAr: 'تُرسل للمشترك تلقائياً بعد إنهاء تمرين في تحدي الصيد AR.',
    defaultEnabled: true,
    variables: [
      { token: '{studentName}', label: 'اسم المشترك' },
      { token: '{subjectName}', label: 'اسم الموضوع' },
      { token: '{exerciseNumber}', label: 'رقم التمرين' },
      { token: '{score}', label: 'النتيجة' },
      { token: '{progress}', label: 'التقدم التراكمي' },
    ],
    defaultText:
      '<b>أحسنت في تحدي الصيد!</b>\nالمشترك: {studentName}\nالموضوع: <b>{subjectName}</b> (تمرين {exerciseNumber})\nالنتيجة: <code>{score}</code>\nالتقدم: {progress}',
  },
  {
    key: 'student_writing_submitted',
    audience: 'student',
    labelAr: 'تأكيد استلام تمرين الكتابة (للمشترك)',
    descriptionAr: 'تُرسل للمشترك فور إرسال لوحة الكتابة في قسم الكتابة AR.',
    defaultEnabled: true,
    variables: [
      { token: '{studentName}', label: 'اسم المشترك' },
      { token: '{subjectName}', label: 'اسم الموضوع' },
      { token: '{text}', label: 'عنوان الدرس' },
      { token: '{category}', label: 'الفئة' },
    ],
    defaultText:
      '<b>تم استلام تمرين الكتابة بنجاح</b>\nشكراً لك يا {studentName}!\nالموضوع: <b>{subjectName}</b>\nالدرس: <b>{text}</b> ({category})\nوصلت الصورة للمعلم بنجاح.',
  },
  {
    key: 'student_homework_graded',
    audience: 'student',
    labelAr: 'إشعار تصحيح الواجب للمشترك',
    descriptionAr: 'تُرسل تلقائياً للمشترك فور حفظ تصحيح المعلم لواجبه (فيديو / صورة / صوت).',
    defaultEnabled: true,
    variables: [
      { token: '{studentName}', label: 'اسم المشترك' },
      { token: '{lessonTitle}', label: 'عنوان الدرس' },
      { token: '{score}', label: 'الدرجة' },
      { token: '{feedback}', label: 'ملاحظة المعلم' },
    ],
    defaultText:
      '<b>تم تصحيح واجبك يا {studentName}</b>\nالدرس: <b>{lessonTitle}</b>\nالدرجة: <code>{score}</code>\nملاحظة المعلم: {feedback}',
  },
  {
    key: 'admin_video_completed',
    audience: 'admin',
    labelAr: 'إتمام مشترك لأسئلة الفيديو (للإدارة)',
    descriptionAr: 'تُرسل للإدارة عند إنهاء مشترك لأسئلة الفيديو التفاعلي مع مجموع الدرجات.',
    defaultEnabled: true,
    variables: [
      { token: '{studentName}', label: 'اسم المشترك' },
      { token: '{studentId}', label: 'رقم المشترك' },
      { token: '{lessonTitle}', label: 'عنوان الدرس' },
      { token: '{score}', label: 'درجة أسئلة الفيديو' },
      { token: '{status}', label: 'حالة الدرس' },
    ],
    defaultText:
      '<b>إتمام أسئلة فيديو تفاعلي</b>\nالمشترك: {studentName} (<code>{studentId}</code>)\nالدرس: <b>{lessonTitle}</b>\nالدرجة: <code>{score}</code>\nالحالة: {status}',
  },
  {
    key: 'admin_image_submitted',
    audience: 'admin',
    labelAr: 'وصول صورة واجب مع الصورة (للإدارة)',
    descriptionAr: 'تُرسل للإدارة مع إرفاق صورة واجب المشترك مباشرة داخل تيليغرام كتعليق على الصورة.',
    defaultEnabled: true,
    variables: [
      { token: '{studentName}', label: 'اسم المشترك' },
      { token: '{studentId}', label: 'رقم المشترك' },
      { token: '{lessonTitle}', label: 'عنوان الدرس' },
      { token: '{fileUrl}', label: 'رابط Drive الاحتياطي' },
    ],
    defaultText:
      '<b>واجب صورة جديد</b>\nالمشترك: {studentName} (<code>{studentId}</code>)\nالدرس: <b>{lessonTitle}</b>\nالرابط: {fileUrl}',
  },
  {
    key: 'admin_audio_submitted',
    audience: 'admin',
    labelAr: 'وصول تسجيل صوتي مع الملف (للإدارة)',
    descriptionAr: 'تُرسل للإدارة مع إرفاق ملف التسجيل الصوتي مباشرة داخل تيليغرام.',
    defaultEnabled: true,
    variables: [
      { token: '{studentName}', label: 'اسم المشترك' },
      { token: '{studentId}', label: 'رقم المشترك' },
      { token: '{lessonTitle}', label: 'عنوان الدرس' },
      { token: '{fileUrl}', label: 'رابط Drive الاحتياطي' },
    ],
    defaultText:
      '<b>واجب صوتي جديد</b>\nالمشترك: {studentName} (<code>{studentId}</code>)\nالدرس: <b>{lessonTitle}</b>\nالرابط: {fileUrl}',
  },
  {
    key: 'admin_matching_completed',
    audience: 'admin',
    labelAr: 'إتمام تمرين المطابقة «وصل» (للإدارة)',
    descriptionAr: 'تُرسل للإدارة فور إنهاء المشترك لأي تمرين في قسم «وصل» مع النتيجة.',
    defaultEnabled: true,
    variables: [
      { token: '{studentName}', label: 'اسم المشترك' },
      { token: '{studentId}', label: 'رقم المشترك' },
      { token: '{subjectName}', label: 'اسم الموضوع' },
      { token: '{exerciseNumber}', label: 'رقم التمرين' },
      { token: '{score}', label: 'النتيجة' },
      { token: '{details}', label: 'تفاصيل الصحيح والخطأ' },
      { token: '{progress}', label: 'التقدم التراكمي' },
    ],
    defaultText:
      '<b>إجابة تمرين «وصل»</b>\nالمشترك: {studentName} (<code>{studentId}</code>)\nالموضوع: <b>{subjectName}</b> (تمرين {exerciseNumber})\nالنتيجة: <code>{score}</code> ({details})\nالتقدم: {progress}',
  },
  {
    key: 'admin_dictation_completed',
    audience: 'admin',
    labelAr: 'إتمام تمرين الإملاء والترتيب (للإدارة)',
    descriptionAr: 'تُرسل للإدارة فور حل المشترك لأي تمرين إملاء أو ترتيب.',
    defaultEnabled: true,
    variables: [
      { token: '{studentName}', label: 'اسم المشترك' },
      { token: '{studentId}', label: 'رقم المشترك' },
      { token: '{subjectName}', label: 'اسم الموضوع' },
      { token: '{exerciseNumber}', label: 'رقم التمرين' },
      { token: '{modeLabel}', label: 'نوع التمرين' },
      { token: '{score}', label: 'النتيجة' },
      { token: '{studentAnswer}', label: 'إجابة المشترك' },
      { token: '{progress}', label: 'التقدم التراكمي' },
    ],
    defaultText:
      '<b>إجابة تمرين إملاء وترتيب</b>\nالمشترك: {studentName} (<code>{studentId}</code>)\nالموضوع: <b>{subjectName}</b> (تمرين {exerciseNumber} — {modeLabel})\nالإجابة: {studentAnswer}\nالنتيجة: <code>{score}</code>\nالتقدم: {progress}',
  },
  {
    key: 'admin_pronunciation_submitted',
    audience: 'admin',
    labelAr: 'وصول تسجيل نطق مع الملف الصوتي (للإدارة)',
    descriptionAr: 'تُرسل للإدارة مع إرفاق ملف النطق الصوتي مباشرة داخل تيليغرام.',
    defaultEnabled: true,
    variables: [
      { token: '{studentName}', label: 'اسم المشترك' },
      { token: '{studentId}', label: 'رقم المشترك' },
      { token: '{subjectName}', label: 'اسم الموضوع' },
      { token: '{word}', label: 'الكلمة' },
      { token: '{fileUrl}', label: 'رابط Drive الاحتياطي' },
    ],
    defaultText:
      '<b>تسجيل نطق جديد</b>\nالمشترك: {studentName} (<code>{studentId}</code>)\nالموضوع: <b>{subjectName}</b>\nالكلمة: <b>{word}</b>\nالرابط: {fileUrl}',
  },
  {
    key: 'admin_catch_completed',
    audience: 'admin',
    labelAr: 'إتمام تمرين تحدي الصيد (للإدارة)',
    descriptionAr: 'تُرسل للإدارة فور إنهاء المشترك لتمرين في تحدي الصيد AR.',
    defaultEnabled: true,
    variables: [
      { token: '{studentName}', label: 'اسم المشترك' },
      { token: '{studentId}', label: 'رقم المشترك' },
      { token: '{subjectName}', label: 'اسم الموضوع' },
      { token: '{exerciseNumber}', label: 'رقم التمرين' },
      { token: '{studentAnswer}', label: 'إجابة المشترك' },
      { token: '{score}', label: 'النتيجة' },
      { token: '{progress}', label: 'التقدم التراكمي' },
    ],
    defaultText:
      '<b>نتيجة تحدي الصيد</b>\nالمشترك: {studentName} (<code>{studentId}</code>)\nالموضوع: <b>{subjectName}</b> (تمرين {exerciseNumber})\nالإجابة: {studentAnswer}\nالنتيجة: <code>{score}</code>\nالتقدم: {progress}',
  },
  {
    key: 'admin_writing_submitted',
    audience: 'admin',
    labelAr: 'وصول لوحة كتابة مع الصورة (للإدارة)',
    descriptionAr: 'تُرسل للإدارة مع إرفاق صورة خط المشترك مباشرة داخل تيليغرام.',
    defaultEnabled: true,
    variables: [
      { token: '{studentName}', label: 'اسم المشترك' },
      { token: '{studentId}', label: 'رقم المشترك' },
      { token: '{subjectName}', label: 'اسم الموضوع' },
      { token: '{text}', label: 'عنوان الدرس' },
      { token: '{category}', label: 'الفئة' },
      { token: '{score}', label: 'الدرجة التقديرية' },
      { token: '{fileUrl}', label: 'رابط Drive الاحتياطي' },
    ],
    defaultText:
      '<b>تمرين كتابة جديد</b>\nالمشترك: {studentName} (<code>{studentId}</code>)\nالموضوع: <b>{subjectName}</b>\nالدرس: <b>{text}</b> ({category})\nالدرجة التقديرية: <code>{score}</code>\nالرابط: {fileUrl}',
  },
  {
    key: 'admin_homework_submitted',
    audience: 'admin',
    labelAr: 'تنبيه عام بتسليم واجب (احتياطي)',
    descriptionAr: 'قالب عام احتياطي للتوافق مع التنبيهات السابقة.',
    defaultEnabled: true,
    variables: [
      { token: '{studentName}', label: 'اسم المشترك' },
      { token: '{studentId}', label: 'رقم المشترك' },
      { token: '{lessonTitle}', label: 'عنوان الدرس' },
      { token: '{homeworkType}', label: 'نوع الواجب' },
    ],
    defaultText:
      '<b>واجب جديد مُسلَّم</b>\nالمشترك: {studentName} (<code>{studentId}</code>)\nالدرس: <b>{lessonTitle}</b>\nالنوع: {homeworkType}',
  },
];

export function getDefaultTelegramTemplates(): Record<TelegramTemplateKey, TelegramTemplateEntry> {
  const out = {} as Record<TelegramTemplateKey, TelegramTemplateEntry>;
  for (const meta of TELEGRAM_TEMPLATE_META) {
    out[meta.key] = {
      enabled: meta.defaultEnabled,
      text: meta.defaultText,
    };
  }
  return out;
}

export function normalizeTelegramConfig(raw?: Partial<TelegramConfig> | null): TelegramConfig {
  const defaults = getDefaultTelegramTemplates();
  const mergedTemplates = { ...defaults };
  if (raw?.templates && typeof raw.templates === 'object') {
    for (const meta of TELEGRAM_TEMPLATE_META) {
      const entry = raw.templates[meta.key];
      if (entry && typeof entry === 'object') {
        mergedTemplates[meta.key] = {
          enabled: typeof entry.enabled === 'boolean' ? entry.enabled : meta.defaultEnabled,
          text: typeof entry.text === 'string' && entry.text.trim() ? entry.text : meta.defaultText,
        };
      }
    }
  }
  return {
    enabled: Boolean(raw?.enabled),
    botToken: String(raw?.botToken || '').trim(),
    botUsername: String(raw?.botUsername || '').trim().replace(/^@/, ''),
    adminChatId: String(raw?.adminChatId || '').trim(),
    webhookUrl: String(raw?.webhookUrl || '').trim(),
    templates: mergedTemplates,
  };
}

export function resolveTelegramTemplate(
  config: TelegramConfig,
  key: TelegramTemplateKey,
  vars: Record<string, string>
): string | null {
  const entry = config.templates?.[key];
  if (!entry || !entry.enabled) return null;
  let text = entry.text;
  for (const [k, v] of Object.entries(vars)) {
    text = text.replace(new RegExp(`\\{${k}\\}`, 'g'), v);
  }
  return text;
}

function authHeaders(adminToken: string): Record<string, string> {
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${adminToken}`,
  };
}

export async function fetchTelegramPublicInfo(): Promise<TelegramPublicInfo> {
  try {
    const res = await fetch('/api/telegram?action=publicInfo');
    const data = (await res.json()) as { success?: boolean; enabled?: boolean; botUsername?: string };
    return {
      enabled: Boolean(data.success && data.enabled),
      botUsername: String(data.botUsername || '').trim().replace(/^@/, ''),
    };
  } catch {
    return { enabled: false, botUsername: '' };
  }
}

export async function fetchTelegramConfigAdmin(adminToken: string): Promise<{
  success: boolean;
  config?: TelegramConfig;
  error?: string;
  reauthRequired?: boolean;
}> {
  const res = await fetch('/api/telegram?action=config', {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  const data = (await res.json()) as {
    success?: boolean;
    config?: Partial<TelegramConfig>;
    error?: string;
    reauthRequired?: boolean;
  };
  return {
    success: Boolean(data.success),
    config: data.config ? normalizeTelegramConfig(data.config) : undefined,
    error: data.error,
    reauthRequired: data.reauthRequired,
  };
}

export async function saveTelegramConfigAdmin(
  adminToken: string,
  config: TelegramConfig
): Promise<{
  success: boolean;
  config?: TelegramConfig;
  message?: string;
  error?: string;
  reauthRequired?: boolean;
}> {
  const res = await fetch('/api/telegram', {
    method: 'POST',
    headers: authHeaders(adminToken),
    body: JSON.stringify({ action: 'saveConfig', config }),
  });
  const data = (await res.json()) as {
    success?: boolean;
    config?: Partial<TelegramConfig>;
    message?: string;
    error?: string;
    reauthRequired?: boolean;
  };
  return {
    success: Boolean(data.success),
    config: data.config ? normalizeTelegramConfig(data.config) : config,
    message: data.message,
    error: data.error,
    reauthRequired: data.reauthRequired,
  };
}

export async function fetchTelegramUsersAdmin(adminToken: string): Promise<{
  success: boolean;
  users: TelegramStudentLink[];
  error?: string;
  reauthRequired?: boolean;
}> {
  const res = await fetch('/api/telegram?action=users', {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  const data = (await res.json()) as {
    success?: boolean;
    users?: TelegramStudentLink[];
    error?: string;
    reauthRequired?: boolean;
  };
  return {
    success: Boolean(data.success),
    users: Array.isArray(data.users) ? data.users : [],
    error: data.error,
    reauthRequired: data.reauthRequired,
  };
}

export async function linkTelegramUserAdmin(
  adminToken: string,
  entry: { studentId: string; studentName: string; chatId: string; telegramUsername?: string }
): Promise<{
  success: boolean;
  users: TelegramStudentLink[];
  error?: string;
  reauthRequired?: boolean;
}> {
  const res = await fetch('/api/telegram', {
    method: 'POST',
    headers: authHeaders(adminToken),
    body: JSON.stringify({ action: 'linkUser', entry }),
  });
  const data = (await res.json()) as {
    success?: boolean;
    users?: TelegramStudentLink[];
    error?: string;
    reauthRequired?: boolean;
  };
  return {
    success: Boolean(data.success),
    users: Array.isArray(data.users) ? data.users : [],
    error: data.error,
    reauthRequired: data.reauthRequired,
  };
}

export async function toggleTelegramUserAdmin(
  adminToken: string,
  studentId: string,
  enabled: boolean
): Promise<{
  success: boolean;
  users: TelegramStudentLink[];
  error?: string;
  reauthRequired?: boolean;
}> {
  const res = await fetch('/api/telegram', {
    method: 'POST',
    headers: authHeaders(adminToken),
    body: JSON.stringify({ action: 'toggleUser', studentId, enabled }),
  });
  const data = (await res.json()) as {
    success?: boolean;
    users?: TelegramStudentLink[];
    error?: string;
    reauthRequired?: boolean;
  };
  return {
    success: Boolean(data.success),
    users: Array.isArray(data.users) ? data.users : [],
    error: data.error,
    reauthRequired: data.reauthRequired,
  };
}

export async function deleteTelegramUserAdmin(
  adminToken: string,
  studentId: string
): Promise<{
  success: boolean;
  users: TelegramStudentLink[];
  error?: string;
  reauthRequired?: boolean;
}> {
  const res = await fetch('/api/telegram', {
    method: 'POST',
    headers: authHeaders(adminToken),
    body: JSON.stringify({ action: 'deleteUser', studentId }),
  });
  const data = (await res.json()) as {
    success?: boolean;
    users?: TelegramStudentLink[];
    error?: string;
    reauthRequired?: boolean;
  };
  return {
    success: Boolean(data.success),
    users: Array.isArray(data.users) ? data.users : [],
    error: data.error,
    reauthRequired: data.reauthRequired,
  };
}

export async function testTelegramBotAdmin(
  adminToken: string,
  botToken: string
): Promise<{
  success: boolean;
  botUsername?: string;
  firstName?: string;
  error?: string;
  reauthRequired?: boolean;
}> {
  const res = await fetch('/api/telegram', {
    method: 'POST',
    headers: authHeaders(adminToken),
    body: JSON.stringify({ action: 'testBot', botToken }),
  });
  return (await res.json()) as {
    success: boolean;
    botUsername?: string;
    firstName?: string;
    error?: string;
    reauthRequired?: boolean;
  };
}

export async function registerTelegramWebhookAdmin(
  adminToken: string,
  botToken: string,
  webhookUrl?: string
): Promise<{
  success: boolean;
  webhookUrl?: string;
  description?: string;
  error?: string;
  reauthRequired?: boolean;
}> {
  const res = await fetch('/api/telegram', {
    method: 'POST',
    headers: authHeaders(adminToken),
    body: JSON.stringify({ action: 'setWebhook', botToken, webhookUrl }),
  });
  return (await res.json()) as {
    success: boolean;
    webhookUrl?: string;
    description?: string;
    error?: string;
    reauthRequired?: boolean;
  };
}

export async function sendTelegramNotificationAdmin(
  adminToken: string,
  payload: {
    message: string;
    chatId?: string;
    broadcastAll?: boolean;
    studentIds?: string[];
  }
): Promise<{
  success: boolean;
  sentCount?: number;
  failedCount?: number;
  message?: string;
  error?: string;
  reauthRequired?: boolean;
}> {
  const res = await fetch('/api/telegram', {
    method: 'POST',
    headers: authHeaders(adminToken),
    body: JSON.stringify({ action: 'send', ...payload }),
  });
  return (await res.json()) as {
    success: boolean;
    sentCount?: number;
    failedCount?: number;
    message?: string;
    error?: string;
    reauthRequired?: boolean;
  };
}
