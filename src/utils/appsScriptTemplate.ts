export function buildGoogleAppsScriptCode(adminSecret = ''): string {
  const safeSecret = adminSecret.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
  return `/**
 * Google Apps Script Backend — Multimedia Flipbook Studio
 * ألصق هذا الكود في: الإضافات (Extensions) -> Apps Script داخل ملف Google Sheets جديد
 * ثم انشره: Deploy -> New deployment -> Web app -> Who has access: Anyone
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
  'pdfUrl',
  'direction',
  'published',
  'updatedAt'
];

const HOTSPOTS_HEADERS = [
  'id',
  'bookId',
  'pageNumber',
  'x',
  'y',
  'width',
  'height',
  'title',
  'badgeLabel',
  'kind',
  'indicatorStyle',
  'description',
  'imagesJson',
  'videoUrl',
  'audioUrl',
  'exerciseJson',
  'updatedAt'
];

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
    if (!row[0]) continue;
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
    defaultShowHotspots:
      map.defaultShowHotspots === undefined
        ? true
        : map.defaultShowHotspots === true || String(map.defaultShowHotspots).toLowerCase() === 'true',
    defaultDirection: String(map.defaultDirection || 'rtl') === 'ltr' ? 'ltr' : 'rtl',
    socialLinks: parseJsonSafe(map.socialLinksJson, []),
    updatedAt: String(map.updatedAt || '')
  };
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
          pdfUrl: String(b.pdfUrl || ''),
          direction: String(b.direction || 'rtl') === 'ltr' ? 'ltr' : 'rtl',
          published: b.published === true || String(b.published).toLowerCase() === 'true',
          updatedAt: String(b.updatedAt || '')
        };
      });
      return jsonResponse({ success: true, books: books, settings: readSettingsObject(ss) });
    }

    if (action === 'getBook') {
      const bookId = String(params.bookId || '').trim();
      if (!bookId) return jsonResponse({ success: false, error: 'Missing bookId' });

      const booksSheet = ensureSheet(ss, BOOKS_SHEET, BOOKS_HEADERS);
      const hotspotsSheet = ensureSheet(ss, HOTSPOTS_SHEET, HOTSPOTS_HEADERS);

      const allBooks = readSheetObjects(booksSheet);
      const found = allBooks.find(function (b) { return String(b.id) === bookId; });
      if (!found) {
        return jsonResponse({ success: false, error: 'الكتاب غير موجود في Google Sheets' });
      }

      const rawSpots = readSheetObjects(hotspotsSheet).filter(function (h) {
        return String(h.bookId) === bookId;
      });

      const hotspots = rawSpots.map(function (h) {
        const spot = {
          id: String(h.id),
          pageNumber: Number(h.pageNumber) || 1,
          x: Number(h.x) || 0,
          y: Number(h.y) || 0,
          width: Number(h.width) || 10,
          height: Number(h.height) || 10,
          title: String(h.title || ''),
          badgeLabel: String(h.badgeLabel || ''),
          kind: String(h.kind || 'rich'),
          indicatorStyle: String(h.indicatorStyle || 'badge'),
          description: String(h.description || ''),
          images: parseJsonSafe(h.imagesJson, []),
          videoUrl: String(h.videoUrl || ''),
          audioUrl: String(h.audioUrl || '')
        };
        const ex = parseJsonSafe(h.exerciseJson, null);
        if (ex) spot.exercise = ex;
        return spot;
      });

      return jsonResponse({
        success: true,
        settings: readSettingsObject(ss),
        book: {
          id: String(found.id),
          title: String(found.title || ''),
          subtitle: String(found.subtitle || ''),
          author: String(found.author || ''),
          pdfUrl: String(found.pdfUrl || ''),
          direction: String(found.direction || 'rtl') === 'ltr' ? 'ltr' : 'rtl',
          published: found.published === true || String(found.published).toLowerCase() === 'true',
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
      ensureSheet(ss, HOTSPOTS_SHEET, HOTSPOTS_HEADERS);
      ensureSheet(ss, SETTINGS_SHEET, SETTINGS_HEADERS);
      return jsonResponse({ success: true, message: 'تم تجهيز أوراق Books و Hotspots و Settings بنجاح' });
    }

    if (action === 'saveSettings') {
      const settings = body.settings || {};
      const sheet = ensureSheet(ss, SETTINGS_SHEET, SETTINGS_HEADERS);
      const now = new Date().toISOString();
      const entries = [
        ['siteTitle', String(settings.siteTitle || 'مكتبة الكتب التفاعلية'), now],
        ['logoUrl', String(settings.logoUrl || ''), now],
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
      const rowValues = [
        id,
        String(book.title || ''),
        String(book.subtitle || ''),
        String(book.author || ''),
        String(book.pdfUrl || ''),
        String(book.direction || 'rtl') === 'ltr' ? 'ltr' : 'rtl',
        Boolean(book.published),
        new Date().toISOString()
      ];

      const data = sheet.getDataRange().getValues();
      let targetRow = -1;
      for (let i = 1; i < data.length; i++) {
        if (String(data[i][0]) === id) {
          targetRow = i + 1;
          break;
        }
      }
      if (targetRow > 0) {
        sheet.getRange(targetRow, 1, 1, BOOKS_HEADERS.length).setValues([rowValues]);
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

      const hotspotsSheet = ensureSheet(ss, HOTSPOTS_SHEET, HOTSPOTS_HEADERS);
      const hData = hotspotsSheet.getDataRange().getValues();
      for (let i = hData.length - 1; i >= 1; i--) {
        if (String(hData[i][1]) === bookId) {
          hotspotsSheet.deleteRow(i + 1);
        }
      }
      return jsonResponse({ success: true });
    }

    if (action === 'saveHotspots') {
      const bookId = String(body.bookId || '').trim();
      const hotspots = Array.isArray(body.hotspots) ? body.hotspots : [];
      if (!bookId) return jsonResponse({ success: false, error: 'معرّف الكتاب مطلوب' });

      const sheet = ensureSheet(ss, HOTSPOTS_SHEET, HOTSPOTS_HEADERS);
      const data = sheet.getDataRange().getValues();
      for (let i = data.length - 1; i >= 1; i--) {
        if (String(data[i][1]) === bookId) {
          sheet.deleteRow(i + 1);
        }
      }

      const now = new Date().toISOString();
      if (hotspots.length > 0) {
        const rows = hotspots.map(function (h) {
          return [
            String(h.id || ''),
            bookId,
            Number(h.pageNumber) || 1,
            Number(h.x) || 0,
            Number(h.y) || 0,
            Number(h.width) || 10,
            Number(h.height) || 10,
            String(h.title || ''),
            String(h.badgeLabel || ''),
            String(h.kind || 'rich'),
            String(h.indicatorStyle || 'badge'),
            String(h.description || ''),
            JSON.stringify(h.images || []),
            String(h.videoUrl || ''),
            String(h.audioUrl || ''),
            h.exercise ? JSON.stringify(h.exercise) : '',
            now
          ];
        });
        sheet.getRange(sheet.getLastRow() + 1, 1, rows.length, HOTSPOTS_HEADERS.length).setValues(rows);
      }

      return jsonResponse({ success: true, savedCount: hotspots.length });
    }

    if (action === 'uploadMedia') {
      const fileName = String(body.fileName || ('media-' + Date.now())).replace(/[\\/:*?"<>|]/g, '_');
      const mimeType = String(body.mimeType || '').toLowerCase();
      const base64Data = String(body.base64Data || '');
      if (!base64Data || (mimeType.indexOf('image/') !== 0 && mimeType.indexOf('audio/') !== 0)) {
        return jsonResponse({ success: false, error: 'يُسمح برفع الصور والصوتيات فقط' });
      }

      const folderName = String(body.folderName || 'Flipbook_Media');
      const folders = DriveApp.getFoldersByName(folderName);
      const folder = folders.hasNext() ? folders.next() : DriveApp.createFolder(folderName);

      const bytes = Utilities.base64Decode(base64Data);
      const blob = Utilities.newBlob(bytes, mimeType, fileName);
      const file = folder.createFile(blob);
      file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
      const fileId = file.getId();

      return jsonResponse({
        success: true,
        fileId: fileId,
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
