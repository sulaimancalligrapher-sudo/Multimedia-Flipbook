export type ReadingDirection = 'rtl' | 'ltr';

export type HotspotKind =
  | 'rich'
  | 'image'
  | 'video'
  | 'audio'
  | 'model3d'
  | 'exercise'
  | 'spoke_video';

export type HotspotIndicatorStyle = 'badge' | 'badge_only' | 'subtle' | 'invisible';

export interface HotspotImage {
  url: string;
  caption?: string;
}

export interface SpokeExerciseLink {
  label: string;
  exerciseType:
    | 'pronunciation'
    | 'arWriting'
    | 'dictation'
    | 'matching'
    | 'catch'
    | 'video'
    | 'custom';
  lessonId?: string;
  url?: string;
}

export type SpokeLessonType =
  | 'pronunciation'
  | 'matching'
  | 'dictation'
  | 'writing'
  | 'catch'
  | 'video';

export interface SpokeProgramLesson {
  key: string;
  exerciseType: SpokeLessonType;
  topicName: string;
  lessonId?: string;
  groupId: string;
  groupName: string;
}

export interface SpokeProgramSummary {
  id: string;
  name: string;
  lessons: SpokeProgramLesson[];
}

export type HotspotBadgePosition =
  | 'top-right'
  | 'top-left'
  | 'middle-right'
  | 'center'
  | 'middle-left'
  | 'bottom-right'
  | 'bottom-left';

export interface HotspotItem {
  id: string;
  pageNumber: number; // 1-indexed PDF page number
  x: number; // Percentage 0..100 from left
  y: number; // Percentage 0..100 from top
  width: number; // Percentage 0..100
  height: number; // Percentage 0..100
  title: string;
  badgeLabel?: string;
  showBadgeLabel?: boolean;
  badgePosition?: HotspotBadgePosition;
  kind: HotspotKind;
  indicatorStyle: HotspotIndicatorStyle;
  description?: string;
  images?: HotspotImage[];
  videoUrl?: string;
  audioUrl?: string;
  model3dUrl?: string;
  exercise?: SpokeExerciseLink;
}

export interface FlipbookConfig {
  id: string;
  title: string;
  subtitle?: string;
  author?: string;
  coverUrl?: string;
  direction: ReadingDirection;
  pdfSourceType: 'sample' | 'url' | 'local';
  pdfUrl?: string;
  pdfFileName?: string;
  published?: boolean;
  programId?: string;
  hotspots: HotspotItem[];
  updatedAt: string;
}

export interface BookSummary {
  id: string;
  title: string;
  subtitle?: string;
  author?: string;
  coverUrl?: string;
  pdfUrl: string;
  direction: ReadingDirection;
  published: boolean;
  programId?: string;
  updatedAt: string;
}

export type SocialIconKey =
  | 'whatsapp'
  | 'telegram'
  | 'line'
  | 'youtube'
  | 'instagram'
  | 'twitter'
  | 'tiktok'
  | 'facebook'
  | 'website'
  | 'email';

export interface SocialLinkItem {
  iconKey: SocialIconKey;
  url: string;
  label?: string;
}

export interface SiteSettings {
  siteTitle: string;
  logoUrl: string;
  driveFolderId?: string;
  spokeAppUrl?: string;
  spokeSheetsUrl?: string;
  defaultShowHotspots: boolean;
  defaultDirection: ReadingDirection;
  socialLinks: SocialLinkItem[];
  updatedAt?: string;
}

export interface SubscriberProfile {
  id: string;
  name: string;
  programId: string;
  classroomId: string;
  preferredLang: 'ar' | 'th' | 'en';
  photoUrl?: string;
}

