// Local Arabic translations shim keeping src/catchAR self-contained.
export type SupportedLang = 'ar' | 'th' | 'en';

export interface TranslationItem {
  id: string;
  ar?: string;
  th?: string;
  en?: string;
}

export function getTranslatedCatchSubject(
  subjectName: string,
  _lang: SupportedLang = 'ar',
  _translations: TranslationItem[] = []
): string {
  return subjectName;
}

export function getTranslatedCatchQuestionText(
  _subjectName: string,
  _exerciseNumber: number,
  questionText: string,
  _lang: SupportedLang = 'ar',
  _translations: TranslationItem[] = []
): string {
  return questionText;
}
