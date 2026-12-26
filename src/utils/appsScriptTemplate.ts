import {
  APPS_SCRIPT_MARKING_CONSTANTS,
  APPS_SCRIPT_MARKING_GET_HANDLERS,
  APPS_SCRIPT_MARKING_HELPERS,
  APPS_SCRIPT_MARKING_INIT,
  APPS_SCRIPT_MARKING_POST_HANDLERS,
} from './appsScriptMarkingModule';
import {
  APPS_SCRIPT_PORTAL_CONSTANTS,
  APPS_SCRIPT_PORTAL_GET_HANDLERS,
  APPS_SCRIPT_PORTAL_HELPERS,
  APPS_SCRIPT_PORTAL_INIT,
  APPS_SCRIPT_PORTAL_POST_HANDLERS,
} from './appsScriptPortalModule';
import {
  APPS_SCRIPT_PDF_CONSTANTS,
  APPS_SCRIPT_PDF_GET_HANDLERS,
  APPS_SCRIPT_PDF_HELPERS,
  APPS_SCRIPT_PDF_INIT,
  APPS_SCRIPT_PDF_POST_HANDLERS,
} from './appsScriptPdfCertificates';
import {
  APPS_SCRIPT_STORE_CONSTANTS,
  APPS_SCRIPT_STORE_GET_HANDLERS,
  APPS_SCRIPT_STORE_HELPERS,
  APPS_SCRIPT_STORE_INIT,
  APPS_SCRIPT_STORE_POST_HANDLERS,
} from './appsScriptStoreModule';

export const APPS_SCRIPT_MANIFEST_SNIPPET = `{
  "timeZone": "Asia/Riyadh",
  "dependencies": {},
  "exceptionLogging": "STACKDRIVER",
  "runtimeVersion": "V8",
  "oauthScopes": [
    "https://www.googleapis.com/auth/spreadsheets",
    "https://www.googleapis.com/auth/drive",
    "https://www.googleapis.com/auth/script.send_mail",
    "https://www.googleapis.com/auth/script.external_request"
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
const PRONUNCIATION_SHEET = 'الدروس';
const PRONUNCIATION_ANSWERS_SHEET = 'answers 1';
const CATCH_SHEET = 'صيد';
const CATCH_ANSWERS_SHEET = 'اجابات صيد';
const WRITING_SHEET = 'ArabicLessons';
const WRITING_ANSWERS_SHEET = 'answers 4';
const WRITING_AR_REWARDS_SHEET = 'AR Rewards';
${APPS_SCRIPT_MARKING_CONSTANTS}
${APPS_SCRIPT_PORTAL_CONSTANTS}
${APPS_SCRIPT_PDF_CONSTANTS}
${APPS_SCRIPT_STORE_CONSTANTS}

const TELEGRAM_CONFIG_HEADERS = ['key', 'value', 'updatedAt'];
const TELEGRAM_USERS_HEADERS = ['studentId', 'studentName', 'chatId', 'telegramUsername', 'enabled', 'linkedAt', 'updatedAt'];

// Exact spoke-2 horizontal layout for "كلمات" (Dictation questions):
// Col A: موضوع الدرس | Ex 1 (B:E) | Ex 2 (F:I) | ... (4 cols per exercise)
function getWordsSheetExact(ss) {
  let sheet = ss.getSheetByName(DICTATION_SHEET);
  if (!sheet) {
    const all = ss.getSheets();
    for (let i = 0; i < all.length; i++) {
      if (all[i].getName().trim() === DICTATION_SHEET) {
        sheet = all[i];
        break;
      }
    }
  }
  if (!sheet) {
    sheet = ss.insertSheet(DICTATION_SHEET);
  }
  if (sheet.getLastRow() === 0) {
    const headers = ['موضوع الدرس'];
    for (let ex = 1; ex <= 10; ex++) {
      headers.push('السؤال ' + ex);
      headers.push('الحروف والكلمات المشتتة ' + ex);
      headers.push('الإجابة الصحيحة ' + ex);
      headers.push('الإعدادات ' + ex);
    }
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet.getRange(1, 1, 1, headers.length).setBackground('#0f766e').setFontColor('#ffffff').setFontWeight('bold');
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function ensureWordsHeadersGS(sheet, maxColNeeded) {
  const col1 = sheet.getRange(1, 1).getValue();
  if (!col1) {
    sheet.getRange(1, 1).setValue('موضوع الدرس').setBackground('#0f766e').setFontColor('#ffffff').setFontWeight('bold');
  }
  const targetMax = Math.max(sheet.getLastColumn(), maxColNeeded || 41);
  const totalEx = Math.ceil((targetMax - 1) / 4);
  for (let ex = 1; ex <= totalEx; ex++) {
    const startC = 2 + (ex - 1) * 4;
    if (sheet.getMaxColumns() < startC + 3) {
      sheet.insertColumnsAfter(sheet.getMaxColumns(), (startC + 3) - sheet.getMaxColumns());
    }
    if (!sheet.getRange(1, startC).getValue()) {
      sheet.getRange(1, startC, 1, 4).setValues([[
        'السؤال ' + ex,
        'الحروف والكلمات المشتتة ' + ex,
        'الإجابة الصحيحة ' + ex,
        'الإعدادات ' + ex
      ]]).setBackground('#0f766e').setFontColor('#ffffff').setFontWeight('bold');
    }
  }
}

// Exact spoke-2 horizontal layout for "answers 3" (Dictation answers):
// Col A: وقت الإرسال | B: ID المشترك | C: اسم المشترك | D: موضوع الدرس | E: حالة الإنجاز | F..Y: تمرين 1..20
function getAnswers3SheetExact(ss) {
  let sheet = ss.getSheetByName(DICTATION_ANSWERS_SHEET);
  if (!sheet) {
    const all = ss.getSheets();
    for (let i = 0; i < all.length; i++) {
      if (all[i].getName().trim().toLowerCase() === 'answers 3') {
        sheet = all[i];
        break;
      }
    }
  }
  if (!sheet) {
    sheet = ss.insertSheet(DICTATION_ANSWERS_SHEET);
  }
  if (sheet.getLastRow() === 0) {
    const headers = ['وقت الإرسال', 'ID المشترك', 'اسم المشترك', 'موضوع الدرس', 'حالة الإنجاز'];
    for (let ex = 1; ex <= 20; ex++) {
      headers.push('تمرين ' + ex);
    }
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet.getRange(1, 1, 1, headers.length).setBackground('#115e59').setFontColor('#ffffff').setFontWeight('bold');
    sheet.setFrozenRows(1);
  }
  return sheet;
}

// Exact spoke-2 horizontal layout for "الدروس" (Pronunciation / Vocabulary lessons):
// Col A: موضوع الدرس | Block k (8 cols): الفئة k | رابط الصورة k | رابط الصوت k | نص للقراءة الآلية k | نص الدرس k | المعنى والتوضيح k | إرشادات المخرج k | عدد التكرار k
function ensureLessonsHeadersGS(sheet, maxColNeeded) {
  const col1 = sheet.getRange(1, 1).getValue();
  if (!col1) {
    sheet.getRange(1, 1).setValue('موضوع الدرس').setBackground('#0c3868').setFontColor('#ffffff').setFontWeight('bold');
  }
  const targetColMax = Math.max(sheet.getLastColumn(), maxColNeeded || 33);
  const totalBlocks = Math.ceil((targetColMax - 1) / 8);
  for (let k = 1; k <= totalBlocks; k++) {
    const startC = 2 + (k - 1) * 8;
    if (sheet.getMaxColumns() < startC + 7) {
      sheet.insertColumnsAfter(sheet.getMaxColumns(), (startC + 7) - sheet.getMaxColumns());
    }
    if (!sheet.getRange(1, startC).getValue()) {
      sheet.getRange(1, startC, 1, 8).setValues([[
        'الفئة ' + k,
        'رابط الصورة ' + k,
        'رابط الصوت ' + k,
        'نص للقراءة الآلية ' + k,
        'نص الدرس ' + k,
        'المعنى والتوضيح ' + k,
        'إرشادات المخرج ' + k,
        'عدد التكرار ' + k
      ]]).setBackground('#e6f4ea').setFontColor('#065f46').setFontWeight('bold');
    }
  }
}

function getLessonsSheetExact(ss) {
  let sheet = ss.getSheetByName(PRONUNCIATION_SHEET);
  if (!sheet) {
    const all = ss.getSheets();
    for (let i = 0; i < all.length; i++) {
      const name = all[i].getName().trim();
      if (name === 'الدروس' || name === 'دروس') {
        sheet = all[i];
        break;
      }
    }
  }
  if (!sheet) {
    sheet = ss.insertSheet(PRONUNCIATION_SHEET);
  }
  ensureLessonsHeadersGS(sheet, 33);
  sheet.setFrozenRows(1);
  return sheet;
}

// Exact spoke-2 horizontal layout for "answers 1" (Pronunciation answers):
// Col A: وقت الارسال | B: ID المشترك | C: اسم المشترك | D: موضوع الدرس | E: حالة الإنجاز
// Block k (5 cols starting Col F): الكلمة المستهدفة k | النص المنطوق k | رابط ملف الصوت k | الدرجة k (%) | التقدير k
function ensureAnswers1HeadersGS(sheet, maxColNeeded) {
  const col1 = sheet.getRange(1, 1).getValue();
  if (!col1) {
    sheet.getRange(1, 1, 1, 5).setValues([[
      'وقت الارسال', 'ID المشترك', 'اسم المشترك', 'موضوع الدرس', 'حالة الإنجاز'
    ]]).setBackground('#047857').setFontColor('#ffffff').setFontWeight('bold');
  }
  const targetColMax = Math.max(sheet.getLastColumn(), maxColNeeded || 25);
  const totalBlocks = Math.ceil((targetColMax - 5) / 5);
  for (let k = 1; k <= totalBlocks; k++) {
    const startC = 6 + (k - 1) * 5;
    if (sheet.getMaxColumns() < startC + 4) {
      sheet.insertColumnsAfter(sheet.getMaxColumns(), (startC + 4) - sheet.getMaxColumns());
    }
    if (!sheet.getRange(1, startC).getValue()) {
      sheet.getRange(1, startC, 1, 5).setValues([[
        'الكلمة المستهدفة ' + k,
        'النص المنطوق ' + k,
        'رابط ملف الصوت ' + k,
        'الدرجة ' + k + ' (%)',
        'التقدير ' + k
      ]]).setBackground('#e6f4ea').setFontColor('#065f46').setFontWeight('bold');
    }
  }
}

function getAnswers1SheetExact(ss) {
  let sheet = ss.getSheetByName(PRONUNCIATION_ANSWERS_SHEET);
  if (!sheet) {
    const all = ss.getSheets();
    for (let i = 0; i < all.length; i++) {
      if (all[i].getName().trim().toLowerCase() === 'answers 1') {
        sheet = all[i];
        break;
      }
    }
  }
  if (!sheet) {
    sheet = ss.insertSheet(PRONUNCIATION_ANSWERS_SHEET);
  }
  ensureAnswers1HeadersGS(sheet, 25);
  sheet.setFrozenRows(1);
  return sheet;
}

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

  // Fill TelegramDirectUrl & TelegramQRImage in ID registrants if botUsername is known and column is empty
  if (cfg.botUsername && !found.telegramDirectUrl) {
    try {
      const regSheet = ensureSheet(ss, REGISTRANTS_SHEET, REGISTRANTS_HEADERS);
      const vals = regSheet.getDataRange().getValues();
      for (let i = 1; i < vals.length; i++) {
        if (String(vals[i][0] || '').trim() === found.id) {
          const tgUrl = buildTelegramQuickJoinUrlGS(cfg.botUsername, found.id);
          if (tgUrl) {
            const tgQrUrl = buildQrImageUrlGS(tgUrl);
            regSheet.getRange(i + 1, 10).setValue(tgUrl);
            regSheet.getRange(i + 1, 11).setFormula('=IMAGE("' + tgQrUrl.replace(/"/g, '""') + '")');
            try { regSheet.setRowHeight(i + 1, 90); } catch (_eh) {}
          }
          break;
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

// 16 exact Arabic columns matching spoke-2 ID registrants schema
const REGISTRANTS_HEADERS = [
  'ID',
  'اسم المشترك',
  'الحالة',
  'الحد الأقصى للأجهزة',
  'الأجهزة المسجلة JSON',
  'إجبار الموقع',
  'رابط الدخول المباشر',
  'صورة QR',
  'البرنامج التدريبي',
  'رابط الدخول السريع لتيليغرام',
  'QR الدخول السريع لتيليغرام',
  'الفصل',
  'رابط الصورة الشخصية',
  'رابط صورة الاسم بالخط',
  'البريد الإلكتروني',
  'اللغة المفضلة'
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
  'subtitleUrl',
  'translationsJson',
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

function isLocationRequiredValGS(v) {
  if (v === true) return true;
  const s = String(v === undefined || v === null ? '' : v).trim().toLowerCase();
  return s === 'إجبار' || s === 'اجبار' || s === 'نعم' || s === 'true' || s === '1' || s === 'yes' || s === 'required';
}

function getStoredAppBaseUrlGS() {
  try {
    return String(PropertiesService.getScriptProperties().getProperty('APP_BASE_URL') || '').trim().replace(/\\/+$/, '');
  } catch (_e) {
    return '';
  }
}

function saveStoredAppBaseUrlGS(url) {
  const clean = String(url || '').trim().replace(/\\/+$/, '');
  if (!/^https?:\\/\\//i.test(clean)) return;
  try {
    PropertiesService.getScriptProperties().setProperty('APP_BASE_URL', clean);
  } catch (_e) {}
}

function buildDirectLoginUrlGS(baseUrl, studentId, studentName) {
  const b = String(baseUrl || getStoredAppBaseUrlGS() || '').trim().replace(/\\/+$/, '');
  const id = String(studentId || '').trim();
  const nm = String(studentName || '').trim();
  if (!b || !id) return '';
  return b + '/?page=login&student_id=' + encodeURIComponent(id) + (nm ? '&student_name=' + encodeURIComponent(nm) : '');
}

function buildTelegramQuickJoinUrlGS(botUsername, studentId) {
  const cleanBot = String(botUsername || '').trim().replace(/^@/, '');
  const id = String(studentId || '').trim();
  if (!cleanBot || !id) return '';
  return 'https://t.me/' + cleanBot + '?start=' + encodeURIComponent(id);
}

function buildQrImageUrlGS(targetUrl) {
  const u = String(targetUrl || '').trim();
  if (!u) return '';
  return 'https://api.qrserver.com/v1/create-qr-code/?size=220x220&data=' + encodeURIComponent(u);
}

function ensureIDRegistrantsHeadersGS(sheet) {
  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, 16).setValues([REGISTRANTS_HEADERS]);
    sheet.setFrozenRows(1);
    return;
  }
  const existingCols = Math.max(1, sheet.getLastColumn());
  if (existingCols < 16) {
    sheet.getRange(1, existingCols + 1, 1, 16 - existingCols).setValues([REGISTRANTS_HEADERS.slice(existingCols)]);
  }
  // Never append English duplicate columns (17-31) if sheet already has 16 columns
  sheet.setFrozenRows(1);
}

function extractUrlFromImageFormulaGS(formulaVal, displayVal) {
  const f = String(formulaVal || '').trim();
  const m = f.match(/IMAGE\\(\\s*"([^"]+)"/i);
  if (m && m[1]) return m[1].trim();
  const v = String(displayVal || '').trim();
  if (/^https?:\\/\\//i.test(v)) return v;
  return '';
}

function setQrImageCellGS(sheet, rowNum, colNum, qrUrl) {
  const clean = String(qrUrl || '').trim();
  if (!clean) {
    sheet.getRange(rowNum, colNum).setValue('');
    return;
  }
  const safeFormulaUrl = clean.replace(/"/g, '""');
  sheet.getRange(rowNum, colNum).setFormula('=IMAGE("' + safeFormulaUrl + '")');
  try {
    const curH = sheet.getRowHeight(rowNum);
    if (curH < 84) sheet.setRowHeight(rowNum, 90);
  } catch (_eh) {}
}

function syncRegistrantLinkAndQrCellsGS(sheet, rowNum, studentId, studentName, baseUrl, botUsernameOverride) {
  if (!sheet || rowNum < 2) return;
  const cleanId = String(studentId || '').trim();
  if (!cleanId) return;
  const directUrl = buildDirectLoginUrlGS(baseUrl, cleanId, studentName);
  if (directUrl) {
    sheet.getRange(rowNum, 7).setValue(directUrl);
    setQrImageCellGS(sheet, rowNum, 8, buildQrImageUrlGS(directUrl));
  }
  let botUser = String(botUsernameOverride || '').trim().replace(/^@/, '');
  if (!botUser) {
    try {
      botUser = String(readTelegramConfigGS(sheet.getParent()).botUsername || '').trim().replace(/^@/, '');
    } catch (_e) {}
  }
  const tgUrl = buildTelegramQuickJoinUrlGS(botUser, cleanId);
  if (tgUrl) {
    sheet.getRange(rowNum, 10).setValue(tgUrl);
    setQrImageCellGS(sheet, rowNum, 11, buildQrImageUrlGS(tgUrl));
  }
}

function ensureSheet(ss, name, headers) {
  let sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
  }
  if (name === REGISTRANTS_SHEET) {
    ensureIDRegistrantsHeadersGS(sheet);
    return sheet;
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
    studentDriveFolderId: String(map.studentDriveFolderId || ''),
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
  const lastR = sheet.getLastRow();
  if (lastR <= 1) return [];
  const colCount = Math.max(16, sheet.getLastColumn());
  const range = sheet.getRange(2, 1, lastR - 1, colCount);
  const rows = range.getValues();
  const qrFormulas8 = sheet.getRange(2, 8, lastR - 1, 1).getFormulas();
  const qrFormulas11 = sheet.getRange(2, 11, lastR - 1, 1).getFormulas();
  const baseUrl = getStoredAppBaseUrlGS();
  let botUser = '';
  try {
    botUser = String(readTelegramConfigGS(ss).botUsername || '').trim().replace(/^@/, '');
  } catch (_e) {}
  const list = [];
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const id = String(r[0] === undefined || r[0] === null ? '' : r[0]).trim();
    const name = String(r[1] || '').trim();
    if (!id || !name || id === 'ID') continue;
    const directUrl = String(r[6] || '').trim() || buildDirectLoginUrlGS(baseUrl, id, name);
    const qrUrl = extractUrlFromImageFormulaGS(qrFormulas8[i] && qrFormulas8[i][0], r[7]) || buildQrImageUrlGS(directUrl);
    const tgDirectUrl = String(r[9] || '').trim() || buildTelegramQuickJoinUrlGS(botUser, id);
    const tgQrUrl = extractUrlFromImageFormulaGS(qrFormulas11[i] && qrFormulas11[i][0], r[10]) || buildQrImageUrlGS(tgDirectUrl);
    const rawLang = String(r[15] || 'ar').trim().toLowerCase();
    const prefLang = rawLang === 'en' || rawLang === 'th' ? rawLang : 'ar';
    list.push({
      rowNumber: i + 2,
      id: id,
      name: name,
      status: String(r[2] || 'مفعّل').trim() || 'مفعّل',
      maxDevices: Math.max(1, Number(r[3]) || 1),
      devicesJson: String(r[4] || '[]'),
      requireLocation: isLocationRequiredValGS(r[5]),
      directLoginUrl: directUrl,
      qrImage: qrUrl,
      programId: String(r[8] || '').trim(),
      telegramDirectUrl: tgDirectUrl,
      telegramQrImage: tgQrUrl,
      classroomId: String(r[11] || '').trim(),
      photoUrl: String(r[12] || '').trim(),
      handwrittenNameUrl: String(r[13] || '').trim(),
      email: String(r[14] || '').trim(),
      preferredLang: prefLang
    });
  }
  return list;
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
      subtitleUrl: String(r.subtitleUrl || ''),
      translations: parseJsonSafe(r.translationsJson, {}),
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
  const isStudentTarget = String(body.folderTarget || '').trim() === 'student';
  const fallbackSettingFolder = isStudentTarget
    ? (settings.studentDriveFolderId || settings.driveFolderId || '')
    : (settings.driveFolderId || '');
  const rawFolderId = extractDriveFolderId(body.folderId || fallbackSettingFolder || '');
  if (rawFolderId) {
    try {
      return DriveApp.getFolderById(rawFolderId);
    } catch (err) {
      throw new Error('تعذر الوصول لمجلد Drive بالمعرّف المحدد (' + rawFolderId + '). تأكد من صحة المعرّف ومن صلاحية authorizeDrive.');
    }
  }
  const folderName = String(body.folderName || (isStudentTarget ? 'Flipbook_Student_Uploads' : 'Flipbook_Media'));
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

    // ---- Pronunciation & Vocabulary (الدروس) ----
    if (action === 'getPronunciationCards') {
      return jsonResponse({ success: true, subjects: readAllPronunciationSubjectsGS(ss) });
    }
    if (action === 'getPronunciationCategories') {
      const rawCats = PropertiesService.getScriptProperties().getProperty('PRONUNCIATION_CATEGORIES');
      let cats = ['الكلمة', 'الحرف', 'الجملة'];
      if (rawCats) {
        try {
          const parsed = JSON.parse(rawCats);
          if (Array.isArray(parsed) && parsed.length > 0) cats = parsed;
        } catch (err) {}
      }
      return jsonResponse({ success: true, categories: cats });
    }

    // ---- Catch Challenge AR (صيد) ----
    if (action === 'getCatchExercises') {
      return jsonResponse({ success: true, subjects: readAllCatchSubjectsGS(ss) });
    }

    // ---- Writing AR (ArabicLessons) ----
    if (action === 'getWritingLessons') {
      return jsonResponse({ success: true, subjects: readAllWritingSubjectsGS(ss) });
    }
    if (action === 'getWritingCategories') {
      const rawWCats = PropertiesService.getScriptProperties().getProperty('WRITING_CATEGORIES');
      let wCats = ['حرف', 'كلمة', 'جملة'];
      if (rawWCats) {
        try {
          const parsed = JSON.parse(rawWCats);
          if (Array.isArray(parsed) && parsed.length > 0) wCats = parsed;
        } catch (err) {}
      }
      return jsonResponse({ success: true, categories: wCats });
    }
    if (action === 'getWritingARRewards') {
      return jsonResponse({ success: true, rewards: readWritingARRewardsGS(ss) });
    }
${APPS_SCRIPT_MARKING_GET_HANDLERS}
${APPS_SCRIPT_PORTAL_GET_HANDLERS}
${APPS_SCRIPT_PDF_GET_HANDLERS}
${APPS_SCRIPT_STORE_GET_HANDLERS}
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
      getWordsSheetExact(ss);
      getAnswers3SheetExact(ss);
      getLessonsSheetExact(ss);
      getAnswers1SheetExact(ss);
${APPS_SCRIPT_MARKING_INIT}
${APPS_SCRIPT_PORTAL_INIT}
${APPS_SCRIPT_PDF_INIT}
${APPS_SCRIPT_STORE_INIT}
      return jsonResponse({
        success: true,
        message: 'تم تجهيز كل الأوراق بنجاح بنفس هيكل spoke-2 (بما فيها إعدادات_PDF وأوراق متجر_*)'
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
        ['studentDriveFolderId', extractDriveFolderId(settings.studentDriveFolderId || ''), now],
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
      const incomingBaseUrl = String(body.appBaseUrl || r.appBaseUrl || '').trim();
      if (incomingBaseUrl) saveStoredAppBaseUrlGS(incomingBaseUrl);
      const activeBaseUrl = incomingBaseUrl || getStoredAppBaseUrlGS();
      const sheet = ensureSheet(ss, REGISTRANTS_SHEET, REGISTRANTS_HEADERS);
      const reqLocLabel = isLocationRequiredValGS(r.requireLocation) ? 'إجبار' : 'مسموح';
      const statusVal = String(r.status || 'مفعّل').trim() || 'مفعّل';
      const maxDevVal = Math.max(1, Number(r.maxDevices) || 1);
      const devicesVal = String(r.devicesJson || '[]');
      const progVal = String(r.programId || '').trim();
      const clsVal = String(r.classroomId || '').trim();
      const photoVal = String(r.photoUrl || '').trim();
      const hwVal = String(r.handwrittenNameUrl || '').trim();
      const emailVal = String(r.email || '').trim();
      const langRaw = String(r.preferredLang || 'ar').trim().toLowerCase();
      const langVal = langRaw === 'en' || langRaw === 'th' ? langRaw : 'ar';

      const existing = readAllRegistrants(ss).find(function (item) { return item.id === id; });
      let targetRowNum = 0;
      if (existing && existing.rowNumber >= 2) {
        targetRowNum = existing.rowNumber;
        sheet.getRange(targetRowNum, 1, 1, 6).setValues([[id, name, statusVal, maxDevVal, devicesVal, reqLocLabel]]);
        sheet.getRange(targetRowNum, 9).setValue(progVal);
        sheet.getRange(targetRowNum, 12, 1, 5).setValues([[clsVal, photoVal, hwVal, emailVal, langVal]]);
      } else {
        sheet.appendRow([
          id, name, statusVal, maxDevVal, devicesVal, reqLocLabel,
          String(r.directLoginUrl || ''), String(r.qrImage || ''),
          progVal,
          String(r.telegramDirectUrl || ''), String(r.telegramQrImage || ''),
          clsVal, photoVal, hwVal, emailVal, langVal
        ]);
        targetRowNum = sheet.getLastRow();
      }
      try { sheet.getRange(targetRowNum, 1).setNumberFormat('@').setValue(id); } catch (_e) {}
      syncRegistrantLinkAndQrCellsGS(sheet, targetRowNum, id, name, activeBaseUrl, '');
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
          subtitleUrl: String(l.subtitleUrl || ''),
          translationsJson: JSON.stringify(l.translations && typeof l.translations === 'object' ? l.translations : {}),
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

    // ---- Dictation & Reordering CRUD — exact spoke-2 horizontal layout (كلمات / answers 3) ----
    if (action === 'saveDictationExercise') {
      const subj = String(body.subjectName || '').trim();
      const ex = body.exercise || {};
      const targetText = String(ex.targetText || '').trim();
      const exNum = Math.max(1, Number(ex.exerciseNumber) || 1);
      if (!subj || !targetText) {
        return jsonResponse({ success: false, error: 'موضوع الدرس والإجابة الصحيحة مطلوبان' });
      }
      const wSheet = getWordsSheetExact(ss);
      const startCol = 2 + (exNum - 1) * 4;
      ensureWordsHeadersGS(wSheet, startCol + 3);
      const lastR = wSheet.getLastRow();
      let targetRow = -1;
      if (lastR > 1) {
        const sVals = wSheet.getRange(2, 1, lastR - 1, 1).getValues();
        for (let i = 0; i < sVals.length; i++) {
          if (String(sVals[i][0] || '').trim() === subj) {
            targetRow = i + 2;
            break;
          }
        }
      }
      if (targetRow === -1) {
        targetRow = lastR + 1;
        wSheet.getRange(targetRow, 1).setValue(subj);
      }
      const qTextBase = String(ex.questionText || ('رتّب الكلمات أو الحروف ' + exNum)).trim();
      const qImg = String(ex.imageUrl || '').trim();
      const qText = qImg && qTextBase.indexOf(qImg) === -1 ? (qTextBase + '\\nصورة: ' + qImg) : qTextBase;
      const poolStr = String(ex.scrambledPool || '').trim();
      const setStr = String(ex.settingsString || buildDictationSettingsStringGS(ex)).trim();
      wSheet.getRange(targetRow, startCol, 1, 4).setValues([[qText, poolStr, targetText, setStr]]);
      return jsonResponse({ success: true, subjects: readAllDictationSubjectsGS(ss) });
    }

    if (action === 'manageDictationSubject') {
      const op = String(body.op || '').trim();
      const wSheet = getWordsSheetExact(ss);
      const lastR = wSheet.getLastRow();
      if (op === 'rename') {
        const oldName = String(body.subjectName || '').trim();
        const newName = String(body.newName || '').trim();
        if (!oldName || !newName) return jsonResponse({ success: false, error: 'الاسم القديم والجديد مطلوبان' });
        if (lastR > 1) {
          const sVals = wSheet.getRange(2, 1, lastR - 1, 1).getValues();
          for (let i = 0; i < sVals.length; i++) {
            if (String(sVals[i][0] || '').trim() === oldName) {
              wSheet.getRange(i + 2, 1).setValue(newName);
            }
          }
        }
        return jsonResponse({ success: true, subjects: readAllDictationSubjectsGS(ss) });
      }
      if (op === 'delete') {
        const target = String(body.subjectName || '').trim();
        if (lastR > 1) {
          const sVals = wSheet.getRange(2, 1, lastR - 1, 1).getValues();
          for (let i = sVals.length - 1; i >= 0; i--) {
            if (String(sVals[i][0] || '').trim() === target) {
              wSheet.deleteRow(i + 2);
            }
          }
        }
        return jsonResponse({ success: true, subjects: readAllDictationSubjectsGS(ss) });
      }
      if (op === 'reorder' && Array.isArray(body.orderedNames) && lastR > 1) {
        const lastC = Math.max(5, wSheet.getLastColumn());
        const rows = wSheet.getRange(2, 1, lastR - 1, lastC).getValues();
        const byName = {};
        const extras = [];
        for (let i = 0; i < rows.length; i++) {
          const nm = String(rows[i][0] || '').trim();
          if (nm && !byName[nm]) byName[nm] = rows[i];
          else if (nm) extras.push(rows[i]);
        }
        const sorted = [];
        for (let k = 0; k < body.orderedNames.length; k++) {
          const nm = String(body.orderedNames[k] || '').trim();
          if (byName[nm]) { sorted.push(byName[nm]); delete byName[nm]; }
        }
        Object.keys(byName).forEach(function(nm) { sorted.push(byName[nm]); });
        extras.forEach(function(r) { sorted.push(r); });
        if (sorted.length === rows.length) {
          wSheet.getRange(2, 1, sorted.length, lastC).setValues(sorted);
        }
        return jsonResponse({ success: true, subjects: readAllDictationSubjectsGS(ss) });
      }
      return jsonResponse({ success: false, error: 'عملية غير معروفة' });
    }

    if (action === 'deleteDictationExercise') {
      const subj = String(body.subjectName || '').trim();
      const exNum = Math.max(1, Number(body.exerciseNumber) || 1);
      const wSheet = getWordsSheetExact(ss);
      const lastR = wSheet.getLastRow();
      if (lastR > 1) {
        const sVals = wSheet.getRange(2, 1, lastR - 1, 1).getValues();
        for (let i = 0; i < sVals.length; i++) {
          if (String(sVals[i][0] || '').trim() === subj) {
            const startCol = 2 + (exNum - 1) * 4;
            if (wSheet.getMaxColumns() >= startCol + 3) {
              wSheet.getRange(i + 2, startCol, 1, 4).clearContent();
            }
            break;
          }
        }
      }
      return jsonResponse({ success: true, subjects: readAllDictationSubjectsGS(ss) });
    }

    if (action === 'getDictationAnswers') {
      const filterStudent = String(body.studentId || '').trim();
      const a3Sheet = getAnswers3SheetExact(ss);
      const lastR = a3Sheet.getLastRow();
      const lastC = Math.max(6, a3Sheet.getLastColumn());
      const out = [];
      if (lastR > 1) {
        const rows = a3Sheet.getRange(2, 1, lastR - 1, lastC).getValues();
        for (let r = 0; r < rows.length; r++) {
          const row = rows[r];
          const rowTime = String(row[0] || '').trim();
          const rowId = String(row[1] || '').trim();
          const rowName = String(row[2] || '').trim();
          const rowSubj = String(row[3] || '').trim();
          const rowStatus = String(row[4] || '').trim();
          if (filterStudent && rowId !== filterStudent) continue;
          if (!rowSubj) continue;
          for (let c = 5; c < row.length; c++) {
            const cellRaw = row[c];
            const cellStr = String(cellRaw || '').trim();
            if (!cellStr) continue;
            const normCell = cellStr.replace(/[٠-٩]/g, function(d) { return String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)); });
            const pctMatch = normCell.match(/(\\d+(?:\\.\\d+)?)\\s*[%٪]/) || normCell.match(/[%٪]\\s*(\\d+(?:\\.\\d+)?)/) || normCell.match(/=\\s*(\\d+(?:\\.\\d+)?)/);
            let pctVal = 0;
            if (pctMatch) {
              pctVal = Math.round(parseFloat(pctMatch[1]));
            } else if (typeof cellRaw === 'number' && cellRaw > 0 && cellRaw <= 1) {
              pctVal = Math.round(cellRaw * 100);
            }
            out.push({
              updatedAt: rowTime,
              studentId: rowId,
              studentName: rowName,
              subjectName: rowSubj,
              exerciseNumber: (c - 5) + 1,
              percentage: pctVal,
              formulaString: cellStr,
              studentAnswer: cellStr,
              targetText: '',
              mode: '',
              completionStatus: rowStatus
            });
          }
        }
      }
      return jsonResponse({ success: true, history: out.reverse() });
    }

    if (action === 'submitDictationAnswer') {
      const a3Sheet = getAnswers3SheetExact(ss);
      const timestamp = String(body.timestamp || new Date().toLocaleString('ar-SA'));
      const sId = String(body.studentId || '').trim();
      const sName = String(body.studentName || '').trim();
      const subj = String(body.subjectName || body.lessonSubject || '').trim();
      const exNum = Math.max(1, Number(body.exerciseNumber || body.exerciseIndex) || 1);
      const pct = Math.round(Number(body.percentage) || 0);
      const completed = Number(body.completedCountInSubject) || 1;
      const total = Math.max(1, Number(body.totalExercisesInSubject) || 1);
      const overallPct = Math.round(Number(body.overallPercentage) || pct);
      const formula = String(
        body.formulaString ||
        body.resultFormula ||
        (pct >= 100
          ? '(صحيح من أول محاولة = 100%)'
          : '(تمت الإجابة - النتيجة = ' + pct + '%)')
      ).trim();
      const compStatus = String(
        body.completionStatus ||
        (completed >= total
          ? 'مكتمل (' + completed + ' من ' + total + ' تمارين) - النسبة: ' + overallPct + '%'
          : 'جاري الإنجاز (' + completed + ' من ' + total + ' تمارين) - النسبة التراكمية: ' + overallPct + '%')
      );
      const exCol = 6 + (exNum - 1);
      if (a3Sheet.getMaxColumns() < exCol) {
        a3Sheet.insertColumnsAfter(a3Sheet.getMaxColumns(), exCol - a3Sheet.getMaxColumns());
      }
      if (!a3Sheet.getRange(1, exCol).getValue()) {
        a3Sheet.getRange(1, exCol).setValue('تمرين ' + exNum).setBackground('#115e59').setFontColor('#ffffff').setFontWeight('bold');
      }
      const lastR = a3Sheet.getLastRow();
      let foundRow = -1;
      if (lastR > 1) {
        const rows = a3Sheet.getRange(2, 2, lastR - 1, 3).getValues();
        for (let r = 0; r < rows.length; r++) {
          const rId = String(rows[r][0] || '').trim();
          const rName = String(rows[r][1] || '').trim();
          const rSubj = String(rows[r][2] || '').trim();
          if (((sId && rId === sId) || (!sId && rName === sName)) && rSubj === subj) {
            foundRow = r + 2;
            break;
          }
        }
      }
      if (foundRow > 0) {
        a3Sheet.getRange(foundRow, 1).setValue(timestamp);
        if (sId) a3Sheet.getRange(foundRow, 2).setValue(sId);
        if (sName) a3Sheet.getRange(foundRow, 3).setValue(sName);
        if (subj) a3Sheet.getRange(foundRow, 4).setValue(subj);
        if (compStatus) a3Sheet.getRange(foundRow, 5).setValue(compStatus);
        a3Sheet.getRange(foundRow, exCol).setValue(formula);
      } else {
        const newRow = [timestamp, sId, sName, subj, compStatus];
        while (newRow.length < 5 + exNum) {
          newRow.push('');
        }
        newRow[5 + (exNum - 1)] = formula;
        a3Sheet.appendRow(newRow);
      }
      return jsonResponse({ success: true, completionStatus: compStatus, formulaString: formula });
    }

    // ---- Pronunciation & Vocabulary CRUD — exact spoke-2 horizontal layout (الدروس / answers 1) ----
    if (action === 'savePronunciationCard') {
      const subj = String(body.subjectName || '').trim();
      const c = body.card || {};
      const word = String(c.word || '').trim();
      const cardNum = Math.max(1, Number(c.cardNumber) || 1);
      if (!subj || !word) {
        return jsonResponse({ success: false, error: 'موضوع الدرس ونص الدرس مطلوبان' });
      }
      const lSheet = getLessonsSheetExact(ss);
      const startCol = 2 + (cardNum - 1) * 8;
      ensureLessonsHeadersGS(lSheet, startCol + 7);
      const lastR = lSheet.getLastRow();
      let targetRow = -1;
      if (lastR > 1) {
        const sVals = lSheet.getRange(2, 1, lastR - 1, 1).getValues();
        for (let i = 0; i < sVals.length; i++) {
          if (String(sVals[i][0] || '').trim() === subj) {
            targetRow = i + 2;
            break;
          }
        }
      }
      if (targetRow === -1) {
        targetRow = lastR + 1;
        lSheet.getRange(targetRow, 1).setValue(subj);
      }
      const category = String(c.category || 'الكلمة').trim();
      const imgUrl = String(c.imageUrl || '').trim();
      const audioUrl = String(c.audioUrl || '').trim();
      const autoReadText = String(c.autoReadText || c.exampleSentence || '').trim();
      const meaning = String(c.meaning || '').trim();
      const makhraj = String(c.makhrajTip || c.notes || '').trim();
      const metaCol = buildPronunciationMetaStringGS(c);
      lSheet.getRange(targetRow, startCol, 1, 8).setValues([[
        category,
        imgUrl,
        audioUrl,
        autoReadText,
        word,
        meaning,
        makhraj,
        metaCol
      ]]);
      return jsonResponse({ success: true, subjects: readAllPronunciationSubjectsGS(ss) });
    }

    if (action === 'savePronunciationCategories') {
      const cats = Array.isArray(body.categories)
        ? body.categories.map(function(x) { return String(x || '').trim(); }).filter(Boolean)
        : [];
      const finalCats = cats.length > 0 ? cats : ['الكلمة', 'الحرف', 'الجملة'];
      PropertiesService.getScriptProperties().setProperty('PRONUNCIATION_CATEGORIES', JSON.stringify(finalCats));
      return jsonResponse({ success: true, categories: finalCats });
    }

    if (action === 'managePronunciationSubject') {
      const op = String(body.op || '').trim();
      const lSheet = getLessonsSheetExact(ss);
      const lastR = lSheet.getLastRow();
      if (op === 'rename') {
        const oldName = String(body.subjectName || '').trim();
        const newName = String(body.newName || '').trim();
        if (!oldName || !newName) return jsonResponse({ success: false, error: 'الاسم القديم والجديد مطلوبان' });
        if (lastR > 1) {
          const sVals = lSheet.getRange(2, 1, lastR - 1, 1).getValues();
          for (let i = 0; i < sVals.length; i++) {
            if (String(sVals[i][0] || '').trim() === oldName) {
              lSheet.getRange(i + 2, 1).setValue(newName);
            }
          }
        }
        return jsonResponse({ success: true, subjects: readAllPronunciationSubjectsGS(ss) });
      }
      if (op === 'delete') {
        const target = String(body.subjectName || '').trim();
        if (lastR > 1) {
          const sVals = lSheet.getRange(2, 1, lastR - 1, 1).getValues();
          for (let i = sVals.length - 1; i >= 0; i--) {
            if (String(sVals[i][0] || '').trim() === target) {
              lSheet.deleteRow(i + 2);
            }
          }
        }
        return jsonResponse({ success: true, subjects: readAllPronunciationSubjectsGS(ss) });
      }
      if (op === 'reorder' && Array.isArray(body.orderedNames) && lastR > 1) {
        const lastC = Math.max(9, lSheet.getLastColumn());
        const rows = lSheet.getRange(2, 1, lastR - 1, lastC).getValues();
        const byName = {};
        const extras = [];
        for (let i = 0; i < rows.length; i++) {
          const nm = String(rows[i][0] || '').trim();
          if (nm && !byName[nm]) byName[nm] = rows[i];
          else if (nm) extras.push(rows[i]);
        }
        const sorted = [];
        for (let k = 0; k < body.orderedNames.length; k++) {
          const nm = String(body.orderedNames[k] || '').trim();
          if (byName[nm]) { sorted.push(byName[nm]); delete byName[nm]; }
        }
        Object.keys(byName).forEach(function(nm) { sorted.push(byName[nm]); });
        extras.forEach(function(r) { sorted.push(r); });
        if (sorted.length === rows.length) {
          lSheet.getRange(2, 1, sorted.length, lastC).setValues(sorted);
        }
        return jsonResponse({ success: true, subjects: readAllPronunciationSubjectsGS(ss) });
      }
      return jsonResponse({ success: false, error: 'عملية غير معروفة' });
    }

    // ---- Catch Challenge AR CRUD — exact spoke-2 horizontal layout (صيد / اجابات صيد) ----
    if (action === 'saveCatchExercise') {
      const subj = String(body.subjectName || '').trim();
      const ex = body.exercise || {};
      const targetText = String(ex.targetText || '').trim();
      const exNum = Math.max(1, Number(ex.exerciseNumber) || 1);
      if (!subj || !targetText) {
        return jsonResponse({ success: false, error: 'موضوع الدرس والإجابة الصحيحة مطلوبان' });
      }
      const cSheet = getCatchSheetExact(ss);
      const startCol = 2 + (exNum - 1) * 4;
      ensureCatchHeadersGS(cSheet, startCol + 3);
      const lastR = cSheet.getLastRow();
      let targetRow = -1;
      if (lastR > 1) {
        const sVals = cSheet.getRange(2, 1, lastR - 1, 1).getValues();
        for (let i = 0; i < sVals.length; i++) {
          if (String(sVals[i][0] || '').trim() === subj) {
            targetRow = i + 2;
            break;
          }
        }
      }
      if (targetRow === -1) {
        targetRow = lastR + 1;
        cSheet.getRange(targetRow, 1).setValue(subj);
      }
      const qParts = [String(ex.questionText || ('اصطد الإجابة الصحيحة ' + exNum)).trim()];
      const qImg = String(ex.imageUrl || '').trim();
      const qAud = String(ex.audioUrl || '').trim();
      if (qImg && qParts[0].indexOf(qImg) === -1) qParts.push('صورة: ' + qImg);
      if (qAud && qParts[0].indexOf(qAud) === -1) qParts.push('صوت: ' + qAud);
      const qText = qParts.join('\\n');
      const poolStr = String(ex.scrambledPool || targetText).trim();
      const setStr = String(ex.settingsString || buildCatchSettingsStringGS(ex)).trim();
      cSheet.getRange(targetRow, startCol, 1, 4).setValues([[qText, poolStr, targetText, setStr]]);
      return jsonResponse({ success: true, subjects: readAllCatchSubjectsGS(ss) });
    }

    if (action === 'manageCatchSubject') {
      const op = String(body.op || '').trim();
      const cSheet = getCatchSheetExact(ss);
      const lastR = cSheet.getLastRow();
      if (op === 'rename') {
        const oldName = String(body.subjectName || '').trim();
        const newName = String(body.newName || '').trim();
        if (!oldName || !newName) return jsonResponse({ success: false, error: 'الاسم القديم والجديد مطلوبان' });
        if (lastR > 1) {
          const sVals = cSheet.getRange(2, 1, lastR - 1, 1).getValues();
          for (let i = 0; i < sVals.length; i++) {
            if (String(sVals[i][0] || '').trim() === oldName) {
              cSheet.getRange(i + 2, 1).setValue(newName);
            }
          }
        }
        return jsonResponse({ success: true, subjects: readAllCatchSubjectsGS(ss) });
      }
      if (op === 'delete') {
        const target = String(body.subjectName || '').trim();
        if (lastR > 1) {
          const sVals = cSheet.getRange(2, 1, lastR - 1, 1).getValues();
          for (let i = sVals.length - 1; i >= 0; i--) {
            if (String(sVals[i][0] || '').trim() === target) {
              cSheet.deleteRow(i + 2);
            }
          }
        }
        return jsonResponse({ success: true, subjects: readAllCatchSubjectsGS(ss) });
      }
      if (op === 'reorder' && Array.isArray(body.orderedNames) && lastR > 1) {
        const lastC = Math.max(5, cSheet.getLastColumn());
        const rows = cSheet.getRange(2, 1, lastR - 1, lastC).getValues();
        const byName = {};
        const extras = [];
        for (let i = 0; i < rows.length; i++) {
          const nm = String(rows[i][0] || '').trim();
          if (nm && !byName[nm]) byName[nm] = rows[i];
          else if (nm) extras.push(rows[i]);
        }
        const sorted = [];
        for (let k = 0; k < body.orderedNames.length; k++) {
          const nm = String(body.orderedNames[k] || '').trim();
          if (byName[nm]) { sorted.push(byName[nm]); delete byName[nm]; }
        }
        Object.keys(byName).forEach(function(nm) { sorted.push(byName[nm]); });
        extras.forEach(function(r) { sorted.push(r); });
        if (sorted.length === rows.length) {
          cSheet.getRange(2, 1, sorted.length, lastC).setValues(sorted);
        }
        return jsonResponse({ success: true, subjects: readAllCatchSubjectsGS(ss) });
      }
      return jsonResponse({ success: false, error: 'عملية غير معروفة' });
    }

    if (action === 'deleteCatchExercise') {
      const subj = String(body.subjectName || '').trim();
      const exNum = Math.max(1, Number(body.exerciseNumber) || 1);
      const cSheet = getCatchSheetExact(ss);
      const lastR = cSheet.getLastRow();
      if (lastR > 1) {
        const sVals = cSheet.getRange(2, 1, lastR - 1, 1).getValues();
        for (let i = 0; i < sVals.length; i++) {
          if (String(sVals[i][0] || '').trim() === subj) {
            const startCol = 2 + (exNum - 1) * 4;
            if (cSheet.getMaxColumns() >= startCol + 3) {
              cSheet.getRange(i + 2, startCol, 1, 4).clearContent();
            }
            break;
          }
        }
      }
      return jsonResponse({ success: true, subjects: readAllCatchSubjectsGS(ss) });
    }

    if (action === 'getCatchAnswers') {
      const filterStudent = String(body.studentId || '').trim();
      const caSheet = getCatchAnswersSheetExact(ss);
      const lastR = caSheet.getLastRow();
      const lastC = Math.max(6, caSheet.getLastColumn());
      const out = [];
      if (lastR > 1) {
        const rows = caSheet.getRange(2, 1, lastR - 1, lastC).getValues();
        for (let r = 0; r < rows.length; r++) {
          const row = rows[r];
          const rowTime = String(row[0] || '').trim();
          const rowId = String(row[1] || '').trim();
          const rowName = String(row[2] || '').trim();
          const rowSubj = String(row[3] || '').trim();
          const rowStatus = String(row[4] || '').trim();
          if (filterStudent && rowId !== filterStudent) continue;
          if (!rowSubj) continue;
          for (let c = 5; c < row.length; c++) {
            const cellStr = String(row[c] || '').trim();
            if (!cellStr) continue;
            const normCell = cellStr.replace(/[٠-٩]/g, function(d) { return String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)); });
            const pctMatch = normCell.match(/(\\d+(?:\\.\\d+)?)\\s*[%٪]/) || normCell.match(/=\\s*(\\d+(?:\\.\\d+)?)/);
            const pctVal = pctMatch ? Math.round(parseFloat(pctMatch[1])) : 0;
            out.push({
              updatedAt: rowTime,
              studentId: rowId,
              studentName: rowName,
              subjectName: rowSubj,
              exerciseNumber: (c - 5) + 1,
              percentage: pctVal,
              formulaString: cellStr,
              studentAnswer: cellStr,
              completionStatus: rowStatus
            });
          }
        }
      }
      return jsonResponse({ success: true, history: out.reverse() });
    }

    if (action === 'submitCatchAnswer') {
      const caSheet = getCatchAnswersSheetExact(ss);
      const timestamp = String(body.timestamp || new Date().toLocaleString('ar-SA'));
      const sId = String(body.studentId || '').trim();
      const sName = String(body.studentName || '').trim();
      const subj = String(body.subjectName || '').trim();
      const exNum = Math.max(1, Number(body.exerciseNumber) || 1);
      const pct = Math.round(Number(body.percentage) || 0);
      const completed = Number(body.completedCountInSubject) || 1;
      const total = Math.max(1, Number(body.totalExercisesInSubject) || 1);
      const overallPct = Math.round(Number(body.overallPercentage) || pct);
      const formula = String(
        body.formulaString ||
        (pct >= 100 ? '(صحيح من أول محاولة = 100%)' : '(نتيجة الصيد = ' + pct + '%)')
      ).trim();
      const compStatus = String(
        body.completionStatus ||
        (completed >= total
          ? 'مكتمل (' + completed + ' من ' + total + ' تمارين) - النسبة: ' + overallPct + '%'
          : 'جاري الإنجاز (' + completed + ' من ' + total + ' تمارين) - النسبة التراكمية: ' + overallPct + '%')
      );
      const exCol = 6 + (exNum - 1);
      if (caSheet.getMaxColumns() < exCol) {
        caSheet.insertColumnsAfter(caSheet.getMaxColumns(), exCol - caSheet.getMaxColumns());
      }
      if (!caSheet.getRange(1, exCol).getValue()) {
        caSheet.getRange(1, exCol).setValue('تمرين ' + exNum).setBackground('#0369a1').setFontColor('#ffffff').setFontWeight('bold');
      }
      const lastR = caSheet.getLastRow();
      let foundRow = -1;
      if (lastR > 1) {
        const rows = caSheet.getRange(2, 2, lastR - 1, 3).getValues();
        for (let r = 0; r < rows.length; r++) {
          const rId = String(rows[r][0] || '').trim();
          const rName = String(rows[r][1] || '').trim();
          const rSubj = String(rows[r][2] || '').trim();
          if (((sId && rId === sId) || (!sId && rName === sName)) && rSubj === subj) {
            foundRow = r + 2;
            break;
          }
        }
      }
      if (foundRow > 0) {
        caSheet.getRange(foundRow, 1).setValue(timestamp);
        if (sId) caSheet.getRange(foundRow, 2).setValue(sId);
        if (sName) caSheet.getRange(foundRow, 3).setValue(sName);
        if (subj) caSheet.getRange(foundRow, 4).setValue(subj);
        if (compStatus) caSheet.getRange(foundRow, 5).setValue(compStatus);
        caSheet.getRange(foundRow, exCol).setValue(formula);
      } else {
        const newRow = [timestamp, sId, sName, subj, compStatus];
        while (newRow.length < 5 + exNum) newRow.push('');
        newRow[5 + (exNum - 1)] = formula;
        caSheet.appendRow(newRow);
      }
      return jsonResponse({ success: true, completionStatus: compStatus, formulaString: formula });
    }

    // ---- Writing AR CRUD — exact spoke-2 horizontal layout (ArabicLessons / answers 4) ----
    if (action === 'saveWritingLesson') {
      const subj = String(body.subjectName || '').trim();
      const l = body.lesson || {};
      const title = String(l.title || '').trim();
      const lessonNum = Math.max(1, Number(l.lessonNumber) || 1);
      if (!subj || !title) {
        return jsonResponse({ success: false, error: 'موضوع الدرس وعنوان الصورة/الحرف مطلوبان' });
      }
      const ws = getWritingSheetExact(ss);
      const startCol = 2 + (lessonNum - 1) * 7;
      ensureWritingHeadersGS(ws, startCol + 6);
      const lastR = ws.getLastRow();
      let targetRow = -1;
      if (lastR > 1) {
        const sVals = ws.getRange(2, 1, lastR - 1, 1).getValues();
        for (let i = 0; i < sVals.length; i++) {
          if (String(sVals[i][0] || '').trim() === subj) {
            targetRow = i + 2;
            break;
          }
        }
      }
      if (targetRow === -1) {
        targetRow = lastR + 1;
        ws.getRange(targetRow, 1).setValue(subj);
      }
      const category = String(l.category || 'حرف').trim();
      const imgUrl = String(l.imageUrl || '').trim();
      const autoRead = String(l.autoReadText || title).trim();
      const repeatVal = Math.max(1, Number(l.repeatCount) || 1);
      const levelStr = buildWritingDifficultyMetaGS(l);
      const stepsStr = Array.isArray(l.steps) && l.steps.length > 0
        ? JSON.stringify(l.steps)
        : String(l.strokeSteps || '').trim();
      ws.getRange(targetRow, startCol, 1, 7).setValues([[
        category,
        imgUrl,
        title,
        autoRead,
        repeatVal,
        levelStr,
        stepsStr
      ]]);
      return jsonResponse({ success: true, subjects: readAllWritingSubjectsGS(ss) });
    }

    if (action === 'saveWritingARRewards') {
      const arSheet = getARRewardsSheetExact(ss);
      const inputRewards = Array.isArray(body.rewards) ? body.rewards : [];
      const savedRewards = [];
      const rowsToWrite = [];
      for (let i = 0; i < inputRewards.length; i++) {
        const item = inputRewards[i] || {};
        const id = String(item.id || ('tier_' + (i + 1))).trim();
        const title = String(item.title || '');
        const minRaw = Math.max(0, Math.min(100, Number(item.minScore) || 0));
        const maxRaw = Math.max(0, Math.min(100, item.maxScore !== undefined ? Number(item.maxScore) : 100));
        const minScore = Math.min(minRaw, maxRaw);
        const maxScore = Math.max(minRaw, maxRaw);
        const presetId = String(item.presetId || '').trim();
        const resolvedUrl = presetId ? '' : String(item.imageUrl || '').trim();
        const scaleRatio = Number(item.scaleRatio) || 1.35;
        const offsetYRatio = item.offsetYRatio !== undefined ? Number(item.offsetYRatio) : -0.45;
        const enabled = item.enabled !== false;
        savedRewards.push({
          id: id,
          title: title,
          minScore: id === '__ar_intro__' ? 0 : minScore,
          maxScore: id === '__ar_intro__' ? 0 : maxScore,
          presetId: presetId || undefined,
          imageUrl: resolvedUrl,
          scaleRatio: scaleRatio,
          offsetYRatio: offsetYRatio,
          enabled: enabled
        });
        rowsToWrite.push([
          id,
          title,
          id === '__ar_intro__' ? 0 : minScore,
          id === '__ar_intro__' ? 0 : maxScore,
          presetId,
          resolvedUrl,
          scaleRatio,
          offsetYRatio,
          enabled ? 'true' : 'false'
        ]);
      }
      const lastRowAR = arSheet.getLastRow();
      if (lastRowAR > 1) {
        arSheet.getRange(2, 1, lastRowAR - 1, 9).clearContent();
      }
      if (rowsToWrite.length > 0) {
        arSheet.getRange(2, 1, rowsToWrite.length, 9).setValues(rowsToWrite);
      }
      return jsonResponse({ success: true, rewards: savedRewards });
    }

    if (action === 'saveWritingCategories') {
      const cats = Array.isArray(body.categories)
        ? body.categories.map(function(x) { return String(x || '').trim(); }).filter(Boolean)
        : [];
      const finalCats = cats.length > 0 ? cats : ['حرف', 'كلمة', 'جملة'];
      PropertiesService.getScriptProperties().setProperty('WRITING_CATEGORIES', JSON.stringify(finalCats));
      return jsonResponse({ success: true, categories: finalCats });
    }

    if (action === 'manageWritingSubject') {
      const op = String(body.op || '').trim();
      const ws = getWritingSheetExact(ss);
      const lastR = ws.getLastRow();
      if (op === 'rename') {
        const oldName = String(body.subjectName || '').trim();
        const newName = String(body.newName || '').trim();
        if (!oldName || !newName) return jsonResponse({ success: false, error: 'الاسم القديم والجديد مطلوبان' });
        if (lastR > 1) {
          const sVals = ws.getRange(2, 1, lastR - 1, 1).getValues();
          for (let i = 0; i < sVals.length; i++) {
            if (String(sVals[i][0] || '').trim() === oldName) {
              ws.getRange(i + 2, 1).setValue(newName);
            }
          }
        }
        return jsonResponse({ success: true, subjects: readAllWritingSubjectsGS(ss) });
      }
      if (op === 'delete') {
        const target = String(body.subjectName || '').trim();
        if (lastR > 1) {
          const sVals = ws.getRange(2, 1, lastR - 1, 1).getValues();
          for (let i = sVals.length - 1; i >= 0; i--) {
            if (String(sVals[i][0] || '').trim() === target) {
              ws.deleteRow(i + 2);
            }
          }
        }
        return jsonResponse({ success: true, subjects: readAllWritingSubjectsGS(ss) });
      }
      if (op === 'reorder' && Array.isArray(body.orderedNames) && lastR > 1) {
        const lastC = Math.max(8, ws.getLastColumn());
        const rows = ws.getRange(2, 1, lastR - 1, lastC).getValues();
        const byName = {};
        const extras = [];
        for (let i = 0; i < rows.length; i++) {
          const nm = String(rows[i][0] || '').trim();
          if (nm && !byName[nm]) byName[nm] = rows[i];
          else if (nm) extras.push(rows[i]);
        }
        const sorted = [];
        for (let k = 0; k < body.orderedNames.length; k++) {
          const nm = String(body.orderedNames[k] || '').trim();
          if (byName[nm]) { sorted.push(byName[nm]); delete byName[nm]; }
        }
        Object.keys(byName).forEach(function(nm) { sorted.push(byName[nm]); });
        extras.forEach(function(r) { sorted.push(r); });
        if (sorted.length === rows.length) {
          ws.getRange(2, 1, sorted.length, lastC).setValues(sorted);
        }
        return jsonResponse({ success: true, subjects: readAllWritingSubjectsGS(ss) });
      }
      return jsonResponse({ success: false, error: 'عملية غير معروفة' });
    }

    if (action === 'deleteWritingLesson') {
      const subj = String(body.subjectName || '').trim();
      const lessonNum = Math.max(1, Number(body.lessonNumber) || 1);
      const ws = getWritingSheetExact(ss);
      const lastR = ws.getLastRow();
      if (lastR > 1) {
        const sVals = ws.getRange(2, 1, lastR - 1, 1).getValues();
        for (let i = 0; i < sVals.length; i++) {
          if (String(sVals[i][0] || '').trim() === subj) {
            const startCol = 2 + (lessonNum - 1) * 7;
            if (ws.getMaxColumns() >= startCol + 6) {
              ws.getRange(i + 2, startCol, 1, 7).clearContent();
            }
            break;
          }
        }
      }
      return jsonResponse({ success: true, subjects: readAllWritingSubjectsGS(ss) });
    }

    if (action === 'getWritingAnswers') {
      const filterStudent = String(body.studentId || '').trim();
      const a4Sheet = getAnswers4SheetExact(ss);
      const lastR = a4Sheet.getLastRow();
      const lastC = Math.max(10, a4Sheet.getLastColumn());
      const out = [];
      if (lastR > 1) {
        const rows = a4Sheet.getRange(2, 1, lastR - 1, lastC).getValues();
        for (let r = 0; r < rows.length; r++) {
          const row = rows[r];
          const rowTime = String(row[0] || '').trim();
          const rowId = String(row[1] || '').trim();
          const rowName = String(row[2] || '').trim();
          const rowSubj = String(row[3] || '').trim();
          const rowStatus = String(row[4] || '').trim();
          if (filterStudent && rowId !== filterStudent) continue;
          if (!rowSubj) continue;
          let k = 1;
          for (let c = 5; c < row.length; c += 5) {
            const cat = String(row[c] || '').trim();
            const txt = String(row[c + 1] || '').trim();
            const img = String(row[c + 2] || '').trim();
            const scoreRaw = String(row[c + 3] || '').replace('%', '').trim();
            const details = String(row[c + 4] || '').trim();
            if (cat || txt || img || scoreRaw || details) {
              out.push({
                updatedAt: rowTime,
                studentId: rowId,
                studentName: rowName,
                subjectName: rowSubj,
                lessonNumber: k,
                category: cat,
                text: txt,
                imageLink: img,
                score: Number(scoreRaw) || 0,
                details: details,
                status: rowStatus
              });
            }
            k++;
          }
        }
      }
      return jsonResponse({ success: true, history: out.reverse() });
    }

    if (action === 'submitWritingAnswer') {
      const a4Sheet = getAnswers4SheetExact(ss);
      const timestamp = String(body.timestamp || new Date().toLocaleString('ar-SA'));
      const sId = String(body.studentId || '').trim();
      const sName = String(body.studentName || '').trim();
      const subj = String(body.subjectName || '').trim();
      const lessonNum = Math.max(1, Number(body.lessonNumber) || 1);
      const status = String(body.status || 'تم الإرسال').trim();
      const startCol = 6 + (lessonNum - 1) * 5;
      ensureAnswers4HeadersGS(a4Sheet, startCol + 4);
      const lastR = a4Sheet.getLastRow();
      let foundRow = -1;
      if (lastR > 1) {
        const rows = a4Sheet.getRange(2, 2, lastR - 1, 3).getValues();
        for (let r = 0; r < rows.length; r++) {
          const rId = String(rows[r][0] || '').trim();
          const rName = String(rows[r][1] || '').trim();
          const rSubj = String(rows[r][2] || '').trim();
          if (((sId && rId === sId) || (!sId && rName === sName)) && rSubj === subj) {
            foundRow = r + 2;
            break;
          }
        }
      }
      const block = [
        String(body.category || 'حرف').trim(),
        String(body.text || '').trim(),
        String(body.imageLink || '').trim(),
        Math.round(Number(body.score) || 0),
        String(body.details || '').trim()
      ];
      if (foundRow > 0) {
        a4Sheet.getRange(foundRow, 1).setValue(timestamp);
        if (sId) a4Sheet.getRange(foundRow, 2).setValue(sId);
        if (sName) a4Sheet.getRange(foundRow, 3).setValue(sName);
        if (subj) a4Sheet.getRange(foundRow, 4).setValue(subj);
        if (status) a4Sheet.getRange(foundRow, 5).setValue(status);
        a4Sheet.getRange(foundRow, startCol, 1, 5).setValues([block]);
      } else {
        const newRow = [timestamp, sId, sName, subj, status];
        while (newRow.length < startCol - 1) newRow.push('');
        newRow.push(block[0], block[1], block[2], block[3], block[4]);
        a4Sheet.appendRow(newRow);
      }
      return jsonResponse({ success: true, status: status });
    }

    if (action === 'deletePronunciationCard') {
      const subj = String(body.subjectName || '').trim();
      const cardNum = Math.max(1, Number(body.cardNumber) || 1);
      const lSheet = getLessonsSheetExact(ss);
      const lastR = lSheet.getLastRow();
      if (lastR > 1) {
        const sVals = lSheet.getRange(2, 1, lastR - 1, 1).getValues();
        for (let i = 0; i < sVals.length; i++) {
          if (String(sVals[i][0] || '').trim() === subj) {
            const startCol = 2 + (cardNum - 1) * 8;
            if (lSheet.getMaxColumns() >= startCol + 7) {
              lSheet.getRange(i + 2, startCol, 1, 8).clearContent();
            }
            break;
          }
        }
      }
      return jsonResponse({ success: true, subjects: readAllPronunciationSubjectsGS(ss) });
    }

    if (action === 'getPronunciationAnswers') {
      const filterStudent = String(body.studentId || '').trim();
      const a1Sheet = getAnswers1SheetExact(ss);
      const lastR = a1Sheet.getLastRow();
      const lastC = Math.max(10, a1Sheet.getLastColumn());
      const out = [];
      if (lastR > 1) {
        const rows = a1Sheet.getRange(2, 1, lastR - 1, lastC).getValues();
        for (let r = 0; r < rows.length; r++) {
          const row = rows[r];
          const rowTime = String(row[0] || '').trim();
          const rowId = String(row[1] || '').trim();
          const rowName = String(row[2] || '').trim();
          const rowSubj = String(row[3] || '').trim();
          const rowStatus = String(row[4] || '').trim();
          if (filterStudent && rowId !== filterStudent) continue;
          if (!rowSubj) continue;
          for (let c = 5; c < row.length; c += 5) {
            const targetWord = String(row[c] || '').trim();
            const spoken = String(row[c + 1] || '').trim();
            const audio = String(row[c + 2] || '').trim();
            const scoreRaw = String(row[c + 3] || '').replace(/[^0-9.]/g, '');
            const grade = String(row[c + 4] || '').trim();
            if (!targetWord && !audio) continue;
            out.push({
              updatedAt: rowTime,
              studentId: rowId,
              studentName: rowName,
              subjectName: rowSubj,
              cardNumber: Math.floor((c - 5) / 5) + 1,
              word: targetWord,
              spokenText: spoken,
              audioLink: audio,
              selfScore: scoreRaw ? Math.round(parseFloat(scoreRaw)) : 0,
              grade: grade || 'تم الإرسال',
              status: grade || rowStatus || 'تم الإرسال',
              notes: spoken
            });
          }
        }
      }
      return jsonResponse({ success: true, history: out.reverse() });
    }

    if (action === 'submitPronunciationAnswer') {
      const a1Sheet = getAnswers1SheetExact(ss);
      const studentId = String(body.studentId || '').trim();
      const studentName = String(body.studentName || '').trim();
      const lessonSubject = String(body.subjectName || body.lessonSubject || '').trim();
      const targetWord = String(body.word || '').trim();
      const spokenText = String(body.spokenText || body.notes || '').trim();
      const audioLink = String(body.audioLink || '').trim();
      const scoreVal = Math.round(Number(body.selfScore) || 0);
      const grade = String(body.grade || body.status || 'تم الإرسال').trim();
      const cardNum = Math.max(1, Number(body.cardNumber) || 1);
      const timeFormatted = Utilities.formatDate(new Date(), Session.getScriptTimeZone() || 'GMT+3', 'yyyy/MM/dd HH:mm:ss');

      const lastRow = a1Sheet.getLastRow();
      let targetRow = -1;
      let existingRowValues = [];
      if (lastRow > 1) {
        const lastCol = Math.max(5, a1Sheet.getLastColumn());
        const allRows = a1Sheet.getRange(2, 1, lastRow - 1, lastCol).getValues();
        for (let r = 0; r < allRows.length; r++) {
          const rId = String(allRows[r][1] || '').trim();
          const rName = String(allRows[r][2] || '').trim();
          const rSubj = String(allRows[r][3] || '').trim();
          const idMatch = studentId && rId === studentId;
          const nameMatch = (!studentId || !rId) && rName === studentName;
          if ((idMatch || nameMatch) && rSubj === lessonSubject) {
            targetRow = r + 2;
            existingRowValues = allRows[r];
            break;
          }
        }
      }

      // Match existing word block first, else use cardNumber slot (1-based)
      let targetBlockCol = -1;
      const cleanTarget = targetWord.replace(/[\\u064B-\\u0652]/g, '');
      if (targetRow !== -1 && existingRowValues.length > 5) {
        for (let c = 5; c < existingRowValues.length; c += 5) {
          const wCell = String(existingRowValues[c] || '').trim();
          if (wCell && (wCell === targetWord || wCell.replace(/[\\u064B-\\u0652]/g, '') === cleanTarget)) {
            targetBlockCol = c + 1;
            break;
          }
        }
      }
      if (targetBlockCol === -1) {
        targetBlockCol = 6 + (cardNum - 1) * 5;
      }

      const requiredColMax = targetBlockCol + 4;
      ensureAnswers1HeadersGS(a1Sheet, requiredColMax);
      const blockData = [[targetWord, spokenText, audioLink, scoreVal > 0 ? scoreVal + '%' : '', grade]];

      if (targetRow !== -1) {
        a1Sheet.getRange(targetRow, 1).setValue(timeFormatted);
        if (studentId) a1Sheet.getRange(targetRow, 2).setValue(studentId);
        if (studentName) a1Sheet.getRange(targetRow, 3).setValue(studentName);
        a1Sheet.getRange(targetRow, 4).setValue(lessonSubject);
        a1Sheet.getRange(targetRow, targetBlockCol, 1, 5).setValues(blockData);
      } else {
        const newRow = [timeFormatted, studentId, studentName, lessonSubject, ''];
        const padCount = targetBlockCol - 6;
        for (let p = 0; p < padCount; p++) {
          newRow.push('');
        }
        const fullRow = newRow.concat(blockData[0]);
        a1Sheet.appendRow(fullRow);
      }
      return jsonResponse({ success: true });
    }

${APPS_SCRIPT_MARKING_POST_HANDLERS}
${APPS_SCRIPT_PORTAL_POST_HANDLERS}
${APPS_SCRIPT_PDF_POST_HANDLERS}
${APPS_SCRIPT_STORE_POST_HANDLERS}
    return jsonResponse({ success: false, error: 'Unknown POST action: ' + action });
  } catch (err) {
    return jsonResponse({ success: false, error: String(err) });
  }
}

function parseDictationQuestionGS(rawQuestion) {
  const lines = String(rawQuestion || '').split(/\\r?\\n/);
  const textParts = [];
  let imageUrl = '';
  let audioUrl = '';
  for (let i = 0; i < lines.length; i++) {
    const line = String(lines[i] || '').trim();
    if (!line) continue;
    const imgM = line.match(/^(?:صورة|رابط\\s*الصورة|image)\\s*[:：]\\s*(https?:\\/\\/\\S+)/i);
    if (imgM && !imageUrl) { imageUrl = imgM[1].trim(); continue; }
    const audM = line.match(/^(?:صوت|رابط\\s*الصوت|audio)\\s*[:：]\\s*(https?:\\/\\/\\S+)/i);
    if (audM && !audioUrl) { audioUrl = audM[1].trim(); continue; }
    textParts.push(line);
  }
  return { text: textParts.join(' ').trim(), imageUrl: imageUrl, audioUrl: audioUrl };
}

function parseDictationSettingsGS(setStr) {
  const s = String(setStr || '');
  const durMatch = s.match(/(\\d+)\\s*ثوان/);
  const durationSeconds = durMatch ? Math.max(2, parseInt(durMatch[1], 10)) : 5;
  const inputMode = (s.indexOf('صوت فقط') !== -1 || s.indexOf('voice_only') !== -1) ? 'voice_only' : 'both';
  const lockOnMistake = (s.indexOf('لا تراجع') !== -1 || s.indexOf('لا يمكن التراجع') !== -1 || s.indexOf('قفل') !== -1);
  let maxRetries = 3;
  const retryMatch = s.match(/(?:الإعادة|إعادة|اعادة|محاولات)\\s*[:：]?\\s*(-?\\d+)/);
  if (retryMatch) {
    maxRetries = parseInt(retryMatch[1], 10);
  } else if (s.indexOf('منع الإعادة') !== -1 || s.indexOf('ممنوع') !== -1) {
    maxRetries = 0;
  } else if (s.indexOf('مفتوح') !== -1 || s.indexOf('غير محدود') !== -1) {
    maxRetries = -1;
  }
  const allowRetry = maxRetries !== 0;
  const hintMatch = s.match(/تلميح:\\s*([^|]+)/);
  const audioMatch = s.match(/صوت:\\s*([^|]+)/);
  const imageMatch = s.match(/صورة:\\s*([^|]+)/);
  const modeMatch = s.match(/النمط:\\s*([^|]+)/);
  let mode = 'arrange_words';
  if (modeMatch) {
    const mRaw = String(modeMatch[1]).trim();
    if (mRaw === 'arrange_letters' || mRaw === 'type_dictation' || mRaw === 'arrange_words') {
      mode = mRaw;
    }
  }
  const ignoreDiacritics = s.indexOf('مع التشكيل') === -1;
  return {
    durationSeconds: durationSeconds,
    inputMode: inputMode,
    lockOnMistake: lockOnMistake,
    allowRetry: allowRetry,
    maxRetries: maxRetries,
    hint: hintMatch ? String(hintMatch[1]).trim() : '',
    audioUrl: audioMatch ? String(audioMatch[1]).trim() : '',
    imageUrl: imageMatch ? String(imageMatch[1]).trim() : '',
    mode: mode,
    ignoreDiacritics: ignoreDiacritics
  };
}

function buildDictationSettingsStringGS(ex) {
  const inputStr = ex.inputMode === 'voice_only' ? 'صوت فقط' : 'فأرة وصوت';
  const lockStr = ex.lockOnMistake ? 'لا تراجع' : 'إتاحة المحاولة';
  const retryVal = ex.allowRetry === false ? 0 : (ex.maxRetries === undefined ? 3 : Number(ex.maxRetries));
  const retryStr = retryVal < 0
    ? 'عدد الإعادة: غير محدود'
    : (retryVal === 0 ? 'منع الإعادة' : 'عدد الإعادة: ' + retryVal);
  const dur = Math.max(2, Number(ex.durationSeconds) || 5);
  const parts = [inputStr, lockStr, retryStr, dur + ' ثواني'];
  if (ex.mode && ex.mode !== 'arrange_words') parts.push('النمط: ' + ex.mode);
  if (ex.ignoreDiacritics === false) parts.push('مع التشكيل');
  if (ex.hint) parts.push('تلميح: ' + String(ex.hint).replace(/\\|/g, ' ').trim());
  if (ex.audioUrl) parts.push('صوت: ' + String(ex.audioUrl).trim());
  return parts.join(' | ');
}

function readAllDictationSubjectsGS(ss) {
  const wSheet = getWordsSheetExact(ss);
  const lastR = wSheet.getLastRow();
  const lastC = Math.max(5, wSheet.getLastColumn());
  const dictSubjects = [];
  if (lastR > 1) {
    const rows = wSheet.getRange(2, 1, lastR - 1, lastC).getValues();
    for (let r = 0; r < rows.length; r++) {
      const row = rows[r];
      const subjName = String(row[0] || '').trim();
      if (!subjName) continue;
      const exercises = [];
      let exNum = 1;
      for (let c = 1; c < row.length; c += 4) {
        const qRaw = String(row[c] || '').trim();
        const poolStr = String(row[c + 1] || '').trim();
        const ansStr = String(row[c + 2] || '').trim();
        const setStr = String(row[c + 3] || '').trim();
        if (qRaw || poolStr || ansStr || setStr) {
          const parsedQ = parseDictationQuestionGS(qRaw);
          const parsed = parseDictationSettingsGS(setStr);
          exercises.push({
            id: 'dict-ex-' + (r + 2) + '-' + exNum,
            exerciseNumber: exNum,
            questionText: parsedQ.text || ('تمرين إملاء ' + exNum),
            imageUrl: parsedQ.imageUrl || parsed.imageUrl || '',
            scrambledPool: poolStr,
            targetText: ansStr || poolStr,
            settingsString: setStr,
            inputMode: parsed.inputMode,
            lockOnMistake: parsed.lockOnMistake,
            durationSeconds: parsed.durationSeconds,
            audioUrl: parsed.audioUrl || parsedQ.audioUrl || '',
            hint: parsed.hint,
            mode: parsed.mode,
            ignoreDiacritics: parsed.ignoreDiacritics,
            allowRetry: parsed.allowRetry,
            maxRetries: parsed.maxRetries
          });
        }
        exNum++;
      }
      if (exercises.length > 0) {
        dictSubjects.push({
          id: 'dict-subj-' + (r + 1),
          subjectName: subjName,
          exercises: exercises
        });
      }
    }
  }
  return dictSubjects;
}

function parsePronunciationMetaGS(rawVal) {
  const s = String(rawVal || '').trim();
  const numMatch = s.match(/^\\s*(\\d+)/);
  const repeatCount = numMatch ? Math.max(1, parseInt(numMatch[1], 10)) : 1;
  let difficultyLevel = 'medium';
  if (s.indexOf('سهل') !== -1 || s.indexOf('easy') !== -1) difficultyLevel = 'easy';
  else if (s.indexOf('متقدم') !== -1 || s.indexOf('hard') !== -1 || s.indexOf('صارم') !== -1) difficultyLevel = 'hard';
  const durMatch = s.match(/(?:مدة\\s*[:：]?\\s*)?(\\d+)\\s*ثوان/);
  const maxRecordingSeconds = durMatch ? Math.max(2, parseInt(durMatch[1], 10)) : 5;
  let maxRetries = 3;
  const retryMatch = s.match(/(?:الإعادة|إعادة|اعادة|محاولات)\\s*[:：]?\\s*(-?\\d+)/);
  if (retryMatch) maxRetries = parseInt(retryMatch[1], 10);
  else if (s.indexOf('منع الإعادة') !== -1 || s.indexOf('ممنوع') !== -1) maxRetries = 0;
  else if (s.indexOf('غير محدود') !== -1 || s.indexOf('مفتوح') !== -1) maxRetries = -1;
  return {
    repeatCount: repeatCount,
    difficultyLevel: difficultyLevel,
    maxRecordingSeconds: maxRecordingSeconds,
    allowRetry: maxRetries !== 0,
    maxRetries: maxRetries
  };
}

function buildPronunciationMetaStringGS(c) {
  const repeatCount = Math.max(1, Number(c.repeatCount) || 1);
  const diff = c.difficultyLevel === 'easy' ? 'سهل' : (c.difficultyLevel === 'hard' ? 'متقدم' : 'متوسط');
  const dur = Math.max(2, Number(c.maxRecordingSeconds) || 5);
  const retryVal = c.allowRetry === false ? 0 : (c.maxRetries === undefined ? 3 : Number(c.maxRetries));
  const retryStr = retryVal < 0
    ? 'عدد الإعادة: غير محدود'
    : (retryVal === 0 ? 'منع الإعادة' : 'عدد الإعادة: ' + retryVal);
  return repeatCount + ' | مستوى: ' + diff + ' | ' + dur + ' ثواني | ' + retryStr;
}

function readAllPronunciationSubjectsGS(ss) {
  const lSheet = getLessonsSheetExact(ss);
  const lastR = lSheet.getLastRow();
  const lastC = Math.max(9, lSheet.getLastColumn());
  const subjects = [];
  if (lastR > 1) {
    const rows = lSheet.getRange(2, 1, lastR - 1, lastC).getValues();
    for (let r = 0; r < rows.length; r++) {
      const row = rows[r];
      const subjName = String(row[0] || '').trim();
      if (!subjName) continue;
      const cards = [];
      let cardNum = 1;
      for (let c = 1; c < row.length; c += 8) {
        const category = String(row[c] || '').trim();
        const imageUrl = String(row[c + 1] || '').trim();
        const audioUrl = String(row[c + 2] || '').trim();
        const autoReadText = String(row[c + 3] || '').trim();
        const word = String(row[c + 4] || '').trim();
        const meaning = String(row[c + 5] || '').trim();
        const makhrajTip = String(row[c + 6] || '').trim();
        const meta = parsePronunciationMetaGS(row[c + 7]);
        if (word || imageUrl || audioUrl || autoReadText) {
          cards.push({
            id: 'sheet-r' + (r + 2) + '-c' + c,
            cardNumber: cardNum,
            category: category || 'الكلمة',
            imageUrl: imageUrl,
            audioUrl: audioUrl,
            autoReadText: autoReadText,
            word: word || autoReadText,
            meaning: meaning,
            makhrajTip: makhrajTip,
            notes: makhrajTip,
            exampleSentence: autoReadText,
            repeatCount: meta.repeatCount,
            difficultyLevel: meta.difficultyLevel,
            maxRecordingSeconds: meta.maxRecordingSeconds,
            allowRetry: meta.allowRetry,
            maxRetries: meta.maxRetries
          });
        }
        cardNum++;
      }
      if (cards.length > 0) {
        subjects.push({
          id: 'pron-subj-' + (r + 1),
          subjectName: subjName,
          cards: cards
        });
      }
    }
  }
  return subjects;
}

// ---- Exact spoke-2 horizontal helpers for "صيد" / "اجابات صيد" ----
function ensureCatchHeadersGS(sheet, maxColNeeded) {
  const col1 = sheet.getRange(1, 1).getValue();
  if (!col1) {
    sheet.getRange(1, 1).setValue('موضوع الدرس').setBackground('#0369a1').setFontColor('#ffffff').setFontWeight('bold');
  }
  const targetMax = Math.max(sheet.getLastColumn(), maxColNeeded || 41);
  const totalEx = Math.ceil((targetMax - 1) / 4);
  for (let ex = 1; ex <= totalEx; ex++) {
    const startC = 2 + (ex - 1) * 4;
    if (sheet.getMaxColumns() < startC + 3) {
      sheet.insertColumnsAfter(sheet.getMaxColumns(), (startC + 3) - sheet.getMaxColumns());
    }
    if (!sheet.getRange(1, startC).getValue()) {
      sheet.getRange(1, startC, 1, 4).setValues([[
        'السؤال ' + ex,
        'الحروف والكلمات المشتتة ' + ex,
        'الإجابة الصحيحة ' + ex,
        'الإعدادات ' + ex
      ]]).setBackground('#0369a1').setFontColor('#ffffff').setFontWeight('bold');
    }
  }
}

function getCatchSheetExact(ss) {
  let sheet = ss.getSheetByName(CATCH_SHEET);
  if (!sheet) {
    const all = ss.getSheets();
    for (let i = 0; i < all.length; i++) {
      if (all[i].getName().trim() === CATCH_SHEET) {
        sheet = all[i];
        break;
      }
    }
  }
  if (!sheet) {
    sheet = ss.insertSheet(CATCH_SHEET);
  }
  ensureCatchHeadersGS(sheet, 41);
  sheet.setFrozenRows(1);
  return sheet;
}

function getCatchAnswersSheetExact(ss) {
  let sheet = ss.getSheetByName(CATCH_ANSWERS_SHEET);
  if (!sheet) {
    const all = ss.getSheets();
    for (let i = 0; i < all.length; i++) {
      if (all[i].getName().trim() === CATCH_ANSWERS_SHEET) {
        sheet = all[i];
        break;
      }
    }
  }
  if (!sheet) {
    sheet = ss.insertSheet(CATCH_ANSWERS_SHEET);
  }
  if (sheet.getLastRow() === 0) {
    const headers = ['وقت الإرسال', 'ID المشترك', 'اسم المشترك', 'موضوع الدرس', 'حالة الإنجاز'];
    for (let ex = 1; ex <= 20; ex++) {
      headers.push('تمرين ' + ex);
    }
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet.getRange(1, 1, 1, headers.length).setBackground('#0c4a6e').setFontColor('#ffffff').setFontWeight('bold');
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function parseCatchSettingsGS(rawStr) {
  const s = String(rawStr || '').trim();
  const durMatch = s.match(/(\\d+)\\s*ثوان/);
  const durationSeconds = durMatch ? Math.max(10, parseInt(durMatch[1], 10)) : 30;
  let maxRetries = 3;
  const retryMatch = s.match(/(?:الإعادة|إعادة|اعادة|محاولات)\\s*[:：]?\\s*(-?\\d+)/);
  if (retryMatch) maxRetries = parseInt(retryMatch[1], 10);
  else if (s.indexOf('منع الإعادة') !== -1) maxRetries = 0;
  else if (s.indexOf('غير محدود') !== -1) maxRetries = -1;
  let speed = 'normal';
  if (s.indexOf('بطيء') !== -1 || s.indexOf('slow') !== -1) speed = 'slow';
  else if (s.indexOf('سريع') !== -1 || s.indexOf('fast') !== -1) speed = 'fast';
  const inputMode = (s.indexOf('نقر فقط') !== -1 || s.indexOf('click_only') !== -1) ? 'click_only' : 'both';
  const lockOnMistake = s.indexOf('لا تراجع') !== -1 || s.indexOf('لا يمكن التراجع') !== -1;
  const ignoreDiacritics = s.indexOf('مع التشكيل') === -1;
  return {
    durationSeconds: durationSeconds,
    maxRetries: maxRetries,
    allowRetry: maxRetries !== 0,
    speed: speed,
    inputMode: inputMode,
    lockOnMistake: lockOnMistake,
    ignoreDiacritics: ignoreDiacritics
  };
}

function buildCatchSettingsStringGS(ex) {
  const inputStr = ex.inputMode === 'click_only' ? 'نقر فقط' : 'فأرة ولمس';
  const lockStr = ex.lockOnMistake ? 'لا تراجع' : 'إتاحة المحاولة';
  const speedStr = ex.speed === 'slow' ? 'سرعة: بطيء' : (ex.speed === 'fast' ? 'سرعة: سريع' : 'سرعة: متوسط');
  const retryVal = ex.allowRetry === false ? 0 : (ex.maxRetries === undefined ? 3 : Number(ex.maxRetries));
  const retryStr = retryVal < 0
    ? 'عدد الإعادة: غير محدود'
    : (retryVal === 0 ? 'منع الإعادة' : 'عدد الإعادة: ' + retryVal);
  const dur = Math.max(10, Number(ex.durationSeconds) || 30);
  const parts = [inputStr, lockStr, speedStr, retryStr, dur + ' ثواني'];
  if (ex.ignoreDiacritics === false) parts.push('مع التشكيل');
  return parts.join(' | ');
}

function readAllCatchSubjectsGS(ss) {
  const cSheet = getCatchSheetExact(ss);
  const lastR = cSheet.getLastRow();
  const lastC = Math.max(5, cSheet.getLastColumn());
  const out = [];
  if (lastR > 1) {
    const rows = cSheet.getRange(2, 1, lastR - 1, lastC).getValues();
    for (let r = 0; r < rows.length; r++) {
      const row = rows[r];
      const subjName = String(row[0] || '').trim();
      if (!subjName) continue;
      const exercises = [];
      let exNum = 1;
      for (let c = 1; c < row.length; c += 4) {
        const qRaw = String(row[c] || '').trim();
        const poolStr = String(row[c + 1] || '').trim();
        const ansStr = String(row[c + 2] || '').trim();
        const setStr = String(row[c + 3] || '').trim();
        if (qRaw || poolStr || ansStr) {
          const parsedQ = parseDictationQuestionGS(qRaw);
          const parsed = parseCatchSettingsGS(setStr);
          exercises.push({
            id: 'catch-ex-' + (r + 2) + '-' + exNum,
            exerciseNumber: exNum,
            questionText: parsedQ.text || ('تحدي الصيد ' + exNum),
            imageUrl: parsedQ.imageUrl || '',
            audioUrl: parsedQ.audioUrl || '',
            scrambledPool: poolStr || ansStr,
            targetText: ansStr || poolStr,
            settingsString: setStr,
            inputMode: parsed.inputMode,
            lockOnMistake: parsed.lockOnMistake,
            durationSeconds: parsed.durationSeconds,
            speed: parsed.speed,
            ignoreDiacritics: parsed.ignoreDiacritics,
            allowRetry: parsed.allowRetry,
            maxRetries: parsed.maxRetries
          });
        }
        exNum++;
      }
      if (exercises.length > 0) {
        out.push({
          id: 'catch-subj-' + (r + 1),
          subjectName: subjName,
          exercises: exercises
        });
      }
    }
  }
  return out;
}

// ---- Exact spoke-2 horizontal helpers for "ArabicLessons" / "answers 4" ----
const WRITING_SUB_HEADERS_GS = ['الفئة', 'رابط الصورة', 'عنوان الصورة', 'نص للقراءة الالية', 'عدد التكرار', 'المستوى', 'خطوات الحرف'];
const WRITING_ANSWER_SUB_HEADERS_GS = ['الفئة', 'النص', 'صورة التمرين', 'الدرجة (%)', 'تفاصيل'];

function ensureWritingHeadersGS(sheet, maxColNeeded) {
  if (!sheet.getRange(1, 1).getValue()) {
    sheet.getRange(1, 1).setValue('الموضوع').setBackground('#5b21b6').setFontColor('#ffffff').setFontWeight('bold');
  }
  const targetMax = Math.max(sheet.getLastColumn(), maxColNeeded || 29);
  const totalLessons = Math.ceil((targetMax - 1) / 7);
  for (let i = 1; i <= totalLessons; i++) {
    const startC = 2 + (i - 1) * 7;
    if (sheet.getMaxColumns() < startC + 6) {
      sheet.insertColumnsAfter(sheet.getMaxColumns(), (startC + 6) - sheet.getMaxColumns());
    }
    if (!sheet.getRange(1, startC).getValue()) {
      const hdr = WRITING_SUB_HEADERS_GS.map(function(h) { return 'الدرس ' + i + ' - ' + h; });
      sheet.getRange(1, startC, 1, 7).setValues([hdr]).setBackground('#ede9fe').setFontColor('#4c1d95').setFontWeight('bold');
    }
  }
}

function getWritingSheetExact(ss) {
  let sheet = ss.getSheetByName(WRITING_SHEET);
  if (!sheet) {
    const all = ss.getSheets();
    for (let i = 0; i < all.length; i++) {
      if (all[i].getName().trim().toLowerCase() === 'arabiclessons') {
        sheet = all[i];
        break;
      }
    }
  }
  if (!sheet) {
    sheet = ss.insertSheet(WRITING_SHEET);
  }
  ensureWritingHeadersGS(sheet, 29);
  sheet.setFrozenRows(1);
  return sheet;
}

function ensureAnswers4HeadersGS(sheet, maxColNeeded) {
  if (!sheet.getRange(1, 1).getValue()) {
    sheet.getRange(1, 1, 1, 5).setValues([['وقت الارسال', 'رقم تسجيل المشترك', 'اسم المشترك', 'موضوع الدرس', 'حالة الانجاز']])
      .setBackground('#4c1d95').setFontColor('#ffffff').setFontWeight('bold');
  }
  const targetMax = Math.max(sheet.getLastColumn(), maxColNeeded || 25);
  const totalBlocks = Math.ceil((targetMax - 5) / 5);
  for (let k = 1; k <= totalBlocks; k++) {
    const startC = 6 + (k - 1) * 5;
    if (sheet.getMaxColumns() < startC + 4) {
      sheet.insertColumnsAfter(sheet.getMaxColumns(), (startC + 4) - sheet.getMaxColumns());
    }
    if (!sheet.getRange(1, startC).getValue()) {
      const hdr = WRITING_ANSWER_SUB_HEADERS_GS.map(function(h) { return h + ' ' + k; });
      sheet.getRange(1, startC, 1, 5).setValues([hdr]).setBackground('#f5f3ff').setFontColor('#4c1d95').setFontWeight('bold');
    }
  }
}

function getAnswers4SheetExact(ss) {
  let sheet = ss.getSheetByName(WRITING_ANSWERS_SHEET);
  if (!sheet) {
    const all = ss.getSheets();
    for (let i = 0; i < all.length; i++) {
      if (all[i].getName().trim().toLowerCase() === 'answers 4') {
        sheet = all[i];
        break;
      }
    }
  }
  if (!sheet) {
    sheet = ss.insertSheet(WRITING_ANSWERS_SHEET);
  }
  ensureAnswers4HeadersGS(sheet, 25);
  sheet.setFrozenRows(1);
  return sheet;
}

function getARRewardsSheetExact(ss) {
  let sheet = ss.getSheetByName(WRITING_AR_REWARDS_SHEET);
  if (!sheet) {
    const all = ss.getSheets();
    for (let i = 0; i < all.length; i++) {
      if (all[i].getName().trim().toLowerCase() === 'ar rewards') {
        sheet = all[i];
        break;
      }
    }
  }
  if (!sheet) {
    sheet = ss.insertSheet(WRITING_AR_REWARDS_SHEET);
  }
  if (sheet.getLastRow() === 0) {
    const headers = ['المعرف', 'العنوان', 'من درجة', 'إلى درجة', 'التصميم الجاهز', 'رابط الصورة', 'الحجم', 'الإزاحة', 'مفعّل'];
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet.getRange(1, 1, 1, headers.length).setBackground('#1e293b').setFontColor('#f8fafc').setFontWeight('bold');
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function readWritingARRewardsGS(ss) {
  const arSheet = getARRewardsSheetExact(ss);
  const arData = arSheet.getDataRange().getValues();
  const rewards = [];
  for (let i = 1; i < arData.length; i++) {
    const row = arData[i];
    const id = String(row[0] || '').trim();
    const title = String(row[1] || '').trim();
    const presetId = String(row[4] || '').trim();
    const imageUrl = String(row[5] || '').trim();
    if (!id && !title && !presetId && !imageUrl) continue;
    rewards.push({
      id: id || ('tier_' + i),
      title: title,
      minScore: Number(row[2]) || 0,
      maxScore: row[3] !== '' && row[3] !== null && row[3] !== undefined ? Number(row[3]) : 100,
      presetId: presetId || undefined,
      imageUrl: imageUrl,
      scaleRatio: Number(row[6]) || 1.35,
      offsetYRatio: row[7] !== '' && row[7] !== null && row[7] !== undefined ? Number(row[7]) : -0.45,
      enabled: String(row[8] !== undefined ? row[8] : 'true').toLowerCase() !== 'false' && String(row[8]) !== '0'
    });
  }
  return rewards;
}

function parseWritingDifficultyMetaGS(rawLevel, rawRepeat) {
  const s = String(rawLevel || 'سهل').trim();
  const repStr = String(rawRepeat || '').trim();
  const numMatch = repStr.match(/^\\s*(\\d+)/);
  const repeatCount = numMatch ? Math.max(1, parseInt(numMatch[1], 10)) : 1;
  const hideDots = s.indexOf('بدون_نقاط') !== -1 || s.indexOf('إخفاء_النقاط') !== -1 || s.indexOf('no_dots') !== -1;
  const hideImage = s.indexOf('بدون_صورة') !== -1 || s.indexOf('اختبار_ذاكرة') !== -1 || s.indexOf('no_image') !== -1;
  let difficultyLevel = 'easy';
  if (s.indexOf('متقدم') !== -1 || s.indexOf('hard') !== -1 || s.indexOf('صعب') !== -1) difficultyLevel = 'hard';
  else if (s.indexOf('متوسط') !== -1 || s.indexOf('medium') !== -1 || s.indexOf('normal') !== -1) difficultyLevel = 'medium';
  const combined = s + ' ' + repStr;
  let maxRetries = 3;
  if (combined.indexOf('منع_الإعادة') !== -1 || combined.indexOf('منع الإعادة') !== -1 || combined.indexOf('منع_الاعادة') !== -1 || combined.indexOf('no_retry') !== -1) {
    maxRetries = 0;
  } else if (combined.indexOf('غير_محدود') !== -1 || combined.indexOf('غير محدود') !== -1 || combined.indexOf('إعادة_مفتوحة') !== -1 || combined.indexOf('unlimited') !== -1) {
    maxRetries = -1;
  } else {
    const rm = combined.match(/(?:الإعادة|إعادة|اعادة|محاولات|retry)\\s*[:：=]?\\s*(\\d+)/i);
    if (rm) maxRetries = Math.max(0, parseInt(rm[1], 10));
  }
  return {
    repeatCount: repeatCount,
    difficultyLevel: difficultyLevel,
    hideDots: hideDots,
    hideImage: hideImage,
    maxRetries: maxRetries,
    allowRetry: maxRetries !== 0
  };
}

function buildWritingDifficultyMetaGS(l) {
  const base = l.difficultyLevel === 'hard' ? 'متقدم' : (l.difficultyLevel === 'medium' ? 'متوسط' : 'سهل');
  const tags = [base];
  if (l.hideDots) tags.push('بدون_نقاط');
  if (l.hideImage) tags.push('بدون_صورة');
  const retryVal = l.allowRetry === false ? 0 : (l.maxRetries === undefined ? 3 : Number(l.maxRetries));
  if (retryVal === 0) tags.push('منع_الإعادة');
  else if (retryVal < 0) tags.push('غير_محدود');
  else tags.push('إعادة:' + retryVal);
  return tags.join(' | ');
}

function parseWritingStepsGS(raw) {
  const s = String(raw || '').trim();
  if (!s || (s.charAt(0) !== '[' && s.charAt(0) !== '{')) return [];
  try {
    const parsed = JSON.parse(s);
    if (Array.isArray(parsed)) return parsed;
    if (parsed && Array.isArray(parsed.steps)) return parsed.steps;
  } catch (err) {}
  return [];
}

function readAllWritingSubjectsGS(ss) {
  const ws = getWritingSheetExact(ss);
  const lastR = ws.getLastRow();
  const lastC = Math.max(8, ws.getLastColumn());
  const out = [];
  if (lastR > 1) {
    const rows = ws.getRange(2, 1, lastR - 1, lastC).getValues();
    for (let r = 0; r < rows.length; r++) {
      const row = rows[r];
      const subjName = String(row[0] || '').trim();
      if (!subjName) continue;
      const lessons = [];
      let lNum = 1;
      for (let c = 1; c < row.length; c += 7) {
        const category = String(row[c] || '').trim();
        const imageUrl = String(row[c + 1] || '').trim();
        const title = String(row[c + 2] || '').trim();
        const autoReadText = String(row[c + 3] || '').trim();
        const meta = parseWritingDifficultyMetaGS(row[c + 5], row[c + 4]);
        const strokeSteps = String(row[c + 6] || '').trim();
        const steps = parseWritingStepsGS(strokeSteps);
        if (title || imageUrl || autoReadText) {
          lessons.push({
            id: 'writing-r' + (r + 2) + '-l' + lNum,
            lessonNumber: lNum,
            category: category || 'حروف',
            imageUrl: imageUrl,
            title: title || autoReadText || ('درس ' + lNum),
            autoReadText: autoReadText || title,
            repeatCount: meta.repeatCount,
            difficultyLevel: meta.difficultyLevel,
            hideDots: meta.hideDots,
            hideImage: meta.hideImage,
            strokeSteps: strokeSteps,
            steps: steps,
            maxRetries: meta.maxRetries,
            allowRetry: meta.allowRetry
          });
        }
        lNum++;
      }
      if (lessons.length > 0) {
        out.push({
          id: 'writing-subj-' + (r + 1),
          subjectName: subjName,
          lessons: lessons
        });
      }
    }
  }
  return out;
}
${APPS_SCRIPT_MARKING_HELPERS}
${APPS_SCRIPT_PORTAL_HELPERS}
${APPS_SCRIPT_PDF_HELPERS}
${APPS_SCRIPT_STORE_HELPERS}
`;
}
