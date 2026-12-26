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
  'https://script.google.com/macros/s/AKfycbw2srGWupaBtWTNTlDo4bUJpFMTQ8xqldpGAkEYuRQzI0y0bhjbhSlFqYfu_NxsM2YM/exec';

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
    if (kind === 'audio') {
      return `https://drive.usercontent.google.com/download?id=${encodeURIComponent(driveId)}&export=download&confirm=t&authuser=0`;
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

export function normalizeDigits(input: string): string {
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


function signSubscriberToken(profile: Omit<SubscriberTokenPayload, 'role' | 'exp'>): string {
  const payload = Buffer.from(
    JSON.stringify({
      role: 'subscriber',
      ...profile,
      exp: Date.now() + 1000 * 60 * 60 * 24 * 30,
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

export const ADMIN_TEST_SUBSCRIBER: SubscriberTokenPayload = {
  role: 'subscriber',
  id: 'ADMIN',
  name: 'الإدارة (اختبار)',
  programId: '',
  classroomId: '',
  preferredLang: 'ar',
  photoUrl: '',
  exp: 0,
};

export function resolveSubscriberOrAdminTest(req: ApiRequest): SubscriberTokenPayload | null {
  const subscriber = verifySubscriberToken(req);
  if (subscriber) return subscriber;
  if (verifyAdminToken(req)) {
    return {
      ...ADMIN_TEST_SUBSCRIBER,
      exp: Date.now() + 1000 * 60 * 60,
    };
  }
  return null;
}

function getOwnSheetsScriptUrl(): string | null {
  const envUrl = process.env.SHEETS_WEBAPP_URL?.trim() || DEFAULT_SHEETS_WEBAPP_URL;
  return validateAppsScriptUrl(envUrl);
}

function getOwnSheetsSecret(): string {
  return process.env.SHEETS_ADMIN_SECRET?.trim() || '';
}

export async function callOwnAppsScriptGet(
  action: string,
  extraParams: Record<string, string> = {}
): Promise<Record<string, unknown>> {
  const scriptUrl = getOwnSheetsScriptUrl();
  if (!scriptUrl) {
    return { success: false, error: 'رابط Google Apps Script غير مضبوط' };
  }
  const target = new URL(scriptUrl);
  target.searchParams.set('action', action);
  for (const [k, v] of Object.entries(extraParams)) {
    target.searchParams.set(k, v);
  }
  const upstream = await fetch(target.toString(), {
    method: 'GET',
    headers: { Accept: 'application/json, text/plain, */*' },
    redirect: 'follow',
  });
  const text = await upstream.text();
  if (text.includes('ServiceLogin') || text.includes('accounts.google.com')) {
    return {
      success: false,
      error: 'رابط Apps Script يطلب تسجيل دخول Google. اجعل الوصول: Anyone.',
    };
  }
  return JSON.parse(text) as Record<string, unknown>;
}

export async function callOwnAppsScriptPost(
  payload: Record<string, unknown>
): Promise<Record<string, unknown>> {
  const scriptUrl = getOwnSheetsScriptUrl();
  if (!scriptUrl) {
    return { success: false, error: 'رابط Google Apps Script غير مضبوط' };
  }
  const upstream = await fetch(scriptUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'text/plain;charset=utf-8',
      Accept: 'application/json, text/plain, */*',
    },
    body: JSON.stringify({
      ...payload,
      secret: getOwnSheetsSecret(),
    }),
    redirect: 'follow',
  });
  const text = await upstream.text();
  if (text.includes('ServiceLogin') || text.includes('accounts.google.com')) {
    return {
      success: false,
      error: 'رابط Apps Script يطلب تسجيل دخول Google. اجعل الوصول: Anyone.',
    };
  }
  return JSON.parse(text) as Record<string, unknown>;
}

async function fetchFlipbookDataServerSide(): Promise<{
  books: Array<Record<string, unknown>>;
  settings: Record<string, unknown>;
}> {
  try {
    const parsed = await callOwnAppsScriptGet('getBooks');
    return {
      books: Array.isArray(parsed.books)
        ? (parsed.books as Array<Record<string, unknown>>)
        : [],
      settings:
        parsed.settings && typeof parsed.settings === 'object'
          ? (parsed.settings as Record<string, unknown>)
          : {},
    };
  } catch {
    return { books: [], settings: {} };
  }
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

function pickBookForProgram(
  books: Array<Record<string, unknown>>,
  _programId: string
): Record<string, unknown> | null {
  // Program-based filtering is intentionally postponed: open the first published book with a valid PDF
  const matched = books.find((b) => {
    const published = b.published === true || String(b.published).toLowerCase() === 'true';
    const pdfUrl = String(b.pdfUrl || '').trim();
    return published && Boolean(pdfUrl);
  });
  return matched || null;
}

function normalizeRegistrantRecord(r: Record<string, unknown>) {
  const rawLang = String(r.preferredLang || r.PreferredLang || 'ar').trim().toLowerCase();
  const preferredLang: 'ar' | 'th' | 'en' =
    rawLang === 'th' || rawLang === 'en' ? rawLang : 'ar';
  return {
    id: String(r.id ?? r.ID ?? '').trim(),
    name: String(r.name ?? r.Name ?? '').trim(),
    status: String(r.status ?? r.Status ?? 'مفعّل').trim() || 'مفعّل',
    maxDevices: Math.max(1, Number(r.maxDevices ?? r.MaxDevices) || 1),
    devicesJson: String(r.devicesJson ?? r.DevicesJSON ?? '[]'),
    requireLocation: (() => {
      const v = r.requireLocation ?? r.RequireLocation;
      if (v === true) return true;
      const s = String(v ?? '').trim().toLowerCase();
      return s === 'true' || s === '1' || s === 'yes' || s === 'إجبار' || s === 'اجبار' || s === 'نعم';
    })(),
    directLoginUrl: String(r.directLoginUrl ?? r.DirectLoginUrl ?? ''),
    qrImage: String(r.qrImage ?? r.QRImage ?? ''),
    programId: String(r.programId ?? r.ProgramId ?? '').trim(),
    telegramDirectUrl: String(r.telegramDirectUrl ?? r.TelegramDirectUrl ?? ''),
    telegramQrImage: String(r.telegramQrImage ?? r.TelegramQRImage ?? ''),
    classroomId: String(r.classroomId ?? r.ClassroomId ?? '').trim(),
    photoUrl: String(r.photoUrl ?? r.PhotoUrl ?? ''),
    handwrittenNameUrl: String(r.handwrittenNameUrl ?? r.HandwrittenNameUrl ?? ''),
    email: String(r.email ?? r.Email ?? ''),
    preferredLang,
  };
}

export async function handleSubscriberRequest(req: ApiRequest, res: ApiResponse): Promise<void> {
  const method = (req.method || 'GET').toUpperCase();

  if (method === 'GET') {
    const action = getQueryParam(req, 'action');
    const { books, settings } = await fetchFlipbookDataServerSide();

    // Admin-only: list all registrants from local ID registrants sheet
    if (action === 'list') {
      if (!verifyAdminToken(req)) {
        res.status(401).json({
          success: false,
          reauthRequired: true,
          error: 'يتطلب صلاحية المشرف لعرض المشتركين.',
        });
        return;
      }
      try {
        const result = await callOwnAppsScriptPost({ action: 'getRegistrants' });
        if (!result.success) {
          res.status(400).json({
            success: false,
            error: String(result.error || 'تعذر قراءة ورقة ID registrants. تأكد من تحديث Apps Script وتشغيل تهيئة الأوراق.'),
          });
          return;
        }
        const rawList = Array.isArray(result.registrants)
          ? (result.registrants as Array<Record<string, unknown>>)
          : [];
        res.status(200).json({
          success: true,
          registrants: rawList.map(normalizeRegistrantRecord),
        });
      } catch (err) {
        res.status(502).json({
          success: false,
          error: err instanceof Error ? err.message : 'تعذر جلب قائمة المشتركين',
        });
      }
      return;
    }

    // Admin-only: distinct programIds used across local books & registrants
    if (action === 'programs') {
      if (!verifyAdminToken(req)) {
        res.status(401).json({
          success: false,
          reauthRequired: true,
          error: 'يتطلب صلاحية المشرف.',
        });
        return;
      }
      const names = new Set<string>();
      const programItems: Array<{ id: string; name: string }> = [];
      const seenIds = new Set<string>();
      try {
        const schedRes = await callOwnAppsScriptGet('getCourseSchedule');
        if (schedRes.success && Array.isArray(schedRes.programs)) {
          for (const p of schedRes.programs as Array<Record<string, unknown>>) {
            const id = String(p.id || '').trim();
            const name = String(p.name || id).trim();
            if (id && !seenIds.has(id)) {
              seenIds.add(id);
              programItems.push({ id, name });
              names.add(name);
            }
          }
        }
      } catch {
        // ignore
      }
      for (const b of books) {
        const p = String(b.programId || '').trim();
        for (const token of p.split(',').map((s) => s.trim()).filter(Boolean)) {
          if (!names.has(token) && !seenIds.has(token)) {
            names.add(token);
            programItems.push({ id: token, name: token });
          }
        }
      }
      try {
        const regRes = await callOwnAppsScriptPost({ action: 'getRegistrants' });
        if (regRes.success && Array.isArray(regRes.registrants)) {
          for (const r of regRes.registrants as Array<Record<string, unknown>>) {
            const p = String(r.programId ?? r.ProgramId ?? '').trim();
            if (p && !names.has(p) && !seenIds.has(p)) {
              names.add(p);
              programItems.push({ id: p, name: p });
            }
          }
        }
      } catch {
        // ignore
      }
      res.status(200).json({
        success: true,
        programs: programItems,
      });
      return;
    }

    // Subscriber session check
    const session = verifySubscriberToken(req);
    if (!session) {
      res.status(200).json({
        authenticated: false,
        siteTitle: String(settings.siteTitle || ''),
        logoUrl: String(settings.logoUrl || ''),
      });
      return;
    }

    const assignedBook = pickBookForProgram(books, session.programId);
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

  // Admin-only: add/update subscriber in ID registrants
  if (action === 'save') {
    if (!verifyAdminToken(req)) {
      res.status(401).json({
        success: false,
        reauthRequired: true,
        error: 'يتطلب صلاحية المشرف لحفظ بيانات المشترك.',
      });
      return;
    }
    const raw = (body.registrant || {}) as Record<string, unknown>;
    const normalized = normalizeRegistrantRecord(raw);
    normalized.id = normalizeDigits(normalized.id);
    if (!normalized.id || !normalized.name) {
      res.status(400).json({
        success: false,
        error: 'يرجى إدخال رقم المشترك (ID) والاسم معاً.',
      });
      return;
    }
    try {
      const originHdr = String(req.headers?.origin || '').trim();
      const appBaseUrl = String(body.appBaseUrl || process.env.APP_URL || originHdr || '').trim();
      const result = await callOwnAppsScriptPost({
        action: 'saveRegistrant',
        registrant: normalized,
        appBaseUrl,
      });
      if (!result.success) {
        res.status(400).json({
          success: false,
          error: String(result.error || 'تعذر حفظ المشترك في الورقة'),
        });
        return;
      }
      const list = Array.isArray(result.registrants)
        ? (result.registrants as Array<Record<string, unknown>>).map(normalizeRegistrantRecord)
        : [];
      res.status(200).json({ success: true, registrants: list });
    } catch (err) {
      res.status(502).json({
        success: false,
        error: err instanceof Error ? err.message : 'تعذر الاتصال بورقة المشتركين',
      });
    }
    return;
  }

  // Admin-only: delete subscriber from ID registrants
  if (action === 'delete') {
    if (!verifyAdminToken(req)) {
      res.status(401).json({
        success: false,
        reauthRequired: true,
        error: 'يتطلب صلاحية المشرف لحذف المشترك.',
      });
      return;
    }
    const id = normalizeDigits(String(body.id || ''));
    if (!id) {
      res.status(400).json({ success: false, error: 'رقم المشترك مطلوب.' });
      return;
    }
    try {
      const result = await callOwnAppsScriptPost({ action: 'deleteRegistrant', id });
      if (!result.success) {
        res.status(400).json({
          success: false,
          error: String(result.error || 'تعذر حذف المشترك من الورقة'),
        });
        return;
      }
      const list = Array.isArray(result.registrants)
        ? (result.registrants as Array<Record<string, unknown>>).map(normalizeRegistrantRecord)
        : [];
      res.status(200).json({ success: true, registrants: list });
    } catch (err) {
      res.status(502).json({
        success: false,
        error: err instanceof Error ? err.message : 'تعذر الاتصال بورقة المشتركين',
      });
    }
    return;
  }

  if (action !== 'login') {
    res.status(400).json({ success: false, error: 'Unsupported action' });
    return;
  }

  // Public subscriber login against our own ID registrants sheet
  const studentName = String(body.studentName || '').trim();
  const studentId = normalizeDigits(String(body.studentId || ''));
  if (!studentName || !studentId) {
    res.status(400).json({
      success: false,
      error: 'يرجى إدخال اسم المشترك ورقم ID معاً.',
    });
    return;
  }

  try {
    const [{ books }, regRes] = await Promise.all([
      fetchFlipbookDataServerSide(),
      callOwnAppsScriptPost({ action: 'getRegistrants' }),
    ]);

    if (!regRes.success) {
      res.status(502).json({
        success: false,
        error: String(
          regRes.error ||
            'تعذر قراءة ورقة ID registrants. تأكد من تحديث كود Apps Script وتهيئة الأوراق.'
        ),
      });
      return;
    }

    const registrants = (
      Array.isArray(regRes.registrants)
        ? (regRes.registrants as Array<Record<string, unknown>>)
        : []
    ).map(normalizeRegistrantRecord);

    const normEnteredName = normalizeArabicForMatch(studentName);
    const matched = registrants.find((r) => {
      const rId = normalizeDigits(r.id);
      const rName = normalizeArabicForMatch(r.name);
      return Boolean(rId && rName && rId === studentId && rName === normEnteredName);
    });

    if (!matched) {
      res.status(401).json({
        success: false,
        error: 'اسم المشترك أو رقم ID غير مطابق في سجل المشتركين.',
      });
      return;
    }

    if (isDisabledStatus(matched.status)) {
      res.status(403).json({
        success: false,
        error: 'حساب هذا المشترك معطّل أو موقوف حالياً.',
      });
      return;
    }

    const profile = {
      id: normalizeDigits(matched.id),
      name: matched.name,
      programId: matched.programId,
      classroomId: matched.classroomId,
      preferredLang: matched.preferredLang,
      photoUrl: matched.photoUrl,
    };

    const token = signSubscriberToken(profile);
    const assignedBook = pickBookForProgram(books, profile.programId);

    res.status(200).json({
      success: true,
      token,
      subscriber: profile,
      assignedBook,
    });
  } catch (err) {
    res.status(502).json({
      success: false,
      error: err instanceof Error ? err.message : 'تعذر التحقق من حساب المشترك حالياً.',
    });
  }
}

function safeParseQuestionArray(raw: unknown): Array<Record<string, unknown>> {
  if (Array.isArray(raw)) {
    return raw.filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'));
  }
  if (typeof raw !== 'string') return [];
  const trimmed = raw.trim();
  if (!trimmed.startsWith('[')) return [];
  try {
    const parsed = JSON.parse(trimmed) as unknown;
    return Array.isArray(parsed)
      ? parsed.filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
      : [];
  } catch {
    return [];
  }
}

function normalizeVideoLesson(raw: Record<string, unknown>): Record<string, unknown> {
  const directQuestions = safeParseQuestionArray(raw.questions);
  const directAudio = safeParseQuestionArray(raw.audioQuestions);
  const startDateRaw = String(raw.startDate ?? '');
  const endDateRaw = String(raw.endDate ?? '');

  const shiftedQuestions = directQuestions.length === 0 ? safeParseQuestionArray(startDateRaw) : [];
  const shiftedAudio = directAudio.length === 0 ? safeParseQuestionArray(endDateRaw) : [];

  const finalQuestions = directQuestions.length > 0 ? directQuestions : shiftedQuestions;
  const combinedAudioRaw = directAudio.length > 0 ? directAudio : shiftedAudio;

  // Extract optional __audio_hw_cfg__ entry used by imported spoke-2 sheets
  let audioHomeworkMode = String(raw.audioHomeworkMode || 'free') === 'verify' ? 'verify' : 'free';
  let audioHomeworkPrompt = String(raw.audioHomeworkPrompt || '');
  let audioHomeworkTarget = String(raw.audioHomeworkTarget || '');
  let uploadTitle = String(raw.uploadTitle || '');
  let retryCount = raw.retryCount === '' || raw.retryCount === undefined ? 2 : Number(raw.retryCount);

  const isShiftedSchema = startDateRaw.trim().startsWith('[') || endDateRaw.trim().startsWith('[');
  if (isShiftedSchema && !uploadTitle && audioHomeworkPrompt) {
    uploadTitle = audioHomeworkPrompt;
    audioHomeworkPrompt = '';
  }
  if (isShiftedSchema && /^\d+$/.test(audioHomeworkTarget.trim())) {
    retryCount = Number(audioHomeworkTarget.trim());
    audioHomeworkTarget = '';
  }

  const finalAudioQuestions: Array<Record<string, unknown>> = [];
  for (const q of combinedAudioRaw) {
    if (String(q.id || '') === '__audio_hw_cfg__') {
      const opts = Array.isArray(q.options) ? q.options.map(String) : [];
      if (opts.includes('verify')) audioHomeworkMode = 'verify';
      if (q.question) audioHomeworkPrompt = String(q.question);
      if (q.correctAnswer) audioHomeworkTarget = String(q.correctAnswer);
    } else {
      finalAudioQuestions.push(q);
    }
  }

  return {
    ...raw,
    uploadTitle,
    retryCount: Number.isFinite(retryCount) ? retryCount : 2,
    audioHomeworkMode,
    audioHomeworkPrompt,
    audioHomeworkTarget,
    startDate: startDateRaw.trim().startsWith('[') ? '' : startDateRaw,
    endDate: endDateRaw.trim().startsWith('[') ? '' : endDateRaw,
    questions: finalQuestions,
    audioQuestions: finalAudioQuestions,
  };
}

export async function handleVideoRequest(req: ApiRequest, res: ApiResponse): Promise<void> {
  const method = (req.method || 'GET').toUpperCase();

  if (method === 'GET') {
    const action = getQueryParam(req, 'action') || 'lessons';

    // Public/subscriber: list interactive video lessons
    if (action === 'lessons') {
      try {
        const result = await callOwnAppsScriptGet('getVideoLessons');
        if (!result.success) {
          res.status(200).json({
            success: false,
            lessons: [],
            error: String(result.error || 'تعذر قراءة دروس الفيديو'),
          });
          return;
        }
        const rawLessons = Array.isArray(result.lessons)
          ? (result.lessons as Array<Record<string, unknown>>)
          : [];
        res.status(200).json({
          success: true,
          lessons: rawLessons.map(normalizeVideoLesson),
        });
      } catch (err) {
        res.status(502).json({
          success: false,
          lessons: [],
          error: err instanceof Error ? err.message : 'تعذر جلب دروس الفيديو',
        });
      }
      return;
    }

    // Logged-in subscriber: fetch own progress & corrections for one or all lessons
    if (action === 'progress') {
      const subscriber = verifySubscriberToken(req);
      const isAdmin = verifyAdminToken(req);
      if (!subscriber && !isAdmin) {
        res.status(401).json({ success: false, error: 'يتطلب تسجيل دخول المشترك.' });
        return;
      }
      const studentId = subscriber ? subscriber.id : normalizeDigits(getQueryParam(req, 'studentId'));
      if (!studentId) {
        res.status(200).json({ success: true, answers: [], corrections: [] });
        return;
      }
      try {
        const [ansRes, corRes] = await Promise.all([
          callOwnAppsScriptPost({ action: 'getVideoAnswers', studentId }),
          callOwnAppsScriptPost({ action: 'getVideoCorrections', studentId }),
        ]);
        res.status(200).json({
          success: true,
          answers: Array.isArray(ansRes.answers) ? ansRes.answers : [],
          corrections: Array.isArray(corRes.corrections) ? corRes.corrections : [],
        });
      } catch (err) {
        res.status(502).json({
          success: false,
          error: err instanceof Error ? err.message : 'تعذر جلب تقدم الطالب',
        });
      }
      return;
    }

    // Admin-only: all submissions joined with teacher corrections
    if (action === 'submissions') {
      if (!verifyAdminToken(req)) {
        res.status(401).json({
          success: false,
          reauthRequired: true,
          error: 'يتطلب صلاحية المشرف.',
        });
        return;
      }
      try {
        const [ansRes, corRes] = await Promise.all([
          callOwnAppsScriptPost({ action: 'getVideoAnswers' }),
          callOwnAppsScriptPost({ action: 'getVideoCorrections' }),
        ]);
        const answers = Array.isArray(ansRes.answers)
          ? (ansRes.answers as Array<Record<string, unknown>>)
          : [];
        const corrections = Array.isArray(corRes.corrections)
          ? (corRes.corrections as Array<Record<string, unknown>>)
          : [];
        const submissions = answers.map((a) => {
          const sId = String(a.studentId || '').trim();
          const title = String(a.title || '').trim();
          const correction = corrections.find(
            (c) =>
              String(c.studentId || '').trim() === sId &&
              normalizeArabicForMatch(String(c.lessonTitle || '')) === normalizeArabicForMatch(title)
          );
          return correction ? { ...a, correction } : a;
        });
        res.status(200).json({ success: true, submissions, corrections });
      } catch (err) {
        res.status(502).json({
          success: false,
          error: err instanceof Error ? err.message : 'تعذر جلب إجابات الطلاب',
        });
      }
      return;
    }

    res.status(400).json({ success: false, error: `Unknown video GET action: ${action}` });
    return;
  }

  if (method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  const body = await readJsonBody(req);
  const action = String(body.action || '').trim();

  // Admin-only video lesson CRUD & teacher corrections
  if (action === 'saveLesson' || action === 'deleteLesson' || action === 'saveCorrection') {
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
        action === 'saveLesson'
          ? 'saveVideoLesson'
          : action === 'deleteLesson'
            ? 'deleteVideoLesson'
            : 'saveVideoCorrection';
      const result = await callOwnAppsScriptPost({ ...body, action: mappedAction });
      if (action === 'saveCorrection' && result.success) {
        const corr = (body.correction && typeof body.correction === 'object'
          ? body.correction
          : body) as Record<string, unknown>;
        const sid = String(corr.studentId || body.studentId || '').trim();
        if (sid) {
          const scoreParts: string[] = [];
          const imgScore = String(corr.imageScore ?? '').trim();
          const audScore = String(corr.audioScore ?? '').trim();
          if (imgScore) scoreParts.push(`الصورة: ${imgScore}`);
          if (audScore) scoreParts.push(`الصوت: ${audScore}`);
          const resolvedScore =
            scoreParts.length > 0
              ? scoreParts.join(' | ')
              : String(corr.grade ?? corr.score ?? '—');

          const noteParts: string[] = [];
          const imgNotes = String(corr.imageNotes || '').trim();
          const audNotes = String(corr.audioNotes || '').trim();
          if (imgNotes) noteParts.push(`الصورة: ${imgNotes}`);
          if (audNotes) noteParts.push(`الصوت: ${audNotes}`);
          const resolvedFeedback =
            noteParts.length > 0
              ? noteParts.join(' — ')
              : String(corr.feedback || corr.comment || corr.note || 'تمت المراجعة بنجاح');

          try {
            const { notifyStudentHomeworkGraded } = await import('./_telegram.js');
            await notifyStudentHomeworkGraded({
              studentId: sid,
              studentName: String(corr.studentName || body.studentName || ''),
              lessonTitle: String(corr.lessonTitle || corr.title || corr.topic || corr.lessonId || 'الواجب'),
              score: resolvedScore,
              feedback: resolvedFeedback,
            });
          } catch (err) {
            console.error('[telegram] saveCorrection hook error:', err);
          }
        }
      }
      res.status(result.success ? 200 : 400).json(result);
    } catch (err) {
      res.status(502).json({
        success: false,
        error: err instanceof Error ? err.message : 'تعذر الحفظ في Google Sheets',
      });
    }
    return;
  }

  // Subscriber (or authenticated Admin Test Mode) actions
  const subscriber = resolveSubscriberOrAdminTest(req);
  if (!subscriber) {
    res.status(401).json({
      success: false,
      error: 'يرجى تسجيل دخول المشترك لحفظ الإجابات والواجبات.',
    });
    return;
  }

  if (action === 'saveAnswer' || action === 'completeLesson') {
    try {
      const mappedAction = action === 'saveAnswer' ? 'saveVideoAnswer' : 'completeVideoLesson';
      const result = await callOwnAppsScriptPost({
        ...body,
        action: mappedAction,
        studentId: subscriber.id,
        studentName: subscriber.name,
      });
      if (result.success && action === 'completeLesson' && body.notifyEvent === 'video_completed') {
        const vScore = Number(body.videoScore);
        const aScore = Number(body.explainAudioScore);
        const scoreParts: string[] = [];
        if (Number.isFinite(vScore)) scoreParts.push(`الفيديو: ${vScore}`);
        if (Number.isFinite(aScore) && aScore > 0) scoreParts.push(`الشرح الصوتي: ${aScore}`);
        const statusLabel =
          String(body.completed || '') === 'تم'
            ? 'مكتمل بالكامل'
            : String(body.completed || '') === 'فيديو_تم'
              ? 'تمت أسئلة الفيديو (متبقٍ الواجبات)'
              : String(body.completed || 'مكتمل');
        try {
          const { notifyVideoCompleted } = await import('./_telegram.js');
          await notifyVideoCompleted({
            studentId: subscriber.id,
            studentName: subscriber.name,
            lessonTitle: String(body.title || body.lessonTitle || body.topic || body.lessonId || 'درس فيديو تفاعلي'),
            score: scoreParts.length > 0 ? scoreParts.join(' | ') : '—',
            status: statusLabel,
          });
        } catch (err) {
          console.error('[telegram] completeLesson hook error:', err);
        }
      }
      res.status(result.success ? 200 : 400).json(result);
    } catch (err) {
      res.status(502).json({
        success: false,
        error: err instanceof Error ? err.message : 'تعذر حفظ الإجابة في ورقة فيديو_الإجابات',
      });
    }
    return;
  }

  if (action === 'uploadHomework') {
    const fileName = String(body.fileName || `hw-${subscriber.id}-${Date.now()}`);
    const mimeType = String(body.mimeType || '').toLowerCase();
    const base64Data = String(body.base64Data || '');
    if (
      !base64Data ||
      (!mimeType.startsWith('image/') && !mimeType.startsWith('audio/') && !mimeType.startsWith('video/'))
    ) {
      res.status(400).json({
        success: false,
        error: 'يُسمح برفع الصور والتسجيلات الصوتية والفيديو فقط.',
      });
      return;
    }
    try {
      const result = await callOwnAppsScriptPost({
        action: 'uploadMedia',
        fileName,
        mimeType,
        base64Data,
        folderTarget: 'student',
        folderName: 'Flipbook_Video_Homework',
      });
      if (result.success && (mimeType.startsWith('image/') || mimeType.startsWith('audio/'))) {
        const kind: 'image' | 'audio' = mimeType.startsWith('image/') ? 'image' : 'audio';
        const fileUrl = String(result.viewUrl || result.directUrl || '');
        const lessonTitle = String(body.lessonTitle || body.title || body.topic || fileName).trim();
        try {
          const { notifyHomeworkMediaSubmitted } = await import('./_telegram.js');
          await notifyHomeworkMediaSubmitted({
            studentId: subscriber.id,
            studentName: subscriber.name,
            lessonTitle,
            kind,
            base64Data,
            mimeType,
            fileName,
            fileUrl,
          });
        } catch (err) {
          console.error('[telegram] uploadHomework hook error:', err);
        }
      }
      res.status(result.success ? 200 : 400).json(result);
    } catch (err) {
      res.status(502).json({
        success: false,
        error: err instanceof Error ? err.message : 'تعذر رفع ملف الواجب إلى Google Drive',
      });
    }
    return;
  }

  res.status(400).json({ success: false, error: `Unknown video POST action: ${action}` });
}

