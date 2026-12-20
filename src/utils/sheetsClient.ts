import type {
  BookSummary,
  FlipbookConfig,
  HotspotItem,
  SiteSettings,
  SubscriberProfile,
  SubscriberRegistrant,
} from '../types/flipbook';

export interface AdminAuthStatus {
  configuredViaEnv: boolean;
  needsSetup: boolean;
  sheetsConfiguredViaEnv: boolean;
  sheetsConfigured?: boolean;
  serverlessUnconfiguredAuth?: boolean;
  isAuthenticated: boolean;
}

export interface SheetsActionResult {
  success: boolean;
  configured?: boolean;
  supportsUpload?: boolean;
  message?: string;
  booksCount?: number;
  savedCount?: number;
  reauthRequired?: boolean;
  error?: string;
}

async function safeParseJson<T>(res: Response, fallbackError: string): Promise<T> {
  const text = await res.text();
  if (!text) {
    return { success: false, error: fallbackError } as T;
  }
  try {
    return JSON.parse(text) as T;
  } catch {
    return {
      success: false,
      error: `${fallbackError} (HTTP ${res.status})`,
    } as T;
  }
}

export async function fetchAdminStatus(token?: string | null): Promise<AdminAuthStatus> {
  const headers: Record<string, string> = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch('/api/admin', { headers });
  if (!res.ok) {
    throw new Error('تعذر التحقق من حالة المشرف');
  }
  return res.json() as Promise<AdminAuthStatus>;
}

export async function claimAdminPasscode(passcode: string): Promise<string> {
  const res = await fetch('/api/admin', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'claim', passcode }),
  });
  const data = await safeParseJson<{ token?: string; error?: string }>(
    res,
    'تعذر حفظ كلمة المرور'
  );
  if (!res.ok || !data.token) {
    throw new Error(data.error || 'تعذر حفظ كلمة المرور');
  }
  return data.token;
}

export async function loginAdminPasscode(passcode: string): Promise<string> {
  const res = await fetch('/api/admin', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'login', passcode }),
  });
  const data = await safeParseJson<{ token?: string; error?: string }>(
    res,
    'كلمة المرور غير صحيحة'
  );
  if (!res.ok || !data.token) {
    throw new Error(data.error || 'كلمة المرور غير صحيحة');
  }
  return data.token;
}

export async function pingSheetsConnection(
  token: string,
  scriptUrl?: string
): Promise<SheetsActionResult> {
  const params = new URLSearchParams({ action: 'ping' });
  if (scriptUrl?.trim()) params.set('scriptUrl', scriptUrl.trim());
  const res = await fetch(`/api/google-sheets?${params.toString()}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  return safeParseJson<SheetsActionResult>(res, 'تعذر الاتصال بخادم Google Sheets');
}

export async function fetchBooksFromSheets(
  token?: string | null,
  scriptUrl?: string
): Promise<{
  success: boolean;
  configured?: boolean;
  books?: BookSummary[];
  settings?: SiteSettings;
  reauthRequired?: boolean;
  error?: string;
}> {
  const params = new URLSearchParams({ action: 'getBooks' });
  if (token && scriptUrl?.trim()) params.set('scriptUrl', scriptUrl.trim());
  const headers: Record<string, string> = {};
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`/api/google-sheets?${params.toString()}`, { headers });
  return safeParseJson(res, 'تعذر جلب الكتب من Google Sheets');
}

export async function fetchBookByIdFromSheets(
  bookId: string,
  token?: string | null,
  scriptUrl?: string
): Promise<{
  success: boolean;
  configured?: boolean;
  book?: FlipbookConfig & { pdfUrl: string };
  settings?: SiteSettings;
  reauthRequired?: boolean;
  error?: string;
}> {
  const params = new URLSearchParams({ action: 'getBook', bookId });
  if (token && scriptUrl?.trim()) params.set('scriptUrl', scriptUrl.trim());
  const headers: Record<string, string> = {};
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`/api/google-sheets?${params.toString()}`, { headers });
  return safeParseJson(res, 'تعذر جلب بيانات الكتاب');
}

export async function fetchSettingsFromSheets(
  token?: string | null,
  scriptUrl?: string
): Promise<{
  success: boolean;
  settings?: SiteSettings;
  reauthRequired?: boolean;
  error?: string;
}> {
  const params = new URLSearchParams({ action: 'getSettings' });
  if (token && scriptUrl?.trim()) params.set('scriptUrl', scriptUrl.trim());
  const headers: Record<string, string> = {};
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`/api/google-sheets?${params.toString()}`, { headers });
  return safeParseJson(res, 'تعذر جلب إعدادات العرض');
}

async function postSheetsAction(
  token: string,
  payload: Record<string, unknown>,
  scriptUrl?: string
): Promise<SheetsActionResult> {
  const res = await fetch('/api/google-sheets', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      ...payload,
      ...(scriptUrl?.trim() ? { scriptUrl: scriptUrl.trim() } : {}),
    }),
  });
  return safeParseJson<SheetsActionResult>(res, 'تعذر حفظ البيانات في Google Sheets');
}

export async function initSheetsStructure(token: string, scriptUrl?: string) {
  return postSheetsAction(token, { action: 'initSheets' }, scriptUrl);
}

export async function saveBookToSheets(
  token: string,
  book: BookSummary,
  scriptUrl?: string
) {
  return postSheetsAction(token, { action: 'saveBook', book }, scriptUrl);
}

export async function deleteBookFromSheets(
  token: string,
  bookId: string,
  scriptUrl?: string
) {
  return postSheetsAction(token, { action: 'deleteBook', bookId }, scriptUrl);
}

export async function saveHotspotsToSheets(
  token: string,
  bookId: string,
  hotspots: HotspotItem[],
  scriptUrl?: string
) {
  return postSheetsAction(token, { action: 'saveHotspots', bookId, hotspots }, scriptUrl);
}

export async function saveSettingsToSheets(
  token: string,
  settings: SiteSettings,
  scriptUrl?: string
) {
  return postSheetsAction(token, { action: 'saveSettings', settings }, scriptUrl);
}

export async function checkMediaLink(
  token: string,
  url: string,
  kind: 'pdf' | 'image' | 'audio' | 'model3d'
): Promise<{
  ok: boolean;
  message?: string;
  contentType?: string;
  reauthRequired?: boolean;
  error?: string;
}> {
  const res = await fetch('/api/check-media', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ url, kind }),
  });
  return safeParseJson(res, 'تعذر فحص الرابط');
}

export async function uploadMediaToDrive(
  token: string,
  params: { fileName: string; mimeType: string; base64Data: string; folderId?: string },
  scriptUrl?: string
): Promise<{
  success: boolean;
  fileId?: string;
  viewUrl?: string;
  directUrl?: string;
  reauthRequired?: boolean;
  error?: string;
}> {
  return postSheetsAction(
    token,
    {
      action: 'uploadMedia',
      fileName: params.fileName,
      mimeType: params.mimeType,
      base64Data: params.base64Data,
      ...(params.folderId?.trim() ? { folderId: params.folderId.trim() } : {}),
    },
    scriptUrl
  ) as Promise<{
    success: boolean;
    fileId?: string;
    viewUrl?: string;
    directUrl?: string;
    reauthRequired?: boolean;
    error?: string;
  }>;
}

export interface SubscriberAuthResponse {
  success?: boolean;
  authenticated?: boolean;
  token?: string;
  subscriber?: SubscriberProfile;
  assignedBook?: BookSummary | null;
  siteTitle?: string;
  logoUrl?: string;
  error?: string;
}

export async function fetchSubscriberSession(
  token?: string | null
): Promise<SubscriberAuthResponse> {
  const headers: Record<string, string> = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch('/api/subscriber', { headers });
  return safeParseJson<SubscriberAuthResponse>(res, 'تعذر التحقق من جلسة المشترك');
}

export async function loginSubscriber(
  studentName: string,
  studentId: string
): Promise<SubscriberAuthResponse> {
  const res = await fetch('/api/subscriber', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'login', studentName, studentId }),
  });
  return safeParseJson<SubscriberAuthResponse>(res, 'تعذر التحقق من بيانات المشترك');
}

export async function fetchRegistrantsAdmin(adminToken: string): Promise<{
  success: boolean;
  registrants: SubscriberRegistrant[];
  reauthRequired?: boolean;
  error?: string;
}> {
  const res = await fetch('/api/subscriber?action=list', {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  const data = await safeParseJson<{
    success?: boolean;
    registrants?: SubscriberRegistrant[];
    reauthRequired?: boolean;
    error?: string;
  }>(res, 'تعذر جلب سجل المشتركين');
  return {
    success: Boolean(data.success),
    registrants: Array.isArray(data.registrants) ? data.registrants : [],
    reauthRequired: data.reauthRequired,
    error: data.error,
  };
}

export async function saveRegistrantAdmin(
  adminToken: string,
  registrant: SubscriberRegistrant
): Promise<{
  success: boolean;
  registrants: SubscriberRegistrant[];
  reauthRequired?: boolean;
  error?: string;
}> {
  const res = await fetch('/api/subscriber', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
    },
    body: JSON.stringify({ action: 'save', registrant }),
  });
  const data = await safeParseJson<{
    success?: boolean;
    registrants?: SubscriberRegistrant[];
    reauthRequired?: boolean;
    error?: string;
  }>(res, 'تعذر حفظ بيانات المشترك');
  return {
    success: Boolean(data.success),
    registrants: Array.isArray(data.registrants) ? data.registrants : [],
    reauthRequired: data.reauthRequired,
    error: data.error,
  };
}

export async function deleteRegistrantAdmin(
  adminToken: string,
  id: string
): Promise<{
  success: boolean;
  registrants: SubscriberRegistrant[];
  reauthRequired?: boolean;
  error?: string;
}> {
  const res = await fetch('/api/subscriber', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
    },
    body: JSON.stringify({ action: 'delete', id }),
  });
  const data = await safeParseJson<{
    success?: boolean;
    registrants?: SubscriberRegistrant[];
    reauthRequired?: boolean;
    error?: string;
  }>(res, 'تعذر حذف المشترك');
  return {
    success: Boolean(data.success),
    registrants: Array.isArray(data.registrants) ? data.registrants : [],
    reauthRequired: data.reauthRequired,
    error: data.error,
  };
}

export async function fetchAvailablePrograms(adminToken: string): Promise<{
  success: boolean;
  programs: Array<{ id: string; name: string }>;
  error?: string;
}> {
  const res = await fetch('/api/subscriber?action=programs', {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  const data = await safeParseJson<{
    success?: boolean;
    programs?: Array<{ id: string; name: string }>;
    error?: string;
  }>(res, 'تعذر جلب قائمة البرامج');
  return {
    success: Boolean(data.success),
    programs: Array.isArray(data.programs) ? data.programs : [],
    error: data.error,
  };
}
