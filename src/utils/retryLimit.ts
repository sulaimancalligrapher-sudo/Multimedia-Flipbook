import type { SubscriberProfile } from '../types/flipbook';

export type ExerciseModeType = 'pronunciation' | 'dictation' | 'catch' | 'writing';
export type RetryPolicyMode = 'limited' | 'unlimited' | 'disabled';

export const DEFAULT_MAX_RETRIES = 3;
const STORAGE_KEY_RETRIES = 'flipbook_student_retry_counts_v1';

export interface StudentRetryStatus {
  maxRetries: number; // -1 = unlimited, 0 = disabled, >= 1 = finite cap
  usedRetries: number;
  remainingRetries: number; // -1 if unlimited, otherwise >= 0
  canRetry: boolean;
  isUnlimited: boolean;
  isDisabled: boolean;
}

export function resolveEffectiveMaxRetries(item?: {
  maxRetries?: number;
  allowRetry?: boolean;
}): number {
  if (!item) return DEFAULT_MAX_RETRIES;
  if (typeof item.maxRetries === 'number' && !Number.isNaN(item.maxRetries)) {
    if (item.maxRetries < 0) return -1;
    return Math.max(0, Math.floor(item.maxRetries));
  }
  if (item.allowRetry === false) return 0;
  return DEFAULT_MAX_RETRIES;
}

export function getRetryPolicyMode(item?: {
  maxRetries?: number;
  allowRetry?: boolean;
}): RetryPolicyMode {
  const max = resolveEffectiveMaxRetries(item);
  if (max < 0) return 'unlimited';
  if (max === 0) return 'disabled';
  return 'limited';
}

export function getRetryPolicyLabel(item?: {
  maxRetries?: number;
  allowRetry?: boolean;
}): string {
  const max = resolveEffectiveMaxRetries(item);
  if (max < 0) return 'غير محدد';
  if (max === 0) return 'منع الإعادة';
  return `${max} محاولات`;
}

function getStudentRetryKey(subscriber?: SubscriberProfile | null): string {
  const cleanId = (subscriber?.id || '').trim();
  if (cleanId) return `id:${cleanId}`;
  const cleanName = (subscriber?.name || '').trim();
  if (cleanName) return `name:${cleanName}`;
  return 'guest';
}

function buildRetryEntryKey(
  mode: ExerciseModeType,
  subscriber: SubscriberProfile | null | undefined,
  exerciseKey: string
): string {
  return `${mode}::${getStudentRetryKey(subscriber)}::${exerciseKey.trim()}`;
}

function readRetryMap(): Record<string, number> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_RETRIES);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, number>) : {};
  } catch {
    return {};
  }
}

function writeRetryMap(map: Record<string, number>): void {
  try {
    localStorage.setItem(STORAGE_KEY_RETRIES, JSON.stringify(map));
  } catch {
    // ignore storage quota errors
  }
}

export function getUsedRetryCount(
  mode: ExerciseModeType,
  subscriber: SubscriberProfile | null | undefined,
  exerciseKey: string
): number {
  const map = readRetryMap();
  const val = map[buildRetryEntryKey(mode, subscriber, exerciseKey)];
  return typeof val === 'number' && val > 0 ? Math.floor(val) : 0;
}

export function getRetryStatus(
  mode: ExerciseModeType,
  subscriber: SubscriberProfile | null | undefined,
  exerciseKey: string,
  item?: { maxRetries?: number; allowRetry?: boolean }
): StudentRetryStatus {
  const maxRetries = resolveEffectiveMaxRetries(item);
  const usedRetries = getUsedRetryCount(mode, subscriber, exerciseKey);
  if (maxRetries < 0) {
    return {
      maxRetries,
      usedRetries,
      remainingRetries: -1,
      canRetry: true,
      isUnlimited: true,
      isDisabled: false,
    };
  }
  if (maxRetries === 0) {
    // Allow first attempt only (usedRetries === 0); block any retry afterwards
    return {
      maxRetries: 0,
      usedRetries,
      remainingRetries: usedRetries === 0 ? 1 : 0,
      canRetry: usedRetries === 0,
      isUnlimited: false,
      isDisabled: true,
    };
  }
  const remaining = Math.max(0, maxRetries - usedRetries);
  return {
    maxRetries,
    usedRetries,
    remainingRetries: remaining,
    canRetry: remaining > 0,
    isUnlimited: false,
    isDisabled: false,
  };
}

export function recordRetryAttempt(
  mode: ExerciseModeType,
  subscriber: SubscriberProfile | null | undefined,
  exerciseKey: string
): number {
  const map = readRetryMap();
  const key = buildRetryEntryKey(mode, subscriber, exerciseKey);
  const next = (typeof map[key] === 'number' && map[key] > 0 ? Math.floor(map[key]) : 0) + 1;
  map[key] = next;
  writeRetryMap(map);
  return next;
}
