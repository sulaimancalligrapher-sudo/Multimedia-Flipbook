import type {
  HomeBlockType,
  HomeContentBlock,
  HomeNavbarControls,
  HomeSlideItem,
} from './types';
export { sanitizeExternalUrl } from './portalApi';
import { callGoogleSheetsPost, fetchPortalGet } from './portalApi';

const STORAGE_KEY_HOME_CONTENT = 'flipbook_home_content_blocks_v1';
const STORAGE_KEY_HOME_NAVBAR_CONTROLS = 'flipbook_home_navbar_controls_v1';
const STORAGE_KEY_HOME_UI_TEXTS = 'flipbook_home_ui_texts_v1';
const STORAGE_KEY_HOME_LAYOUT = 'flipbook_home_layout_config_v1';
export const NAVBAR_CONTROLS_BLOCK_ID = '__system_navbar_controls__';
export const HOME_UI_TEXTS_BLOCK_ID = '__system_home_ui_texts__';
export const HOME_LAYOUT_CONFIG_BLOCK_ID = '__system_home_layout__';
export const VIDEO_UI_TEXTS_BLOCK_ID = '__system_video_ui_texts__';
export const BOOK_META_BLOCK_ID = '__system_book_meta__';
export const EXERCISE_TR_BLOCK_PREFIX = '__system_ex_tr_';

export function isSystemHomeBlockId(id: string): boolean {
  return (
    id === NAVBAR_CONTROLS_BLOCK_ID ||
    id === HOME_UI_TEXTS_BLOCK_ID ||
    id === HOME_LAYOUT_CONFIG_BLOCK_ID ||
    id === VIDEO_UI_TEXTS_BLOCK_ID ||
    id === BOOK_META_BLOCK_ID ||
    id.startsWith(EXERCISE_TR_BLOCK_PREFIX)
  );
}

export type HomeSectionId = 'welcome' | 'content' | 'library';
export type LibraryGroupId = 'program' | 'students' | 'general';

export interface HomeLayoutConfig {
  sectionOrder: HomeSectionId[];
  showWelcomeCard: boolean;
  showContentBlocks: boolean;
  showLibrarySection: boolean;
  showCorrectionsButton: boolean;
  showPublicPortalButton: boolean;
  libraryGroupOrder: LibraryGroupId[];
  visibleLibraryGroups: Record<LibraryGroupId, boolean>;
  libraryDisplayMode: 'grid' | 'compact';
  libraryColumns: 3 | 4;
  bookOrder: string[];
  libraryHeading: string;
  librarySubheading: string;
}

export const DEFAULT_HOME_LAYOUT_CONFIG: HomeLayoutConfig = {
  sectionOrder: ['welcome', 'content', 'library'],
  showWelcomeCard: true,
  showContentBlocks: true,
  showLibrarySection: true,
  showCorrectionsButton: true,
  showPublicPortalButton: true,
  libraryGroupOrder: ['program', 'students', 'general'],
  visibleLibraryGroups: {
    program: true,
    students: true,
    general: true,
  },
  libraryDisplayMode: 'grid',
  libraryColumns: 4,
  bookOrder: [],
  libraryHeading: 'الإصدارات التفاعلية',
  librarySubheading: 'اختر الكتاب لفتح الصفحات التفاعلية مع الشروحات والوسائط والتمارين.',
};

export type HomeUiTextEntry = { ar: string; th: string; en: string };
export type HomeUiTextsMap = Record<string, HomeUiTextEntry>;

export const HOME_UI_TEXT_METADATA: { key: string; labelAr: string; group?: string }[] = [
  { key: 'welcome_greeting_student', labelAr: 'كلمة الترحيب قبل اسم الطالب (مثال: مرحباً)', group: 'بطاقة الترحيب' },
  { key: 'welcome_greeting_guest', labelAr: 'عبارة الترحيب للزائر (قبل تسجيل الدخول)', group: 'بطاقة الترحيب' },
  { key: 'welcome_stage1_badge', labelAr: 'شارة المرحلة التمهيدية في البطاقة', group: 'بطاقة الترحيب' },
  { key: 'welcome_check_upgrade_btn', labelAr: 'زر «تحقق من الترقية»', group: 'أزرار بطاقة الترحيب' },
  { key: 'welcome_program_ended', labelAr: 'تنبيه انتهاء البرنامج وإخفاء الجدول', group: 'بطاقة الترحيب' },
  { key: 'welcome_live_inperson', labelAr: 'تنبيه الحضور المباشر في الفصل', group: 'بطاقة الترحيب' },
  { key: 'welcome_live_online', labelAr: 'تنبيه حصة البث المباشر', group: 'بطاقة الترحيب' },
  { key: 'welcome_enter_live_btn', labelAr: 'زر «دخول البث» المباشر', group: 'أزرار بطاقة الترحيب' },
  { key: 'welcome_login_checkin_btn', labelAr: 'زر «دخول وتأكيد الحضور»', group: 'أزرار بطاقة الترحيب' },
  { key: 'welcome_checked_in_badge', labelAr: 'شارة «تم تأكيد الحضور ✓»', group: 'بطاقة الترحيب' },
  { key: 'welcome_checkin_btn', labelAr: 'زر «تأكيد الحضور»', group: 'أزرار بطاقة الترحيب' },
  { key: 'welcome_checkin_late_btn', labelAr: 'زر «تأكيد الحضور (متأخر)»', group: 'أزرار بطاقة الترحيب' },
  { key: 'welcome_checkin_saving', labelAr: 'نص زر «جاري التأكيد...»', group: 'أزرار بطاقة الترحيب' },
  { key: 'welcome_today_lessons_btn', labelAr: 'زر «درس اليوم»', group: 'أزرار بطاقة الترحيب' },
  { key: 'welcome_schedule_btn', labelAr: 'زر «الجدول»', group: 'أزرار بطاقة الترحيب' },
  { key: 'welcome_teacher_corrections_btn', labelAr: 'زر «تصحيحات المعلم»', group: 'أزرار بطاقة الترحيب' },
  { key: 'welcome_telegram_link_btn', labelAr: 'زر «ربط تيليغرام»', group: 'أزرار بطاقة الترحيب' },
  { key: 'welcome_lessons_count_suffix', labelAr: 'كلمة عدد الدروس', group: 'بطاقة الترحيب' },
  { key: 'welcome_no_lessons_today', labelAr: 'رسالة عدم وجود دروس مجدولة لليوم', group: 'بطاقة الترحيب' },
  { key: 'welcome_att_present', labelAr: 'حالة الحضور: حاضر', group: 'بطاقة الترحيب' },
  { key: 'welcome_att_late', labelAr: 'حالة الحضور: متأخر', group: 'بطاقة الترحيب' },
  { key: 'welcome_att_very_late', labelAr: 'حالة الحضور: متأخر جداً', group: 'بطاقة الترحيب' },
  { key: 'welcome_att_absent', labelAr: 'حالة الحضور: غائب', group: 'بطاقة الترحيب' },
  { key: 'open_link', labelAr: 'نص زر الرابط الافتراضي', group: 'بطاقات المحتوى' },
  { key: 'details_btn', labelAr: 'نص زر التفاصيل الافتراضي', group: 'بطاقات المحتوى' },
  { key: 'watch_open_link', labelAr: 'نص زر مشاهدة / فتح الرابط', group: 'بطاقات المحتوى' },
  { key: 'intro_video_title', labelAr: 'عنوان افتراضي للفيديو التعريفي', group: 'بطاقات المحتوى' },
  { key: 'prev_slide', labelAr: 'وصف زر الشريحة السابقة', group: 'بطاقات المحتوى' },
  { key: 'next_slide', labelAr: 'وصف زر الشريحة التالية', group: 'بطاقات المحتوى' },
  { key: 'slide_alt_fallback', labelAr: 'النص البديل لصورة العرض', group: 'بطاقات المحتوى' },
  { key: 'home_subscriber_label', labelAr: 'عنوان «الصفحة الرئيسية للمشترك»', group: 'الصفحة الرئيسية والمكتبة' },
  { key: 'home_calendar_btn', labelAr: 'زر «تقويم دروسي»', group: 'الصفحة الرئيسية والمكتبة' },
  { key: 'home_public_portal_btn', labelAr: 'زر «الصفحة العامة»', group: 'الصفحة الرئيسية والمكتبة' },
  { key: 'home_logout_btn', labelAr: 'زر «خروج»', group: 'الصفحة الرئيسية والمكتبة' },
  { key: 'library_heading_default', labelAr: 'العنوان الافتراضي للمكتبة', group: 'الصفحة الرئيسية والمكتبة' },
  { key: 'library_search_placeholder', labelAr: 'نص خانة البحث في الكتب', group: 'الصفحة الرئيسية والمكتبة' },
  { key: 'library_open_book_btn', labelAr: 'زر «فتح الكتاب»', group: 'الصفحة الرئيسية والمكتبة' },
  { key: 'library_read_now_btn', labelAr: 'زر «اقرأ الكتاب الآن»', group: 'الصفحة الرئيسية والمكتبة' },
  { key: 'library_filter_all', labelAr: 'فلتر «الكل»', group: 'الصفحة الرئيسية والمكتبة' },
  { key: 'library_filter_rtl', labelAr: 'فلتر «عربي»', group: 'الصفحة الرئيسية والمكتبة' },
  { key: 'library_filter_ltr', labelAr: 'فلتر «إنجليزي»', group: 'الصفحة الرئيسية والمكتبة' },
  { key: 'library_no_results', labelAr: 'رسالة عدم وجود كتب مطابقة', group: 'الصفحة الرئيسية والمكتبة' },
  { key: 'library_show_all_btn', labelAr: 'زر «عرض جميع الكتب»', group: 'الصفحة الرئيسية والمكتبة' },
  { key: 'library_group_program', labelAr: 'عنوان رف كتب البرنامج', group: 'أرفف المكتبة' },
  { key: 'library_group_students', labelAr: 'عنوان رف كتب المشترك المخصصة', group: 'أرفف المكتبة' },
  { key: 'library_group_general', labelAr: 'عنوان رف الكتب العامة', group: 'أرفف المكتبة' },
];

export const DEFAULT_HOME_UI_TEXTS: HomeUiTextsMap = {
  welcome_greeting_student: { ar: 'مرحباً', th: 'สวัสดี', en: 'Welcome,' },
  welcome_greeting_guest: { ar: 'مرحباً بك', th: 'ยินดีต้อนรับ', en: 'Welcome' },
  welcome_stage1_badge: { ar: 'مرحلة تمهيدية', th: 'ขั้นแนะนำเบื้องต้น', en: 'Introductory Stage' },
  welcome_check_upgrade_btn: { ar: 'تحقق من الترقية', th: 'ตรวจสอบการอัปเกรด', en: 'Check Promotion' },
  welcome_program_ended: { ar: 'تم إنهاء البرنامج وإخفاء الجدول والدروس', th: 'สิ้นสุดหลักสูตรแล้ว', en: 'Program ended' },
  welcome_live_inperson: { ar: 'الحصة المباشرة في الفصل', th: 'เรียนสดในห้องเรียน', en: 'In-person live class' },
  welcome_live_online: { ar: 'حصة البث المباشر', th: 'เรียนออนไลน์สด', en: 'Online live class' },
  welcome_enter_live_btn: { ar: 'دخول البث', th: 'เข้าห้องเรียนสด', en: 'Join Live' },
  welcome_live_now_badge: { ar: 'بث مباشر الآن', th: 'กำลังถ่ายทอดสด', en: 'Live Now' },
  welcome_join_live_btn: { ar: 'دخول البث المباشر', th: 'เข้าห้องเรียนสด', en: 'Join Live Class' },
  welcome_login_checkin_btn: { ar: 'دخول وتأكيد الحضور', th: 'เข้าสู่ระบบและเช็คชื่อ', en: 'Log In & Check In' },
  welcome_checked_in_badge: { ar: 'تم تأكيد الحضور ✓', th: 'เช็คชื่อเข้าเรียนแล้ว ✓', en: 'Attendance Confirmed ✓' },
  welcome_checkin_btn: { ar: 'تأكيد الحضور', th: 'ยืนยันการเข้าเรียน', en: 'Check In' },
  welcome_checkin_late_btn: { ar: 'تأكيد الحضور (متأخر)', th: 'ยืนยันการเข้าเรียน (สาย)', en: 'Check In (Late)' },
  welcome_checkin_saving: { ar: 'جاري التأكيد...', th: 'กำลังบันทึก...', en: 'Confirming...' },
  welcome_today_lessons_btn: { ar: 'درس اليوم', th: 'บทเรียนวันนี้', en: "Today's Lesson" },
  welcome_schedule_btn: { ar: 'الجدول', th: 'ตารางเรียน', en: 'Schedule' },
  welcome_teacher_corrections_btn: { ar: 'تصحيحات المعلم', th: 'การตรวจงานจากครู', en: 'Teacher Corrections' },
  welcome_telegram_link_btn: { ar: 'ربط تيليغرام', th: 'เชื่อมต่อ Telegram', en: 'Link Telegram' },
  welcome_lessons_count_suffix: { ar: 'دروس', th: 'บทเรียน', en: 'lessons' },
  welcome_no_lessons_today: { ar: 'لا توجد دروس مجدولة لهذا اليوم.', th: 'ไม่มีบทเรียนในตารางสำหรับวันนี้', en: 'No scheduled lessons for today.' },
  welcome_att_present: { ar: 'حاضر', th: 'มาเรียน', en: 'Present' },
  welcome_att_late: { ar: 'متأخر', th: 'มาสาย', en: 'Late' },
  welcome_att_very_late: { ar: 'متأخر جداً', th: 'สายมาก', en: 'Very Late' },
  welcome_att_absent: { ar: 'غائب', th: 'ขาดเรียน', en: 'Absent' },
  open_link: { ar: 'فتح الرابط', th: 'เปิดลิงก์', en: 'Open Link' },
  details_btn: { ar: 'التفاصيل', th: 'รายละเอียด', en: 'Details' },
  watch_open_link: { ar: 'مشاهدة / فتح الرابط', th: 'รับชม / เปิดลิงก์', en: 'Watch / Open Link' },
  intro_video_title: { ar: 'فيديو تعريفي', th: 'วิดีโอแนะนำ', en: 'Intro Video' },
  prev_slide: { ar: 'الشريحة السابقة', th: 'สไลด์ก่อนหน้า', en: 'Previous slide' },
  next_slide: { ar: 'الشريحة التالية', th: 'สไลด์ถัดไป', en: 'Next slide' },
  slide_alt_fallback: { ar: 'صورة العرض', th: 'ภาพสไลด์', en: 'Slide image' },
  home_subscriber_label: { ar: 'الصفحة الرئيسية للمشترك', th: 'หน้าหลักสำหรับนักเรียน', en: 'Subscriber Home' },
  home_calendar_btn: { ar: 'تقويم دروسي', th: 'ตารางเรียนของฉัน', en: 'My Lesson Calendar' },
  home_public_portal_btn: { ar: 'الصفحة العامة', th: 'หน้าหลักทั่วไป', en: 'Public Portal' },
  home_logout_btn: { ar: 'خروج', th: 'ออกจากระบบ', en: 'Log Out' },
  library_heading_default: { ar: 'مكتبة الكتب التفاعلية', th: 'ห้องสมุดหนังสือเชิงโต้ตอบ', en: 'Interactive Library' },
  library_search_placeholder: { ar: 'ابحث عن كتاب أو مؤلف...', th: 'ค้นหาหนังสือหรือผู้แต่ง...', en: 'Search book or author...' },
  library_open_book_btn: { ar: 'فتح الكتاب', th: 'เปิดหนังสือ', en: 'Open Book' },
  library_read_now_btn: { ar: 'اقرأ الكتاب الآن', th: 'อ่านหนังสือเลย', en: 'Read Now' },
  library_filter_all: { ar: 'الكل', th: 'ทั้งหมด', en: 'All' },
  library_filter_rtl: { ar: 'عربي', th: 'อาหรับ', en: 'Arabic' },
  library_filter_ltr: { ar: 'إنجليزي', th: 'อังกฤษ', en: 'English' },
  library_no_results: { ar: 'لا توجد كتب مطابقة للبحث الحالي', th: 'ไม่พบหนังสือที่ตรงกับการค้นหา', en: 'No books match your search' },
  library_show_all_btn: { ar: 'عرض جميع الكتب', th: 'แสดงหนังสือทั้งหมด', en: 'Show All Books' },
  library_group_program: { ar: 'كتب البرنامج التدريبي', th: 'หนังสือประจำหลักสูตร', en: 'Program Books' },
  library_group_students: { ar: 'كتب مخصّصة لك', th: 'หนังสือเฉพาะสำหรับคุณ', en: 'Assigned Books' },
  library_group_general: { ar: 'المكتبة العامة', th: 'ห้องสมุดทั่วไป', en: 'General Library' },
};

export const DEFAULT_HOME_NAVBAR_CONTROLS: HomeNavbarControls = {
  showLessons: false,
  showVideo: false,
  showSchedule: true,
};

export function getHomeUiText(
  uiTexts: HomeUiTextsMap | undefined,
  key: string,
  lang: 'ar' | 'th' | 'en' = 'ar'
): string {
  const entry = (uiTexts && uiTexts[key]) || DEFAULT_HOME_UI_TEXTS[key];
  if (!entry) return '';
  if (lang === 'th') return (entry.th || entry.ar || '').trim();
  if (lang === 'en') return (entry.en || entry.ar || '').trim();
  return (entry.ar || '').trim();
}

export function normalizeHomeUiTexts(raw?: unknown): HomeUiTextsMap {
  const merged: HomeUiTextsMap = {};
  for (const key of Object.keys(DEFAULT_HOME_UI_TEXTS)) {
    merged[key] = { ...DEFAULT_HOME_UI_TEXTS[key] };
  }
  if (raw && typeof raw === 'object') {
    for (const [k, v] of Object.entries(raw as Record<string, any>)) {
      if (!v || typeof v !== 'object') continue;
      const base = merged[k] || { ar: '', th: '', en: '' };
      merged[k] = {
        ar: v.ar !== undefined ? String(v.ar) : base.ar,
        th: v.th !== undefined ? String(v.th) : base.th,
        en: v.en !== undefined ? String(v.en) : base.en,
      };
    }
  }
  return merged;
}

export function getLocalHomeUiTexts(): HomeUiTextsMap {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_HOME_UI_TEXTS);
    if (!raw) return normalizeHomeUiTexts();
    return normalizeHomeUiTexts(JSON.parse(raw));
  } catch {
    return normalizeHomeUiTexts();
  }
}

export function saveLocalHomeUiTexts(texts: HomeUiTextsMap): void {
  try {
    localStorage.setItem(STORAGE_KEY_HOME_UI_TEXTS, JSON.stringify(normalizeHomeUiTexts(texts)));
  } catch {}
}

export function normalizeHomeContentBlocks(rawList: any[]): HomeContentBlock[] {
  if (!Array.isArray(rawList)) return [];
  return rawList
    .filter(
      (b) =>
        b &&
        (isSystemHomeBlockId(String(b.id || '').trim()) ||
          b.title ||
          b.body ||
          b.mediaUrl ||
          b.linkUrl ||
          (Array.isArray(b.slides) && b.slides.length > 0))
    )
    .map((b, idx) => {
      const bid = String(b.id || `home_blk_${idx + 1}`).trim();
      const isSystem = isSystemHomeBlockId(bid);
      const rawType = String(b.type || 'announcement').trim().toLowerCase();
      const type: HomeBlockType =
        rawType === 'slideshow' || rawType === 'video' || rawType === 'link'
          ? (rawType as HomeBlockType)
          : 'announcement';
      const rawColor = String(b.accentColor || 'emerald').trim();
      const accentColor: HomeContentBlock['accentColor'] =
        rawColor === 'indigo' || rawColor === 'amber' || rawColor === 'rose' || rawColor === 'sky'
          ? rawColor
          : 'emerald';
      const slides: HomeSlideItem[] = Array.isArray(b.slides)
        ? b.slides
            .filter((sl: any) => sl && sl.imageUrl)
            .map((sl: any) => ({
              imageUrl: String(sl.imageUrl || '').trim(),
              caption: sl.caption ? String(sl.caption).trim() : '',
              captionTh: sl.captionTh ? String(sl.captionTh).trim() : '',
              captionEn: sl.captionEn ? String(sl.captionEn).trim() : '',
              linkUrl: sl.linkUrl ? String(sl.linkUrl).trim() : '',
            }))
        : [];
      const parseProgramIds = (raw: unknown): string[] => {
        if (Array.isArray(raw)) {
          return raw.map((v) => String(v || '').trim()).filter((v) => v && v !== 'all' && v !== 'الكل');
        }
        if (typeof raw === 'string' && raw.trim()) {
          const s = raw.trim();
          if (s === 'all' || s === 'الكل') return [];
          if (s.startsWith('[')) {
            try {
              const arr = JSON.parse(s);
              if (Array.isArray(arr)) {
                return arr.map((v) => String(v || '').trim()).filter((v) => v && v !== 'all' && v !== 'الكل');
              }
            } catch {}
          }
          return s.split(',').map((v) => v.trim()).filter((v) => v && v !== 'all' && v !== 'الكل');
        }
        return [];
      };
      return {
        id: bid,
        type,
        title: String(b.title || '').trim(),
        titleTh: b.titleTh ? String(b.titleTh).trim() : '',
        titleEn: b.titleEn ? String(b.titleEn).trim() : '',
        body: b.body ? String(b.body).trim() : '',
        bodyTh: b.bodyTh ? String(b.bodyTh).trim() : '',
        bodyEn: b.bodyEn ? String(b.bodyEn).trim() : '',
        mediaUrl: b.mediaUrl ? String(b.mediaUrl).trim() : '',
        linkUrl: b.linkUrl ? String(b.linkUrl).trim() : '',
        buttonLabel: b.buttonLabel ? String(b.buttonLabel).trim() : '',
        buttonLabelTh: b.buttonLabelTh ? String(b.buttonLabelTh).trim() : '',
        buttonLabelEn: b.buttonLabelEn ? String(b.buttonLabelEn).trim() : '',
        badgeText: b.badgeText ? String(b.badgeText).trim() : '',
        badgeTextTh: b.badgeTextTh ? String(b.badgeTextTh).trim() : '',
        badgeTextEn: b.badgeTextEn ? String(b.badgeTextEn).trim() : '',
        accentColor,
        slides,
        enabled: isSystem
          ? false
          : !(b.enabled === false || String(b.enabled).toLowerCase() === 'false' || String(b.enabled) === '0'),
        sortOrder: isSystem ? 9999 : Number.isFinite(Number(b.sortOrder)) ? Number(b.sortOrder) : idx + 1,
        programIds: isSystem ? [] : parseProgramIds(b.programIds),
      };
    })
    .sort((a, b) => a.sortOrder - b.sortOrder);
}

export function getLocalHomeNavbarControls(): HomeNavbarControls {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_HOME_NAVBAR_CONTROLS);
    if (!raw) return { ...DEFAULT_HOME_NAVBAR_CONTROLS };
    const parsed = JSON.parse(raw);
    return {
      showLessons: parsed.showLessons === true,
      showVideo: parsed.showVideo === true,
      showSchedule: parsed.showSchedule !== false,
    };
  } catch {
    return { ...DEFAULT_HOME_NAVBAR_CONTROLS };
  }
}

export function saveLocalHomeNavbarControls(controls: HomeNavbarControls): void {
  try {
    localStorage.setItem(STORAGE_KEY_HOME_NAVBAR_CONTROLS, JSON.stringify(controls));
  } catch {}
}

export function extractHomeNavbarControls(blocks: HomeContentBlock[]): HomeNavbarControls {
  const sys = blocks.find((b) => b.id === NAVBAR_CONTROLS_BLOCK_ID);
  if (sys?.body) {
    try {
      const parsed = JSON.parse(sys.body);
      return {
        showLessons: parsed.showLessons === true,
        showVideo: parsed.showVideo === true,
        showSchedule: parsed.showSchedule !== false,
      };
    } catch {}
  }
  return getLocalHomeNavbarControls();
}

export function extractHomeUiTexts(blocks: HomeContentBlock[]): HomeUiTextsMap {
  const sys = blocks.find((b) => b.id === HOME_UI_TEXTS_BLOCK_ID);
  if (sys?.body) {
    try {
      const normalized = normalizeHomeUiTexts(JSON.parse(sys.body));
      saveLocalHomeUiTexts(normalized);
      return normalized;
    } catch {}
  }
  return getLocalHomeUiTexts();
}

export function normalizeHomeLayoutConfig(raw?: unknown): HomeLayoutConfig {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, any>) : {};
  const validSections: HomeSectionId[] = ['welcome', 'content', 'library'];
  const rawSecOrder: HomeSectionId[] = Array.isArray(obj.sectionOrder)
    ? obj.sectionOrder.filter((s: any): s is HomeSectionId => validSections.includes(s))
    : [];
  const sectionOrder: HomeSectionId[] = [
    ...rawSecOrder,
    ...validSections.filter((s) => !rawSecOrder.includes(s)),
  ];

  const validGroups: LibraryGroupId[] = ['program', 'students', 'general'];
  const rawGrpOrder: LibraryGroupId[] = Array.isArray(obj.libraryGroupOrder)
    ? obj.libraryGroupOrder.filter((g: any): g is LibraryGroupId => validGroups.includes(g))
    : [];
  const libraryGroupOrder: LibraryGroupId[] = [
    ...rawGrpOrder,
    ...validGroups.filter((g) => !rawGrpOrder.includes(g)),
  ];

  const visRaw = obj.visibleLibraryGroups && typeof obj.visibleLibraryGroups === 'object'
    ? obj.visibleLibraryGroups
    : {};

  return {
    sectionOrder,
    showWelcomeCard: obj.showWelcomeCard !== false,
    showContentBlocks: obj.showContentBlocks !== false,
    showLibrarySection: obj.showLibrarySection !== false,
    showCorrectionsButton: obj.showCorrectionsButton !== false,
    showPublicPortalButton: obj.showPublicPortalButton !== false,
    libraryGroupOrder,
    visibleLibraryGroups: {
      program: visRaw.program !== false,
      students: visRaw.students !== false,
      general: visRaw.general !== false,
    },
    libraryDisplayMode: obj.libraryDisplayMode === 'compact' ? 'compact' : 'grid',
    libraryColumns: obj.libraryColumns === 3 ? 3 : 4,
    bookOrder: Array.isArray(obj.bookOrder)
      ? obj.bookOrder.map((id: any) => String(id || '').trim()).filter(Boolean)
      : [],
    libraryHeading:
      typeof obj.libraryHeading === 'string' && obj.libraryHeading.trim()
        ? obj.libraryHeading.trim()
        : DEFAULT_HOME_LAYOUT_CONFIG.libraryHeading,
    librarySubheading:
      typeof obj.librarySubheading === 'string'
        ? obj.librarySubheading.trim()
        : DEFAULT_HOME_LAYOUT_CONFIG.librarySubheading,
  };
}

export function getLocalHomeLayoutConfig(): HomeLayoutConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_HOME_LAYOUT);
    if (!raw) return normalizeHomeLayoutConfig();
    return normalizeHomeLayoutConfig(JSON.parse(raw));
  } catch {
    return normalizeHomeLayoutConfig();
  }
}

export function saveLocalHomeLayoutConfig(cfg: HomeLayoutConfig): void {
  try {
    localStorage.setItem(STORAGE_KEY_HOME_LAYOUT, JSON.stringify(normalizeHomeLayoutConfig(cfg)));
  } catch {}
}

export function extractHomeLayoutConfig(blocks: HomeContentBlock[]): HomeLayoutConfig {
  const sys = blocks.find((b) => b.id === HOME_LAYOUT_CONFIG_BLOCK_ID);
  if (sys?.body) {
    try {
      const normalized = normalizeHomeLayoutConfig(JSON.parse(sys.body));
      saveLocalHomeLayoutConfig(normalized);
      return normalized;
    } catch {}
  }
  return getLocalHomeLayoutConfig();
}

export function stripSystemHomeBlocks(blocks: HomeContentBlock[]): HomeContentBlock[] {
  return blocks.filter((b) => !isSystemHomeBlockId(String(b.id || '').trim()));
}

export function mergeHomeLayoutIntoBlocks(
  blocks: HomeContentBlock[],
  layout: HomeLayoutConfig
): HomeContentBlock[] {
  const cleanLayout = normalizeHomeLayoutConfig(layout);
  saveLocalHomeLayoutConfig(cleanLayout);
  const withoutLayout = blocks.filter((b) => b.id !== HOME_LAYOUT_CONFIG_BLOCK_ID);
  const layoutBlock: HomeContentBlock = {
    id: HOME_LAYOUT_CONFIG_BLOCK_ID,
    type: 'announcement',
    title: 'إعدادات ترتيب الصفحة الرئيسية والمكتبة',
    body: JSON.stringify(cleanLayout),
    enabled: false,
    sortOrder: 10001,
  };
  return [...withoutLayout, layoutBlock];
}

export function mergeHomeNavbarControlsIntoBlocks(
  blocks: HomeContentBlock[],
  controls: HomeNavbarControls,
  uiTexts?: HomeUiTextsMap
): HomeContentBlock[] {
  const existingLayout = blocks.find((b) => b.id === HOME_LAYOUT_CONFIG_BLOCK_ID);
  const existingVideoUi = blocks.find((b) => b.id === VIDEO_UI_TEXTS_BLOCK_ID);
  const existingBookMeta = blocks.find((b) => b.id === BOOK_META_BLOCK_ID);
  const existingExerciseTrBlocks = blocks.filter((b) =>
    String(b.id || '').trim().startsWith(EXERCISE_TR_BLOCK_PREFIX)
  );
  const userBlocks = stripSystemHomeBlocks(blocks).map((b, idx) => ({ ...b, sortOrder: idx + 1 }));
  const sysBlock: HomeContentBlock = {
    id: NAVBAR_CONTROLS_BLOCK_ID,
    type: 'announcement',
    title: 'إعدادات أزرار الشريط العلوي',
    body: JSON.stringify({
      showLessons: Boolean(controls.showLessons),
      showVideo: Boolean(controls.showVideo),
      showSchedule: controls.showSchedule !== false,
    }),
    enabled: false,
    sortOrder: 9999,
  };
  const resolvedUiTexts = normalizeHomeUiTexts(uiTexts || getLocalHomeUiTexts());
  if (uiTexts) saveLocalHomeUiTexts(resolvedUiTexts);
  const uiTextsBlock: HomeContentBlock = {
    id: HOME_UI_TEXTS_BLOCK_ID,
    type: 'announcement',
    title: 'نصوص واجهة محتوى الرئيسية المترجمة',
    body: JSON.stringify(resolvedUiTexts),
    enabled: false,
    sortOrder: 10000,
  };
  const layoutBlock: HomeContentBlock = existingLayout || {
    id: HOME_LAYOUT_CONFIG_BLOCK_ID,
    type: 'announcement',
    title: 'إعدادات ترتيب الصفحة الرئيسية والمكتبة',
    body: JSON.stringify(getLocalHomeLayoutConfig()),
    enabled: false,
    sortOrder: 10001,
  };
  return [
    ...userBlocks,
    sysBlock,
    uiTextsBlock,
    layoutBlock,
    ...(existingVideoUi ? [existingVideoUi] : []),
    ...(existingBookMeta ? [existingBookMeta] : []),
    ...existingExerciseTrBlocks,
  ];
}

export function getLocalHomeContentBlocks(): HomeContentBlock[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_HOME_CONTENT);
    if (!raw) return [];
    return normalizeHomeContentBlocks(JSON.parse(raw));
  } catch {
    return [];
  }
}

export function saveLocalHomeContentBlocks(blocks: HomeContentBlock[]): void {
  try {
    localStorage.setItem(STORAGE_KEY_HOME_CONTENT, JSON.stringify(blocks));
  } catch {}
}

export async function fetchHomeContentFromSheets(
  _webhookUrl?: string
): Promise<{ blocks: HomeContentBlock[]; scriptSupported: boolean }> {
  const local = getLocalHomeContentBlocks();
  const json = await fetchPortalGet('get_home_content');
  if (json && json.homeContentHandled && Array.isArray(json.blocks)) {
    const normalized = normalizeHomeContentBlocks(json.blocks);
    saveLocalHomeContentBlocks(normalized);
    return { blocks: normalized, scriptSupported: true };
  }
  return { blocks: local, scriptSupported: false };
}

export async function saveHomeContentToSheets(
  webhookUrl: string,
  blocks: HomeContentBlock[]
): Promise<{
  success: boolean;
  cloudSaved: boolean;
  needsScriptUpdate?: boolean;
  message: string;
}> {
  const ordered = blocks.map((b, idx) => ({ ...b, sortOrder: idx + 1 }));
  saveLocalHomeContentBlocks(ordered);
  const res = await callGoogleSheetsPost(webhookUrl, {
    action: 'save_home_content',
    blocks: ordered,
  });
  const d: any = res.data || res;
  if (d?.homeContentSaved || res.success) {
    return {
      success: true,
      cloudSaved: true,
      message: d?.message || 'تم حفظ ومزامنة محتوى الصفحة الرئيسية في ورقة محتوى_الرئيسية بنجاح!',
    };
  }
  return {
    success: false,
    cloudSaved: false,
    needsScriptUpdate: true,
    message: d?.error || res.error || 'تعذر حفظ محتوى الرئيسية في السحابة.',
  };
}

export async function saveCourseScheduleToSheets(
  webhookUrl: string,
  schedule: unknown
): Promise<{ success: boolean; message?: string; error?: string }> {
  const res = await callGoogleSheetsPost(webhookUrl, {
    action: 'save_portal_schedule',
    schedule,
  });
  return {
    success: res.success,
    message: res.success ? 'تم حفظ ترجمات البرامج والفصول.' : undefined,
    error: res.error,
  };
}
