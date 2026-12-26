/**
 * Self-contained local API bridge for src/portal.
 * Talks EXCLUSIVELY to THIS Flipbook app's `/api/portal` endpoint (zero external spoke-2 URLs!).
 */

import type { StudentRegistrant } from './types';

export const DEFAULT_WEBHOOK_URL = '/api/portal';
export const STUDENT_AUDIO_DRIVE_FOLDER_ID = '';

interface PortalAuthContext {
  adminToken?: string | null;
  subscriberToken?: string | null;
  onSessionExpired?: () => void;
}

let portalAuth: PortalAuthContext = {};

export function setPortalAuthContext(ctx: PortalAuthContext): void {
  portalAuth = { ...portalAuth, ...ctx };
}

export function getPortalAuthHeaders(includeJson = false): Record<string, string> {
  const headers: Record<string, string> = {};
  if (includeJson) headers['Content-Type'] = 'application/json';
  const token = portalAuth.adminToken || portalAuth.subscriberToken;
  if (token) headers.Authorization = `Bearer ${token}`;
  return headers;
}

export function normalizeDigits(raw?: string | number | null): string {
  return String(raw ?? '')
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .trim();
}

export function sanitizeExternalUrl(raw?: string): string {
  const s = String(raw || '').trim();
  if (!s) return '';
  if (/^https?:\/\//i.test(s)) return s;
  if (s.startsWith('/')) return s;
  return '';
}

export async function fetchPortalGet(
  action: string,
  params: Record<string, string> = {}
): Promise<Record<string, any>> {
  try {
    const qs = new URLSearchParams({ action, ...params, _t: String(Date.now()) });
    const res = await fetch(`/api/portal?${qs.toString()}`, {
      method: 'GET',
      headers: getPortalAuthHeaders(false),
    });
    const data = (await res.json().catch(() => ({}))) as Record<string, any>;
    if (res.status === 401 && data.reauthRequired && portalAuth.onSessionExpired) {
      portalAuth.onSessionExpired();
    }
    return data;
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'تعذر الاتصال بخادم البوابة المحلي.',
    };
  }
}

export async function callGoogleSheetsPost(
  _webhookUrl: string | undefined,
  payload: Record<string, unknown>
): Promise<Record<string, any>> {
  try {
    const res = await fetch('/api/portal', {
      method: 'POST',
      headers: getPortalAuthHeaders(true),
      body: JSON.stringify(payload),
    });
    const data = (await res.json().catch(() => ({}))) as Record<string, any>;
    if (res.status === 401 && data.reauthRequired && portalAuth.onSessionExpired) {
      portalAuth.onSessionExpired();
    }
    if (!res.ok || data.success === false) {
      return {
        ...data,
        success: false,
        data,
        error: String(data.error || `HTTP ${res.status}`),
      };
    }
    return { ...data, success: true, data };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'تعذر الاتصال بخادم البوابة المحلي.',
    };
  }
}

export async function callStoreApiPost(
  _webhookUrl: string | undefined,
  payload: Record<string, unknown>
): Promise<Record<string, any>> {
  try {
    const res = await fetch('/api/store', {
      method: 'POST',
      headers: getPortalAuthHeaders(true),
      body: JSON.stringify(payload),
    });
    const data = (await res.json().catch(() => ({}))) as Record<string, any>;
    if (res.status === 401 && data.reauthRequired && portalAuth.onSessionExpired) {
      portalAuth.onSessionExpired();
    }
    if (!res.ok || data.success === false) {
      return {
        ...data,
        success: false,
        data,
        error: String(data.error || `HTTP ${res.status}`),
      };
    }
    return { ...data, success: true, data };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'تعذر الاتصال بخادم المتجر المحلي.',
    };
  }
}

export async function fetchIDRegistrantsDetailed(
  _webhookUrl?: string
): Promise<{ success: boolean; registrants: StudentRegistrant[]; error?: string }> {
  const data = await fetchPortalGet('get_portal_registrants');
  if (data && data.success && Array.isArray(data.registrants)) {
    return { success: true, registrants: data.registrants as StudentRegistrant[] };
  }
  return {
    success: false,
    registrants: [],
    error: String(data?.error || 'تعذر جلب قائمة المشتركين.'),
  };
}

export async function addIDRegistrantToSheet(
  webhookUrl: string,
  registrant: Partial<StudentRegistrant> & { name: string }
): Promise<{ success: boolean; message?: string; error?: string; studentId?: string }> {
  const res = await callGoogleSheetsPost(webhookUrl, {
    action: 'transfer_registration_stage',
    targetStage: 'stage2_assigned',
    studentId: registrant.id || '',
    programId: registrant.programId || '',
    classroomId: registrant.classroomId || '',
  });
  return {
    success: Boolean(res.success),
    message: res.message,
    error: res.error,
    studentId: res.studentId || registrant.id,
  };
}

export function getOrCreateDeviceId(): string {
  const key = 'flipbook_portal_device_id_v1';
  try {
    const existing = localStorage.getItem(key);
    if (existing) return existing;
    const id = `dev_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
    localStorage.setItem(key, id);
    return id;
  } catch {
    return `dev_${Date.now().toString(36)}`;
  }
}

export async function getFastOptionalGeolocation(_timeoutMs?: number): Promise<{ lat?: number; lng?: number; text: string }> {
  return { text: '' };
}
