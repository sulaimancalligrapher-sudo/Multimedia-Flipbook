// Self-contained translation bridge for src/portal using authenticated /api/portal proxy.
import { callGoogleSheetsPost } from './portalApi';

export type SupportedLang = 'ar' | 'en' | 'th';

export const LANGUAGE_OPTIONS: Array<{
  code: SupportedLang;
  label: string;
  nativeName: string;
  shortLabel: string;
  flag: string;
  dir: 'rtl' | 'ltr';
}> = [
  { code: 'ar', label: 'العربية', nativeName: 'العربية', shortLabel: 'AR', flag: '🇸🇦', dir: 'rtl' },
  { code: 'th', label: 'ไทย', nativeName: 'ไทย', shortLabel: 'TH', flag: '🇹🇭', dir: 'ltr' },
  { code: 'en', label: 'English', nativeName: 'English', shortLabel: 'EN', flag: '🇬🇧', dir: 'ltr' },
];

export interface TranslationItem {
  key: string;
  ar: string;
  en: string;
  th: string;
}

async function translateOne(
  text: string,
  targetLang: SupportedLang,
  sourceLang: SupportedLang = 'ar'
): Promise<string> {
  const clean = String(text || '').trim();
  if (!clean || targetLang === sourceLang) return clean;
  try {
    const res = await callGoogleSheetsPost('/api/portal', {
      action: 'translate_portal_text',
      text: clean,
      sourceLang,
      targetLang,
    });
    const translated =
      typeof res.translatedText === 'string'
        ? res.translatedText.trim()
        : typeof res.data?.translatedText === 'string'
          ? String(res.data.translatedText).trim()
          : '';
    if (res.success && translated) return translated;
  } catch {
    // ignore and return source text
  }
  return clean;
}

export async function translateTextStrict(
  text: string,
  targetLang: SupportedLang,
  sourceLang: SupportedLang = 'ar'
): Promise<{ ok: boolean; text: string; error?: string }> {
  const clean = String(text || '').trim();
  if (!clean) return { ok: false, text: '', error: 'النص فارغ.' };
  if (targetLang === sourceLang) return { ok: true, text: clean };
  try {
    const res = await callGoogleSheetsPost('/api/portal', {
      action: 'translate_portal_text',
      text: clean,
      sourceLang,
      targetLang,
    });
    const translated =
      typeof res.translatedText === 'string'
        ? res.translatedText.trim()
        : typeof res.data?.translatedText === 'string'
          ? String(res.data.translatedText).trim()
          : '';
    if (res.success && translated) {
      return { ok: true, text: translated };
    }
    return {
      ok: false,
      text: '',
      error: String(res.error || 'تعذرت الترجمة التلقائية.'),
    };
  } catch (err) {
    return {
      ok: false,
      text: '',
      error: err instanceof Error ? err.message : 'تعذر الاتصال بخدمة الترجمة.',
    };
  }
}

export async function translateSingleWithAI(
  text: string,
  _webhookUrl?: string,
  sourceLang: SupportedLang = 'ar'
): Promise<{ ar: string; en: string; th: string }> {
  const clean = String(text || '').trim();
  if (!clean) return { ar: '', en: '', th: '' };
  const [ar, en, th] = await Promise.all([
    sourceLang === 'ar' ? Promise.resolve(clean) : translateOne(clean, 'ar', sourceLang),
    sourceLang === 'en' ? Promise.resolve(clean) : translateOne(clean, 'en', sourceLang),
    sourceLang === 'th' ? Promise.resolve(clean) : translateOne(clean, 'th', sourceLang),
  ]);
  return { ar, en, th };
}

export async function translateBatchWithAI(
  items: Array<{ id: string; text: string }>,
  webhookUrl?: string,
  sourceLang: SupportedLang = 'ar'
): Promise<Record<string, { en: string; th: string }>> {
  const out: Record<string, { en: string; th: string }> = {};
  for (const item of items) {
    const tr = await translateSingleWithAI(item.text, webhookUrl, sourceLang);
    out[item.id] = { en: tr.en, th: tr.th };
  }
  return out;
}
