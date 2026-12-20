import express from 'express';
import fs from 'fs';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import {
  handleAiStatus,
  handleAiUsage,
  handleEvaluateAudio,
} from './api/_aiUsage.ts';
import { handleMatchingRequest } from './api/_matching.ts';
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
