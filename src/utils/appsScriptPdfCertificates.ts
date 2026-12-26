// Google Apps Script addon for the full spoke-2 Certificates & PDF Reports system.
// Uses the exact same sheet name ("إعدادات_PDF") and columns as spoke-2.

export const APPS_SCRIPT_PDF_CONSTANTS = `
const PDF_SETTINGS_SHEET = 'إعدادات_PDF';
`;

export const APPS_SCRIPT_PDF_HELPERS = `
function getPdfSettingsSheetGS(ss) {
  let sheet = ss.getSheetByName(PDF_SETTINGS_SHEET);
  if (!sheet) {
    sheet = ss.insertSheet(PDF_SETTINGS_SHEET);
    const headers = ['المفتاح', 'القيمة JSON', 'آخر تحديث'];
    sheet.appendRow(headers);
    sheet.getRange(1, 1, 1, headers.length).setFontWeight('bold').setBackground('#e6f4ea');
    sheet.setFrozenRows(1);
    sheet.setRightToLeft(true);
  }
  return sheet;
}

function readPdfSettingsGS(ss) {
  const sheet = ss.getSheetByName(PDF_SETTINGS_SHEET);
  if (!sheet || sheet.getLastRow() < 2) return null;
  const rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, Math.max(3, sheet.getLastColumn())).getValues();
  for (let i = 0; i < rows.length; i++) {
    const k = String(rows[i][0] || '').trim();
    if (k === 'pdf_report_settings') {
      try {
        return JSON.parse(String(rows[i][1] || '{}'));
      } catch (e) {
        return null;
      }
    }
  }
  return null;
}

function writePdfSettingsGS(ss, settingsObj) {
  const sheet = getPdfSettingsSheetGS(ss);
  const jsonStr = JSON.stringify(settingsObj || {});
  const nowStr = Utilities.formatDate(new Date(), ss.getSpreadsheetTimeZone() || 'Asia/Riyadh', 'yyyy/MM/dd HH:mm:ss');
  const lastR = sheet.getLastRow();
  if (lastR >= 2) {
    const rows = sheet.getRange(2, 1, lastR - 1, 1).getValues();
    for (let i = 0; i < rows.length; i++) {
      if (String(rows[i][0] || '').trim() === 'pdf_report_settings') {
        sheet.getRange(i + 2, 1, 1, 3).setValues([['pdf_report_settings', jsonStr, nowStr]]);
        return;
      }
    }
  }
  sheet.appendRow(['pdf_report_settings', jsonStr, nowStr]);
}

function extractDriveIdFromUrlGS(u) {
  const s = String(u || '').trim();
  if (!s) return '';
  const m1 = s.match(/[?&]id=([a-zA-Z0-9_-]{15,})/);
  if (m1 && m1[1]) return m1[1];
  const m2 = s.match(/\\/file\\/d\\/([a-zA-Z0-9_-]{15,})/);
  if (m2 && m2[1]) return m2[1];
  const m3 = s.match(/googleusercontent\\.com\\/d\\/([a-zA-Z0-9_-]{15,})/);
  if (m3 && m3[1]) return m3[1];
  return '';
}

function fetchImageAsDataUriGS(urlStr, cacheObj) {
  const clean = String(urlStr || '').replace(/&amp;/g, '&').trim();
  if (!clean || clean.indexOf('data:') === 0) return clean;
  if (cacheObj && cacheObj[clean] !== undefined) return cacheObj[clean];
  let dataUri = '';
  try {
    const driveId = extractDriveIdFromUrlGS(clean);
    if (driveId) {
      const dFile = DriveApp.getFileById(driveId);
      const dBlob = dFile.getBlob();
      const dMime = String(dBlob.getContentType() || 'image/png');
      if (dMime.indexOf('image/') === 0 && dBlob.getBytes().length <= 4500000) {
        dataUri = 'data:' + dMime + ';base64,' + Utilities.base64Encode(dBlob.getBytes());
      }
    }
  } catch (drvErr) {}
  if (!dataUri && (clean.indexOf('https://') === 0 || clean.indexOf('http://') === 0)) {
    try {
      const imgResp = UrlFetchApp.fetch(clean, { muteHttpExceptions: true, followRedirects: true });
      if (imgResp.getResponseCode() >= 200 && imgResp.getResponseCode() < 300) {
        const fBlob = imgResp.getBlob();
        const fMime = String(fBlob.getContentType() || 'image/png');
        if (fMime.indexOf('image/') === 0 && fBlob.getBytes().length <= 3500000) {
          dataUri = 'data:' + fMime + ';base64,' + Utilities.base64Encode(fBlob.getBytes());
        }
      }
    } catch (netErr) {}
  }
  const finalVal = dataUri || clean;
  if (cacheObj) cacheObj[clean] = finalVal;
  return finalVal;
}

function inlinePdfImagesGS(htmlStr, cacheObj) {
  let out = String(htmlStr || '');
  if (!out) return out;
  const cache = cacheObj || {};
  out = out.replace(/(<img\\b[^>]*\\bsrc\\s*=\\s*["'])([^"']+)(["'])/gi, function(m, p1, srcVal, p3) {
    return p1 + fetchImageAsDataUriGS(srcVal, cache) + p3;
  });
  out = out.replace(/(background-image\\s*:\\s*url\\(\\s*['"]?)([^'")]+)(['"]?\\s*\\))/gi, function(m, p1, urlVal, p3) {
    return p1 + fetchImageAsDataUriGS(urlVal, cache) + p3;
  });
  return out;
}

function findStudentTelegramChatIdGS(ss, studentId, studentName) {
  const users = readTelegramUsersGS(ss);
  const normSid = String(studentId || '').replace(/[^0-9a-zA-Z_-]/g, '').trim();
  const sNameClean = String(studentName || '').trim();
  for (let u = 0; u < users.length; u++) {
    const usr = users[u];
    if (!usr.enabled || !usr.chatId) continue;
    const uId = String(usr.studentId || '').replace(/[^0-9a-zA-Z_-]/g, '').trim();
    const uName = String(usr.studentName || '').trim();
    if ((normSid && uId === normSid) || (!normSid && sNameClean && uName === sNameClean)) {
      return String(usr.chatId);
    }
  }
  return '';
}

function sendTelegramBotDocumentGS(ss, chatId, pdfBlob, captionText, tokenOverride) {
  const cfg = readTelegramConfigGS(ss);
  const token = String(tokenOverride || cfg.botToken || '').trim();
  if (!token) return { ok: false, error: 'لم يتم ضبط رمز البوت (Bot Token).' };
  if (!chatId) return { ok: false, error: 'لم يتم تحديد Chat ID.' };
  if (!pdfBlob) return { ok: false, error: 'ملف PDF غير متاح.' };
  try {
    const apiUrl = 'https://api.telegram.org/bot' + encodeURIComponent(token) + '/sendDocument';
    const cleanCaption = String(captionText || '').slice(0, 1000);
    const formPayload = {
      chat_id: String(chatId),
      document: pdfBlob
    };
    if (cleanCaption) {
      formPayload.caption = cleanCaption;
      formPayload.parse_mode = 'HTML';
    }
    const resp = UrlFetchApp.fetch(apiUrl, {
      method: 'post',
      payload: formPayload,
      muteHttpExceptions: true
    });
    const code = resp.getResponseCode();
    const respText = resp.getContentText();
    let parsedResp = null;
    try { parsedResp = JSON.parse(respText); } catch (pErr) {}
    if (code >= 200 && code < 300 && (!parsedResp || parsedResp.ok !== false)) {
      return { ok: true };
    }
    const tgErrDesc = (parsedResp && parsedResp.description) ? String(parsedResp.description) : ('HTTP ' + code);
    return { ok: false, error: tgErrDesc };
  } catch (tgDocErr) {
    return { ok: false, error: String(tgDocErr) };
  }
}

function buildTelegramPdfFileNameGS(itemObj, studentName, studentId, fallbackRawName, idx) {
  const cleanRe = new RegExp('[\\\\\\\\/?%*:|"<>]', 'g');
  const sName = String(studentName || '').replace(cleanRe, '_').trim();
  const sId = String(studentId || '').replace(cleanRe, '_').trim();
  const kindRaw = String((itemObj && itemObj.docKind) || '').toLowerCase();
  const baseLower = String(fallbackRawName || '').toLowerCase();
  let typeAr = 'مستند';
  if (kindRaw === 'certificate' || baseLower.indexOf('شهادة') !== -1 || baseLower.indexOf('certificate') !== -1 || baseLower.indexOf('ประกาศนียบัตร') !== -1) {
    typeAr = 'شهادة';
  } else if (kindRaw === 'report' || baseLower.indexOf('تقرير') !== -1 || baseLower.indexOf('report') !== -1 || baseLower.indexOf('รายงาน') !== -1) {
    typeAr = 'تقرير';
  }
  const parts = [];
  if (sName) parts.push(sName);
  if (sId) parts.push(sId);
  parts.push(typeAr);
  let joined = parts.join(' - ');
  if (itemObj && itemObj.docLang && (baseLower.indexOf('_th') !== -1 || baseLower.indexOf('_en') !== -1 || baseLower.indexOf('_ar') !== -1)) {
    joined += ' (' + String(itemObj.docLang).toUpperCase() + ')';
  } else if (baseLower.indexOf('bilingual') !== -1 || baseLower.indexOf('بلغتين') !== -1) {
    joined += ' (بلغتين)';
  }
  return (joined || ('document_' + ((idx || 0) + 1))) + '.pdf';
}

function renderPdfTelegramTemplateGS(tgCfg, varsObj, docLang) {
  const lang = String(docLang || 'ar').toLowerCase();
  const tplDefaults = {
    ar: '🎉 <b>مبارك للطالب/ة: {studentName}</b> (ID: <code>{studentId}</code>)\\nتم إصدار <b>{docType}</b> في برنامج «{programName}» ({classroomName}).\\nالتقدير: <b>{grade}</b> — النسبة العامة: <b>{overallPct}</b>.\\nتاريخ الإصدار: {issuedDate}.',
    th: '🎉 <b>ขอแสดงความยินดีกับผู้เรียน: {studentName}</b> (ID: <code>{studentId}</code>)\\nออกเอกสาร <b>{docType}</b> ในหลักสูตร «{programName}» ({classroomName}) เรียบร้อยแล้ว\\nระดับผลการเรียน: <b>{grade}</b> — คะแนนรวม: <b>{overallPct}</b>\\nวันที่ออกเอกสาร: {issuedDate}',
    en: '🎉 <b>Congratulations, {studentName}</b> (ID: <code>{studentId}</code>)\\nYour <b>{docType}</b> for program "{programName}" ({classroomName}) has been issued.\\nGrade: <b>{grade}</b> — Overall Score: <b>{overallPct}</b>.\\nIssue Date: {issuedDate}.'
  };
  let tpl = (tgCfg && tgCfg.templates && (tgCfg.templates['student_pdf_issued_' + lang] || tgCfg.templates.student_pdf_issued)) || tplDefaults[lang] || tplDefaults.ar;
  const v = varsObj || {};
  Object.keys(v).forEach(function(key) {
    tpl = tpl.replace(new RegExp('\\\\{' + key + '\\\\}', 'g'), String(v[key] !== undefined && v[key] !== null ? v[key] : ''));
  });
  return tpl;
}
`;

export const APPS_SCRIPT_PDF_INIT = `
      getPdfSettingsSheetGS(ss);
`;

export const APPS_SCRIPT_PDF_GET_HANDLERS = `
    // ---- PDF Reports & Certificates Settings (إعدادات_PDF) ----
    if (action === 'get_pdf_settings') {
      const pdfSettings = readPdfSettingsGS(ss);
      return jsonResponse({
        success: true,
        supported: true,
        settings: pdfSettings
      });
    }
`;

export const APPS_SCRIPT_PDF_POST_HANDLERS = `
    // ---- PDF Reports & Certificates Settings (إعدادات_PDF) ----
    if (action === 'get_pdf_settings') {
      return jsonResponse({
        success: true,
        supported: true,
        settings: readPdfSettingsGS(ss)
      });
    }

    if (action === 'save_pdf_settings') {
      writePdfSettingsGS(ss, body.settings || {});
      return jsonResponse({
        success: true,
        supported: true,
        message: 'تم حفظ ومزامنة إعدادات تقارير PDF والشهادات في ورقة إعدادات_PDF بنجاح!'
      });
    }

    if (action === 'update_registrant_pdf_fields') {
      const targetId = String(body.studentId || body.id || '').trim();
      if (!targetId) return jsonResponse({ success: false, error: 'رقم المشترك مطلوب' });
      const regSheet = ensureSheet(ss, REGISTRANTS_SHEET, REGISTRANTS_HEADERS);
      const lastR = regSheet.getLastRow();
      if (lastR <= 1) return jsonResponse({ success: false, error: 'ورقة المشتركين فارغة' });
      const vals = regSheet.getRange(2, 1, lastR - 1, Math.max(16, regSheet.getLastColumn())).getValues();
      let foundRow = -1;
      for (let i = 0; i < vals.length; i++) {
        if (String(vals[i][0] || '').trim() === targetId) {
          foundRow = i + 2;
          break;
        }
      }
      if (foundRow < 0) return jsonResponse({ success: false, error: 'لم يتم العثور على المشترك رقم ' + targetId });
      if (body.photoUrl !== undefined) regSheet.getRange(foundRow, 13).setValue(String(body.photoUrl || '').trim());
      if (body.handwrittenNameUrl !== undefined) regSheet.getRange(foundRow, 14).setValue(String(body.handwrittenNameUrl || '').trim());
      if (body.email !== undefined) regSheet.getRange(foundRow, 15).setValue(String(body.email || '').trim());
      if (body.preferredLang !== undefined) regSheet.getRange(foundRow, 16).setValue(String(body.preferredLang || 'ar').trim().toLowerCase());
      return jsonResponse({ success: true, rowNumber: foundRow });
    }

    if (action === 'send_pdf_document_email') {
      const toAddrPdf = String(body.toEmail || '').trim();
      const subjPdf = String(body.subject || 'مستند تعليمي (PDF)').trim();
      const bodyHtmlPdf = String(body.bodyHtml || '').trim();
      const bodyTextPdf = String(body.bodyText || '').trim();
      const pdfHtmlSrc = String(body.pdfHtml || '').trim();
      const cleanFileRe = new RegExp('[\\\\\\\\/?%*:|"<>]', 'g');
      const fileNamePdf = String(body.fileName || 'document').replace(cleanFileRe, '_').replace(new RegExp('\\\\.pdf$', 'i'), '').trim() || 'document';
      const rawAttachments = Array.isArray(body.pdfAttachments) ? body.pdfAttachments : [];
      const attachPdfFlag = body.attachPdf !== false;
      const portalTitlePdf = String(body.academyName || 'المنصة التعليمية').trim();
      if (!toAddrPdf || toAddrPdf.indexOf('@') === -1) {
        return jsonResponse({ success: false, emailHandled: true, error: 'البريد الإلكتروني غير صالح.' });
      }
      try {
        const safeTextHtml = (bodyTextPdf || subjPdf)
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
          .replace(/\\n/g, '<br/>');
        const emailDirPdf = (body.docLang === 'th' || body.docLang === 'en') ? 'ltr' : 'rtl';
        const optsPdf = {
          to: toAddrPdf,
          name: portalTitlePdf,
          subject: subjPdf,
          body: bodyTextPdf || subjPdf,
          htmlBody: bodyHtmlPdf || ('<div dir="' + emailDirPdf + '" style="font-family:Tahoma,Arial,sans-serif;padding:20px;background:#f8fafc;color:#0f172a;"><div style="max-width:580px;margin:0 auto;background:#ffffff;border:1px solid #cbd5e1;border-radius:14px;padding:20px;"><p style="margin:0;line-height:1.8;font-size:14px;">' + safeTextHtml + '</p></div></div>')
        };
        let pdfAttachedCount = 0;
        let pdfConvErr = '';
        const attList = [];
        const tgAttList = [];
        const pdfImgCacheMail = {};
        if (attachPdfFlag || body.attachPdfInTelegram) {
          const itemsToConvert = [];
          if (rawAttachments.length > 0) {
            for (let ai = 0; ai < rawAttachments.length; ai++) {
              const aItem = rawAttachments[ai];
              if (aItem && aItem.pdfHtml) {
                const cleanAttName = String(aItem.fileName || ('document_' + (ai + 1))).replace(cleanFileRe, '_').replace(new RegExp('\\\\.pdf$', 'i'), '').trim() || ('document_' + (ai + 1));
                itemsToConvert.push({
                  html: String(aItem.pdfHtml),
                  name: cleanAttName,
                  tgName: buildTelegramPdfFileNameGS(aItem, body.studentName || '', body.studentId || '', cleanAttName, ai)
                });
              }
            }
          } else if (pdfHtmlSrc) {
            itemsToConvert.push({
              html: pdfHtmlSrc,
              name: fileNamePdf,
              tgName: buildTelegramPdfFileNameGS({ docKind: '' }, body.studentName || '', body.studentId || '', fileNamePdf, 0)
            });
          }
          for (let ci = 0; ci < itemsToConvert.length; ci++) {
            try {
              const cEntry = itemsToConvert[ci];
              const preparedMailHtml = inlinePdfImagesGS(cEntry.html, pdfImgCacheMail);
              const htmlBlob = Utilities.newBlob(preparedMailHtml, 'text/html', cEntry.name + '.html');
              const pdfBlob = htmlBlob.getAs('application/pdf');
              pdfBlob.setName(cEntry.name + '.pdf');
              if (attachPdfFlag) {
                attList.push(pdfBlob);
                pdfAttachedCount++;
              }
              if (body.attachPdfInTelegram) {
                const tgBlobCopy = pdfBlob.copyBlob();
                tgBlobCopy.setName(cEntry.tgName);
                tgAttList.push(tgBlobCopy);
              }
            } catch (convErr) {
              pdfConvErr += (pdfConvErr ? ' | ' : '') + String(convErr && convErr.message ? convErr.message : convErr);
            }
          }
          if (attachPdfFlag && attList.length > 0) {
            optsPdf.attachments = attList;
          }
        }
        MailApp.sendEmail(optsPdf);
        let tgSentOk = false;
        let tgLinked = false;
        let tgNoticeErr = '';
        let tgPdfDocsSent = 0;
        if (body.sendTelegram) {
          try {
            const tgCfgMail = readTelegramConfigGS(ss);
            let tgMsgForEmail = String(body.telegramText || '').trim();
            if (body.useBotTemplate || !tgMsgForEmail) {
              tgMsgForEmail = renderPdfTelegramTemplateGS(tgCfgMail, body.tgVars || {}, body.docLang || '');
            }
            if (tgMsgForEmail && tgCfgMail.botToken) {
              const tgChat = findStudentTelegramChatIdGS(ss, body.studentId || '', body.studentName || '');
              if (tgChat) {
                tgLinked = true;
                if (body.attachPdfInTelegram && tgAttList.length > 0) {
                  for (let tdi = 0; tdi < tgAttList.length; tdi++) {
                    const docResMail = sendTelegramBotDocumentGS(ss, tgChat, tgAttList[tdi], tdi === 0 ? tgMsgForEmail : '', tgCfgMail.botToken);
                    if (docResMail && docResMail.ok) {
                      tgPdfDocsSent++;
                      tgSentOk = true;
                    } else if (docResMail && docResMail.error) {
                      tgNoticeErr = String(docResMail.error);
                    }
                  }
                }
                if (!tgSentOk) {
                  const tgSendRes = sendTelegramApiMessageGS(tgCfgMail.botToken, tgChat, tgMsgForEmail);
                  tgSentOk = Boolean(tgSendRes && tgSendRes.ok);
                  if (!tgSentOk && tgSendRes && tgSendRes.error) {
                    tgNoticeErr = String(tgSendRes.error);
                  }
                }
              } else {
                tgNoticeErr = 'حساب الطالب غير مربوط ببوت تيليغرام';
              }
            }
          } catch (tgEx) {
            tgNoticeErr = String(tgEx && tgEx.message ? tgEx.message : tgEx);
          }
        }
        let remQuotaPdf = -1;
        try { remQuotaPdf = MailApp.getRemainingDailyQuota(); } catch (qErr) {}
        return jsonResponse({
          success: true,
          emailHandled: true,
          pdfAttached: pdfAttachedCount > 0,
          pdfAttachedCount: pdfAttachedCount,
          pdfConvertError: pdfConvErr,
          telegramSent: tgSentOk,
          telegramLinked: tgLinked,
          telegramPdfCount: tgPdfDocsSent,
          telegramError: tgNoticeErr,
          remainingQuota: remQuotaPdf
        });
      } catch (sendPdfErr) {
        return jsonResponse({
          success: false,
          emailHandled: true,
          error: String(sendPdfErr && sendPdfErr.message ? sendPdfErr.message : sendPdfErr)
        });
      }
    }

    if (action === 'send_student_pdf_telegram') {
      const tgStuId = String(body.studentId || '').trim();
      const tgStuName = String(body.studentName || '').trim();
      const tgCfgDirect = readTelegramConfigGS(ss);
      if (!tgCfgDirect.botToken) {
        return jsonResponse({
          success: false,
          telegramHandled: true,
          error: 'لم يتم ضبط Bot Token في تبويب تيليغرام.'
        });
      }
      let tgMsgText = String(body.telegramText || '').trim();
      if (body.useBotTemplate || !tgMsgText) {
        tgMsgText = renderPdfTelegramTemplateGS(tgCfgDirect, body.tgVars || {}, body.docLang || '');
      }
      if (!tgMsgText) {
        return jsonResponse({ success: false, telegramHandled: true, error: 'نص رسالة تيليغرام فارغ.' });
      }
      const targetChat = findStudentTelegramChatIdGS(ss, tgStuId, tgStuName);
      if (!targetChat) {
        return jsonResponse({
          success: false,
          telegramHandled: true,
          telegramLinked: false,
          error: 'حساب الطالب غير مربوط ببوت تيليغرام'
        });
      }
      let tgAttachmentsSent = 0;
      let tgDirectOk = false;
      let tgDirectErr = '';
      const tgRawPdfList = Array.isArray(body.pdfAttachments) ? body.pdfAttachments : [];
      const pdfImgCacheTg = {};
      const cleanTgRe = new RegExp('[\\\\\\\\/?%*:|"<>]', 'g');
      if (body.attachPdfInTelegram && tgRawPdfList.length > 0) {
        for (let tpi = 0; tpi < tgRawPdfList.length; tpi++) {
          const tpItem = tgRawPdfList[tpi];
          if (tpItem && tpItem.pdfHtml) {
            try {
              const tpCleanName = String(tpItem.fileName || ('document_' + (tpi + 1))).replace(cleanTgRe, '_').replace(new RegExp('\\\\.pdf$', 'i'), '').trim() || ('document_' + (tpi + 1));
              const tpPreparedHtml = inlinePdfImagesGS(String(tpItem.pdfHtml), pdfImgCacheTg);
              const tpHtmlBlob = Utilities.newBlob(tpPreparedHtml, 'text/html', tpCleanName + '.html');
              const tpPdfBlob = tpHtmlBlob.getAs('application/pdf');
              const tpTgFileName = buildTelegramPdfFileNameGS(tpItem, tgStuName, tgStuId, tpCleanName, tpi);
              tpPdfBlob.setName(tpTgFileName);
              const tpSendRes = sendTelegramBotDocumentGS(ss, targetChat, tpPdfBlob, tpi === 0 ? tgMsgText : '', tgCfgDirect.botToken);
              if (tpSendRes && tpSendRes.ok) {
                tgAttachmentsSent++;
                tgDirectOk = true;
              } else if (tpSendRes && tpSendRes.error) {
                tgDirectErr = String(tpSendRes.error);
              }
            } catch (tpErr) {
              tgDirectErr = String(tpErr && tpErr.message ? tpErr.message : tpErr);
            }
          }
        }
      }
      if (!tgDirectOk) {
        const tgDirectRes = sendTelegramApiMessageGS(tgCfgDirect.botToken, targetChat, tgMsgText);
        tgDirectOk = Boolean(tgDirectRes && tgDirectRes.ok);
        if (!tgDirectOk && tgDirectRes && tgDirectRes.error) {
          tgDirectErr = String(tgDirectRes.error);
        }
      }
      return jsonResponse({
        success: tgDirectOk,
        telegramHandled: true,
        telegramLinked: true,
        telegramPdfCount: tgAttachmentsSent,
        error: tgDirectOk ? '' : tgDirectErr
      });
    }

    if (action === 'export_student_pdf_files') {
      const rawFilesExp = Array.isArray(body.files) ? body.files : [];
      const outFilesExp = [];
      let expErr = '';
      const pdfImgCacheExp = {};
      const cleanExpRe = new RegExp('[\\\\\\\\/?%*:|"<>]', 'g');
      for (let efi = 0; efi < rawFilesExp.length; efi++) {
        const efItem = rawFilesExp[efi];
        if (!efItem || !efItem.pdfHtml) continue;
        try {
          const efCleanName = String(efItem.fileName || ('document_' + (efi + 1))).replace(cleanExpRe, '_').replace(new RegExp('\\\\.pdf$', 'i'), '').trim() || ('document_' + (efi + 1));
          const efPreparedHtml = inlinePdfImagesGS(String(efItem.pdfHtml), pdfImgCacheExp);
          const efHtmlBlob = Utilities.newBlob(efPreparedHtml, 'text/html', efCleanName + '.html');
          const efPdfBlob = efHtmlBlob.getAs('application/pdf');
          outFilesExp.push({
            fileName: efCleanName + '.pdf',
            base64: Utilities.base64Encode(efPdfBlob.getBytes())
          });
        } catch (efConvErr) {
          expErr += (expErr ? ' | ' : '') + String(efConvErr && efConvErr.message ? efConvErr.message : efConvErr);
        }
      }
      return jsonResponse({
        success: outFilesExp.length > 0 && !expErr,
        pdfHandled: true,
        files: outFilesExp,
        error: expErr
      });
    }
`;
