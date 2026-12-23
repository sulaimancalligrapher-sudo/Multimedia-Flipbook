/**
 * Modular Google Apps Script handlers for the Marking & Correction suite.
 * Preserves the exact spoke-2 sheet names:
 * - تصحيح_الواجبات (unified teacher corrections)
 * - إعدادات_التصحيح (cloud config: Drive/Cloudinary/Telegram/presets/stickers/watermark)
 * - فيديو_التصحيح (synced for interactive video lessons)
 */

export const APPS_SCRIPT_MARKING_CONSTANTS = String.raw`
const MARKING_CORRECTIONS_SHEET = 'تصحيح_الواجبات';
const MARKING_CONFIG_SHEET = 'إعدادات_التصحيح';
const MARKING_CONFIG_HEADERS = ['key', 'value', 'updatedAt'];
const MARKING_CORRECTIONS_HEADERS = [
  'submissionKey',
  'exerciseType',
  'studentId',
  'studentName',
  'lessonSubject',
  'itemTitle',
  'status',
  'score',
  'notes',
  'correctedImageUrl',
  'additionalImagesJson',
  'teacherAudioUrl',
  'teacherAudiosJson',
  'teacherVideoUrl',
  'teacherVideosJson',
  'stickerSymbol',
  'stickerLabel',
  'imageStatus',
  'imageScore',
  'imageRatingLabel',
  'imageNotes',
  'imageStickerSymbol',
  'imageStickerLabel',
  'imageLinksJson',
  'audioStatus',
  'audioScore',
  'audioRatingLabel',
  'audioNotes',
  'audioStickerSymbol',
  'audioStickerLabel',
  'audioLinksJson',
  'allowRetry',
  'ratingLabel',
  'teacherName',
  'updatedAt'
];
`;

export const APPS_SCRIPT_MARKING_INIT = String.raw`
      getMarkingCorrectionsSheetGS(ss);
      ensureSheet(ss, MARKING_CONFIG_SHEET, MARKING_CONFIG_HEADERS);
`;

export const APPS_SCRIPT_MARKING_GET_HANDLERS = String.raw`
    // ---- Marking & Correction (تصحيح_الواجبات / إعدادات_التصحيح / فيديو_التصحيح) ----
    if (action === 'get_marking_workspace_data') {
      const config = readMarkingConfigGS(ss);
      const corrections = readAllMarkingCorrectionsGS(ss);
      const videoCorrections = readAllVideoCorrections(ss);
      const writingSubmissions = readMarkingWritingSubmissionsGS(ss);
      const pronunciationSubmissions = readMarkingPronunciationSubmissionsGS(ss);
      const videoSubmissions = readMarkingVideoSubmissionsGS(ss);
      const dictationSubmissions = readMarkingDictationSubmissionsGS(ss);
      const registrants = readMarkingRegistrantsGS(ss);
      return jsonResponse({
        success: true,
        markingHandled: true,
        config: config,
        corrections: corrections,
        videoCorrections: videoCorrections,
        writingSubmissions: writingSubmissions,
        pronunciationSubmissions: pronunciationSubmissions,
        videoSubmissions: videoSubmissions,
        dictationSubmissions: dictationSubmissions,
        registrants: registrants
      });
    }

    if (action === 'get_student_corrections') {
      const qId = normalizeMarkingIdGS(params.studentId);
      const qName = String(params.studentName || '').trim().toLowerCase();
      const allCorr = readAllMarkingCorrectionsGS(ss);
      const matched = allCorr.filter(function (c) {
        const cId = normalizeMarkingIdGS(c.studentId);
        const cName = String(c.studentName || '').trim().toLowerCase();
        return (qId && cId === qId) || (qName && cName === qName);
      });
      // Merge فيديو_التصحيح if not already in تصحيح_الواجبات
      const seenKeys = {};
      for (let i = 0; i < matched.length; i++) {
        seenKeys[matched[i].submissionKey] = true;
      }
      const vCorrs = readAllVideoCorrections(ss);
      for (let j = 0; j < vCorrs.length; j++) {
        const vc = vCorrs[j];
        const vcId = normalizeMarkingIdGS(vc.studentId);
        const vcName = String(vc.studentName || '').trim().toLowerCase();
        if (!((qId && vcId === qId) || (qName && vcName === qName))) continue;
        const vKey = 'video::' + (vcId || vcName) + '::' + String(vc.lessonTitle || '').trim().toLowerCase();
        if (!seenKeys[vKey]) {
          matched.push({
            id: 'vc-' + vKey,
            submissionKey: vKey,
            exerciseType: 'video',
            studentId: vc.studentId,
            studentName: vc.studentName,
            lessonSubject: 'فيديو تفاعلي',
            itemTitle: vc.lessonTitle,
            status: (vc.imageStatus === 'يحتاج إعادة' || vc.audioStatus === 'يحتاج إعادة') ? 'retry' : 'corrected',
            score: vc.imageScore !== '' ? Number(vc.imageScore) : (vc.audioScore !== '' ? Number(vc.audioScore) : undefined),
            notes: [vc.imageNotes, vc.audioNotes].filter(Boolean).join('\n'),
            correctedImageUrl: vc.correctedImage || undefined,
            additionalImages: Array.isArray(vc.additionalImages) ? vc.additionalImages : [],
            teacherAudioUrl: (Array.isArray(vc.teacherAudios) && vc.teacherAudios[0]) || undefined,
            teacherAudios: Array.isArray(vc.teacherAudios) ? vc.teacherAudios : [],
            teacherVideoUrl: (Array.isArray(vc.teacherVideos) && vc.teacherVideos[0]) || undefined,
            teacherVideos: Array.isArray(vc.teacherVideos) ? vc.teacherVideos : [],
            imageStatus: vc.imageStatus === 'يحتاج إعادة' ? 'retry' : (vc.imageStatus ? 'corrected' : undefined),
            imageScore: vc.imageScore,
            imageRatingLabel: vc.imageStatus || undefined,
            imageNotes: vc.imageNotes || undefined,
            audioStatus: vc.audioStatus === 'يحتاج إعادة' ? 'retry' : (vc.audioStatus ? 'corrected' : undefined),
            audioScore: vc.audioScore,
            audioRatingLabel: vc.audioStatus || undefined,
            audioNotes: vc.audioNotes || undefined,
            updatedAt: vc.audioDate || vc.imageDate || vc.updatedAt || ''
          });
        }
      }
      return jsonResponse({ success: true, markingHandled: true, corrections: matched });
    }

    if (action === 'get_student_achievement_summary') {
      const qId = normalizeMarkingIdGS(params.studentId);
      const qName = String(params.studentName || '').trim().toLowerCase();
      const summary = buildStudentAchievementSummaryGS(ss, qId, qName, String(params.studentName || ''));
      return jsonResponse({ success: true, markingHandled: true, summary: summary });
    }

    if (action === 'list_marking_media_files') {
      return jsonResponse(listMarkingMediaFilesGS(ss));
    }
`;

export const APPS_SCRIPT_MARKING_POST_HANDLERS = String.raw`
    // ---- Marking & Correction POST Actions ----
    if (action === 'save_marking_config') {
      const cfg = body.config || {};
      const sheet = ensureSheet(ss, MARKING_CONFIG_SHEET, MARKING_CONFIG_HEADERS);
      const now = new Date().toISOString();
      upsertRowByKeys(
        sheet,
        MARKING_CONFIG_HEADERS,
        [{ header: 'key', value: 'marking_config_json' }],
        {
          key: 'marking_config_json',
          value: JSON.stringify(cfg),
          updatedAt: now
        }
      );
      return jsonResponse({
        success: true,
        markingHandled: true,
        message: 'تم حفظ إعدادات التصحيح والسحابة في ورقة إعدادات_التصحيح بنجاح!'
      });
    }

    if (action === 'upload_marking_media') {
      const mediaType = String(body.mediaType || 'image').trim();
      const base64Data = String(body.base64Data || '');
      if (!base64Data) {
        return jsonResponse({ success: false, markingHandled: true, error: 'لا توجد بيانات ملف للرفع.' });
      }
      const mimeType = String(
        body.mimeType ||
        (mediaType === 'audio' ? 'audio/webm' : mediaType === 'video' ? 'video/webm' : mediaType === 'pdf' ? 'application/pdf' : 'image/png')
      );
      const fileName = String(body.fileName || ('marking_' + mediaType + '_' + Date.now()));
      const uploadedUrl = uploadBase64ToMarkingDriveGS(ss, base64Data, mimeType, fileName);
      return jsonResponse({
        success: true,
        markingHandled: true,
        url: uploadedUrl
      });
    }

    if (action === 'save_marking_correction') {
      const teacherName = String(body.teacherName || 'المعلم').trim();
      const payload = body.correction || {};
      const saved = saveSingleMarkingCorrectionGS(ss, payload, teacherName);
      return jsonResponse({
        success: true,
        markingHandled: true,
        correction: saved,
        telegramNotified: false
      });
    }

    if (action === 'save_marking_batch') {
      const teacherName = String(body.teacherName || 'المعلم').trim();
      const items = Array.isArray(body.items) ? body.items : [];
      if (items.length === 0) {
        return jsonResponse({ success: false, markingHandled: true, error: 'لا توجد عناصر محددة للحفظ.' });
      }
      let sharedCorrectedImageUrl = String(body.sharedCorrectedImageUrl || '').trim();
      if (body.sharedCorrectedImageBase64) {
        sharedCorrectedImageUrl = uploadBase64ToMarkingDriveGS(ss, body.sharedCorrectedImageBase64, 'image/png', 'batch_corr_' + Date.now() + '.png');
      }
      const sharedAdditionalImages = Array.isArray(body.sharedAdditionalImages) ? body.sharedAdditionalImages.slice() : [];
      if (Array.isArray(body.sharedAdditionalImagesBase64)) {
        for (let i = 0; i < body.sharedAdditionalImagesBase64.length; i++) {
          const b64 = String(body.sharedAdditionalImagesBase64[i] || '');
          if (b64) {
            sharedAdditionalImages.push(uploadBase64ToMarkingDriveGS(ss, b64, 'image/png', 'batch_extra_' + i + '_' + Date.now() + '.png'));
          }
        }
      }
      let sharedTeacherAudioUrl = String(body.sharedTeacherAudioUrl || '').trim();
      if (body.sharedTeacherAudioBase64) {
        sharedTeacherAudioUrl = uploadBase64ToMarkingDriveGS(ss, body.sharedTeacherAudioBase64, 'audio/webm', 'batch_audio_' + Date.now() + '.webm');
      }
      const sharedTeacherAudios = Array.isArray(body.sharedTeacherAudios) ? body.sharedTeacherAudios.slice() : [];
      if (Array.isArray(body.sharedTeacherAudiosBase64)) {
        for (let j = 0; j < body.sharedTeacherAudiosBase64.length; j++) {
          const ab64 = String(body.sharedTeacherAudiosBase64[j] || '');
          if (ab64) {
            sharedTeacherAudios.push(uploadBase64ToMarkingDriveGS(ss, ab64, 'audio/webm', 'batch_aud_' + j + '_' + Date.now() + '.webm'));
          }
        }
      }
      if (sharedTeacherAudioUrl && sharedTeacherAudios.indexOf(sharedTeacherAudioUrl) === -1) {
        sharedTeacherAudios.unshift(sharedTeacherAudioUrl);
      }
      const sharedTeacherVideos = Array.isArray(body.sharedTeacherVideos) ? body.sharedTeacherVideos.slice() : [];
      if (body.sharedTeacherVideoUrl && sharedTeacherVideos.indexOf(body.sharedTeacherVideoUrl) === -1) {
        sharedTeacherVideos.unshift(String(body.sharedTeacherVideoUrl));
      }

      const savedList = [];
      for (let k = 0; k < items.length; k++) {
        const it = items[k] || {};
        const merged = {
          submissionKey: it.submissionKey,
          exerciseType: it.exerciseType,
          studentId: it.studentId,
          studentName: it.studentName,
          lessonSubject: it.lessonSubject,
          itemTitle: it.itemTitle,
          status: it.status,
          saveMode: it.saveMode || body.saveMode || 'full',
          score: it.score,
          ratingLabel: it.ratingLabel,
          notes: it.notes,
          correctedImageUrl: it.correctedImageUrl || sharedCorrectedImageUrl || undefined,
          additionalImages: (Array.isArray(it.additionalImages) && it.additionalImages.length > 0) ? it.additionalImages : sharedAdditionalImages,
          imageLinks: (Array.isArray(it.imageLinks) && it.imageLinks.length > 0) ? it.imageLinks : (Array.isArray(body.sharedImageLinks) ? body.sharedImageLinks : undefined),
          teacherAudioUrl: it.teacherAudioUrl || sharedTeacherAudioUrl || undefined,
          teacherAudios: (Array.isArray(it.teacherAudios) && it.teacherAudios.length > 0) ? it.teacherAudios : sharedTeacherAudios,
          audioLinks: (Array.isArray(it.audioLinks) && it.audioLinks.length > 0) ? it.audioLinks : (Array.isArray(body.sharedAudioLinks) ? body.sharedAudioLinks : undefined),
          teacherVideoUrl: it.teacherVideoUrl || body.sharedTeacherVideoUrl || undefined,
          teacherVideos: (Array.isArray(it.teacherVideos) && it.teacherVideos.length > 0) ? it.teacherVideos : sharedTeacherVideos,
          stickerSymbol: it.stickerSymbol || body.sharedStickerSymbol,
          stickerLabel: it.stickerLabel || body.sharedStickerLabel,
          imageStatus: it.imageStatus,
          imageScore: it.imageScore,
          imageRatingLabel: it.imageRatingLabel,
          imageNotes: it.imageNotes,
          imageStickerSymbol: body.sharedImageStickerSymbol,
          imageStickerLabel: body.sharedImageStickerLabel,
          audioStatus: it.audioStatus,
          audioScore: it.audioScore,
          audioRatingLabel: it.audioRatingLabel,
          audioNotes: it.audioNotes,
          audioStickerSymbol: body.sharedAudioStickerSymbol,
          audioStickerLabel: body.sharedAudioStickerLabel,
          allowRetry: it.allowRetry
        };
        savedList.push(saveSingleMarkingCorrectionGS(ss, merged, teacherName));
      }
      return jsonResponse({
        success: true,
        markingHandled: true,
        count: savedList.length,
        telegramSentCount: 0,
        corrections: savedList
      });
    }

    if (action === 'clear_marking_correction') {
      const subKey = String(body.submissionKey || '').trim();
      const deleted = deleteMarkingCorrectionsByKeysGS(ss, subKey ? [subKey] : []);
      return jsonResponse({ success: true, markingHandled: true, count: deleted });
    }

    if (action === 'clear_marking_batch') {
      const keys = Array.isArray(body.submissionKeys) ? body.submissionKeys.map(String) : [];
      const deleted = deleteMarkingCorrectionsByKeysGS(ss, keys);
      return jsonResponse({ success: true, markingHandled: true, count: deleted });
    }

    if (action === 'delete_marking_media_file') {
      const result = deleteMarkingMediaFileGS(ss, String(body.fileId || '').trim(), String(body.url || '').trim());
      return jsonResponse(result);
    }

    if (action === 'translate_marking_text') {
      const text = String(body.text || '').trim();
      const sourceLang = String(body.sourceLang || 'ar').trim();
      if (!text) {
        return jsonResponse({ success: true, markingHandled: true, translatedText: '', translations: { th: '', en: '' } });
      }
      if (Array.isArray(body.targetLangs) && body.targetLangs.length > 0) {
        const translations = {};
        for (let t = 0; t < body.targetLangs.length; t++) {
          const tl = String(body.targetLangs[t] || '').trim();
          if (!tl) continue;
          try {
            translations[tl] = LanguageApp.translate(text, sourceLang, tl);
          } catch (err) {
            translations[tl] = '';
          }
        }
        return jsonResponse({ success: true, markingHandled: true, translations: translations });
      }
      const targetLang = String(body.targetLang || 'en').trim();
      try {
        const translatedText = LanguageApp.translate(text, sourceLang, targetLang);
        return jsonResponse({ success: true, markingHandled: true, translatedText: translatedText });
      } catch (err) {
        return jsonResponse({ success: false, markingHandled: true, error: 'تعذر الترجمة عبر Google Apps Script: ' + String(err) });
      }
    }
`;

export const APPS_SCRIPT_MARKING_HELPERS = String.raw`
function normalizeMarkingIdGS(val) {
  return String(val || '')
    .replace(/[٠-٩]/g, function (d) { return String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)); })
    .replace(/[۰-۹]/g, function (d) { return String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)); })
    .trim();
}

function getMarkingCorrectionsSheetGS(ss) {
  const sheet = ensureSheet(ss, MARKING_CORRECTIONS_SHEET, MARKING_CORRECTIONS_HEADERS);
  const existingLastCol = Math.max(1, sheet.getLastColumn());
  const firstRow = sheet.getRange(1, 1, 1, existingLastCol).getValues()[0].map(String);
  let changed = false;
  for (let i = 0; i < MARKING_CORRECTIONS_HEADERS.length; i++) {
    const h = MARKING_CORRECTIONS_HEADERS[i];
    if (firstRow.indexOf(h) === -1) {
      firstRow.push(h);
      changed = true;
    }
  }
  if (changed) {
    if (sheet.getMaxColumns() < firstRow.length) {
      sheet.insertColumnsAfter(sheet.getMaxColumns(), firstRow.length - sheet.getMaxColumns());
    }
    sheet.getRange(1, 1, 1, firstRow.length).setValues([firstRow]);
  }
  return sheet;
}

function getMarkingDriveFolderGS(ss) {
  const settings = readSettingsObject(ss);
  const rawFolderId = extractDriveFolderId(settings.driveFolderId || '');
  if (rawFolderId) {
    try {
      const parent = DriveApp.getFolderById(rawFolderId);
      const sub = parent.getFoldersByName('Flipbook_Marking_Media');
      return sub.hasNext() ? sub.next() : parent.createFolder('Flipbook_Marking_Media');
    } catch (err) {}
  }
  const folders = DriveApp.getFoldersByName('Flipbook_Marking_Media');
  return folders.hasNext() ? folders.next() : DriveApp.createFolder('Flipbook_Marking_Media');
}

function uploadBase64ToMarkingDriveGS(ss, dataUrlOrBase64, mimeType, fileName) {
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
  const folder = getMarkingDriveFolderGS(ss);
  const file = folder.createFile(blob);
  try {
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  } catch (err) {}
  const fileId = file.getId();
  if (actualMime.indexOf('image/') === 0) {
    return 'https://lh3.googleusercontent.com/d/' + fileId;
  }
  return 'https://drive.google.com/uc?export=view&id=' + fileId;
}

function readMarkingConfigGS(ss) {
  const sheet = ensureSheet(ss, MARKING_CONFIG_SHEET, MARKING_CONFIG_HEADERS);
  const rows = readSheetObjects(sheet);
  for (let i = 0; i < rows.length; i++) {
    if (String(rows[i].key || '').trim() === 'marking_config_json') {
      const parsed = parseJsonSafe(rows[i].value, {});
      return (parsed && typeof parsed === 'object') ? parsed : {};
    }
  }
  return {};
}

function rowToMarkingRecordGS(r) {
  return {
    id: String(r.submissionKey || '').trim(),
    submissionKey: String(r.submissionKey || '').trim(),
    exerciseType: String(r.exerciseType || 'writing').trim(),
    studentId: String(r.studentId || '').trim(),
    studentName: String(r.studentName || '').trim(),
    lessonSubject: String(r.lessonSubject || '').trim(),
    itemTitle: String(r.itemTitle || '').trim(),
    status: String(r.status || 'corrected').trim(),
    score: (r.score !== '' && r.score !== undefined && !isNaN(Number(r.score))) ? Number(r.score) : undefined,
    ratingLabel: String(r.ratingLabel || '').trim() || undefined,
    notes: String(r.notes || ''),
    correctedImageUrl: String(r.correctedImageUrl || '').trim() || undefined,
    additionalImages: parseJsonSafe(r.additionalImagesJson, []),
    teacherAudioUrl: String(r.teacherAudioUrl || '').trim() || undefined,
    teacherAudios: parseJsonSafe(r.teacherAudiosJson, []),
    teacherVideoUrl: String(r.teacherVideoUrl || '').trim() || undefined,
    teacherVideos: parseJsonSafe(r.teacherVideosJson, []),
    stickerSymbol: String(r.stickerSymbol || '').trim() || undefined,
    stickerLabel: String(r.stickerLabel || '').trim() || undefined,
    imageStatus: String(r.imageStatus || '').trim() || undefined,
    imageScore: r.imageScore !== undefined && r.imageScore !== '' ? r.imageScore : undefined,
    imageRatingLabel: String(r.imageRatingLabel || '').trim() || undefined,
    imageNotes: String(r.imageNotes || '').trim() || undefined,
    imageStickerSymbol: String(r.imageStickerSymbol || '').trim() || undefined,
    imageStickerLabel: String(r.imageStickerLabel || '').trim() || undefined,
    imageLinks: parseJsonSafe(r.imageLinksJson, []),
    audioStatus: String(r.audioStatus || '').trim() || undefined,
    audioScore: r.audioScore !== undefined && r.audioScore !== '' ? r.audioScore : undefined,
    audioRatingLabel: String(r.audioRatingLabel || '').trim() || undefined,
    audioNotes: String(r.audioNotes || '').trim() || undefined,
    audioStickerSymbol: String(r.audioStickerSymbol || '').trim() || undefined,
    audioStickerLabel: String(r.audioStickerLabel || '').trim() || undefined,
    audioLinks: parseJsonSafe(r.audioLinksJson, []),
    allowRetry: String(r.allowRetry || '').toLowerCase() === 'true',
    teacherName: String(r.teacherName || '').trim() || undefined,
    updatedAt: String(r.updatedAt || '').trim()
  };
}

function readAllMarkingCorrectionsGS(ss) {
  const sheet = getMarkingCorrectionsSheetGS(ss);
  return readSheetObjects(sheet)
    .map(rowToMarkingRecordGS)
    .filter(function (c) { return Boolean(c.submissionKey); });
}

function uniqueStringsGS(arr) {
  const out = [];
  const seen = {};
  for (let i = 0; i < arr.length; i++) {
    const s = String(arr[i] || '').trim();
    if (s && !seen[s]) {
      seen[s] = true;
      out.push(s);
    }
  }
  return out;
}

function saveSingleMarkingCorrectionGS(ss, payload, teacherName) {
  const sheet = getMarkingCorrectionsSheetGS(ss);
  const headers = sheet.getRange(1, 1, 1, Math.max(1, sheet.getLastColumn())).getValues()[0].map(String);
  const subKey = String(payload.submissionKey || '').trim();
  const existingAll = readAllMarkingCorrectionsGS(ss);
  let existing = null;
  for (let i = 0; i < existingAll.length; i++) {
    if (existingAll[i].submissionKey === subKey) {
      existing = existingAll[i];
      break;
    }
  }
  const mode = String(payload.saveMode || 'full').trim();
  const isAppend = mode === 'append_image' || mode === 'append_audio' || mode === 'append_both';
  const touchImage = mode === 'full' || mode === 'image_only' || mode === 'append_image' || mode === 'append_both';
  const touchAudio = mode === 'full' || mode === 'audio_only' || mode === 'append_audio' || mode === 'append_both';

  let correctedImageUrl = (existing && existing.correctedImageUrl) || '';
  if (touchImage) {
    if (payload.correctedImageBase64) {
      correctedImageUrl = uploadBase64ToMarkingDriveGS(ss, payload.correctedImageBase64, 'image/png', 'corr_img_' + Date.now() + '.png');
    } else if (payload.correctedImageUrl !== undefined) {
      correctedImageUrl = String(payload.correctedImageUrl || '').trim();
    }
  }

  let additionalImages = (existing && Array.isArray(existing.additionalImages)) ? existing.additionalImages.slice() : [];
  if (touchImage) {
    const newExtras = Array.isArray(payload.additionalImages) ? payload.additionalImages.slice() : [];
    if (Array.isArray(payload.additionalImagesBase64)) {
      for (let a = 0; a < payload.additionalImagesBase64.length; a++) {
        const b64 = String(payload.additionalImagesBase64[a] || '');
        if (b64) {
          newExtras.push(uploadBase64ToMarkingDriveGS(ss, b64, 'image/png', 'corr_extra_' + a + '_' + Date.now() + '.png'));
        }
      }
    }
    additionalImages = isAppend ? uniqueStringsGS(additionalImages.concat(newExtras)) : uniqueStringsGS(newExtras);
  }

  let teacherAudioUrl = (existing && existing.teacherAudioUrl) || '';
  let teacherAudios = (existing && Array.isArray(existing.teacherAudios)) ? existing.teacherAudios.slice() : [];
  if (touchAudio) {
    const newAuds = Array.isArray(payload.teacherAudios) ? payload.teacherAudios.slice() : [];
    if (payload.teacherAudioBase64) {
      teacherAudioUrl = uploadBase64ToMarkingDriveGS(ss, payload.teacherAudioBase64, 'audio/webm', 'corr_aud_' + Date.now() + '.webm');
      newAuds.unshift(teacherAudioUrl);
    } else if (payload.teacherAudioUrl !== undefined) {
      teacherAudioUrl = String(payload.teacherAudioUrl || '').trim();
      if (teacherAudioUrl && newAuds.indexOf(teacherAudioUrl) === -1) newAuds.unshift(teacherAudioUrl);
    }
    if (Array.isArray(payload.teacherAudiosBase64)) {
      for (let b = 0; b < payload.teacherAudiosBase64.length; b++) {
        const ab64 = String(payload.teacherAudiosBase64[b] || '');
        if (ab64) {
          newAuds.push(uploadBase64ToMarkingDriveGS(ss, ab64, 'audio/webm', 'corr_aud_' + b + '_' + Date.now() + '.webm'));
        }
      }
    }
    teacherAudios = isAppend ? uniqueStringsGS(teacherAudios.concat(newAuds)) : uniqueStringsGS(newAuds);
    if (!teacherAudioUrl && teacherAudios.length > 0) teacherAudioUrl = teacherAudios[0];
  }

  let teacherVideoUrl = (existing && existing.teacherVideoUrl) || '';
  let teacherVideos = (existing && Array.isArray(existing.teacherVideos)) ? existing.teacherVideos.slice() : [];
  if (touchAudio || touchImage) {
    const incomingVideos = Array.isArray(payload.teacherVideos) ? payload.teacherVideos.slice() : [];
    if (payload.teacherVideoUrl && incomingVideos.indexOf(payload.teacherVideoUrl) === -1) {
      incomingVideos.unshift(String(payload.teacherVideoUrl));
    }
    if (incomingVideos.length > 0 || !isAppend) {
      teacherVideos = isAppend ? uniqueStringsGS(teacherVideos.concat(incomingVideos)) : uniqueStringsGS(incomingVideos);
      teacherVideoUrl = teacherVideos[0] || '';
    }
  }

  const now = new Date().toISOString();
  const recordObj = {
    submissionKey: subKey,
    exerciseType: String(payload.exerciseType || (existing ? existing.exerciseType : 'writing')),
    studentId: String(payload.studentId || (existing ? existing.studentId : '')).trim(),
    studentName: String(payload.studentName || (existing ? existing.studentName : '')).trim(),
    lessonSubject: String(payload.lessonSubject || (existing ? existing.lessonSubject : '')).trim(),
    itemTitle: String(payload.itemTitle || (existing ? existing.itemTitle : '')).trim(),
    status: String(payload.status || (existing ? existing.status : 'corrected')).trim(),
    score: payload.score !== undefined ? String(payload.score) : (existing && existing.score !== undefined ? String(existing.score) : ''),
    ratingLabel: String(payload.ratingLabel !== undefined ? payload.ratingLabel : (existing && existing.ratingLabel ? existing.ratingLabel : '')),
    notes: String(payload.notes !== undefined ? payload.notes : (existing ? existing.notes : '')),
    correctedImageUrl: correctedImageUrl,
    additionalImagesJson: JSON.stringify(additionalImages),
    teacherAudioUrl: teacherAudioUrl,
    teacherAudiosJson: JSON.stringify(teacherAudios),
    teacherVideoUrl: teacherVideoUrl,
    teacherVideosJson: JSON.stringify(teacherVideos),
    stickerSymbol: String(payload.stickerSymbol !== undefined ? payload.stickerSymbol : (existing && existing.stickerSymbol ? existing.stickerSymbol : '')),
    stickerLabel: String(payload.stickerLabel !== undefined ? payload.stickerLabel : (existing && existing.stickerLabel ? existing.stickerLabel : '')),
    imageStatus: touchImage ? String(payload.imageStatus !== undefined ? payload.imageStatus : (payload.status || '')) : String((existing && existing.imageStatus) || ''),
    imageScore: touchImage ? String(payload.imageScore !== undefined ? payload.imageScore : (payload.score !== undefined ? payload.score : '')) : String((existing && existing.imageScore !== undefined) ? existing.imageScore : ''),
    imageRatingLabel: touchImage ? String(payload.imageRatingLabel !== undefined ? payload.imageRatingLabel : (payload.ratingLabel || '')) : String((existing && existing.imageRatingLabel) || ''),
    imageNotes: touchImage ? String(payload.imageNotes !== undefined ? payload.imageNotes : (existing && existing.imageNotes ? existing.imageNotes : '')) : String((existing && existing.imageNotes) || ''),
    imageStickerSymbol: touchImage ? String(payload.imageStickerSymbol !== undefined ? payload.imageStickerSymbol : (existing && existing.imageStickerSymbol ? existing.imageStickerSymbol : '')) : String((existing && existing.imageStickerSymbol) || ''),
    imageStickerLabel: touchImage ? String(payload.imageStickerLabel !== undefined ? payload.imageStickerLabel : (existing && existing.imageStickerLabel ? existing.imageStickerLabel : '')) : String((existing && existing.imageStickerLabel) || ''),
    imageLinksJson: JSON.stringify(touchImage && Array.isArray(payload.imageLinks) ? payload.imageLinks : ((existing && existing.imageLinks) || [])),
    audioStatus: touchAudio ? String(payload.audioStatus !== undefined ? payload.audioStatus : (payload.status || '')) : String((existing && existing.audioStatus) || ''),
    audioScore: touchAudio ? String(payload.audioScore !== undefined ? payload.audioScore : (payload.score !== undefined ? payload.score : '')) : String((existing && existing.audioScore !== undefined) ? existing.audioScore : ''),
    audioRatingLabel: touchAudio ? String(payload.audioRatingLabel !== undefined ? payload.audioRatingLabel : (payload.ratingLabel || '')) : String((existing && existing.audioRatingLabel) || ''),
    audioNotes: touchAudio ? String(payload.audioNotes !== undefined ? payload.audioNotes : (existing && existing.audioNotes ? existing.audioNotes : '')) : String((existing && existing.audioNotes) || ''),
    audioStickerSymbol: touchAudio ? String(payload.audioStickerSymbol !== undefined ? payload.audioStickerSymbol : (existing && existing.audioStickerSymbol ? existing.audioStickerSymbol : '')) : String((existing && existing.audioStickerSymbol) || ''),
    audioStickerLabel: touchAudio ? String(payload.audioStickerLabel !== undefined ? payload.audioStickerLabel : (existing && existing.audioStickerLabel ? existing.audioStickerLabel : '')) : String((existing && existing.audioStickerLabel) || ''),
    audioLinksJson: JSON.stringify(touchAudio && Array.isArray(payload.audioLinks) ? payload.audioLinks : ((existing && existing.audioLinks) || [])),
    allowRetry: payload.allowRetry ? 'true' : (existing && existing.allowRetry ? 'true' : 'false'),
    teacherName: teacherName || 'المعلم',
    updatedAt: now
  };

  upsertRowByKeys(
    sheet,
    headers,
    [{ header: 'submissionKey', value: subKey }],
    recordObj
  );

  // Sync back to فيديو_التصحيح for video exercises so existing video views stay in sync
  if (recordObj.exerciseType === 'video' && recordObj.studentId && recordObj.itemTitle) {
    try {
      const vcSheet = ensureSheet(ss, VIDEO_CORRECTIONS_SHEET, VIDEO_CORRECTIONS_HEADERS);
      const vcHeaders = vcSheet.getRange(1, 1, 1, Math.max(1, vcSheet.getLastColumn())).getValues()[0].map(String);
      const imgStatusLabel = recordObj.imageStatus === 'retry' ? 'يحتاج إعادة' : (recordObj.imageStatus ? 'ممتاز' : '');
      const audStatusLabel = recordObj.audioStatus === 'retry' ? 'يحتاج إعادة' : (recordObj.audioStatus ? 'ممتاز' : '');
      upsertRowByKeys(
        vcSheet,
        vcHeaders,
        [
          { header: 'studentId', value: recordObj.studentId },
          { header: 'lessonTitle', value: recordObj.itemTitle }
        ],
        {
          lessonTitle: recordObj.itemTitle,
          studentName: recordObj.studentName,
          studentId: recordObj.studentId,
          imageStatus: imgStatusLabel,
          imageScore: recordObj.imageScore,
          correctedImage: correctedImageUrl,
          additionalImagesJson: JSON.stringify(additionalImages),
          imageDate: now,
          imageNotes: recordObj.imageNotes || recordObj.notes,
          audioStatus: audStatusLabel,
          audioScore: recordObj.audioScore,
          teacherAudiosJson: JSON.stringify(teacherAudios),
          teacherVideosJson: JSON.stringify(teacherVideos),
          audioDate: now,
          audioNotes: recordObj.audioNotes || recordObj.notes,
          updatedAt: now
        }
      );
    } catch (err) {}
  }

  return rowToMarkingRecordGS(recordObj);
}

function deleteMarkingCorrectionsByKeysGS(ss, keys) {
  const keySet = {};
  for (let i = 0; i < keys.length; i++) {
    const k = String(keys[i] || '').trim();
    if (k) keySet[k] = true;
  }
  const sheet = getMarkingCorrectionsSheetGS(ss);
  const data = sheet.getDataRange().getValues();
  if (data.length <= 1) return 0;
  const subIdx = data[0].map(String).indexOf('submissionKey');
  if (subIdx < 0) return 0;
  let removed = 0;
  for (let r = data.length - 1; r >= 1; r--) {
    const val = String(data[r][subIdx] || '').trim();
    if (keySet[val]) {
      sheet.deleteRow(r + 1);
      removed++;
    }
  }
  return removed;
}

function readMarkingRegistrantsGS(ss) {
  const sheet = ss.getSheetByName(REGISTRANTS_SHEET);
  if (!sheet || sheet.getLastRow() <= 1) return [];
  return readSheetObjects(sheet).map(function (r) {
    return {
      id: String(r.ID || '').trim(),
      name: String(r.Name || '').trim(),
      programId: String(r.ProgramId || '').trim(),
      classroomId: String(r.ClassroomId || '').trim()
    };
  }).filter(function (rg) { return rg.id || rg.name; });
}

function readMarkingWritingSubmissionsGS(ss) {
  const sheet = getAnswers4SheetExact(ss);
  const lastR = sheet.getLastRow();
  const lastC = sheet.getLastColumn();
  if (lastR <= 1 || lastC < 6) return [];
  const rows = sheet.getRange(2, 1, lastR - 1, lastC).getValues();
  const out = [];
  for (let r = 0; r < rows.length; r++) {
    const row = rows[r];
    const ts = String(row[0] || '');
    const sId = String(row[1] || '').trim();
    const sName = String(row[2] || '').trim();
    const subj = String(row[3] || '').trim();
    if (!sId && !sName) continue;
    let slot = 1;
    for (let c = 5; c < row.length; c += 5) {
      const cat = String(row[c] || '').trim();
      const title = String(row[c + 1] || '').trim();
      const imgUrl = String(row[c + 2] || '').trim();
      const scoreRaw = String(row[c + 3] || '').replace(/[^0-9.]/g, '');
      const details = String(row[c + 4] || '').trim();
      if (title || imgUrl || scoreRaw || details) {
        out.push({
          timestamp: ts,
          studentId: sId,
          studentName: sName,
          lessonSubject: subj,
          slotIndex: slot,
          category: cat,
          itemTitle: title || ('تمرين ' + slot),
          imageUrl: imgUrl,
          score: scoreRaw ? Number(scoreRaw) : undefined,
          details: details
        });
      }
      slot++;
    }
  }
  return out;
}

function readMarkingPronunciationSubmissionsGS(ss) {
  const sheet = getAnswers1SheetExact(ss);
  const lastR = sheet.getLastRow();
  const lastC = sheet.getLastColumn();
  if (lastR <= 1 || lastC < 6) return [];
  const rows = sheet.getRange(2, 1, lastR - 1, lastC).getValues();
  const out = [];
  for (let r = 0; r < rows.length; r++) {
    const row = rows[r];
    const ts = String(row[0] || '');
    const sId = String(row[1] || '').trim();
    const sName = String(row[2] || '').trim();
    const subj = String(row[3] || '').trim();
    if (!sId && !sName) continue;
    for (let c = 5; c < row.length; c += 5) {
      const word = String(row[c] || '').trim();
      const spoken = String(row[c + 1] || '').trim();
      const audioUrl = String(row[c + 2] || '').trim();
      const scoreRaw = String(row[c + 3] || '').replace(/[^0-9.]/g, '');
      const grade = String(row[c + 4] || '').trim();
      if (word || audioUrl || spoken) {
        out.push({
          timestamp: ts,
          studentId: sId,
          studentName: sName,
          lessonSubject: subj,
          itemTitle: word || 'كلمة',
          spokenText: spoken,
          audioUrl: audioUrl,
          score: scoreRaw ? Number(scoreRaw) : undefined,
          grade: grade
        });
      }
    }
  }
  return out;
}

function readMarkingVideoSubmissionsGS(ss) {
  return readAllVideoAnswers(ss).map(function (a) {
    return {
      timestamp: a.updatedAt,
      studentId: a.studentId,
      studentName: a.studentName,
      lessonId: a.lessonId,
      lessonSubject: a.topic || 'فيديو تفاعلي',
      itemTitle: a.title || a.lessonId,
      completed: a.completed,
      videoScore: a.videoScore,
      score: a.videoScore,
      answeredQuestions: a.answeredQuestions,
      imageUrl: a.imageLink,
      audioUrl: a.recordingLink
    };
  });
}

function readMarkingDictationSubmissionsGS(ss) {
  const sheet = getAnswers3SheetExact(ss);
  const lastR = sheet.getLastRow();
  const lastC = sheet.getLastColumn();
  if (lastR <= 1 || lastC < 4) return [];
  const rows = sheet.getRange(2, 1, lastR - 1, lastC).getValues();
  const out = [];
  for (let r = 0; r < rows.length; r++) {
    const row = rows[r];
    const ts = String(row[0] || '');
    const sId = String(row[1] || '').trim();
    const sName = String(row[2] || '').trim();
    const subj = String(row[3] || '').trim();
    const comp = String(row[4] || '').trim();
    if ((!sId && !sName) || !subj) continue;
    const detailsParts = [];
    for (let c = 5; c < row.length; c++) {
      const cell = String(row[c] || '').trim();
      if (cell) detailsParts.push('ت' + (c - 4) + ': ' + cell);
    }
    out.push({
      timestamp: ts,
      studentId: sId,
      studentName: sName,
      lessonSubject: subj,
      completionStatus: comp,
      details: detailsParts.join(' | ')
    });
  }
  return out;
}

function extractDriveIdFromUrlGS(url) {
  const s = String(url || '').trim();
  const m1 = s.match(/\/d\/([a-zA-Z0-9_-]{15,})/);
  if (m1) return m1[1];
  const m2 = s.match(/[?&]id=([a-zA-Z0-9_-]{15,})/);
  if (m2) return m2[1];
  return '';
}

function listMarkingMediaFilesGS(ss) {
  const files = [];
  const seenIds = {};
  try {
    const folder = getMarkingDriveFolderGS(ss);
    const it = folder.getFiles();
    while (it.hasNext() && files.length < 200) {
      const f = it.next();
      const id = f.getId();
      if (seenIds[id]) continue;
      seenIds[id] = true;
      const mime = f.getMimeType() || '';
      const mediaType = mime.indexOf('video/') === 0 ? 'video' : (mime.indexOf('audio/') === 0 ? 'audio' : (mime.indexOf('pdf') !== -1 ? 'pdf' : 'image'));
      files.push({
        id: 'drv-' + id,
        source: 'drive',
        fileId: id,
        name: f.getName(),
        url: mediaType === 'image'
          ? ('https://lh3.googleusercontent.com/d/' + id)
          : ('https://drive.google.com/uc?export=view&id=' + id),
        mediaType: mediaType,
        sizeBytes: f.getSize(),
        createdAt: f.getDateCreated ? f.getDateCreated().toISOString() : ''
      });
    }
  } catch (err) {
    return {
      success: false,
      files: files,
      error: 'تعذر الوصول لمجلد Google Drive. تأكد من تشغيل authorizeDrive في Apps Script.'
    };
  }
  return { success: true, markingHandled: true, files: files };
}

function deleteMarkingMediaFileGS(ss, fileId, url) {
  let trashedDrive = false;
  const targetId = fileId || extractDriveIdFromUrlGS(url);
  if (targetId) {
    try {
      DriveApp.getFileById(targetId).setTrashed(true);
      trashedDrive = true;
    } catch (err) {}
  }
  let cleanedRows = 0;
  if (url) {
    const cleanUrl = String(url).trim();
    const sheet = getMarkingCorrectionsSheetGS(ss);
    const data = sheet.getDataRange().getValues();
    for (let r = 1; r < data.length; r++) {
      let rowChanged = false;
      for (let c = 0; c < data[r].length; c++) {
        const cell = String(data[r][c] || '');
        if (cell.indexOf(cleanUrl) !== -1) {
          if (cell.trim() === cleanUrl) {
            sheet.getRange(r + 1, c + 1).setValue('');
          } else {
            const parsed = parseJsonSafe(cell, null);
            if (Array.isArray(parsed)) {
              const filtered = parsed.filter(function (x) { return String(x || '').trim() !== cleanUrl; });
              sheet.getRange(r + 1, c + 1).setValue(JSON.stringify(filtered));
            }
          }
          rowChanged = true;
        }
      }
      if (rowChanged) cleanedRows++;
    }
  }
  return {
    success: true,
    markingHandled: true,
    trashedDrive: trashedDrive,
    cleanedRows: cleanedRows
  };
}

function buildStudentAchievementSummaryGS(ss, qId, qName, displayName) {
  const matches = function (id, name) {
    const nId = normalizeMarkingIdGS(id);
    const nName = String(name || '').trim().toLowerCase();
    return (qId && nId === qId) || (qName && nName === qName);
  };
  const vSubs = readMarkingVideoSubmissionsGS(ss).filter(function (x) { return matches(x.studentId, x.studentName); });
  const wSubs = readMarkingWritingSubmissionsGS(ss).filter(function (x) { return matches(x.studentId, x.studentName); });
  const pSubs = readMarkingPronunciationSubmissionsGS(ss).filter(function (x) { return matches(x.studentId, x.studentName); });
  const dSubs = readMarkingDictationSubmissionsGS(ss).filter(function (x) { return matches(x.studentId, x.studentName); });

  const avg = function (nums) {
    const valid = nums.filter(function (n) { return typeof n === 'number' && !isNaN(n); });
    if (valid.length === 0) return null;
    const sum = valid.reduce(function (a, b) { return a + b; }, 0);
    return Math.round(sum / valid.length);
  };

  return {
    studentId: qId,
    studentName: displayName || qName || qId,
    generatedAt: new Date().toISOString(),
    videoQuizDetails: vSubs.map(function (v) {
      const ans = (v.answeredQuestions && typeof v.answeredQuestions === 'object') ? v.answeredQuestions : {};
      return {
        lessonId: v.lessonId || '',
        lessonTitle: v.itemTitle || '',
        topic: v.lessonSubject || '',
        completed: v.completed || '',
        videoScore: Number(v.videoScore) || 0,
        answeredCount: Object.keys(ans).length,
        totalQuestions: Object.keys(ans).length,
        hasImage: Boolean(v.imageUrl),
        hasAudio: Boolean(v.audioUrl),
        updatedAt: v.timestamp || ''
      };
    }),
    modules: [
      {
        key: 'video',
        label: 'الفيديو التفاعلي',
        totalLessons: vSubs.length,
        completedLessons: vSubs.length,
        pendingLessons: 0,
        averageScore: avg(vSubs.map(function (x) { return x.videoScore; })),
        completedItems: vSubs.map(function (x) { return { title: x.itemTitle, score: x.videoScore, status: x.completed }; }),
        pendingItems: []
      },
      {
        key: 'writing',
        label: 'الكتابة AR',
        totalLessons: wSubs.length,
        completedLessons: wSubs.length,
        pendingLessons: 0,
        averageScore: avg(wSubs.map(function (x) { return x.score; })),
        completedItems: wSubs.map(function (x) { return { title: x.lessonSubject + ' — ' + x.itemTitle, score: x.score }; }),
        pendingItems: []
      },
      {
        key: 'pronunciation',
        label: 'النطق والمفردات',
        totalLessons: pSubs.length,
        completedLessons: pSubs.length,
        pendingLessons: 0,
        averageScore: avg(pSubs.map(function (x) { return x.score; })),
        completedItems: pSubs.map(function (x) { return { title: x.lessonSubject + ' — ' + x.itemTitle, score: x.score, status: x.grade }; }),
        pendingItems: []
      },
      {
        key: 'dictation',
        label: 'الإملاء',
        totalLessons: dSubs.length,
        completedLessons: dSubs.length,
        pendingLessons: 0,
        averageScore: null,
        completedItems: dSubs.map(function (x) { return { title: x.lessonSubject, status: x.completionStatus }; }),
        pendingItems: []
      }
    ]
  };
}
`;
