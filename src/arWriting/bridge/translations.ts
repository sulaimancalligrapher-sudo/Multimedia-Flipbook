// Local Arabic translation shim so src/arWriting components stay intact without spoke-2's translations table.
export type SupportedLang = 'ar' | 'th' | 'en';

export interface TranslationItem {
  id: string;
  ar?: string;
  th?: string;
  en?: string;
}

export const DEFAULT_TRANSLATIONS: TranslationItem[] = [];

export function getTranslatedString(
  _id: string,
  _lang: SupportedLang = 'ar',
  _translations: TranslationItem[] = DEFAULT_TRANSLATIONS,
  fallback: string = ''
): string {
  return fallback;
}

export function getTranslatedWritingTopic(
  topic: string,
  _lang: SupportedLang = 'ar',
  _translations: TranslationItem[] = DEFAULT_TRANSLATIONS
): string {
  return topic;
}

export function getTranslatedWritingCategory(
  category: string,
  _lang: SupportedLang = 'ar',
  _translations: TranslationItem[] = DEFAULT_TRANSLATIONS
): string {
  return category;
}

export function getTranslatedWritingLessonTitle(
  _topic: string | undefined,
  title: string,
  _slotIndex?: number,
  _lang: SupportedLang = 'ar',
  _translations: TranslationItem[] = DEFAULT_TRANSLATIONS,
  _titleEn?: string
): string {
  return title;
}

export function getTranslatedWritingDifficulty(
  difficulty: string | undefined,
  _lang: SupportedLang = 'ar',
  _translations: TranslationItem[] = DEFAULT_TRANSLATIONS
): string {
  return difficulty || 'سهل';
}

export function getLocalizedStepOrdinal(
  num: number,
  _lang: SupportedLang = 'ar',
  arabicFn?: (n: number) => string
): string {
  if (arabicFn) return arabicFn(num);
  const ordinals: Record<number, string> = {
    1: 'الخطوة الأولى',
    2: 'الخطوة الثانية',
    3: 'الخطوة الثالثة',
    4: 'الخطوة الرابعة',
    5: 'الخطوة الخامسة',
    6: 'الخطوة السادسة',
    7: 'الخطوة السابعة',
    8: 'الخطوة الثامنة',
    9: 'الخطوة التاسعة',
    10: 'الخطوة العاشرة',
    11: 'الخطوة الحادية عشرة',
    12: 'الخطوة الثانية عشرة',
  };
  return ordinals[num] || `الخطوة ${num}`;
}

export function getLocalizedDrawingOrdinal(
  num: number,
  _lang: SupportedLang = 'ar',
  arabicFn?: (n: number) => string
): string {
  if (arabicFn) return arabicFn(num);
  const ordinals: Record<number, string> = {
    1: 'الأولى',
    2: 'الثانية',
    3: 'الثالثة',
    4: 'الرابعة',
    5: 'الخامسة',
    6: 'السادسة',
    7: 'السابعة',
    8: 'الثامنة',
    9: 'التاسعة',
    10: 'العاشرة',
  };
  return ordinals[num] || `رقم ${num}`;
}
