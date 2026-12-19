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
 * Google Apps Script Backend — Multimedia Flipbook Studio
 * ألصق هذا الكود في: الإضافات (Extensions) -> Apps Script داخل ملف Google Sheets جديد
 * ثم انشره: Deploy -> New deployment -> Web app -> Who has access: Anyone
 *
 * مهم جداً لتفعيل رفع الملفات لـ Google Drive (لمرة واحدة فقط):
 * 1) من القائمة العلوية اختر الدالة authorizeDrive ثم اضغط تشغيل (Run) ووافق على الأذونات.
 * 2) الخطة البديلة إذا لم تظهر رسالة الأذونات: افتح إعدادات المشروع (الترس) ← فعّل
 *    "إظهار ملف بيان appsscript.json" ← أضف oauthScopes الخاصة بـ drive و spreadsheets.
 */

const ADMIN_SECRET = '${safeSecret}';
const BOOKS_SHEET = 'Books';
const HOTSPOTS_SHEET = 'Hotspots';
const SETTINGS_SHEET = 'Settings';

const SETTINGS_HEADERS = ['key', 'value', 'updatedAt'];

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

// الهيكل الأفقي الجديد: صف واحد لكل صفحة في الكتاب، والنقاط تُضاف أفقياً hotspot_1, hotspot_2, ...
const HOTSPOTS_BASE_HEADERS = ['bookId', 'pageNumber', 'updatedAt'];

/**
 * شغّل هذه الدالة يدوياً مرة واحدة من داخل محرر Apps Script لمنح صلاحية الكتابة الكاملة على Google Drive
 * (تُنشئ مجلد اختبار مؤقت ثم تنقله لسلة المهملات فوراً لإجبار Google على طلب صلاحية الكتابة الكاملة)
 */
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
  const headers = data[0];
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
    siteTitle: String(map.siteTitle || 'مكتبة الكتب التفاعلية'),
    logoUrl: String(map.logoUrl || ''),
    driveFolderId: String(map.driveFolderId || ''),
    spokeAppUrl: String(map.spokeAppUrl || ''),
    spokeSheetsUrl: String(map.spokeSheetsUrl || ''),
    defaultShowHotspots:
      map.defaultShowHotspots === undefined
        ? true
        : map.defaultShowHotspots === true || String(map.defaultShowHotspots).toLowerCase() === 'true',
    defaultDirection: String(map.defaultDirection || 'rtl') === 'ltr' ? 'ltr' : 'rtl',
    socialLinks: parseJsonSafe(map.socialLinksJson, []),
    updatedAt: String(map.updatedAt || '')
  };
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
        message: 'Connected to Multimedia Flipbook Sheet',
        hasBooksSheet: Boolean(booksSheet),
        hasHotspotsSheet: Boolean(hotspotsSheet),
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
      ensureSheet(ss, SETTINGS_SHEET, SETTINGS_HEADERS);
      return jsonResponse({ success: true, message: 'تم تجهيز أوراق Books و Hotspots (الأفقية) و Settings بنجاح' });
    }

    if (action === 'saveSettings') {
      const settings = body.settings || {};
      const sheet = ensureSheet(ss, SETTINGS_SHEET, SETTINGS_HEADERS);
      const now = new Date().toISOString();
      const entries = [
        ['siteTitle', String(settings.siteTitle || 'مكتبة الكتب التفاعلية'), now],
        ['logoUrl', String(settings.logoUrl || ''), now],
        ['driveFolderId', extractDriveFolderId(settings.driveFolderId || ''), now],
        ['spokeAppUrl', String(settings.spokeAppUrl || '').trim(), now],
        ['spokeSheetsUrl', String(settings.spokeSheetsUrl || '').trim(), now],
        ['defaultShowHotspots', settings.defaultShowHotspots !== false ? 'true' : 'false', now],
        ['defaultDirection', String(settings.defaultDirection || 'rtl') === 'ltr' ? 'ltr' : 'rtl', now],
        ['socialLinksJson', JSON.stringify(Array.isArray(settings.socialLinks) ? settings.socialLinks : []), now],
        ['updatedAt', now, now]
      ];
      if (sheet.getLastRow() > 1) {
        sheet.deleteRows(2, sheet.getLastRow() - 1);
      }
      sheet.getRange(2, 1, entries.length, SETTINGS_HEADERS.length).setValues(entries);
      return jsonResponse({ success: true, settings: readSettingsObject(ss) });
    }

    if (action === 'saveBook') {
      const book = body.book || {};
      const id = String(book.id || '').trim();
      if (!id) return jsonResponse({ success: false, error: 'معرّف الكتاب مطلوب' });

      const sheet = ensureSheet(ss, BOOKS_SHEET, BOOKS_HEADERS);
      const headers = sheet.getRange(1, 1, 1, Math.max(1, sheet.getLastColumn())).getValues()[0].map(String);
      const now = new Date().toISOString();
      const valueByHeader = {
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
      };
      const rowValues = headers.map(function (h) {
        return valueByHeader[h] !== undefined ? valueByHeader[h] : '';
      });

      const data = sheet.getDataRange().getValues();
      const idCol = Math.max(0, headers.indexOf('id'));
      let targetRow = -1;
      for (let i = 1; i < data.length; i++) {
        if (String(data[i][idCol]) === id) {
          targetRow = i + 1;
          break;
        }
      }
      if (targetRow > 0) {
        sheet.getRange(targetRow, 1, 1, headers.length).setValues([rowValues]);
      } else {
        sheet.appendRow(rowValues);
      }
      return jsonResponse({ success: true, id: id });
    }

    if (action === 'deleteBook') {
      const bookId = String(body.bookId || '').trim();
      if (!bookId) return jsonResponse({ success: false, error: 'معرّف الكتاب مطلوب' });

      const booksSheet = ensureSheet(ss, BOOKS_SHEET, BOOKS_HEADERS);
      const bData = booksSheet.getDataRange().getValues();
      for (let i = bData.length - 1; i >= 1; i--) {
        if (String(bData[i][0]) === bookId) {
          booksSheet.deleteRow(i + 1);
        }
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

    if (action === 'uploadMedia') {
      const rawName = String(body.fileName || ('media-' + Date.now()));
      const fileName = rawName.replace(/[\\\\/:*?"<>|]/g, '_');
      const mimeType = String(body.mimeType || '').toLowerCase();
      const base64Data = String(body.base64Data || '');
      const lowerName = fileName.toLowerCase();
      const is3d = lowerName.endsWith('.glb') || lowerName.endsWith('.gltf') || mimeType.indexOf('model/gltf') === 0;
      if (!base64Data || (mimeType.indexOf('image/') !== 0 && mimeType.indexOf('audio/') !== 0 && !is3d)) {
        return jsonResponse({ success: false, error: 'يُسمح برفع الصور والصوتيات وملفات GLB/GLTF فقط' });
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

    return jsonResponse({ success: false, error: 'Unknown POST action: ' + action });
  } catch (err) {
    return jsonResponse({ success: false, error: String(err) });
  }
}
`;
}
