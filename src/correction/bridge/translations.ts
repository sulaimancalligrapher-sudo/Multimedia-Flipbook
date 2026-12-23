// Minimal standalone translation bridge for src/correction.
export type SupportedLang = 'ar' | 'th' | 'en';

export interface TranslationItem {
  key: string;
  ar: string;
  th?: string;
  en?: string;
}

export const DEFAULT_TRANSLATIONS: TranslationItem[] = [];

export function getTranslatedString(
  key: string,
  lang: SupportedLang = 'ar',
  translations: TranslationItem[] = DEFAULT_TRANSLATIONS,
  fallback?: string
): string {
  const item = translations.find((t) => t.key === key);
  if (item) {
    if (lang === 'th' && item.th?.trim()) return item.th.trim();
    if (lang === 'en' && item.en?.trim()) return item.en.trim();
    if (item.ar?.trim()) return item.ar.trim();
  }
  return fallback || key;
}
