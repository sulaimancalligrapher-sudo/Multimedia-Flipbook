import type {
  VideoAnsweredQuestionEntry,
  VideoCorrectionEntry,
  VideoLesson,
  VideoStudentProgress,
  VideoStudentSubmissionRow,
} from '../types/flipbook';

async function safeJson<T>(res: Response, fallback: string): Promise<T> {
  const text = await res.text();
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new Error(`${fallback} (HTTP ${res.status})`);
  }
}

export async function fetchVideoLessons(): Promise<{
  success: boolean;
  lessons: VideoLesson[];
  error?: string;
}> {
  const res = await fetch('/api/video?action=lessons');
  const data = await safeJson<{
    success?: boolean;
    lessons?: VideoLesson[];
    error?: string;
  }>(res, 'تعذر جلب دروس الفيديو التفاعلي');
  return {
    success: Boolean(data.success),
    lessons: Array.isArray(data.lessons) ? data.lessons : [],
    error: data.error,
  };
}

export async function fetchVideoProgress(
  subscriberToken?: string | null,
  adminToken?: string | null
): Promise<{
  success: boolean;
  answers: Array<VideoStudentProgress & { studentId?: string; studentName?: string }>;
  corrections: VideoCorrectionEntry[];
  error?: string;
}> {
  const token = subscriberToken || adminToken;
  if (!token) return { success: false, answers: [], corrections: [] };
  const res = await fetch('/api/video?action=progress', {
    headers: { Authorization: `Bearer ${token}` },
  });
  const data = await safeJson<{
    success?: boolean;
    answers?: Array<VideoStudentProgress & { studentId?: string; studentName?: string }>;
    corrections?: VideoCorrectionEntry[];
    error?: string;
  }>(res, 'تعذر جلب تقدم الطالب');
  return {
    success: Boolean(data.success),
    answers: Array.isArray(data.answers) ? data.answers : [],
    corrections: Array.isArray(data.corrections) ? data.corrections : [],
    error: data.error,
  };
}

export async function saveVideoAnswer(
  subscriberToken: string,
  payload: {
    lessonId: string;
    topic: string;
    title: string;
    entry: VideoAnsweredQuestionEntry;
    videoScore: number;
    explainAudioScore: number;
    completed?: string;
    retryResetCount?: number;
    imageLink?: string;
    recordingLink?: string;
  }
): Promise<{ success: boolean; error?: string }> {
  const res = await fetch('/api/video', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${subscriberToken}`,
    },
    body: JSON.stringify({ action: 'saveAnswer', ...payload }),
  });
  return safeJson<{ success: boolean; error?: string }>(res, 'تعذر حفظ الإجابة');
}

export async function completeVideoLesson(
  subscriberToken: string,
  payload: {
    lessonId: string;
    topic: string;
    title: string;
    completed: 'تم' | 'فيديو_تم' | 'إعادة';
    videoScore: number;
    explainAudioScore: number;
    answeredQuestions: Record<string, VideoAnsweredQuestionEntry>;
    retryResetCount?: number;
    imageLink?: string;
    recordingLink?: string;
    notifyEvent?: 'video_completed' | 'none';
  }
): Promise<{ success: boolean; error?: string }> {
  const res = await fetch('/api/video', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${subscriberToken}`,
    },
    body: JSON.stringify({ action: 'completeLesson', ...payload }),
  });
  return safeJson<{ success: boolean; error?: string }>(res, 'تعذر حفظ إكمال الدرس');
}

export async function uploadVideoHomework(
  subscriberToken: string,
  file: Blob,
  fileName: string,
  mimeType: string,
  meta?: { lessonTitle?: string; topic?: string }
): Promise<{ success: boolean; url?: string; error?: string }> {
  const base64Data = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const idx = result.indexOf(',');
      resolve(idx >= 0 ? result.slice(idx + 1) : result);
    };
    reader.onerror = () => reject(new Error('تعذر قراءة الملف'));
    reader.readAsDataURL(file);
  });

  const res = await fetch('/api/video', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${subscriberToken}`,
    },
    body: JSON.stringify({
      action: 'uploadHomework',
      fileName,
      mimeType,
      base64Data,
      lessonTitle: meta?.lessonTitle || '',
      topic: meta?.topic || '',
    }),
  });
  const data = await safeJson<{
    success?: boolean;
    directUrl?: string;
    viewUrl?: string;
    error?: string;
  }>(res, 'تعذر رفع ملف الواجب');
  return {
    success: Boolean(data.success),
    url: data.viewUrl || data.directUrl,
    error: data.error,
  };
}

// ---- Admin APIs ----

export async function saveVideoLessonAdmin(
  adminToken: string,
  lesson: VideoLesson
): Promise<{ success: boolean; lessons: VideoLesson[]; reauthRequired?: boolean; error?: string }> {
  const res = await fetch('/api/video', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
    },
    body: JSON.stringify({ action: 'saveLesson', lesson }),
  });
  const data = await safeJson<{
    success?: boolean;
    lessons?: VideoLesson[];
    reauthRequired?: boolean;
    error?: string;
  }>(res, 'تعذر حفظ درس الفيديو');
  return {
    success: Boolean(data.success),
    lessons: Array.isArray(data.lessons) ? data.lessons : [],
    reauthRequired: data.reauthRequired,
    error: data.error,
  };
}

export async function deleteVideoLessonAdmin(
  adminToken: string,
  id: string
): Promise<{ success: boolean; lessons: VideoLesson[]; reauthRequired?: boolean; error?: string }> {
  const res = await fetch('/api/video', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
    },
    body: JSON.stringify({ action: 'deleteLesson', id }),
  });
  const data = await safeJson<{
    success?: boolean;
    lessons?: VideoLesson[];
    reauthRequired?: boolean;
    error?: string;
  }>(res, 'تعذر حذف درس الفيديو');
  return {
    success: Boolean(data.success),
    lessons: Array.isArray(data.lessons) ? data.lessons : [],
    reauthRequired: data.reauthRequired,
    error: data.error,
  };
}

export async function fetchVideoSubmissionsAdmin(
  adminToken: string
): Promise<{
  success: boolean;
  submissions: VideoStudentSubmissionRow[];
  reauthRequired?: boolean;
  error?: string;
}> {
  const res = await fetch('/api/video?action=submissions', {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  const data = await safeJson<{
    success?: boolean;
    submissions?: VideoStudentSubmissionRow[];
    reauthRequired?: boolean;
    error?: string;
  }>(res, 'تعذر جلب إجابات الطلاب');
  return {
    success: Boolean(data.success),
    submissions: Array.isArray(data.submissions) ? data.submissions : [],
    reauthRequired: data.reauthRequired,
    error: data.error,
  };
}

export async function saveVideoCorrectionAdmin(
  adminToken: string,
  correction: VideoCorrectionEntry
): Promise<{ success: boolean; reauthRequired?: boolean; error?: string }> {
  const res = await fetch('/api/video', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
    },
    body: JSON.stringify({ action: 'saveCorrection', correction }),
  });
  return safeJson<{ success: boolean; reauthRequired?: boolean; error?: string }>(
    res,
    'تعذر حفظ تصحيح المعلم'
  );
}
