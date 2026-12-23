/**
 * Self-contained local API bridge for src/correction.
 * Talks EXCLUSIVELY to THIS Flipbook app's `/api/marking` endpoints (zero external spoke-2 URLs!).
 */

export const DEFAULT_WEBHOOK_URL = '/api/marking';

export function getActiveSheetsWebhookUrl(): string {
  return DEFAULT_WEBHOOK_URL;
}

interface MarkingAuthContext {
  adminToken?: string | null;
  subscriberToken?: string | null;
  onSessionExpired?: () => void;
}

let markingAuth: MarkingAuthContext = {};

export function setMarkingAuthContext(ctx: MarkingAuthContext): void {
  markingAuth = { ...markingAuth, ...ctx };
}

export function getMarkingAuthHeaders(includeJson = false): Record<string, string> {
  const headers: Record<string, string> = {};
  if (includeJson) headers['Content-Type'] = 'application/json';
  const token = markingAuth.adminToken || markingAuth.subscriberToken;
  if (token) headers.Authorization = `Bearer ${token}`;
  return headers;
}

const getAuthHeaders = getMarkingAuthHeaders;

export async function fetchMarkingGet(
  action: string,
  params: Record<string, string> = {}
): Promise<Record<string, unknown>> {
  try {
    const qs = new URLSearchParams({ action, ...params, _t: String(Date.now()) });
    const res = await fetch(`/api/marking?${qs.toString()}`, {
      method: 'GET',
      headers: getAuthHeaders(false),
    });
    const data = (await res.json()) as Record<string, unknown>;
    if (res.status === 401 && data.reauthRequired && markingAuth.onSessionExpired) {
      markingAuth.onSessionExpired();
    }
    return data;
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'تعذر الاتصال بخادم التصحيح المحلي',
    };
  }
}

export async function callGoogleSheetsPost(
  _webhookUrl: string | undefined,
  payload: Record<string, unknown>
): Promise<{ success: boolean; data?: Record<string, unknown>; error?: string }> {
  try {
    const res = await fetch('/api/marking', {
      method: 'POST',
      headers: getAuthHeaders(true),
      body: JSON.stringify(payload),
    });
    const data = (await res.json()) as Record<string, unknown>;
    if (res.status === 401 && data.reauthRequired && markingAuth.onSessionExpired) {
      markingAuth.onSessionExpired();
    }
    if (!res.ok || data.success === false) {
      return {
        success: false,
        data,
        error: String(data.error || `HTTP ${res.status}`),
      };
    }
    return { success: true, data };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'تعذر الاتصال بخادم التصحيح المحلي',
    };
  }
}

export function getFlipbookProxyImageUrl(rawUrl: string): string {
  const clean = String(rawUrl || '').trim();
  if (!clean) return '';
  if (clean.startsWith('data:') || clean.startsWith('blob:')) return clean;
  return `/api/proxy-media?url=${encodeURIComponent(clean)}`;
}
