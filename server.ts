import express from 'express';
import fs from 'fs';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import {
  handleAiStatus,
  handleAiUsage,
  handleEvaluateAudio,
} from './api/_aiUsage.ts';
import { handleCatchRequest } from './api/_catch.ts';
import { handleCloudinaryDelete, handleCloudinaryResources } from './api/_cloudinary.ts';
import { handleDictationRequest } from './api/_dictation.ts';
import { handleMarkingRequest } from './api/_marking.ts';
import { handleMatchingRequest } from './api/_matching.ts';
import {
  handleOgPreview,
  handlePortalOgCache,
  injectPortalOgTags,
  shouldInjectDynamicOg,
} from './api/_ogShared.ts';
import { handlePortalRequest } from './api/_portal.ts';
import { handlePdfCertificatesRequest } from './api/_pdfCertificates.ts';
import { handleStoreRequest } from './api/_store.ts';
import { handlePronunciationRequest } from './api/_pronunciation.ts';
import { handleScheduleRequest } from './api/_schedule.ts';
import { handleTelegramRequest } from './api/_telegram.ts';
import { handleTts, handleTtsStream } from './api/_tts.ts';
import { handleWritingRequest } from './api/_writing.ts';
import {
  handleAdminRequest,
  handleCheckMedia,
  handleGoogleSheets,
  handleProxyMedia,
  handleProxyPdf,
  handleSubscriberRequest,
  handleVideoRequest,
  type ApiRequest,
  type ApiResponse,
} from './api/_shared.ts';

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '10mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.all('/api/admin', (req, res) => {
    void handleAdminRequest(req as unknown as ApiRequest, res as unknown as ApiResponse);
  });

  app.all('/api/google-sheets', (req, res) => {
    void handleGoogleSheets(req as unknown as ApiRequest, res as unknown as ApiResponse);
  });

  app.all('/api/check-media', (req, res) => {
    void handleCheckMedia(req as unknown as ApiRequest, res as unknown as ApiResponse);
  });

  app.get('/api/proxy-pdf', (req, res) => {
    void handleProxyPdf(req as unknown as ApiRequest, res as unknown as ApiResponse);
  });

  app.get('/api/proxy-media', (req, res) => {
    void handleProxyMedia(req as unknown as ApiRequest, res as unknown as ApiResponse);
  });

  app.all('/api/subscriber', (req, res) => {
    void handleSubscriberRequest(req as unknown as ApiRequest, res as unknown as ApiResponse);
  });

  app.all('/api/video', (req, res) => {
    void handleVideoRequest(req as unknown as ApiRequest, res as unknown as ApiResponse);
  });

  app.all('/api/evaluate-audio', (req, res) => {
    void handleEvaluateAudio(req as unknown as ApiRequest, res as unknown as ApiResponse);
  });

  app.all('/api/ai-usage', (req, res) => {
    void handleAiUsage(req as unknown as ApiRequest, res as unknown as ApiResponse);
  });

  app.all('/api/ai-status', (req, res) => {
    void handleAiStatus(req as unknown as ApiRequest, res as unknown as ApiResponse);
  });

  app.all('/api/matching', (req, res) => {
    void handleMatchingRequest(req as unknown as ApiRequest, res as unknown as ApiResponse);
  });

  app.all('/api/dictation', (req, res) => {
    void handleDictationRequest(req as unknown as ApiRequest, res as unknown as ApiResponse);
  });

  app.all('/api/marking', (req, res) => {
    void handleMarkingRequest(req as unknown as ApiRequest, res as unknown as ApiResponse);
  });

  app.all('/api/cloudinary/resources', (req, res) => {
    void handleCloudinaryResources(req as unknown as ApiRequest, res as unknown as ApiResponse);
  });

  app.all('/api/cloudinary/delete', (req, res) => {
    void handleCloudinaryDelete(req as unknown as ApiRequest, res as unknown as ApiResponse);
  });

  app.all('/api/portal', (req, res) => {
    void handlePortalRequest(req as unknown as ApiRequest, res as unknown as ApiResponse);
  });

  app.all('/api/pdf-certificates', (req, res) => {
    void handlePdfCertificatesRequest(req as unknown as ApiRequest, res as unknown as ApiResponse);
  });

  app.all('/api/store', (req, res) => {
    void handleStoreRequest(req as unknown as ApiRequest, res as unknown as ApiResponse);
  });

  app.all('/api/portal-og-cache', (req, res) => {
    void handlePortalOgCache(req as unknown as ApiRequest, res as unknown as ApiResponse);
  });

  app.get('/api/og', (req, res) => {
    void handleOgPreview(req as unknown as ApiRequest, res as unknown as ApiResponse);
  });

  app.all('/api/pronunciation', (req, res) => {
    void handlePronunciationRequest(req as unknown as ApiRequest, res as unknown as ApiResponse);
  });

  app.all('/api/catch', (req, res) => {
    void handleCatchRequest(req as unknown as ApiRequest, res as unknown as ApiResponse);
  });

  app.all('/api/writing', (req, res) => {
    void handleWritingRequest(req as unknown as ApiRequest, res as unknown as ApiResponse);
  });

  app.all('/api/schedule', (req, res) => {
    void handleScheduleRequest(req as unknown as ApiRequest, res as unknown as ApiResponse);
  });

  app.all('/api/telegram', (req, res) => {
    void handleTelegramRequest(req as unknown as ApiRequest, res as unknown as ApiResponse);
  });

  app.all('/api/tts', (req, res) => {
    void handleTts(req as unknown as ApiRequest, res as unknown as ApiResponse);
  });

  app.all('/api/tts-stream', (req, res) => {
    void handleTtsStream(req as unknown as ApiRequest, res as unknown as ApiResponse);
  });

  if (!isProduction) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });

    app.get(['/', '/portal'], async (req, res, next) => {
      const qIndex = req.originalUrl.indexOf('?');
      const sp = new URLSearchParams(qIndex >= 0 ? req.originalUrl.slice(qIndex + 1) : '');
      if (!shouldInjectDynamicOg(sp)) {
        next();
        return;
      }
      try {
        const indexPath = path.resolve(process.cwd(), 'index.html');
        const rawHtml = fs.readFileSync(indexPath, 'utf-8');
        const transformed = await vite.transformIndexHtml(req.originalUrl, rawHtml);
        const fullUrl = `${req.protocol}://${req.get('host')}${req.originalUrl}`;
        const html = await injectPortalOgTags(transformed, sp, fullUrl);
        res.status(200).set({ 'Content-Type': 'text/html; charset=utf-8' }).end(html);
      } catch (err) {
        next(err);
      }
    });

    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir, { index: false }));
    app.get('*', async (req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (!fs.existsSync(indexFile)) {
        res.status(404).send('Not built yet');
        return;
      }
      const qIndex = req.originalUrl.indexOf('?');
      const sp = new URLSearchParams(qIndex >= 0 ? req.originalUrl.slice(qIndex + 1) : '');
      if (shouldInjectDynamicOg(sp)) {
        try {
          const rawHtml = fs.readFileSync(indexFile, 'utf-8');
          const fullUrl = `${req.protocol}://${req.get('host')}${req.originalUrl}`;
          const html = await injectPortalOgTags(rawHtml, sp, fullUrl);
          res.status(200).set({ 'Content-Type': 'text/html; charset=utf-8' }).send(html);
          return;
        } catch {
          // fallback to static index.html
        }
      }
      res.sendFile(indexFile);
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Flipbook server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
