export const APPS_SCRIPT_MANIFEST_SNIPPET = `{
  "timeZone": "Asia/Riyadh",
  "dependencies": {},
  "exceptionLogging": "STACKDRIVER",
  "runtimeVersion": "V8",
  "oauthScopes": [
    "https://www.googleapis.com/auth/spreadsheets",
    "https://www.googleapis.com/auth/drive"
  ],
  "webapp": {
    "executeAs": "USER_DEPLOYING",
    "access": "ANYONE_ANONYMOUS"
  }
}`;

export function buildGoogleAppsScriptCode(adminSecret = ''): string {
  const safeSecret = adminSecret.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
  return `/**
 * Google Apps Script Backend — Standalone Interactive Flipbook System
 * ألصق هذا الكود في: الإضافات (Extensions) -> Apps Script داخل ملف Google Sheets الخاص بك
 * ثم انشره: Deploy -> New deployment -> Web app -> Execute as: Me -> Who has access: Anyone
 *
 * الأوراق المُدارة تلقائياً (دون المساس بأي بيانات حالية):
 * - Books / Hotspots / Settings
 * - ID registrants (بنفس الأعمدة الـ 16)
 * - فيديو_الأسئلة / فيديو_الإجابات / فيديو_التصحيح
 *
 * مهم جداً لتفعيل رفع الملفات لـ Google Drive (لمرة واحدة فقط):
 * اختر الدالة authorizeDrive من القائمة العلوية ثم اضغط تشغيل (Run) ووافق على الأذونات.
 */

const ADMIN_SECRET = '${safeSecret}';
const BOOKS_SHEET = 'Books';
const HOTSPOTS_SHEET = 'Hotspots';
const SETTINGS_SHEET = 'Settings';
const REGISTRANTS_SHEET = 'ID registrants';
const VIDEO_QUESTIONS_SHEET = 'فيديو_الأسئلة';
const VIDEO_ANSWERS_SHEET = 'فيديو_الإجابات';
const VIDEO_CORRECTIONS_SHEET = 'فيديو_التصحيح';
const MATCHING_SHEET = 'وصل';
const MATCHING_ANSWERS_SHEET = 'answers 2';
const SCHEDULE_GROUPS_SHEET = 'مجموعات_الجدول';
const SCHEDULE_DAYS_SHEET = 'الجدول_اليومي';
const TELEGRAM_CONFIG_SHEET = 'تيليغرام_الإعدادات';
const TELEGRAM_USERS_SHEET = 'تيليغرام_الطلاب';
const DICTATION_SHEET = 'كلمات';
const DICTATION_ANSWERS_SHEET = 'answers 3';
const PRONUNCIATION_SHEET = 'المفردات';
const PRONUNCIATION_ANSWERS_SHEET = 'answers 1';

const TELEGRAM_CONFIG_HEADERS = ['key', 'value', 'updatedAt'];
const TELEGRAM_USERS_HEADERS = ['studentId', 'studentName', 'chatId', 'telegramUsername', 'enabled', 'linkedAt', 'updatedAt'];
const DICTATION_HEADERS = ['subjectName', 'exerciseNumber', 'questionText', 'targetText', 'audioUrl', 'hint', 'mode', 'ignoreDiacritics', 'allowRetry', 'maxRetries', 'updatedAt'];
const DICTATION_ANSWERS_HEADERS = ['timestamp', 'studentId', 'studentName', 'subjectName', 'exerciseNumber', 'mode', 'targetText', 'studentAnswer', 'percentage', 'completionStatus'];
const PRONUNCIATION_HEADERS = ['subjectName', 'cardNumber', 'word', 'meaning', 'exampleSentence', 'imageUrl', 'audioUrl', 'notes', 'maxRecordingSeconds', 'updatedAt'];
const PRONUNCIATION_ANSWERS_HEADERS = ['timestamp', 'studentId', 'studentName', 'subjectName', 'cardNumber', 'word', 'audioLink', 'selfScore', 'status', 'notes'];

const SETTINGS_HEADERS = ['key', 'value', 'updatedAt'];
const SETTINGS_AI_HEADERS = ['aiDateKey', 'aiConfigJson', 'aiDailyJson', 'aiSyncedAt']; // Columns D:G

// Exact spoke-2 horizontal layout for "وصل":
// Col A: موضوع الدرس | Ex 1 (B:E) | Ex 2 (F:I) | ... up to 10 exercises
function buildMatchingHeaders() {
  const headers = ['موضوع الدرس'];
  for (let ex = 1; ex <= 10; ex++) {
    headers.push('السؤال ' + ex);
    headers.push('الكلمات في اليمين ' + ex + ' ( | )');
    headers.push('الكلمات في اليسار ' + ex + ' ( | )');
    headers.push('إعدادات التمرين ' + ex);
  }
  return headers;
}

// Exact spoke-2 horizontal layout for "answers 2":
// Col A: وقت الإرسال | B: ID المشترك | C: اسم المشترك | D: موضوع الدرس | E: حالة الإنجاز | F..Y: تمرين 1..20
function buildMatchingAnswersHeaders() {
  const headers = ['وقت الإرسال', 'ID المشترك', 'اسم المشترك', 'موضوع الدرس', 'حالة الإنجاز'];
  for (let ex = 1; ex <= 20; ex++) {
    headers.push('تمرين ' + ex);
  }
  return headers;
}

function getMatchingSheetExact(ss) {
  let sheet = ss.getSheetByName(MATCHING_SHEET);
  if (!sheet) {
    sheet = ss.insertSheet(MATCHING_SHEET);
  }
  if (sheet.getLastRow() === 0) {
    const headers = buildMatchingHeaders();
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet.getRange(1, 1, 1, headers.length).setBackground('#6b21a8').setFontColor('#ffffff').setFontWeight('bold');
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function getAnswers2SheetExact(ss) {
  let sheet = ss.getSheetByName(MATCHING_ANSWERS_SHEET);
  if (!sheet) {
    const all = ss.getSheets();
    for (let i = 0; i < all.length; i++) {
      if (all[i].getName().trim().toLowerCase() === 'answers 2') {
        sheet = all[i];
        break;
      }
    }
  }
  if (!sheet) {
    sheet = ss.insertSheet(MATCHING_ANSWERS_SHEET);
  }
  if (sheet.getLastRow() === 0) {
    const headers = buildMatchingAnswersHeaders();
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet.getRange(1, 1, 1, headers.length).setBackground('#581c87').setFontColor('#ffffff').setFontWeight('bold');
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function parseRetryLimitSettingGS(rawStr) {
  const s = String(rawStr || '').trim().toLowerCase();
  if (!s) return { allowRetry: true, maxRetries: 3 };
  if (
    s.indexOf('منع الإعادة') !== -1 ||
    s.indexOf('منع الاعادة') !== -1 ||
    s.indexOf('لا إعادة') !== -1 ||
    s.indexOf('no_retry') !== -1 ||
    s === 'false'
  ) {
    return { allowRetry: false, maxRetries: 0 };
  }
  if (s.indexOf('غير محدود') !== -1 || s.indexOf('مفتوح') !== -1 || s.indexOf('unlimited') !== -1) {
    return { allowRetry: true, maxRetries: -1 };
  }
  const m = s.match(/(?:إعادة|اعادة|محاولات|retry)\\s*[:=]?\\s*(\\d+)/);
  if (m) {
    const n = parseInt(m[1], 10);
    if (!isNaN(n)) return { allowRetry: n > 0, maxRetries: Math.max(0, n) };
  }
  return { allowRetry: true, maxRetries: 3 };
}

function formatRetryTokenGS(maxRetries, allowRetry) {
  if (maxRetries !== undefined && maxRetries !== null && maxRetries !== '') {
    const n = Number(maxRetries);
    if (!isNaN(n)) {
      if (n === 0) return 'منع الإعادة';
      if (n < 0) return 'إعادة غير محدودة';
      return 'إعادة ' + Math.floor(n);
    }
  }
  if (allowRetry === false) return 'منع الإعادة';
  return 'إعادة 3';
}

function formatMatchingSettingsGS(ex) {
  const modeStr = ex.inputMode === 'voice_only' ? 'صوت فقط' : 'فأرة وصوت';
  const lockStr = ex.lockOnMistake ? 'لا تراجع' : 'إتاحة المحاولة';
  const feedbackStr = ex.showMistakeFeedback === false ? 'إخفاء الخطأ' : 'إظهار الخطأ';
  const smartStr = ex.allowSmartReassign ? 'تصحيح ذكي' : 'بدون تصحيح ذكي';
  const retryStr = formatRetryTokenGS(ex.maxRetries, ex.allowRetry);
  const dur = Number(ex.durationSeconds) > 0 ? Math.floor(Number(ex.durationSeconds)) : 4;
  return modeStr + ' | ' + lockStr + ' | ' + feedbackStr + ' | ' + smartStr + ' | ' + retryStr + ' | ' + dur + ' ثواني';
}

function readAllMatchingSubjectsGS(ss) {
  const sheet = getMatchingSheetExact(ss);
  const lastR = sheet.getLastRow();
  const lastC = Math.max(5, sheet.getLastColumn());
  const subjects = [];
  if (lastR <= 1) return subjects;
  const rows = sheet.getRange(2, 1, lastR - 1, lastC).getValues();
  for (let r = 0; r < rows.length; r++) {
    const row = rows[r];
    const subjName = String(row[0] || '').trim();
    if (!subjName) continue;
    const exercises = [];
    let exNum = 1;
    for (let c = 1; c < row.length; c += 4) {
      const qText = String(row[c] || '').trim();
      const rWords = String(row[c + 1] || '').trim();
      const lWords = String(row[c + 2] || '').trim();
      const sStr = String(row[c + 3] || '').trim();
      if (qText || rWords || lWords || sStr) {
        const rArr = rWords ? rWords.split('|').map(function (s) { return s.trim(); }).filter(Boolean) : [];
        const lArr = lWords ? lWords.split('|').map(function (s) { return s.trim(); }).filter(Boolean) : [];
        const maxLen = Math.max(rArr.length, lArr.length);
        const pairs = [];
        for (let p = 0; p < maxLen; p++) {
          pairs.push({
            id: 'p-' + p,
            rightText: rArr[p] || '',
            leftText: lArr[p] || ''
          });
        }
        const inputMode = sStr.indexOf('صوت فقط') !== -1 ? 'voice_only' : 'both';
        const lockOnMistake = sStr.indexOf('لا تراجع') !== -1 || sStr.indexOf('قفل') !== -1;
        const showMistakeFeedback = sStr.indexOf('إخفاء') === -1;
        const allowSmartReassign =
          (sStr.indexOf('تصحيح ذكي') !== -1 && sStr.indexOf('بدون تصحيح ذكي') === -1) ||
          sStr.indexOf('فك ذكي') !== -1 ||
          sStr.indexOf('تبديل الإجابة') !== -1;
        const parsedR = parseRetryLimitSettingGS(sStr);
        const durMatch = sStr.match(/(\\d+)\\s*ثوان/);
        const durationSeconds = durMatch ? parseInt(durMatch[1], 10) : 4;
        exercises.push({
          id: 'ex-' + exNum,
          exerciseNumber: exNum,
          questionText: qText,
          pairs: pairs,
          inputMode: inputMode,
          durationSeconds: durationSeconds,
          lockOnMistake: lockOnMistake,
          showMistakeFeedback: showMistakeFeedback,
          allowSmartReassign: allowSmartReassign,
          allowRetry: parsedR.allowRetry,
          maxRetries: parsedR.maxRetries
        });
      }
      exNum++;
    }
    subjects.push({
      id: 'subj-' + (subjects.length + 1),
      subjectName: subjName,
      subject: subjName,
      exercises: exercises
    });
  }
  return subjects;
}

function readAllMatchingAnswersGS(ss, filterStudent) {
  const sheet = getAnswers2SheetExact(ss);
  const lastR = sheet.getLastRow();
  const lastC = Math.max(6, sheet.getLastColumn());
  const out = [];
  if (lastR <= 1) return out;
  const rows = sheet.getRange(2, 1, lastR - 1, lastC).getValues();
  for (let r = 0; r < rows.length; r++) {
    const row = rows[r];
    const ts = String(row[0] || '').trim();
    const sId = String(row[1] || '').trim();
    const sName = String(row[2] || '').trim();
    const subj = String(row[3] || '').trim();
    const compStatus = String(row[4] || '').trim();
    if (!subj && !sId && !sName) continue;
    if (filterStudent && sId !== filterStudent) continue;
    for (let c = 5; c < row.length; c++) {
      const formula = String(row[c] || '').trim();
      if (!formula) continue;
      const exNum = c - 4; // col 6 (idx 5) => تمرين 1
      const pctMatch = formula.match(/=\\s*(\\d+(?:\\.\\d+)?)\\s*%/);
      const percentage = pctMatch ? Math.round(Number(pctMatch[1])) : 0;
      out.push({
        studentId: sId,
        studentName: sName,
        subjectName: subj,
        exerciseNumber: exNum,
        percentage: percentage,
        formulaString: formula,
        completionStatus: compStatus,
        updatedAt: ts
      });
    }
  }
  return out.reverse();
}

// =========================================================================
// Course Programs, Classrooms, Groups & Daily Schedule (exact spoke-2 schema)
// مجموعات_الجدول (6 cols) & الجدول_اليومي (14 cols)
// =========================================================================
function getScheduleGroupsSheetExact(ss) {
  let sheet = ss.getSheetByName(SCHEDULE_GROUPS_SHEET);
  if (!sheet) {
    sheet = ss.insertSheet(SCHEDULE_GROUPS_SHEET);
  }
  if (sheet.getLastRow() === 0) {
    const headers = ['ID المجموعة', 'اسم المجموعة', 'الوصف', 'الدروس المختارة JSON', 'تاريخ الإنشاء', 'ID البرنامج'];
    sheet.getRange(1, 1, 1, headers.length).setValues([headers])
      .setBackground('#0c3868').setFontColor('#ffffff').setFontWeight('bold');
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function getScheduleDaysSheetExact(ss) {
  let sheet = ss.getSheetByName(SCHEDULE_DAYS_SHEET);
  if (!sheet) {
    sheet = ss.insertSheet(SCHEDULE_DAYS_SHEET);
  }
  if (sheet.getLastRow() === 0) {
    const headers = [
      'معرف اليوم', 'التاريخ', 'نوع اليوم', 'ID المجموعة', 'عنوان مخصص', 'ملاحظات',
      'إعدادات الجدول JSON', 'ID البرنامج', 'وقت الحصة', 'المدة (دقيقة)',
      'نمط الحصة', 'رابط البث المباشر', 'مكان الفصل الحضوري', 'ID الفصل'
    ];
    sheet.getRange(1, 1, 1, headers.length).setValues([headers])
      .setBackground('#0f766e').setFontColor('#ffffff').setFontWeight('bold');
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function formatScheduleDateISO(raw, tz) {
  if (!raw) return '';
  if (Object.prototype.toString.call(raw) === '[object Date]' && !isNaN(raw.getTime())) {
    return Utilities.formatDate(raw, tz || 'Asia/Riyadh', 'yyyy-MM-dd');
  }
  const s = String(raw).trim();
  const m = s.match(/^(\\d{4})[-/](\\d{1,2})[-/](\\d{1,2})/);
  if (m) {
    return m[1] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[3]).slice(-2);
  }
  return '';
}

function parseScheduleGroupIdsGS(raw) {
  if (Array.isArray(raw)) {
    return raw.map(function (x) { return String(x || '').trim(); }).filter(Boolean);
  }
  const s = String(raw || '').trim();
  if (!s) return [];
  if (s.charAt(0) === '[') {
    try {
      const p = JSON.parse(s);
      if (Array.isArray(p)) return p.map(function (x) { return String(x || '').trim(); }).filter(Boolean);
    } catch (e) {}
  }
  return s.split(/[,|]+/).map(function (x) { return x.trim(); }).filter(Boolean);
}

function readCourseScheduleGS(ss) {
  const gSheet = getScheduleGroupsSheetExact(ss);
  const dSheet = getScheduleDaysSheetExact(ss);
  const tz = ss.getSpreadsheetTimeZone() || 'Asia/Riyadh';
  const groups = [];
  const days = [];
  let settings = { lockFutureDays: true, courseTitle: 'جدول الدورة اليومي' };
  let programs = [];
  let classrooms = [];
  let customSchedules = [];

  if (gSheet.getLastRow() > 1) {
    const gRows = gSheet.getRange(2, 1, gSheet.getLastRow() - 1, Math.max(6, gSheet.getLastColumn())).getValues();
    for (let i = 0; i < gRows.length; i++) {
      const r = gRows[i];
      const gid = String(r[0] || '').trim();
      const gname = String(r[1] || '').trim();
      if (!gid && !gname) continue;
      let lessonsArr = [];
      try { if (r[3]) lessonsArr = JSON.parse(String(r[3])); } catch (e) {}
      groups.push({
        id: gid || ('grp_' + (i + 1)),
        name: gname || ('مجموعة ' + (i + 1)),
        description: String(r[2] || '').trim(),
        lessons: Array.isArray(lessonsArr) ? lessonsArr : [],
        createdAt: String(r[4] || '').trim(),
        programId: String(r[5] || '').trim() || 'prog_default'
      });
    }
  }

  if (dSheet.getLastRow() > 1) {
    const dRows = dSheet.getRange(2, 1, dSheet.getLastRow() - 1, Math.max(14, dSheet.getLastColumn())).getValues();
    let settingsLoaded = false;
    for (let j = 0; j < dRows.length; j++) {
      const dr = dRows[j];
      if (!settingsLoaded && dr[6]) {
        try {
          const parsed = JSON.parse(String(dr[6]));
          if (parsed && typeof parsed === 'object') {
            settings = parsed;
            if (Array.isArray(parsed.programs)) programs = parsed.programs;
            if (Array.isArray(parsed.classrooms)) classrooms = parsed.classrooms;
            if (Array.isArray(parsed.customSchedules)) customSchedules = parsed.customSchedules;
            settingsLoaded = true;
          }
        } catch (se) {}
      }
      const did = String(dr[0] || '').trim();
      const dDate = formatScheduleDateISO(dr[1], tz);
      if (!dDate || did === '__SETTINGS__') continue;
      const gIds = parseScheduleGroupIdsGS(dr[3]);
      days.push({
        id: did || ('day_' + dDate),
        date: dDate,
        dayType: String(dr[2] || 'lesson').trim() || 'lesson',
        groupIds: gIds,
        groupId: gIds[0] || '',
        customTitle: String(dr[4] || '').trim(),
        notes: String(dr[5] || '').trim(),
        programId: String(dr[7] || '').trim() || 'prog_default',
        startTime: String(dr[8] || '').trim() || undefined,
        durationMinutes: (dr[9] !== '' && dr[9] !== null && !isNaN(Number(dr[9])) && Number(dr[9]) > 0) ? Number(dr[9]) : undefined,
        attendanceMode: String(dr[10] || '').trim() || undefined,
        liveUrl: String(dr[11] || '').trim() || undefined,
        classroomLocation: String(dr[12] || '').trim() || undefined,
        classroomId: String(dr[13] || '').trim() || undefined
      });
    }
  }

  return {
    groups: groups,
    days: days,
    settings: settings,
    programs: programs,
    classrooms: classrooms,
    customSchedules: customSchedules
  };
}

function writeCourseScheduleGS(ss, payload) {
  const gSheet = getScheduleGroupsSheetExact(ss);
  const dSheet = getScheduleDaysSheetExact(ss);
  const groups = Array.isArray(payload.groups) ? payload.groups : [];
  const days = Array.isArray(payload.days) ? payload.days : [];
  const programs = Array.isArray(payload.programs) ? payload.programs : [];
  const classrooms = Array.isArray(payload.classrooms) ? payload.classrooms : [];
  const customSchedules = Array.isArray(payload.customSchedules) ? payload.customSchedules : [];
  const settings = (payload.settings && typeof payload.settings === 'object') ? payload.settings : {};

  const settingsPayload = Object.assign({}, settings, {
    programs: programs,
    classrooms: classrooms,
    customSchedules: customSchedules
  });
  const settingsJson = JSON.stringify(settingsPayload);

  if (gSheet.getLastRow() > 1) {
    gSheet.getRange(2, 1, gSheet.getLastRow() - 1, Math.max(6, gSheet.getLastColumn())).clearContent();
  }
  if (groups.length > 0) {
    const gValues = groups.map(function (g, idx) {
      return [
        String(g.id || ('grp_' + (idx + 1))),
        String(g.name || ''),
        String(g.description || ''),
        JSON.stringify(Array.isArray(g.lessons) ? g.lessons : []),
        String(g.createdAt || ''),
        String(g.programId || 'prog_default')
      ];
    });
    gSheet.getRange(2, 1, gValues.length, 6).setValues(gValues);
  }

  if (dSheet.getLastRow() > 1) {
    dSheet.getRange(2, 1, dSheet.getLastRow() - 1, Math.max(14, dSheet.getLastColumn())).clearContent();
  }
  const dValues = [];
  if (days.length > 0) {
    for (let j = 0; j < days.length; j++) {
      const d = days[j];
      const gIds = parseScheduleGroupIdsGS(d.groupIds || d.groupId);
      dValues.push([
        String(d.id || ('day_' + d.date)),
        String(d.date || ''),
        String(d.dayType || 'lesson'),
        JSON.stringify(gIds),
        String(d.customTitle || ''),
        String(d.notes || ''),
        j === 0 ? settingsJson : '',
        String(d.programId || 'prog_default'),
        String(d.startTime || ''),
        d.durationMinutes ? Number(d.durationMinutes) : '',
        String(d.attendanceMode || ''),
        String(d.liveUrl || ''),
        String(d.classroomLocation || ''),
        String(d.classroomId || '')
      ]);
    }
  } else {
    dValues.push(['__SETTINGS__', '', '', '', '', '', settingsJson, '', '', '', '', '', '', '']);
  }
  dSheet.getRange(2, 1, dValues.length, 14).setValues(dValues);
}

// =========================================================================
// Telegram Notifications & Bot Linking (تيليغرام_الإعدادات & تيليغرام_الطلاب)
// =========================================================================
function readTelegramConfigGS(ss) {
  const sheet = ensureSheet(ss, TELEGRAM_CONFIG_SHEET, TELEGRAM_CONFIG_HEADERS);
  const rows = readSheetObjects(sheet);
  const map = {};
  rows.forEach(function (r) {
    if (r.key) map[String(r.key).trim()] = r.value;
  });
  return {
    enabled: map.enabled === true || String(map.enabled || '').toLowerCase() === 'true',
    botToken: String(map.botToken || '').trim(),
    botUsername: String(map.botUsername || '').trim().replace(/^@/, ''),
    adminChatId: String(map.adminChatId || '').trim(),
    webhookUrl: String(map.webhookUrl || '').trim(),
    templates: parseJsonSafe(map.templatesJson, {})
  };
}

function writeTelegramConfigGS(ss, cfg) {
  const sheet = ensureSheet(ss, TELEGRAM_CONFIG_SHEET, TELEGRAM_CONFIG_HEADERS);
  const now = new Date().toISOString();
  const entries = [
    ['enabled', cfg.enabled ? 'true' : 'false', now],
    ['botToken', String(cfg.botToken || '').trim(), now],
    ['botUsername', String(cfg.botUsername || '').trim().replace(/^@/, ''), now],
    ['adminChatId', String(cfg.adminChatId || '').trim(), now],
    ['webhookUrl', String(cfg.webhookUrl || '').trim(), now],
    ['templatesJson', JSON.stringify(cfg.templates || {}), now]
  ];
  if (sheet.getLastRow() > 1) {
    sheet.getRange(2, 1, sheet.getLastRow() - 1, 3).clearContent();
  }
  sheet.getRange(2, 1, entries.length, 3).setValues(entries);
  return readTelegramConfigGS(ss);
}

function readTelegramUsersGS(ss) {
  const sheet = ensureSheet(ss, TELEGRAM_USERS_SHEET, TELEGRAM_USERS_HEADERS);
  return readSheetObjects(sheet).map(function (r) {
    const enabledRaw = r.enabled;
    const isEnabled = enabledRaw === undefined || enabledRaw === '' ? true : (enabledRaw === true || String(enabledRaw).toLowerCase() !== 'false');
    return {
      studentId: String(r.studentId || '').trim(),
      studentName: String(r.studentName || '').trim(),
      chatId: String(r.chatId || '').trim(),
      telegramUsername: String(r.telegramUsername || '').trim(),
      enabled: isEnabled,
      linkedAt: String(r.linkedAt || '').trim(),
      updatedAt: String(r.updatedAt || '').trim()
    };
  }).filter(function (u) { return u.studentId && u.chatId; });
}

function sendTelegramApiMessageGS(botToken, chatId, htmlText) {
  if (!botToken || !chatId || !htmlText) return { ok: false };
  try {
    const resp = UrlFetchApp.fetch('https://api.telegram.org/bot' + encodeURIComponent(botToken) + '/sendMessage', {
      method: 'post',
      contentType: 'application/json',
      payload: JSON.stringify({
        chat_id: String(chatId),
        text: String(htmlText),
        parse_mode: 'HTML',
        disable_web_page_preview: true
      }),
      muteHttpExceptions: true
    });
    const parsed = parseJsonSafe(resp.getContentText(), {});
    return { ok: Boolean(parsed && parsed.ok), description: parsed && parsed.description };
  } catch (err) {
    return { ok: false, description: String(err) };
  }
}

function renderTelegramTemplateGS(cfg, key, fallbackText, vars) {
  const entry = cfg && cfg.templates && cfg.templates[key];
  if (entry && entry.enabled === false) return null;
  let txt = (entry && entry.text) ? String(entry.text) : fallbackText;
  Object.keys(vars || {}).forEach(function (k) {
    txt = txt.replace(new RegExp('\\\\{' + k + '\\\\}', 'g'), String(vars[k] || ''));
  });
  return txt;
}

function handleTelegramWebhookUpdateGS(ss, update) {
  const cfg = readTelegramConfigGS(ss);
  if (!cfg.enabled || !cfg.botToken) return jsonResponse({ ok: true });
  const msg = update.message || update.edited_message;
  if (!msg || !msg.chat || !msg.chat.id) return jsonResponse({ ok: true });
  const chatId = String(msg.chat.id);
  const rawText = String(msg.text || '').trim();
  const tgUsername = msg.from && msg.from.username ? ('@' + String(msg.from.username)) : '';

  let candidateId = '';
  if (rawText.toLowerCase().indexOf('/start') === 0) {
    candidateId = rawText.replace(/^\\/start\\s*/i, '').trim();
    if (!candidateId) {
      sendTelegramApiMessageGS(cfg.botToken, chatId, 'مرحباً بك! أرسل رقم المشترك (<b>ID</b>) الخاص بك لربط حسابك وتلقي إشعارات الدروس وتصحيح الواجبات.');
      return jsonResponse({ ok: true });
    }
  } else {
    candidateId = rawText;
  }

  // Normalize Arabic-Indic digits if user typed them
  const normId = candidateId
    .replace(/[٠-٩]/g, function (d) { return String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)); })
    .replace(/[۰-۹]/g, function (d) { return String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)); })
    .trim();

  const regs = readAllRegistrants(ss);
  const found = regs.find(function (r) {
    const rid = String(r.id || '').trim()
      .replace(/[٠-٩]/g, function (d) { return String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)); })
      .replace(/[۰-۹]/g, function (d) { return String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)); });
    return rid && normId && rid.toLowerCase() === normId.toLowerCase();
  });

  if (!found) {
    const notFoundText = renderTelegramTemplateGS(
      cfg,
      'student_id_not_found',
      'لم يتم العثور على رقم المشترك (<code>{studentId}</code>). يرجى إرسال رقم الـ ID الصحيح للربط.',
      { studentId: normId || candidateId }
    );
    if (notFoundText) sendTelegramApiMessageGS(cfg.botToken, chatId, notFoundText);
    return jsonResponse({ ok: true });
  }

  if (found.status === 'موقوف' || found.status === 'معطّل' || found.status.toLowerCase() === 'disabled') {
    const disText = renderTelegramTemplateGS(
      cfg,
      'student_disabled',
      'عذراً {studentName}، هذا الحساب معطّل حالياً. يرجى التواصل مع الإدارة.',
      { studentName: found.name }
    );
    if (disText) sendTelegramApiMessageGS(cfg.botToken, chatId, disText);
    return jsonResponse({ ok: true });
  }

  const uSheet = ensureSheet(ss, TELEGRAM_USERS_SHEET, TELEGRAM_USERS_HEADERS);
  const now = new Date().toISOString();
  upsertRowByKeys(
    uSheet,
    TELEGRAM_USERS_HEADERS,
    [{ header: 'studentId', value: found.id }],
    {
      studentId: found.id,
      studentName: found.name,
      chatId: chatId,
      telegramUsername: tgUsername,
      enabled: 'true',
      linkedAt: now,
      updatedAt: now
    }
  );

  // Fill TelegramDirectUrl in ID registrants if botUsername is known and column is empty
  if (cfg.botUsername && !found.telegramDirectUrl) {
    try {
      const regSheet = ensureSheet(ss, REGISTRANTS_SHEET, REGISTRANTS_HEADERS);
      const regHeaders = regSheet.getRange(1, 1, 1, Math.max(1, regSheet.getLastColumn())).getValues()[0].map(String);
      const idCol = regHeaders.indexOf('ID');
      const tgCol = regHeaders.indexOf('TelegramDirectUrl');
      if (idCol >= 0 && tgCol >= 0) {
        const vals = regSheet.getDataRange().getValues();
        for (let i = 1; i < vals.length; i++) {
          if (String(vals[i][idCol]).trim() === found.id) {
            regSheet.getRange(i + 1, tgCol + 1).setValue('https://t.me/' + cfg.botUsername + '?start=' + encodeURIComponent(found.id));
            break;
          }
        }
      }
    } catch (_err) {
      // non-fatal
    }
  }

  const welcomeText = renderTelegramTemplateGS(
    cfg,
    'student_welcome',
    'مرحباً بك يا <b>{studentName}</b>!\\nتم ربط حسابك بنجاح لتلقي إشعارات الدروس وتصحيحات المعلم.\\nرقم المشترك: <code>{studentId}</code>',
    { studentName: found.name, studentId: found.id }
  );
  if (welcomeText) sendTelegramApiMessageGS(cfg.botToken, chatId, welcomeText);
  return jsonResponse({ ok: true });
}

const BOOKS_HEADERS = [
  'id',
  'title',
  'subtitle',
  'author',
  'coverUrl',
  'pdfUrl',
  'direction',
  'published',
  'programId',
  'updatedAt'
];

const HOTSPOTS_BASE_HEADERS = ['bookId', 'pageNumber', 'updatedAt'];

// 16 exact columns matching ID registrants schema
const REGISTRANTS_HEADERS = [
  'ID',
  'Name',
  'Status',
  'MaxDevices',
  'DevicesJSON',
  'RequireLocation',
  'DirectLoginUrl',
  'QRImage',
  'ProgramId',
  'TelegramDirectUrl',
  'TelegramQRImage',
  'ClassroomId',
  'PhotoUrl',
  'HandwrittenNameUrl',
  'Email',
  'PreferredLang'
];

const VIDEO_QUESTIONS_HEADERS = [
  'id',
  'topic',
  'title',
  'instruction',
  'videoUrl',
  'explainSound',
  'image',
  'showResult',
  'allowRecording',
  'maxRecordingTime',
  'audioHomeworkMode',
  'audioHomeworkPrompt',
  'audioHomeworkTarget',
  'allowUpload',
  'uploadTitle',
  'retryCount',
  'startDate',
  'endDate',
  'expireAfterDays',
  'questionsJson',
  'audioQuestionsJson',
  'updatedAt'
];

const VIDEO_ANSWERS_HEADERS = [
  'studentId',
  'studentName',
  'lessonId',
  'topic',
  'title',
  'completed',
  'videoScore',
  'explainAudioScore',
  'answeredQuestionsJson',
  'retryResetCount',
  'imageLink',
  'recordingLink',
  'updatedAt'
];

const VIDEO_CORRECTIONS_HEADERS = [
  'lessonTitle',
  'studentName',
  'studentId',
  'imageStatus',
  'imageScore',
  'correctedImage',
  'additionalImagesJson',
  'imageDate',
  'imageNotes',
  'audioStatus',
  'audioScore',
  'teacherAudiosJson',
  'teacherVideosJson',
  'audioDate',
  'audioNotes',
  'updatedAt'
];

function authorizeDrive() {
  const probeFolder = DriveApp.createFolder('__flipbook_auth_probe_' + Date.now());
  probeFolder.setTrashed(true);
  const root = DriveApp.getRootFolder();
  Logger.log('Drive WRITE authorized successfully: ' + root.getName());
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  Logger.log('Sheet authorized successfully: ' + ss.getName());
}

function extractDriveFolderId(input) {
  const raw = String(input || '').trim();
  if (!raw) return '';
  const m = raw.match(/\\/folders\\/([a-zA-Z0-9_-]+)/);
  if (m && m[1]) return m[1];
  const m2 = raw.match(/[?&]id=([a-zA-Z0-9_-]+)/);
  if (m2 && m2[1]) return m2[1];
  if (/^[a-zA-Z0-9_-]{15,}$/.test(raw)) return raw;
  return '';
}

function jsonResponse(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function ensureSheet(ss, name, headers) {
  let sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
  }
  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet.setFrozenRows(1);
  } else {
    const lastCol = Math.max(1, sheet.getLastColumn());
    const existing = sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(String);
    const missing = headers.filter(function (h) { return existing.indexOf(h) === -1; });
    if (missing.length > 0 && name !== HOTSPOTS_SHEET) {
      sheet.getRange(1, existing.length + 1, 1, missing.length).setValues([missing]);
    }
  }
  return sheet;
}

function readSheetObjects(sheet) {
  if (!sheet || sheet.getLastRow() <= 1) return [];
  const data = sheet.getDataRange().getValues();
  const headers = data[0].map(String);
  const rows = [];
  for (let i = 1; i < data.length; i++) {
    const row = data[i];
    if (!row[0] && !row[1]) continue;
    const item = {};
    for (let c = 0; c < headers.length; c++) {
      item[headers[c]] = row[c];
    }
    rows.push(item);
  }
  return rows;
}

function parseJsonSafe(str, fallback) {
  if (!str) return fallback;
  if (typeof str === 'object') return str;
  try {
    return JSON.parse(String(str));
  } catch (err) {
    return fallback;
  }
}

function isLegacyVerticalHotspotsSheet(sheet) {
  if (!sheet || sheet.getLastRow() === 0) return false;
  const h0 = String(sheet.getRange(1, 1).getValue() || '').trim();
  const h1 = String(sheet.getRange(1, 2).getValue() || '').trim();
  return h0 === 'id' && h1 === 'bookId';
}

function parseAllHotspotsMap(sheet) {
  const byBook = {};
  if (!sheet || sheet.getLastRow() <= 1) return byBook;
  const data = sheet.getDataRange().getValues();
  const headers = data[0].map(String);
  const legacy = headers[0] === 'id' && headers[1] === 'bookId';

  for (let r = 1; r < data.length; r++) {
    const row = data[r];
    if (legacy) {
      const bId = String(row[1] || '').trim();
      if (!bId) continue;
      const item = {};
      for (let c = 0; c < headers.length; c++) item[headers[c]] = row[c];
      const spot = {
        id: String(item.id || ('hs-' + r)),
        pageNumber: Number(item.pageNumber) || 1,
        x: Number(item.x) || 0,
        y: Number(item.y) || 0,
        width: Number(item.width) || 10,
        height: Number(item.height) || 10,
        title: String(item.title || ''),
        badgeLabel: String(item.badgeLabel || ''),
        kind: String(item.kind || 'rich'),
        indicatorStyle: String(item.indicatorStyle || 'badge'),
        description: String(item.description || ''),
        images: parseJsonSafe(item.imagesJson, []),
        videoUrl: String(item.videoUrl || ''),
        audioUrl: String(item.audioUrl || ''),
        model3dUrl: String(item.model3dUrl || '')
      };
      const ex = parseJsonSafe(item.exerciseJson, null);
      if (ex) spot.exercise = ex;
      if (!byBook[bId]) byBook[bId] = [];
      byBook[bId].push(spot);
    } else {
      const bId = String(row[0] || '').trim();
      if (!bId) continue;
      const pageNum = Number(row[1]) || 1;
      if (!byBook[bId]) byBook[bId] = [];
      for (let c = 3; c < row.length; c++) {
        const cellVal = row[c];
        if (!cellVal) continue;
        const parsed = parseJsonSafe(cellVal, null);
        if (parsed && typeof parsed === 'object') {
          parsed.pageNumber = Number(parsed.pageNumber) || pageNum;
          byBook[bId].push(parsed);
        }
      }
    }
  }
  return byBook;
}

function writeAllHorizontalHotspots(sheet, byBook) {
  const rows = [];
  let maxSpotsInPage = 1;
  const now = new Date().toISOString();

  Object.keys(byBook).forEach(function (bId) {
    const spots = byBook[bId] || [];
    const byPage = {};
    spots.forEach(function (s) {
      const p = Number(s.pageNumber) || 1;
      if (!byPage[p]) byPage[p] = [];
      byPage[p].push(s);
    });
    const pageNums = Object.keys(byPage).map(Number).sort(function (a, b) { return a - b; });
    pageNums.forEach(function (p) {
      const pageSpots = byPage[p];
      if (pageSpots.length > maxSpotsInPage) maxSpotsInPage = pageSpots.length;
      rows.push({ bookId: bId, pageNumber: p, updatedAt: now, spots: pageSpots });
    });
  });

  const headers = HOTSPOTS_BASE_HEADERS.slice();
  for (let i = 1; i <= maxSpotsInPage; i++) {
    headers.push('hotspot_' + i);
  }

  sheet.clearContents();
  sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
  sheet.setFrozenRows(1);

  if (rows.length > 0) {
    const grid = rows.map(function (entry) {
      const line = [entry.bookId, entry.pageNumber, entry.updatedAt];
      for (let i = 0; i < maxSpotsInPage; i++) {
        line.push(entry.spots[i] ? JSON.stringify(entry.spots[i]) : '');
      }
      return line;
    });
    sheet.getRange(2, 1, grid.length, headers.length).setValues(grid);
  }
}

function readSettingsObject(ss) {
  const sheet = ensureSheet(ss, SETTINGS_SHEET, SETTINGS_HEADERS);
  const rows = readSheetObjects(sheet);
  const map = {};
  rows.forEach(function (r) {
    if (r.key) map[String(r.key)] = r.value;
  });
  return {
    siteTitle: String(map.siteTitle || 'الكتاب التفاعلي'),
    logoUrl: String(map.logoUrl || ''),
    driveFolderId: String(map.driveFolderId || ''),
    defaultShowHotspots:
      map.defaultShowHotspots === undefined
        ? true
        : map.defaultShowHotspots === true || String(map.defaultShowHotspots).toLowerCase() === 'true',
    defaultDirection: String(map.defaultDirection || 'rtl') === 'ltr' ? 'ltr' : 'rtl',
    socialLinks: parseJsonSafe(map.socialLinksJson, []),
    updatedAt: String(map.updatedAt || '')
  };
}

function readAllRegistrants(ss) {
  const sheet = ensureSheet(ss, REGISTRANTS_SHEET, REGISTRANTS_HEADERS);
  return readSheetObjects(sheet).map(function (r) {
    return {
      id: String(r.ID || '').trim(),
      name: String(r.Name || '').trim(),
      status: String(r.Status || 'مفعّل').trim(),
      maxDevices: Number(r.MaxDevices) || 1,
      devicesJson: String(r.DevicesJSON || '[]'),
      requireLocation: r.RequireLocation === true || String(r.RequireLocation).toLowerCase() === 'true',
      directLoginUrl: String(r.DirectLoginUrl || ''),
      qrImage: String(r.QRImage || ''),
      programId: String(r.ProgramId || '').trim(),
      telegramDirectUrl: String(r.TelegramDirectUrl || ''),
      telegramQrImage: String(r.TelegramQRImage || ''),
      classroomId: String(r.ClassroomId || '').trim(),
      photoUrl: String(r.PhotoUrl || ''),
      handwrittenNameUrl: String(r.HandwrittenNameUrl || ''),
      email: String(r.Email || ''),
      preferredLang: String(r.PreferredLang || 'ar').trim() || 'ar'
    };
  }).filter(function (r) { return r.id && r.name && r.id !== 'ID'; });
}

function readAllVideoLessons(ss) {
  const sheet = ensureSheet(ss, VIDEO_QUESTIONS_SHEET, VIDEO_QUESTIONS_HEADERS);
  return readSheetObjects(sheet).map(function (r) {
    return {
      id: String(r.id || '').trim(),
      topic: String(r.topic || ''),
      title: String(r.title || ''),
      instruction: String(r.instruction || ''),
      videoUrl: String(r.videoUrl || ''),
      explainSound: String(r.explainSound || ''),
      image: String(r.image || ''),
      showResult: String(r.showResult || 'نعم') === 'لا' ? 'لا' : 'نعم',
      allowRecording: String(r.allowRecording || 'نعم') === 'لا' ? 'لا' : 'نعم',
      maxRecordingTime: Number(r.maxRecordingTime) || 60,
      audioHomeworkMode: String(r.audioHomeworkMode || 'free') === 'verify' ? 'verify' : 'free',
      audioHomeworkPrompt: String(r.audioHomeworkPrompt || ''),
      audioHomeworkTarget: String(r.audioHomeworkTarget || ''),
      allowUpload: String(r.allowUpload || 'نعم') === 'لا' ? 'لا' : 'نعم',
      uploadTitle: String(r.uploadTitle || ''),
      retryCount: r.retryCount === '' || r.retryCount === undefined ? 2 : Number(r.retryCount),
      startDate: String(r.startDate || ''),
      endDate: String(r.endDate || ''),
      expireAfterDays: r.expireAfterDays === undefined ? '' : r.expireAfterDays,
      questions: parseJsonSafe(r.questionsJson, []),
      audioQuestions: parseJsonSafe(r.audioQuestionsJson, []),
      updatedAt: String(r.updatedAt || '')
    };
  }).filter(function (l) { return l.id; });
}

function readAllVideoAnswers(ss) {
  const sheet = ensureSheet(ss, VIDEO_ANSWERS_SHEET, VIDEO_ANSWERS_HEADERS);
  return readSheetObjects(sheet).map(function (r) {
    return {
      studentId: String(r.studentId || '').trim(),
      studentName: String(r.studentName || '').trim(),
      lessonId: String(r.lessonId || '').trim(),
      topic: String(r.topic || ''),
      title: String(r.title || ''),
      completed: String(r.completed || ''),
      videoScore: Number(r.videoScore) || 0,
      explainAudioScore: Number(r.explainAudioScore) || 0,
      answeredQuestions: parseJsonSafe(r.answeredQuestionsJson, {}),
      retryResetCount: r.retryResetCount === '' || r.retryResetCount === undefined ? undefined : Number(r.retryResetCount),
      imageLink: String(r.imageLink || ''),
      recordingLink: String(r.recordingLink || ''),
      updatedAt: String(r.updatedAt || '')
    };
  }).filter(function (a) { return a.studentId && a.lessonId; });
}

function readAllVideoCorrections(ss) {
  const sheet = ensureSheet(ss, VIDEO_CORRECTIONS_SHEET, VIDEO_CORRECTIONS_HEADERS);
  return readSheetObjects(sheet).map(function (r) {
    return {
      lessonTitle: String(r.lessonTitle || '').trim(),
      studentName: String(r.studentName || '').trim(),
      studentId: String(r.studentId || '').trim(),
      imageStatus: String(r.imageStatus || ''),
      imageScore: String(r.imageScore || ''),
      correctedImage: String(r.correctedImage || ''),
      additionalImages: parseJsonSafe(r.additionalImagesJson, []),
      imageDate: String(r.imageDate || ''),
      imageNotes: String(r.imageNotes || ''),
      audioStatus: String(r.audioStatus || ''),
      audioScore: String(r.audioScore || ''),
      teacherAudios: parseJsonSafe(r.teacherAudiosJson, []),
      teacherVideos: parseJsonSafe(r.teacherVideosJson, []),
      audioDate: String(r.audioDate || ''),
      audioNotes: String(r.audioNotes || ''),
      updatedAt: String(r.updatedAt || '')
    };
  }).filter(function (c) { return c.studentId && c.lessonTitle; });
}

function upsertRowByKeys(sheet, headers, keyPairs, valueByHeader) {
  const rowValues = headers.map(function (h) {
    return valueByHeader[h] !== undefined ? valueByHeader[h] : '';
  });
  const data = sheet.getDataRange().getValues();
  const keyIndices = keyPairs.map(function (kp) {
    return { col: headers.indexOf(kp.header), val: String(kp.value || '').trim() };
  });
  let targetRow = -1;
  for (let i = 1; i < data.length; i++) {
    let allMatch = true;
    for (let k = 0; k < keyIndices.length; k++) {
      const idx = keyIndices[k].col;
      if (idx < 0 || String(data[i][idx] || '').trim() !== keyIndices[k].val) {
        allMatch = false;
        break;
      }
    }
    if (allMatch) {
      targetRow = i + 1;
      break;
    }
  }
  if (targetRow > 0) {
    sheet.getRange(targetRow, 1, 1, headers.length).setValues([rowValues]);
  } else {
    sheet.appendRow(rowValues);
  }
}

function resolveUploadFolder(body, ss) {
  const settings = readSettingsObject(ss);
  const rawFolderId = extractDriveFolderId(body.folderId || settings.driveFolderId || '');
  if (rawFolderId) {
    try {
      return DriveApp.getFolderById(rawFolderId);
    } catch (err) {
      throw new Error('تعذر الوصول لمجلد Drive بالمعرّف المحدد (' + rawFolderId + '). تأكد من صحة المعرّف ومن صلاحية authorizeDrive.');
    }
  }
  const folderName = String(body.folderName || 'Flipbook_Media');
  const folders = DriveApp.getFoldersByName(folderName);
  return folders.hasNext() ? folders.next() : DriveApp.createFolder(folderName);
}

function doGet(e) {
  try {
    const params = (e && e.parameter) ? e.parameter : {};
    const action = params.action || 'getBooks';
    const ss = SpreadsheetApp.getActiveSpreadsheet();

    if (action === 'ping') {
      const booksSheet = ss.getSheetByName(BOOKS_SHEET);
      const hotspotsSheet = ss.getSheetByName(HOTSPOTS_SHEET);
      return jsonResponse({
        success: true,
        supportsUpload: true,
        supportsIndependentVideo: true,
        supportsRegistrants: true,
        message: 'Connected to Standalone Interactive Flipbook Sheet',
        hasBooksSheet: Boolean(booksSheet),
        hasHotspotsSheet: Boolean(hotspotsSheet),
        hasRegistrantsSheet: Boolean(ss.getSheetByName(REGISTRANTS_SHEET)),
        hasVideoSheets: Boolean(ss.getSheetByName(VIDEO_QUESTIONS_SHEET)),
        hasMatchingSheets: Boolean(ss.getSheetByName(MATCHING_SHEET)),
        hasScheduleSheets: Boolean(ss.getSheetByName(SCHEDULE_GROUPS_SHEET) && ss.getSheetByName(SCHEDULE_DAYS_SHEET)),
        booksCount: booksSheet ? Math.max(0, booksSheet.getLastRow() - 1) : 0
      });
    }

    if (action === 'getSettings') {
      return jsonResponse({ success: true, settings: readSettingsObject(ss) });
    }

    if (action === 'getBooks') {
      const booksSheet = ensureSheet(ss, BOOKS_SHEET, BOOKS_HEADERS);
      const rawBooks = readSheetObjects(booksSheet);
      const books = rawBooks.map(function (b) {
        return {
          id: String(b.id || ''),
          title: String(b.title || ''),
          subtitle: String(b.subtitle || ''),
          author: String(b.author || ''),
          coverUrl: String(b.coverUrl || ''),
          pdfUrl: String(b.pdfUrl || ''),
          direction: String(b.direction || 'rtl') === 'ltr' ? 'ltr' : 'rtl',
          published: b.published === true || String(b.published).toLowerCase() === 'true',
          programId: String(b.programId || ''),
          updatedAt: String(b.updatedAt || '')
        };
      });
      return jsonResponse({ success: true, books: books, settings: readSettingsObject(ss) });
    }

    if (action === 'getBook') {
      const bookId = String(params.bookId || '').trim();
      if (!bookId) return jsonResponse({ success: false, error: 'Missing bookId' });

      const booksSheet = ensureSheet(ss, BOOKS_SHEET, BOOKS_HEADERS);
      const hotspotsSheet = ensureSheet(ss, HOTSPOTS_SHEET, HOTSPOTS_BASE_HEADERS.concat(['hotspot_1']));

      const allBooks = readSheetObjects(booksSheet);
      const found = allBooks.find(function (b) { return String(b.id) === bookId; });
      if (!found) {
        return jsonResponse({ success: false, error: 'الكتاب غير موجود في Google Sheets' });
      }

      const hotspotsMap = parseAllHotspotsMap(hotspotsSheet);
      const hotspots = hotspotsMap[bookId] || [];

      return jsonResponse({
        success: true,
        settings: readSettingsObject(ss),
        book: {
          id: String(found.id),
          title: String(found.title || ''),
          subtitle: String(found.subtitle || ''),
          author: String(found.author || ''),
          coverUrl: String(found.coverUrl || ''),
          pdfUrl: String(found.pdfUrl || ''),
          direction: String(found.direction || 'rtl') === 'ltr' ? 'ltr' : 'rtl',
          published: found.published === true || String(found.published).toLowerCase() === 'true',
          programId: String(found.programId || ''),
          updatedAt: String(found.updatedAt || ''),
          hotspots: hotspots
        }
      });
    }

    if (action === 'getVideoLessons') {
      return jsonResponse({ success: true, lessons: readAllVideoLessons(ss) });
    }

    // ---- AI Usage Monitor stored in Settings dedicated columns D:G ----
    if (action === 'getAiUsageMonitor') {
      const sheet = ensureSheet(ss, SETTINGS_SHEET, SETTINGS_HEADERS);
      sheet.getRange(1, 4, 1, 4).setValues([SETTINGS_AI_HEADERS]);
      const vals = sheet.getRange(2, 4, 1, 4).getValues()[0];
      return jsonResponse({
        success: true,
        location: 'Settings (D:G)',
        dateKey: String(vals[0] || ''),
        config: parseJsonSafe(vals[1], null),
        daily: parseJsonSafe(vals[2], null),
        syncedAt: String(vals[3] || '')
      });
    }

    // ---- Word Matching exercises from ورقة "وصل" (exact spoke-2 horizontal format) ----
    if (action === 'getMatchingExercises' || action === 'get_matching') {
      return jsonResponse({ success: true, subjects: readAllMatchingSubjectsGS(ss) });
    }

    // ---- Course Programs, Classrooms, Groups & Daily Schedule ----
    if (action === 'getCourseSchedule' || action === 'get_course_schedule') {
      const sched = readCourseScheduleGS(ss);
      return jsonResponse(Object.assign({ success: true }, sched));
    }

    // ---- Telegram Config & Linked Users ----
    if (action === 'getTelegramConfig') {
      return jsonResponse({ success: true, config: readTelegramConfigGS(ss) });
    }
    if (action === 'getTelegramUsers') {
      return jsonResponse({ success: true, users: readTelegramUsersGS(ss) });
    }

    // ---- Dictation & Reordering (كلمات) ----
    if (action === 'getDictationExercises') {
      return jsonResponse({ success: true, subjects: readAllDictationSubjectsGS(ss) });
    }

    // ---- Pronunciation & Vocabulary (المفردات) ----
    if (action === 'getPronunciationCards') {
      return jsonResponse({ success: true, subjects: readAllPronunciationSubjectsGS(ss) });
    }

    return jsonResponse({ success: false, error: 'Unknown action: ' + action });
  } catch (err) {
    return jsonResponse({ success: false, error: String(err) });
  }
}

function doPost(e) {
  try {
    const body = JSON.parse((e && e.postData && e.postData.contents) ? e.postData.contents : '{}');
    const ss = SpreadsheetApp.getActiveSpreadsheet();

    // Direct Telegram Bot Webhook updates do not carry ADMIN_SECRET
    if (body && body.update_id && (body.message || body.edited_message)) {
      return handleTelegramWebhookUpdateGS(ss, body);
    }

    if (ADMIN_SECRET && String(body.secret || '') !== ADMIN_SECRET) {
      return jsonResponse({ success: false, error: 'كلمة سر المزامنة غير مطابقة (SHEETS_ADMIN_SECRET)' });
    }

    const action = String(body.action || '');

    if (action === 'initSheets') {
      ensureSheet(ss, BOOKS_SHEET, BOOKS_HEADERS);
      const hsSheet = ensureSheet(ss, HOTSPOTS_SHEET, HOTSPOTS_BASE_HEADERS.concat(['hotspot_1']));
      if (isLegacyVerticalHotspotsSheet(hsSheet)) {
        const migrated = parseAllHotspotsMap(hsSheet);
        writeAllHorizontalHotspots(hsSheet, migrated);
      }
      const sSheet = ensureSheet(ss, SETTINGS_SHEET, SETTINGS_HEADERS);
      sSheet.getRange(1, 4, 1, 4).setValues([SETTINGS_AI_HEADERS]);
      ensureSheet(ss, REGISTRANTS_SHEET, REGISTRANTS_HEADERS);
      ensureSheet(ss, VIDEO_QUESTIONS_SHEET, VIDEO_QUESTIONS_HEADERS);
      ensureSheet(ss, VIDEO_ANSWERS_SHEET, VIDEO_ANSWERS_HEADERS);
      ensureSheet(ss, VIDEO_CORRECTIONS_SHEET, VIDEO_CORRECTIONS_HEADERS);
      getMatchingSheetExact(ss);
      getAnswers2SheetExact(ss);
      getScheduleGroupsSheetExact(ss);
      getScheduleDaysSheetExact(ss);
      ensureSheet(ss, TELEGRAM_CONFIG_SHEET, TELEGRAM_CONFIG_HEADERS);
      ensureSheet(ss, TELEGRAM_USERS_SHEET, TELEGRAM_USERS_HEADERS);
      ensureSheet(ss, DICTATION_SHEET, DICTATION_HEADERS);
      ensureSheet(ss, DICTATION_ANSWERS_SHEET, DICTATION_ANSWERS_HEADERS);
      ensureSheet(ss, PRONUNCIATION_SHEET, PRONUNCIATION_HEADERS);
      ensureSheet(ss, PRONUNCIATION_ANSWERS_SHEET, PRONUNCIATION_ANSWERS_HEADERS);
      return jsonResponse({
        success: true,
        message: 'تم تجهيز كل الأوراق بنجاح (بما فيها تيليغرام وكلمات وanswers 3 والمفردات وanswers 1)'
      });
    }

    if (action === 'saveSettings') {
      const settings = body.settings || {};
      const sheet = ensureSheet(ss, SETTINGS_SHEET, SETTINGS_HEADERS);
      const now = new Date().toISOString();
      const entries = [
        ['siteTitle', String(settings.siteTitle || 'الكتاب التفاعلي'), now],
        ['logoUrl', String(settings.logoUrl || ''), now],
        ['driveFolderId', extractDriveFolderId(settings.driveFolderId || ''), now],
        ['defaultShowHotspots', settings.defaultShowHotspots !== false ? 'true' : 'false', now],
        ['defaultDirection', String(settings.defaultDirection || 'rtl') === 'ltr' ? 'ltr' : 'rtl', now],
        ['socialLinksJson', JSON.stringify(Array.isArray(settings.socialLinks) ? settings.socialLinks : []), now],
        ['updatedAt', now, now]
      ];
      // Update columns A:C ONLY so AI Usage Monitor in columns D:G is never wiped!
      const clearRows = Math.max(sheet.getLastRow(), entries.length + 1) - 1;
      if (clearRows > 0) {
        sheet.getRange(2, 1, clearRows, 3).clearContent();
      }
      sheet.getRange(2, 1, entries.length, 3).setValues(entries);
      return jsonResponse({ success: true, settings: readSettingsObject(ss) });
    }

    // ---- AI Usage Monitor write to Settings columns D:G ----
    if (action === 'saveAiUsageMonitor') {
      const sheet = ensureSheet(ss, SETTINGS_SHEET, SETTINGS_HEADERS);
      sheet.getRange(1, 4, 1, 4).setValues([SETTINGS_AI_HEADERS]);
      const now = String(body.syncedAt || new Date().toISOString());
      sheet.getRange(2, 4, 1, 4).setValues([[
        String(body.dateKey || ''),
        JSON.stringify(body.config || {}),
        JSON.stringify(body.daily || {}),
        now
      ]]);
      return jsonResponse({ success: true, location: 'Settings (D:G)', syncedAt: now });
    }

    if (action === 'saveBook') {
      const book = body.book || {};
      const id = String(book.id || '').trim();
      if (!id) return jsonResponse({ success: false, error: 'معرّف الكتاب مطلوب' });

      const sheet = ensureSheet(ss, BOOKS_SHEET, BOOKS_HEADERS);
      const headers = sheet.getRange(1, 1, 1, Math.max(1, sheet.getLastColumn())).getValues()[0].map(String);
      const now = new Date().toISOString();
      upsertRowByKeys(
        sheet,
        headers,
        [{ header: 'id', value: id }],
        {
          id: id,
          title: String(book.title || ''),
          subtitle: String(book.subtitle || ''),
          author: String(book.author || ''),
          coverUrl: String(book.coverUrl || ''),
          pdfUrl: String(book.pdfUrl || ''),
          direction: String(book.direction || 'rtl') === 'ltr' ? 'ltr' : 'rtl',
          published: Boolean(book.published),
          programId: String(book.programId || '').trim(),
          updatedAt: now
        }
      );
      return jsonResponse({ success: true, id: id });
    }

    if (action === 'deleteBook') {
      const bookId = String(body.bookId || '').trim();
      if (!bookId) return jsonResponse({ success: false, error: 'معرّف الكتاب مطلوب' });

      const booksSheet = ensureSheet(ss, BOOKS_SHEET, BOOKS_HEADERS);
      const bData = booksSheet.getDataRange().getValues();
      for (let i = bData.length - 1; i >= 1; i--) {
        if (String(bData[i][0]) === bookId) booksSheet.deleteRow(i + 1);
      }
      const hotspotsSheet = ensureSheet(ss, HOTSPOTS_SHEET, HOTSPOTS_BASE_HEADERS.concat(['hotspot_1']));
      const allMap = parseAllHotspotsMap(hotspotsSheet);
      delete allMap[bookId];
      writeAllHorizontalHotspots(hotspotsSheet, allMap);
      return jsonResponse({ success: true });
    }

    if (action === 'saveHotspots') {
      const bookId = String(body.bookId || '').trim();
      const hotspots = Array.isArray(body.hotspots) ? body.hotspots : [];
      if (!bookId) return jsonResponse({ success: false, error: 'معرّف الكتاب مطلوب' });

      const sheet = ensureSheet(ss, HOTSPOTS_SHEET, HOTSPOTS_BASE_HEADERS.concat(['hotspot_1']));
      const allMap = parseAllHotspotsMap(sheet);
      allMap[bookId] = hotspots;
      writeAllHorizontalHotspots(sheet, allMap);
      return jsonResponse({ success: true, savedCount: hotspots.length });
    }

    // ---- ID registrants (16 columns) ----
    if (action === 'getRegistrants') {
      return jsonResponse({ success: true, registrants: readAllRegistrants(ss) });
    }

    if (action === 'saveRegistrant') {
      const r = body.registrant || {};
      const id = String(r.id || '').trim();
      const name = String(r.name || '').trim();
      if (!id || !name) {
        return jsonResponse({ success: false, error: 'رقم المشترك والاسم مطلوبان' });
      }
      const sheet = ensureSheet(ss, REGISTRANTS_SHEET, REGISTRANTS_HEADERS);
      const headers = sheet.getRange(1, 1, 1, Math.max(1, sheet.getLastColumn())).getValues()[0].map(String);
      upsertRowByKeys(
        sheet,
        headers,
        [{ header: 'ID', value: id }],
        {
          ID: id,
          Name: name,
          Status: String(r.status || 'مفعّل').trim(),
          MaxDevices: Math.max(1, Number(r.maxDevices) || 1),
          DevicesJSON: String(r.devicesJson || '[]'),
          RequireLocation: Boolean(r.requireLocation),
          DirectLoginUrl: String(r.directLoginUrl || ''),
          QRImage: String(r.qrImage || ''),
          ProgramId: String(r.programId || '').trim(),
          TelegramDirectUrl: String(r.telegramDirectUrl || ''),
          TelegramQRImage: String(r.telegramQrImage || ''),
          ClassroomId: String(r.classroomId || '').trim(),
          PhotoUrl: String(r.photoUrl || ''),
          HandwrittenNameUrl: String(r.handwrittenNameUrl || ''),
          Email: String(r.email || '').trim(),
          PreferredLang: String(r.preferredLang || 'ar').trim() || 'ar'
        }
      );
      return jsonResponse({ success: true, registrants: readAllRegistrants(ss) });
    }

    if (action === 'deleteRegistrant') {
      const id = String(body.id || '').trim();
      if (!id) return jsonResponse({ success: false, error: 'رقم المشترك مطلوب' });
      const sheet = ensureSheet(ss, REGISTRANTS_SHEET, REGISTRANTS_HEADERS);
      const data = sheet.getDataRange().getValues();
      const idCol = Math.max(0, data[0].map(String).indexOf('ID'));
      for (let i = data.length - 1; i >= 1; i--) {
        if (String(data[i][idCol]).trim() === id) sheet.deleteRow(i + 1);
      }
      return jsonResponse({ success: true, registrants: readAllRegistrants(ss) });
    }

    // ---- Interactive Video (فيديو_الأسئلة / فيديو_الإجابات / فيديو_التصحيح) ----
    if (action === 'saveVideoLesson') {
      const l = body.lesson || {};
      const id = String(l.id || '').trim();
      const title = String(l.title || '').trim();
      if (!id || !title) {
        return jsonResponse({ success: false, error: 'معرّف وعنوان درس الفيديو مطلوبان' });
      }
      const sheet = ensureSheet(ss, VIDEO_QUESTIONS_SHEET, VIDEO_QUESTIONS_HEADERS);
      const headers = sheet.getRange(1, 1, 1, Math.max(1, sheet.getLastColumn())).getValues()[0].map(String);
      const now = new Date().toISOString();
      upsertRowByKeys(
        sheet,
        headers,
        [{ header: 'id', value: id }],
        {
          id: id,
          topic: String(l.topic || ''),
          title: title,
          instruction: String(l.instruction || ''),
          videoUrl: String(l.videoUrl || ''),
          explainSound: String(l.explainSound || ''),
          image: String(l.image || ''),
          showResult: String(l.showResult || 'نعم') === 'لا' ? 'لا' : 'نعم',
          allowRecording: String(l.allowRecording || 'نعم') === 'لا' ? 'لا' : 'نعم',
          maxRecordingTime: Number(l.maxRecordingTime) || 60,
          audioHomeworkMode: String(l.audioHomeworkMode || 'free') === 'verify' ? 'verify' : 'free',
          audioHomeworkPrompt: String(l.audioHomeworkPrompt || ''),
          audioHomeworkTarget: String(l.audioHomeworkTarget || ''),
          allowUpload: String(l.allowUpload || 'نعم') === 'لا' ? 'لا' : 'نعم',
          uploadTitle: String(l.uploadTitle || ''),
          retryCount: l.retryCount === '' || l.retryCount === undefined ? 2 : Number(l.retryCount),
          startDate: String(l.startDate || ''),
          endDate: String(l.endDate || ''),
          expireAfterDays: l.expireAfterDays === undefined ? '' : String(l.expireAfterDays),
          questionsJson: JSON.stringify(Array.isArray(l.questions) ? l.questions : []),
          audioQuestionsJson: JSON.stringify(Array.isArray(l.audioQuestions) ? l.audioQuestions : []),
          updatedAt: now
        }
      );
      return jsonResponse({ success: true, lessons: readAllVideoLessons(ss) });
    }

    if (action === 'deleteVideoLesson') {
      const id = String(body.id || '').trim();
      if (!id) return jsonResponse({ success: false, error: 'معرّف الدرس مطلوب' });
      const sheet = ensureSheet(ss, VIDEO_QUESTIONS_SHEET, VIDEO_QUESTIONS_HEADERS);
      const data = sheet.getDataRange().getValues();
      const idCol = Math.max(0, data[0].map(String).indexOf('id'));
      for (let i = data.length - 1; i >= 1; i--) {
        if (String(data[i][idCol]).trim() === id) sheet.deleteRow(i + 1);
      }
      return jsonResponse({ success: true, lessons: readAllVideoLessons(ss) });
    }

    if (action === 'getVideoAnswers') {
      const filterStudent = String(body.studentId || '').trim();
      const all = readAllVideoAnswers(ss);
      const filtered = filterStudent
        ? all.filter(function (a) { return a.studentId === filterStudent; })
        : all;
      return jsonResponse({ success: true, answers: filtered });
    }

    if (action === 'saveVideoAnswer') {
      const studentId = String(body.studentId || '').trim();
      const lessonId = String(body.lessonId || '').trim();
      if (!studentId || !lessonId) {
        return jsonResponse({ success: false, error: 'studentId و lessonId مطلوبان' });
      }
      const sheet = ensureSheet(ss, VIDEO_ANSWERS_SHEET, VIDEO_ANSWERS_HEADERS);
      const headers = sheet.getRange(1, 1, 1, Math.max(1, sheet.getLastColumn())).getValues()[0].map(String);
      const existing = readAllVideoAnswers(ss).find(function (a) {
        return a.studentId === studentId && a.lessonId === lessonId;
      });
      const answered = (existing && existing.answeredQuestions && typeof existing.answeredQuestions === 'object')
        ? existing.answeredQuestions
        : {};
      if (body.entry && body.entry.questionKey) {
        answered[String(body.entry.questionKey)] = body.entry;
      }
      const now = new Date().toISOString();
      upsertRowByKeys(
        sheet,
        headers,
        [
          { header: 'studentId', value: studentId },
          { header: 'lessonId', value: lessonId }
        ],
        {
          studentId: studentId,
          studentName: String(body.studentName || (existing ? existing.studentName : '')),
          lessonId: lessonId,
          topic: String(body.topic || (existing ? existing.topic : '')),
          title: String(body.title || (existing ? existing.title : '')),
          completed: String(body.completed !== undefined ? body.completed : (existing ? existing.completed : '')),
          videoScore: Number(body.videoScore !== undefined ? body.videoScore : (existing ? existing.videoScore : 0)),
          explainAudioScore: Number(body.explainAudioScore !== undefined ? body.explainAudioScore : (existing ? existing.explainAudioScore : 0)),
          answeredQuestionsJson: JSON.stringify(answered),
          retryResetCount: body.retryResetCount !== undefined ? String(body.retryResetCount) : (existing && existing.retryResetCount !== undefined ? String(existing.retryResetCount) : ''),
          imageLink: String(body.imageLink !== undefined ? body.imageLink : (existing ? existing.imageLink : '')),
          recordingLink: String(body.recordingLink !== undefined ? body.recordingLink : (existing ? existing.recordingLink : '')),
          updatedAt: now
        }
      );
      return jsonResponse({ success: true, answeredQuestions: answered });
    }

    if (action === 'completeVideoLesson') {
      const studentId = String(body.studentId || '').trim();
      const lessonId = String(body.lessonId || '').trim();
      if (!studentId || !lessonId) {
        return jsonResponse({ success: false, error: 'studentId و lessonId مطلوبان' });
      }
      const sheet = ensureSheet(ss, VIDEO_ANSWERS_SHEET, VIDEO_ANSWERS_HEADERS);
      const headers = sheet.getRange(1, 1, 1, Math.max(1, sheet.getLastColumn())).getValues()[0].map(String);
      const existing = readAllVideoAnswers(ss).find(function (a) {
        return a.studentId === studentId && a.lessonId === lessonId;
      });
      const answered = body.answeredQuestions && typeof body.answeredQuestions === 'object'
        ? body.answeredQuestions
        : (existing && existing.answeredQuestions ? existing.answeredQuestions : {});
      const now = new Date().toISOString();
      upsertRowByKeys(
        sheet,
        headers,
        [
          { header: 'studentId', value: studentId },
          { header: 'lessonId', value: lessonId }
        ],
        {
          studentId: studentId,
          studentName: String(body.studentName || (existing ? existing.studentName : '')),
          lessonId: lessonId,
          topic: String(body.topic || (existing ? existing.topic : '')),
          title: String(body.title || (existing ? existing.title : '')),
          completed: String(body.completed || 'تم'),
          videoScore: Number(body.videoScore !== undefined ? body.videoScore : (existing ? existing.videoScore : 0)),
          explainAudioScore: Number(body.explainAudioScore !== undefined ? body.explainAudioScore : (existing ? existing.explainAudioScore : 0)),
          answeredQuestionsJson: JSON.stringify(answered),
          retryResetCount: body.retryResetCount !== undefined ? String(body.retryResetCount) : (existing && existing.retryResetCount !== undefined ? String(existing.retryResetCount) : ''),
          imageLink: String(body.imageLink !== undefined ? body.imageLink : (existing ? existing.imageLink : '')),
          recordingLink: String(body.recordingLink !== undefined ? body.recordingLink : (existing ? existing.recordingLink : '')),
          updatedAt: now
        }
      );
      return jsonResponse({ success: true });
    }

    if (action === 'getVideoCorrections') {
      const filterStudent = String(body.studentId || '').trim();
      const all = readAllVideoCorrections(ss);
      const filtered = filterStudent
        ? all.filter(function (c) { return c.studentId === filterStudent; })
        : all;
      return jsonResponse({ success: true, corrections: filtered });
    }

    if (action === 'saveVideoCorrection') {
      const c = body.correction || {};
      const studentId = String(c.studentId || '').trim();
      const lessonTitle = String(c.lessonTitle || '').trim();
      if (!studentId || !lessonTitle) {
        return jsonResponse({ success: false, error: 'رقم المشترك وعنوان الدرس مطلوبان' });
      }
      const sheet = ensureSheet(ss, VIDEO_CORRECTIONS_SHEET, VIDEO_CORRECTIONS_HEADERS);
      const headers = sheet.getRange(1, 1, 1, Math.max(1, sheet.getLastColumn())).getValues()[0].map(String);
      const now = new Date().toISOString();
      upsertRowByKeys(
        sheet,
        headers,
        [
          { header: 'studentId', value: studentId },
          { header: 'lessonTitle', value: lessonTitle }
        ],
        {
          lessonTitle: lessonTitle,
          studentName: String(c.studentName || ''),
          studentId: studentId,
          imageStatus: String(c.imageStatus || ''),
          imageScore: String(c.imageScore || ''),
          correctedImage: String(c.correctedImage || ''),
          additionalImagesJson: JSON.stringify(Array.isArray(c.additionalImages) ? c.additionalImages : []),
          imageDate: String(c.imageDate || now),
          imageNotes: String(c.imageNotes || ''),
          audioStatus: String(c.audioStatus || ''),
          audioScore: String(c.audioScore || ''),
          teacherAudiosJson: JSON.stringify(Array.isArray(c.teacherAudios) ? c.teacherAudios : []),
          teacherVideosJson: JSON.stringify(Array.isArray(c.teacherVideos) ? c.teacherVideos : []),
          audioDate: String(c.audioDate || now),
          audioNotes: String(c.audioNotes || ''),
          updatedAt: now
        }
      );
      return jsonResponse({ success: true, corrections: readAllVideoCorrections(ss) });
    }

    if (action === 'uploadMedia') {
      const rawName = String(body.fileName || ('media-' + Date.now()));
      const fileName = rawName.replace(/[\\\\/:*?"<>|]/g, '_');
      const mimeType = String(body.mimeType || '').toLowerCase();
      const base64Data = String(body.base64Data || '');
      const lowerName = fileName.toLowerCase();
      const is3d = lowerName.endsWith('.glb') || lowerName.endsWith('.gltf') || mimeType.indexOf('model/gltf') === 0;
      const isAllowed =
        mimeType.indexOf('image/') === 0 ||
        mimeType.indexOf('audio/') === 0 ||
        mimeType.indexOf('video/') === 0 ||
        is3d;
      if (!base64Data || !isAllowed) {
        return jsonResponse({ success: false, error: 'يُسمح برفع الصور والصوتيات والفيديو وملفات GLB/GLTF فقط' });
      }

      const folder = resolveUploadFolder(body, ss);
      const bytes = Utilities.base64Decode(base64Data);
      const effectiveMime = is3d && (!mimeType || mimeType === 'application/octet-stream')
        ? (lowerName.endsWith('.gltf') ? 'model/gltf+json' : 'model/gltf-binary')
        : mimeType;
      const blob = Utilities.newBlob(bytes, effectiveMime, fileName);
      const file = folder.createFile(blob);
      file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
      const fileId = file.getId();

      return jsonResponse({
        success: true,
        fileId: fileId,
        folderName: folder.getName(),
        viewUrl: 'https://drive.google.com/file/d/' + fileId + '/view',
        directUrl: mimeType.indexOf('image/') === 0
          ? 'https://drive.google.com/thumbnail?id=' + fileId + '&sz=w1600'
          : 'https://drive.google.com/uc?export=download&id=' + fileId
      });
    }

    // ---- Word Matching CRUD ("وصل" & "answers 2" — exact spoke-2 horizontal structure) ----
    if (action === 'saveMatchingExercise' || action === 'save_matching_exercise') {
      const mSheet = getMatchingSheetExact(ss);
      const ex = body.exercise || body;
      const subjName = String(body.subjectName || body.subject || ex.subjectName || '').trim();
      const exIdx = Math.max(1, parseInt(String(ex.exerciseNumber || body.exerciseNumber || body.exerciseIndex || 1), 10) || 1);
      const pairs = Array.isArray(ex.pairs) ? ex.pairs : [];
      if (!subjName) {
        return jsonResponse({ success: false, error: 'اسم الموضوع مطلوب' });
      }
      const qText = String(ex.questionText || body.questionText || '').trim();
      const rWords = pairs.length > 0
        ? pairs.map(function (p) { return String(p.rightText || '').trim(); }).filter(Boolean).join(' | ')
        : String(body.rightWords || '').trim();
      const lWords = pairs.length > 0
        ? pairs.map(function (p) { return String(p.leftText || '').trim(); }).filter(Boolean).join(' | ')
        : String(body.leftWords || '').trim();
      const sStr = String(body.settingsString || body.settings || '').trim() || formatMatchingSettingsGS(ex);

      const lastR = mSheet.getLastRow();
      let targetRow = -1;
      if (lastR > 1) {
        const sVals = mSheet.getRange(2, 1, lastR - 1, 1).getValues();
        for (let i = 0; i < sVals.length; i++) {
          if (String(sVals[i][0] || '').trim() === subjName) {
            targetRow = i + 2;
            break;
          }
        }
      }
      if (targetRow === -1) {
        targetRow = lastR + 1;
        mSheet.getRange(targetRow, 1).setValue(subjName);
      }
      const startCol = 2 + (exIdx - 1) * 4;
      // Ensure row 1 headers exist if > 10 exercises
      const hdrCheck = String(mSheet.getRange(1, startCol).getValue() || '').trim();
      if (!hdrCheck) {
        mSheet.getRange(1, startCol, 1, 4).setValues([[
          'السؤال ' + exIdx,
          'الكلمات في اليمين ' + exIdx + ' ( | )',
          'الكلمات في اليسار ' + exIdx + ' ( | )',
          'إعدادات التمرين ' + exIdx
        ]]);
      }
      mSheet.getRange(targetRow, startCol, 1, 4).setValues([[qText, rWords, lWords, sStr]]);
      return jsonResponse({ success: true, subjects: readAllMatchingSubjectsGS(ss) });
    }

    if (action === 'deleteMatchingExercise' || action === 'delete_matching_exercise') {
      const mSheet = getMatchingSheetExact(ss);
      const subjName = String(body.subjectName || body.subject || '').trim();
      const exIdx = Math.max(1, parseInt(String(body.exerciseNumber || body.exerciseIndex || 1), 10) || 1);
      const lastR = mSheet.getLastRow();
      if (lastR > 1) {
        const sVals = mSheet.getRange(2, 1, lastR - 1, 1).getValues();
        for (let i = sVals.length - 1; i >= 0; i--) {
          if (String(sVals[i][0] || '').trim() === subjName) {
            const rowNum = i + 2;
            const startCol = 2 + (exIdx - 1) * 4;
            mSheet.getRange(rowNum, startCol, 1, 4).clearContent();
            // Remove entire subject row only if all remaining exercise cells are empty
            const lastC = Math.max(5, mSheet.getLastColumn());
            const rest = mSheet.getRange(rowNum, 2, 1, lastC - 1).getValues()[0];
            const hasAny = rest.some(function (v) { return String(v || '').trim() !== ''; });
            if (!hasAny) {
              mSheet.deleteRow(rowNum);
            }
          }
        }
      }
      return jsonResponse({ success: true, subjects: readAllMatchingSubjectsGS(ss) });
    }

    if (action === 'getMatchingAnswers') {
      const filterStudent = String(body.studentId || '').trim();
      return jsonResponse({ success: true, history: readAllMatchingAnswersGS(ss, filterStudent) });
    }

    if (action === 'submitMatchingAnswer' || action === 'submit_matching_answer') {
      const a2Sheet = getAnswers2SheetExact(ss);
      const timestamp = String(body.timestamp || new Date().toLocaleString('ar-SA'));
      const sId = String(body.studentId || '').trim();
      const sName = String(body.studentName || '').trim();
      const subj = String(body.lessonSubject || body.subjectName || body.subject || '').trim();
      const exIdx = Math.max(1, parseInt(String(body.exerciseIndex || body.exerciseNumber || 1), 10) || 1);
      const formula = String(body.resultFormula || body.summaryString || body.formulaString || '').trim();
      const completed = Number(body.completedCountInSubject) || 1;
      const totalEx = Math.max(1, Number(body.totalExercisesInSubject) || 1);
      const overallPct = Number(body.overallPercentage) || Number(body.percentage) || 0;
      const compStatus = String(body.completionStatus || '').trim() || (
        completed >= totalEx
          ? 'مكتمل (' + completed + ' من ' + totalEx + ' تمارين) - النسبة: ' + overallPct + '%'
          : 'جاري الإنجاز (' + completed + ' من ' + totalEx + ' تمارين) - النسبة التراكمية: ' + overallPct + '%'
      );

      if (!subj || (!sId && !sName)) {
        return jsonResponse({ success: false, error: 'بيانات المشترك والموضوع مطلوبة' });
      }

      const lastR = a2Sheet.getLastRow();
      let foundRow = -1;
      if (lastR > 1) {
        const rows = a2Sheet.getRange(2, 2, lastR - 1, 3).getValues();
        for (let r = 0; r < rows.length; r++) {
          const rId = String(rows[r][0] || '').trim();
          const rName = String(rows[r][1] || '').trim();
          const rSubj = String(rows[r][2] || '').trim();
          if ((sId && rId === sId && rSubj === subj) || (!sId && rName === sName && rSubj === subj)) {
            foundRow = r + 2;
            break;
          }
        }
      }

      const exCol = 6 + (exIdx - 1);
      if (foundRow > 0) {
        a2Sheet.getRange(foundRow, 1).setValue(timestamp);
        if (sId) a2Sheet.getRange(foundRow, 2).setValue(sId);
        if (sName) a2Sheet.getRange(foundRow, 3).setValue(sName);
        if (subj) a2Sheet.getRange(foundRow, 4).setValue(subj);
        if (compStatus) a2Sheet.getRange(foundRow, 5).setValue(compStatus);
        a2Sheet.getRange(foundRow, exCol).setValue(formula);
      } else {
        const newRow = [timestamp, sId, sName, subj, compStatus];
        while (newRow.length < 5 + exIdx) {
          newRow.push('');
        }
        newRow[5 + (exIdx - 1)] = formula;
        a2Sheet.appendRow(newRow);
      }
      return jsonResponse({
        success: true,
        completionStatus: compStatus,
        message: 'تم تسجيل إجابة تمرين الوصل في ورقة (answers 2) بنجاح'
      });
    }

    // ---- Save Course Programs, Classrooms, Groups & Daily Schedule ----
    if (action === 'saveCourseSchedule' || action === 'save_course_schedule') {
      writeCourseScheduleGS(ss, body);
      return jsonResponse({
        success: true,
        message: 'تم حفظ البرامج والفصول والمجموعات والجدول اليومي في Google Sheets بنجاح!'
      });
    }

    // ---- Telegram Config & Linked Users CRUD ----
    if (action === 'saveTelegramConfig') {
      const saved = writeTelegramConfigGS(ss, body.config || {});
      return jsonResponse({ success: true, config: saved, message: 'تم حفظ إعدادات تيليغرام بنجاح!' });
    }

    if (action === 'linkTelegramUser') {
      const entry = body.entry || {};
      const sid = String(entry.studentId || '').trim();
      const sname = String(entry.studentName || '').trim();
      const cid = String(entry.chatId || '').trim();
      if (!sid || !cid) {
        return jsonResponse({ success: false, error: 'رقم المشترك و Chat ID مطلوبان' });
      }
      const uSheet = ensureSheet(ss, TELEGRAM_USERS_SHEET, TELEGRAM_USERS_HEADERS);
      const now = new Date().toISOString();
      upsertRowByKeys(
        uSheet,
        TELEGRAM_USERS_HEADERS,
        [{ header: 'studentId', value: sid }],
        {
          studentId: sid,
          studentName: sname || sid,
          chatId: cid,
          telegramUsername: String(entry.telegramUsername || '').trim(),
          enabled: 'true',
          linkedAt: now,
          updatedAt: now
        }
      );
      return jsonResponse({ success: true, users: readTelegramUsersGS(ss) });
    }

    if (action === 'toggleTelegramUser') {
      const sid = String(body.studentId || '').trim();
      const enabled = body.enabled !== false;
      const uSheet = ensureSheet(ss, TELEGRAM_USERS_SHEET, TELEGRAM_USERS_HEADERS);
      const data = uSheet.getDataRange().getValues();
      const headers = data[0].map(String);
      const idCol = headers.indexOf('studentId');
      const enCol = headers.indexOf('enabled');
      const upCol = headers.indexOf('updatedAt');
      for (let i = 1; i < data.length; i++) {
        if (String(data[i][idCol]).trim() === sid) {
          if (enCol >= 0) uSheet.getRange(i + 1, enCol + 1).setValue(enabled ? 'true' : 'false');
          if (upCol >= 0) uSheet.getRange(i + 1, upCol + 1).setValue(new Date().toISOString());
          break;
        }
      }
      return jsonResponse({ success: true, users: readTelegramUsersGS(ss) });
    }

    if (action === 'deleteTelegramUser') {
      const sid = String(body.studentId || '').trim();
      const uSheet = ensureSheet(ss, TELEGRAM_USERS_SHEET, TELEGRAM_USERS_HEADERS);
      const data = uSheet.getDataRange().getValues();
      const idCol = Math.max(0, data[0].map(String).indexOf('studentId'));
      for (let i = data.length - 1; i >= 1; i--) {
        if (String(data[i][idCol]).trim() === sid) uSheet.deleteRow(i + 1);
      }
      return jsonResponse({ success: true, users: readTelegramUsersGS(ss) });
    }

    // ---- Dictation & Reordering CRUD (كلمات / answers 3) ----
    if (action === 'saveDictationExercise') {
      const subj = String(body.subjectName || '').trim();
      const ex = body.exercise || {};
      const targetText = String(ex.targetText || '').trim();
      const exNum = Math.max(1, Number(ex.exerciseNumber) || 1);
      if (!subj || !targetText) {
        return jsonResponse({ success: false, error: 'موضوع الدرس والنص الصحيح مطلوبان' });
      }
      const sheet = ensureSheet(ss, DICTATION_SHEET, DICTATION_HEADERS);
      upsertRowByKeys(
        sheet,
        DICTATION_HEADERS,
        [
          { header: 'subjectName', value: subj },
          { header: 'exerciseNumber', value: String(exNum) }
        ],
        {
          subjectName: subj,
          exerciseNumber: exNum,
          questionText: String(ex.questionText || '').trim(),
          targetText: targetText,
          audioUrl: String(ex.audioUrl || '').trim(),
          hint: String(ex.hint || '').trim(),
          mode: String(ex.mode || 'arrange_words').trim(),
          ignoreDiacritics: ex.ignoreDiacritics === false ? 'false' : 'true',
          allowRetry: ex.allowRetry === false ? 'false' : 'true',
          maxRetries: ex.maxRetries === undefined ? 3 : Number(ex.maxRetries),
          updatedAt: new Date().toISOString()
        }
      );
      return jsonResponse({ success: true, subjects: readAllDictationSubjectsGS(ss) });
    }

    if (action === 'deleteDictationExercise') {
      const subj = String(body.subjectName || '').trim();
      const exNum = String(Math.max(1, Number(body.exerciseNumber) || 1));
      const sheet = ensureSheet(ss, DICTATION_SHEET, DICTATION_HEADERS);
      const data = sheet.getDataRange().getValues();
      const headers = data[0].map(String);
      const sCol = headers.indexOf('subjectName');
      const eCol = headers.indexOf('exerciseNumber');
      for (let i = data.length - 1; i >= 1; i--) {
        if (String(data[i][sCol]).trim() === subj && String(data[i][eCol]).trim() === exNum) {
          sheet.deleteRow(i + 1);
        }
      }
      return jsonResponse({ success: true, subjects: readAllDictationSubjectsGS(ss) });
    }

    if (action === 'getDictationAnswers') {
      const filterStudent = String(body.studentId || '').trim();
      const sheet = ensureSheet(ss, DICTATION_ANSWERS_SHEET, DICTATION_ANSWERS_HEADERS);
      const rows = readSheetObjects(sheet).map(function (r) {
        return {
          updatedAt: String(r.timestamp || ''),
          studentId: String(r.studentId || '').trim(),
          studentName: String(r.studentName || '').trim(),
          subjectName: String(r.subjectName || '').trim(),
          exerciseNumber: Number(r.exerciseNumber) || 1,
          mode: String(r.mode || ''),
          targetText: String(r.targetText || ''),
          studentAnswer: String(r.studentAnswer || ''),
          percentage: Number(r.percentage) || 0,
          completionStatus: String(r.completionStatus || '')
        };
      }).filter(function (a) { return !filterStudent || a.studentId === filterStudent; });
      return jsonResponse({ success: true, history: rows.reverse() });
    }

    if (action === 'submitDictationAnswer') {
      const sId = String(body.studentId || '').trim();
      const sName = String(body.studentName || '').trim();
      const subj = String(body.subjectName || '').trim();
      const exNum = Math.max(1, Number(body.exerciseNumber) || 1);
      const completed = Number(body.completedCountInSubject) || 1;
      const total = Math.max(1, Number(body.totalExercisesInSubject) || 1);
      const overallPct = Number(body.overallPercentage) || Number(body.percentage) || 0;
      const compStatus = completed >= total
        ? 'مكتمل (' + completed + ' من ' + total + ' تمارين) - التراكمي: ' + overallPct + '%'
        : 'جاري الإنجاز (' + completed + ' من ' + total + ' تمارين) - التراكمي: ' + overallPct + '%';
      const sheet = ensureSheet(ss, DICTATION_ANSWERS_SHEET, DICTATION_ANSWERS_HEADERS);
      sheet.appendRow([
        new Date().toISOString(),
        sId,
        sName,
        subj,
        exNum,
        String(body.modeLabel || body.mode || ''),
        String(body.targetText || ''),
        String(body.studentAnswer || ''),
        Number(body.percentage) || 0,
        compStatus
      ]);
      return jsonResponse({ success: true, completionStatus: compStatus });
    }

    // ---- Pronunciation & Vocabulary CRUD (المفردات / answers 1) ----
    if (action === 'savePronunciationCard') {
      const subj = String(body.subjectName || '').trim();
      const c = body.card || {};
      const word = String(c.word || '').trim();
      const cardNum = Math.max(1, Number(c.cardNumber) || 1);
      if (!subj || !word) {
        return jsonResponse({ success: false, error: 'موضوع الدرس والكلمة مطلوبان' });
      }
      const sheet = ensureSheet(ss, PRONUNCIATION_SHEET, PRONUNCIATION_HEADERS);
      upsertRowByKeys(
        sheet,
        PRONUNCIATION_HEADERS,
        [
          { header: 'subjectName', value: subj },
          { header: 'cardNumber', value: String(cardNum) }
        ],
        {
          subjectName: subj,
          cardNumber: cardNum,
          word: word,
          meaning: String(c.meaning || '').trim(),
          exampleSentence: String(c.exampleSentence || '').trim(),
          imageUrl: String(c.imageUrl || '').trim(),
          audioUrl: String(c.audioUrl || '').trim(),
          notes: String(c.notes || '').trim(),
          maxRecordingSeconds: Math.max(5, Math.min(180, Number(c.maxRecordingSeconds) || 30)),
          updatedAt: new Date().toISOString()
        }
      );
      return jsonResponse({ success: true, subjects: readAllPronunciationSubjectsGS(ss) });
    }

    if (action === 'deletePronunciationCard') {
      const subj = String(body.subjectName || '').trim();
      const cardNum = String(Math.max(1, Number(body.cardNumber) || 1));
      const sheet = ensureSheet(ss, PRONUNCIATION_SHEET, PRONUNCIATION_HEADERS);
      const data = sheet.getDataRange().getValues();
      const headers = data[0].map(String);
      const sCol = headers.indexOf('subjectName');
      const cCol = headers.indexOf('cardNumber');
      for (let i = data.length - 1; i >= 1; i--) {
        if (String(data[i][sCol]).trim() === subj && String(data[i][cCol]).trim() === cardNum) {
          sheet.deleteRow(i + 1);
        }
      }
      return jsonResponse({ success: true, subjects: readAllPronunciationSubjectsGS(ss) });
    }

    if (action === 'getPronunciationAnswers') {
      const filterStudent = String(body.studentId || '').trim();
      const sheet = ensureSheet(ss, PRONUNCIATION_ANSWERS_SHEET, PRONUNCIATION_ANSWERS_HEADERS);
      const rows = readSheetObjects(sheet).map(function (r) {
        return {
          updatedAt: String(r.timestamp || ''),
          studentId: String(r.studentId || '').trim(),
          studentName: String(r.studentName || '').trim(),
          subjectName: String(r.subjectName || '').trim(),
          cardNumber: Number(r.cardNumber) || 1,
          word: String(r.word || ''),
          audioLink: String(r.audioLink || ''),
          selfScore: Number(r.selfScore) || 0,
          status: String(r.status || 'تم الإرسال'),
          notes: String(r.notes || '')
        };
      }).filter(function (a) { return !filterStudent || a.studentId === filterStudent; });
      return jsonResponse({ success: true, history: rows.reverse() });
    }

    if (action === 'submitPronunciationAnswer') {
      const sheet = ensureSheet(ss, PRONUNCIATION_ANSWERS_SHEET, PRONUNCIATION_ANSWERS_HEADERS);
      sheet.appendRow([
        new Date().toISOString(),
        String(body.studentId || '').trim(),
        String(body.studentName || '').trim(),
        String(body.subjectName || '').trim(),
        Math.max(1, Number(body.cardNumber) || 1),
        String(body.word || '').trim(),
        String(body.audioLink || '').trim(),
        Number(body.selfScore) || 100,
        String(body.status || 'تم الإرسال'),
        String(body.notes || '')
      ]);
      return jsonResponse({ success: true });
    }

    return jsonResponse({ success: false, error: 'Unknown POST action: ' + action });
  } catch (err) {
    return jsonResponse({ success: false, error: String(err) });
  }
}

function readAllDictationSubjectsGS(ss) {
  const sheet = ensureSheet(ss, DICTATION_SHEET, DICTATION_HEADERS);
  const rows = readSheetObjects(sheet);
  const map = {};
  rows.forEach(function (r) {
    const subj = String(r.subjectName || '').trim();
    const target = String(r.targetText || '').trim();
    if (!subj || !target) return;
    if (!map[subj]) map[subj] = [];
    const exNum = Math.max(1, Number(r.exerciseNumber) || (map[subj].length + 1));
    map[subj].push({
      id: 'dict-' + exNum,
      exerciseNumber: exNum,
      questionText: String(r.questionText || ''),
      targetText: target,
      audioUrl: String(r.audioUrl || ''),
      hint: String(r.hint || ''),
      mode: String(r.mode || 'arrange_words'),
      ignoreDiacritics: String(r.ignoreDiacritics || 'true').toLowerCase() !== 'false',
      allowRetry: String(r.allowRetry || 'true').toLowerCase() !== 'false',
      maxRetries: r.maxRetries === '' || r.maxRetries === undefined ? 3 : Number(r.maxRetries)
    });
  });
  return Object.keys(map).map(function (subj, idx) {
    map[subj].sort(function (a, b) { return a.exerciseNumber - b.exerciseNumber; });
    return { id: 'dsubj-' + (idx + 1), subjectName: subj, exercises: map[subj] };
  });
}

function readAllPronunciationSubjectsGS(ss) {
  const sheet = ensureSheet(ss, PRONUNCIATION_SHEET, PRONUNCIATION_HEADERS);
  const rows = readSheetObjects(sheet);
  const map = {};
  rows.forEach(function (r) {
    const subj = String(r.subjectName || '').trim();
    const word = String(r.word || '').trim();
    if (!subj || !word) return;
    if (!map[subj]) map[subj] = [];
    const cardNum = Math.max(1, Number(r.cardNumber) || (map[subj].length + 1));
    map[subj].push({
      id: 'pron-' + cardNum,
      cardNumber: cardNum,
      word: word,
      meaning: String(r.meaning || ''),
      exampleSentence: String(r.exampleSentence || ''),
      imageUrl: String(r.imageUrl || ''),
      audioUrl: String(r.audioUrl || ''),
      notes: String(r.notes || ''),
      maxRecordingSeconds: Math.max(5, Math.min(180, Number(r.maxRecordingSeconds) || 30))
    });
  });
  return Object.keys(map).map(function (subj, idx) {
    map[subj].sort(function (a, b) { return a.cardNumber - b.cardNumber; });
    return { id: 'psubj-' + (idx + 1), subjectName: subj, cards: map[subj] };
  });
}
`;
}
