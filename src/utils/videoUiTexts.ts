import {
  VIDEO_UI_TEXTS_BLOCK_ID,
  fetchHomeContentFromSheets,
  saveHomeContentToSheets,
} from '../portal/bridge/homeContent';
import { setPortalAuthContext } from '../portal/bridge/portalApi';
import type { HomeContentBlock } from '../portal/bridge/types';

export type VideoUiTextEntry = { ar: string; en: string; th: string };
export type VideoUiTextsMap = Record<string, VideoUiTextEntry>;

const STORAGE_KEY_VIDEO_UI_TEXTS = 'flipbook_video_ui_texts_v1';

export interface VideoUiTextMeta {
  key: string;
  labelAr: string;
  group: string;
}

export const VIDEO_UI_TEXT_METADATA: VideoUiTextMeta[] = [
  // Header & Tabs
  { key: 'teacher_correction_btn', labelAr: 'زر «تصحيح المعلم»', group: 'الشريط العلوي والتبويبات' },
  { key: 'teacher_correction_heading', labelAr: 'عنوان نافذة «تصحيح المعلم لهذا الدرس»', group: 'الشريط العلوي والتبويبات' },
  { key: 'refresh_btn', labelAr: 'زر «تحديث»', group: 'الشريط العلوي والتبويبات' },
  { key: 'questions_score_label', labelAr: 'تسمية «الأسئلة» بجانب الدرجة', group: 'الشريط العلوي والتبويبات' },
  { key: 'tab_study', labelAr: 'تبويب «الدرس والأسئلة»', group: 'الشريط العلوي والتبويبات' },
  { key: 'tab_image', labelAr: 'تبويب «واجب الصورة»', group: 'الشريط العلوي والتبويبات' },
  { key: 'tab_audio', labelAr: 'تبويب «الواجب الصوتي»', group: 'الشريط العلوي والتبويبات' },
  { key: 'preview_notice', labelAr: 'تنبيه «وضع المعاينة»', group: 'الشريط العلوي والتبويبات' },

  // Player & Controls
  { key: 'seek_locked_badge', labelAr: 'شارة «مقفل للمشاهدة الأولى»', group: 'مشغّل الفيديو والتحكم' },
  { key: 'seek_locked_warning', labelAr: 'تحذير منع تقديم الفيديو في المشاهدة الأولى', group: 'مشغّل الفيديو والتحكم' },
  { key: 'rewind_10s', labelAr: 'زر ترجيع 10 ثوانٍ', group: 'مشغّل الفيديو والتحكم' },
  { key: 'play_label', labelAr: 'وصف زر «تشغيل»', group: 'مشغّل الفيديو والتحكم' },
  { key: 'pause_label', labelAr: 'وصف زر «إيقاف مؤقت»', group: 'مشغّل الفيديو والتحكم' },
  { key: 'helper_image_heading', labelAr: 'عنوان «صورة توضيحية للدرس»', group: 'مشغّل الفيديو والتحكم' },
  { key: 'explain_audio_label', labelAr: 'تسمية «تسجيل شرح المعلم المرفق بالدرس»', group: 'مشغّل الفيديو والتحكم' },

  // Lesson Completion & Status
  { key: 'incomplete_banner', labelAr: 'تنبيه «هذا الدرس غير مكتمل بعد، المتبقي:»', group: 'حالة الإكمال والتوثيق' },
  { key: 'pending_video', labelAr: 'متبقي: «إنهاء الفيديو والأسئلة»', group: 'حالة الإكمال والتوثيق' },
  { key: 'pending_image', labelAr: 'متبقي: «لم يُرسل واجب الصورة»', group: 'حالة الإكمال والتوثيق' },
  { key: 'pending_audio', labelAr: 'متبقي: «لم يُرسل الواجب الصوتي»', group: 'حالة الإكمال والتوثيق' },
  { key: 'answer_all_qs_hint', labelAr: 'تنبيه «أجب عن جميع أسئلة الفيديو الزمنية لتوثيق الدرس»', group: 'حالة الإكمال والتوثيق' },
  { key: 'ready_to_finish_hint', labelAr: 'عبارة «جاهز لتسجيل إجابات الفيديو وتوثيق الدرس»', group: 'حالة الإكمال والتوثيق' },
  { key: 'finish_lesson_btn', labelAr: 'زر «إنهاء وتوثيق الدرس»', group: 'حالة الإكمال والتوثيق' },
  { key: 'lesson_saved_btn', labelAr: 'زر «تم تسجيل إجابات الفيديو ✓»', group: 'حالة الإكمال والتوثيق' },

  // Question Modal
  { key: 'listen_question_audio', labelAr: 'زر «استمع لصوت السؤال»', group: 'نافذة أسئلة الفيديو' },
  { key: 'stop_audio', labelAr: 'زر «إيقاف الصوت»', group: 'نافذة أسئلة الفيديو' },
  { key: 'answer_correct', labelAr: 'رسالة «أحسنت! إجابة صحيحة»', group: 'نافذة أسئلة الفيديو' },
  { key: 'answer_wrong', labelAr: 'رسالة «إجابة غير مطابقة»', group: 'نافذة أسئلة الفيديو' },
  { key: 'answer_recorded', labelAr: 'رسالة «تم تسجيل إجابتك بنجاح»', group: 'نافذة أسئلة الفيديو' },
  { key: 'your_answer_label', labelAr: 'تسمية «إجابتك:»', group: 'نافذة أسئلة الفيديو' },
  { key: 'correct_answer_label', labelAr: 'تسمية «الإجابة الصحيحة:»', group: 'نافذة أسئلة الفيديو' },
  { key: 'back_btn', labelAr: 'زر «رجوع»', group: 'نافذة أسئلة الفيديو' },
  { key: 'confirm_answer_btn', labelAr: 'زر «تأكيد الإجابة»', group: 'نافذة أسئلة الفيديو' },
  { key: 'continue_video_btn', labelAr: 'زر «متابعة الفيديو»', group: 'نافذة أسئلة الفيديو' },

  // Image & Audio Homework
  { key: 'image_hw_default_title', labelAr: 'عنوان «تسليم واجب الصورة» الافتراضي', group: 'الواجبات (صورة وصوت)' },
  { key: 'image_hw_hint', labelAr: 'تعليمات التقاط/رفع صورة الواجب', group: 'الواجبات (صورة وصوت)' },
  { key: 'image_hw_submitted', labelAr: 'رسالة «تم تسليم صورة الواجب وحفظها بنجاح»', group: 'الواجبات (صورة وصوت)' },
  { key: 'switch_camera_btn', labelAr: 'زر «تبديل الكاميرا»', group: 'الواجبات (صورة وصوت)' },
  { key: 'capture_photo_btn', labelAr: 'زر «التقاط الصورة»', group: 'الواجبات (صورة وصوت)' },
  { key: 'save_send_image_btn', labelAr: 'زر «حفظ وإرسال الصورة»', group: 'الواجبات (صورة وصوت)' },
  { key: 'audio_hw_submitted', labelAr: 'رسالة «تم تسليم الواجب الصوتي وحفظه بنجاح»', group: 'الواجبات (صورة وصوت)' },
  { key: 'open_audio_file_btn', labelAr: 'زر «فتح الملف الصوتي»', group: 'الواجبات (صورة وصوت)' },
  { key: 'checking_submission', labelAr: 'رسالة «جارٍ التحقق من حالة التسليم...»', group: 'الواجبات (صورة وصوت)' },
  { key: 'uploading_label', labelAr: 'رسالة «جارٍ الرفع...»', group: 'الواجبات (صورة وصوت)' },
];

export const DEFAULT_VIDEO_UI_TEXTS: VideoUiTextsMap = {
  teacher_correction_btn: { ar: 'تصحيح المعلم', en: 'Teacher Review', th: 'ผลตรวจจากครู' },
  teacher_correction_heading: { ar: 'تصحيح المعلم لهذا الدرس', en: 'Teacher Review for This Lesson', th: 'ผลตรวจจากครูสำหรับบทเรียนนี้' },
  refresh_btn: { ar: 'تحديث', en: 'Refresh', th: 'รีเฟรช' },
  questions_score_label: { ar: 'الأسئلة', en: 'Questions', th: 'คำถาม' },
  tab_study: { ar: 'الدرس والأسئلة', en: 'Lesson & Questions', th: 'บทเรียนและคำถาม' },
  tab_image: { ar: 'واجب الصورة', en: 'Photo Homework', th: 'การบ้านรูปภาพ' },
  tab_audio: { ar: 'الواجب الصوتي', en: 'Audio Homework', th: 'การบ้านเสียง' },
  preview_notice: {
    ar: 'وضع المعاينة: عند فتح الكتاب بحساب مشترك ستُحفظ إجاباته وواجباته مباشرة في ورقة فيديو_الإجابات.',
    en: 'Preview mode: answers and homework are saved when opened by a signed-in subscriber.',
    th: 'โหมดตัวอย่าง: คำตอบและการบ้านจะถูกบันทึกเมื่อเปิดด้วยบัญชีสมาชิก',
  },
  seek_locked_badge: { ar: 'مقفل للمشاهدة الأولى', en: 'Locked for first watch', th: 'ล็อกสำหรับการรับชมครั้งแรก' },
  seek_locked_warning: {
    ar: 'لا يمكن تقديم الفيديو في المشاهدة الأولى قبل الإجابة على الأسئلة الزمنية.',
    en: 'You cannot skip ahead on your first watch before answering the timestamp questions.',
    th: 'ไม่สามารถกรอวิดีโอไปข้างหน้าในการรับชมครั้งแรกก่อนตอบคำถามได้',
  },
  rewind_10s: { ar: '-10ث', en: '-10s', th: '-10วิ' },
  play_label: { ar: 'تشغيل', en: 'Play', th: 'เล่น' },
  pause_label: { ar: 'إيقاف مؤقت', en: 'Pause', th: 'หยุดชั่วคราว' },
  helper_image_heading: { ar: 'صورة توضيحية للدرس:', en: 'Lesson Illustration:', th: 'ภาพประกอบบทเรียน:' },
  explain_audio_label: { ar: 'تسجيل شرح المعلم المرفق بالدرس', en: 'Teacher explanation audio', th: 'เสียงอธิบายของครูประจำบทเรียน' },
  incomplete_banner: { ar: 'هذا الدرس غير مكتمل بعد، المتبقي:', en: 'This lesson is incomplete. Remaining:', th: 'บทเรียนนี้ยังไม่เสร็จสมบูรณ์ สิ่งที่ยังเหลือ:' },
  pending_video: { ar: 'إنهاء الفيديو والأسئلة', en: 'Finish video & questions', th: 'ดูวิดีโอและตอบคำถามให้ครบ' },
  pending_image: { ar: 'لم يُرسل واجب الصورة', en: 'Photo homework pending', th: 'ยังไม่ได้ส่งการบ้านรูปภาพ' },
  pending_audio: { ar: 'لم يُرسل الواجب الصوتي', en: 'Audio homework pending', th: 'ยังไม่ได้ส่งการบ้านเสียง' },
  answer_all_qs_hint: {
    ar: 'أجب عن جميع أسئلة الفيديو الزمنية لتوثيق الدرس',
    en: 'Answer all video questions to complete this lesson',
    th: 'ตอบคำถามในวิดีโอให้ครบทุกข้อเพื่อบันทึกบทเรียน',
  },
  ready_to_finish_hint: {
    ar: 'جاهز لتسجيل إجابات الفيديو وتوثيق الدرس',
    en: 'Ready to submit your answers and complete the lesson',
    th: 'พร้อมบันทึกคำตอบและจบการเรียนบทนี้แล้ว',
  },
  finish_lesson_btn: { ar: 'إنهاء وتوثيق الدرس', en: 'Complete Lesson', th: 'บันทึกและจบการเรียน' },
  lesson_saved_btn: { ar: 'تم تسجيل إجابات الفيديو ✓', en: 'Lesson Recorded ✓', th: 'บันทึกคำตอบแล้ว ✓' },
  listen_question_audio: { ar: 'استمع لصوت السؤال', en: 'Listen to Question Audio', th: 'ฟังเสียงคำถาม' },
  stop_audio: { ar: 'إيقاف الصوت', en: 'Stop Audio', th: 'หยุดเสียง' },
  answer_correct: { ar: 'أحسنت! إجابة صحيحة', en: 'Great job! Correct answer', th: 'เก่งมาก! คำตอบถูกต้อง' },
  answer_wrong: { ar: 'إجابة غير مطابقة', en: 'Incorrect answer', th: 'คำตอบยังไม่ถูกต้อง' },
  answer_recorded: { ar: 'تم تسجيل إجابتك بنجاح', en: 'Your answer has been saved', th: 'บันทึกคำตอบของคุณเรียบร้อยแล้ว' },
  your_answer_label: { ar: 'إجابتك: ', en: 'Your answer: ', th: 'คำตอบของคุณ: ' },
  correct_answer_label: { ar: 'الإجابة الصحيحة: ', en: 'Correct answer: ', th: 'คำตอบที่ถูกต้อง: ' },
  back_btn: { ar: 'رجوع', en: 'Back', th: 'ย้อนกลับ' },
  confirm_answer_btn: { ar: 'تأكيد الإجابة', en: 'Submit Answer', th: 'ยืนยันคำตอบ' },
  continue_video_btn: { ar: 'متابعة الفيديو', en: 'Continue Video', th: 'ดูวิดีโอต่อ' },
  image_hw_default_title: { ar: 'تسليم واجب الصورة', en: 'Submit Photo Homework', th: 'ส่งการบ้านรูปภาพ' },
  image_hw_hint: {
    ar: 'التقط صورة واضحة لواجبك مباشرة عبر الكاميرا أو اختر صورة من جهازك.',
    en: 'Take a clear photo of your homework using the camera or upload an image.',
    th: 'ถ่ายภาพการบ้านให้ชัดเจนด้วยกล้อง หรือเลือกรูปภาพจากอุปกรณ์ของคุณ',
  },
  image_hw_submitted: {
    ar: 'تم تسليم صورة الواجب وحفظها بنجاح ✓ (الإرسال مقفل)',
    en: 'Photo homework submitted and saved ✓ (locked)',
    th: 'ส่งการบ้านรูปภาพเรียบร้อยแล้ว ✓ (ล็อกการส่งซ้ำ)',
  },
  switch_camera_btn: { ar: 'تبديل الكاميرا', en: 'Switch Camera', th: 'สลับกล้อง' },
  capture_photo_btn: { ar: 'التقاط الصورة', en: 'Capture Photo', th: 'ถ่ายภาพ' },
  save_send_image_btn: { ar: 'حفظ وإرسال الصورة', en: 'Save & Submit Photo', th: 'บันทึกและส่งรูปภาพ' },
  audio_hw_submitted: {
    ar: 'تم تسليم الواجب الصوتي وحفظه بنجاح ✓ (الإرسال مقفل)',
    en: 'Audio homework submitted and saved ✓ (locked)',
    th: 'ส่งการบ้านเสียงเรียบร้อยแล้ว ✓ (ล็อกการส่งซ้ำ)',
  },
  open_audio_file_btn: { ar: 'فتح الملف الصوتي', en: 'Open Audio File', th: 'เปิดไฟล์เสียง' },
  checking_submission: { ar: 'جارٍ التحقق من حالة التسليم...', en: 'Checking submission status...', th: 'กำลังตรวจสอบสถานะการส่งงาน...' },
  uploading_label: { ar: 'جارٍ الرفع...', en: 'Uploading...', th: 'กำลังอัปโหลด...' },
};

export function normalizeVideoUiTexts(raw?: unknown): VideoUiTextsMap {
  const merged: VideoUiTextsMap = {};
  for (const key of Object.keys(DEFAULT_VIDEO_UI_TEXTS)) {
    merged[key] = { ...DEFAULT_VIDEO_UI_TEXTS[key] };
  }
  if (raw && typeof raw === 'object') {
    for (const [k, v] of Object.entries(raw as Record<string, any>)) {
      if (!v || typeof v !== 'object') continue;
      const base = merged[k] || { ar: '', en: '', th: '' };
      merged[k] = {
        ar: v.ar !== undefined ? String(v.ar) : base.ar,
        en: v.en !== undefined ? String(v.en) : base.en,
        th: v.th !== undefined ? String(v.th) : base.th,
      };
    }
  }
  return merged;
}

export function getVideoUiText(
  uiTexts: VideoUiTextsMap | undefined,
  key: string,
  lang: 'ar' | 'en' | 'th' = 'ar'
): string {
  const entry = (uiTexts && uiTexts[key]) || DEFAULT_VIDEO_UI_TEXTS[key];
  if (!entry) return '';
  if (lang === 'th') return (entry.th || entry.ar || '').trim();
  if (lang === 'en') return (entry.en || entry.ar || '').trim();
  return (entry.ar || '').trim();
}

export function getLocalVideoUiTexts(): VideoUiTextsMap {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_VIDEO_UI_TEXTS);
    if (!raw) return normalizeVideoUiTexts();
    return normalizeVideoUiTexts(JSON.parse(raw));
  } catch {
    return normalizeVideoUiTexts();
  }
}

export function saveLocalVideoUiTexts(texts: VideoUiTextsMap): void {
  try {
    localStorage.setItem(STORAGE_KEY_VIDEO_UI_TEXTS, JSON.stringify(normalizeVideoUiTexts(texts)));
  } catch {}
}

export function extractVideoUiTextsFromBlocks(blocks: HomeContentBlock[]): VideoUiTextsMap {
  const sys = blocks.find((b) => b.id === VIDEO_UI_TEXTS_BLOCK_ID);
  if (sys?.body) {
    try {
      const normalized = normalizeVideoUiTexts(JSON.parse(sys.body));
      saveLocalVideoUiTexts(normalized);
      return normalized;
    } catch {}
  }
  return getLocalVideoUiTexts();
}

export async function fetchVideoUiTextsFromSheets(): Promise<VideoUiTextsMap> {
  try {
    const res = await fetchHomeContentFromSheets();
    if (Array.isArray(res.blocks) && res.blocks.length > 0) {
      return extractVideoUiTextsFromBlocks(res.blocks);
    }
  } catch {}
  return getLocalVideoUiTexts();
}

export async function saveVideoUiTextsToSheets(
  adminToken: string,
  texts: VideoUiTextsMap
): Promise<{ success: boolean; message: string }> {
  const normalized = normalizeVideoUiTexts(texts);
  saveLocalVideoUiTexts(normalized);
  setPortalAuthContext({ adminToken });

  const fetched = await fetchHomeContentFromSheets();
  const baseBlocks = Array.isArray(fetched.blocks) ? fetched.blocks : [];
  const withoutVideoUi = baseBlocks.filter((b) => b.id !== VIDEO_UI_TEXTS_BLOCK_ID);
  const videoUiBlock: HomeContentBlock = {
    id: VIDEO_UI_TEXTS_BLOCK_ID,
    type: 'announcement',
    title: 'نصوص واجهة مشغّل الفيديو التفاعلي المترجمة',
    body: JSON.stringify(normalized),
    enabled: false,
    sortOrder: 10002,
  };
  const merged = [...withoutVideoUi, videoUiBlock];
  const res = await saveHomeContentToSheets('/api/portal', merged);
  return {
    success: res.success,
    message: res.success
      ? 'تم حفظ ترجمات واجهة مشغّل الفيديو ومزامنتها بنجاح.'
      : res.message || 'تم الحفظ محلياً، وتعذر الحفظ السحابي.',
  };
}
