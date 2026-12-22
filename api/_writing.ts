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

export async function handleWritingRequest(req: ApiRequest, res: ApiResponse): Promise<void> {
  const method = (req.method || 'GET').toUpperCase();

  if (method === 'GET') {
    const action = getQueryParam(req, 'action') || 'lessons';

    if (action === 'lessons') {
      try {
        const result = await callOwnAppsScriptGet('getWritingLessons');
        if (!result.success) {
          res.status(200).json({
            success: false,
            subjects: [],
            error: String(result.error || 'تعذر قراءة دروس الكتابة من ورقة ArabicLessons.'),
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
          error: err instanceof Error ? err.message : 'تعذر جلب دروس الكتابة',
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
          action: 'getWritingAnswers',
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
          error: err instanceof Error ? err.message : 'تعذر جلب سجل الكتابة من ورقة answers 4',
        });
      }
      return;
    }

    if (action === 'categories') {
      try {
        const result = await callOwnAppsScriptGet('getWritingCategories');
        res.status(200).json({
          success: Boolean(result.success),
          categories: Array.isArray(result.categories) ? result.categories : [],
        });
      } catch {
        res.status(200).json({ success: false, categories: [] });
      }
      return;
    }

    if (action === 'arRewards') {
      try {
        const result = await callOwnAppsScriptGet('getWritingARRewards');
        res.status(200).json({
          success: Boolean(result.success),
          rewards: Array.isArray(result.rewards) ? result.rewards : [],
          error: result.success ? undefined : String(result.error || ''),
        });
      } catch (err) {
        res.status(502).json({
          success: false,
          rewards: [],
          error: err instanceof Error ? err.message : 'تعذر جلب إعدادات مكافآت الواقع المعزز',
        });
      }
      return;
    }

    res.status(400).json({ success: false, error: `Unknown writing GET action: ${action}` });
    return;
  }

  if (method !== 'POST') {
    res.status(405).json({ success: false, error: 'Method not allowed' });
    return;
  }

  const body = await readJsonBody(req);
  const action = String(body.action || '').trim();

  if (action === 'saveLesson' || action === 'deleteLesson') {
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
        action === 'saveLesson' ? 'saveWritingLesson' : 'deleteWritingLesson';
      const result = await callOwnAppsScriptPost({ ...body, action: mappedAction });
      res.status(result.success ? 200 : 400).json(result);
    } catch (err) {
      res.status(502).json({
        success: false,
        error: err instanceof Error ? err.message : 'تعذر الحفظ في ورقة ArabicLessons',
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
        action: 'manageWritingSubject',
      });
      res.status(result.success ? 200 : 400).json(result);
    } catch (err) {
      res.status(502).json({
        success: false,
        error: err instanceof Error ? err.message : 'تعذر إدارة موضوعات الكتابة',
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
        action: 'saveWritingCategories',
      });
      res.status(result.success ? 200 : 400).json(result);
    } catch (err) {
      res.status(502).json({
        success: false,
        error: err instanceof Error ? err.message : 'تعذر حفظ فئات الكتابة',
      });
    }
    return;
  }

  if (action === 'saveARRewards') {
    if (!verifyAdminToken(req)) {
      res.status(401).json({
        success: false,
        reauthRequired: true,
        error: 'يتطلب صلاحية المشرف.',
      });
      return;
    }
    try {
      const inputRewards = Array.isArray(body.rewards) ? body.rewards : [];
      const prepared = [];
      for (let i = 0; i < inputRewards.length; i++) {
        const item = (inputRewards[i] || {}) as Record<string, unknown>;
        const rawImg = String(item.imageUrl || '').trim();
        const presetId = String(item.presetId || '').trim();
        let resolvedUrl = presetId ? '' : rawImg;
        if (!presetId && rawImg.startsWith('data:image/')) {
          const commaIdx = rawImg.indexOf(',');
          const mimeMatch = rawImg.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,/);
          if (commaIdx > 0 && mimeMatch) {
            const base64Data = rawImg.slice(commaIdx + 1);
            const mimeType = mimeMatch[1];
            const ext = mimeType.includes('png') ? 'png' : mimeType.includes('webp') ? 'webp' : 'jpg';
            const uploadRes = await callOwnAppsScriptPost({
              action: 'uploadMedia',
              fileName: `ar_reward_${String(item.id || i + 1)}.${ext}`,
              mimeType,
              base64Data,
              folderTarget: 'admin',
              folderName: 'Flipbook_AR_Rewards',
            });
            if (uploadRes.success) {
              resolvedUrl = String(uploadRes.directUrl || uploadRes.viewUrl || '');
            }
          }
        }
        prepared.push({ ...item, imageUrl: resolvedUrl });
      }
      const result = await callOwnAppsScriptPost({
        action: 'saveWritingARRewards',
        rewards: prepared,
      });
      res.status(result.success ? 200 : 400).json(result);
    } catch (err) {
      res.status(502).json({
        success: false,
        error: err instanceof Error ? err.message : 'تعذر حفظ مكافآت الواقع المعزز في ورقة AR Rewards',
      });
    }
    return;
  }

  if (action === 'submitDrawing') {
    const subscriber = resolveSubscriberOrAdminTest(req);
    if (!subscriber) {
      res.status(401).json({
        success: false,
        error: 'يرجى تسجيل دخول المشترك لإرسال تمرين الكتابة.',
      });
      return;
    }
    const base64Data = String(body.base64Data || '').trim();
    const mimeType = String(body.mimeType || 'image/png').toLowerCase();
    const fileName = String(
      body.fileName || `writing-${subscriber.id}-${Date.now()}.png`
    );
    const subjectName = String(body.subjectName || 'الكتابة العربية').trim();
    const category = String(body.category || 'حرف').trim();
    const text = String(body.text || '').trim();
    const lessonNumber = Math.max(1, Number(body.lessonNumber) || 1);
    const score = Math.max(0, Math.min(100, Math.round(Number(body.score) || 0)));
    const details = String(body.details || '').trim();

    if (!base64Data || !text) {
      res.status(400).json({
        success: false,
        error: 'صورة الكتابة وعنوان الدرس مطلوبان.',
      });
      return;
    }

    try {
      // 1) Upload student handwriting PNG to student Drive folder
      const uploadRes = await callOwnAppsScriptPost({
        action: 'uploadMedia',
        fileName,
        mimeType,
        base64Data,
        folderTarget: 'student',
        folderName: 'Flipbook_Writing_Drawings',
      });
      if (!uploadRes.success) {
        res.status(400).json({
          success: false,
          error: String(uploadRes.error || 'تعذر رفع صورة الكتابة إلى Google Drive'),
        });
        return;
      }
      const imageLink = String(uploadRes.viewUrl || uploadRes.directUrl || '');

      // 2) Record submission inside answers 4 (exact spoke-2 5-col blocks)
      const saveRes = await callOwnAppsScriptPost({
        action: 'submitWritingAnswer',
        studentId: subscriber.id,
        studentName: subscriber.name,
        subjectName,
        lessonNumber,
        category,
        text,
        imageLink,
        score,
        details,
        status: String(body.status || 'تم الإرسال').trim(),
      });

      // 3) Telegram receipt to student + direct PNG image to admin
      if (saveRes.success) {
        try {
          const { notifyWritingSubmitted } = await import('./_telegram.js');
          await notifyWritingSubmitted({
            studentId: subscriber.id,
            studentName: subscriber.name,
            subjectName,
            category,
            text,
            lessonNumber,
            score,
            details,
            base64Data,
            mimeType,
            fileName,
            fileUrl: imageLink,
          });
        } catch (err) {
          console.error('[telegram] writing hook error:', err);
        }
      }

      res.status(saveRes.success ? 200 : 400).json({
        ...saveRes,
        imageLink,
      });
    } catch (err) {
      res.status(502).json({
        success: false,
        error: err instanceof Error ? err.message : 'تعذر حفظ تمرين الكتابة في ورقة answers 4',
      });
    }
    return;
  }

  res.status(400).json({ success: false, error: `Unknown writing POST action: ${action}` });
}
