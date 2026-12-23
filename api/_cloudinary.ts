import { readJsonBody, verifyAdminToken, type ApiRequest, type ApiResponse } from './_shared.js';

function getCloudinaryEnv(bodyCloudName?: string) {
  const cloudName = (process.env.CLOUDINARY_CLOUD_NAME || bodyCloudName || '').trim();
  const apiKey = (process.env.CLOUDINARY_API_KEY || '').trim();
  const apiSecret = (process.env.CLOUDINARY_API_SECRET || '').trim();
  const configured = Boolean(cloudName && apiKey && apiSecret);
  return { cloudName, apiKey, apiSecret, configured };
}

export async function handleCloudinaryResources(req: ApiRequest, res: ApiResponse): Promise<void> {
  if ((req.method || 'POST').toUpperCase() !== 'POST') {
    res.status(405).json({ success: false, configured: false, files: [], error: 'Method not allowed' });
    return;
  }
  if (!verifyAdminToken(req)) {
    res.status(401).json({ success: false, configured: false, files: [], error: 'يتطلب صلاحية المشرف.' });
    return;
  }

  const body = await readJsonBody(req);
  const env = getCloudinaryEnv(typeof body.cloudName === 'string' ? body.cloudName : undefined);
  if (!env.configured) {
    res.status(200).json({
      success: true,
      configured: false,
      files: [],
    });
    return;
  }

  const auth = Buffer.from(`${env.apiKey}:${env.apiSecret}`).toString('base64');
  const headers = { Authorization: `Basic ${auth}` };
  const resourceTypes: Array<'video' | 'image'> = ['video', 'image'];
  const files: Array<Record<string, unknown>> = [];

  try {
    for (const rt of resourceTypes) {
      const url = `https://api.cloudinary.com/v1_1/${encodeURIComponent(env.cloudName)}/resources/${rt}/upload?max_results=100`;
      const resp = await fetch(url, { headers });
      if (!resp.ok) continue;
      const data = (await resp.json().catch(() => null)) as { resources?: Array<Record<string, unknown>> } | null;
      const resources = Array.isArray(data?.resources) ? data!.resources : [];
      for (const r of resources) {
        const publicId = String(r.public_id || '');
        const secureUrl = String(r.secure_url || r.url || '');
        if (!secureUrl) continue;
        files.push({
          id: `cld-${rt}-${publicId}`,
          source: 'cloudinary',
          publicId,
          resourceType: rt,
          name: publicId.split('/').pop() || publicId,
          url: secureUrl,
          mediaType: rt === 'video' ? 'video' : 'image',
          sizeBytes: Number(r.bytes || 0) || undefined,
          createdAt: String(r.created_at || ''),
        });
      }
    }
    res.status(200).json({ success: true, configured: true, files });
  } catch (err) {
    res.status(502).json({
      success: false,
      configured: true,
      files: [],
      error: err instanceof Error ? err.message : 'تعذر الاتصال بخدمة Cloudinary.',
    });
  }
}

export async function handleCloudinaryDelete(req: ApiRequest, res: ApiResponse): Promise<void> {
  if ((req.method || 'POST').toUpperCase() !== 'POST') {
    res.status(405).json({ success: false, error: 'Method not allowed' });
    return;
  }
  if (!verifyAdminToken(req)) {
    res.status(401).json({ success: false, error: 'يتطلب صلاحية المشرف.' });
    return;
  }

  const body = await readJsonBody(req);
  const publicId = String(body.publicId || '').trim();
  const resourceType = body.resourceType === 'image' ? 'image' : body.resourceType === 'raw' ? 'raw' : 'video';
  if (!publicId) {
    res.status(400).json({ success: false, error: 'معرف الملف publicId مطلوب.' });
    return;
  }

  const env = getCloudinaryEnv();
  if (!env.configured) {
    res.status(200).json({
      success: false,
      error: 'مفاتيح Cloudinary غير مضافة في الخادم (اختيارية عند استخدام Google Drive).',
    });
    return;
  }

  try {
    const auth = Buffer.from(`${env.apiKey}:${env.apiSecret}`).toString('base64');
    const qs = new URLSearchParams();
    qs.append('public_ids[]', publicId);
    const url = `https://api.cloudinary.com/v1_1/${encodeURIComponent(env.cloudName)}/resources/${resourceType}/upload?${qs.toString()}`;
    const resp = await fetch(url, {
      method: 'DELETE',
      headers: { Authorization: `Basic ${auth}` },
    });
    const data = (await resp.json().catch(() => null)) as Record<string, unknown> | null;
    if (!resp.ok) {
      res.status(resp.status).json({
        success: false,
        error: String((data?.error as { message?: string } | undefined)?.message || 'تعذر حذف الملف من Cloudinary.'),
      });
      return;
    }
    res.status(200).json({ success: true, result: data });
  } catch (err) {
    res.status(502).json({
      success: false,
      error: err instanceof Error ? err.message : 'تعذر حذف الملف من Cloudinary.',
    });
  }
}
