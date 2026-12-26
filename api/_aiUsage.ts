import { GoogleGenAI } from '@google/genai';
import {
  callOwnAppsScriptGet,
  callOwnAppsScriptPost,
  readJsonBody,
  verifyAdminToken,
  verifySubscriberToken,
  type ApiRequest,
  type ApiResponse,
} from './_shared.js';

export type AiPlanTier = 'free' | 'paid';
export type AiFeatureCategory = 'pronunciation' | 'matching' | 'tts' | 'other';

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

export interface AiRecentError {
  at: number;
  model: string;
  feature: AiFeatureCategory;
  statusCode: number;
  message: string;
}

export interface AiUsageDaily {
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
    AiFeatureCategory,
    { requests: number; success: number; errors: number; rateLimit429: number }
  >;
  recentErrors: AiRecentError[];
}

export interface AiUsageConfig {
  planTier: AiPlanTier;
  dailyLimits: Record<string, number>;
  updatedAt: number;
}

export interface AiUsageReport {
  dateKey: string;
  timezone: string;
  resetLabel: string;
  msUntilReset: number;
  hasGeminiApiKey: boolean;
  hasGroqApiKey: boolean;
  config: AiUsageConfig;
  daily: AiUsageDaily;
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

export const AI_MODEL_CATALOG = [
  'gemini-3.5-transcribe',
  'gemini-3.8-flash-lite-tts',
  'gemini-helium',
  'gemini-3.5-flash-lite',
  'groq/whisper-large-v3-turbo',
  'groq/orpheus-arabic-saudi',
  'azure/speech-tts',
  'edge/neural-tts',
  'google/tts-stream',
] as const;

export const DEFAULT_FREE_MODEL_LIMITS: Record<string, number> = {
  'gemini-3.5-transcribe': 250,
  'gemini-3.8-flash-lite-tts': 10,
  'gemini-helium': 250,
  'gemini-3.5-flash-lite': 1000,
  'groq/whisper-large-v3-turbo': 2000,
  'groq/orpheus-arabic-saudi': 100,
  'azure/speech-tts': 1500,
  'edge/neural-tts': 5000,
  'google/tts-stream': 5000,
};

export const DEFAULT_PAID_MODEL_LIMITS: Record<string, number> = {
  'gemini-3.5-transcribe': 5000,
  'gemini-3.8-flash-lite-tts': 5000,
  'gemini-helium': 10000,
  'gemini-3.5-flash-lite': 15000,
  'groq/whisper-large-v3-turbo': 20000,
  'groq/orpheus-arabic-saudi': 5000,
  'azure/speech-tts': 20000,
  'edge/neural-tts': 10000,
  'google/tts-stream': 10000,
};

// Module-scope Gemini SDK clients (never instantiate per request)
export const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: { 'User-Agent': 'aistudio-build' },
  },
});

// Dedicated v1beta client for gemini-3.5-transcribe and gemini-3.8-flash-lite-tts
export const audioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: { 'User-Agent': 'aistudio-build' },
  },
});

export function getGeminiPacificDateKey(now: Date = new Date()): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Los_Angeles',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(now);
  } catch {
    return now.toISOString().slice(0, 10);
  }
}

export function getMsUntilPacificMidnight(now: Date = new Date()): number {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/Los_Angeles',
      hour12: false,
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }).formatToParts(now);
    const getNum = (t: string) => Number(parts.find((p) => p.type === t)?.value || 0);
    const h = getNum('hour') % 24;
    const m = getNum('minute');
    const s = getNum('second');
    const elapsedMs = ((h * 60 + m) * 60 + s) * 1000;
    return Math.max(0, 24 * 60 * 60 * 1000 - elapsedMs);
  } catch {
    return 12 * 60 * 60 * 1000;
  }
}

function emptyModelCounters(): AiModelCounters {
  return {
    requests: 0,
    success: 0,
    errors: 0,
    rateLimit429: 0,
    promptTokens: 0,
    candidatesTokens: 0,
    totalTokens: 0,
  };
}

function createEmptyDaily(dateKey: string): AiUsageDaily {
  const models: Record<string, AiModelCounters> = {};
  for (const m of AI_MODEL_CATALOG) {
    models[m] = emptyModelCounters();
  }
  return {
    dateKey,
    totals: {
      requests: 0,
      success: 0,
      errors: 0,
      rateLimit429: 0,
      promptTokens: 0,
      candidatesTokens: 0,
      totalTokens: 0,
    },
    models,
    features: {
      pronunciation: { requests: 0, success: 0, errors: 0, rateLimit429: 0 },
      matching: { requests: 0, success: 0, errors: 0, rateLimit429: 0 },
      tts: { requests: 0, success: 0, errors: 0, rateLimit429: 0 },
      other: { requests: 0, success: 0, errors: 0, rateLimit429: 0 },
    },
    recentErrors: [],
  };
}

function createEmptyConfig(): AiUsageConfig {
  return {
    planTier: 'free',
    dailyLimits: { ...DEFAULT_FREE_MODEL_LIMITS },
    updatedAt: Date.now(),
  };
}

interface InternalUsageState {
  config: AiUsageConfig;
  daily: AiUsageDaily;
  pendingDelta: AiUsageDaily;
  hydrated: boolean;
  sheetSyncOk: boolean | null;
  sheetSyncError?: string;
  lastSyncedAt: string | null;
}

const g = globalThis as unknown as {
  __FLIPBOOK_AI_USAGE__?: InternalUsageState;
  __FLIPBOOK_MODEL_429_COOLDOWNS__?: Map<string, number>;
};

function getState(): InternalUsageState {
  if (!g.__FLIPBOOK_AI_USAGE__) {
    const today = getGeminiPacificDateKey();
    g.__FLIPBOOK_AI_USAGE__ = {
      config: createEmptyConfig(),
      daily: createEmptyDaily(today),
      pendingDelta: createEmptyDaily(today),
      hydrated: false,
      sheetSyncOk: null,
      lastSyncedAt: null,
    };
  }
  return g.__FLIPBOOK_AI_USAGE__;
}

function getCooldownMap(): Map<string, number> {
  if (!g.__FLIPBOOK_MODEL_429_COOLDOWNS__) {
    g.__FLIPBOOK_MODEL_429_COOLDOWNS__ = new Map<string, number>();
  }
  return g.__FLIPBOOK_MODEL_429_COOLDOWNS__;
}

const COOLDOWN_429_MS = 60_000;

export function isModelIn429Cooldown(model: string): boolean {
  const map = getCooldownMap();
  const until = map.get(model);
  if (!until) return false;
  if (Date.now() >= until) {
    map.delete(model);
    return false;
  }
  return true;
}

export function markModel429Cooldown(model: string, durationMs = COOLDOWN_429_MS): void {
  getCooldownMap().set(model, Date.now() + durationMs);
}

export function extractGeminiHttpStatus(err: unknown): number {
  const e = err as { status?: number; statusCode?: number; code?: number; message?: string };
  const direct = Number(e?.status || e?.statusCode || e?.code || 0);
  if (direct >= 400 && direct < 600) return direct;
  const msg = String(e?.message || err || '');
  if (/\b429\b|RESOURCE_EXHAUSTED|Too Many Requests|quota/i.test(msg)) return 429;
  if (/\b403\b|PERMISSION_DENIED/i.test(msg)) return 403;
  if (/\b400\b|API_KEY_INVALID/i.test(msg)) return 400;
  if (/\b404\b|NOT_FOUND/i.test(msg)) return 404;
  return 500;
}

function ensureDailyDate(daily: AiUsageDaily, todayKey: string): AiUsageDaily {
  if (!daily || daily.dateKey !== todayKey) {
    return createEmptyDaily(todayKey);
  }
  return daily;
}

function normalizeDailyStructure(raw: unknown, todayKey: string): AiUsageDaily {
  const base = createEmptyDaily(todayKey);
  if (!raw || typeof raw !== 'object') return base;
  const obj = raw as Partial<AiUsageDaily>;
  if (obj.dateKey && obj.dateKey !== todayKey) return base;
  if (obj.totals && typeof obj.totals === 'object') {
    base.totals.requests = Number(obj.totals.requests) || 0;
    base.totals.success = Number(obj.totals.success) || 0;
    base.totals.errors = Number(obj.totals.errors) || 0;
    base.totals.rateLimit429 = Number(obj.totals.rateLimit429) || 0;
    base.totals.promptTokens = Number(obj.totals.promptTokens) || 0;
    base.totals.candidatesTokens = Number(obj.totals.candidatesTokens) || 0;
    base.totals.totalTokens = Number(obj.totals.totalTokens) || 0;
  }
  if (obj.models && typeof obj.models === 'object') {
    for (const [m, stats] of Object.entries(obj.models)) {
      if (!stats || typeof stats !== 'object') continue;
      base.models[m] = {
        requests: Number(stats.requests) || 0,
        success: Number(stats.success) || 0,
        errors: Number(stats.errors) || 0,
        rateLimit429: Number(stats.rateLimit429) || 0,
        promptTokens: Number(stats.promptTokens) || 0,
        candidatesTokens: Number(stats.candidatesTokens) || 0,
        totalTokens: Number(stats.totalTokens) || 0,
        lastUsedAt: Number(stats.lastUsedAt) || undefined,
        lastError: typeof stats.lastError === 'string' ? stats.lastError : undefined,
      };
    }
  }
  if (obj.features && typeof obj.features === 'object') {
    for (const f of ['pronunciation', 'matching', 'tts', 'other'] as AiFeatureCategory[]) {
      const fStats = obj.features[f];
      if (!fStats) continue;
      base.features[f] = {
        requests: Number(fStats.requests) || 0,
        success: Number(fStats.success) || 0,
        errors: Number(fStats.errors) || 0,
        rateLimit429: Number(fStats.rateLimit429) || 0,
      };
    }
  }
  if (Array.isArray(obj.recentErrors)) {
    base.recentErrors = obj.recentErrors.slice(0, 20);
  }
  return base;
}

function normalizeConfig(raw: unknown): AiUsageConfig {
  const base = createEmptyConfig();
  if (!raw || typeof raw !== 'object') return base;
  const obj = raw as Partial<AiUsageConfig>;
  const tier: AiPlanTier = obj.planTier === 'paid' ? 'paid' : 'free';
  const preset = tier === 'paid' ? DEFAULT_PAID_MODEL_LIMITS : DEFAULT_FREE_MODEL_LIMITS;
  const mergedLimits: Record<string, number> = { ...preset };
  if (obj.dailyLimits && typeof obj.dailyLimits === 'object') {
    for (const [k, v] of Object.entries(obj.dailyLimits)) {
      const num = Number(v);
      if (Number.isFinite(num) && num >= 1) mergedLimits[k] = Math.round(num);
    }
  }
  return {
    planTier: tier,
    dailyLimits: mergedLimits,
    updatedAt: Number(obj.updatedAt) || Date.now(),
  };
}

function mergeDailyWithDelta(
  base: AiUsageDaily,
  delta: AiUsageDaily,
  todayKey: string
): AiUsageDaily {
  const target = normalizeDailyStructure(base, todayKey);
  target.totals.requests += delta.totals.requests;
  target.totals.success += delta.totals.success;
  target.totals.errors += delta.totals.errors;
  target.totals.rateLimit429 += delta.totals.rateLimit429;
  target.totals.promptTokens += delta.totals.promptTokens;
  target.totals.candidatesTokens += delta.totals.candidatesTokens;
  target.totals.totalTokens += delta.totals.totalTokens;

  for (const [m, dStats] of Object.entries(delta.models)) {
    if (!target.models[m]) target.models[m] = emptyModelCounters();
    const t = target.models[m];
    t.requests += dStats.requests;
    t.success += dStats.success;
    t.errors += dStats.errors;
    t.rateLimit429 += dStats.rateLimit429;
    t.promptTokens += dStats.promptTokens;
    t.candidatesTokens += dStats.candidatesTokens;
    t.totalTokens += dStats.totalTokens;
    if (dStats.lastUsedAt) t.lastUsedAt = Math.max(t.lastUsedAt || 0, dStats.lastUsedAt);
    if (dStats.lastError) t.lastError = dStats.lastError;
  }

  for (const f of ['pronunciation', 'matching', 'tts', 'other'] as AiFeatureCategory[]) {
    target.features[f].requests += delta.features[f].requests;
    target.features[f].success += delta.features[f].success;
    target.features[f].errors += delta.features[f].errors;
    target.features[f].rateLimit429 += delta.features[f].rateLimit429;
  }

  if (delta.recentErrors.length > 0) {
    target.recentErrors = [...delta.recentErrors, ...target.recentErrors].slice(0, 20);
  }
  return target;
}

function applyCallToBucket(
  bucket: AiUsageDaily,
  params: {
    model: string;
    feature: AiFeatureCategory;
    ok: boolean;
    statusCode: number;
    errorMessage?: string;
    promptTokens?: number;
    candidatesTokens?: number;
    totalTokens?: number;
  }
): void {
  const is429 =
    params.statusCode === 429 ||
    /\b429\b|quota|resource_exhausted/i.test(params.errorMessage || '');
  const pTok = Math.max(0, Number(params.promptTokens) || 0);
  const cTok = Math.max(0, Number(params.candidatesTokens) || 0);
  const tTok = Math.max(pTok + cTok, Number(params.totalTokens) || 0);

  bucket.totals.requests += 1;
  if (params.ok) bucket.totals.success += 1;
  else bucket.totals.errors += 1;
  if (is429) bucket.totals.rateLimit429 += 1;
  bucket.totals.promptTokens += pTok;
  bucket.totals.candidatesTokens += cTok;
  bucket.totals.totalTokens += tTok;

  if (!bucket.models[params.model]) {
    bucket.models[params.model] = emptyModelCounters();
  }
  const m = bucket.models[params.model];
  m.requests += 1;
  if (params.ok) m.success += 1;
  else m.errors += 1;
  if (is429) m.rateLimit429 += 1;
  m.promptTokens += pTok;
  m.candidatesTokens += cTok;
  m.totalTokens += tTok;
  m.lastUsedAt = Date.now();
  if (!params.ok && params.errorMessage) {
    m.lastError = params.errorMessage.slice(0, 200);
  }

  const f = bucket.features[params.feature] || bucket.features.other;
  f.requests += 1;
  if (params.ok) f.success += 1;
  else f.errors += 1;
  if (is429) f.rateLimit429 += 1;

  if (!params.ok) {
    bucket.recentErrors.unshift({
      at: Date.now(),
      model: params.model,
      feature: params.feature,
      statusCode: is429 ? 429 : params.statusCode || 500,
      message: (params.errorMessage || 'خطأ غير معروف').slice(0, 220),
    });
    bucket.recentErrors = bucket.recentErrors.slice(0, 20);
  }
}

export function recordAiCall(params: {
  model: string;
  feature: AiFeatureCategory;
  ok: boolean;
  statusCode: number;
  errorMessage?: string;
  promptTokens?: number;
  candidatesTokens?: number;
  totalTokens?: number;
}): void {
  const state = getState();
  const todayKey = getGeminiPacificDateKey();
  state.daily = ensureDailyDate(state.daily, todayKey);
  state.pendingDelta = ensureDailyDate(state.pendingDelta, todayKey);

  applyCallToBucket(state.daily, params);
  applyCallToBucket(state.pendingDelta, params);

  const is429 =
    params.statusCode === 429 ||
    /\b429\b|quota|resource_exhausted/i.test(params.errorMessage || '');
  if (is429) {
    markModel429Cooldown(params.model);
  }
}

export async function fetchAiUsageFromSettingsSheet(): Promise<boolean> {
  const state = getState();
  const todayKey = getGeminiPacificDateKey();
  state.daily = ensureDailyDate(state.daily, todayKey);
  state.pendingDelta = ensureDailyDate(state.pendingDelta, todayKey);

  try {
    const parsed = await callOwnAppsScriptGet('getAiUsageMonitor');
    if (!parsed || parsed.success !== true) {
      state.sheetSyncOk = false;
      state.sheetSyncError = String(
        parsed?.error || 'حدّث كود Apps Script لدعم أعمدة مراقبة الذكاء في ورقة Settings (D:G).'
      );
      return false;
    }
    if (parsed.config && typeof parsed.config === 'object') {
      const incoming = normalizeConfig(parsed.config);
      if (!state.hydrated || incoming.updatedAt >= state.config.updatedAt) {
        state.config = incoming;
      }
    }
    const sheetDaily = normalizeDailyStructure(parsed.daily, todayKey);
    if (sheetDaily.totals.requests >= state.daily.totals.requests || !state.hydrated) {
      state.daily = mergeDailyWithDelta(sheetDaily, state.pendingDelta, todayKey);
    }
    state.hydrated = true;
    state.sheetSyncOk = true;
    state.sheetSyncError = undefined;
    state.lastSyncedAt = typeof parsed.syncedAt === 'string' ? parsed.syncedAt : new Date().toISOString();
    return true;
  } catch (err) {
    state.sheetSyncOk = false;
    state.sheetSyncError = err instanceof Error ? err.message : 'تعذر الاتصال بورقة Settings';
    return false;
  }
}

export async function pushAiUsageToSettingsSheet(): Promise<boolean> {
  const state = getState();
  const todayKey = getGeminiPacificDateKey();
  state.daily = ensureDailyDate(state.daily, todayKey);
  state.pendingDelta = ensureDailyDate(state.pendingDelta, todayKey);

  if (!state.hydrated) {
    await fetchAiUsageFromSettingsSheet();
  }

  try {
    const syncedAt = new Date().toISOString();
    const res = await callOwnAppsScriptPost({
      action: 'saveAiUsageMonitor',
      dateKey: todayKey,
      config: state.config,
      daily: state.daily,
      syncedAt,
    });
    if (!res || res.success !== true) {
      state.sheetSyncOk = false;
      state.sheetSyncError = String(
        res?.error || 'حدّث كود Apps Script لحفظ مراقبة الذكاء في أعمدة Settings (D:G).'
      );
      return false;
    }
    state.pendingDelta = createEmptyDaily(todayKey);
    state.hydrated = true;
    state.sheetSyncOk = true;
    state.sheetSyncError = undefined;
    state.lastSyncedAt = syncedAt;
    return true;
  } catch (err) {
    state.sheetSyncOk = false;
    state.sheetSyncError = err instanceof Error ? err.message : 'تعذر حفظ الاستهلاك في Settings';
    return false;
  }
}

export async function flushAiUsageBestEffort(): Promise<void> {
  const state = getState();
  if (state.pendingDelta.totals.requests <= 0) return;
  try {
    await pushAiUsageToSettingsSheet();
  } catch {
    // never fail student response due to telemetry sync
  }
}

export function buildAiUsageReport(): AiUsageReport {
  const state = getState();
  const todayKey = getGeminiPacificDateKey();
  state.daily = ensureDailyDate(state.daily, todayKey);
  const msUntilReset = getMsUntilPacificMidnight();
  const hrs = Math.floor(msUntilReset / 3600000);
  const mins = Math.floor((msUntilReset % 3600000) / 60000);
  return {
    dateKey: todayKey,
    timezone: 'America/Los_Angeles',
    resetLabel: `${hrs} ساعة و${mins} دقيقة`,
    msUntilReset,
    hasGeminiApiKey: Boolean(process.env.GEMINI_API_KEY?.trim()),
    hasGroqApiKey: Boolean(process.env.GROQ_API_KEY?.trim()),
    config: state.config,
    daily: state.daily,
    sync: {
      location: 'Settings (D:G)',
      sheetSyncOk: state.sheetSyncOk,
      lastSyncedAt: state.lastSyncedAt,
      sheetSyncError: state.sheetSyncError,
    },
    presets: {
      free: { ...DEFAULT_FREE_MODEL_LIMITS },
      paid: { ...DEFAULT_PAID_MODEL_LIMITS },
    },
  };
}

function getExtensionForAudioMime(mime: string): string {
  const m = mime.toLowerCase();
  if (m.includes('mp4') || m.includes('m4a')) return 'm4a';
  if (m.includes('mpeg') || m.includes('mp3')) return 'mp3';
  if (m.includes('ogg')) return 'ogg';
  if (m.includes('wav')) return 'wav';
  return 'webm';
}

function cleanAudioMime(raw?: string): string {
  let clean = (raw || 'audio/webm').split(';')[0].trim().toLowerCase();
  if (clean === 'audio/x-m4a' || clean === 'audio/m4a') clean = 'audio/mp4';
  if (!clean || clean === 'audio/*' || !clean.startsWith('audio/')) clean = 'audio/webm';
  return clean;
}

function extractUsageTokens(interaction: unknown): {
  promptTokens: number;
  candidatesTokens: number;
  totalTokens: number;
} {
  const usage = (interaction as { usage?: Record<string, unknown> } | null)?.usage || {};
  const promptTokens = Number(usage.input_tokens ?? usage.prompt_tokens ?? usage.promptTokenCount ?? 0) || 0;
  const candidatesTokens =
    Number(usage.output_tokens ?? usage.completion_tokens ?? usage.candidatesTokenCount ?? 0) || 0;
  const totalTokens =
    Number(usage.total_tokens ?? usage.totalTokenCount ?? promptTokens + candidatesTokens) || 0;
  return { promptTokens, candidatesTokens, totalTokens };
}

function parseTranscriptText(raw?: string): string {
  const text = String(raw || '').trim();
  if (!text) return '';
  if (text.startsWith('{')) {
    try {
      const obj = JSON.parse(text) as { transcript?: unknown };
      if (typeof obj.transcript === 'string') return obj.transcript.trim();
    } catch {
      // fall back to raw text
    }
  }
  return text.replace(/^["'«»]+|["'«»]+$/g, '').trim();
}

export async function transcribeAudioWithGroqWhisper(params: {
  audioBase64: string;
  mimeType: string;
  targetWord?: string;
  feature?: AiFeatureCategory;
}): Promise<{ ok: boolean; text?: string; error?: string; statusCode?: number }> {
  const groqKey = String(process.env.GROQ_API_KEY || '').trim();
  const modelName = 'groq/whisper-large-v3-turbo';
  const feature = params.feature || 'pronunciation';
  if (!groqKey) {
    return { ok: false, error: 'GROQ_API_KEY not configured' };
  }
  if (isModelIn429Cooldown(modelName)) {
    return { ok: false, statusCode: 429, error: 'Groq Whisper in 429 cooldown' };
  }
  try {
    const bytes = Buffer.from(params.audioBase64, 'base64');
    const cleanMime = cleanAudioMime(params.mimeType);
    const ext = getExtensionForAudioMime(cleanMime);
    const blob = new Blob([bytes], { type: cleanMime });
    const formData = new FormData();
    formData.append('file', blob, `recording.${ext}`);
    formData.append('model', 'whisper-large-v3-turbo');
    formData.append('language', 'ar');
    formData.append('response_format', 'json');
    formData.append('temperature', '0');
    formData.append(
      'prompt',
      params.targetWord
        ? `نطق عربي فصيح بالحركات والتشكيل. السياق التعليمي: ${params.targetWord}`
        : 'نطق عربي فصيح بالحركات والتشكيل.'
    );

    const resp = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${groqKey}` },
      body: formData,
    });
    const data = (await resp.json().catch(() => null)) as {
      text?: string;
      error?: { message?: string };
    } | null;
    if (!resp.ok) {
      const msg = data?.error?.message || `Groq Whisper HTTP ${resp.status}`;
      recordAiCall({ model: modelName, feature, ok: false, statusCode: resp.status, errorMessage: msg });
      return { ok: false, statusCode: resp.status, error: msg };
    }
    const transcript = String(data?.text || '').trim();
    recordAiCall({ model: modelName, feature, ok: true, statusCode: 200 });
    return { ok: true, text: transcript, statusCode: 200 };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Groq Whisper network error';
    recordAiCall({ model: modelName, feature, ok: false, statusCode: 500, errorMessage: msg });
    return { ok: false, statusCode: 500, error: msg };
  }
}

export function sanitizeArabicTranscript(raw: string): {
  text: string;
  nonArabicDetected: boolean;
} {
  const input = String(raw || '').trim();
  if (!input) return { text: '', nonArabicDetected: false };
  const arabicChars = (input.match(/[\u0600-\u06FF]/g) || []).length;
  // Detect any non-Arabic script letters (Latin, Thai, Cyrillic, Greek, Hebrew, CJK, Devanagari, etc.)
  const foreignChars = (input.match(/[A-Za-z\u00C0-\u024F\u0370-\u052F\u0590-\u05FF\u0900-\u0DFF\u0E00-\u0E7F\u3040-\u30FF\u4E00-\u9FFF\uAC00-\uD7AF]/g) || []).length;

  if (arabicChars === 0 && foreignChars > 0) {
    return { text: '', nonArabicDetected: true };
  }
  if (foreignChars > 0 && foreignChars >= arabicChars) {
    return { text: '', nonArabicDetected: true };
  }
  if (foreignChars > 0) {
    // Strip stray foreign words/characters while keeping Arabic text intact
    const cleaned = input
      .replace(/[A-Za-z\u00C0-\u024F\u0370-\u052F\u0590-\u05FF\u0900-\u0DFF\u0E00-\u0E7F\u3040-\u30FF\u4E00-\u9FFF\uAC00-\uD7AF]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    return { text: cleaned, nonArabicDetected: cleaned.length === 0 };
  }
  return { text: input, nonArabicDetected: false };
}

export async function transcribeAudioWithCascade(params: {
  audioBase64: string;
  mimeType: string;
  targetWord?: string;
  feature?: AiFeatureCategory;
}): Promise<{
  ok: boolean;
  transcript: string;
  nonArabicDetected?: boolean;
  modelUsed: string;
  providerUsed: 'gemini' | 'groq' | 'none';
  error?: string;
}> {
  const feature = params.feature || 'pronunciation';
  const hasGeminiKey = Boolean(process.env.GEMINI_API_KEY?.trim());
  const hasGroqKey = Boolean(process.env.GROQ_API_KEY?.trim());
  const mime = cleanAudioMime(params.mimeType);

  let rawBase64 = String(params.audioBase64 || '').trim();
  const commaIdx = rawBase64.indexOf(',');
  if (commaIdx !== -1) rawBase64 = rawBase64.slice(commaIdx + 1);

  if (!hasGeminiKey && !hasGroqKey) {
    return {
      ok: false,
      transcript: '',
      modelUsed: 'none',
      providerUsed: 'none',
      error: 'لم يتم ضبط مفتاح GEMINI_API_KEY أو GROQ_API_KEY على الخادم.',
    };
  }

  const promptContext = params.targetWord
    ? `السياق التعليمي المستهدف: الطالب يتدرب على نطق "${params.targetWord}".`
    : 'استمع بدقة وفرّغ الكلام العربي المسموع فقط.';

  const plainTranscribePrompt = `أنت مفرغ ومدقق صوتي عربي محترف. ${promptContext}
قاعدة صارمة جداً: اكتب الناتج بحروف عربية فقط مع ضبط التشكيل إن أمكن، دون تصحيح الأخطاء ودون أي شرح إضافي.
يُمنع منعاً باتاً كتابة أي حروف إنجليزية أو تايلاندية أو روسية أو أجنبية أو ترجمة صوتية بحروف غير عربية مهما كان الصوت غير واضح.
إذا كان المتحدث ينطق كلمة عربية خاطئة فاكتب أقرب ما سُمع بحروف عربية فقط. وإذا كان الصوت صامتاً أو ضجيجاً فقط فأرجع نصاً فارغاً.`;

  let lastError = '';

  if (hasGeminiKey) {
    // Attempt 1: gemini-3.5-transcribe (dedicated v1beta Interactions API)
    if (!isModelIn429Cooldown('gemini-3.5-transcribe')) {
      try {
        const interaction = await audioAi.interactions.create({
          model: 'gemini-3.5-transcribe',
          input: [
            { type: 'audio', data: rawBase64, mime_type: mime },
            { type: 'text', text: plainTranscribePrompt },
          ],
          store: false,
        });
        const tok = extractUsageTokens(interaction);
        recordAiCall({
          model: 'gemini-3.5-transcribe',
          feature,
          ok: true,
          statusCode: 200,
          ...tok,
        });
        const rawTranscript = parseTranscriptText(interaction.output_text);
        const checked = sanitizeArabicTranscript(rawTranscript);
        return {
          ok: true,
          transcript: checked.text,
          nonArabicDetected: checked.nonArabicDetected,
          modelUsed: 'gemini-3.5-transcribe',
          providerUsed: 'gemini',
        };
      } catch (err) {
        const statusCode = extractGeminiHttpStatus(err);
        lastError = err instanceof Error ? err.message : String(err);
        recordAiCall({
          model: 'gemini-3.5-transcribe',
          feature,
          ok: false,
          statusCode,
          errorMessage: lastError,
        });
      }
    }

    // Attempts 2 & 3: gemini-helium -> gemini-3.5-flash-lite via JSON response_format
    for (const fallbackModel of ['gemini-helium', 'gemini-3.5-flash-lite'] as const) {
      if (isModelIn429Cooldown(fallbackModel)) continue;
      try {
        const interaction = await ai.interactions.create({
          model: fallbackModel,
          input: [
            { type: 'audio', data: rawBase64, mime_type: mime },
            { type: 'text', text: plainTranscribePrompt },
          ],
          system_instruction:
            'أنت مدقق ومفرغ صوتي عربي محايد 100%. اكتب ما تسمعه في الصوت بحروف عربية فقط (يُمنع منعاً باتاً استخدام أي حروف إنجليزية أو أجنبية) بصيغة JSON: {"transcript": "..."}. إذا كان الصوت غير واضح أو غير عربي فأرجع {"transcript": ""}.',
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                transcript: { type: 'string' },
              },
              required: ['transcript'],
            },
          },
          store: false,
        });
        const tok = extractUsageTokens(interaction);
        recordAiCall({
          model: fallbackModel,
          feature,
          ok: true,
          statusCode: 200,
          ...tok,
        });
        const rawTranscript = parseTranscriptText(interaction.output_text);
        const checked = sanitizeArabicTranscript(rawTranscript);
        return {
          ok: true,
          transcript: checked.text,
          nonArabicDetected: checked.nonArabicDetected,
          modelUsed: fallbackModel,
          providerUsed: 'gemini',
        };
      } catch (err) {
        const statusCode = extractGeminiHttpStatus(err);
        lastError = err instanceof Error ? err.message : String(err);
        recordAiCall({
          model: fallbackModel,
          feature,
          ok: false,
          statusCode,
          errorMessage: lastError,
        });
      }
    }
  }

  // Attempt 4 (Silent Backup): Groq Whisper large-v3-turbo
  if (hasGroqKey) {
    const groqRes = await transcribeAudioWithGroqWhisper({
      audioBase64: rawBase64,
      mimeType: mime,
      targetWord: params.targetWord,
      feature,
    });
    if (groqRes.ok) {
      const checked = sanitizeArabicTranscript(groqRes.text || '');
      return {
        ok: true,
        transcript: checked.text,
        nonArabicDetected: checked.nonArabicDetected,
        modelUsed: 'groq/whisper-large-v3-turbo',
        providerUsed: 'groq',
      };
    }
    lastError = groqRes.error || lastError;
  }

  return {
    ok: false,
    transcript: '',
    modelUsed: 'none',
    providerUsed: 'none',
    error: lastError || 'تعذر تحليل التسجيل الصوتي حالياً. حاول مرة أخرى بعد قليل.',
  };
}

function normalizeArabicPlain(input: string): string {
  return (input || '')
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[^\u0600-\u06FFa-zA-Z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function levenshtein(a: string, b: string): number {
  if (!a) return b.length;
  if (!b) return a.length;
  const dp: number[][] = Array.from({ length: b.length + 1 }, (_, i) => [i]);
  for (let j = 0; j <= a.length; j++) dp[0][j] = j;
  for (let i = 1; i <= b.length; i++) {
    for (let j = 1; j <= a.length; j++) {
      dp[i][j] =
        b[i - 1] === a[j - 1]
          ? dp[i - 1][j - 1]
          : Math.min(dp[i - 1][j - 1] + 1, dp[i][j - 1] + 1, dp[i - 1][j] + 1);
    }
  }
  return dp[b.length][a.length];
}

export type EvaluationDifficulty = 'easy' | 'medium' | 'hard';

export function evaluateArabicTranscript(
  targetWord: string,
  transcript: string,
  requiredRepetitions = 1,
  difficultyLevel: EvaluationDifficulty = 'medium',
  nonArabicDetected = false
) {
  const normTarget = normalizeArabicPlain(targetWord);
  const normSpoken = normalizeArabicPlain(transcript);

  if (!normSpoken) {
    return {
      score: 0,
      grade: nonArabicDetected ? 'نطق غير عربي أو غير واضح' : 'لم يتم التقاط صوت',
      isMatch: false,
      repetitionsDetected: 0,
      requiredRepetitions,
      feedback: nonArabicDetected
        ? 'لم يُتعرّف على نطق عربي واضح — حاول مرة أخرى بنطق الكلمة العربية بوضوح بالقرب من الميكروفون.'
        : 'لم يُسمع نطق واضح في التسجيل. حاول التحدث بالقرب من الميكروفون.',
      detectedWord: '—',
    };
  }

  const targetTokens = normTarget.split(/\s+/).filter(Boolean);
  const spokenTokens = normSpoken.split(/\s+/).filter(Boolean);

  // Tolerance scales by difficultyLevel matching spoke-2 (easy / medium / hard)
  const tokenTolRatio = difficultyLevel === 'easy' ? 0.38 : difficultyLevel === 'hard' ? 0.12 : 0.25;
  const passThreshold = difficultyLevel === 'easy' ? 55 : difficultyLevel === 'hard' ? 85 : 70;
  const excellentThreshold = difficultyLevel === 'easy' ? 80 : difficultyLevel === 'hard' ? 94 : 88;
  const diffLabel =
    difficultyLevel === 'easy' ? 'سهل' : difficultyLevel === 'hard' ? 'متقدم' : 'متوسط';

  let detectedCount = 0;
  if (targetTokens.length === 1) {
    detectedCount = spokenTokens.filter((t) => {
      if (t === targetTokens[0]) return true;
      if (difficultyLevel === 'easy') {
        const tol = Math.max(1, Math.floor(targetTokens[0].length * 0.35));
        return levenshtein(t, targetTokens[0]) <= tol;
      }
      return false;
    }).length;
  }

  const maxLen = Math.max(normTarget.length, normSpoken.length, 1);
  const dist = levenshtein(normTarget, normSpoken);
  let baseScore = Math.round(Math.max(0, 1 - dist / maxLen) * 100);

  if (targetTokens.length > 0 && spokenTokens.length > 0) {
    let matchedTokens = 0;
    for (const tt of targetTokens) {
      if (
        spokenTokens.some(
          (st) => st === tt || levenshtein(st, tt) <= Math.max(difficultyLevel === 'hard' ? 0 : 1, Math.floor(tt.length * tokenTolRatio))
        )
      ) {
        matchedTokens++;
      }
    }
    const tokenPct = Math.round((matchedTokens / targetTokens.length) * 100);
    baseScore = Math.max(baseScore, tokenPct);
  }
  if (detectedCount > 0) {
    baseScore = Math.max(baseScore, difficultyLevel === 'hard' ? 90 : 94);
  }

  // Strict mode: slight penalty when target has diacritics and spoken differs in tashkeel
  if (difficultyLevel === 'hard') {
    const targetDiacritics = (targetWord.match(/[\u064B-\u0652]/g) || []).join('');
    const spokenDiacritics = (transcript.match(/[\u064B-\u0652]/g) || []).join('');
    if (targetDiacritics.length >= 2 && spokenDiacritics.length > 0 && targetDiacritics !== spokenDiacritics) {
      const dDist = levenshtein(targetDiacritics, spokenDiacritics);
      const penalty = Math.min(12, dDist * 3);
      baseScore = Math.max(0, baseScore - penalty);
    }
  }

  let finalScore = baseScore;
  let isMatch = false;
  let grade = 'غير مطابق';
  let feedback = '';

  if (requiredRepetitions > 1) {
    if (detectedCount >= requiredRepetitions) {
      finalScore = Math.min(100, Math.max(excellentThreshold, baseScore));
      isMatch = true;
      grade = 'ممتاز ومتقن';
      feedback = `أحسنت! كرّرت الكلمة ${detectedCount} من ${requiredRepetitions} مرات بنطق واضح (مستوى: ${diffLabel}).`;
    } else if (detectedCount > 0) {
      finalScore = Math.round(baseScore * (detectedCount / requiredRepetitions));
      isMatch = false;
      grade = 'نقص في التكرار';
      feedback = `نطقك صحيح ولكن كرّرت الكلمة ${detectedCount} مرات فقط من أصل ${requiredRepetitions}.`;
    } else {
      finalScore = Math.min(baseScore, 30);
      isMatch = false;
      grade = 'لم يكتمل التكرار';
      feedback = `المسموع: (${transcript}). المطلوب نطق "${targetWord}" (${requiredRepetitions} مرات).`;
    }
  } else {
    isMatch = finalScore >= passThreshold;
    if (finalScore >= excellentThreshold) {
      grade = 'ممتاز';
      feedback = `نطق ممتاز وواضح جداً! (مستوى التدقيق: ${diffLabel})`;
    } else if (finalScore >= passThreshold) {
      grade = 'جيد جداً';
      feedback = `نطق صحيح وجيد جداً! (مستوى التدقيق: ${diffLabel})`;
    } else if (finalScore >= Math.max(35, passThreshold - 20)) {
      grade = 'قريب — يحتاج إعادة';
      feedback = `سُمع: (${transcript}) — حاول إعادة النطق بوضوح أكثر (مستوى التدقيق: ${diffLabel}).`;
    } else {
      grade = 'غير مطابق';
      feedback = `سُمع: (${transcript}) بينما المطلوب: (${targetWord}).`;
    }
  }

  return {
    score: finalScore,
    grade,
    isMatch,
    repetitionsDetected: detectedCount,
    requiredRepetitions,
    feedback,
    detectedWord: transcript,
  };
}

export async function handleEvaluateAudio(req: ApiRequest, res: ApiResponse): Promise<void> {
  if ((req.method || 'POST').toUpperCase() === 'OPTIONS') {
    res.status(200).end();
    return;
  }
  if ((req.method || 'POST').toUpperCase() !== 'POST') {
    res.status(405).json({ success: false, error: 'Method not allowed' });
    return;
  }

  // Require either logged-in subscriber or admin preview
  const subscriber = verifySubscriberToken(req);
  const isAdmin = verifyAdminToken(req);
  if (!subscriber && !isAdmin) {
    res.status(401).json({
      success: false,
      error: 'يرجى تسجيل دخول المشترك لاستخدام التحقق الصوتي.',
    });
    return;
  }

  const body = await readJsonBody(req);
  const audioBase64 = String(body.audioBase64 || '').trim();
  const audioMimeType = String(body.audioMimeType || 'audio/webm');
  const targetWord = String(body.targetWord || '').trim();
  const repeatCount = Number(body.repeatCount) > 0 ? Math.min(10, Number(body.repeatCount)) : 1;
  const rawDifficulty = String(body.difficultyLevel || 'medium').trim().toLowerCase();
  const difficultyLevel: EvaluationDifficulty =
    rawDifficulty === 'easy' || rawDifficulty === 'hard' ? rawDifficulty : 'medium';
  const feature: AiFeatureCategory =
    body.feature === 'matching' ? 'matching' : 'pronunciation';

  if (!audioBase64) {
    res.status(400).json({ success: false, error: 'بيانات التسجيل الصوتي مفقودة.' });
    return;
  }

  // Rough safety cap (~6MB base64 ≈ 4.5MB audio)
  if (audioBase64.length > 8_000_000) {
    res.status(413).json({ success: false, error: 'حجم التسجيل الصوتي كبير جداً.' });
    return;
  }

  const candidates = Array.isArray(body.candidates)
    ? body.candidates.map((c) => String(c || '').trim()).filter(Boolean)
    : [];

  const asr = await transcribeAudioWithCascade({
    audioBase64,
    mimeType: audioMimeType,
    targetWord: targetWord || (candidates.length > 0 ? candidates.slice(0, 6).join('، ') : undefined),
    feature,
  });

  await flushAiUsageBestEffort();

  if (!asr.ok) {
    res.status(502).json({
      success: false,
      error: asr.error || 'تعذر التحقق الصوتي حالياً.',
    });
    return;
  }

  // Matching mode (no single targetWord, just return transcript + candidate best match)
  if (!targetWord) {
    res.status(200).json({
      success: true,
      transcript: asr.transcript,
      modelUsed: asr.modelUsed,
      providerUsed: asr.providerUsed,
    });
    return;
  }

  const evaluation = evaluateArabicTranscript(
    targetWord,
    asr.transcript,
    repeatCount,
    difficultyLevel,
    Boolean(asr.nonArabicDetected)
  );
  res.status(200).json({
    success: true,
    transcript: asr.transcript,
    nonArabicDetected: Boolean(asr.nonArabicDetected),
    modelUsed: asr.modelUsed,
    providerUsed: asr.providerUsed,
    evaluation,
  });
}

export async function handleAiStatus(req: ApiRequest, res: ApiResponse): Promise<void> {
  if (!verifyAdminToken(req)) {
    res.status(401).json({ success: false, reauthRequired: true, error: 'يتطلب صلاحية المشرف.' });
    return;
  }
  const hasGemini = Boolean(process.env.GEMINI_API_KEY?.trim());
  const groqKey = String(process.env.GROQ_API_KEY || '').trim();

  let geminiStatus: 'active' | 'error' | 'unconfigured' = hasGemini ? 'error' : 'unconfigured';
  let geminiMessage = hasGemini ? '' : 'مفتاح GEMINI_API_KEY غير مضبوط في إعدادات الخادم.';

  if (hasGemini) {
    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-3.5-flash-lite',
        input: 'قل كلمة واحدة: متصل',
        store: false,
      });
      const tok = extractUsageTokens(interaction);
      recordAiCall({
        model: 'gemini-3.5-flash-lite',
        feature: 'other',
        ok: true,
        statusCode: 200,
        ...tok,
      });
      geminiStatus = 'active';
      geminiMessage = interaction.output_text?.trim() || 'متصل وجاهز';
    } catch (err) {
      const statusCode = extractGeminiHttpStatus(err);
      geminiMessage = err instanceof Error ? err.message : 'تعذر الاتصال بـ Gemini';
      recordAiCall({
        model: 'gemini-3.5-flash-lite',
        feature: 'other',
        ok: false,
        statusCode,
        errorMessage: geminiMessage,
      });
    }
  }

  let groqStatus: 'active' | 'error' | 'unconfigured' = groqKey ? 'error' : 'unconfigured';
  let groqError = '';
  if (groqKey) {
    try {
      const gResp = await fetch('https://api.groq.com/openai/v1/models', {
        method: 'GET',
        headers: { Authorization: `Bearer ${groqKey}` },
      });
      if (gResp.ok) {
        groqStatus = 'active';
      } else {
        const gData = (await gResp.json().catch(() => null)) as { error?: { message?: string } } | null;
        groqStatus = 'error';
        groqError = gData?.error?.message || `HTTP ${gResp.status}`;
      }
    } catch (err) {
      groqStatus = 'error';
      groqError = err instanceof Error ? err.message : 'تعذر الوصول إلى Groq';
    }
  }

  await flushAiUsageBestEffort();

  res.status(200).json({
    success: true,
    geminiConfigured: hasGemini,
    geminiStatus,
    geminiMessage,
    groqConfigured: Boolean(groqKey),
    groqStatus,
    groqError: groqError || undefined,
    groqModel: 'whisper-large-v3-turbo',
  });
}

export async function handleAiUsage(req: ApiRequest, res: ApiResponse): Promise<void> {
  if (!verifyAdminToken(req)) {
    res.status(401).json({ success: false, reauthRequired: true, error: 'يتطلب صلاحية المشرف.' });
    return;
  }

  const method = (req.method || 'GET').toUpperCase();
  if (method === 'GET') {
    const refresh = String(req.query?.refresh || '') === '1';
    const state = getState();
    if (refresh || !state.hydrated) {
      await fetchAiUsageFromSettingsSheet();
    }
    res.status(200).json({ success: true, ...buildAiUsageReport() });
    return;
  }

  if (method === 'POST') {
    const body = await readJsonBody(req);
    const state = getState();
    const todayKey = getGeminiPacificDateKey();

    if (body.planTier === 'paid' || body.planTier === 'free') {
      const tier = body.planTier;
      state.config = {
        planTier: tier,
        dailyLimits: {
          ...(tier === 'paid' ? DEFAULT_PAID_MODEL_LIMITS : DEFAULT_FREE_MODEL_LIMITS),
        },
        updatedAt: Date.now(),
      };
    }

    if (body.dailyLimits && typeof body.dailyLimits === 'object') {
      const nextLimits: Record<string, number> = { ...state.config.dailyLimits };
      for (const [k, v] of Object.entries(body.dailyLimits as Record<string, unknown>)) {
        const num = Number(v);
        if (Number.isFinite(num) && num >= 1) nextLimits[k] = Math.round(num);
      }
      state.config = { ...state.config, dailyLimits: nextLimits, updatedAt: Date.now() };
    }

    if (body.resetToday === true) {
      state.daily = createEmptyDaily(todayKey);
      state.pendingDelta = createEmptyDaily(todayKey);
    }

    if (body.syncAction === 'pull') {
      await fetchAiUsageFromSettingsSheet();
    } else {
      await pushAiUsageToSettingsSheet();
    }

    res.status(200).json({ success: true, ...buildAiUsageReport() });
    return;
  }

  res.status(405).json({ success: false, error: 'Method not allowed' });
}
