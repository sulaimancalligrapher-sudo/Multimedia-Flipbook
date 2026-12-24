import {
  callOwnAppsScriptGet,
  readJsonBody,
  type ApiRequest,
  type ApiResponse,
} from './_shared.js';

interface OgCacheSettings {
  academyName: string;
  academyNameEn: string;
  academyNameTh: string;
  heroTitle: string;
  heroTitleEn: string;
  heroTitleTh: string;
  heroSubtitle: string;
  heroSubtitleEn: string;
  heroSubtitleTh: string;
  heroMediaUrl: string;
  logoUrl: string;
  accessShareImageUrl: string;
  registerShareImageUrl: string;
  uiTexts: Record<string, { ar?: string; en?: string; th?: string }>;
}

interface OgCacheItem {
  id: string;
  slug: string;
  title: string;
  titleEn: string;
  titleTh: string;
  subtitle: string;
  subtitleEn: string;
  subtitleTh: string;
  description: string;
  descriptionEn: string;
  descriptionTh: string;
  mediaUrl: string;
  thumbnailUrl: string;
  chatThumbnailUrl: string;
  galleryImages: string[];
}

interface OgCacheData {
  settings: OgCacheSettings;
  items: OgCacheItem[];
  updatedAt: number;
}

const CACHE_TTL_MS = 2 * 60 * 1000;
let ogCache: OgCacheData | null = null;
let pendingFetch: Promise<OgCacheData | null> | null = null;

function escapeHtmlAttr(value: string): string {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function cleanHttpImageUrl(raw?: string): string {
  const s = String(raw || '').trim();
  if (!s) return '';
  if (!/^https?:\/\//i.test(s)) return '';
  // Convert Google Drive share links into direct crawler-accessible thumbnails
  const driveFile =
    s.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/i) ||
    s.match(/[?&]id=([a-zA-Z0-9_-]{15,})/);
  if (driveFile && driveFile[1] && s.includes('drive.google.com')) {
    return `https://drive.google.com/thumbnail?id=${encodeURIComponent(driveFile[1])}&sz=w1200`;
  }
  return s;
}

function normalizeCachePayload(raw: Record<string, unknown>): OgCacheData {
  const s = (raw.settings || {}) as Record<string, unknown>;
  const rawItems = Array.isArray(raw.items) ? raw.items : [];
  return {
    settings: {
      academyName: String(s.academyName || '').trim(),
      academyNameEn: String(s.academyNameEn || '').trim(),
      academyNameTh: String(s.academyNameTh || '').trim(),
      heroTitle: String(s.heroTitle || '').trim(),
      heroTitleEn: String(s.heroTitleEn || '').trim(),
      heroTitleTh: String(s.heroTitleTh || '').trim(),
      heroSubtitle: String(s.heroSubtitle || '').trim(),
      heroSubtitleEn: String(s.heroSubtitleEn || '').trim(),
      heroSubtitleTh: String(s.heroSubtitleTh || '').trim(),
      heroMediaUrl: cleanHttpImageUrl(String(s.heroMediaUrl || '')),
      logoUrl: cleanHttpImageUrl(String(s.logoUrl || '')),
      accessShareImageUrl: cleanHttpImageUrl(String(s.accessShareImageUrl || '')),
      registerShareImageUrl: cleanHttpImageUrl(String(s.registerShareImageUrl || '')),
      uiTexts:
        s.uiTexts && typeof s.uiTexts === 'object'
          ? (s.uiTexts as Record<string, { ar?: string; en?: string; th?: string }>)
          : {},
    },
    items: rawItems.slice(0, 80).map((it) => {
      const o = (it || {}) as Record<string, unknown>;
      return {
        id: String(o.id || '').trim(),
        slug: String(o.slug || '').trim(),
        title: String(o.title || '').trim(),
        titleEn: String(o.titleEn || '').trim(),
        titleTh: String(o.titleTh || '').trim(),
        subtitle: String(o.subtitle || '').trim(),
        subtitleEn: String(o.subtitleEn || '').trim(),
        subtitleTh: String(o.subtitleTh || '').trim(),
        description: String(o.description || '').trim(),
        descriptionEn: String(o.descriptionEn || '').trim(),
        descriptionTh: String(o.descriptionTh || '').trim(),
        mediaUrl: cleanHttpImageUrl(String(o.mediaUrl || '')),
        thumbnailUrl: cleanHttpImageUrl(String(o.thumbnailUrl || '')),
        chatThumbnailUrl: cleanHttpImageUrl(String(o.chatThumbnailUrl || '')),
        galleryImages: Array.isArray(o.galleryImages)
          ? o.galleryImages.slice(0, 10).map((g) => cleanHttpImageUrl(String(g || ''))).filter(Boolean)
          : [],
      };
    }),
    updatedAt: Date.now(),
  };
}

async function getOgCacheData(): Promise<OgCacheData | null> {
  if (ogCache && Date.now() - ogCache.updatedAt < CACHE_TTL_MS) {
    return ogCache;
  }
  if (pendingFetch) return pendingFetch;
  pendingFetch = (async () => {
    try {
      const timeout = new Promise<null>((resolve) => setTimeout(() => resolve(null), 4500));
      const fetchTask = callOwnAppsScriptGet('get_portal_data', {})
        .then((res) => {
          const portalData =
            (res?.portalData as Record<string, unknown> | undefined) ||
            (res?.data as Record<string, unknown> | undefined);
          if (portalData && typeof portalData === 'object') {
            ogCache = normalizeCachePayload(portalData);
            return ogCache;
          }
          return ogCache;
        })
        .catch(() => ogCache);
      return await Promise.race([fetchTask, timeout]);
    } finally {
      pendingFetch = null;
    }
  })();
  return pendingFetch;
}

function pickLocalized(
  lang: 'ar' | 'en' | 'th',
  ar: string,
  en: string,
  th: string,
  fallback = ''
): string {
  if (lang === 'en') return en || ar || th || fallback;
  if (lang === 'th') return th || ar || en || fallback;
  return ar || en || th || fallback;
}

function replaceOrInjectMeta(
  html: string,
  attrName: 'property' | 'name',
  attrValue: string,
  content: string
): string {
  const safeContent = escapeHtmlAttr(content);
  const tag = `<meta ${attrName}="${attrValue}" content="${safeContent}" />`;
  const re = new RegExp(`<meta\\s+${attrName}=["']${attrValue}["'][^>]*>`, 'i');
  if (re.test(html)) {
    return html.replace(re, tag);
  }
  return html.replace('</head>', `    ${tag}\n  </head>`);
}

export function shouldInjectDynamicOg(searchParams: URLSearchParams): boolean {
  const share = (searchParams.get('share') || '').trim().toLowerCase();
  const portal = (searchParams.get('portal') || '').trim().toLowerCase();
  const program = (searchParams.get('program') || searchParams.get('p') || '').trim();
  return share === 'access' || share === 'register' || portal === 'access' || Boolean(program);
}

export async function injectPortalOgTags(
  baseHtml: string,
  searchParams: URLSearchParams,
  requestUrl: string
): Promise<string> {
  const data = await getOgCacheData();
  const s = data?.settings;
  const rawLang = (searchParams.get('lang') || 'ar').trim().toLowerCase();
  const lang: 'ar' | 'en' | 'th' = rawLang === 'en' || rawLang === 'th' ? rawLang : 'ar';
  const share = (searchParams.get('share') || '').trim().toLowerCase();
  const portal = (searchParams.get('portal') || '').trim().toLowerCase();
  const programSlug = (searchParams.get('program') || searchParams.get('p') || '').trim().toLowerCase();

  const academyName = s
    ? pickLocalized(lang, s.academyName, s.academyNameEn, s.academyNameTh, 'المكتبة التفاعلية')
    : 'المكتبة التفاعلية';

  let title = academyName;
  let description = s
    ? pickLocalized(lang, s.heroSubtitle, s.heroSubtitleEn, s.heroSubtitleTh, '')
    : '';
  let imageUrl = s?.heroMediaUrl || s?.logoUrl || '';

  if (share === 'register') {
    const defTitle =
      lang === 'en'
        ? `New Registration | ${academyName}`
        : lang === 'th'
          ? `ลงทะเบียนใหม่ | ${academyName}`
          : `استمارة التسجيل الجديد | ${academyName}`;
    const defDesc =
      lang === 'en'
        ? `Register now to join ${academyName} programs and interactive library.`
        : lang === 'th'
          ? `สมัครเรียนและเข้าถึงห้องสมุดเชิงโต้ตอบของ ${academyName}`
          : `سجّل الآن للانضمام إلى برامج ${academyName} والمكتبة التفاعلية.`;
    title = defTitle;
    description = description || defDesc;
    imageUrl = s?.registerShareImageUrl || s?.heroMediaUrl || s?.logoUrl || '';
  } else if (share === 'access' || portal === 'access') {
    const defTitle =
      lang === 'en'
        ? `Sign In / Register | ${academyName}`
        : lang === 'th'
          ? `เข้าสู่ระบบ / สมัครสมาชิก | ${academyName}`
          : `الدخول والتسجيل | ${academyName}`;
    const defDesc =
      lang === 'en'
        ? `Access your account or create a new registration at ${academyName}.`
        : lang === 'th'
          ? `เข้าสู่ระบบนักเรียนหรือสมัครสมาชิกใหม่ที่ ${academyName}`
          : `اختر تسجيل مشترك جديد أو دخول المشتركين في ${academyName}.`;
    title = defTitle;
    description = description || defDesc;
    imageUrl = s?.accessShareImageUrl || s?.heroMediaUrl || s?.logoUrl || '';
  } else if (programSlug && data?.items?.length) {
    const found = data.items.find(
      (it) => it.slug.toLowerCase() === programSlug || it.id.toLowerCase() === programSlug
    );
    if (found) {
      title = `${pickLocalized(lang, found.title, found.titleEn, found.titleTh, academyName)} | ${academyName}`;
      description =
        pickLocalized(lang, found.subtitle, found.subtitleEn, found.subtitleTh, '') ||
        pickLocalized(lang, found.description, found.descriptionEn, found.descriptionTh, '').slice(0, 160);
      imageUrl =
        found.chatThumbnailUrl ||
        found.thumbnailUrl ||
        found.mediaUrl ||
        found.galleryImages[0] ||
        imageUrl;
    }
  }

  let html = baseHtml.replace(/<title>[\s\S]*?<\/title>/i, `<title>${escapeHtmlAttr(title)}</title>`);
  if (description) {
    html = replaceOrInjectMeta(html, 'name', 'description', description);
    html = replaceOrInjectMeta(html, 'property', 'og:description', description);
    html = replaceOrInjectMeta(html, 'name', 'twitter:description', description);
  }
  html = replaceOrInjectMeta(html, 'property', 'og:title', title);
  html = replaceOrInjectMeta(html, 'name', 'twitter:title', title);
  html = replaceOrInjectMeta(html, 'property', 'og:site_name', academyName);
  html = replaceOrInjectMeta(html, 'property', 'og:url', requestUrl);
  html = replaceOrInjectMeta(html, 'name', 'twitter:card', 'summary_large_image');

  if (imageUrl) {
    html = replaceOrInjectMeta(html, 'property', 'og:image', imageUrl);
    html = replaceOrInjectMeta(html, 'property', 'og:image:secure_url', imageUrl);
    html = replaceOrInjectMeta(html, 'property', 'og:image:width', '1200');
    html = replaceOrInjectMeta(html, 'property', 'og:image:height', '630');
    html = replaceOrInjectMeta(html, 'property', 'og:image:alt', title);
    html = replaceOrInjectMeta(html, 'name', 'twitter:image', imageUrl);
  }

  return html;
}

export async function handlePortalOgCache(req: ApiRequest, res: ApiResponse): Promise<void> {
  if ((req.method || 'GET').toUpperCase() === 'GET') {
    res.status(200).json({
      success: true,
      hasCache: Boolean(ogCache),
      updatedAt: ogCache?.updatedAt || null,
    });
    return;
  }
  if ((req.method || 'POST').toUpperCase() !== 'POST') {
    res.status(405).json({ success: false, error: 'Method not allowed' });
    return;
  }
  try {
    const body = await readJsonBody(req);
    ogCache = normalizeCachePayload(body);
    res.status(200).json({ success: true, updatedAt: ogCache.updatedAt });
  } catch (err) {
    res.status(400).json({
      success: false,
      error: err instanceof Error ? err.message : 'Invalid OG cache payload',
    });
  }
}

export async function handleOgPreview(req: ApiRequest, res: ApiResponse): Promise<void> {
  const rawUrl = String(req.url || '/');
  const qIndex = rawUrl.indexOf('?');
  const searchParams = new URLSearchParams(qIndex >= 0 ? rawUrl.slice(qIndex + 1) : '');
  const baseUrl = String(process.env.APP_URL || '').trim().replace(/\/+$/, '');
  const fullUrl = baseUrl ? `${baseUrl}/${qIndex >= 0 ? rawUrl.slice(qIndex) : ''}` : rawUrl;
  const template = `<!doctype html>
<html lang="ar" dir="rtl">
  <head>
    <meta charset="UTF-8" />
    <title>المكتبة التفاعلية</title>
    <meta property="og:type" content="website" />
    <meta name="twitter:card" content="summary_large_image" />
  </head>
  <body></body>
</html>`;
  const html = await injectPortalOgTags(template, searchParams, fullUrl);
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=60');
  res.status(200).send(html);
}
