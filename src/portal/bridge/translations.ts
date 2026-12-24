// Lightweight local translation bridge for src/portal matching spoke-2 signatures.
export type SupportedLang = 'ar' | 'en' | 'th';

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
    const res = await fetch('/api/portal', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'translate_portal_text',
        text: clean,
        sourceLang,
        targetLang,
      }),
    });
    const data = (await res.json().catch(() => null)) as { translatedText?: string } | null;
    if (res.ok && data?.translatedText) return data.translatedText.trim();
  } catch {
    // ignore and return source text
  }
  return clean;
}

export async function translateSingleWithAI(
  text: string,
  _webhookUrl?: string,
  _sourceLang: SupportedLang = 'ar'
): Promise<{ ar: string; en: string; th: string }> {
  const clean = String(text || '').trim();
  const [en, th] = await Promise.all([
    translateOne(clean, 'en', _sourceLang),
    translateOne(clean, 'th', _sourceLang),
  ]);
  return { ar: clean, en, th };
}

export async function translateBatchWithAI(
  items: Array<{ id: string; text: string }>,
  _webhookUrl?: string,
  _sourceLang: SupportedLang = 'ar'
): Promise<Record<string, { en: string; th: string }>> {
  const out: Record<string, { en: string; th: string }> = {};
  for (const item of items) {
    const tr = await translateSingleWithAI(item.text, _webhookUrl, _sourceLang);
    out[item.id] = { en: tr.en, th: tr.th };
  }
  return out;
}
