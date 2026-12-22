import {
  callOwnAppsScriptGet,
  callOwnAppsScriptPost,
  normalizeDigits,
  readJsonBody,
  resolveSubscriberOrAdminTest,
  verifyAdminToken,
  verifySubscriberToken,
  type ApiRequest,
  type ApiResponse,
} from './_shared.js';

function getQueryParam(req: ApiRequest, key: string): string {
  const val = req.query?.[key];
  if (typeof val === 'string') return val.trim();
  if (Array.isArray(val) && val[0]) return String(val[0]).trim();
  return '';
}

export async function handlePronunciationRequest(req: ApiRequest, res: ApiResponse): Promise<void> {
  const method = (req.method || 'GET').toUpperCase();

  if (method === 'GET') {
    const action = getQueryParam(req, 'action') || 'cards';

    if (action === 'cards') {
      try {
        const result = await callOwnAppsScriptGet('getPronunciationCards');
        if (!result.success) {
          res.status(200).json({
            success: false,
            subjects: [],
            error: String(result.error || 'تعذر قراءة بطاقات النطق من ورقة الدروس.'),
          });
          return;
        }
        res.status(200).json({
          success: true,
          subjects: Array.isArray(result.subjects) ? result.subjects : [],
        });
      } catch (err) {
        res.status(502).json({
          success: false,
          subjects: [],
          error: err instanceof Error ? err.message : 'تعذر جلب بطاقات النطق والمفردات',
        });
      }
      return;
    }

    if (action === 'history') {
      const subscriber = verifySubscriberToken(req);
      const isAdmin = verifyAdminToken(req);
      if (!subscriber && !isAdmin) {
        res.status(401).json({ success: false, error: 'يتطلب تسجيل الدخول.' });
        return;
      }
      const studentId = subscriber ? subscriber.id : normalizeDigits(getQueryParam(req, 'studentId'));
      try {
        const result = await callOwnAppsScriptPost({
          action: 'getPronunciationAnswers',
          studentId: studentId || '',
        });
        res.status(200).json({
          success: Boolean(result.success),
          history: Array.isArray(result.history) ? result.history : [],
          error: result.success ? undefined : String(result.error || ''),
        });
      } catch (err) {
        res.status(502).json({
          success: false,
          history: [],
          error: err instanceof Error ? err.message : 'تعذر جلب سجل النطق من ورقة answers 1',
        });
      }
      return;
    }

    if (action === 'categories') {
      try {
        const result = await callOwnAppsScriptGet('getPronunciationCategories');
        res.status(200).json({
          success: Boolean(result.success),
          categories: Array.isArray(result.categories) ? result.categories : [],
        });
      } catch {
        res.status(200).json({ success: false, categories: [] });
      }
      return;
    }

    res.status(400).json({ success: false, error: `Unknown pronunciation GET action: ${action}` });
    return;
  }

  if (method !== 'POST') {
    res.status(405).json({ success: false, error: 'Method not allowed' });
    return;
  }

  const body = await readJsonBody(req);
  const action = String(body.action || '').trim();

  if (action === 'saveCard' || action === 'deleteCard') {
    if (!verifyAdminToken(req)) {
      res.status(401).json({
        success: false,
        reauthRequired: true,
        error: 'يتطلب صلاحية المشرف.',
      });
      return;
    }
    try {
      const mappedAction =
        action === 'saveCard' ? 'savePronunciationCard' : 'deletePronunciationCard';
      const result = await callOwnAppsScriptPost({ ...body, action: mappedAction });
      res.status(result.success ? 200 : 400).json(result);
    } catch (err) {
      res.status(502).json({
        success: false,
        error: err instanceof Error ? err.message : 'تعذر الحفظ في ورقة الدروس',
      });
    }
    return;
  }

  if (action === 'manageSubject') {
    if (!verifyAdminToken(req)) {
      res.status(401).json({
        success: false,
        reauthRequired: true,
        error: 'يتطلب صلاحية المشرف.',
      });
      return;
    }
    try {
      const result = await callOwnAppsScriptPost({
        ...body,
        action: 'managePronunciationSubject',
      });
      res.status(result.success ? 200 : 400).json(result);
    } catch (err) {
      res.status(502).json({
        success: false,
        error: err instanceof Error ? err.message : 'تعذر إدارة موضوعات الدروس',
      });
    }
    return;
  }

  if (action === 'saveCategories') {
    if (!verifyAdminToken(req)) {
      res.status(401).json({
        success: false,
        reauthRequired: true,
        error: 'يتطلب صلاحية المشرف.',
      });
      return;
    }
    try {
      const result = await callOwnAppsScriptPost({
        ...body,
        action: 'savePronunciationCategories',
      });
      res.status(result.success ? 200 : 400).json(result);
    } catch (err) {
      res.status(502).json({
        success: false,
        error: err instanceof Error ? err.message : 'تعذر حفظ الفئات',
      });
    }
    return;
  }

  if (action === 'submitRecording') {
    const subscriber = resolveSubscriberOrAdminTest(req);
    if (!subscriber) {
      res.status(401).json({
        success: false,
        error: 'يرجى تسجيل دخول المشترك لإرسال تسجيل النطق.',
      });
      return;
    }
    const base64Data = String(body.base64Data || '').trim();
    const mimeType = String(body.mimeType || 'audio/webm').toLowerCase();
    const fileName = String(
      body.fileName || `pron-${subscriber.id}-${Date.now()}.${mimeType.includes('mp4') ? 'm4a' : 'webm'}`
    );
    const subjectName = String(body.subjectName || 'النطق والمفردات').trim();
    const word = String(body.word || '').trim();
    const cardNumber = Math.max(1, Number(body.cardNumber) || 1);
    const selfScore = Math.max(0, Math.min(100, Number(body.selfScore) || 0));
    const notes = String(body.notes || '').trim();

    if (!base64Data || !word) {
      res.status(400).json({
        success: false,
        error: 'التسجيل الصوتي والكلمة مطلوبان.',
      });
      return;
    }

    try {
      // 1) Upload audio recording to Google Drive
      const uploadRes = await callOwnAppsScriptPost({
        action: 'uploadMedia',
        fileName,
        mimeType,
        base64Data,
        folderTarget: 'student',
        folderName: 'Flipbook_Pronunciation_Audio',
      });
      if (!uploadRes.success) {
        res.status(400).json({
          success: false,
          error: String(uploadRes.error || 'تعذر رفع تسجيل النطق إلى Google Drive'),
        });
        return;
      }
      const audioLink = String(uploadRes.viewUrl || uploadRes.directUrl || '');

      // 2) Record submission inside answers 1
      const saveRes = await callOwnAppsScriptPost({
        action: 'submitPronunciationAnswer',
        studentId: subscriber.id,
        studentName: subscriber.name,
        subjectName,
        cardNumber,
        word,
        spokenText: String(body.spokenText || '').trim(),
        audioLink,
        selfScore,
        grade: String(body.grade || 'تم الإرسال').trim(),
        status: String(body.status || 'تم الإرسال').trim(),
        notes,
      });

      // 3) Send Telegram receipt to student + direct audio file to admin
      if (saveRes.success) {
        try {
          const { notifyPronunciationSubmitted } = await import('./_telegram.js');
          await notifyPronunciationSubmitted({
            studentId: subscriber.id,
            studentName: subscriber.name,
            subjectName,
            word,
            cardNumber,
            base64Data,
            mimeType,
            fileName,
            fileUrl: audioLink,
          });
        } catch (err) {
          console.error('[telegram] pronunciation hook error:', err);
        }
      }

      res.status(saveRes.success ? 200 : 400).json({
        ...saveRes,
        audioLink,
      });
    } catch (err) {
      res.status(502).json({
        success: false,
        error: err instanceof Error ? err.message : 'تعذر حفظ تسجيل النطق في ورقة answers 1',
      });
    }
    return;
  }

  res.status(400).json({ success: false, error: `Unknown pronunciation POST action: ${action}` });
}
