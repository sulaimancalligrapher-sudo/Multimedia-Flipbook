import {
  handleAiStatus,
  handleAiUsage,
  handleEvaluateAudio,
} from './_aiUsage.js';
import { handleCatchRequest } from './_catch.js';
import { handleCloudinaryDelete, handleCloudinaryResources } from './_cloudinary.js';
import { handleDictationRequest } from './_dictation.js';
import { handleMarkingRequest } from './_marking.js';
import { handleMatchingRequest } from './_matching.js';
import { handleOgPreview, handlePortalOgCache } from './_ogShared.js';
import { handlePortalRequest } from './_portal.js';
import { handlePdfCertificatesRequest } from './_pdfCertificates.js';
import { handleStoreRequest } from './_store.js';
import { handlePronunciationRequest } from './_pronunciation.js';
import { handleScheduleRequest } from './_schedule.js';
import { handleWritingRequest } from './_writing.js';
import { handleTelegramRequest } from './_telegram.js';
import { handleTts, handleTtsStream } from './_tts.js';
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
} from './_shared.js';

function resolveRoute(req: ApiRequest): string {
  const qRoute = req.query?.route;
  if (typeof qRoute === 'string' && qRoute.trim()) {
    return qRoute.trim().toLowerCase();
  }
  if (Array.isArray(qRoute) && qRoute[0]) {
    return String(qRoute[0]).trim().toLowerCase();
  }

  const rawPath = String(req.url || '')
    .split('?')[0]
    .replace(/^\/api\/?/, '')
    .replace(/\/+$/, '')
    .toLowerCase();
  return rawPath;
}

export default async function handler(req: ApiRequest, res: ApiResponse) {
  const route = resolveRoute(req);

  if (route === 'health') {
    res.status(200).json({ ok: true });
    return;
  }
  if (route === 'admin') {
    await handleAdminRequest(req, res);
    return;
  }
  if (route === 'google-sheets') {
    await handleGoogleSheets(req, res);
    return;
  }
  if (route === 'check-media') {
    await handleCheckMedia(req, res);
    return;
  }
  if (route === 'proxy-pdf') {
    await handleProxyPdf(req, res);
    return;
  }
  if (route === 'proxy-media') {
    await handleProxyMedia(req, res);
    return;
  }
  if (route === 'subscriber') {
    await handleSubscriberRequest(req, res);
    return;
  }
  if (route === 'video') {
    await handleVideoRequest(req, res);
    return;
  }
  if (route === 'evaluate-audio') {
    await handleEvaluateAudio(req, res);
    return;
  }
  if (route === 'ai-usage') {
    await handleAiUsage(req, res);
    return;
  }
  if (route === 'ai-status') {
    await handleAiStatus(req, res);
    return;
  }
  if (route === 'matching') {
    await handleMatchingRequest(req, res);
    return;
  }
  if (route === 'dictation') {
    await handleDictationRequest(req, res);
    return;
  }
  if (route === 'marking') {
    await handleMarkingRequest(req, res);
    return;
  }
  if (route === 'cloudinary/resources') {
    await handleCloudinaryResources(req, res);
    return;
  }
  if (route === 'cloudinary/delete') {
    await handleCloudinaryDelete(req, res);
    return;
  }
  if (route === 'portal') {
    await handlePortalRequest(req, res);
    return;
  }
  if (route === 'pdf-certificates') {
    await handlePdfCertificatesRequest(req, res);
    return;
  }
  if (route === 'store') {
    await handleStoreRequest(req, res);
    return;
  }
  if (route === 'portal-og-cache') {
    await handlePortalOgCache(req, res);
    return;
  }
  if (route === 'og') {
    await handleOgPreview(req, res);
    return;
  }
  if (route === 'pronunciation') {
    await handlePronunciationRequest(req, res);
    return;
  }
  if (route === 'catch') {
    await handleCatchRequest(req, res);
    return;
  }
  if (route === 'writing') {
    await handleWritingRequest(req, res);
    return;
  }
  if (route === 'schedule') {
    await handleScheduleRequest(req, res);
    return;
  }
  if (route === 'telegram') {
    await handleTelegramRequest(req, res);
    return;
  }
  if (route === 'tts') {
    await handleTts(req, res);
    return;
  }
  if (route === 'tts-stream') {
    await handleTtsStream(req, res);
    return;
  }

  res.status(404).json({ error: `Unknown API route: ${route}` });
}
