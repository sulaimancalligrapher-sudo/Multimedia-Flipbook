/**
 * Modular Google Apps Script handlers for Public Portal, Home Content & Self-Registration.
 * Sheets managed (exact spoke-2 style):
 * - محتوى_الرئيسية (Home content blocks + navbar controls + UI texts)
 * - إعدادات_البوابة (Public portal settings, sections, items & blocked contacts)
 * - أسئلة_التسجيل (Dynamic registration questions)
 * - طلبات_التسجيل (Submitted student registrations; approved ones create a row in ID registrants)
 * - طلبات_البرامج (Submitted program enrollment requests)
 */

export const APPS_SCRIPT_PORTAL_CONSTANTS = String.raw`
const HOME_CONTENT_SHEET = 'محتوى_الرئيسية';
const HOME_CONTENT_HEADERS = ['key', 'value', 'updatedAt'];
const PORTAL_DATA_SHEET = 'إعدادات_البوابة';
const PORTAL_DATA_HEADERS = ['key', 'value', 'updatedAt'];
const REG_QUESTIONS_SHEET = 'أسئلة_التسجيل';
const REG_QUESTIONS_HEADERS = ['key', 'value', 'updatedAt'];
const REG_SUBMISSIONS_SHEET = 'طلبات_التسجيل';
const REG_SUBMISSIONS_HEADERS = [
  'id',
  'stage',
  'studentName',
  'phone',
  'email',
  'country',
  'preferredLang',
  'assignedStudentId',
  'assignedProgramId',
  'assignedClassroomId',
  'answersJson',
  'attachmentsJson',
  'adminNotes',
  'submittedAt',
  'updatedAt'
];
const PROGRAM_REQUESTS_SHEET = 'طلبات_البرامج';
const PROGRAM_REQUESTS_HEADERS = [
  'id',
  'status',
  'studentId',
  'studentName',
  'phone',
  'email',
  'programId',
  'programTitle',
  'message',
  'adminNotes',
  'createdAt',
  'updatedAt'
];
`;

export const APPS_SCRIPT_PORTAL_INIT = String.raw`
      ensureSheet(ss, HOME_CONTENT_SHEET, HOME_CONTENT_HEADERS);
      ensureSheet(ss, PORTAL_DATA_SHEET, PORTAL_DATA_HEADERS);
      ensureSheet(ss, REG_QUESTIONS_SHEET, REG_QUESTIONS_HEADERS);
      ensureSheet(ss, REG_SUBMISSIONS_SHEET, REG_SUBMISSIONS_HEADERS);
      ensureSheet(ss, PROGRAM_REQUESTS_SHEET, PROGRAM_REQUESTS_HEADERS);
`;

export const APPS_SCRIPT_PORTAL_GET_HANDLERS = String.raw`
    // ---- Public Portal, Home Content & Registration GET Actions ----
    if (action === 'get_home_content') {
      const blocks = readPortalJsonKVGS(ss, HOME_CONTENT_SHEET, HOME_CONTENT_HEADERS, 'blocks_json', []);
      return jsonResponse({ success: true, homeContentHandled: true, blocks: Array.isArray(blocks) ? blocks : [] });
    }

    if (action === 'get_portal_data') {
      const data = readPortalJsonKVGS(ss, PORTAL_DATA_SHEET, PORTAL_DATA_HEADERS, 'portal_data_json', null);
      return jsonResponse({ success: true, portalHandled: true, data: data || {} });
    }

    if (action === 'get_registration_questions') {
      const questions = readPortalJsonKVGS(ss, REG_QUESTIONS_SHEET, REG_QUESTIONS_HEADERS, 'questions_json', []);
      return jsonResponse({ success: true, portalHandled: true, questions: Array.isArray(questions) ? questions : [] });
    }

    if (action === 'get_portal_registrants') {
      return jsonResponse({ success: true, registrants: readAllPortalRegistrantsGS(ss) });
    }

    if (action === 'get_registration_submissions') {
      return jsonResponse({ success: true, portalHandled: true, submissions: readAllRegSubmissionsGS(ss) });
    }

    if (action === 'get_program_requests') {
      return jsonResponse({ success: true, portalHandled: true, requests: readAllProgramRequestsGS(ss) });
    }
`;

export const APPS_SCRIPT_PORTAL_POST_HANDLERS = String.raw`
    // ---- Public Portal, Home Content & Registration POST Actions ----
    if (action === 'get_home_content') {
      const blocks = readPortalJsonKVGS(ss, HOME_CONTENT_SHEET, HOME_CONTENT_HEADERS, 'blocks_json', []);
      return jsonResponse({ success: true, homeContentHandled: true, blocks: Array.isArray(blocks) ? blocks : [] });
    }

    if (action === 'save_home_content') {
      const blocks = Array.isArray(body.blocks) ? body.blocks : [];
      writePortalJsonKVGS(ss, HOME_CONTENT_SHEET, HOME_CONTENT_HEADERS, 'blocks_json', blocks);
      return jsonResponse({
        success: true,
        homeContentSaved: true,
        message: 'تم حفظ ومزامنة محتوى الصفحة الرئيسية في ورقة محتوى_الرئيسية بنجاح!'
      });
    }

    if (action === 'get_portal_data') {
      const data = readPortalJsonKVGS(ss, PORTAL_DATA_SHEET, PORTAL_DATA_HEADERS, 'portal_data_json', null);
      return jsonResponse({ success: true, portalHandled: true, data: data || {} });
    }

    if (action === 'save_portal_data') {
      const data = body.data || {};
      writePortalJsonKVGS(ss, PORTAL_DATA_SHEET, PORTAL_DATA_HEADERS, 'portal_data_json', data);
      return jsonResponse({
        success: true,
        portalHandled: true,
        message: 'تم حفظ إعدادات ومحتوى الصفحة العامة في ورقة إعدادات_البوابة بنجاح!'
      });
    }

    if (action === 'get_registration_questions') {
      const questions = readPortalJsonKVGS(ss, REG_QUESTIONS_SHEET, REG_QUESTIONS_HEADERS, 'questions_json', []);
      return jsonResponse({ success: true, portalHandled: true, questions: Array.isArray(questions) ? questions : [] });
    }

    if (action === 'save_registration_questions') {
      const questions = Array.isArray(body.questions) ? body.questions : [];
      writePortalJsonKVGS(ss, REG_QUESTIONS_SHEET, REG_QUESTIONS_HEADERS, 'questions_json', questions);
      return jsonResponse({
        success: true,
        portalHandled: true,
        message: 'تم حفظ أسئلة التسجيل في ورقة أسئلة_التسجيل بنجاح!'
      });
    }

    if (action === 'upload_portal_file') {
      const base64Data = String(body.base64Data || '');
      if (!base64Data) {
        return jsonResponse({ success: false, portalHandled: true, error: 'لا توجد بيانات ملف للرفع.' });
      }
      const mimeType = String(body.mimeType || 'image/png');
      const fileName = String(body.fileName || ('portal_' + Date.now()));
      const url = uploadPortalBase64ToDriveGS(ss, base64Data, mimeType, fileName);
      return jsonResponse({ success: true, portalHandled: true, url: url });
    }

    if (action === 'submit_portal_registration') {
      const sheet = ensureSheet(ss, REG_SUBMISSIONS_SHEET, REG_SUBMISSIONS_HEADERS);
      const now = new Date().toISOString();
      const sub = body.submission || body || {};
      const recId = String(sub.id || ('reg_' + Date.now()));
      const studentName = String(sub.studentName || sub.name || '').trim();
      const phone = String(sub.phone || '').trim();
      const email = String(sub.email || '').trim();
      const country = String(sub.country || '').trim();
      const preferredLang = String(sub.preferredLang || 'ar').trim();
      const answers = sub.answers || {};
      const attachments = Array.isArray(sub.attachments) ? sub.attachments : [];
      upsertRowByKeys(
        sheet,
        REG_SUBMISSIONS_HEADERS,
        [{ header: 'id', value: recId }],
        {
          id: recId,
          stage: String(sub.stage || 'stage1_default'),
          studentName: studentName,
          phone: phone,
          email: email,
          country: country,
          preferredLang: preferredLang,
          assignedStudentId: String(sub.assignedStudentId || '').trim(),
          assignedProgramId: String(sub.assignedProgramId || '').trim(),
          assignedClassroomId: String(sub.assignedClassroomId || '').trim(),
          answersJson: JSON.stringify(answers),
          attachmentsJson: JSON.stringify(attachments),
          adminNotes: String(sub.adminNotes || ''),
          submittedAt: String(sub.submittedAt || now),
          updatedAt: now
        }
      );
      return jsonResponse({
        success: true,
        portalHandled: true,
        submissionId: recId,
        assignedStudentId: String(sub.assignedStudentId || '').trim(),
        message: 'تم إرسال طلب التسجيل بنجاح! سيتم مراجعته والتواصل معك.'
      });
    }

    if (action === 'get_registration_submissions') {
      return jsonResponse({ success: true, portalHandled: true, submissions: readAllRegSubmissionsGS(ss) });
    }

    if (action === 'transfer_registration_stage') {
      const sheet = ensureSheet(ss, REG_SUBMISSIONS_SHEET, REG_SUBMISSIONS_HEADERS);
      const recId = String(body.submissionId || body.id || '').trim();
      const targetStage = String(body.targetStage || body.stage || 'stage2_assigned').trim();
      const assignedProgramId = String(body.programId || body.assignedProgramId || '').trim();
      const assignedClassroomId = String(body.classroomId || body.assignedClassroomId || '').trim();
      let assignedStudentId = String(body.studentId || body.assignedStudentId || '').trim();
      const all = readAllRegSubmissionsGS(ss);
      let target = null;
      for (let i = 0; i < all.length; i++) {
        if (all[i].id === recId) { target = all[i]; break; }
      }
      if (!target) {
        return jsonResponse({ success: false, portalHandled: true, error: 'الطلب غير موجود.' });
      }
      if (targetStage === 'stage2_assigned' && !assignedStudentId) {
        assignedStudentId = target.assignedStudentId || generateNextStudentIdGS(ss);
      }
      if (targetStage === 'stage2_assigned' && assignedStudentId) {
        const regSheet = ensureSheet(ss, REGISTRANTS_SHEET, REGISTRANTS_HEADERS);
        upsertRowByKeys(
          regSheet,
          REGISTRANTS_HEADERS,
          [{ header: 'ID', value: assignedStudentId }],
          {
            ID: assignedStudentId,
            Name: target.studentName,
            Status: 'مفعل',
            MaxDevices: '2',
            DevicesJSON: '[]',
            RequireLocation: 'لا',
            ProgramId: assignedProgramId,
            ClassroomId: assignedClassroomId,
            Email: target.email || '',
            PreferredLang: target.preferredLang || 'ar'
          }
        );
      }
      const now = new Date().toISOString();
      upsertRowByKeys(
        sheet,
        REG_SUBMISSIONS_HEADERS,
        [{ header: 'id', value: recId }],
        {
          id: recId,
          stage: targetStage,
          studentName: target.studentName,
          phone: target.phone,
          email: target.email,
          country: target.country,
          preferredLang: target.preferredLang,
          assignedStudentId: assignedStudentId,
          assignedProgramId: assignedProgramId,
          assignedClassroomId: assignedClassroomId,
          answersJson: JSON.stringify(target.answers || {}),
          attachmentsJson: JSON.stringify(target.attachments || []),
          adminNotes: String(body.adminNotes !== undefined ? body.adminNotes : target.adminNotes || ''),
          submittedAt: target.submittedAt || now,
          updatedAt: now
        }
      );
      return jsonResponse({
        success: true,
        portalHandled: true,
        studentId: assignedStudentId,
        message: targetStage === 'stage2_assigned'
          ? ('تم اعتماد المشترك وإضافته في ID registrants برقم: ' + assignedStudentId)
          : 'تم تحديث حالة الطلب بنجاح.'
      });
    }

    if (action === 'delete_registration_submission') {
      const recId = String(body.submissionId || body.id || '').trim();
      deleteSheetRowByIdGS(ensureSheet(ss, REG_SUBMISSIONS_SHEET, REG_SUBMISSIONS_HEADERS), 'id', recId);
      return jsonResponse({ success: true, portalHandled: true });
    }

    if (action === 'submit_program_request') {
      const sheet = ensureSheet(ss, PROGRAM_REQUESTS_SHEET, PROGRAM_REQUESTS_HEADERS);
      const now = new Date().toISOString();
      const reqObj = body.request || body || {};
      const recId = String(reqObj.id || ('preq_' + Date.now()));
      upsertRowByKeys(
        sheet,
        PROGRAM_REQUESTS_HEADERS,
        [{ header: 'id', value: recId }],
        {
          id: recId,
          status: 'pending',
          studentId: String(reqObj.studentId || '').trim(),
          studentName: String(reqObj.studentName || reqObj.name || '').trim(),
          phone: String(reqObj.phone || '').trim(),
          email: String(reqObj.email || '').trim(),
          programId: String(reqObj.programId || '').trim(),
          programTitle: String(reqObj.programTitle || '').trim(),
          message: String(reqObj.message || reqObj.notes || '').trim(),
          adminNotes: '',
          createdAt: now,
          updatedAt: now
        }
      );
      return jsonResponse({
        success: true,
        portalHandled: true,
        requestId: recId,
        message: 'تم إرسال طلب الانضمام إلى البرنامج بنجاح!'
      });
    }

    if (action === 'get_program_requests') {
      return jsonResponse({ success: true, portalHandled: true, requests: readAllProgramRequestsGS(ss) });
    }

    if (action === 'update_program_request_status') {
      const sheet = ensureSheet(ss, PROGRAM_REQUESTS_SHEET, PROGRAM_REQUESTS_HEADERS);
      const recId = String(body.requestId || body.id || '').trim();
      const status = String(body.status || 'approved').trim();
      const all = readAllProgramRequestsGS(ss);
      let target = null;
      for (let i = 0; i < all.length; i++) {
        if (all[i].id === recId) { target = all[i]; break; }
      }
      if (!target) {
        return jsonResponse({ success: false, portalHandled: true, error: 'طلب البرنامج غير موجود.' });
      }
      upsertRowByKeys(
        sheet,
        PROGRAM_REQUESTS_HEADERS,
        [{ header: 'id', value: recId }],
        {
          id: target.id,
          status: status,
          studentId: target.studentId,
          studentName: target.studentName,
          phone: target.phone,
          email: target.email,
          programId: target.programId,
          programTitle: target.programTitle,
          message: target.message,
          adminNotes: String(body.adminNotes !== undefined ? body.adminNotes : target.adminNotes || ''),
          createdAt: target.createdAt,
          updatedAt: new Date().toISOString()
        }
      );
      return jsonResponse({ success: true, portalHandled: true });
    }

    if (action === 'delete_program_request') {
      const recId = String(body.requestId || body.id || '').trim();
      deleteSheetRowByIdGS(ensureSheet(ss, PROGRAM_REQUESTS_SHEET, PROGRAM_REQUESTS_HEADERS), 'id', recId);
      return jsonResponse({ success: true, portalHandled: true });
    }

    if (action === 'translate_portal_text') {
      const text = String(body.text || '').trim();
      const sourceLang = String(body.sourceLang || 'ar').trim();
      const targetLang = String(body.targetLang || 'en').trim();
      if (!text || sourceLang === targetLang) {
        return jsonResponse({ success: true, translatedText: text });
      }
      try {
        const translatedText = LanguageApp.translate(text, sourceLang, targetLang);
        return jsonResponse({ success: true, translatedText: translatedText });
      } catch (err) {
        return jsonResponse({ success: false, error: String(err), translatedText: text });
      }
    }

    if (action === 'diagnose_email_status') {
      return jsonResponse({
        success: true,
        emailSupported: true,
        quotaRemaining: MailApp.getRemainingDailyQuota ? MailApp.getRemainingDailyQuota() : 100
      });
    }

    if (action === 'test_welcome_email' || action === 'send_custom_email') {
      const to = String(body.to || body.email || '').trim();
      const subject = String(body.subject || 'رسالة من المنصة').trim();
      const htmlBody = String(body.htmlBody || body.body || '').trim();
      if (!to) return jsonResponse({ success: false, error: 'البريد الإلكتروني مطلوب.' });
      try {
        MailApp.sendEmail({ to: to, subject: subject, htmlBody: htmlBody || subject });
        return jsonResponse({ success: true, message: 'تم إرسال البريد بنجاح!' });
      } catch (err) {
        return jsonResponse({ success: false, error: String(err) });
      }
    }
`;

export const APPS_SCRIPT_PORTAL_HELPERS = String.raw`
function readPortalJsonKVGS(ss, sheetName, headers, key, fallback) {
  const sheet = ensureSheet(ss, sheetName, headers);
  const rows = readSheetObjects(sheet);
  for (let i = 0; i < rows.length; i++) {
    if (String(rows[i].key || '').trim() === key) {
      return parseJsonSafe(rows[i].value, fallback);
    }
  }
  return fallback;
}

function writePortalJsonKVGS(ss, sheetName, headers, key, value) {
  const sheet = ensureSheet(ss, sheetName, headers);
  upsertRowByKeys(
    sheet,
    headers,
    [{ header: 'key', value: key }],
    { key: key, value: JSON.stringify(value), updatedAt: new Date().toISOString() }
  );
}

function uploadPortalBase64ToDriveGS(ss, dataUrlOrBase64, mimeType, fileName) {
  const raw = String(dataUrlOrBase64 || '');
  let actualMime = mimeType || 'application/octet-stream';
  let base64 = raw;
  const match = raw.match(/^data:([^;]+);base64,(.+)$/);
  if (match) {
    actualMime = match[1];
    base64 = match[2];
  }
  const bytes = Utilities.base64Decode(base64);
  const blob = Utilities.newBlob(bytes, actualMime, fileName);
  const folders = DriveApp.getFoldersByName('Flipbook_Portal_Media');
  const folder = folders.hasNext() ? folders.next() : DriveApp.createFolder('Flipbook_Portal_Media');
  const file = folder.createFile(blob);
  try {
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  } catch (err) {}
  const id = file.getId();
  return actualMime.indexOf('image/') === 0
    ? ('https://lh3.googleusercontent.com/d/' + id)
    : ('https://drive.google.com/uc?export=view&id=' + id);
}

function readAllPortalRegistrantsGS(ss) {
  const sheet = ss.getSheetByName(REGISTRANTS_SHEET);
  if (!sheet || sheet.getLastRow() <= 1) return [];
  return readSheetObjects(sheet).map(function (r) {
    return {
      id: String(r.ID || '').trim(),
      name: String(r.Name || '').trim(),
      status: String(r.Status || '').trim(),
      programId: String(r.ProgramId || '').trim(),
      classroomId: String(r.ClassroomId || '').trim(),
      email: String(r.Email || '').trim(),
      photoUrl: String(r.PhotoUrl || '').trim(),
      preferredLang: String(r.PreferredLang || 'ar').trim()
    };
  }).filter(function (rg) { return rg.id || rg.name; });
}

function readAllRegSubmissionsGS(ss) {
  const sheet = ensureSheet(ss, REG_SUBMISSIONS_SHEET, REG_SUBMISSIONS_HEADERS);
  return readSheetObjects(sheet).map(function (r) {
    return {
      id: String(r.id || '').trim(),
      stage: String(r.stage || 'stage1_default').trim(),
      studentName: String(r.studentName || '').trim(),
      phone: String(r.phone || '').trim(),
      email: String(r.email || '').trim(),
      country: String(r.country || '').trim(),
      preferredLang: String(r.preferredLang || 'ar').trim(),
      assignedStudentId: String(r.assignedStudentId || '').trim(),
      assignedProgramId: String(r.assignedProgramId || '').trim(),
      assignedClassroomId: String(r.assignedClassroomId || '').trim(),
      answers: parseJsonSafe(r.answersJson, {}),
      attachments: parseJsonSafe(r.attachmentsJson, []),
      adminNotes: String(r.adminNotes || ''),
      submittedAt: String(r.submittedAt || ''),
      updatedAt: String(r.updatedAt || '')
    };
  }).filter(function (s) { return s.id; }).reverse();
}

function readAllProgramRequestsGS(ss) {
  const sheet = ensureSheet(ss, PROGRAM_REQUESTS_SHEET, PROGRAM_REQUESTS_HEADERS);
  return readSheetObjects(sheet).map(function (r) {
    return {
      id: String(r.id || '').trim(),
      status: String(r.status || 'pending').trim(),
      studentId: String(r.studentId || '').trim(),
      studentName: String(r.studentName || '').trim(),
      phone: String(r.phone || '').trim(),
      email: String(r.email || '').trim(),
      programId: String(r.programId || '').trim(),
      programTitle: String(r.programTitle || '').trim(),
      message: String(r.message || '').trim(),
      adminNotes: String(r.adminNotes || '').trim(),
      createdAt: String(r.createdAt || ''),
      updatedAt: String(r.updatedAt || '')
    };
  }).filter(function (r) { return r.id; }).reverse();
}

function deleteSheetRowByIdGS(sheet, idHeader, idVal) {
  const data = sheet.getDataRange().getValues();
  if (data.length <= 1 || !idVal) return 0;
  const idx = data[0].map(String).indexOf(idHeader);
  if (idx < 0) return 0;
  let removed = 0;
  for (let r = data.length - 1; r >= 1; r--) {
    if (String(data[r][idx] || '').trim() === idVal) {
      sheet.deleteRow(r + 1);
      removed++;
    }
  }
  return removed;
}

function generateNextStudentIdGS(ss) {
  const regs = readAllPortalRegistrantsGS(ss);
  let maxNum = 1000;
  for (let i = 0; i < regs.length; i++) {
    const n = parseInt(String(regs[i].id || '').replace(/[^0-9]/g, ''), 10);
    if (!isNaN(n) && n > maxNum) maxNum = n;
  }
  return String(maxNum + 1);
}
`;
