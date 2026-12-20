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

  res.status(404).json({ error: `Unknown API route: ${route}` });
}
