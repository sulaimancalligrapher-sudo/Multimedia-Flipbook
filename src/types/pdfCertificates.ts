export type SupportedCertLang = 'ar' | 'th' | 'en';

export type PdfReleaseControlMode =
  | 'always_on'
  | 'always_off'
  | 'after_date'
  | 'on_completion';

export type PdfFontFamily = 'Cairo' | 'Amiri' | 'Aref Ruqaa';
export type PdfTextAlign = 'right' | 'center' | 'left';
export type PdfLanguageMode = 'auto' | 'ar' | 'th' | 'en';
export type PdfCertificateExportMode = 'single' | 'dual_separate' | 'bilingual_one_page';

export interface PdfSignatureConfig {
  id: string;
  title: string;
  url: string;
  width: number;
  freePosition?: boolean;
  posX?: number;
  posY?: number;
}

export interface PdfStampConfig {
  id: string;
  title: string;
  url: string;
  width: number;
  freePosition?: boolean;
  posX?: number;
  posY?: number;
}

export interface PdfProgramReleaseOverride {
  releaseMode: PdfReleaseControlMode;
  releaseDate?: string;
}

export interface PdfReportSectionsConfig {
  overallSummary: boolean;
  encouragement: boolean;
  attendance: boolean;
  scheduleProgress: boolean;
  pronunciation: boolean;
  matching: boolean;
  dictation: boolean;
  writing: boolean;
  catchAr: boolean;
  video: boolean;
  liveBroadcast?: boolean;
}

export interface PdfCertStudentPhotoConfig {
  enabled: boolean;
  posX: number; // % from left (0 - 100)
  posY: number; // % from top (0 - 100)
  width: number; // px
  height: number; // px
  shape: 'rounded' | 'circle' | 'square';
  borderWidth: number; // px
  borderColor: string;
}

export interface PdfCertificateConfig {
  enabled: boolean;
  orientation: 'landscape' | 'portrait';
  backgroundUrl: string;
  frameUrl: string;
  showDefaultBorder?: boolean;
  footerImageUrl: string;
  footerImageHeight: number;
  subjectText: string;
  subjectTextTh?: string;
  subjectTextEn?: string;
  subjectFontSize: number;
  subjectFontSizeTh?: number;
  subjectFontSizeEn?: number;
  subjectAlign: PdfTextAlign;
  subjectAlignTh?: PdfTextAlign;
  subjectAlignEn?: PdfTextAlign;
  subjectFontFamily: PdfFontFamily;
  subjectColor: string;
  subjectOffsetY?: number;
  bodyText: string;
  bodyTextTh?: string;
  bodyTextEn?: string;
  bodyFontSize: number;
  bodyFontSizeTh?: number;
  bodyFontSizeEn?: number;
  bodyAlign: PdfTextAlign;
  bodyAlignTh?: PdfTextAlign;
  bodyAlignEn?: PdfTextAlign;
  bodyFontFamily: PdfFontFamily;
  bodyColor: string;
  bodyOffsetY?: number;
  bilingualSecondLang?: 'th' | 'en';
  bilingualSecondSubjectText?: string;
  bilingualSecondBodyText?: string;
  bilingualSecondOffsetY?: number;
  bilingualSecondFontSize?: number;
  marginTop: number;
  marginSide: number;
  marginBottom: number;
  signatures: PdfSignatureConfig[];
  stamps: PdfStampConfig[];
  studentPhoto: PdfCertStudentPhotoConfig;
  handwrittenNameHeight: number;
  handwrittenNameMaxWidth: number;
  samplePhotoUrl?: string;
  sampleHandwrittenNameUrl?: string;
}

export interface PdfEmailExportConfig {
  reportSubject: string;
  reportSubjectTh?: string;
  reportSubjectEn?: string;
  reportBody: string;
  reportBodyTh?: string;
  reportBodyEn?: string;
  certSubject: string;
  certSubjectTh?: string;
  certSubjectEn?: string;
  certBody: string;
  certBodyTh?: string;
  certBodyEn?: string;
  bothSubject?: string;
  bothSubjectTh?: string;
  bothSubjectEn?: string;
  bothBody?: string;
  bothBodyTh?: string;
  bothBodyEn?: string;
  attachPdf: boolean;
  sendTelegramNotification?: boolean;
  telegramMessageTemplate?: string;
  telegramMessageTemplateTh?: string;
  telegramMessageTemplateEn?: string;
  useTelegramBotTemplate?: boolean;
  attachPdfInTelegram?: boolean;
  defaultExportLangMode?: PdfLanguageMode;
  defaultCertExportMode?: PdfCertificateExportMode;
  defaultCertDualLang?: 'th' | 'en';
}

export interface PdfCustomReportPage {
  id: string;
  position: 'before' | 'after';
  enabled: boolean;
  pageType?: 'text_and_image' | 'image_only' | 'certificate';
  title: string;
  titleTh?: string;
  titleEn?: string;
  bodyText: string;
  bodyTextTh?: string;
  bodyTextEn?: string;
  imageUrl: string;
  backgroundUrl?: string;
  imageLayout?: 'top' | 'background' | 'full';
  imageFit?: 'contain' | 'cover';
  titleColor?: string;
  textColor?: string;
  textAlign?: PdfTextAlign;
  fontFamily?: PdfFontFamily;
}

export interface PdfReportSettings {
  allowStudentFullReport: boolean;
  allowStudentCertificate: boolean;
  showReportButtonWhenEnded?: boolean;
  showCertificateButtonWhenEnded?: boolean;
  releaseMode: PdfReleaseControlMode;
  releaseDate: string;
  programReleaseOverrides: Record<string, PdfProgramReleaseOverride>;
  studentAllowOverrides: Record<string, 'allow' | 'deny'>;
  backgroundUrl: string;
  watermarkOpacity?: number;
  tableBackgroundUrl?: string;
  tableBackgroundOpacity?: number;
  logoUrl: string;
  headerTitle: string;
  headerTitleTh?: string;
  headerTitleEn?: string;
  headerSubtitle: string;
  headerSubtitleTh?: string;
  headerSubtitleEn?: string;
  footerNote: string;
  footerNoteTh?: string;
  footerNoteEn?: string;
  reportUiTranslations?: Record<string, { ar?: string; th?: string; en?: string }>;
  coverImageBeforeUrl: string;
  closingImageAfterUrl: string;
  customPages?: PdfCustomReportPage[];
  accentColor: 'emerald' | 'indigo' | 'amber' | 'slate';
  includeSections: PdfReportSectionsConfig;
  certificate: PdfCertificateConfig;
  certificateOverrides?: Record<string, PdfCertificateConfig>;
  emailConfig?: PdfEmailExportConfig;
}

export interface PdfAttachmentPayload {
  fileName: string;
  pdfHtml: string;
  docKind?: 'certificate' | 'report';
  docLang?: SupportedCertLang | 'bilingual';
}

export interface DispatchChannelStatus {
  at: string;
  ok: boolean;
  docMode: 'certificate' | 'report' | 'both';
  note?: string;
}

export interface StudentDispatchEntry {
  pdf?: DispatchChannelStatus;
  email?: DispatchChannelStatus;
  telegram?: DispatchChannelStatus;
}
