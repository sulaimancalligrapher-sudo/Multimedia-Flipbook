// Local bridge types for src/portal (100% self-contained inside Flipbook).
export type { CourseClassroom, CourseProgram, CourseScheduleData } from '../../types/flipbook';

export interface StudentDeviceInfo {
  deviceId: string;
  deviceLabel?: string;
  lastActive?: string;
  ip?: string;
  location?: string;
}

export interface SocialLinkItem {
  id: string;
  label: string;
  url: string;
  icon?: string;
}

export interface HomeCardConfig {
  id: string;
  title: string;
  enabled?: boolean;
  subtitle?: string;
}

export interface AdminUserRecord {
  name: string;
  pin: string;
  blocked: boolean;
  accessLevel?: 0 | 1 | 2 | 3;
}

export interface StudentRegistrant {
  id: string; // رقم المشترك ID
  name: string; // اسم المشترك
  registeredAt?: number;
  status?: 'مفعّل' | 'معطّل' | string; // حالة الحساب
  maxDevices?: number; // الحد الأقصى للأجهزة المسموحة (افتراضي 1)
  devices?: StudentDeviceInfo[]; // الأجهزة المسجلة مع الموقع وتاريخ آخر دخول
  requireLocation?: boolean; // إجبار تحديد الموقع عند الدخول (افتراضي false = مسموح)
  directLoginUrl?: string; // رابط الدخول المباشر
  qrImageUrl?: string; // رابط/صيغة صورة QR
  programId?: string; // معرف البرنامج التدريبي المخصص للطالب
  classroomId?: string; // معرف الفصل / الدفعة المخصصة للطالب داخل البرنامج
  telegramDirectUrl?: string; // رابط الدخول السريع لتيليغرام
  telegramQrImageUrl?: string; // رابط صورة QR للدخول السريع لتيليغرام
  telegramLinked?: boolean; // هل قام الطالب بربط حسابه ببوت تيليغرام
  photoUrl?: string; // رابط الصورة الشخصية للطالب (تظهر في الشهادة)
  handwrittenNameUrl?: string; // رابط صورة اسم الطالب بخط اليد (لإدراجها في نص الشهادة عبر {{صورة_الاسم}})
  email?: string; // البريد الإلكتروني للمشترك (العمود O)
  preferredLang?: 'ar' | 'th' | 'en'; // اللغة المفضلة للطالب (العمود P)
}


export type HomeBlockType = 'announcement' | 'slideshow' | 'video' | 'link';

export interface HomeSlideItem {
  imageUrl: string;
  caption?: string;
  captionTh?: string;
  captionEn?: string;
  linkUrl?: string;
}

export interface HomeContentBlock {
  id: string;
  type: HomeBlockType;
  title: string;
  titleTh?: string;
  titleEn?: string;
  body?: string;
  bodyTh?: string;
  bodyEn?: string;
  mediaUrl?: string;
  linkUrl?: string;
  buttonLabel?: string;
  buttonLabelTh?: string;
  buttonLabelEn?: string;
  badgeText?: string;
  badgeTextTh?: string;
  badgeTextEn?: string;
  accentColor?: 'emerald' | 'indigo' | 'amber' | 'rose' | 'sky';
  slides?: HomeSlideItem[];
  enabled: boolean;
  sortOrder: number;
  programIds?: string[]; // فارغ أو ['all'] = جميع البرامج؛ أو مصفوفة معرفات برامج محددة
}

export interface HomeNavbarControls {
  showLessons: boolean; // افتراضي false (مخفي)
  showVideo: boolean; // افتراضي false (مخفي)
  showSchedule: boolean; // افتراضي true (مسموح)
}

export interface HomeBrandConfig {
  logoUrl?: string; // B2: شعار الشريط العلوي
  title?: string; // B3: عنوان المنصة في الشريط العلوي
  subtitle?: string; // B4: وصف الشريط العلوي
  socialLinks: SocialLinkItem[]; // B8:C17
  card?: HomeCardConfig; // B21:B27: بطاقة الصفحة الرئيسية
  adminUsers?: AdminUserRecord[]; // D2:F31: أسماء الإداريين وأرقام الدخول وحالة المنع
  contentBlocks?: HomeContentBlock[]; // من ورقة "محتوى_الرئيسية"
}


export type PortalSectionType =
  | 'announcement'
  | 'hero'
  | 'about'
  | 'programs'
  | 'gallery'
  | 'videos'
  | 'contact'
  | 'store_slot';

export type PortalSocialIconKey =
  | 'facebook'
  | 'instagram'
  | 'youtube'
  | 'line'
  | 'whatsapp'
  | 'telegram'
  | 'tiktok'
  | 'x'
  | 'globe'
  | 'custom';

export interface PortalSocialChannel {
  id: string;
  appName: string;
  iconKey: PortalSocialIconKey;
  iconUrl?: string;
  url: string;
  enabled: boolean;
  sortOrder: number;
  showInContact?: boolean;
  showInFooter?: boolean;
}

export interface PortalUiTextEntry {
  ar: string;
  en: string;
  th: string;
  visible?: boolean;
}

export type PortalItemActionType =
  | 'none'
  | 'scroll_section'
  | 'external_url'
  | 'open_register'
  | 'open_program_request';

export type PortalProgramCardColorTheme =
  | 'white'
  | 'emerald'
  | 'blue'
  | 'amber'
  | 'violet'
  | 'rose'
  | 'teal'
  | 'orange'
  | 'slate_dark'
  | (string & {});

export interface PortalCustomCardColor {
  id: string;
  label: string;
  bgHex: string;
  accentHex?: string;
  isDark?: boolean;
}

export type PortalProgramEnrollmentMode = 'open' | 'announcement' | 'waitlist';
export type PortalProgramPostStartAction = 'announcement_ended' | 'waitlist_next' | 'keep_open';
export type PortalProgramDurationUnit = 'days' | 'weeks' | 'months';
export type PortalProgramFilterRule =
  | 'all'
  | 'online_live'
  | 'in_person'
  | 'recorded'
  | 'free'
  | 'offers'
  | 'custom';

export interface PortalProgramFilterTab {
  id: string;
  label: string;
  labelEn?: string;
  labelTh?: string;
  rule: PortalProgramFilterRule;
  enabled: boolean;
  sortOrder: number;
}

export interface PortalSectionConfig {
  key: PortalSectionType;
  label: string;
  labelEn?: string;
  labelTh?: string;
  enabled: boolean;
  sortOrder: number;
}

export interface PortalContentItem {
  id: string;
  section: PortalSectionType;
  title: string;
  titleEn?: string;
  titleTh?: string;
  subtitle?: string;
  subtitleEn?: string;
  subtitleTh?: string;
  description: string;
  descriptionEn?: string;
  descriptionTh?: string;
  mediaUrl?: string;
  galleryImages?: string[];
  thumbnailUrl?: string;
  chatThumbnailUrl?: string;
  linkUrl?: string;
  linkLabel?: string;
  linkLabelEn?: string;
  linkLabelTh?: string;
  badgeText?: string;
  badgeTextEn?: string;
  badgeTextTh?: string;
  metaPrimary?: string;
  metaPrimaryEn?: string;
  metaPrimaryTh?: string;
  metaSecondary?: string;
  metaSecondaryEn?: string;
  metaSecondaryTh?: string;
  actionType?: PortalItemActionType;
  slug?: string;
  targetProgramId?: string;
  targetClassroomId?: string;
  targetClassroomName?: string;
  enabled: boolean;
  sortOrder: number;
  // حقول التسويق داخل المتجر والصفحة العامة (تطبق على بطاقات البرامج section === 'programs' كمصدر حقيقة موحد)
  showOnHome?: boolean;
  showInStore?: boolean;
  cardColorTheme?: PortalProgramCardColorTheme;
  price?: number;
  compareAtPrice?: number | null;
  format?: StoreTrainingFormat;
  duration?: string;
  durationEn?: string;
  durationTh?: string;
  durationValue?: string;
  durationUnit?: PortalProgramDurationUnit;
  startDate?: string;
  startDateEn?: string;
  startDateTh?: string;
  instructor?: string;
  instructorEn?: string;
  instructorTh?: string;
  seatsTotal?: number;
  seatsLeft?: number;
  showSeats?: boolean;
  enrollmentMode?: PortalProgramEnrollmentMode;
  postStartAction?: PortalProgramPostStartAction;
  announcementMessage?: string;
  announcementMessageEn?: string;
  announcementMessageTh?: string;
  filterTabIds?: string[];
  syllabus?: string[];
  syllabusEn?: string[];
  syllabusTh?: string[];
  recommendedProductIds?: string[];
}

export interface PortalSettingsConfig {
  academyName: string;
  academyNameEn?: string;
  academyNameTh?: string;
  academyTagline: string;
  academyTaglineEn?: string;
  academyTaglineTh?: string;
  showHeroOverlay?: boolean;
  logoUrl?: string;
  heroTitle: string;
  heroTitleEn?: string;
  heroTitleTh?: string;
  heroSubtitle: string;
  heroSubtitleEn?: string;
  heroSubtitleTh?: string;
  heroMediaUrl?: string;
  announcementEnabled: boolean;
  announcementText: string;
  announcementTextEn?: string;
  announcementTextTh?: string;
  contactEmail: string;
  contactPhone: string;
  contactAddress: string;
  contactHours: string;
  telegramBotUsername: string;
  whatsappUrl?: string;
  socialChannels: PortalSocialChannel[];
  stage1DefaultProgramId: string;
  stage1BannerTitle: string;
  stage1BannerTitleEn?: string;
  stage1BannerTitleTh?: string;
  stage1BannerBody: string;
  stage1BannerBodyEn?: string;
  stage1BannerBodyTh?: string;
  adminNotificationEmail?: string;
  sendStudentWelcomeEmail?: boolean;
  notifyAdminTelegramOnRegister: boolean;
  notifyStudentTelegramOnTransfer: boolean;
  registrationIdMode?: 'random' | 'sequential';
  registrationIdLength?: number;
  showStoreNavSlot: boolean;
  storeSlotTitle: string;
  storeSlotTitleEn?: string;
  storeSlotTitleTh?: string;
  storeSlotNote: string;
  storeSlotNoteEn?: string;
  storeSlotNoteTh?: string;
  uiTexts: Record<string, PortalUiTextEntry>;
  sections: PortalSectionConfig[];
  programFilterTabs?: PortalProgramFilterTab[];
  customCardColors?: PortalCustomCardColor[];
  hiddenPresetCardColors?: string[];
  dismissedSimilarityKeys?: string[];
  blockedDevices?: string[];
  blockedContacts?: BlockedContactEntry[];
  accessShareImageUrl?: string;
  registerShareImageUrl?: string;
}

export interface BlockedContactEntry {
  type: 'phone' | 'email' | 'social';
  value: string;
  displayValue?: string;
  studentName?: string;
  blockedAt?: string;
}

export interface PortalPublicData {
  settings: PortalSettingsConfig;
  items: PortalContentItem[];
}

export type RegistrationQuestionType =
  | 'text'
  | 'textarea'
  | 'number'
  | 'phone'
  | 'email'
  | 'select'
  | 'file'
  | 'social_channels';

export interface RegistrationQuestion {
  id: string;
  label: string;
  labelEn?: string;
  labelTh?: string;
  description?: string;
  descriptionEn?: string;
  descriptionTh?: string;
  type: RegistrationQuestionType;
  required: boolean;
  options?: string[];
  optionsEn?: string[];
  optionsTh?: string[];
  placeholder?: string;
  placeholderEn?: string;
  placeholderTh?: string;
  guideUrl?: string;
  enabled: boolean;
  sortOrder: number;
}

export type RegistrationStage = 'stage1_default' | 'stage2_assigned' | 'paused';

export interface RegistrationAttachment {
  questionId: string;
  questionLabel: string;
  url: string;
}

export interface RegistrationSubmissionRecord {
  rowIndex?: number;
  submittedAt: string;
  registrationId: string;
  studentName: string;
  programId: string;
  programName?: string;
  classroomId?: string;
  classroomName?: string;
  stage: RegistrationStage;
  status: string;
  telegramUsername?: string;
  email?: string;
  phone?: string;
  preferredLang?: 'ar' | 'th' | 'en';
  answers: Record<string, string>;
  attachments: RegistrationAttachment[];
  adminNotes?: string;
  deviceId?: string;
  location?: string;
}

export type ProgramRequestStatus = 'pending' | 'approved' | 'rejected';

export interface ProgramRequestRecord {
  rowIndex?: number;
  requestId: string;
  requestedAt: string;
  registrationId: string;
  studentName: string;
  currentProgramId?: string;
  targetProgramCardId: string;
  targetProgramTitle: string;
  targetProgramId?: string;
  targetClassroomId?: string;
  targetClassroomName?: string;
  status: ProgramRequestStatus;
  statusLabel: string;
  studentNote?: string;
  adminNotes?: string;
  // بيانات إضافية عند التسجيل من المتجر (مدفوع أو مجاني)
  phone?: string;
  telegramUsername?: string;
  email?: string;
  paymentMethod?: 'cod' | 'bank_transfer' | 'free';
  bankReference?: string;
  pricePaid?: number;
  source?: 'portal' | 'store';
  isWaitlist?: boolean;
}

// =========================================================================
// أنواع المتجر الإلكتروني (Storefront & Store Admin - متجر_*)
// =========================================================================


// Minimal Store stub types (Store tab is intentionally hidden until added later)
export type StoreOrderStatus = 'pending' | 'confirmed' | 'shipped' | 'delivered' | 'cancelled';
export type StorePaymentMethod = 'direct_contact' | 'cod' | 'bank_transfer' | 'cash';
export type StoreCouponDiscountType = 'percent' | 'fixed';
export type StoreTrainingFormat = 'online_live' | 'in_person' | 'recorded';

export type StoreOrderContactChannelType = 'line' | 'whatsapp' | 'telegram' | 'facebook';
export type StoreFeatureCardIcon =
  | 'truck'
  | 'graduation'
  | 'message'
  | 'sparkles'
  | 'shield'
  | 'award'
  | 'clock'
  | 'package'
  | 'star'
  | 'globe';

export interface StoreFeatureCard {
  id: string;
  icon: StoreFeatureCardIcon;
  title: string;
  title_th?: string;
  title_en?: string;
  description: string;
  description_th?: string;
  description_en?: string;
  is_active?: boolean;
}

export interface StoreSubscriberDiscountConfig {
  enabled: boolean;
  discount_type: StoreCouponDiscountType;
  discount_value: number;
  min_order: number;
  min_order_scope?: 'eligible_items' | 'order_subtotal';
  product_ids?: string[];
  free_shipping?: boolean;
  max_uses: number;
  used_count: number;
  expires_at: string;
}

export interface StoreProductVariantOption {
  label: string;
  label_th?: string;
  label_en?: string;
  price?: number | null;
  stock?: number | null;
  image_url?: string;
}

export interface StoreProductCustomOption {
  id: string;
  label: string;
  label_th?: string;
  label_en?: string;
  fee: number;
  note?: string;
  note_th?: string;
  note_en?: string;
  requires_input?: boolean;
  required?: boolean;
  max_length?: number;
}

export interface StoreCartCustomSelection {
  id: string;
  label: string;
  fee: number;
  input_text?: string;
}

export interface StoreSettings {
  store_name: string;
  store_name_th?: string;
  store_name_en?: string;
  store_logo_url?: string;
  store_tagline?: string;
  store_tagline_th?: string;
  store_tagline_en?: string;
  currency: string;
  default_delivery_fee: number;
  free_shipping_min: number;
  whatsapp: string;
  telegram_username: string;
  line_url?: string;
  bank_name: string;
  bank_account_name: string;
  bank_iban: string;
  cod_enabled: boolean;
  bank_transfer_enabled: boolean;
  announcement_text: string;
  announcement_text_th?: string;
  announcement_text_en?: string;
  ui_translations_json?: string;
  feature_cards_json?: string;
  subscriber_discount_json?: string;
  privacy_policy_text?: string;
  privacy_policy_text_th?: string;
  privacy_policy_text_en?: string;
  notify_telegram_on_order: boolean;
  show_in_public_portal?: boolean;
}

export interface StoreCategory {
  id: string;
  name: string;
  name_th?: string;
  name_en?: string;
  slug: string;
  image_url: string;
  sort_order: number;
  is_active: boolean;
}

export interface StoreProduct {
  id: string;
  category_id: string;
  name: string;
  name_th?: string;
  name_en?: string;
  sku: string;
  description: string;
  description_th?: string;
  description_en?: string;
  price: number;
  cost_price?: number | null;
  compare_at_price: number | null;
  stock: number;
  image_url: string;
  gallery_urls: string[];
  video_url?: string;
  variants: StoreProductVariantOption[];
  custom_text_enabled?: boolean;
  custom_text_label?: string;
  custom_text_label_th?: string;
  custom_text_label_en?: string;
  custom_text_required?: boolean;
  custom_text_max_length?: number;
  custom_text_fee?: number;
  custom_options?: StoreProductCustomOption[];
  sort_order?: number;
  promo_enabled?: boolean;
  promo_price?: number | null;
  promo_starts_at?: string;
  promo_ends_at?: string;
  promo_show_countdown?: boolean;
  promo_label?: string;
  promo_label_th?: string;
  promo_label_en?: string;
  is_featured: boolean;
  show_on_home?: boolean;
  free_shipping?: boolean;
  animate_image?: boolean;
  is_active: boolean;
  created_at: string;
}

export interface StoreBanner {
  id: string;
  title: string;
  title_th?: string;
  title_en?: string;
  subtitle: string;
  subtitle_th?: string;
  subtitle_en?: string;
  image_url: string;
  slides?: string[];
  animate_slides?: boolean;
  starts_at?: string;
  ends_at?: string;
  primary_btn_label?: string;
  primary_btn_label_th?: string;
  primary_btn_label_en?: string;
  secondary_btn_label?: string;
  secondary_btn_label_th?: string;
  secondary_btn_label_en?: string;
  link_url: string;
  sort_order: number;
  is_primary?: boolean;
  is_active: boolean;
}

export interface StoreCityZone {
  id: string;
  name: string;
  name_th?: string;
  name_en?: string;
  delivery_fee: number;
  estimated_days: string;
  estimated_days_th?: string;
  estimated_days_en?: string;
  free_shipping_min: number;
  is_active: boolean;
}

export interface StoreCoupon {
  id: string;
  code: string;
  discount_type: StoreCouponDiscountType;
  discount_value: number;
  min_order: number;
  min_order_scope?: 'eligible_items' | 'order_subtotal';
  product_ids?: string[];
  free_shipping?: boolean;
  max_uses: number;
  used_count: number;
  expires_at: string;
  is_active: boolean;
}

export interface StoreOrderItem {
  product_id: string;
  name: string;
  sku: string;
  variant: string;
  custom_text?: string;
  custom_fee?: number;
  qty: number;
  unit_price: number;
  cost_price?: number | null;
  line_total: number;
}

export interface StoreOrder {
  id: string;
  created_at: string;
  customer_name: string;
  customer_phone: string;
  customer_city: string;
  customer_address: string;
  telegram_username: string;
  payment_method: StorePaymentMethod;
  bank_reference: string;
  coupon_code: string;
  discount_amount: number;
  subscriber_id?: string;
  subscriber_discount?: number;
  admin_discount?: number;
  admin_discount_reason?: string;
  order_source?: 'online' | 'pos';
  cashier_name?: string;
  amount_paid?: number;
  change_given?: number;
  contact_channels?: Partial<Record<StoreOrderContactChannelType, string>>;
  is_hidden?: boolean;
  items: StoreOrderItem[];
  subtotal: number;
  delivery_fee: number;
  total: number;
  status: StoreOrderStatus;
  notes: string;
}

export interface StoreExpense {
  id: string;
  date: string;
  category: string;
  description: string;
  amount: number;
  recorded_by?: string;
  created_at: string;
}

export interface StoreCartEntry {
  key: string;
  product: StoreProduct;
  variant: string;
  custom_text?: string;
  custom_fee?: number;
  custom_selections?: StoreCartCustomSelection[];
  qty: number;
}

export interface StorePublicData {
  settings: StoreSettings;
  categories: StoreCategory[];
  products: StoreProduct[];
  banners: StoreBanner[];
  cities: StoreCityZone[];
  coupons: StoreCoupon[];
  orders: StoreOrder[];
  expenses?: StoreExpense[];
}

// =========================
// TEACHER MARKING & BATCH CORRECTION MODULE (التصحيح والمتابعة)
// =========================
