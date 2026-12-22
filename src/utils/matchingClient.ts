import type {
  MatchingExercise,
  MatchingHistoryItem,
  MatchingLessonSubject,
} from '../types/flipbook';

export interface ServerAudioEvaluationResponse {
  success: boolean;
  transcript?: string;
  nonArabicDetected?: boolean;
  modelUsed?: string;
  providerUsed?: 'gemini' | 'groq' | 'none';
  evaluation?: {
    score: number;
    grade: string;
    isMatch: boolean;
    repetitionsDetected: number;
    requiredRepetitions: number;
    feedback: string;
    detectedWord: string;
  };
  error?: string;
}

export interface AiModelCounters {
  requests: number;
  success: number;
  errors: number;
  rateLimit429: number;
  promptTokens: number;
  candidatesTokens: number;
  totalTokens: number;
  lastUsedAt?: number;
  lastError?: string;
}

export interface AiUsageReport {
  dateKey: string;
  timezone: string;
  resetLabel: string;
  msUntilReset: number;
  hasGeminiApiKey: boolean;
  hasGroqApiKey: boolean;
  config: {
    planTier: 'free' | 'paid';
    dailyLimits: Record<string, number>;
    updatedAt: number;
  };
  daily: {
    dateKey: string;
    totals: {
      requests: number;
      success: number;
      errors: number;
      rateLimit429: number;
      promptTokens: number;
      candidatesTokens: number;
      totalTokens: number;
    };
    models: Record<string, AiModelCounters>;
    features: Record<
      'pronunciation' | 'matching' | 'other',
      { requests: number; success: number; errors: number; rateLimit429: number }
    >;
    recentErrors: Array<{
      at: number;
      model: string;
      feature: string;
      statusCode: number;
      message: string;
    }>;
  };
  sync: {
    location: string;
    sheetSyncOk: boolean | null;
    lastSyncedAt: string | null;
    sheetSyncError?: string;
  };
  presets: {
    free: Record<string, number>;
    paid: Record<string, number>;
  };
}

export interface AiStatusResponse {
  success: boolean;
  geminiConfigured: boolean;
  geminiStatus: 'active' | 'error' | 'unconfigured';
  geminiMessage?: string;
  groqConfigured: boolean;
  groqStatus: 'active' | 'error' | 'unconfigured';
  groqError?: string;
  groqModel?: string;
  error?: string;
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const idx = result.indexOf(',');
      resolve(idx >= 0 ? result.slice(idx + 1) : result);
    };
    reader.onerror = () => reject(new Error('تعذر قراءة التسجيل الصوتي'));
    reader.readAsDataURL(blob);
  });
}

export async function evaluateAudioOnServer(params: {
  blob: Blob;
  targetWord?: string;
  candidates?: string[];
  repeatCount?: number;
  difficultyLevel?: 'easy' | 'medium' | 'hard';
  feature?: 'pronunciation' | 'matching';
  subscriberToken?: string | null;
  adminToken?: string | null;
}): Promise<ServerAudioEvaluationResponse> {
  const token = params.subscriberToken || params.adminToken || '';
  if (!token) {
    return {
      success: false,
      error: 'يرجى تسجيل الدخول لاستخدام التحقق الصوتي.',
    };
  }
  const audioBase64 = await blobToBase64(params.blob);
  const res = await fetch('/api/evaluate-audio', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      audioBase64,
      audioMimeType: params.blob.type || 'audio/webm',
      targetWord: params.targetWord || '',
      candidates: params.candidates || [],
      repeatCount: params.repeatCount && params.repeatCount > 0 ? params.repeatCount : 1,
      difficultyLevel: params.difficultyLevel || 'medium',
      feature: params.feature || 'pronunciation',
    }),
  });
  return (await res.json().catch(() => ({
    success: false,
    error: 'تعذر قراءة رد خادم التحقق الصوتي',
  }))) as ServerAudioEvaluationResponse;
}

export async function fetchAiUsageReport(
  adminToken: string,
  refresh = false
): Promise<{ success: boolean; error?: string; reauthRequired?: boolean } & Partial<AiUsageReport>> {
  const res = await fetch(`/api/ai-usage${refresh ? '?refresh=1' : ''}`, {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  return (await res.json().catch(() => ({ success: false, error: 'تعذر جلب التقرير' }))) as {
    success: boolean;
    error?: string;
    reauthRequired?: boolean;
  } & Partial<AiUsageReport>;
}

export async function updateAiUsageConfig(
  adminToken: string,
  payload: {
    planTier?: 'free' | 'paid';
    dailyLimits?: Record<string, number>;
    resetToday?: boolean;
    syncAction?: 'pull' | 'push';
  }
): Promise<{ success: boolean; error?: string; reauthRequired?: boolean } & Partial<AiUsageReport>> {
  const res = await fetch('/api/ai-usage', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
    },
    body: JSON.stringify(payload),
  });
  return (await res.json().catch(() => ({ success: false, error: 'تعذر تحديث الإعدادات' }))) as {
    success: boolean;
    error?: string;
    reauthRequired?: boolean;
  } & Partial<AiUsageReport>;
}

export async function checkAiProvidersStatus(adminToken: string): Promise<AiStatusResponse> {
  const res = await fetch('/api/ai-status', {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  return (await res.json().catch(() => ({
    success: false,
    geminiConfigured: false,
    geminiStatus: 'error',
    groqConfigured: false,
    groqStatus: 'unconfigured',
    error: 'تعذر فحص الاتصال',
  }))) as AiStatusResponse;
}

export async function fetchMatchingSubjects(): Promise<{
  success: boolean;
  subjects: MatchingLessonSubject[];
  error?: string;
}> {
  try {
    const res = await fetch('/api/matching?action=exercises');
    return (await res.json()) as {
      success: boolean;
      subjects: MatchingLessonSubject[];
      error?: string;
    };
  } catch {
    return { success: false, subjects: [], error: 'تعذر تحميل تمارين المطابقة' };
  }
}

export async function fetchMatchingHistory(token: string, studentId?: string): Promise<{
  success: boolean;
  history: MatchingHistoryItem[];
  error?: string;
}> {
  try {
    const q = studentId ? `&studentId=${encodeURIComponent(studentId)}` : '';
    const res = await fetch(`/api/matching?action=history${q}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    return (await res.json()) as {
      success: boolean;
      history: MatchingHistoryItem[];
      error?: string;
    };
  } catch {
    return { success: false, history: [], error: 'تعذر تحميل سجل النتائج' };
  }
}

export async function saveMatchingExerciseOnServer(
  adminToken: string,
  subjectName: string,
  exercise: MatchingExercise
): Promise<{
  success: boolean;
  subjects?: MatchingLessonSubject[];
  reauthRequired?: boolean;
  error?: string;
}> {
  const res = await fetch('/api/matching', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
    },
    body: JSON.stringify({
      action: 'saveExercise',
      subjectName,
      exercise,
    }),
  });
  return (await res.json()) as {
    success: boolean;
    subjects?: MatchingLessonSubject[];
    reauthRequired?: boolean;
    error?: string;
  };
}

export async function deleteMatchingExerciseOnServer(
  adminToken: string,
  subjectName: string,
  exerciseNumber: number
): Promise<{
  success: boolean;
  subjects?: MatchingLessonSubject[];
  reauthRequired?: boolean;
  error?: string;
}> {
  const res = await fetch('/api/matching', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
    },
    body: JSON.stringify({
      action: 'deleteExercise',
      subjectName,
      exerciseNumber,
    }),
  });
  return (await res.json()) as {
    success: boolean;
    subjects?: MatchingLessonSubject[];
    reauthRequired?: boolean;
    error?: string;
  };
}

export async function submitMatchingAnswerOnServer(
  subscriberToken: string,
  payload: {
    subjectName: string;
    exerciseNumber: number;
    totalPairs: number;
    correctCount: number;
    wrongCount: number;
    percentage: number;
    totalExercisesInSubject: number;
    completedCountInSubject: number;
    overallPercentage: number;
    modeDescription: string;
    formulaString: string;
  }
): Promise<{ success: boolean; error?: string }> {
  const res = await fetch('/api/matching', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${subscriberToken}`,
    },
    body: JSON.stringify({
      action: 'submitAnswer',
      ...payload,
    }),
  });
  return (await res.json()) as { success: boolean; error?: string };
}
