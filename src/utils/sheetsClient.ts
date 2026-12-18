import type { BookSummary, FlipbookConfig, HotspotItem } from '../types/flipbook';

export interface AdminAuthStatus {
  configuredViaEnv: boolean;
  needsSetup: boolean;
  sheetsConfiguredViaEnv: boolean;
  sheetsConfigured?: boolean;
  isAuthenticated: boolean;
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
  const data = (await res.json()) as { token?: string; error?: string };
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
  const data = (await res.json()) as { token?: string; error?: string };
  if (!res.ok || !data.token) {
    throw new Error(data.error || 'كلمة المرور غير صحيحة');
  }
  return data.token;
}

export async function pingSheetsConnection(
  token: string,
  scriptUrl?: string
): Promise<{
  success: boolean;
  configured?: boolean;
  message?: string;
  booksCount?: number;
  error?: string;
}> {
  const params = new URLSearchParams({ action: 'ping' });
  if (scriptUrl?.trim()) params.set('scriptUrl', scriptUrl.trim());
  const res = await fetch(`/api/google-sheets?${params.toString()}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  return res.json();
}

export async function fetchBooksFromSheets(
  token?: string | null,
  scriptUrl?: string
): Promise<{
  success: boolean;
  configured?: boolean;
  books?: BookSummary[];
  error?: string;
}> {
  const params = new URLSearchParams({ action: 'getBooks' });
  if (token && scriptUrl?.trim()) params.set('scriptUrl', scriptUrl.trim());
  const headers: Record<string, string> = {};
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`/api/google-sheets?${params.toString()}`, { headers });
  return res.json();
}

export async function fetchBookByIdFromSheets(
  bookId: string,
  token?: string | null,
  scriptUrl?: string
): Promise<{
  success: boolean;
  configured?: boolean;
  book?: FlipbookConfig & { pdfUrl: string };
  error?: string;
}> {
  const params = new URLSearchParams({ action: 'getBook', bookId });
  if (token && scriptUrl?.trim()) params.set('scriptUrl', scriptUrl.trim());
  const headers: Record<string, string> = {};
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`/api/google-sheets?${params.toString()}`, { headers });
  return res.json();
}

async function postSheetsAction(
  token: string,
  payload: Record<string, unknown>,
  scriptUrl?: string
): Promise<{ success: boolean; error?: string; message?: string; savedCount?: number }> {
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
  return res.json();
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
