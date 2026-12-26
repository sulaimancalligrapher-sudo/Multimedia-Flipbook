export type ReadingDirection = 'rtl' | 'ltr';

export type HotspotKind =
  | 'rich'
  | 'image'
  | 'video'
  | 'audio'
  | 'quick_audio'
  | 'model3d'
  | 'exercise'
  | 'interactive_video'
  | 'image_homework'
  | 'audio_homework'
  | 'matching'
  | 'dictation'
  | 'pronunciation'
  | 'catch'
  | 'writing'
  | 'spoke_video'
  | 'external_link';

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
  videoLessonId?: string;
  matchingSubjectId?: string;
  matchingExerciseNumber?: number;
  dictationSubjectId?: string;
  dictationExerciseNumber?: number;
  pronunciationSubjectId?: string;
  pronunciationCardNumber?: number;
  catchSubjectId?: string;
  catchExerciseNumber?: number;
  writingSubjectId?: string;
  writingLessonNumber?: number;
  audioUrl?: string;
  audioUrlEn?: string;
  audioUrlTh?: string;
  autoReadText?: string;
  autoReadTextEn?: string;
  autoReadTextTh?: string;
  model3dUrl?: string;
  externalUrl?: string;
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
  studentDriveFolderId?: string;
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

/** 16-column ID registrants row (mirrors spoke-2 schema exactly) */
export interface SubscriberRegistrant {
  id: string;
  name: string;
  status: string; // 'مفعّل' | 'معطّل'
  maxDevices: number;
  devicesJson?: string;
  requireLocation?: boolean;
  directLoginUrl?: string;
  qrImage?: string;
  programId: string;
  telegramDirectUrl?: string;
  telegramQrImage?: string;
  classroomId: string;
  photoUrl?: string;
  handwrittenNameUrl?: string;
  email?: string;
  preferredLang: 'ar' | 'th' | 'en';
}

/** Interactive Video Module (mirrors spoke-2 videoSheets schema exactly) */
export interface VideoTimestampQuestion {
  id: string;
  slotIndex: number;
  time: number; // Seconds from start of video or audio
  question: string;
  image?: string;
  audio?: string;
  options: string[];
  correctAnswer: string;
}

export interface VideoQuestionTranslation {
  question?: string;
  options?: string[];
  correctAnswer?: string;
}

export interface VideoLessonTranslationLocale {
  topic?: string;
  title?: string;
  instruction?: string;
  videoUrl?: string;
  explainSound?: string;
  subtitleUrl?: string;
  uploadTitle?: string;
  keepArabicText?: boolean;
  questions?: Record<string, VideoQuestionTranslation>;
  audioQuestions?: Record<string, VideoQuestionTranslation>;
}

export interface VideoLesson {
  id: string;
  topic: string;
  title: string;
  instruction?: string;
  videoUrl: string;
  explainSound?: string;
  subtitleUrl?: string;
  image?: string;
  showResult: 'نعم' | 'لا';
  allowRecording: 'نعم' | 'لا';
  maxRecordingTime: number;
  audioHomeworkMode?: 'free' | 'verify';
  audioHomeworkPrompt?: string;
  audioHomeworkTarget?: string;
  allowUpload: 'نعم' | 'لا';
  uploadTitle?: string;
  retryCount: number;
  startDate?: string;
  endDate?: string;
  expireAfterDays?: number | string;
  questions: VideoTimestampQuestion[];
  audioQuestions: VideoTimestampQuestion[];
  translations?: {
    en?: VideoLessonTranslationLocale;
    th?: VideoLessonTranslationLocale;
  };
  updatedAt?: string;
}

export interface VideoAnsweredQuestionEntry {
  questionKey: string;
  question: string;
  selectedAnswer: string;
  isCorrect: boolean | null;
  type: 'video' | 'audio';
  answeredAt: string;
}

export interface VideoStudentProgress {
  lessonId: string;
  topic: string;
  title: string;
  completed: 'تم' | 'فيديو_تم' | 'إعادة' | '';
  videoScore: number;
  explainAudioScore: number;
  answeredQuestions: Record<string, VideoAnsweredQuestionEntry>;
  retryResetCount?: number;
  imageLink?: string;
  recordingLink?: string;
  updatedAt?: string;
}

export interface VideoCorrectionEntry {
  lessonTitle: string;
  studentName: string;
  studentId: string;
  imageStatus: string;
  imageScore: string;
  correctedImage: string;
  additionalImages: string[];
  imageDate?: string;
  imageNotes?: string;
  audioStatus: string;
  audioScore: string;
  teacherAudios: string[];
  teacherVideos: string[];
  audioDate?: string;
  audioNotes?: string;
  updatedAt?: string;
}

export interface VideoStudentSubmissionRow {
  studentId: string;
  studentName: string;
  lessonId: string;
  topic: string;
  title: string;
  completed: 'تم' | 'فيديو_تم' | 'إعادة' | '';
  videoScore: number;
  explainAudioScore: number;
  answeredQuestions: Record<string, VideoAnsweredQuestionEntry>;
  retryResetCount?: number;
  imageLink?: string;
  recordingLink?: string;
  updatedAt?: string;
  correction?: VideoCorrectionEntry;
}

/** Word Matching Module (mirrors spoke-2 وصل / answers 2 schema independently) */
export interface MatchingPair {
  id: string;
  rightText: string;
  leftText: string;
}

export interface MatchingExercise {
  id: string;
  exerciseNumber: number;
  questionText: string;
  pairs: MatchingPair[];
  inputMode?: 'voice_only' | 'both';
  durationSeconds?: number;
  lockOnMistake?: boolean;
  showMistakeFeedback?: boolean;
  allowSmartReassign?: boolean;
  allowRetry?: boolean;
  maxRetries?: number;
}

export interface MatchingLessonSubject {
  id: string;
  subjectName: string;
  exercises: MatchingExercise[];
}

export interface MatchingHistoryItem {
  studentId: string;
  studentName: string;
  subjectName: string;
  exerciseNumber: number;
  totalPairs?: number;
  correctCount?: number;
  wrongCount?: number;
  percentage: number;
  formulaString: string;
  completionStatus: string;
  modeDescription?: string;
  updatedAt?: string;
}

/** Programs, Classrooms, Groups & Daily Schedule Module (mirrors spoke-2 schema) */
export type ScheduleLessonType =
  | 'video'
  | 'image_homework'
  | 'audio_homework'
  | 'matching';

export type ProgramColorKey =
  | 'emerald'
  | 'indigo'
  | 'amber'
  | 'rose'
  | 'sky'
  | 'purple';

export type ScheduleDayType = 'lesson' | 'review' | 'exam' | 'attendance';
export type AttendanceSessionMode = 'live' | 'in_person';

export interface ScheduleLessonRef {
  /** Unique identifier: `${exerciseType}::${idOrTopic}` */
  key: string;
  exerciseType: ScheduleLessonType;
  topicName: string;
  lessonId?: string;
  subjectName?: string;
}

export interface CourseGroup {
  id: string;
  name: string;
  description?: string;
  lessons: ScheduleLessonRef[];
  createdAt?: string;
  programId?: string;
}

export interface CourseScheduleDay {
  id: string;
  date: string; // YYYY-MM-DD
  dayType: ScheduleDayType;
  groupIds: string[];
  groupId?: string;
  customTitle?: string;
  notes?: string;
  programId?: string;
  classroomId?: string;
  startTime?: string;
  durationMinutes?: number;
  attendanceMode?: AttendanceSessionMode;
  liveUrl?: string;
  classroomLocation?: string;
}

export interface CourseScheduleSettings {
  lockFutureDays: boolean;
  courseTitle: string;
  defaultStartTime?: string;
  durationMinutes?: number;
  timezone?: string;
  graceMinutes?: number;
  reminderMinutesBefore?: number;
  absenceGraceMinutes?: number;
  autoSendReminders?: boolean;
  autoMarkAbsent?: boolean;
  programStartDate?: string;
  programEndDate?: string;
  archiveDate?: string;
  genWeekdays?: number[];
  genDayType?: ScheduleDayType;
  genGroupsPerDay?: string;
  genMode?: 'replace' | 'append';
  defaultAttendanceMode?: AttendanceSessionMode;
  defaultLiveUrl?: string;
  defaultClassroomLocation?: string;
}

export interface CourseClassroom {
  id: string;
  programId: string;
  name: string;
  description?: string;
  isDefault?: boolean;
  settings: CourseScheduleSettings;
  createdAt?: string;
}

export interface CourseProgram {
  id: string;
  name: string;
  description?: string;
  welcomeTitle?: string;
  welcomeMessage?: string;
  color?: ProgramColorKey;
  isDefault?: boolean;
  settings: CourseScheduleSettings;
  createdAt?: string;
}

export interface CourseCustomSchedulePlan {
  id: string;
  name: string;
  programId: string;
  studentIds: string[];
  studentNames?: Record<string, string>;
  notes?: string;
  enabled?: boolean;
  settings: CourseScheduleSettings;
  days: CourseScheduleDay[];
  createdAt?: string;
  updatedAt?: string;
}

export interface CourseScheduleData {
  programs: CourseProgram[];
  classrooms: CourseClassroom[];
  groups: CourseGroup[];
  days: CourseScheduleDay[];
  customSchedules: CourseCustomSchedulePlan[];
  settings: CourseScheduleSettings;
}

export type TelegramTemplateKey =
  | 'student_welcome'
  | 'student_id_not_found'
  | 'student_disabled'
  | 'student_video_completed'
  | 'student_image_received'
  | 'student_audio_received'
  | 'student_matching_completed'
  | 'student_dictation_completed'
  | 'student_pronunciation_submitted'
  | 'student_catch_completed'
  | 'student_writing_submitted'
  | 'student_homework_graded'
  | 'admin_video_completed'
  | 'admin_image_submitted'
  | 'admin_audio_submitted'
  | 'admin_matching_completed'
  | 'admin_dictation_completed'
  | 'admin_pronunciation_submitted'
  | 'admin_catch_completed'
  | 'admin_writing_submitted'
  | 'admin_homework_submitted';

export interface TelegramTemplateEntry {
  enabled: boolean;
  text: string;
}

export interface TelegramConfig {
  enabled: boolean;
  botToken: string;
  botUsername: string;
  adminChatId: string;
  webhookUrl: string;
  templates: Record<TelegramTemplateKey, TelegramTemplateEntry>;
}

export interface TelegramPublicInfo {
  enabled: boolean;
  botUsername: string;
}

export interface TelegramStudentLink {
  studentId: string;
  studentName: string;
  chatId: string;
  telegramUsername?: string;
  enabled: boolean;
  linkedAt?: string;
  updatedAt?: string;
}

/** Dictation & Reordering Module (standalone: exact spoke-2 horizontal sheets كلمات / answers 3) */
export type DictationExerciseMode = 'arrange_words' | 'arrange_letters' | 'type_dictation';
export type DictationInputMode = 'both' | 'voice_only';

export interface DictationExercise {
  id: string;
  exerciseNumber: number;
  questionText: string;
  imageUrl?: string; // Embedded cleanly in Col "السؤال N" (spoke-2 compatible)
  scrambledPool?: string; // Col "الحروف والكلمات المشتتة N"
  targetText: string; // Col "الإجابة الصحيحة N"
  settingsString?: string; // Col "الإعدادات N"
  inputMode?: DictationInputMode; // 'both' (صوت وفأرة) | 'voice_only' (صوت فقط)
  durationSeconds?: number;
  lockOnMistake?: boolean; // true = لا يمكن التراجع | false = إتاحة المحاولة
  audioUrl?: string;
  hint?: string;
  mode: DictationExerciseMode;
  ignoreDiacritics: boolean;
  allowRetry: boolean;
  maxRetries: number; // -1 = unlimited, 0 = locked, >0 = max attempts
}

export interface DictationLessonSubject {
  id: string;
  subjectName: string;
  exercises: DictationExercise[];
}

export interface DictationHistoryItem {
  studentId: string;
  studentName: string;
  subjectName: string;
  exerciseNumber: number;
  percentage: number;
  formulaString?: string; // Exact spoke-2 cell value in "answers 3" Col "تمرين N"
  studentAnswer: string;
  targetText: string;
  mode: string;
  completionStatus: string;
  updatedAt: string;
}

/** Pronunciation & Vocabulary Module (standalone: exact spoke-2 horizontal sheets الدروس / answers 1) */
export type PronunciationDifficultyLevel = 'easy' | 'medium' | 'hard';

export interface PronunciationCard {
  id: string;
  cardNumber: number;
  category?: string; // Col "الفئة K" (e.g. الكلمة / الحرف / الجملة)
  word: string; // Col "نص الدرس K"
  meaning?: string; // Col "المعنى والتوضيح K"
  makhrajTip?: string; // Col "إرشادات المخرج K"
  autoReadText?: string; // Col "نص للقراءة الآلية K"
  repeatCount?: number; // Col "عدد التكرار K"
  difficultyLevel?: PronunciationDifficultyLevel; // easy (سهل) | medium (متوسط) | hard (متقدم)
  exampleSentence?: string;
  imageUrl?: string; // Col "رابط الصورة K"
  audioUrl?: string; // Col "رابط الصوت K"
  notes?: string;
  maxRecordingSeconds: number; // default 5s (spoke-2)
  allowRetry?: boolean;
  maxRetries?: number; // -1 = unlimited, 0 = disabled, >0 = cap
}

export interface PronunciationLessonSubject {
  id: string;
  subjectName: string;
  cards: PronunciationCard[];
}

export interface PronunciationHistoryItem {
  studentId: string;
  studentName: string;
  subjectName: string;
  cardNumber: number;
  word: string; // Col "الكلمة المستهدفة K"
  spokenText?: string; // Col "النص المنطوق K"
  audioLink: string; // Col "رابط ملف الصوت K"
  selfScore: number; // Col "الدرجة K (%)"
  grade?: string; // Col "التقدير K"
  status: string;
  notes?: string;
  updatedAt: string;
}

/** Catch Challenge AR Module (standalone: exact spoke-2 horizontal sheets صيد / اجابات صيد) */
export type CatchInputMode = 'both' | 'click_only';

export interface CatchExercise {
  id: string;
  exerciseNumber: number;
  questionText: string; // Col "السؤال N" (may embed صورة: ... / صوت: ...)
  imageUrl?: string;
  audioUrl?: string;
  scrambledPool: string; // Col "الحروف والكلمات المشتتة N"
  targetText: string; // Col "الإجابة الصحيحة N"
  settingsString?: string; // Col "الإعدادات N"
  inputMode?: CatchInputMode;
  durationSeconds?: number; // default 30s
  lockOnMistake?: boolean; // true = لا يمكن التراجع | false = إتاحة المحاولة
  hideAr?: boolean; // إخفاء الكاميرا والواقع المعزز AR عن المشترك لهذا التمرين
  speed?: 'slow' | 'normal' | 'fast';
  ignoreDiacritics?: boolean;
  allowRetry?: boolean;
  maxRetries?: number; // -1 = unlimited, 0 = disabled, >0 = cap
}

export interface CatchLessonSubject {
  id: string;
  subjectName: string;
  exercises: CatchExercise[];
}

export interface CatchHistoryItem {
  studentId: string;
  studentName: string;
  subjectName: string;
  exerciseNumber: number;
  percentage: number;
  formulaString?: string; // Exact cell value in "اجابات صيد" Col "تمرين N"
  studentAnswer: string;
  completionStatus: string;
  updatedAt: string;
}

/** Arabic Writing AR Module (standalone: exact spoke-2 horizontal sheets ArabicLessons / answers 4 / AR Rewards) */
export type WritingDifficultyLevel = 'easy' | 'medium' | 'hard';
export type WritingBoardStyle = 'white' | 'dark' | 'green' | 'grid' | 'ar_camera';
export type WritingPenType = 'calligraphy' | 'marker' | 'brush' | 'eraser';
export type WritingHandTrackingMode = 'finger_only' | 'one_hand' | 'two_hands' | 'off';

export interface WritingLessonStep {
  id: string;
  stepNumber: number;
  title: string;
  startX: number; // Normalized [0, 1]
  startY: number; // Normalized [0, 1]
  endX: number;   // Normalized [0, 1]
  endY: number;   // Normalized [0, 1]
  audioHint?: string;
  audioHintEn?: string;
  audioHintTh?: string;
  audioUrl?: string;
  audioUrlEn?: string;
  audioUrlTh?: string;
}

export interface WritingLesson {
  id: string;
  lessonNumber: number;
  category: string; // Col "الدرس i - الفئة"
  imageUrl?: string; // Col "الدرس i - رابط الصورة"
  title: string; // Col "الدرس i - عنوان الصورة"
  autoReadText?: string; // Col "الدرس i - نص للقراءة الالية"
  repeatCount?: number; // Col "الدرس i - عدد التكرار"
  difficultyLevel?: WritingDifficultyLevel; // Col "الدرس i - المستوى" (carries level + flags + retries)
  hideDots?: boolean; // إخفاء نقاط البداية الخضراء والنهاية الحمراء
  hideImage?: boolean; // إخفاء صورة الحرف تماماً (اختبار الذاكرة)
  hideAr?: boolean; // إخفاء وضع الواقع المعزز AR عن المشترك لهذا الدرس
  strokeSteps?: string; // Col "الدرس i - خطوات الحرف" (JSON array of WritingLessonStep or text)
  steps?: WritingLessonStep[];
  maxRetries?: number; // -1 = unlimited, 0 = disabled, >0 = cap
  allowRetry?: boolean;
}

export interface WritingLessonSubject {
  id: string;
  subjectName: string;
  lessons: WritingLesson[];
}

export interface WritingHistoryItem {
  studentId: string;
  studentName: string;
  subjectName: string;
  lessonNumber: number;
  category: string;
  text: string;
  imageLink: string;
  score: number;
  details: string;
  status: string;
  updatedAt: string;
}

export interface ARRewardTier {
  id: string;
  title: string;
  minScore: number;
  maxScore: number;
  presetId?: string;
  imageUrl: string;
  scaleRatio: number;
  offsetYRatio: number;
  enabled: boolean;
}
