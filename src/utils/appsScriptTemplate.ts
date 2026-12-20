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

const SETTINGS_HEADERS = ['key', 'value', 'updatedAt'];
const SETTINGS_AI_HEADERS = ['aiDateKey', 'aiConfigJson', 'aiDailyJson', 'aiSyncedAt']; // Columns D:G

const MATCHING_HEADERS = [
  'subjectName',
  'exerciseNumber',
  'questionText',
  'rightWords',
  'leftWords',
  'settingsJson',
  'updatedAt'
];

const MATCHING_ANSWERS_HEADERS = [
  'studentId',
  'studentName',
  'subjectName',
  'exerciseNumber',
  'totalPairs',
  'correctCount',
  'wrongCount',
  'percentage',
  'formulaString',
  'completionStatus',
  'modeDescription',
  'updatedAt'
];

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

    // ---- Word Matching exercises from ورقة "وصل" ----
    if (action === 'getMatchingExercises') {
      const sheet = ensureSheet(ss, MATCHING_SHEET, MATCHING_HEADERS);
      const rows = readSheetObjects(sheet);
      const bySubject = {};
      for (let i = 0; i < rows.length; i++) {
        const r = rows[i];
        const subjName = String(r.subjectName || '').trim();
        if (!subjName) continue;
        const exNum = Number(r.exerciseNumber) || 1;
        const rightArr = String(r.rightWords || '').split('|').map(function (s) { return s.trim(); }).filter(Boolean);
        const leftArr = String(r.leftWords || '').split('|').map(function (s) { return s.trim(); }).filter(Boolean);
        const pairLen = Math.min(rightArr.length, leftArr.length);
        const pairs = [];
        for (let p = 0; p < pairLen; p++) {
          pairs.push({ id: subjName + '-' + exNum + '-p-' + (p + 1), rightText: rightArr[p], leftText: leftArr[p] });
        }
        const cfg = parseJsonSafe(r.settingsJson, {});
        if (!bySubject[subjName]) {
          bySubject[subjName] = { id: subjName, subjectName: subjName, exercises: [] };
        }
        bySubject[subjName].exercises.push({
          id: subjName + '-' + exNum,
          exerciseNumber: exNum,
          questionText: String(r.questionText || ''),
          pairs: pairs,
          inputMode: cfg.inputMode === 'voice_only' ? 'voice_only' : 'both',
          durationSeconds: Number(cfg.durationSeconds) || 0,
          lockOnMistake: Boolean(cfg.lockOnMistake),
          showMistakeFeedback: cfg.showMistakeFeedback !== false,
          allowRetry: cfg.allowRetry !== false,
          maxRetries: cfg.maxRetries !== undefined ? Number(cfg.maxRetries) : 3
        });
      }
      const subjects = Object.keys(bySubject).map(function (k) {
        bySubject[k].exercises.sort(function (a, b) { return a.exerciseNumber - b.exerciseNumber; });
        return bySubject[k];
      });
      return jsonResponse({ success: true, subjects: subjects });
    }

    return jsonResponse({ success: false, error: 'Unknown action: ' + action });
  } catch (err) {
    return jsonResponse({ success: false, error: String(err) });
  }
}

function doPost(e) {
  try {
    const body = JSON.parse((e && e.postData && e.postData.contents) ? e.postData.contents : '{}');
    if (ADMIN_SECRET && String(body.secret || '') !== ADMIN_SECRET) {
      return jsonResponse({ success: false, error: 'كلمة سر المزامنة غير مطابقة (SHEETS_ADMIN_SECRET)' });
    }

    const ss = SpreadsheetApp.getActiveSpreadsheet();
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
      ensureSheet(ss, MATCHING_SHEET, MATCHING_HEADERS);
      ensureSheet(ss, MATCHING_ANSWERS_SHEET, MATCHING_ANSWERS_HEADERS);
      return jsonResponse({
        success: true,
        message: 'تم تجهيز كل الأوراق بنجاح (Books, Hotspots, Settings مع أعمدة D:G لمراقب الذكاء، ID registrants، فيديو_*، وصل، answers 2)'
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

    // ---- Word Matching CRUD ("وصل" & "answers 2") ----
    if (action === 'saveMatchingExercise') {
      const subjName = String(body.subjectName || '').trim();
      const ex = body.exercise || {};
      const exNum = Number(ex.exerciseNumber) || 1;
      const pairs = Array.isArray(ex.pairs) ? ex.pairs : [];
      if (!subjName || pairs.length === 0) {
        return jsonResponse({ success: false, error: 'اسم الموضوع والأزواج مطلوبة' });
      }
      const sheet = ensureSheet(ss, MATCHING_SHEET, MATCHING_HEADERS);
      const headers = sheet.getRange(1, 1, 1, Math.max(1, sheet.getLastColumn())).getValues()[0].map(String);
      const rightWords = pairs.map(function (p) { return String(p.rightText || '').trim(); }).filter(Boolean).join(' | ');
      const leftWords = pairs.map(function (p) { return String(p.leftText || '').trim(); }).filter(Boolean).join(' | ');
      const settingsJson = JSON.stringify({
        inputMode: ex.inputMode === 'voice_only' ? 'voice_only' : 'both',
        durationSeconds: Number(ex.durationSeconds) || 0,
        lockOnMistake: Boolean(ex.lockOnMistake),
        showMistakeFeedback: ex.showMistakeFeedback !== false,
        allowRetry: ex.allowRetry !== false,
        maxRetries: ex.maxRetries !== undefined ? Number(ex.maxRetries) : 3
      });
      upsertRowByKeys(
        sheet,
        headers,
        [
          { header: 'subjectName', value: subjName },
          { header: 'exerciseNumber', value: String(exNum) }
        ],
        {
          subjectName: subjName,
          exerciseNumber: exNum,
          questionText: String(ex.questionText || ''),
          rightWords: rightWords,
          leftWords: leftWords,
          settingsJson: settingsJson,
          updatedAt: new Date().toISOString()
        }
      );
      const allRows = readSheetObjects(sheet);
      const bySubject = {};
      for (let i = 0; i < allRows.length; i++) {
        const r = allRows[i];
        const sn = String(r.subjectName || '').trim();
        if (!sn) continue;
        const en = Number(r.exerciseNumber) || 1;
        const rArr = String(r.rightWords || '').split('|').map(function (s) { return s.trim(); }).filter(Boolean);
        const lArr = String(r.leftWords || '').split('|').map(function (s) { return s.trim(); }).filter(Boolean);
        const pl = Math.min(rArr.length, lArr.length);
        const ps = [];
        for (let p = 0; p < pl; p++) ps.push({ id: sn + '-' + en + '-p-' + (p + 1), rightText: rArr[p], leftText: lArr[p] });
        const cfg = parseJsonSafe(r.settingsJson, {});
        if (!bySubject[sn]) bySubject[sn] = { id: sn, subjectName: sn, exercises: [] };
        bySubject[sn].exercises.push({
          id: sn + '-' + en,
          exerciseNumber: en,
          questionText: String(r.questionText || ''),
          pairs: ps,
          inputMode: cfg.inputMode === 'voice_only' ? 'voice_only' : 'both',
          durationSeconds: Number(cfg.durationSeconds) || 0,
          lockOnMistake: Boolean(cfg.lockOnMistake),
          showMistakeFeedback: cfg.showMistakeFeedback !== false,
          allowRetry: cfg.allowRetry !== false,
          maxRetries: cfg.maxRetries !== undefined ? Number(cfg.maxRetries) : 3
        });
      }
      return jsonResponse({
        success: true,
        subjects: Object.keys(bySubject).map(function (k) {
          bySubject[k].exercises.sort(function (a, b) { return a.exerciseNumber - b.exerciseNumber; });
          return bySubject[k];
        })
      });
    }

    if (action === 'deleteMatchingExercise') {
      const subjName = String(body.subjectName || '').trim();
      const exNum = String(body.exerciseNumber || '').trim();
      const sheet = ensureSheet(ss, MATCHING_SHEET, MATCHING_HEADERS);
      const data = sheet.getDataRange().getValues();
      const headers = data[0].map(String);
      const sCol = Math.max(0, headers.indexOf('subjectName'));
      const eCol = Math.max(1, headers.indexOf('exerciseNumber'));
      for (let i = data.length - 1; i >= 1; i--) {
        if (String(data[i][sCol]).trim() === subjName && String(data[i][eCol]).trim() === exNum) {
          sheet.deleteRow(i + 1);
        }
      }
      const allRows = readSheetObjects(sheet);
      const bySubject = {};
      for (let i = 0; i < allRows.length; i++) {
        const r = allRows[i];
        const sn = String(r.subjectName || '').trim();
        if (!sn) continue;
        const en = Number(r.exerciseNumber) || 1;
        const rArr = String(r.rightWords || '').split('|').map(function (s) { return s.trim(); }).filter(Boolean);
        const lArr = String(r.leftWords || '').split('|').map(function (s) { return s.trim(); }).filter(Boolean);
        const pl = Math.min(rArr.length, lArr.length);
        const ps = [];
        for (let p = 0; p < pl; p++) ps.push({ id: sn + '-' + en + '-p-' + (p + 1), rightText: rArr[p], leftText: lArr[p] });
        const cfg = parseJsonSafe(r.settingsJson, {});
        if (!bySubject[sn]) bySubject[sn] = { id: sn, subjectName: sn, exercises: [] };
        bySubject[sn].exercises.push({
          id: sn + '-' + en,
          exerciseNumber: en,
          questionText: String(r.questionText || ''),
          pairs: ps,
          inputMode: cfg.inputMode === 'voice_only' ? 'voice_only' : 'both',
          durationSeconds: Number(cfg.durationSeconds) || 0,
          lockOnMistake: Boolean(cfg.lockOnMistake),
          showMistakeFeedback: cfg.showMistakeFeedback !== false,
          allowRetry: cfg.allowRetry !== false,
          maxRetries: cfg.maxRetries !== undefined ? Number(cfg.maxRetries) : 3
        });
      }
      return jsonResponse({
        success: true,
        subjects: Object.keys(bySubject).map(function (k) {
          bySubject[k].exercises.sort(function (a, b) { return a.exerciseNumber - b.exerciseNumber; });
          return bySubject[k];
        })
      });
    }

    if (action === 'getMatchingAnswers') {
      const filterStudent = String(body.studentId || '').trim();
      const sheet = ensureSheet(ss, MATCHING_ANSWERS_SHEET, MATCHING_ANSWERS_HEADERS);
      const rows = readSheetObjects(sheet);
      const history = rows
        .map(function (r) {
          return {
            studentId: String(r.studentId || '').trim(),
            studentName: String(r.studentName || '').trim(),
            subjectName: String(r.subjectName || '').trim(),
            exerciseNumber: Number(r.exerciseNumber) || 1,
            totalPairs: Number(r.totalPairs) || 0,
            correctCount: Number(r.correctCount) || 0,
            wrongCount: Number(r.wrongCount) || 0,
            percentage: Number(r.percentage) || 0,
            formulaString: String(r.formulaString || ''),
            completionStatus: String(r.completionStatus || ''),
            modeDescription: String(r.modeDescription || ''),
            updatedAt: String(r.updatedAt || '')
          };
        })
        .filter(function (h) { return !filterStudent || h.studentId === filterStudent; })
        .reverse();
      return jsonResponse({ success: true, history: history });
    }

    if (action === 'submitMatchingAnswer') {
      const studentId = String(body.studentId || '').trim();
      const subjectName = String(body.subjectName || '').trim();
      const exerciseNumber = Number(body.exerciseNumber) || 1;
      if (!studentId || !subjectName) {
        return jsonResponse({ success: false, error: 'بيانات المشترك والموضوع مطلوبة' });
      }
      const sheet = ensureSheet(ss, MATCHING_ANSWERS_SHEET, MATCHING_ANSWERS_HEADERS);
      const completed = Number(body.completedCountInSubject) || 1;
      const totalEx = Math.max(1, Number(body.totalExercisesInSubject) || 1);
      const overallPct = Number(body.overallPercentage) || Number(body.percentage) || 0;
      const completionStatus = completed >= totalEx
        ? 'مكتمل (' + completed + ' من ' + totalEx + ' تمارين) - النسبة: ' + overallPct + '%'
        : 'جاري الإنجاز (' + completed + ' من ' + totalEx + ' تمارين) - النسبة التراكمية: ' + overallPct + '%';
      sheet.appendRow([
        studentId,
        String(body.studentName || ''),
        subjectName,
        exerciseNumber,
        Number(body.totalPairs) || 0,
        Number(body.correctCount) || 0,
        Number(body.wrongCount) || 0,
        Number(body.percentage) || 0,
        String(body.formulaString || ''),
        completionStatus,
        String(body.modeDescription || ''),
        new Date().toISOString()
      ]);
      return jsonResponse({ success: true, completionStatus: completionStatus });
    }

    return jsonResponse({ success: false, error: 'Unknown POST action: ' + action });
  } catch (err) {
    return jsonResponse({ success: false, error: String(err) });
  }
}
`;
}
