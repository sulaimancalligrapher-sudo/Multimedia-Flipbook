import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { Readable } from 'stream';

export interface ApiRequest {
  method?: string;
  url?: string;
  query?: Record<string, string | string[] | undefined>;
  headers: Record<string, string | string[] | undefined>;
  body?: unknown;
  on?: (event: string, listener: (chunk: Buffer) => void) => void;
}

export interface ApiResponse {
  headersSent: boolean;
  status: (code: number) => ApiResponse;
  setHeader: (name: string, value: string) => void;
  json: (data: unknown) => void;
  send: (body: unknown) => void;
  end: () => void;
}

const EPHEMERAL_SESSION_KEY = crypto.randomBytes(32).toString('hex');
const CLAIM_STORE_FILE = path.resolve(process.cwd(), '.data', 'admin-claim.json');
const SESSION_KEY_FILE = path.resolve(process.cwd(), '.data', 'session.key');
let inMemoryClaimHash: string | null = null;
let cachedSessionSecret: string | null = null;

// Built-in default Google Apps Script URL (overridden whenever SHEETS_WEBAPP_URL env var is set)
export const DEFAULT_SHEETS_WEBAPP_URL =
  'https://script.google.com/macros/s/AKfycbyQT_JqYSoUv5BavT8S7mGyb9LmmA1u32vlSpWIcyCVkP8yV4QQUanD0_7ujajF-ria/exec';

// Built-in spoke-2 defaults (overridden by SPOKE_APP_URL / SPOKE_SHEETS_URL env vars or Settings sheet)
export const DEFAULT_SPOKE_APP_URL = 'https://spoke-2.vercel.app';
export const DEFAULT_SPOKE_SHEETS_URL =
  'https://script.google.com/macros/s/AKfycbzS7IXh84e698DFqmR9-CvBifwivrXxqNgyh7J3UE1W52M6yh-IEp3WsClNsxqE8x5tmg/exec';

function getSessionSecret(): string {
  const envSession = process.env.SESSION_SECRET?.trim();
  if (envSession) return envSession;

  const envPass = process.env.ADMIN_PASSCODE?.trim();
  if (envPass) {
    return crypto.createHmac('sha256', envPass).update('flipbook-session-v1').digest('hex');
  }

  if (cachedSessionSecret) return cachedSessionSecret;

  try {
    if (fs.existsSync(SESSION_KEY_FILE)) {
      const existing = fs.readFileSync(SESSION_KEY_FILE, 'utf8').trim();
      if (existing.length >= 32) {
        cachedSessionSecret = existing;
        return cachedSessionSecret;
      }
    }
    const dir = path.dirname(SESSION_KEY_FILE);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const generated = crypto.randomBytes(32).toString('hex');
    fs.writeFileSync(SESSION_KEY_FILE, generated, 'utf8');
    cachedSessionSecret = generated;
    return cachedSessionSecret;
  } catch {
    cachedSessionSecret = EPHEMERAL_SESSION_KEY;
    return cachedSessionSecret;
  }
}

function readClaimedHash(): string | null {
  if (inMemoryClaimHash) return inMemoryClaimHash;
  try {
    if (fs.existsSync(CLAIM_STORE_FILE)) {
      const raw = fs.readFileSync(CLAIM_STORE_FILE, 'utf8');
      const parsed = JSON.parse(raw) as { hash?: string };
      if (parsed.hash && parsed.hash.includes(':')) {
        inMemoryClaimHash = parsed.hash;
        return inMemoryClaimHash;
      }
    }
  } catch {
    // Read-only filesystems (e.g. Vercel serverless) fall back to memory/env
  }
  return null;
}

function writeClaimedHash(hash: string): void {
  inMemoryClaimHash = hash;
  try {
    const dir = path.dirname(CLAIM_STORE_FILE);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(CLAIM_STORE_FILE, JSON.stringify({ hash }), 'utf8');
  } catch {
    // Ignore on read-only serverless filesystem
  }
}

function hashPasscode(passcode: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(passcode, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyScryptHash(passcode: string, stored: string): boolean {
  const [salt, expectedHex] = stored.split(':');
  if (!salt || !expectedHex) return false;
  const actualBuf = crypto.scryptSync(passcode, salt, 64);
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  if (actualBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

function constantTimeStringEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function getAdminAuthStatus(): {
  configuredViaEnv: boolean;
  needsSetup: boolean;
  sheetsConfiguredViaEnv: boolean;
  sheetsConfigured: boolean;
  serverlessUnconfiguredAuth: boolean;
} {
  const envPass = process.env.ADMIN_PASSCODE?.trim();
  const claimed = readClaimedHash();
  const envSheets = process.env.SHEETS_WEBAPP_URL?.trim();
  const isVercel = process.env.VERCEL === '1' || Boolean(process.env.VERCEL_URL);
  return {
    configuredViaEnv: Boolean(envPass),
    needsSetup: !envPass && !claimed,
    sheetsConfiguredViaEnv: Boolean(envSheets),
    sheetsConfigured: Boolean(envSheets || DEFAULT_SHEETS_WEBAPP_URL),
    serverlessUnconfiguredAuth: isVercel && !envPass,
  };
}

export function signAdminToken(): string {
  const payload = Buffer.from(
    JSON.stringify({
      role: 'admin',
      exp: Date.now() + 1000 * 60 * 60 * 12,
    }),
    'utf8'
  ).toString('base64url');

  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(payload)
    .digest('base64url');

  return `${payload}.${sig}`;
}

export function verifyAdminToken(req: ApiRequest): boolean {
  const authHeader = String(req.headers.authorization || req.headers.Authorization || '').trim();
  if (!authHeader.startsWith('Bearer ')) return false;
  const token = authHeader.slice(7).trim();
  const parts = token.split('.');
  if (parts.length !== 2) return false;

  const [payload, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(payload)
    .digest('base64url');

  if (!constantTimeStringEqual(sig, expectedSig)) return false;

  try {
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      role?: string;
      exp?: number;
    };
    return decoded.role === 'admin' && typeof decoded.exp === 'number' && decoded.exp > Date.now();
  } catch {
    return false;
  }
}

export async function readJsonBody(req: ApiRequest): Promise<Record<string, unknown>> {
  if (req.body && typeof req.body === 'object') {
    return req.body as Record<string, unknown>;
  }
  if (typeof req.body === 'string') {
    try {
      return JSON.parse(req.body) as Record<string, unknown>;
    } catch {
      return {};
    }
  }
  if (!req.on) return {};

  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    req.on?.('data', (chunk) => chunks.push(chunk));
    req.on?.('end', () => {
      try {
        const text = Buffer.concat(chunks).toString('utf8');
        resolve(text ? (JSON.parse(text) as Record<string, unknown>) : {});
      } catch {
        resolve({});
      }
    });
  });
}

function getQueryParam(req: ApiRequest, key: string): string {
  const direct = req.query?.[key];
  if (typeof direct === 'string') return direct.trim();
  if (Array.isArray(direct) && direct[0]) return String(direct[0]).trim();

  if (req.url && req.url.includes('?')) {
    try {
      const parsed = new URL(req.url, 'http://localhost');
      return (parsed.searchParams.get(key) || '').trim();
    } catch {
      return '';
    }
  }
  return '';
}

export async function handleAdminRequest(req: ApiRequest, res: ApiResponse): Promise<void> {
  const method = (req.method || 'GET').toUpperCase();

  if (method === 'GET') {
    const status = getAdminAuthStatus();
    const isAuthenticated = verifyAdminToken(req);
    res.status(200).json({ ...status, isAuthenticated });
    return;
  }

  if (method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  const body = await readJsonBody(req);
  const action = String(body.action || '').trim();
  const passcode = String(body.passcode || '').trim();

  if (action === 'claim') {
    const status = getAdminAuthStatus();
    if (!status.needsSetup) {
      res.status(409).json({ error: 'تم إعداد كلمة مرور المشرف مسبقاً' });
      return;
    }
    if (passcode.length < 4) {
      res.status(400).json({ error: 'يجب أن تتكون كلمة المرور من ٤ أحرف أو أرقام على الأقل' });
      return;
    }
    writeClaimedHash(hashPasscode(passcode));
    res.status(200).json({ success: true, token: signAdminToken() });
    return;
  }

  if (action === 'login') {
    const envPass = process.env.ADMIN_PASSCODE?.trim();
    if (envPass) {
      if (!constantTimeStringEqual(passcode, envPass)) {
        res.status(401).json({ error: 'كلمة المرور غير صحيحة' });
        return;
      }
      res.status(200).json({ success: true, token: signAdminToken() });
      return;
    }

    const claimed = readClaimedHash();
    if (!claimed) {
      res.status(400).json({ error: 'يرجى إعداد كلمة المرور أولاً' });
      return;
    }
    if (!verifyScryptHash(passcode, claimed)) {
      res.status(401).json({ error: 'كلمة المرور غير صحيحة' });
      return;
    }
    res.status(200).json({ success: true, token: signAdminToken() });
    return;
  }

  res.status(400).json({ error: 'Unsupported action' });
}

function isDisallowedHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host === '[::1]' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.startsWith('10.') ||
    host.startsWith('192.168.') ||
    host.startsWith('169.254.')
  ) {
    return true;
  }
  const match172 = host.match(/^172\.(\d+)\./);
  if (match172) {
    const second = Number(match172[1]);
    if (second >= 16 && second <= 31) return true;
  }
  return false;
}

function extractDriveId(input: string): string | null {
  const trimmed = input.trim();
  const m1 = trimmed.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
  if (m1?.[1]) return m1[1];
  const m2 = trimmed.match(/[?&]id=([a-zA-Z0-9_-]+)/);
  if (m2?.[1]) return m2[1];
  if (/^[a-zA-Z0-9_-]{18,}$/.test(trimmed)) return trimmed;
  return null;
}

function buildTargetUrl(
  rawUrl: string,
  rawId: string,
  kind: 'pdf' | 'image' | 'audio' | 'model3d'
): string | null {
  const driveId = rawId ? extractDriveId(rawId) : extractDriveId(rawUrl);
  if (driveId) {
    if (kind === 'image') {
      return `https://drive.google.com/thumbnail?id=${encodeURIComponent(driveId)}&sz=w1600`;
    }
    return `https://drive.google.com/uc?export=download&id=${encodeURIComponent(driveId)}`;
  }

  if (!rawUrl) return null;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    if (isDisallowedHost(parsed.hostname)) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

async function pipeUpstream(
  targetUrl: string,
  req: ApiRequest,
  res: ApiResponse,
  fallbackContentType: string
): Promise<void> {
  const upstreamHeaders: Record<string, string> = {
    'User-Agent':
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
    Accept: '*/*',
  };

  const rawRange = String(req.headers.range || req.headers.Range || '').trim();
  if (rawRange && /^bytes=\d*-\d*(,\s*\d*-\d*)*$/.test(rawRange)) {
    upstreamHeaders.Range = rawRange;
  }

  const upstream = await fetch(targetUrl, {
    headers: upstreamHeaders,
    redirect: 'follow',
  });

  if (!upstream.ok && upstream.status !== 206) {
    res.status(upstream.status).json({ error: `Upstream returned ${upstream.status}` });
    return;
  }

  const contentType = upstream.headers.get('content-type') || fallbackContentType;
  if (contentType.includes('text/html') && fallbackContentType === 'application/pdf') {
    res.status(403).json({
      error:
        'أرجع Google Drive صفحة HTML بدلاً من PDF. تأكد أن الملف مشارك بوضع "أي شخص لديه الرابط" وأقل من حد فحص الفيروسات، أو استخدم رابطاً مباشراً.',
    });
    return;
  }

  res.status(upstream.status);
  res.setHeader('Content-Type', contentType);
  res.setHeader('Cache-Control', 'public, max-age=3600');

  const contentLength = upstream.headers.get('content-length');
  if (contentLength) res.setHeader('Content-Length', contentLength);
  const contentRange = upstream.headers.get('content-range');
  if (contentRange) res.setHeader('Content-Range', contentRange);
  const acceptRanges = upstream.headers.get('accept-ranges');
  if (acceptRanges) res.setHeader('Accept-Ranges', acceptRanges);

  if (!upstream.body) {
    res.end();
    return;
  }

  // Buffer images/small streams or pipe Node stream cleanly across Node & Vercel runtimes
  const nodeStream = Readable.fromWeb(upstream.body as Parameters<typeof Readable.fromWeb>[0]);
  await new Promise<void>((resolve) => {
    nodeStream.on('data', (chunk: Buffer) => {
      // Express / Node ServerResponse both have .write via send/end, fallback to arrayBuffer if needed
      const rawRes = res as unknown as { write?: (c: Buffer) => boolean };
      if (typeof rawRes.write === 'function') {
        rawRes.write(chunk);
      }
    });
    nodeStream.on('end', () => {
      res.end();
      resolve();
    });
    nodeStream.on('error', () => {
      if (!res.headersSent) res.status(502).end();
      else res.end();
      resolve();
    });
  });
}

export async function handleProxyPdf(req: ApiRequest, res: ApiResponse): Promise<void> {
  try {
    const rawUrl = getQueryParam(req, 'url');
    const rawId = getQueryParam(req, 'id');
    const targetUrl = buildTargetUrl(rawUrl, rawId, 'pdf');
    if (!targetUrl) {
      res.status(400).json({ error: 'رابط PDF أو معرّف Google Drive غير صالح' });
      return;
    }
    await pipeUpstream(targetUrl, req, res, 'application/pdf');
  } catch (err) {
    const message = err instanceof Error ? err.message : 'تعذر جلب ملف PDF';
    if (!res.headersSent) res.status(502).json({ error: message });
  }
}

export async function handleProxyMedia(req: ApiRequest, res: ApiResponse): Promise<void> {
  try {
    const rawUrl = getQueryParam(req, 'url');
    const rawId = getQueryParam(req, 'id');
    const rawType = getQueryParam(req, 'type');
    const kind: 'image' | 'audio' | 'model3d' =
      rawType === 'audio' ? 'audio' : rawType === 'model3d' ? 'model3d' : 'image';
    const targetUrl = buildTargetUrl(rawUrl, rawId, kind);
    if (!targetUrl) {
      res.status(400).json({ error: 'رابط الوسائط أو معرّف Google Drive غير صالح' });
      return;
    }
    const fallbackMime =
      kind === 'audio'
        ? 'audio/mpeg'
        : kind === 'model3d'
          ? 'model/gltf-binary'
          : 'image/jpeg';
    await pipeUpstream(targetUrl, req, res, fallbackMime);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'تعذر جلب ملف الوسائط';
    if (!res.headersSent) res.status(502).json({ error: message });
  }
}

export async function handleCheckMedia(req: ApiRequest, res: ApiResponse): Promise<void> {
  if (!verifyAdminToken(req)) {
    res.status(401).json({
      ok: false,
      reauthRequired: true,
      error: 'انتهت جلسة المشرف. يرجى تسجيل الدخول مرة أخرى.',
    });
    return;
  }

  try {
    const body = (req.method || 'GET').toUpperCase() === 'POST' ? await readJsonBody(req) : {};
    const rawUrl = String(body.url || getQueryParam(req, 'url') || '').trim();
    const rawKind = String(body.kind || getQueryParam(req, 'kind') || 'pdf').trim();
    const kind: 'pdf' | 'image' | 'audio' | 'model3d' =
      rawKind === 'image'
        ? 'image'
        : rawKind === 'audio'
          ? 'audio'
          : rawKind === 'model3d'
            ? 'model3d'
            : 'pdf';

    if (kind === 'model3d' && /sketchfab\.com\//i.test(rawUrl)) {
      const sfOk = /sketchfab\.com\/(?:3d-models\/(?:[^/?#]+-)?|models\/)([a-f0-9]{16,})/i.test(rawUrl);
      res.status(200).json({
        ok: sfOk,
        message: sfOk ? 'رابط Sketchfab صالح وجاهز للعرض ثلاثي الأبعاد.' : 'رابط Sketchfab غير مكتمل.',
        error: sfOk ? undefined : 'تأكد من نسخ رابط النموذج كاملاً من Sketchfab.',
      });
      return;
    }

    const targetUrl = buildTargetUrl(rawUrl, '', kind);
    if (!targetUrl) {
      res.status(400).json({ ok: false, error: 'الرابط غير صالح أو غير مسموح به' });
      return;
    }

    const upstream = await fetch(targetUrl, {
      method: 'GET',
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        Accept: '*/*',
        Range: 'bytes=0-2048',
      },
      redirect: 'follow',
    });

    if (!upstream.ok && upstream.status !== 206) {
      res.status(200).json({
        ok: false,
        error:
          upstream.status === 403 || upstream.status === 401
            ? 'الملف خاص (مقيّد). اجعل المشاركة في Google Drive على "أي شخص لديه الرابط".'
            : `تعذر الوصول للملف (رمز الحالة ${upstream.status}).`,
      });
      return;
    }

    const contentType = (upstream.headers.get('content-type') || '').toLowerCase();
    const chunkBuf = Buffer.from(await upstream.arrayBuffer());
    const prefix = chunkBuf.subarray(0, 64).toString('utf8');

    if (contentType.includes('text/html') || prefix.trimStart().startsWith('<!DOCTYPE') || prefix.trimStart().startsWith('<html')) {
      res.status(200).json({
        ok: false,
        error:
          'أرجع الرابط صفحة ويب بدلاً من الملف نفسه. تأكد أن مشاركة Drive مضبوطة على "أي شخص لديه الرابط (Viewer)".',
      });
      return;
    }

    if (kind === 'pdf' && !contentType.includes('pdf') && !prefix.includes('%PDF-')) {
      res.status(200).json({
        ok: false,
        error: `الملف المسترجع ليس بصيغة PDF (${contentType || 'نوع غير معروف'}).`,
      });
      return;
    }

    if (kind === 'image' && contentType && !contentType.startsWith('image/')) {
      res.status(200).json({
        ok: false,
        error: `الرابط لا يعرض صورة صالحة (${contentType}).`,
      });
      return;
    }

    if (
      kind === 'audio' &&
      contentType &&
      !contentType.startsWith('audio/') &&
      !contentType.includes('ogg') &&
      !contentType.includes('mp4') &&
      !contentType.includes('octet-stream')
    ) {
      res.status(200).json({
        ok: false,
        error: `الرابط لا يعرض ملفاً صوتياً صالحاً (${contentType}).`,
      });
      return;
    }

    res.status(200).json({
      ok: true,
      contentType,
      message: 'الرابط صالح ومشارك للجميع بنجاح.',
    });
  } catch (err) {
    res.status(200).json({
      ok: false,
      error: err instanceof Error ? err.message : 'تعذر فحص الرابط',
    });
  }
}

function validateAppsScriptUrl(rawUrl: string): string | null {
  if (!rawUrl) return null;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:') return null;
    const host = parsed.hostname.toLowerCase();
    if (host !== 'script.google.com' && host !== 'script.googleusercontent.com') {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

const ALLOWED_UPLOAD_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/ogg',
  'audio/mp4',
  'audio/aac',
  'audio/webm',
  'model/gltf-binary',
  'model/gltf+json',
]);

export async function handleGoogleSheets(req: ApiRequest, res: ApiResponse): Promise<void> {
  const method = (req.method || 'GET').toUpperCase();
  const envUrl = process.env.SHEETS_WEBAPP_URL?.trim() || DEFAULT_SHEETS_WEBAPP_URL;

  if (method === 'GET') {
    const action = getQueryParam(req, 'action') || 'getBooks';
    const bookId = getQueryParam(req, 'bookId');
    const overrideUrl = getQueryParam(req, 'scriptUrl');

    // Only require admin verification when overriding with a different script URL
    const isAdmin = verifyAdminToken(req);
    const normalizedOverride = overrideUrl ? validateAppsScriptUrl(overrideUrl) : null;
    const normalizedEnv = validateAppsScriptUrl(envUrl);
    const isDifferentOverride =
      Boolean(overrideUrl) && (!normalizedOverride || normalizedOverride !== normalizedEnv);

    if (isDifferentOverride && !isAdmin) {
      res.status(401).json({
        success: false,
        reauthRequired: true,
        error: 'انتهت جلسة المشرف. أعد تسجيل الدخول في لوحة المشرف ثم أعد المحاولة.',
      });
      return;
    }
    const chosenRaw = isAdmin && overrideUrl ? overrideUrl : envUrl;
    const scriptUrl = validateAppsScriptUrl(chosenRaw);

    if (!scriptUrl) {
      res.status(200).json({
        success: false,
        configured: false,
        error: 'لم يتم ضبط رابط Google Apps Script بعد.',
      });
      return;
    }

    try {
      const target = new URL(scriptUrl);
      target.searchParams.set('action', action);
      if (bookId) target.searchParams.set('bookId', bookId);

      const upstream = await fetch(target.toString(), {
        method: 'GET',
        headers: { Accept: 'application/json, text/plain, */*' },
        redirect: 'follow',
      });
      const text = await upstream.text();
      if (text.includes('ServiceLogin') || text.includes('accounts.google.com')) {
        res.status(403).json({
          success: false,
          error:
            'رابط Apps Script يطلب تسجيل الدخول. تأكد عند النشر (Deploy) من اختيار: Who has access = Anyone.',
        });
        return;
      }
      const parsed = JSON.parse(text) as Record<string, unknown>;
      res.status(200).json({ configured: true, ...parsed });
    } catch (err) {
      res.status(502).json({
        success: false,
        error: err instanceof Error ? err.message : 'فشل الاتصال بـ Google Sheets',
      });
    }
    return;
  }

  if (method === 'POST') {
    if (!verifyAdminToken(req)) {
      res.status(401).json({
        success: false,
        reauthRequired: true,
        error: 'انتهت جلسة المشرف. يرجى تسجيل الدخول مرة أخرى.',
      });
      return;
    }

    const body = await readJsonBody(req);
    const overrideUrl = typeof body.scriptUrl === 'string' ? body.scriptUrl.trim() : '';
    const scriptUrl = validateAppsScriptUrl(overrideUrl || envUrl);
    if (!scriptUrl) {
      res.status(400).json({
        success: false,
        error: 'رابط Google Apps Script غير صالح (يجب أن يبدأ بـ https://script.google.com/)',
      });
      return;
    }

    if (body.action === 'uploadMedia') {
      const fileName = String(body.fileName || '').toLowerCase().trim();
      const mimeType = String(body.mimeType || '').toLowerCase().trim();
      const base64Data = String(body.base64Data || '').trim();
      const is3dExtension = fileName.endsWith('.glb') || fileName.endsWith('.gltf');
      const isAllowedMime =
        ALLOWED_UPLOAD_MIME_TYPES.has(mimeType) ||
        (is3dExtension && (mimeType === '' || mimeType === 'application/octet-stream' || mimeType === 'application/json'));
      if (!isAllowedMime) {
        res.status(400).json({
          success: false,
          error:
            'نوع الملف غير مدعوم. يُسمح بالصور (JPG/PNG/WebP)، الصوتيات (MP3/WAV/OGG/M4A)، والملفات ثلاثية الأبعاد (GLB/GLTF).',
        });
        return;
      }
      if (!base64Data || base64Data.length > 4_000_000) {
        res.status(400).json({
          success: false,
          error: 'حجم الملف يتجاوز الحد المسموح للرفع المباشر (٢.٨ ميجابايت). ارفعه يدوياً على Drive ثم ألصق رابطه.',
        });
        return;
      }
    }

    const payloadToForward: Record<string, unknown> = {
      ...body,
      secret: process.env.SHEETS_ADMIN_SECRET?.trim() || String(body.secret || ''),
    };
    delete payloadToForward.scriptUrl;

    try {
      const upstream = await fetch(scriptUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payloadToForward),
        redirect: 'follow',
      });
      const text = await upstream.text();
      if (text.includes('ServiceLogin') || text.includes('accounts.google.com')) {
        res.status(403).json({
          success: false,
          error:
            'رابط Apps Script يطلب تسجيل الدخول. تأكد عند النشر من جعل الوصول متاحاً لـ Anyone.',
        });
        return;
      }
      const parsed = JSON.parse(text) as Record<string, unknown>;
      res.status(200).json(parsed);
    } catch (err) {
      res.status(502).json({
        success: false,
        error: err instanceof Error ? err.message : 'فشل حفظ البيانات في Google Sheets',
      });
    }
    return;
  }

  res.status(405).json({ error: 'Method not allowed' });
}

interface SubscriberTokenPayload {
  role: 'subscriber';
  id: string;
  name: string;
  programId: string;
  classroomId: string;
  preferredLang: 'ar' | 'th' | 'en';
  photoUrl: string;
  exp: number;
}

function normalizeDigits(input: string): string {
  return String(input || '')
    .replace(/[\u0660-\u0669]/g, (c) => String(c.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (c) => String(c.charCodeAt(0) - 0x06f0))
    .trim();
}

function normalizeArabicForMatch(input: string): string {
  return String(input || '')
    .replace(/[\u0617-\u061A\u064B-\u0652\u0670]/g, '')
    .toLowerCase()
    .replace(/[إأآا]/g, 'ا')
    .replace(/[ىي]/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/\s+/g, ' ')
    .trim();
}

function validateSafeAppOrigin(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return DEFAULT_SPOKE_APP_URL;
    }
    return parsed.origin;
  } catch {
    return DEFAULT_SPOKE_APP_URL;
  }
}

function signSubscriberToken(profile: Omit<SubscriberTokenPayload, 'role' | 'exp'>): string {
  const payload = Buffer.from(
    JSON.stringify({
      role: 'subscriber',
      ...profile,
      exp: Date.now() + 1000 * 60 * 60 * 24,
    }),
    'utf8'
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

export function verifySubscriberToken(req: ApiRequest): SubscriberTokenPayload | null {
  const authHeader = String(req.headers.authorization || req.headers.Authorization || '').trim();
  if (!authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  const parts = token.split('.');
  if (parts.length !== 2) return null;

  const [payload, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(payload)
    .digest('base64url');

  if (!constantTimeStringEqual(sig, expectedSig)) return null;

  try {
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as Partial<SubscriberTokenPayload>;
    if (
      decoded.role !== 'subscriber' ||
      !decoded.id ||
      !decoded.name ||
      typeof decoded.exp !== 'number' ||
      decoded.exp <= Date.now()
    ) {
      return null;
    }
    return {
      role: 'subscriber',
      id: String(decoded.id),
      name: String(decoded.name),
      programId: String(decoded.programId || ''),
      classroomId: String(decoded.classroomId || ''),
      preferredLang:
        decoded.preferredLang === 'th' || decoded.preferredLang === 'en'
          ? decoded.preferredLang
          : 'ar',
      photoUrl: String(decoded.photoUrl || ''),
      exp: decoded.exp,
    };
  } catch {
    return null;
  }
}

function buildSpokeUrls(spokeAppOrigin: string, subscriber?: { id: string; name: string }) {
  const origin = validateSafeAppOrigin(spokeAppOrigin);
  const spokeLoginUrl = `${origin}/?share=access&openExternalBrowser=1`;
  const spokeReturnUrl = subscriber
    ? `${origin}/?student_id=${encodeURIComponent(subscriber.id)}&student_name=${encodeURIComponent(subscriber.name)}`
    : origin;
  return { spokeAppUrl: origin, spokeLoginUrl, spokeReturnUrl };
}

async function fetchFlipbookDataServerSide(): Promise<{
  books: Array<Record<string, unknown>>;
  settings: Record<string, unknown>;
}> {
  const envUrl = process.env.SHEETS_WEBAPP_URL?.trim() || DEFAULT_SHEETS_WEBAPP_URL;
  const scriptUrl = validateAppsScriptUrl(envUrl);
  if (!scriptUrl) return { books: [], settings: {} };

  const target = new URL(scriptUrl);
  target.searchParams.set('action', 'getBooks');
  const upstream = await fetch(target.toString(), {
    method: 'GET',
    headers: { Accept: 'application/json, text/plain, */*' },
    redirect: 'follow',
  });
  const text = await upstream.text();
  if (text.includes('ServiceLogin') || text.includes('accounts.google.com')) {
    return { books: [], settings: {} };
  }
  const parsed = JSON.parse(text) as {
    books?: Array<Record<string, unknown>>;
    settings?: Record<string, unknown>;
  };
  return {
    books: Array.isArray(parsed.books) ? parsed.books : [],
    settings: parsed.settings && typeof parsed.settings === 'object' ? parsed.settings : {},
  };
}

function resolveSpokeEndpoints(settings: Record<string, unknown>): {
  spokeAppUrl: string;
  spokeSheetsUrl: string | null;
} {
  const rawApp =
    process.env.SPOKE_APP_URL?.trim() ||
    String(settings.spokeAppUrl || '').trim() ||
    DEFAULT_SPOKE_APP_URL;
  const rawSheets =
    process.env.SPOKE_SHEETS_URL?.trim() ||
    String(settings.spokeSheetsUrl || '').trim() ||
    DEFAULT_SPOKE_SHEETS_URL;
  return {
    spokeAppUrl: validateSafeAppOrigin(rawApp),
    spokeSheetsUrl: validateAppsScriptUrl(rawSheets),
  };
}

function isDisabledStatus(rawStatus: string): boolean {
  const s = rawStatus.trim().toLowerCase();
  if (!s) return false;
  return (
    s.includes('معطل') ||
    s.includes('معطّل') ||
    s.includes('موقوف') ||
    s.includes('منتهي') ||
    s.includes('محظور') ||
    s === 'لا' ||
    s === 'disabled' ||
    s === 'inactive' ||
    s === 'blocked' ||
    s === 'suspended'
  );
}

type SpokeLessonType =
  | 'pronunciation'
  | 'matching'
  | 'dictation'
  | 'writing'
  | 'catch'
  | 'video';

interface SpokeProgramLessonServer {
  key: string;
  exerciseType: SpokeLessonType;
  topicName: string;
  lessonId?: string;
  groupId: string;
  groupName: string;
}

interface SpokeProgramServer {
  id: string;
  name: string;
  lessons: SpokeProgramLessonServer[];
}

const ALLOWED_SPOKE_LESSON_TYPES = new Set<SpokeLessonType>([
  'pronunciation',
  'matching',
  'dictation',
  'writing',
  'catch',
  'video',
]);

async function fetchSpokeProgramsServerSide(
  spokeSheetsUrl: string | null
): Promise<SpokeProgramServer[]> {
  if (!spokeSheetsUrl) return [];
  try {
    const target = new URL(spokeSheetsUrl);
    target.searchParams.set('action', 'get_course_schedule');
    target.searchParams.set('t', String(Date.now()));
    const upstream = await fetch(target.toString(), {
      method: 'GET',
      headers: { Accept: 'application/json, text/plain, */*' },
      redirect: 'follow',
    });
    const text = await upstream.text();
    const parsed = JSON.parse(text) as {
      schedule?: {
        programs?: Array<{ id?: string; name?: string }>;
        groups?: Array<{
          id?: string;
          name?: string;
          programId?: string;
          lessons?: Array<{
            key?: string;
            exerciseType?: string;
            topicName?: string;
            lessonId?: string;
          }>;
        }>;
      };
      programs?: Array<{ id?: string; name?: string }>;
      groups?: Array<{
        id?: string;
        name?: string;
        programId?: string;
        lessons?: Array<{
          key?: string;
          exerciseType?: string;
          topicName?: string;
          lessonId?: string;
        }>;
      }>;
    };
    const rawPrograms = parsed.schedule?.programs || parsed.programs || [];
    const rawGroups = parsed.schedule?.groups || parsed.groups || [];

    const programs: SpokeProgramServer[] = rawPrograms
      .map((p) => ({
        id: String(p.id || '').trim(),
        name: String(p.name || p.id || '').trim(),
        lessons: [] as SpokeProgramLessonServer[],
      }))
      .filter((p) => p.id);

    for (const group of rawGroups) {
      const groupProgNorm = normalizeArabicForMatch(String(group.programId || ''));
      if (!groupProgNorm) continue;
      const matchedProgram = programs.find(
        (p) =>
          normalizeArabicForMatch(p.id) === groupProgNorm ||
          normalizeArabicForMatch(p.name) === groupProgNorm
      );
      if (!matchedProgram) continue;

      const groupId = String(group.id || '').trim();
      const groupName = String(group.name || '').trim();
      const rawLessons = Array.isArray(group.lessons) ? group.lessons : [];

      for (const lesson of rawLessons) {
        const rawType = String(lesson.exerciseType || '').trim().toLowerCase() as SpokeLessonType;
        if (!ALLOWED_SPOKE_LESSON_TYPES.has(rawType)) continue;
        const topicName = String(lesson.topicName || lesson.lessonId || '').trim();
        const lessonId = lesson.lessonId ? String(lesson.lessonId).trim() : undefined;
        const key = String(lesson.key || `${rawType}::${lessonId || topicName}`).trim();
        if (!topicName && !lessonId) continue;
        // Deduplicate identical lessons inside the same program
        if (matchedProgram.lessons.some((existing) => existing.key === key)) continue;
        matchedProgram.lessons.push({
          key,
          exerciseType: rawType,
          topicName: topicName || lessonId || key,
          ...(lessonId ? { lessonId } : {}),
          groupId,
          groupName,
        });
      }
    }

    return programs;
  } catch {
    return [];
  }
}

function buildProgramAliases(
  rawProgramId: string,
  spokePrograms: Array<{ id: string; name: string }>
): Set<string> {
  const aliases = new Set<string>();
  const normRaw = normalizeArabicForMatch(rawProgramId);
  if (normRaw) aliases.add(normRaw);

  for (const prog of spokePrograms) {
    const normId = normalizeArabicForMatch(prog.id);
    const normName = normalizeArabicForMatch(prog.name);
    if (normRaw && (normRaw === normId || normRaw === normName)) {
      if (normId) aliases.add(normId);
      if (normName) aliases.add(normName);
    }
  }
  return aliases;
}

function pickBookForProgram(
  books: Array<Record<string, unknown>>,
  programId: string,
  spokePrograms: Array<{ id: string; name: string }> = []
): Record<string, unknown> | null {
  const aliases = buildProgramAliases(programId, spokePrograms);
  if (aliases.size === 0) return null;
  const matched = books.find((b) => {
    const published = b.published === true || String(b.published).toLowerCase() === 'true';
    const pdfUrl = String(b.pdfUrl || '').trim();
    const bookProg = normalizeArabicForMatch(String(b.programId || ''));
    return published && Boolean(pdfUrl) && Boolean(bookProg) && aliases.has(bookProg);
  });
  return matched || null;
}

export async function handleSubscriberRequest(req: ApiRequest, res: ApiResponse): Promise<void> {
  const method = (req.method || 'GET').toUpperCase();

  if (method === 'GET') {
    const action = getQueryParam(req, 'action');
    let settings: Record<string, unknown> = {};
    let books: Array<Record<string, unknown>> = [];
    try {
      const fb = await fetchFlipbookDataServerSide();
      settings = fb.settings;
      books = fb.books;
    } catch {
      // fall back to env/default URLs
    }
    const { spokeAppUrl, spokeSheetsUrl } = resolveSpokeEndpoints(settings);

    // Admin-only endpoint to list available programs from spoke-2
    if (action === 'programs') {
      if (!verifyAdminToken(req)) {
        res.status(401).json({
          success: false,
          reauthRequired: true,
          error: 'يتطلب صلاحية المشرف لجلب برامج spoke-2.',
        });
        return;
      }
      if (!spokeSheetsUrl) {
        res.status(400).json({ success: false, error: 'رابط Apps Script الخاص بـ spoke-2 غير مضبوط.' });
        return;
      }
      const programs = await fetchSpokeProgramsServerSide(spokeSheetsUrl);
      res.status(200).json({ success: true, programs });
      return;
    }

    const session = verifySubscriberToken(req);
    const urls = buildSpokeUrls(spokeAppUrl, session ? { id: session.id, name: session.name } : undefined);
    if (!session) {
      res.status(200).json({
        authenticated: false,
        ...urls,
        siteTitle: String(settings.siteTitle || ''),
        logoUrl: String(settings.logoUrl || ''),
      });
      return;
    }

    const spokePrograms = await fetchSpokeProgramsServerSide(spokeSheetsUrl);
    const assignedBook = pickBookForProgram(books, session.programId, spokePrograms);
    res.status(200).json({
      authenticated: true,
      subscriber: {
        id: session.id,
        name: session.name,
        programId: session.programId,
        classroomId: session.classroomId,
        preferredLang: session.preferredLang,
        photoUrl: session.photoUrl,
      },
      assignedBook,
      ...urls,
      siteTitle: String(settings.siteTitle || ''),
      logoUrl: String(settings.logoUrl || ''),
    });
    return;
  }

  if (method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  const body = await readJsonBody(req);
  const action = String(body.action || 'login').trim();
  if (action !== 'login') {
    res.status(400).json({ success: false, error: 'Unsupported action' });
    return;
  }

  const studentName = String(body.studentName || '').trim();
  const studentId = normalizeDigits(String(body.studentId || ''));
  if (!studentName || !studentId) {
    res.status(400).json({
      success: false,
      error: 'يرجى إدخال اسم المشترك ورقم ID معاً.',
    });
    return;
  }

  let books: Array<Record<string, unknown>> = [];
  let settings: Record<string, unknown> = {};
  try {
    const fb = await fetchFlipbookDataServerSide();
    books = fb.books;
    settings = fb.settings;
  } catch {
    res.status(502).json({
      success: false,
      error: 'تعذر الوصول إلى بيانات الكتب الحالية. يرجى المحاولة بعد قليل.',
    });
    return;
  }

  const { spokeAppUrl, spokeSheetsUrl } = resolveSpokeEndpoints(settings);
  if (!spokeSheetsUrl) {
    res.status(500).json({
      success: false,
      error: 'لم يتم ضبط رابط التحقق الخاص بـ spoke-2 بعد.',
    });
    return;
  }

  // Server-side read-only lookup on spoke-2 ID registrants (never touches DevicesJSON / MaxDevices)
  try {
    const upstream = await fetch(spokeSheetsUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8',
        Accept: 'application/json, text/plain, */*',
      },
      body: JSON.stringify({ action: 'get_registrants' }),
      redirect: 'follow',
    });
    const text = await upstream.text();
    if (text.includes('ServiceLogin') || text.includes('accounts.google.com')) {
      res.status(502).json({
        success: false,
        error: 'رابط Apps Script الخاص بـ spoke-2 يطلب تسجيل دخول Google.',
      });
      return;
    }

    const parsed = JSON.parse(text) as {
      success?: boolean;
      registrants?: Array<Record<string, unknown>>;
    };
    const registrants = Array.isArray(parsed.registrants) ? parsed.registrants : [];
    const normEnteredName = normalizeArabicForMatch(studentName);

    const matched = registrants.find((r) => {
      const rId = normalizeDigits(String(r.id || ''));
      const rName = normalizeArabicForMatch(String(r.name || ''));
      return Boolean(rId && rName && rId === studentId && rName === normEnteredName);
    });

    if (!matched) {
      res.status(401).json({
        success: false,
        error: 'اسم المشترك أو رقم ID غير مطابق في سجل spoke-2.',
      });
      return;
    }

    const status = String(matched.status || 'مفعّل').trim();
    if (isDisabledStatus(status)) {
      res.status(403).json({
        success: false,
        error: 'حساب هذا المشترك معطّل أو موقوف حالياً في منصة spoke-2.',
      });
      return;
    }

    const rawLang = String(matched.preferredLang || matched.lang || 'ar').trim().toLowerCase();
    const preferredLang: 'ar' | 'th' | 'en' =
      rawLang === 'th' || rawLang === 'en' ? rawLang : 'ar';

    const profile = {
      id: normalizeDigits(String(matched.id || studentId)),
      name: String(matched.name || studentName).trim(),
      programId: String(matched.programId || '').trim(),
      classroomId: String(matched.classroomId || '').trim(),
      preferredLang,
      photoUrl: String(matched.photoUrl || '').trim(),
    };

    const token = signSubscriberToken(profile);
    const spokePrograms = await fetchSpokeProgramsServerSide(spokeSheetsUrl);
    const assignedBook = pickBookForProgram(books, profile.programId, spokePrograms);
    const urls = buildSpokeUrls(spokeAppUrl, { id: profile.id, name: profile.name });

    res.status(200).json({
      success: true,
      token,
      subscriber: profile,
      assignedBook,
      ...urls,
    });
  } catch (err) {
    res.status(502).json({
      success: false,
      error: err instanceof Error ? err.message : 'تعذر التحقق من حساب المشترك حالياً.',
    });
  }
}
