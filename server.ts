import express from 'express';
import fs from 'fs';
import path from 'path';
import { Readable } from 'stream';
import { createServer as createViteServer } from 'vite';

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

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

function buildTargetUrl(rawUrl: string, rawId: string, kind: 'pdf' | 'image' | 'audio'): string | null {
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
  req: express.Request,
  res: express.Response,
  fallbackContentType: string
) {
  const upstreamHeaders: Record<string, string> = {
    'User-Agent':
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
    Accept: '*/*',
  };

  const rangeHeader = typeof req.headers.range === 'string' ? req.headers.range.trim() : '';
  if (rangeHeader && /^bytes=\d*-\d*(,\s*\d*-\d*)*$/.test(rangeHeader)) {
    upstreamHeaders.Range = rangeHeader;
  }

  const upstream = await fetch(targetUrl, {
    headers: upstreamHeaders,
    redirect: 'follow',
  });

  if (!upstream.ok && upstream.status !== 206) {
    res.status(upstream.status).json({
      error: `Upstream returned ${upstream.status}`,
    });
    return;
  }

  const contentType = upstream.headers.get('content-type') || fallbackContentType;
  if (contentType.includes('text/html') && fallbackContentType === 'application/pdf') {
    res.status(403).json({
      error:
        'Google Drive returned an HTML page (file may be private, not shared as "Anyone with link", or exceeds virus-scan limit).',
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

  const nodeStream = Readable.fromWeb(upstream.body as Parameters<typeof Readable.fromWeb>[0]);
  nodeStream.on('error', () => {
    if (!res.headersSent) res.status(502).end();
    else res.end();
  });
  nodeStream.pipe(res);
}

async function startServer() {
  const app = express();

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.get('/api/proxy-pdf', async (req, res) => {
    try {
      const rawUrl = String(req.query.url || '').trim();
      const rawId = String(req.query.id || '').trim();
      const targetUrl = buildTargetUrl(rawUrl, rawId, 'pdf');
      if (!targetUrl) {
        res.status(400).json({ error: 'Invalid PDF URL or Google Drive ID' });
        return;
      }
      await pipeUpstream(targetUrl, req, res, 'application/pdf');
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to fetch PDF';
      if (!res.headersSent) res.status(502).json({ error: message });
    }
  });

  app.get('/api/proxy-media', async (req, res) => {
    try {
      const rawUrl = String(req.query.url || '').trim();
      const rawId = String(req.query.id || '').trim();
      const kind = String(req.query.type || 'image') === 'audio' ? 'audio' : 'image';
      const targetUrl = buildTargetUrl(rawUrl, rawId, kind);
      if (!targetUrl) {
        res.status(400).json({ error: 'Invalid media URL or Google Drive ID' });
        return;
      }
      await pipeUpstream(
        targetUrl,
        req,
        res,
        kind === 'audio' ? 'audio/mpeg' : 'image/jpeg'
      );
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to fetch media';
      if (!res.headersSent) res.status(502).json({ error: message });
    }
  });

  if (!isProduction) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Not built yet');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Flipbook server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
