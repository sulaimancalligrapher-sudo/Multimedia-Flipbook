// Local bridge types keeping src/correction 100% self-contained inside this Flipbook app.
export type {
  CourseClassroom,
  CourseProgram,
  CourseScheduleData,
  VideoLesson,
} from '../../types/flipbook';

export interface WordItem {
  id: string;
  word: string;
  plainWord: string;
  meaning: string;
  category: string;
  lessonSubject: string;
  level?: number;
  imageUrl?: string;
  audioUrl?: string;
  autoReadText?: string;
  makhrajTip: string;
  letterFocus?: string;
  harakat?: string;
  transliteration?: string;
  repeatCount?: number;
}

export interface AdminUserRecord {
  name: string;
  pin: string;
  blocked: boolean;
  accessLevel?: 0 | 1 | 2 | 3;
}

export type MarkingExerciseType = 'writing' | 'pronunciation' | 'video' | 'dictation';
export type MarkingStatus = 'pending' | 'corrected' | 'retry';
export type MarkingPresetScope = 'board' | 'audio' | 'both';
export type MarkingSaveMode =
  | 'full'
  | 'image_only'
  | 'audio_only'
  | 'append_image'
  | 'append_audio'
  | 'append_both';
export type MarkingTargetLang = 'ar' | 'th' | 'en';
export type CloudinaryVideoQuality = 'standard' | 'high' | 'fhd';
export type CloudinaryPlaybackQuality = 'best' | 'good';

export interface MarkingPresetText {
  id: string;
  text: string;
  textTh?: string;
  textEn?: string;
  category?: 'positive' | 'correction' | 'general';
  scope?: MarkingPresetScope;
}

export interface MarkingSticker {
  id: string;
  label: string;
  labelTh?: string;
  labelEn?: string;
  symbol: string;
  imageUrl?: string;
  color?: string;
  kind?: 'positive' | 'correction' | 'stamp';
  scope?: MarkingPresetScope;
}

export interface WatermarkSettings {
  enabled: boolean;
  logoUrl: string;
  opacity: number;
  sizeFactor: number;
  logoPosition: 'bottom-right' | 'bottom-left' | 'top-right' | 'top-left' | 'center';
  textPrefix: string;
  fontSize: number;
  textPosition: 'bottom-left' | 'bottom-right' | 'top-left' | 'top-right' | 'center';
  textBgOpacity: number;
}

export type VideoStorageProvider = 'drive' | 'cloudinary';

export interface MarkingConfig {
  videoStorageProvider?: VideoStorageProvider;
  driveRecordQuality?: CloudinaryVideoQuality;
  cloudinaryCloudName: string;
  cloudinaryUploadPreset: string;
  cloudinaryFolder: string;
  cloudinaryRecordQuality?: CloudinaryVideoQuality;
  cloudinaryPlaybackQuality?: CloudinaryPlaybackQuality;
  teacherTelegramChatId: string;
  notifyTeacherOnSubmission: boolean;
  notifyStudentOnCorrection: boolean;
  portalBaseUrl?: string;
  teacherSubmissionTemplate?: string;
  studentCorrectionTemplate?: string;
  presetTexts?: MarkingPresetText[];
  stickers?: MarkingSticker[];
  watermark?: WatermarkSettings;
}

export interface MarkingMediaFileItem {
  id: string;
  name: string;
  url: string;
  mimeType?: string;
  size?: number;
  createdAt?: string;
  source: 'drive' | 'cloudinary' | 'sheet';
  folderKind?: 'teacher' | 'student';
  mediaKind: 'video' | 'audio' | 'image' | 'pdf' | 'other';
  publicId?: string;
  cloudinaryResourceType?: 'video' | 'image' | 'raw';
  referencedIn?: Array<{
    submissionKey: string;
    studentName: string;
    studentId?: string;
    itemTitle: string;
  }>;
}

export interface TeacherCorrectionRecord {
  id: string;
  submissionKey: string;
  exerciseType: MarkingExerciseType;
  studentId: string;
  studentName: string;
  lessonSubject: string;
  itemTitle: string;
  status: MarkingStatus;
  score?: number;
  ratingLabel?: string;
  notes: string;
  correctedImageUrl?: string;
  additionalImages?: string[];
  teacherAudioUrl?: string;
  teacherAudios?: string[];
  teacherVideoUrl?: string;
  teacherVideos?: string[];
  stickerSymbol?: string;
  stickerLabel?: string;
  imageStatus?: MarkingStatus;
  imageScore?: number | string;
  imageRatingLabel?: string;
  imageNotes?: string;
  imageStickerSymbol?: string;
  imageStickerLabel?: string;
  imageLinks?: string[];
  audioStatus?: MarkingStatus;
  audioScore?: number | string;
  audioRatingLabel?: string;
  audioNotes?: string;
  audioStickerSymbol?: string;
  audioStickerLabel?: string;
  audioLinks?: string[];
  saveMode?: MarkingSaveMode;
  teacherName?: string;
  allowRetry?: boolean;
  updatedAt: string;
  telegramNotified?: boolean;
}

export interface UnifiedMarkingSubmission {
  submissionKey: string;
  exerciseType: MarkingExerciseType;
  studentId: string;
  studentName: string;
  programId?: string;
  programName?: string;
  classroomId?: string;
  classroomName?: string;
  lessonId?: string;
  lessonSubject: string;
  itemTitle: string;
  slotIndex?: number;
  timestamp: string;
  studentScore?: number;
  videoScore?: number;
  answeredQuestions?: Record<string, unknown>;
  studentGrade?: string;
  studentDetails?: string;
  studentImageUrl?: string;
  studentAudioUrl?: string;
  referenceImageUrl?: string;
  referenceAudioUrl?: string;
  referenceAutoReadText?: string;
  correction?: TeacherCorrectionRecord | null;
}

export interface StudentAchievementModuleItem {
  title: string;
  score?: number;
  status?: string;
}

export interface StudentAchievementModule {
  key: 'video' | 'pronunciation' | 'matching' | 'dictation' | 'writing' | 'catch';
  label: string;
  totalLessons: number;
  completedLessons: number;
  pendingLessons: number;
  averageScore: number | null;
  completedItems: StudentAchievementModuleItem[];
  pendingItems: string[];
}

export interface StudentVideoQuizSummaryItem {
  lessonId: string;
  lessonTitle: string;
  topic: string;
  completed: string;
  videoScore: number;
  answeredCount: number;
  totalQuestions: number;
  hasImage: boolean;
  hasAudio: boolean;
  updatedAt: string;
}

export interface StudentAchievementSummary {
  studentId: string;
  studentName: string;
  generatedAt: string;
  videoQuizDetails: StudentVideoQuizSummaryItem[];
  modules: StudentAchievementModule[];
}
