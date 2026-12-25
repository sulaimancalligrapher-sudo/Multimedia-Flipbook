/**
 * Modular Google Apps Script handlers for Public Portal, Home Content & Self-Registration.
 * 100% exact sheet names, Arabic column headers, and JSON payloads matching spoke-2:
 * - محتوى_الرئيسية (14 columns: ID, النوع, العنوان, النص / الوصف, رابط الوسائط / الفيديو, الرابط التفاعلي, نص الزر, الوسم, اللون, مفعّل, الترتيب, الشرائح JSON, البرامج المستهدفة JSON, الترجمات JSON)
 * - محتوى_البوابة_العامة (14 columns: المعرف, نوع السجل / القسم, العنوان, العنوان الفرعي, الوصف والمحتوى, رابط الوسائط, الرابط الإضافي, نص الزر, شارة / تصنيف, بيان إضافي 1, بيان إضافي 2, مفعّل, الترتيب, بيانات JSON)
 * - أسئلة_التسجيل (12 columns: المعرف, السؤال (عربي), السؤال (إنجليزي), السؤال (تايلندي), نوع الحقل, إلزامي, الخيارات JSON, نص توضيحي, رابط شرح, مفعّل, الترتيب, ترجمات ووصف إضافي JSON)
 * - طلبات_التسجيل (14 columns: تاريخ التسجيل, رقم المشترك ID, اسم المتقدم, البرنامج الحالي, المرحلة, الحالة, قنوات التواصل / تيليغرام, البريد الإلكتروني, رقم الهاتف, الإجابات JSON, المرفقات JSON, ملاحظات الإدارة, معرف الجهاز, الموقع الجغرافي)
 * - طلبات_البرامج (13 columns: رقم الطلب, التاريخ والوقت, رقم المشترك ID, اسم المشترك, البرنامج الحالي, معرف بطاقة البرنامج, اسم البرنامج المطلوب, معرف البرنامج بالجدول, الحالة, وصف الحالة, ملاحظة المشترك, ملاحظة الإدارة, بيانات المتجر JSON)
 */

export const APPS_SCRIPT_PORTAL_CONSTANTS = String.raw`
const HOME_CONTENT_SHEET_NAME = 'محتوى_الرئيسية';
const PORTAL_CONTENT_SHEET_NAME = 'محتوى_البوابة_العامة';
const REG_QUESTIONS_SHEET_NAME = 'أسئلة_التسجيل';
const REG_SUBMISSIONS_SHEET_NAME = 'طلبات_التسجيل';
const PROGRAM_REQUESTS_SHEET_NAME = 'طلبات_البرامج';
`;

export const APPS_SCRIPT_PORTAL_INIT = String.raw`
      getHomeContentSheetGS(ss);
      getPortalContentSheetGS(ss);
      getRegistrationQuestionsSheetGS(ss);
      getRegistrationSubmissionsSheetGS(ss);
      getProgramRequestsSheetGS(ss);
`;

export const APPS_SCRIPT_PORTAL_GET_HANDLERS = String.raw`
    // ---- Public Portal, Home Content & Registration GET Actions (Exact spoke-2 v2 schema) ----
    if (action === 'get_home_content') {
      return jsonResponse({
        success: true,
        homeContentHandled: true,
        blocks: readHomeContentBlocksGS(ss)
      });
    }

    if (action === 'get_portal_data') {
      const pData = readPortalDataGS(ss);
      const tgInfo = readTelegramConfigGS(ss);
      return jsonResponse({
        success: true,
        portalHandled: true,
        portalSchemaVersion: 2,
        portalData: pData,
        botUsername: (tgInfo && tgInfo.botUsername) ? tgInfo.botUsername : ''
      });
    }

    if (action === 'get_registration_questions') {
      return jsonResponse({
        success: true,
        portalHandled: true,
        questions: readRegistrationQuestionsGS(ss)
      });
    }

    if (action === 'get_portal_registrants') {
      return jsonResponse({
        success: true,
        registrants: readAllPortalRegistrantsGS(ss)
      });
    }

    if (action === 'get_registration_submissions') {
      return jsonResponse({
        success: true,
        portalHandled: true,
        submissions: readRegistrationSubmissionsGS(ss)
      });
    }

    if (action === 'get_program_requests') {
      return jsonResponse({
        success: true,
        portalHandled: true,
        requests: readProgramRequestsGS(ss)
      });
    }
`;

export const APPS_SCRIPT_PORTAL_POST_HANDLERS = String.raw`
    // ---- Public Portal, Home Content & Registration POST Actions (Exact spoke-2 v2 schema) ----
    if (action === 'get_home_content') {
      return jsonResponse({
        success: true,
        homeContentHandled: true,
        blocks: readHomeContentBlocksGS(ss)
      });
    }

    if (action === 'save_home_content') {
      const hcBlocks = Array.isArray(body.blocks) ? body.blocks : [];
      writeHomeContentBlocksGS(ss, hcBlocks);
      return jsonResponse({
        success: true,
        homeContentSaved: true,
        blocks: readHomeContentBlocksGS(ss),
        message: 'تم حفظ ومزامنة محتوى الصفحة الرئيسية في ورقة محتوى_الرئيسية بنجاح!'
      });
    }

    if (action === 'get_portal_data') {
      const pDataPost = readPortalDataGS(ss);
      const tgInfoPost = readTelegramConfigGS(ss);
      return jsonResponse({
        success: true,
        portalHandled: true,
        portalSchemaVersion: 2,
        portalData: pDataPost,
        botUsername: (tgInfoPost && tgInfoPost.botUsername) ? tgInfoPost.botUsername : ''
      });
    }

    if (action === 'save_portal_data') {
      const payloadData = body.portalData || body.data || {};
      writePortalDataGS(ss, payloadData);
      return jsonResponse({
        success: true,
        portalHandled: true,
        portalSchemaVersion: 2,
        portalData: readPortalDataGS(ss),
        message: 'تم حفظ ومزامنة محتوى البوابة العامة في ورقة محتوى_البوابة_العامة بنجاح!'
      });
    }

    if (action === 'get_registration_questions') {
      return jsonResponse({
        success: true,
        portalHandled: true,
        questions: readRegistrationQuestionsGS(ss)
      });
    }

    if (action === 'save_registration_questions') {
      writeRegistrationQuestionsGS(ss, body.questions || []);
      return jsonResponse({
        success: true,
        portalHandled: true,
        questions: readRegistrationQuestionsGS(ss),
        message: 'تم حفظ ومزامنة أسئلة التسجيل في ورقة أسئلة_التسجيل بنجاح!'
      });
    }

    if (action === 'upload_portal_file') {
      const base64Data = String(body.base64Data || '');
      if (!base64Data) {
        return jsonResponse({ success: false, portalHandled: true, error: 'لا توجد بيانات ملف للرفع.' });
      }
      const mimeType = String(body.mimeType || 'image/png');
      const fileName = String(body.fileName || ('reg_attachment_' + new Date().getTime()));
      const url = uploadPortalBase64ToDriveGS(ss, base64Data, mimeType, fileName, String(body.folderId || ''));
      return jsonResponse({ success: true, portalHandled: true, url: url });
    }

    if (action === 'submit_portal_registration') {
      const subObj = (body.submission && typeof body.submission === 'object') ? body.submission : body;
      const regStudentName = String(subObj.studentName || subObj.name || '').trim();
      if (!regStudentName) {
        return jsonResponse({
          success: false,
          portalHandled: true,
          error: 'يرجى إدخال الاسم الكامل في استمارة التسجيل.'
        });
      }

      const regEmail = String(subObj.email || '').trim();
      const regPhone = String(subObj.phone || '').trim();
      const regTgUser = String(subObj.telegramUsername || '').trim();
      const regDeviceId = String(subObj.deviceId || '').trim();
      const ansMap = (subObj.answers && typeof subObj.answers === 'object') ? subObj.answers : {};
      const attList = Array.isArray(subObj.attachments) ? subObj.attachments : [];

      // Check blocked devices / contacts list silently before creating an ID
      try {
        const pDataSec = readPortalDataGS(ss);
        const settingsSec = (pDataSec && pDataSec.settings) ? pDataSec.settings : {};
        const bDevices = Array.isArray(settingsSec.blockedDevices) ? settingsSec.blockedDevices : [];
        const bContacts = Array.isArray(settingsSec.blockedContacts) ? settingsSec.blockedContacts : [];
        let isBlockedReg = false;
        if (regDeviceId) {
          const regDevLow = regDeviceId.toLowerCase();
          for (let bd = 0; bd < bDevices.length; bd++) {
            if (String(bDevices[bd] || '').trim().toLowerCase() === regDevLow) {
              isBlockedReg = true;
              break;
            }
          }
        }
        if (!isBlockedReg && bContacts.length > 0) {
          const curPhoneNorm = normPortalPhoneGS(regPhone);
          const curEmailNorm = regEmail.toLowerCase();
          const curTgNorm = regTgUser.replace(/^@+/, '').toLowerCase();
          for (let bcIdx = 0; bcIdx < bContacts.length; bcIdx++) {
            const bc = bContacts[bcIdx];
            if (!bc || !bc.value) continue;
            const bcVal = String(bc.value || '').trim().toLowerCase();
            if (bc.type === 'phone' && curPhoneNorm && curPhoneNorm === normPortalPhoneGS(bcVal)) {
              isBlockedReg = true; break;
            }
            if (bc.type === 'email' && curEmailNorm && curEmailNorm === bcVal) {
              isBlockedReg = true; break;
            }
            if (bc.type === 'social' && curTgNorm && curTgNorm === bcVal.replace(/^@+/, '')) {
              isBlockedReg = true; break;
            }
          }
        }
        if (isBlockedReg) {
          return jsonResponse({
            success: false,
            portalHandled: true,
            blocked: true,
            errorCode: 'REGISTRATION_BLOCKED',
            error: 'BLOCKED'
          });
        }
      } catch (secErr) {}

      const regSheetSub = ensureSheet(ss, REGISTRANTS_SHEET, REGISTRANTS_HEADERS);
      const subSheet = getRegistrationSubmissionsSheetGS(ss);
      const newRegId = generateNextRegistrantIdGS(
        ss,
        String(subObj.registrationIdMode || 'random'),
        Number(subObj.registrationIdLength) || 7
      );
      const stage1ProgramId = String(subObj.stage1DefaultProgramId || 'prog_default').trim() || 'prog_default';
      const stage1ClassroomId = String(subObj.stage1DefaultClassroomId || '').trim();
      const stage1ProgramName = String(subObj.stage1ProgramName || 'القسم الافتراضي (المرحلة التمهيدية)').trim();
      const stage1ClassroomName = String(subObj.stage1DefaultClassroomName || stage1ClassroomId || '').trim();
      const tgCfgSub = readTelegramConfigGS(ss);
      const cleanBotUser = String((tgCfgSub && tgCfgSub.botUsername) || subObj.botUsername || '').replace(/^@/, '').trim();
      const regLang = String(subObj.preferredLang || subObj.lang || 'ar').trim() || 'ar';
      const tz = ss.getSpreadsheetTimeZone() || 'Asia/Riyadh';
      const nowSub = Utilities.formatDate(new Date(), tz, 'yyyy/MM/dd HH:mm');
      const hasGeo = subObj.lat !== undefined && subObj.lat !== null && subObj.lng !== undefined && subObj.lng !== null &&
        String(subObj.lat) !== '' && String(subObj.lng) !== '' && !isNaN(Number(subObj.lat)) && !isNaN(Number(subObj.lng));
      const regLocDisplay = hasGeo ? (Number(subObj.lat).toFixed(5) + ', ' + Number(subObj.lng).toFixed(5)) : '';
      const initialDevicesList = regDeviceId
        ? [{ deviceId: regDeviceId, location: regLocDisplay || 'تسجيل جديد', lastLogin: nowSub }]
        : [];
      const tgDeepLink = cleanBotUser ? ('https://t.me/' + cleanBotUser + '?start=' + newRegId) : '';
      const tgQrUrl = tgDeepLink ? buildQrImageUrlGS(tgDeepLink) : '';
      let extractedPhotoUrl = String(subObj.photoUrl || '').trim();
      let extractedHandwrittenUrl = String(subObj.handwrittenNameUrl || '').trim();
      try {
        const isUrlLike = function (v) { return /^https?:\/\//i.test(String(v || '').trim()); };
        const entries = [];
        for (let ai = 0; ai < attList.length; ai++) {
          const att = attList[ai];
          if (att && att.url && isUrlLike(att.url)) {
            entries.push({ label: String(att.questionLabel || att.questionId || ''), url: String(att.url).trim() });
          }
        }
        Object.keys(ansMap).forEach(function (k) {
          const val = String(ansMap[k] || '').trim();
          if (isUrlLike(val)) entries.push({ label: String(k || ''), url: val });
        });
        for (let ei = 0; ei < entries.length; ei++) {
          const lbl = entries[ei].label.toLowerCase();
          const u = entries[ei].url;
          const isHandwritten =
            lbl.indexOf('خط') !== -1 ||
            lbl.indexOf('توقيع') !== -1 ||
            lbl.indexOf('handwrit') !== -1 ||
            lbl.indexOf('sign') !== -1;
          const isPersonalPhoto =
            lbl.indexOf('شخصي') !== -1 ||
            lbl.indexOf('وجه') !== -1 ||
            lbl.indexOf('photo') !== -1 ||
            lbl.indexOf('avatar') !== -1 ||
            lbl.indexOf('portrait') !== -1;
          if (isHandwritten && !extractedHandwrittenUrl) {
            extractedHandwrittenUrl = u;
          } else if (isPersonalPhoto && !extractedPhotoUrl) {
            extractedPhotoUrl = u;
          } else if (!extractedPhotoUrl && !isHandwritten) {
            extractedPhotoUrl = u;
          }
        }
      } catch (_imgErr) {}

      // 1. Add registrant row immediately to ID registrants (16 exact columns)
      regSheetSub.appendRow([
        newRegId,
        regStudentName,
        'مفعّل',
        1,
        JSON.stringify(initialDevicesList),
        'مسموح',
        '',
        '',
        stage1ProgramName || stage1ProgramId,
        tgDeepLink,
        '',
        stage1ClassroomName,
        extractedPhotoUrl,
        extractedHandwrittenUrl,
        regEmail,
        regLang
      ]);
      try {
        const regRowNum = regSheetSub.getLastRow();
        regSheetSub.getRange(regRowNum, 1).setNumberFormat('@').setValue(String(newRegId));
        const activeBaseSub = String(body.appBaseUrl || '').trim();
        if (activeBaseSub) saveStoredAppBaseUrlGS(activeBaseSub);
        syncRegistrantLinkAndQrCellsGS(regSheetSub, regRowNum, newRegId, regStudentName, activeBaseSub, cleanBotUser);
      } catch (e) {}

      // 2. Append submission row to طلبات_التسجيل (14 exact Arabic columns)
      const stage1StatusLabel = 'المرحلة 1 - في القسم الافتراضي (' + stage1ProgramName + ')';
      subSheet.appendRow([
        nowSub,
        newRegId,
        regStudentName,
        stage1ProgramId,
        'stage1_default',
        stage1StatusLabel,
        regTgUser,
        regEmail,
        '',
        JSON.stringify(ansMap),
        JSON.stringify(attList),
        '',
        regDeviceId,
        regLocDisplay
      ]);
      try {
        const appendedSubRow = subSheet.getLastRow();
        subSheet.getRange(appendedSubRow, 2).setNumberFormat('@').setValue(String(newRegId));
        if (regPhone) {
          subSheet.getRange(appendedSubRow, 9).setNumberFormat('@').setValue(String(regPhone));
        }
      } catch (phoneFmtErr) {}

      // 3. Notify Admin on Telegram (using تيليغرام_الإعدادات template if enabled)
      let tgNotifiedAdminReg = false;
      try {
        if (subObj.notifyAdminTelegram !== false && tgCfgSub && tgCfgSub.enabled && tgCfgSub.botToken && tgCfgSub.adminChatId) {
          const admText = renderTelegramTemplateGS(
            tgCfgSub,
            'admin_new_registration',
            '<b>طلب تسجيل مشترك جديد (المرحلة 1)</b>\\nالاسم: <b>{studentName}</b>\\nرقم التسجيل (ID): <code>{studentId}</code>\\nالقسم المبدئي: {programName}\\nالهاتف: {phone}\\nالبريد: {email}\\nتيليغرام: {telegramUsername}',
            {
              studentName: regStudentName,
              studentId: newRegId,
              programName: stage1ProgramName || stage1ProgramId,
              phone: regPhone || 'غير متوفر',
              email: regEmail || 'غير متوفر',
              telegramUsername: regTgUser || 'غير متوفر'
            }
          );
          if (admText && sendTelegramApiMessageGS(tgCfgSub.botToken, tgCfgSub.adminChatId, admText).ok) {
            tgNotifiedAdminReg = true;
          }
        }
      } catch (tgRegErr) {}

      return jsonResponse({
        success: true,
        portalHandled: true,
        registrationId: newRegId,
        tgNotifiedAdmin: tgNotifiedAdminReg,
        botUsername: cleanBotUser,
        telegramDeepLink: tgDeepLink,
        student: {
          id: newRegId,
          name: regStudentName,
          status: 'مفعّل',
          maxDevices: 1,
          devices: initialDevicesList,
          requireLocation: false,
          programId: stage1ProgramName || stage1ProgramId,
          classroomId: stage1ClassroomName,
          telegramDirectUrl: tgDeepLink || undefined,
          telegramQrImageUrl: tgQrUrl || undefined,
          email: regEmail || undefined,
          preferredLang: regLang
        },
        message: 'تم إرسال طلب التسجيل بنجاح!'
      });
    }

    if (action === 'get_registration_submissions') {
      return jsonResponse({
        success: true,
        portalHandled: true,
        submissions: readRegistrationSubmissionsGS(ss)
      });
    }

    if (action === 'transfer_registration_stage') {
      const tRegId = normRegDigitsGS(body.registrationId || body.studentId || body.submissionId || '');
      const tProgId = String(body.targetProgramId || body.programId || 'prog_default').trim();
      const tProgName = String(body.targetProgramName || tProgId).trim();
      const tClsId = body.targetClassroomId !== undefined ? String(body.targetClassroomId || '').trim() : undefined;
      const tClsName = body.targetClassroomName !== undefined ? String(body.targetClassroomName || '').trim() : '';
      const tFullLabel = tClsName ? (tProgName + ' (' + tClsName + ')') : tProgName;
      const tStage = String(body.stage || body.targetStage || 'stage2_assigned').trim();
      const tStatusLabel = String(body.statusLabel || ('تم التحويل إلى: ' + tFullLabel)).trim();
      const tAccountStatus = String(body.accountStatus || (tStage === 'paused' ? 'معطّل' : 'مفعّل')).trim();
      const tNotes = body.adminNotes !== undefined ? String(body.adminNotes) : undefined;
      const tSheetProgVal = tProgName || tProgId;
      const tSheetClsVal = tClsName || (tClsId !== undefined ? tClsId : '');

      const rSheetT = ensureSheet(ss, REGISTRANTS_SHEET, REGISTRANTS_HEADERS);
      let matchedStudentNameT = String(body.studentName || '').trim();
      if (rSheetT.getLastRow() >= 2 && tRegId) {
        const regRowsT = rSheetT.getRange(2, 1, rSheetT.getLastRow() - 1, Math.max(12, rSheetT.getLastColumn())).getValues();
        for (let riT = 0; riT < regRowsT.length; riT++) {
          if (normRegDigitsGS(regRowsT[riT][0]) === tRegId) {
            rSheetT.getRange(riT + 2, 3).setValue(tAccountStatus);
            rSheetT.getRange(riT + 2, 9).setValue(tSheetProgVal);
            if (tClsId !== undefined || tClsName) {
              rSheetT.getRange(riT + 2, 12).setValue(tSheetClsVal);
            }
            if (!matchedStudentNameT) matchedStudentNameT = String(regRowsT[riT][1] || '').trim();
            try {
              const activeBaseT = String(body.appBaseUrl || '').trim();
              if (activeBaseT) saveStoredAppBaseUrlGS(activeBaseT);
              syncRegistrantLinkAndQrCellsGS(rSheetT, riT + 2, tRegId, matchedStudentNameT, activeBaseT, '');
            } catch (e) {}
            break;
          }
        }
      }

      const sSheetT = getRegistrationSubmissionsSheetGS(ss);
      if (sSheetT.getLastRow() >= 2 && tRegId) {
        const sRows = sSheetT.getRange(2, 1, sSheetT.getLastRow() - 1, 12).getValues();
        for (let si = 0; si < sRows.length; si++) {
          if (normRegDigitsGS(sRows[si][1]) === tRegId) {
            const rNum = si + 2;
            sSheetT.getRange(rNum, 4).setValue(tProgId);
            sSheetT.getRange(rNum, 5).setValue(tStage);
            sSheetT.getRange(rNum, 6).setValue(tStatusLabel);
            if (tNotes !== undefined) sSheetT.getRange(rNum, 12).setValue(tNotes);
          }
        }
      }

      // Notify linked student & admin on Telegram
      let tgNotifiedStudentT = false;
      try {
        const tgCfgT = readTelegramConfigGS(ss);
        if (tgCfgT && tgCfgT.enabled && tgCfgT.botToken) {
          if (body.notifyStudentTelegram !== false && tRegId) {
            const stuChatT = findTelegramChatIdForStudentPortalGS(ss, tRegId, matchedStudentNameT);
            if (stuChatT) {
              const stuMsgT = renderTelegramTemplateGS(
                tgCfgT,
                'student_stage_transfer',
                '<b>تهانينا يا {studentName}!</b>\\nتم قبولك وتحويل حسابك إلى: <b>{programName}</b>.\\nيمكنك الآن الدخول إلى صفحتك الخاصة لبدء التدريب.',
                {
                  studentName: matchedStudentNameT || 'مشتركنا الكريم',
                  studentId: tRegId,
                  programName: tFullLabel
                }
              );
              if (stuMsgT && sendTelegramApiMessageGS(tgCfgT.botToken, stuChatT, stuMsgT).ok) {
                tgNotifiedStudentT = true;
              }
            }
          }
          if (tgCfgT.adminChatId) {
            sendTelegramApiMessageGS(
              tgCfgT.botToken,
              tgCfgT.adminChatId,
              'تم تحويل المشترك <b>' + (matchedStudentNameT || tRegId) + '</b> (ID: <code>' + tRegId + '</code>) إلى: <b>' + tFullLabel + '</b>.'
            );
          }
        }
      } catch (tgTrErr) {}

      return jsonResponse({
        success: true,
        portalHandled: true,
        tgNotifiedStudent: tgNotifiedStudentT,
        message: 'تم تحويل المشترك (' + (matchedStudentNameT || tRegId) + ') إلى (' + tFullLabel + ') بنجاح!'
      });
    }

    if (action === 'delete_registration_submission') {
      const delId = normRegDigitsGS(body.registrationId || body.submissionId || body.id || '');
      const delRowIdx = Number(body.rowIndex) || 0;
      const sSheetD = getRegistrationSubmissionsSheetGS(ss);
      if (delRowIdx >= 2 && delRowIdx <= sSheetD.getLastRow()) {
        sSheetD.deleteRow(delRowIdx);
      } else if (delId && sSheetD.getLastRow() >= 2) {
        const dRows = sSheetD.getRange(2, 1, sSheetD.getLastRow() - 1, 2).getValues();
        for (let di = dRows.length - 1; di >= 0; di--) {
          if (normRegDigitsGS(dRows[di][1]) === delId) {
            sSheetD.deleteRow(di + 2);
            break;
          }
        }
      }
      return jsonResponse({ success: true, portalHandled: true, message: 'تم حذف سجل الطلب بنجاح.' });
    }

    if (action === 'submit_program_request') {
      const reqNameIn = String(body.studentName || '').trim();
      const reqIdIn = normRegDigitsGS(body.studentId || '');
      const allRegsPr = readAllPortalRegistrantsGS(ss);
      const normReqName = normRegArabicGS(reqNameIn);
      let foundReg = null;
      for (let pi = 0; pi < allRegsPr.length; pi++) {
        if (normRegDigitsGS(allRegsPr[pi].id) === reqIdIn && normRegArabicGS(allRegsPr[pi].name) === normReqName) {
          foundReg = allRegsPr[pi];
          break;
        }
      }
      if (!foundReg) {
        return jsonResponse({
          success: false,
          portalHandled: true,
          notFound: true,
          error: 'لم نتمكن من مطابقة الاسم ورقم المشترك في السجل. إذا كنت مشتركاً جديداً يرجى تعبئة استمارة التسجيل أولاً.'
        });
      }
      if (isRegistrantDisabledPortalGS(foundReg.status)) {
        return jsonResponse({
          success: false,
          portalHandled: true,
          disabled: true,
          error: 'هذا الحساب موقوف أو معلّق حالياً، يرجى التواصل مع الإدارة.'
        });
      }

      const prSheet = getProgramRequestsSheetGS(ss);
      const targetCardId = String(body.targetProgramCardId || '').trim();
      const targetTitle = String(body.targetProgramTitle || '').trim();
      const targetProgId = String(body.targetProgramId || '').trim();
      const targetClsId = String(body.targetClassroomId || '').trim();
      const targetClsName = String(body.targetClassroomName || '').trim();
      const stuNote = String(body.studentNote || body.message || '').trim();
      const reqSource = String(body.source || 'portal').trim();
      const isWaitlistPr = Boolean(body.isWaitlist);

      // Prevent duplicate requests for the same subscriber & program
      if (prSheet.getLastRow() >= 2) {
        const existingRowsPr = prSheet.getRange(2, 1, prSheet.getLastRow() - 1, Math.max(12, prSheet.getLastColumn())).getValues();
        for (let ei = existingRowsPr.length - 1; ei >= 0; ei--) {
          const eRow = existingRowsPr[ei];
          if (normRegDigitsGS(eRow[2]) !== foundReg.id) continue;
          const eCardId = String(eRow[5] || '').trim();
          const eProgTitle = String(eRow[6] || '').trim();
          const eProgId = String(eRow[7] || '').trim();
          const sameProg =
            (targetCardId && eCardId === targetCardId) ||
            (!targetCardId && targetProgId && eProgId === targetProgId) ||
            (!targetCardId && !targetProgId && targetTitle && eProgTitle === targetTitle);
          if (!sameProg) continue;
          const eStatus = String(eRow[8] || 'pending').trim().toLowerCase();
          const eReqId = String(eRow[0] || '').trim();
          if (eStatus === 'pending') {
            return jsonResponse({
              success: false,
              portalHandled: true,
              requestStatus: 'pending',
              requestId: eReqId,
              error: 'طلبك السابق لهذا البرنامج ما زال قيد الانتظار والمراجعة.'
            });
          }
          if (eStatus === 'approved') {
            return jsonResponse({
              success: false,
              portalHandled: true,
              requestStatus: 'approved',
              requestId: eReqId,
              error: 'تم قبول طلبك مسبقاً في هذا البرنامج ✅'
            });
          }
        }
      }

      const prId = 'PR-' + new Date().getTime().toString().slice(-6);
      const nowPr = Utilities.formatDate(new Date(), ss.getSpreadsheetTimeZone() || 'Asia/Riyadh', 'yyyy/MM/dd HH:mm');
      const extraPrMeta = {
        targetClassroomId: targetClsId,
        targetClassroomName: targetClsName,
        phone: String(body.phone || '').trim() || undefined,
        telegramUsername: String(body.telegramUsername || '').trim() || undefined,
        email: String(body.email || foundReg.email || '').trim() || undefined,
        source: reqSource,
        isWaitlist: isWaitlistPr
      };
      prSheet.appendRow([
        prId,
        nowPr,
        foundReg.id,
        foundReg.name,
        foundReg.programId || '',
        targetCardId,
        targetTitle,
        targetProgId,
        'pending',
        isWaitlistPr ? 'قائمة انتظار — قيد المراجعة' : 'قيد المراجعة',
        stuNote,
        '',
        JSON.stringify(extraPrMeta)
      ]);

      let tgNotifiedStudentPr = false;
      try {
        const tgCfgPr = readTelegramConfigGS(ss);
        if (tgCfgPr && tgCfgPr.enabled && tgCfgPr.botToken) {
          const admPrTitle = isWaitlistPr ? ('[قائمة انتظار] ' + targetTitle) : targetTitle;
          if (tgCfgPr.adminChatId) {
            const admMsgPr = renderTelegramTemplateGS(
              tgCfgPr,
              'admin_program_request',
              '<b>طلب التحاق ببرنامج تدريبي</b>\\nالمشترك: <b>{studentName}</b>\\nرقم المشترك (ID): <code>{studentId}</code>\\nالبرنامج المطلوب: <b>{programName}</b>\\nالهاتف: {phone}\\nملاحظة: {notes}',
              {
                studentName: foundReg.name,
                studentId: foundReg.id,
                programName: admPrTitle,
                phone: extraPrMeta.phone || 'غير متوفر',
                telegramUsername: extraPrMeta.telegramUsername || 'غير مربوط',
                email: extraPrMeta.email || 'غير متوفر',
                notes: stuNote || 'لا توجد ملاحظة'
              }
            );
            if (admMsgPr) sendTelegramApiMessageGS(tgCfgPr.botToken, tgCfgPr.adminChatId, admMsgPr);
          }
          const stuChatPr = findTelegramChatIdForStudentPortalGS(ss, foundReg.id, foundReg.name);
          if (stuChatPr) {
            const stuMsgPr = isWaitlistPr
              ? ('📩 <b>تم تسجيلك في قائمة الانتظار</b>\\nمرحباً ' + foundReg.name + '، تم استلام طلبك لبرنامج <b>' + targetTitle + '</b> (رقم الطلب: <code>' + prId + '</code>).')
              : renderTelegramTemplateGS(
                  tgCfgPr,
                  'student_program_request_received',
                  '📩 <b>تم استلام طلب الالتحاق بنجاح</b>\\nمرحباً {studentName}، طلبك لبرنامج <b>{programName}</b> قيد المراجعة (رقم الطلب: <code>{requestId}</code>).',
                  {
                    studentName: foundReg.name,
                    studentId: foundReg.id,
                    programName: targetTitle,
                    requestId: prId
                  }
                );
            if (stuMsgPr && sendTelegramApiMessageGS(tgCfgPr.botToken, stuChatPr, stuMsgPr).ok) {
              tgNotifiedStudentPr = true;
            }
          }
        }
      } catch (tgPrErr) {}

      return jsonResponse({
        success: true,
        portalHandled: true,
        requestId: prId,
        requestStatus: 'pending',
        isWaitlist: isWaitlistPr,
        telegramNotifiedStudent: tgNotifiedStudentPr,
        student: foundReg
      });
    }

    if (action === 'get_program_requests') {
      return jsonResponse({
        success: true,
        portalHandled: true,
        requests: readProgramRequestsGS(ss)
      });
    }

    if (action === 'update_program_request_status') {
      const uRowIdx = Number(body.rowIndex) || 0;
      const uReqId = String(body.requestId || body.id || '').trim();
      const uRegId = normRegDigitsGS(body.registrationId || '');
      const uStatus = String(body.status || 'approved').trim();
      const uStatusLabel = String(body.statusLabel || (uStatus === 'approved' ? 'تمت الموافقة والترقية' : 'مؤجل')).trim();
      const uTargetProgId = String(body.targetProgramId || '').trim();
      const uTargetProgName = String(body.targetProgramName || uTargetProgId).trim();
      const uAdminNotes = body.adminNotes !== undefined ? String(body.adminNotes) : undefined;

      const prSheetU = getProgramRequestsSheetGS(ss);
      let targetPrRow = 0;
      if (uRowIdx >= 2 && uRowIdx <= prSheetU.getLastRow()) {
        targetPrRow = uRowIdx;
      } else if (uReqId && prSheetU.getLastRow() >= 2) {
        const prRowsU = prSheetU.getRange(2, 1, prSheetU.getLastRow() - 1, 1).getValues();
        for (let ui = 0; ui < prRowsU.length; ui++) {
          if (String(prRowsU[ui][0] || '').trim() === uReqId) {
            targetPrRow = ui + 2;
            break;
          }
        }
      }

      let savedExtraClsId = '';
      let savedExtraClsName = '';
      if (targetPrRow >= 2) {
        try {
          const rowValsU = prSheetU.getRange(targetPrRow, 1, 1, Math.max(13, prSheetU.getLastColumn())).getValues()[0];
          if (rowValsU[12]) {
            const parsedExU = JSON.parse(String(rowValsU[12])) || {};
            savedExtraClsId = String(parsedExU.targetClassroomId || '').trim();
            savedExtraClsName = String(parsedExU.targetClassroomName || '').trim();
          }
        } catch (exErr) {}
        prSheetU.getRange(targetPrRow, 9).setValue(uStatus);
        prSheetU.getRange(targetPrRow, 10).setValue(uStatusLabel);
        if (uTargetProgId) prSheetU.getRange(targetPrRow, 8).setValue(uTargetProgId);
        if (uAdminNotes !== undefined) prSheetU.getRange(targetPrRow, 12).setValue(uAdminNotes);
      }

      let matchedNameU = String(body.studentName || '').trim();
      let finalAssignedRegId = uRegId;
      if (uStatus === 'approved' && uTargetProgId) {
        const rSheetU = ensureSheet(ss, REGISTRANTS_SHEET, REGISTRANTS_HEADERS);
        const uSheetProgVal = uTargetProgName || uTargetProgId;
        const resolvedClsId = String(body.targetClassroomId || savedExtraClsId || '').trim();
        const resolvedClsName = String(body.targetClassroomName || savedExtraClsName || '').trim();
        const uSheetClsVal = resolvedClsName || resolvedClsId;
        let foundExistingReg = false;
        if (uRegId && rSheetU.getLastRow() >= 2) {
          const regRowsU = rSheetU.getRange(2, 1, rSheetU.getLastRow() - 1, Math.max(12, rSheetU.getLastColumn())).getValues();
          for (let ru = 0; ru < regRowsU.length; ru++) {
            if (normRegDigitsGS(regRowsU[ru][0]) === uRegId) {
              rSheetU.getRange(ru + 2, 3).setValue('مفعّل');
              rSheetU.getRange(ru + 2, 9).setValue(uSheetProgVal);
              if (uSheetClsVal) rSheetU.getRange(ru + 2, 12).setValue(uSheetClsVal);
              if (!matchedNameU) matchedNameU = String(regRowsU[ru][1] || '').trim();
              foundExistingReg = true;
              break;
            }
          }
        }
        if (!foundExistingReg && matchedNameU) {
          finalAssignedRegId = generateNextRegistrantIdGS(ss, 'random', 7);
          rSheetU.appendRow([finalAssignedRegId, matchedNameU, 'مفعّل', 1, '[]', 'مسموح', '', '', uSheetProgVal, '', '', uSheetClsVal, '', '', '', 'ar']);
          try {
            const newRowU = rSheetU.getLastRow();
            rSheetU.getRange(newRowU, 1).setNumberFormat('@').setValue(String(finalAssignedRegId));
            const activeBaseU = String(body.appBaseUrl || '').trim();
            if (activeBaseU) saveStoredAppBaseUrlGS(activeBaseU);
            syncRegistrantLinkAndQrCellsGS(rSheetU, newRowU, finalAssignedRegId, matchedNameU, activeBaseU, '');
          } catch (e) {}
          if (targetPrRow >= 2) prSheetU.getRange(targetPrRow, 3).setValue(finalAssignedRegId);
        }
        if (finalAssignedRegId) {
          const subSheetU = getRegistrationSubmissionsSheetGS(ss);
          if (subSheetU.getLastRow() >= 2) {
            const sRowsU = subSheetU.getRange(2, 1, subSheetU.getLastRow() - 1, 12).getValues();
            for (let su = 0; su < sRowsU.length; su++) {
              if (normRegDigitsGS(sRowsU[su][1]) === finalAssignedRegId) {
                subSheetU.getRange(su + 2, 4).setValue(uTargetProgId);
                subSheetU.getRange(su + 2, 5).setValue('stage2_assigned');
                subSheetU.getRange(su + 2, 6).setValue('تم التحويل إلى: ' + uTargetProgName);
              }
            }
          }
        }
      }

      let tgNotifiedU = false;
      try {
        if (uStatus === 'approved' && finalAssignedRegId && body.notifyStudentTelegram !== false) {
          const tgCfgU = readTelegramConfigGS(ss);
          if (tgCfgU && tgCfgU.enabled && tgCfgU.botToken) {
            const stuChatU = findTelegramChatIdForStudentPortalGS(ss, finalAssignedRegId, matchedNameU);
            if (stuChatU) {
              const appMsgU = renderTelegramTemplateGS(
                tgCfgU,
                'student_program_approved',
                '<b>تهانينا يا {studentName}!</b>\\nتمت الموافقة على طلبك ونقلك إلى برنامج: <b>{programName}</b> (ID: <code>{studentId}</code>).\\nيمكنك الدخول الآن إلى صفحتك الخاصة لبدء البرنامج.',
                {
                  studentName: matchedNameU || 'مشتركنا الكريم',
                  studentId: finalAssignedRegId,
                  programName: uTargetProgName
                }
              );
              if (appMsgU && sendTelegramApiMessageGS(tgCfgU.botToken, stuChatU, appMsgU).ok) {
                tgNotifiedU = true;
              }
            }
          }
        }
      } catch (tgUpErr) {}

      return jsonResponse({
        success: true,
        portalHandled: true,
        assignedRegistrationId: finalAssignedRegId,
        tgNotifiedStudent: tgNotifiedU,
        message: uStatus === 'approved'
          ? ('تمت الموافقة ونقل المشترك (' + (matchedNameU || finalAssignedRegId) + ') إلى ' + uTargetProgName)
          : 'تم تحديث حالة طلب البرنامج بنجاح.'
      });
    }

    if (action === 'delete_program_request') {
      const delPrRow = Number(body.rowIndex) || 0;
      const delPrId = String(body.requestId || body.id || '').trim();
      const prSheetD = getProgramRequestsSheetGS(ss);
      if (delPrRow >= 2 && delPrRow <= prSheetD.getLastRow()) {
        prSheetD.deleteRow(delPrRow);
      } else if (delPrId && prSheetD.getLastRow() >= 2) {
        const prRowsD = prSheetD.getRange(2, 1, prSheetD.getLastRow() - 1, 1).getValues();
        for (let pdi = prRowsD.length - 1; pdi >= 0; pdi--) {
          if (String(prRowsD[pdi][0] || '').trim() === delPrId) {
            prSheetD.deleteRow(pdi + 2);
            break;
          }
        }
      }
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
function normRegDigitsGS(raw) {
  return String(raw === undefined || raw === null ? '' : raw)
    .replace(/[٠-٩]/g, function (d) { return String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)); })
    .replace(/[۰-۹]/g, function (d) { return String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)); })
    .trim();
}

function normRegArabicGS(raw) {
  return String(raw || '')
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function normPortalPhoneGS(rawVal) {
  const digits = normRegDigitsGS(rawVal).replace(/[^0-9]/g, '');
  if (digits.length < 7) return '';
  if (digits.indexOf('66') === 0 && digits.length >= 10 && digits.length <= 12) {
    return '0' + digits.slice(2);
  }
  return digits;
}

function isRegistrantDisabledPortalGS(status) {
  const s = String(status || '').trim().toLowerCase();
  return s === 'معطل' || s === 'معطّل' || s === 'موقوف' || s === 'معلق' || s === 'معلّق' || s === 'disabled' || s === 'inactive';
}

// =========================================================================
// 1. محتوى_الرئيسية (14 exact columns matching spoke-2)
// =========================================================================
function getHomeContentSheetGS(ss) {
  let sheet = ss.getSheetByName(HOME_CONTENT_SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(HOME_CONTENT_SHEET_NAME);
    const headers = [
      'ID', 'النوع (announcement/slideshow/video/link)', 'العنوان', 'النص / الوصف',
      'رابط الوسائط / الفيديو', 'الرابط التفاعلي', 'نص الزر', 'الوسم', 'اللون',
      'مفعّل', 'الترتيب', 'الشرائح JSON', 'البرامج المستهدفة JSON', 'الترجمات JSON'
    ];
    sheet.appendRow(headers);
    sheet.getRange(1, 1, 1, headers.length).setBackground('#312e81').setFontColor('#ffffff').setFontWeight('bold');
    sheet.setFrozenRows(1);
    sheet.setRightToLeft(true);
  }
  return sheet;
}

function readHomeContentBlocksGS(ss) {
  const sheet = ss.getSheetByName(HOME_CONTENT_SHEET_NAME);
  if (!sheet || sheet.getLastRow() <= 1) return [];
  const colCount = Math.max(14, sheet.getLastColumn());
  const rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, colCount).getValues();
  const list = [];
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const bId = String(r[0] || '').trim();
    const bTitle = String(r[2] || '').trim();
    const bBody = String(r[3] || '').trim();
    const bMedia = String(r[4] || '').trim();
    const bLink = String(r[5] || '').trim();
    let slidesArr = [];
    try { if (r[11]) slidesArr = JSON.parse(String(r[11])); } catch (e) {}
    if (!bId && !bTitle && !bBody && !bMedia && !bLink && (!Array.isArray(slidesArr) || slidesArr.length === 0)) continue;
    const rawEnabled = String(r[9] === undefined || r[9] === null || r[9] === '' ? 'true' : r[9]).trim().toLowerCase();
    const isEnabled = rawEnabled !== 'false' && rawEnabled !== '0' && rawEnabled !== 'لا' && rawEnabled !== 'no';
    const progIdsArr = [];
    const rawProgCell = r[12] !== undefined && r[12] !== null ? String(r[12]).trim() : '';
    if (rawProgCell && rawProgCell !== 'all' && rawProgCell !== 'الكل') {
      if (rawProgCell.charAt(0) === '[') {
        try {
          const parsedPids = JSON.parse(rawProgCell);
          if (Array.isArray(parsedPids)) {
            for (let pi = 0; pi < parsedPids.length; pi++) {
              const pv = String(parsedPids[pi] || '').trim();
              if (pv && pv !== 'all' && pv !== 'الكل') progIdsArr.push(pv);
            }
          }
        } catch (e) {}
      } else {
        const splitPids = rawProgCell.split(',');
        for (let si = 0; si < splitPids.length; si++) {
          const sv = String(splitPids[si] || '').trim();
          if (sv && sv !== 'all' && sv !== 'الكل') progIdsArr.push(sv);
        }
      }
    }
    let trObj = {};
    try { if (r[13]) trObj = JSON.parse(String(r[13])) || {}; } catch (e) {}
    list.push({
      id: bId || ('home_blk_' + (i + 1)),
      type: String(r[1] || 'announcement').trim() || 'announcement',
      title: bTitle,
      titleTh: String(trObj.titleTh || '').trim(),
      titleEn: String(trObj.titleEn || '').trim(),
      body: bBody,
      bodyTh: String(trObj.bodyTh || '').trim(),
      bodyEn: String(trObj.bodyEn || '').trim(),
      mediaUrl: bMedia,
      linkUrl: bLink,
      buttonLabel: String(r[6] || '').trim(),
      buttonLabelTh: String(trObj.buttonLabelTh || '').trim(),
      buttonLabelEn: String(trObj.buttonLabelEn || '').trim(),
      badgeText: String(r[7] || '').trim(),
      badgeTextTh: String(trObj.badgeTextTh || '').trim(),
      badgeTextEn: String(trObj.badgeTextEn || '').trim(),
      accentColor: String(r[8] || 'emerald').trim() || 'emerald',
      enabled: isEnabled,
      sortOrder: Number(r[10]) || (i + 1),
      slides: Array.isArray(slidesArr) ? slidesArr : [],
      programIds: progIdsArr
    });
  }
  list.sort(function (a, b) { return (a.sortOrder || 0) - (b.sortOrder || 0); });
  return list;
}

function writeHomeContentBlocksGS(ss, blocks) {
  const sheet = getHomeContentSheetGS(ss);
  if (sheet.getLastRow() > 1) {
    sheet.getRange(2, 1, sheet.getLastRow() - 1, Math.max(14, sheet.getLastColumn())).clearContent();
  }
  if (!Array.isArray(blocks) || blocks.length === 0) return;
  const rows = blocks.map(function (b, i) {
    const pIds = Array.isArray(b.programIds) ? b.programIds : [];
    const trJson = JSON.stringify({
      titleTh: String(b.titleTh || ''),
      titleEn: String(b.titleEn || ''),
      bodyTh: String(b.bodyTh || ''),
      bodyEn: String(b.bodyEn || ''),
      buttonLabelTh: String(b.buttonLabelTh || ''),
      buttonLabelEn: String(b.buttonLabelEn || ''),
      badgeTextTh: String(b.badgeTextTh || ''),
      badgeTextEn: String(b.badgeTextEn || '')
    });
    return [
      String(b.id || ('home_blk_' + (i + 1))),
      String(b.type || 'announcement'),
      String(b.title || ''),
      String(b.body || ''),
      String(b.mediaUrl || ''),
      String(b.linkUrl || ''),
      String(b.buttonLabel || ''),
      String(b.badgeText || ''),
      String(b.accentColor || 'emerald'),
      b.enabled === false ? 'false' : 'true',
      Number(b.sortOrder) || (i + 1),
      JSON.stringify(Array.isArray(b.slides) ? b.slides : []),
      JSON.stringify(pIds),
      trJson
    ];
  });
  sheet.getRange(2, 1, rows.length, 14).setValues(rows);
}

// =========================================================================
// 2. محتوى_البوابة_العامة (14 exact columns matching spoke-2)
// =========================================================================
function getPortalContentSheetGS(ss) {
  let sheet = ss.getSheetByName(PORTAL_CONTENT_SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(PORTAL_CONTENT_SHEET_NAME);
    const headers = [
      'المعرف', 'نوع السجل / القسم', 'العنوان', 'العنوان الفرعي', 'الوصف والمحتوى',
      'رابط الوسائط', 'الرابط الإضافي', 'نص الزر', 'شارة / تصنيف',
      'بيان إضافي 1', 'بيان إضافي 2', 'مفعّل', 'الترتيب', 'بيانات JSON'
    ];
    sheet.appendRow(headers);
    sheet.getRange(1, 1, 1, headers.length).setBackground('#065f46').setFontColor('#ffffff').setFontWeight('bold');
    sheet.setFrozenRows(1);
    sheet.setRightToLeft(true);
  }
  return sheet;
}

function readPortalDataGS(ss) {
  const sheet = ss.getSheetByName(PORTAL_CONTENT_SHEET_NAME);
  if (!sheet || sheet.getLastRow() < 2) return null;
  const rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, Math.max(14, sheet.getLastColumn())).getValues();
  let settingsObj = null;
  const items = [];
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const id = String(row[0] || '').trim();
    const sec = String(row[1] || '').trim();
    if (!id && !sec) continue;
    if (id === '__PORTAL_SETTINGS__' || sec === '__SETTINGS__') {
      try { settingsObj = JSON.parse(String(row[13] || '{}')); } catch (e) {}
      continue;
    }
    let extra = {};
    try { if (row[13]) extra = JSON.parse(String(row[13])) || {}; } catch (e) {}
    const enStr = String(row[11] === undefined || row[11] === '' ? 'true' : row[11]).trim().toLowerCase();
    items.push({
      id: id || ('pitem_' + i),
      section: sec || 'about',
      title: String(row[2] || '').trim(),
      titleEn: extra.titleEn || undefined,
      titleTh: extra.titleTh || undefined,
      subtitle: String(row[3] || '').trim() || undefined,
      subtitleEn: extra.subtitleEn || undefined,
      subtitleTh: extra.subtitleTh || undefined,
      description: String(row[4] || '').trim(),
      descriptionEn: extra.descriptionEn || undefined,
      descriptionTh: extra.descriptionTh || undefined,
      mediaUrl: String(row[5] || '').trim() || undefined,
      galleryImages: Array.isArray(extra.galleryImages) ? extra.galleryImages : undefined,
      thumbnailUrl: extra.thumbnailUrl || undefined,
      chatThumbnailUrl: extra.chatThumbnailUrl || undefined,
      linkUrl: String(row[6] || '').trim() || undefined,
      linkLabel: String(row[7] || '').trim() || undefined,
      linkLabelEn: extra.linkLabelEn || undefined,
      linkLabelTh: extra.linkLabelTh || undefined,
      badgeText: String(row[8] || '').trim() || undefined,
      badgeTextEn: extra.badgeTextEn || undefined,
      badgeTextTh: extra.badgeTextTh || undefined,
      metaPrimary: String(row[9] || '').trim() || undefined,
      metaPrimaryEn: extra.metaPrimaryEn || undefined,
      metaPrimaryTh: extra.metaPrimaryTh || undefined,
      metaSecondary: String(row[10] || '').trim() || undefined,
      metaSecondaryEn: extra.metaSecondaryEn || undefined,
      metaSecondaryTh: extra.metaSecondaryTh || undefined,
      actionType: extra.actionType || undefined,
      slug: extra.slug || undefined,
      targetProgramId: extra.targetProgramId || undefined,
      targetClassroomId: extra.targetClassroomId || undefined,
      targetClassroomName: extra.targetClassroomName || undefined,
      enabled: !(enStr === 'false' || enStr === '0' || enStr === 'لا'),
      sortOrder: Number(row[12]) || (i + 1),
      showOnHome: extra.showOnHome !== undefined ? Boolean(extra.showOnHome) : undefined,
      showInStore: extra.showInStore !== undefined ? Boolean(extra.showInStore) : undefined,
      cardColorTheme: extra.cardColorTheme || undefined,
      price: extra.price !== undefined && extra.price !== null && extra.price !== '' ? Number(extra.price) || 0 : undefined,
      compareAtPrice: extra.compareAtPrice ? Number(extra.compareAtPrice) : null,
      format: extra.format || undefined,
      duration: extra.duration || undefined,
      durationEn: extra.durationEn || undefined,
      durationTh: extra.durationTh || undefined,
      durationValue: extra.durationValue || undefined,
      durationUnit: extra.durationUnit || undefined,
      startDate: extra.startDate || undefined,
      startDateEn: extra.startDateEn || undefined,
      startDateTh: extra.startDateTh || undefined,
      instructor: extra.instructor || undefined,
      instructorEn: extra.instructorEn || undefined,
      instructorTh: extra.instructorTh || undefined,
      seatsTotal: extra.seatsTotal !== undefined && extra.seatsTotal !== null && extra.seatsTotal !== '' ? Number(extra.seatsTotal) : undefined,
      seatsLeft: extra.seatsLeft !== undefined && extra.seatsLeft !== null && extra.seatsLeft !== '' ? Number(extra.seatsLeft) : undefined,
      showSeats: extra.showSeats !== undefined ? Boolean(extra.showSeats) : true,
      enrollmentMode: extra.enrollmentMode || 'open',
      postStartAction: extra.postStartAction || undefined,
      announcementMessage: extra.announcementMessage || undefined,
      announcementMessageEn: extra.announcementMessageEn || undefined,
      announcementMessageTh: extra.announcementMessageTh || undefined,
      filterTabIds: Array.isArray(extra.filterTabIds) ? extra.filterTabIds : undefined,
      syllabus: Array.isArray(extra.syllabus) ? extra.syllabus : undefined,
      syllabusEn: Array.isArray(extra.syllabusEn) ? extra.syllabusEn : undefined,
      syllabusTh: Array.isArray(extra.syllabusTh) ? extra.syllabusTh : undefined,
      recommendedProductIds: Array.isArray(extra.recommendedProductIds) ? extra.recommendedProductIds : undefined
    });
  }
  items.sort(function (a, b) { return (a.sortOrder || 0) - (b.sortOrder || 0); });

  // Auto-calculate remaining seats from ID registrants matching linked program & classroom
  try {
    let hasLinked = false;
    for (let c = 0; c < items.length; c++) {
      if (items[c].section === 'programs' && items[c].targetProgramId && items[c].seatsTotal !== undefined) {
        hasLinked = true;
        break;
      }
    }
    if (hasLinked) {
      const allRegs = readAllPortalRegistrantsGS(ss);
      const sched = typeof readCourseScheduleGS === 'function' ? readCourseScheduleGS(ss) : null;
      const progNameById = {};
      const progIdByName = {};
      const schedProgs = (sched && Array.isArray(sched.programs)) ? sched.programs : [];
      for (let sp = 0; sp < schedProgs.length; sp++) {
        const pid = String(schedProgs[sp].id || '').trim();
        const pnm = String(schedProgs[sp].name || '').trim().toLowerCase();
        if (pid && pnm) { progNameById[pid] = pnm; progIdByName[pnm] = pid; }
      }
      const clsNameById = {};
      const clsIdByName = {};
      const schedClss = (sched && Array.isArray(sched.classrooms)) ? sched.classrooms : [];
      for (let sc = 0; sc < schedClss.length; sc++) {
        const cid = String(schedClss[sc].id || '').trim();
        const cnm = String(schedClss[sc].name || '').trim().toLowerCase();
        if (cid && cnm) { clsNameById[cid] = cnm; clsIdByName[cnm] = cid; }
      }
      for (let pi = 0; pi < items.length; pi++) {
        const card = items[pi];
        if (card.section !== 'programs' || !card.targetProgramId || card.seatsTotal === undefined) continue;
        const cardProgId = String(card.targetProgramId || '').trim();
        const cardProgName = progNameById[cardProgId] || cardProgId.toLowerCase();
        const cardClsId = String(card.targetClassroomId || '').trim();
        const cardClsName = String(card.targetClassroomName || (cardClsId ? (clsNameById[cardClsId] || '') : '')).trim().toLowerCase();
        let activeCount = 0;
        for (let ri = 0; ri < allRegs.length; ri++) {
          const rg = allRegs[ri];
          if (isRegistrantDisabledPortalGS(rg.status)) continue;
          const rProgRaw = String(rg.programId || '').trim();
          const rProgLow = rProgRaw.toLowerCase();
          const rProgRes = progIdByName[rProgLow] || rProgRaw;
          if (!(rProgRaw === cardProgId || rProgRes === cardProgId || (cardProgName && rProgLow === cardProgName))) continue;
          if (cardClsId || cardClsName) {
            const rClsRaw = String(rg.classroomId || '').trim();
            const rClsLow = rClsRaw.toLowerCase();
            const rClsRes = clsIdByName[rClsLow] || rClsRaw;
            const clsOk = (cardClsId && (rClsRaw === cardClsId || rClsRes === cardClsId)) || (cardClsName && rClsLow === cardClsName);
            if (!clsOk) continue;
          }
          activeCount++;
        }
        card.seatsLeft = Math.max(0, Number(card.seatsTotal) - activeCount);
      }
    }
  } catch (seatErr) {}

  return { settings: settingsObj, items: items };
}

function writePortalDataGS(ss, dataObj) {
  const sheet = getPortalContentSheetGS(ss);
  if (sheet.getLastRow() > 1) {
    sheet.getRange(2, 1, sheet.getLastRow() - 1, Math.max(14, sheet.getLastColumn())).clearContent();
  }
  const rows = [];
  if (dataObj && dataObj.settings) {
    rows.push([
      '__PORTAL_SETTINGS__',
      '__SETTINGS__',
      String(dataObj.settings.academyName || ''),
      String(dataObj.settings.academyTagline || ''),
      String(dataObj.settings.heroTitle || ''),
      String(dataObj.settings.heroMediaUrl || ''),
      String(dataObj.settings.telegramBotUsername || ''),
      String(dataObj.settings.stage1DefaultProgramId || 'prog_default'),
      '', '', '', 'true', 0,
      JSON.stringify(dataObj.settings)
    ]);
  }
  const list = (dataObj && Array.isArray(dataObj.items)) ? dataObj.items : [];
  for (let i = 0; i < list.length; i++) {
    const it = list[i] || {};
    const extraObj = {
      titleEn: it.titleEn || '',
      titleTh: it.titleTh || '',
      subtitleEn: it.subtitleEn || '',
      subtitleTh: it.subtitleTh || '',
      descriptionEn: it.descriptionEn || '',
      descriptionTh: it.descriptionTh || '',
      galleryImages: Array.isArray(it.galleryImages) ? it.galleryImages : [],
      thumbnailUrl: it.thumbnailUrl || '',
      chatThumbnailUrl: it.chatThumbnailUrl || '',
      linkLabelEn: it.linkLabelEn || '',
      linkLabelTh: it.linkLabelTh || '',
      badgeTextEn: it.badgeTextEn || '',
      badgeTextTh: it.badgeTextTh || '',
      metaPrimaryEn: it.metaPrimaryEn || '',
      metaPrimaryTh: it.metaPrimaryTh || '',
      metaSecondaryEn: it.metaSecondaryEn || '',
      metaSecondaryTh: it.metaSecondaryTh || '',
      actionType: it.actionType || '',
      slug: it.slug || '',
      targetProgramId: it.targetProgramId || '',
      targetClassroomId: it.targetClassroomId || '',
      targetClassroomName: it.targetClassroomName || '',
      showOnHome: it.showOnHome !== undefined ? Boolean(it.showOnHome) : undefined,
      showInStore: it.showInStore !== undefined ? Boolean(it.showInStore) : undefined,
      cardColorTheme: it.cardColorTheme || undefined,
      price: it.price !== undefined && it.price !== null ? Number(it.price) : undefined,
      compareAtPrice: it.compareAtPrice !== undefined && it.compareAtPrice !== null ? Number(it.compareAtPrice) : null,
      format: it.format || '',
      duration: it.duration || '',
      durationEn: it.durationEn || '',
      durationTh: it.durationTh || '',
      durationValue: it.durationValue || '',
      durationUnit: it.durationUnit || '',
      startDate: it.startDate || '',
      startDateEn: it.startDateEn || '',
      startDateTh: it.startDateTh || '',
      instructor: it.instructor || '',
      instructorEn: it.instructorEn || '',
      instructorTh: it.instructorTh || '',
      seatsTotal: it.seatsTotal !== undefined && it.seatsTotal !== null ? Number(it.seatsTotal) : undefined,
      seatsLeft: it.seatsLeft !== undefined && it.seatsLeft !== null ? Number(it.seatsLeft) : undefined,
      showSeats: it.showSeats !== undefined ? Boolean(it.showSeats) : true,
      enrollmentMode: it.enrollmentMode || 'open',
      postStartAction: it.postStartAction || '',
      announcementMessage: it.announcementMessage || '',
      announcementMessageEn: it.announcementMessageEn || '',
      announcementMessageTh: it.announcementMessageTh || '',
      filterTabIds: Array.isArray(it.filterTabIds) ? it.filterTabIds : undefined,
      syllabus: Array.isArray(it.syllabus) ? it.syllabus : undefined,
      syllabusEn: Array.isArray(it.syllabusEn) ? it.syllabusEn : undefined,
      syllabusTh: Array.isArray(it.syllabusTh) ? it.syllabusTh : undefined,
      recommendedProductIds: Array.isArray(it.recommendedProductIds) ? it.recommendedProductIds : undefined
    };
    rows.push([
      String(it.id || ('pitem_' + (i + 1))),
      String(it.section || 'about'),
      String(it.title || ''),
      String(it.subtitle || ''),
      String(it.description || ''),
      String(it.mediaUrl || ''),
      String(it.linkUrl || ''),
      String(it.linkLabel || ''),
      String(it.badgeText || ''),
      String(it.metaPrimary || ''),
      String(it.metaSecondary || ''),
      it.enabled === false ? 'false' : 'true',
      Number(it.sortOrder) || (i + 1),
      JSON.stringify(extraObj)
    ]);
  }
  if (rows.length > 0) {
    sheet.getRange(2, 1, rows.length, 14).setValues(rows);
  }
}

// =========================================================================
// 3. أسئلة_التسجيل (12 exact columns matching spoke-2)
// =========================================================================
function getRegistrationQuestionsSheetGS(ss) {
  let sheet = ss.getSheetByName(REG_QUESTIONS_SHEET_NAME);
  const headers = [
    'المعرف', 'السؤال (عربي)', 'السؤال (إنجليزي)', 'السؤال (تايلندي)',
    'نوع الحقل', 'إلزامي', 'الخيارات JSON', 'نص توضيحي',
    'رابط شرح', 'مفعّل', 'الترتيب', 'ترجمات ووصف إضافي JSON'
  ];
  if (!sheet) {
    sheet = ss.insertSheet(REG_QUESTIONS_SHEET_NAME);
    sheet.appendRow(headers);
    sheet.getRange(1, 1, 1, headers.length).setBackground('#0f766e').setFontColor('#ffffff').setFontWeight('bold');
    sheet.setFrozenRows(1);
    sheet.setRightToLeft(true);
  } else if (sheet.getLastRow() >= 1 && sheet.getLastColumn() < 12) {
    sheet.getRange(1, 12, 1, 1).setValues([['ترجمات ووصف إضافي JSON']])
      .setBackground('#0f766e').setFontColor('#ffffff').setFontWeight('bold');
  }
  return sheet;
}

function readRegistrationQuestionsGS(ss) {
  const sheet = ss.getSheetByName(REG_QUESTIONS_SHEET_NAME);
  if (!sheet || sheet.getLastRow() < 2) return null;
  const rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, Math.max(12, sheet.getLastColumn())).getValues();
  const list = [];
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const label = String(row[1] || '').trim();
    if (!label) continue;
    let opts = [];
    try {
      const parsedOpts = JSON.parse(String(row[6] || '[]'));
      if (Array.isArray(parsedOpts)) opts = parsedOpts;
    } catch (e) {
      const rawOpt = String(row[6] || '').trim();
      if (rawOpt) opts = rawOpt.split(',').map(function (s) { return s.trim(); }).filter(Boolean);
    }
    let extraQ = {};
    try {
      const parsedExtraQ = JSON.parse(String(row[11] || '{}'));
      if (parsedExtraQ && typeof parsedExtraQ === 'object') extraQ = parsedExtraQ;
    } catch (e2) {}
    const reqStr = String(row[5] || '').trim().toLowerCase();
    const enStr = String(row[9] === undefined || row[9] === '' ? 'true' : row[9]).trim().toLowerCase();
    list.push({
      id: String(row[0] || ('q_' + (i + 1))).trim(),
      label: label,
      labelEn: String(row[2] || '').trim() || undefined,
      labelTh: String(row[3] || '').trim() || undefined,
      description: String(extraQ.description || '').trim() || undefined,
      descriptionEn: String(extraQ.descriptionEn || '').trim() || undefined,
      descriptionTh: String(extraQ.descriptionTh || '').trim() || undefined,
      type: String(row[4] || 'text').trim() || 'text',
      required: (reqStr === 'true' || reqStr === '1' || reqStr === 'نعم'),
      options: opts.length > 0 ? opts : undefined,
      optionsEn: Array.isArray(extraQ.optionsEn) && extraQ.optionsEn.length > 0 ? extraQ.optionsEn : undefined,
      optionsTh: Array.isArray(extraQ.optionsTh) && extraQ.optionsTh.length > 0 ? extraQ.optionsTh : undefined,
      placeholder: String(row[7] || '').trim() || undefined,
      placeholderEn: String(extraQ.placeholderEn || '').trim() || undefined,
      placeholderTh: String(extraQ.placeholderTh || '').trim() || undefined,
      guideUrl: String(row[8] || '').trim() || undefined,
      enabled: !(enStr === 'false' || enStr === '0' || enStr === 'لا'),
      sortOrder: Number(row[10]) || (i + 1)
    });
  }
  list.sort(function (a, b) { return (a.sortOrder || 0) - (b.sortOrder || 0); });
  return list;
}

function writeRegistrationQuestionsGS(ss, questions) {
  const sheet = getRegistrationQuestionsSheetGS(ss);
  if (sheet.getLastRow() > 1) {
    sheet.getRange(2, 1, sheet.getLastRow() - 1, Math.max(12, sheet.getLastColumn())).clearContent();
  }
  const list = Array.isArray(questions) ? questions : [];
  if (list.length === 0) return;
  const rows = list.map(function (q, idx) {
    const extraPayload = {
      description: q.description || '',
      descriptionEn: q.descriptionEn || '',
      descriptionTh: q.descriptionTh || '',
      placeholderEn: q.placeholderEn || '',
      placeholderTh: q.placeholderTh || '',
      optionsEn: Array.isArray(q.optionsEn) ? q.optionsEn : undefined,
      optionsTh: Array.isArray(q.optionsTh) ? q.optionsTh : undefined
    };
    return [
      String(q.id || ('q_' + (idx + 1))),
      String(q.label || ''),
      String(q.labelEn || ''),
      String(q.labelTh || ''),
      String(q.type || 'text'),
      q.required ? 'نعم' : 'لا',
      JSON.stringify(Array.isArray(q.options) ? q.options : []),
      String(q.placeholder || ''),
      String(q.guideUrl || ''),
      q.enabled === false ? 'لا' : 'نعم',
      Number(q.sortOrder) || (idx + 1),
      JSON.stringify(extraPayload)
    ];
  });
  sheet.getRange(2, 1, rows.length, 12).setValues(rows);
}

// =========================================================================
// 4. طلبات_التسجيل (14 exact Arabic columns matching spoke-2)
// =========================================================================
function getRegistrationSubmissionsSheetGS(ss) {
  let sheet = ss.getSheetByName(REG_SUBMISSIONS_SHEET_NAME);
  const headers = [
    'تاريخ التسجيل', 'رقم المشترك ID', 'اسم المتقدم', 'البرنامج الحالي',
    'المرحلة', 'الحالة', 'قنوات التواصل / تيليغرام', 'البريد الإلكتروني',
    'رقم الهاتف', 'الإجابات JSON', 'المرفقات JSON', 'ملاحظات الإدارة',
    'معرف الجهاز', 'الموقع الجغرافي'
  ];
  if (!sheet) {
    sheet = ss.insertSheet(REG_SUBMISSIONS_SHEET_NAME);
    sheet.appendRow(headers);
    sheet.getRange(1, 1, 1, headers.length).setBackground('#0c3868').setFontColor('#ffffff').setFontWeight('bold');
    sheet.getRange('B:B').setNumberFormat('@');
    sheet.getRange('I:I').setNumberFormat('@');
    sheet.setFrozenRows(1);
    sheet.setRightToLeft(true);
  } else {
    if (sheet.getLastRow() >= 1 && sheet.getLastColumn() < 14) {
      sheet.getRange(1, 13, 1, 2).setValues([['معرف الجهاز', 'الموقع الجغرافي']])
        .setBackground('#0c3868').setFontColor('#ffffff').setFontWeight('bold');
    }
    try { sheet.getRange('I:I').setNumberFormat('@'); } catch (fmtErr) {}
  }
  return sheet;
}

function readRegistrationSubmissionsGS(ss) {
  const sheet = ss.getSheetByName(REG_SUBMISSIONS_SHEET_NAME);
  if (!sheet || sheet.getLastRow() < 2) return [];
  const rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, Math.max(14, sheet.getLastColumn())).getValues();
  const list = [];
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const regId = normRegDigitsGS(row[1]);
    const name = String(row[2] || '').trim();
    if (!regId && !name) continue;
    let ansObj = {};
    try { ansObj = JSON.parse(String(row[9] || '{}')); } catch (e) {}
    let attArr = [];
    try { attArr = JSON.parse(String(row[10] || '[]')); } catch (e) {}
    list.push({
      rowIndex: i + 2,
      submittedAt: String(row[0] || '').trim(),
      registrationId: regId,
      studentName: name,
      programId: String(row[3] || 'prog_default').trim() || 'prog_default',
      stage: String(row[4] || 'stage1_default').trim() || 'stage1_default',
      status: String(row[5] || '').trim(),
      telegramUsername: String(row[6] || '').trim() || undefined,
      email: String(row[7] || '').trim() || undefined,
      phone: String(row[8] || '').trim() || undefined,
      answers: (ansObj && typeof ansObj === 'object') ? ansObj : {},
      attachments: Array.isArray(attArr) ? attArr : [],
      adminNotes: String(row[11] || '').trim() || undefined,
      deviceId: String(row[12] || '').trim() || undefined,
      location: String(row[13] || '').trim() || undefined
    });
  }
  return list.reverse();
}

// =========================================================================
// 5. طلبات_البرامج (13 exact Arabic columns matching spoke-2)
// =========================================================================
function getProgramRequestsSheetGS(ss) {
  let sheet = ss.getSheetByName(PROGRAM_REQUESTS_SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(PROGRAM_REQUESTS_SHEET_NAME);
    const headers = [
      'رقم الطلب', 'التاريخ والوقت', 'رقم المشترك ID', 'اسم المشترك',
      'البرنامج الحالي', 'معرف بطاقة البرنامج', 'اسم البرنامج المطلوب', 'معرف البرنامج بالجدول',
      'الحالة', 'وصف الحالة', 'ملاحظة المشترك', 'ملاحظة الإدارة', 'بيانات المتجر JSON'
    ];
    sheet.appendRow(headers);
    sheet.getRange(1, 1, 1, headers.length).setBackground('#1e3a8a').setFontColor('#ffffff').setFontWeight('bold');
    sheet.setFrozenRows(1);
    sheet.setRightToLeft(true);
  }
  return sheet;
}

function readProgramRequestsGS(ss) {
  const sheet = ss.getSheetByName(PROGRAM_REQUESTS_SHEET_NAME);
  if (!sheet || sheet.getLastRow() < 2) return [];
  const rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, Math.max(13, sheet.getLastColumn())).getValues();
  const list = [];
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const reqId = String(row[0] || '').trim();
    const regId = String(row[2] || '').trim().toUpperCase() === 'NEW' ? 'NEW' : normRegDigitsGS(row[2]);
    const sName = String(row[3] || '').trim();
    if (!reqId && !regId && !sName) continue;
    let extraStore = {};
    try { if (row[12]) extraStore = JSON.parse(String(row[12])) || {}; } catch (e) {}
    list.push({
      rowIndex: i + 2,
      requestId: reqId || ('preq_' + (i + 1)),
      requestedAt: String(row[1] || '').trim(),
      registrationId: regId,
      studentName: sName,
      currentProgramId: String(row[4] || '').trim() || undefined,
      targetProgramCardId: String(row[5] || '').trim(),
      targetProgramTitle: String(row[6] || '').trim(),
      targetProgramId: String(row[7] || '').trim() || undefined,
      targetClassroomId: extraStore.targetClassroomId || undefined,
      targetClassroomName: extraStore.targetClassroomName || undefined,
      status: String(row[8] || 'pending').trim() || 'pending',
      statusLabel: String(row[9] || 'قيد المراجعة').trim(),
      studentNote: String(row[10] || '').trim() || undefined,
      adminNotes: String(row[11] || '').trim() || undefined,
      phone: extraStore.phone || undefined,
      telegramUsername: extraStore.telegramUsername || undefined,
      email: extraStore.email || undefined,
      paymentMethod: extraStore.paymentMethod || undefined,
      bankReference: extraStore.bankReference || undefined,
      pricePaid: extraStore.pricePaid !== undefined ? Number(extraStore.pricePaid) : undefined,
      source: extraStore.source || undefined,
      isWaitlist: Boolean(extraStore.isWaitlist)
    });
  }
  return list.reverse();
}

function uploadPortalBase64ToDriveGS(ss, dataUrlOrBase64, mimeType, fileName, folderId) {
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
  let folder = null;
  if (folderId) {
    try { folder = DriveApp.getFolderById(folderId); } catch (e) {}
  }
  if (!folder) {
    const folders = DriveApp.getFoldersByName('Flipbook_Portal_Media');
    folder = folders.hasNext() ? folders.next() : DriveApp.createFolder('Flipbook_Portal_Media');
  }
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
      maxDevices: Number(r.MaxDevices) || 1,
      devices: parseJsonSafe(r.DevicesJSON, []),
      requireLocation: r.RequireLocation === true || String(r.RequireLocation).toLowerCase() === 'true',
      directLoginUrl: String(r.DirectLoginUrl || '').trim(),
      qrImageUrl: String(r.QRImage || '').trim(),
      programId: String(r.ProgramId || '').trim(),
      telegramDirectUrl: String(r.TelegramDirectUrl || '').trim(),
      telegramQrImageUrl: String(r.TelegramQRImage || '').trim(),
      classroomId: String(r.ClassroomId || '').trim(),
      email: String(r.Email || '').trim(),
      photoUrl: String(r.PhotoUrl || '').trim(),
      preferredLang: String(r.PreferredLang || 'ar').trim()
    };
  }).filter(function (rg) { return (rg.id || rg.name) && rg.id !== 'ID'; });
}

function generateNextRegistrantIdGS(ss, mode, length) {
  const existing = readAllPortalRegistrantsGS(ss);
  let maxNum = 1000;
  const used = {};
  for (let i = 0; i < existing.length; i++) {
    const clean = normRegDigitsGS(existing[i].id);
    if (clean) used[clean] = true;
    const n = parseInt(clean, 10);
    if (!isNaN(n) && n >= maxNum && n < 99999999) maxNum = n;
  }
  try {
    const subs = readRegistrationSubmissionsGS(ss);
    for (let j = 0; j < subs.length; j++) {
      const cleanS = normRegDigitsGS(subs[j].registrationId);
      if (cleanS) used[cleanS] = true;
    }
  } catch (e) {}

  if (String(mode || 'random').trim() === 'sequential') {
    let nextNum = maxNum + 1;
    while (used[String(nextNum)]) nextNum++;
    return String(nextNum);
  }
  const safeLen = Math.min(9, Math.max(5, Number(length) || 7));
  const minVal = Math.pow(10, safeLen - 1);
  const maxVal = Math.pow(10, safeLen) - 1;
  const span = maxVal - minVal + 1;
  for (let attempt = 0; attempt < 1000; attempt++) {
    const cand = String(minVal + Math.floor(Math.random() * span));
    if (!used[cand]) return cand;
  }
  return String(minVal + Math.floor(Math.random() * span));
}

function findTelegramChatIdForStudentPortalGS(ss, studentId, studentName) {
  try {
    const users = typeof readTelegramUsersGS === 'function' ? readTelegramUsersGS(ss) : [];
    const targetId = normRegDigitsGS(studentId || '');
    const targetName = normRegArabicGS(studentName || '');
    for (let i = 0; i < users.length; i++) {
      if (users[i].enabled === false || !users[i].chatId) continue;
      if (targetId && normRegDigitsGS(users[i].studentId) === targetId) {
        return String(users[i].chatId);
      }
      if (!targetId && targetName && normRegArabicGS(users[i].studentName) === targetName) {
        return String(users[i].chatId);
      }
    }
  } catch (err) {}
  return '';
}
`;
