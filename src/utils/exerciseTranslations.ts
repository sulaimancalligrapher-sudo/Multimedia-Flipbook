import {
  EXERCISE_TR_BLOCK_PREFIX,
  fetchHomeContentFromSheets,
  saveHomeContentToSheets,
} from '../portal/bridge/homeContent';
import { setPortalAuthContext } from '../portal/bridge/portalApi';
import type { HomeContentBlock } from '../portal/bridge/types';

export type ExerciseModuleKey =
  | 'matching'
  | 'dictation'
  | 'pronunciation'
  | 'catch'
  | 'writing'
  | 'hotspots';

export type ExerciseLang = 'ar' | 'en' | 'th';

export interface TrEntry {
  ar: string;
  en: string;
  th: string;
}

export interface ExerciseTranslationsData {
  staticTexts: Record<string, TrEntry>;
  dynamicTexts: Record<string, TrEntry>;
}

export interface ExerciseStaticMeta {
  key: string;
  labelAr: string;
  group: string;
}

export interface ExerciseDynamicItem {
  key: string;
  labelAr: string;
  group: string;
  ar: string;
}

export const EXERCISE_MODULE_LABELS: Record<ExerciseModuleKey, string> = {
  matching: 'تمرين وصل / المطابقة',
  dictation: 'تمرين الإملاء',
  pronunciation: 'تمرين النطق',
  catch: 'لعبة اصطياد الكلمات AR',
  writing: 'تمرين الكتابة AR',
  hotspots: 'نقاط التفاعل والبطاقات (صور / فيديو / صوت / 3D)',
};

export const EXERCISE_STATIC_METADATA: Record<ExerciseModuleKey, ExerciseStaticMeta[]> = {
  matching: [
    { key: 'title_badge', labelAr: 'شارة اسم التمرين', group: 'الترويسة والواجهة' },
    { key: 'preview_notice', labelAr: 'تنبيه وضع المعاينة', group: 'الترويسة والواجهة' },
    { key: 'refresh_btn', labelAr: 'زر «تحديث»', group: 'الترويسة والواجهة' },
    { key: 'progress_label', labelAr: 'تسمية «التقدم»', group: 'الترويسة والواجهة' },
    { key: 'correct_count_label', labelAr: 'تسمية «صحيح»', group: 'الترويسة والواجهة' },
    { key: 'wrong_count_label', labelAr: 'تسمية «أخطاء»', group: 'الترويسة والواجهة' },
    { key: 'recording_label', labelAr: 'تسمية «تسجيل»', group: 'الترويسة والواجهة' },
    { key: 'mode_tap', labelAr: 'زر «بالنقر»', group: 'التحكم والنتائج' },
    { key: 'mode_voice', labelAr: 'زر «بالصوت»', group: 'التحكم والنتائج' },
    { key: 'col_first', labelAr: 'عنوان «العمود الأول»', group: 'التحكم والنتائج' },
    { key: 'col_second', labelAr: 'عنوان «العمود الثاني»', group: 'التحكم والنتائج' },
    { key: 'listen_q_audio', labelAr: 'زر «استمع لصوت السؤال»', group: 'التحكم والنتائج' },
    { key: 'stop_q_audio', labelAr: 'زر «إيقاف صوت السؤال»', group: 'التحكم والنتائج' },
    { key: 'speak_match_btn', labelAr: 'زر «انطق المطابقة»', group: 'التحكم والنتائج' },
    { key: 'stop_voice_btn', labelAr: 'زر «إيقاف وإرسال للتحقق»', group: 'التحكم والنتائج' },
    { key: 'analyzing_msg', labelAr: 'رسالة «جارٍ التحليل...»', group: 'التحكم والنتائج' },
    { key: 'voice_prompt_ready', labelAr: 'توجيه النطق بعد اختيار بطاقة', group: 'التحكم والنتائج' },
    { key: 'voice_prompt_start', labelAr: 'توجيه النطق قبل اختيار بطاقة', group: 'التحكم والنتائج' },
    { key: 'check_answers_btn', labelAr: 'زر «تحقق من الإجابات»', group: 'التحكم والنتائج' },
    { key: 'submit_btn', labelAr: 'زر «حفظ وإرسال»', group: 'التحكم والنتائج' },
    { key: 'reset_btn', labelAr: 'زر «إعادة المحاولة»', group: 'التحكم والنتائج' },
    { key: 'score_label', labelAr: 'تسمية «الدرجة»', group: 'التحكم والنتائج' },
    { key: 'completed_badge', labelAr: 'شارة «مكتمل ✓»', group: 'التحكم والنتائج' },
    { key: 'finished_heading', labelAr: 'عنوان «أحسنت! اكتمل التمرين»', group: 'التحكم والنتائج' },
    { key: 'saving_result', labelAr: 'رسالة «جارٍ حفظ النتيجة...»', group: 'التحكم والنتائج' },
    { key: 'correct_msg', labelAr: 'رسالة الإجابة الصحيحة', group: 'التحكم والنتائج' },
    { key: 'wrong_msg', labelAr: 'رسالة الإجابة غير الصحيحة', group: 'التحكم والنتائج' },
    { key: 'teacher_review_btn', labelAr: 'زر «تصحيح المعلم»', group: 'الترويسة والواجهة' },
    { key: 'voice_hint', labelAr: 'توجيه الإجابة الصوتية', group: 'التحكم والنتائج' },
    { key: 'sec_unit', labelAr: 'اختصار «ث» (ثانية)', group: 'الترويسة والواجهة' },
  ],
  dictation: [
    { key: 'title_badge', labelAr: 'شارة اسم التمرين', group: 'الترويسة والواجهة' },
    { key: 'preview_notice', labelAr: 'تنبيه وضع المعاينة', group: 'الترويسة والواجهة' },
    { key: 'voice_only_badge', labelAr: 'شارة «إدخال صوت فقط»', group: 'الترويسة والواجهة' },
    { key: 'no_undo_badge', labelAr: 'شارة «لا يمكن التراجع»', group: 'الترويسة والواجهة' },
    { key: 'listen_btn', labelAr: 'زر «استمع»', group: 'التحكم والنتائج' },
    { key: 'stop_audio_btn', labelAr: 'زر «إيقاف الصوت»', group: 'التحكم والنتائج' },
    { key: 'preparing_msg', labelAr: 'رسالة «جارٍ التحضير...»', group: 'التحكم والنتائج' },
    { key: 'slow_btn', labelAr: 'زر «بطيء»', group: 'التحكم والنتائج' },
    { key: 'stop_short', labelAr: 'زر «إيقاف»', group: 'التحكم والنتائج' },
    { key: 'show_hint_btn', labelAr: 'زر «عرض تلميح»', group: 'التحكم والنتائج' },
    { key: 'hide_hint_btn', labelAr: 'زر «إخفاء التلميح»', group: 'التحكم والنتائج' },
    { key: 'voice_only_prompt', labelAr: 'تعليمة الإجابة الصوتية فقط', group: 'التحكم والنتائج' },
    { key: 'voice_or_tap_prompt', labelAr: 'تعليمة الإجابة بالفأرة أو الصوت', group: 'التحكم والنتائج' },
    { key: 'answer_voice_btn', labelAr: 'زر «أجب بالصوت»', group: 'التحكم والنتائج' },
    { key: 'analyzing_msg', labelAr: 'رسالة «جارٍ التحليل...»', group: 'التحكم والنتائج' },
    { key: 'heard_label', labelAr: 'تسمية «المسموع»', group: 'التحكم والنتائج' },
    { key: 'blank_letter_prompt', labelAr: 'تعليمة «أكمل الحرف الناقص»', group: 'التحكم والنتائج' },
    { key: 'blank_word_prompt', labelAr: 'تعليمة «أكمل الكلمة الناقصة»', group: 'التحكم والنتائج' },
    { key: 'blank_default_title', labelAr: 'عنوان اختيار إكمال الفراغ', group: 'التحكم والنتائج' },
    { key: 'order_default_title', labelAr: 'عنوان ترتيب البطاقات', group: 'التحكم والنتائج' },
    { key: 'choose_options_label', labelAr: 'تسمية «اختر من الخيارات التالية»', group: 'التحكم والنتائج' },
    { key: 'type_answer_label', labelAr: 'تسمية «اكتب الإجابة هنا»', group: 'التحكم والنتائج' },
    { key: 'input_placeholder', labelAr: 'نص خانة كتابة الإملاء', group: 'التحكم والنتائج' },
    { key: 'your_order_label', labelAr: 'تسمية «إجابتك بالترتيب»', group: 'التحكم والنتائج' },
    { key: 'reorder_btn', labelAr: 'زر «إعادة الترتيب»', group: 'التحكم والنتائج' },
    { key: 'tap_cards_hint', labelAr: 'تلميح الضغط على البطاقات', group: 'التحكم والنتائج' },
    { key: 'available_cards_label', labelAr: 'تسمية «البطاقات المتاحة»', group: 'التحكم والنتائج' },
    { key: 'all_cards_used', labelAr: 'رسالة استخدام كل البطاقات', group: 'التحكم والنتائج' },
    { key: 'clear_btn', labelAr: 'زر «مسح»', group: 'التحكم والنتائج' },
    { key: 'submit_btn', labelAr: 'زر «تحقق وإرسال»', group: 'التحكم والنتائج' },
    { key: 'next_btn', labelAr: 'زر «التالي»', group: 'التحكم والنتائج' },
    { key: 'reset_btn', labelAr: 'زر «إعادة المحاولة»', group: 'التحكم والنتائج' },
    { key: 'score_label', labelAr: 'تسمية «الدرجة»', group: 'التحكم والنتائج' },
    { key: 'completed_badge', labelAr: 'شارة «مكتمل ✓»', group: 'التحكم والنتائج' },
    { key: 'correct_msg', labelAr: 'رسالة الإجابة الصحيحة', group: 'التحكم والنتائج' },
    { key: 'almost_msg', labelAr: 'رسالة الإجابة القريبة', group: 'التحكم والنتائج' },
    { key: 'wrong_msg', labelAr: 'رسالة الإجابة غير الصحيحة', group: 'التحكم والنتائج' },
    { key: 'expected_label', labelAr: 'تسمية «الإجابة الصحيحة»', group: 'التحكم والنتائج' },
    { key: 'attempts_unlimited', labelAr: 'نص «محاولات غير محدودة»', group: 'التحكم والنتائج' },
    { key: 'attempt_single', labelAr: 'نص «محاولة واحدة فقط»', group: 'التحكم والنتائج' },
    { key: 'attempts_remaining', labelAr: 'تسمية «المتبقي»', group: 'التحكم والنتائج' },
    { key: 'attempts_locked', labelAr: 'رسالة قفل التمرين بعد المحاولة', group: 'التحكم والنتائج' },
    { key: 'previous_attempts_title', labelAr: 'عنوان «محاولاتك السابقة»', group: 'التحكم والنتائج' },
    { key: 'teacher_review_btn', labelAr: 'زر «تصحيح المعلم»', group: 'الترويسة والواجهة' },
    { key: 'sec_unit', labelAr: 'اختصار «ث» (ثانية)', group: 'الترويسة والواجهة' },
  ],
  pronunciation: [
    { key: 'title_badge', labelAr: 'شارة اسم التمرين', group: 'الترويسة والواجهة' },
    { key: 'preview_notice', labelAr: 'تنبيه وضع المعاينة', group: 'الترويسة والنتائج' },
    { key: 'listen_btn', labelAr: 'زر «استمع للنطق النموذجي»', group: 'التحكم والنتائج' },
    { key: 'stop_audio_btn', labelAr: 'زر «إيقاف الصوت»', group: 'التحكم والنتائج' },
    { key: 'preparing_msg', labelAr: 'رسالة «جارٍ التحضير...»', group: 'التحكم والنتائج' },
    { key: 'slow_btn', labelAr: 'زر «بطيء»', group: 'التحكم والنتائج' },
    { key: 'stop_short', labelAr: 'زر «إيقاف»', group: 'التحكم والنتائج' },
    { key: 'studio_title', labelAr: 'عنوان «سجّل نطقك الآن»', group: 'التحكم والنتائج' },
    { key: 'max_duration_label', labelAr: 'تسمية «الحد الأقصى»', group: 'التحكم والنتائج' },
    { key: 'attempts_unlimited', labelAr: 'نص «محاولات غير محدودة»', group: 'التحكم والنتائج' },
    { key: 'attempt_single', labelAr: 'نص «محاولة واحدة فقط»', group: 'التحكم والنتائج' },
    { key: 'attempts_done', labelAr: 'نص «تمت المحاولة»', group: 'التحكم والنتائج' },
    { key: 'attempts_remaining', labelAr: 'تسمية «المتبقي»', group: 'التحكم والنتائج' },
    { key: 'record_btn', labelAr: 'زر «ابدأ التسجيل»', group: 'التحكم والنتائج' },
    { key: 'attempts_exhausted', labelAr: 'نص «اكتملت المحاولات المسموحة»', group: 'التحكم والنتائج' },
    { key: 'stop_btn', labelAr: 'زر «إيقاف التسجيل»', group: 'التحكم والنتائج' },
    { key: 'reset_btn', labelAr: 'زر «إعادة التسجيل»', group: 'التحكم والنتائج' },
    { key: 'submit_btn', labelAr: 'زر «تحليل النطق»', group: 'التحكم والنتائج' },
    { key: 'send_teacher_btn', labelAr: 'زر «تقييم وإرسال للمعلم»', group: 'التحكم والنتائج' },
    { key: 'sending_teacher_msg', labelAr: 'رسالة «جارٍ التقييم والإرسال...»', group: 'التحكم والنتائج' },
    { key: 'analyzing_msg', labelAr: 'رسالة «جارٍ تحليل النطق...»', group: 'التحكم والنتائج' },
    { key: 'tab_result', labelAr: 'تبويب «النتيجة»', group: 'التحكم والنتائج' },
    { key: 'tab_acoustic', labelAr: 'تبويب «مقارنة صوتية»', group: 'التحكم والنتائج' },
    { key: 'tab_visual', labelAr: 'تبويب «مقارنة بصرية»', group: 'التحكم والنتائج' },
    { key: 'grade_label', labelAr: 'تسمية «التقدير»', group: 'التحكم والنتائج' },
    { key: 'heard_label', labelAr: 'تسمية «النطق المسموع»', group: 'التحكم والنتائج' },
    { key: 'makhraj_label', labelAr: 'تسمية «نصيحة المخرج»', group: 'التحكم والنتائج' },
    { key: 'text_match_label', labelAr: 'تسمية «مطابقة النص والتشكيل»', group: 'التحكم والنتائج' },
    { key: 'acoustic_match_label', labelAr: 'تسمية «تطابق البصمة مع المعلم»', group: 'التحكم والنتائج' },
    { key: 'previous_recordings_title', labelAr: 'عنوان «تسجيلاتك السابقة»', group: 'التحكم والنتائج' },
    { key: 'open_recording_btn', labelAr: 'زر «فتح التسجيل»', group: 'التحكم والنتائج' },
    { key: 'score_label', labelAr: 'تسمية «النتيجة»', group: 'التحكم والنتائج' },
    { key: 'completed_badge', labelAr: 'شارة «تم التسليم ✓»', group: 'التحكم والنتائج' },
    { key: 'teacher_review_btn', labelAr: 'زر «تصحيح المعلم»', group: 'الترويسة والواجهة' },
    { key: 'sec_unit', labelAr: 'اختصار «ث» (ثانية)', group: 'الترويسة والواجهة' },
  ],
  catch: [
    { key: 'title_badge', labelAr: 'شارة اسم التحدي', group: 'الترويسة والواجهة' },
    { key: 'preview_notice', labelAr: 'تنبيه وضع المعاينة', group: 'الترويسة والواجهة' },
    { key: 'start_btn', labelAr: 'زر «ابدأ التحدي»', group: 'التحكم والنتائج' },
    { key: 'retry_btn', labelAr: 'زر «إعادة اللعب»', group: 'التحكم والنتائج' },
    { key: 'score_label', labelAr: 'تسمية «النقاط»', group: 'التحكم والنتائج' },
    { key: 'time_label', labelAr: 'تسمية «الوقت»', group: 'التحكم والنتائج' },
    { key: 'completed_badge', labelAr: 'شارة «أتممت التحدي ✓»', group: 'التحكم والنتائج' },
    { key: 'camera_hint', labelAr: 'تعليمات تشغيل الكاميرا', group: 'الترويسة والواجهة' },
  ],
  writing: [
    { key: 'title_badge', labelAr: 'شارة اسم تمرين الكتابة', group: 'الترويسة والواجهة' },
    { key: 'preview_notice', labelAr: 'تنبيه وضع المعاينة', group: 'الترويسة والواجهة' },
    { key: 'clear_btn', labelAr: 'زر «مسح اللوحة»', group: 'التحكم والنتائج' },
    { key: 'submit_btn', labelAr: 'زر «إرسال الكتابة»', group: 'التحكم والنتائج' },
    { key: 'save_photo_btn', labelAr: 'زر «حفظ الصورة»', group: 'التحكم والنتائج' },
    { key: 'next_step_btn', labelAr: 'زر «الخطوة التالية»', group: 'التحكم والنتائج' },
    { key: 'completed_badge', labelAr: 'شارة «تم الإرسال ✓»', group: 'التحكم والنتائج' },
    { key: 'guide_hint', labelAr: 'تعليمات تتبّع الحرف', group: 'الترويسة والواجهة' },
  ],
  hotspots: [
    { key: 'card_badge', labelAr: 'تسمية «بطاقة تفاعلية»', group: 'الترويسة والنافذة' },
    { key: 'page_label', labelAr: 'تسمية «صفحة»', group: 'الترويسة والنافذة' },
    { key: 'close_btn', labelAr: 'تسمية زر «إغلاق»', group: 'الترويسة والنافذة' },
    { key: 'images_heading', labelAr: 'عنوان «الصور التوضيحية»', group: 'الصور والفيديو والصوت' },
    { key: 'zoom_fullscreen', labelAr: 'زر «تكبير ملء الشاشة»', group: 'الصور والفيديو والصوت' },
    { key: 'zoom_out', labelAr: 'تسمية «تصغير الصورة»', group: 'الصور والفيديو والصوت' },
    { key: 'video_heading', labelAr: 'عنوان «فيديو الشرح»', group: 'الصور والفيديو والصوت' },
    { key: 'open_new_tab', labelAr: 'رابط «فتح في نافذة جديدة»', group: 'الصور والفيديو والصوت' },
    { key: 'video_unsupported', labelAr: 'رسالة عدم دعم الفيديو', group: 'الصور والفيديو والصوت' },
    { key: 'audio_heading', labelAr: 'عنوان «الشرح الصوتي»', group: 'الصور والفيديو والصوت' },
    { key: 'audio_error', labelAr: 'رسالة تعذر تشغيل الصوت', group: 'الصور والفيديو والصوت' },
    { key: 'model3d_heading', labelAr: 'عنوان «نموذج ثلاثي الأبعاد (3D)»', group: 'المجسّم 3D والروابط' },
    { key: 'open_file', labelAr: 'رابط «فتح الملف»', group: 'المجسّم 3D والروابط' },
    { key: 'open_link', labelAr: 'زر «فتح الرابط»', group: 'المجسّم 3D والروابط' },
    { key: 'transparent_label', labelAr: 'زر «شفاف» (3D)', group: 'المجسّم 3D والروابط' },
    { key: 'solid_label', labelAr: 'زر «صلب» (3D)', group: 'المجسّم 3D والروابط' },
    { key: 'auto_rotate', labelAr: 'زر «دوران تلقائي» (3D)', group: 'المجسّم 3D والروابط' },
    { key: 'reset_view', labelAr: 'زر «إعادة ضبط الزاوية» (3D)', group: 'المجسّم 3D والروابط' },
    { key: 'drag_hint', labelAr: 'تلميح «اسحب للتدوير · قرّب بالإصبعين»', group: 'المجسّم 3D والروابط' },
    { key: 'schedule_locked_title', labelAr: 'رسالة القفل الزمني للدرس', group: 'الترويسة والنافذة' },
  ],
};

export const EXERCISE_DEFAULT_STATIC_TEXTS: Record<ExerciseModuleKey, Record<string, TrEntry>> = {
  matching: {
    title_badge: { ar: 'تمرين وصل / المطابقة', en: 'Word Matching', th: 'แบบฝึกหัดจับคู่คำ' },
    preview_notice: { ar: 'وضع المعاينة: لا تُحفظ الإجابات إلا بحساب مشترك.', en: 'Preview mode: answers save for signed-in subscribers only.', th: 'โหมดตัวอย่าง: บันทึกคำตอบเฉพาะสมาชิกที่เข้าสู่ระบบ' },
    refresh_btn: { ar: 'تحديث', en: 'Refresh', th: 'รีเฟรช' },
    progress_label: { ar: 'التقدم', en: 'Progress', th: 'ความคืบหน้า' },
    correct_count_label: { ar: 'صحيح', en: 'Correct', th: 'ถูก' },
    wrong_count_label: { ar: 'أخطاء', en: 'Mistakes', th: 'ผิด' },
    recording_label: { ar: 'تسجيل', en: 'Recording', th: 'เวลาบันทึก' },
    mode_tap: { ar: 'بالنقر', en: 'Tap', th: 'แตะเลือก' },
    mode_voice: { ar: 'بالصوت', en: 'Voice', th: 'เสียงพูด' },
    col_first: { ar: 'العمود الأول', en: 'Column A', th: 'คอลัมน์ที่ 1' },
    col_second: { ar: 'العمود الثاني', en: 'Column B', th: 'คอลัมน์ที่ 2' },
    listen_q_audio: { ar: 'استمع لصوت السؤال', en: 'Listen to question audio', th: 'ฟังเสียงคำถาม' },
    stop_q_audio: { ar: 'إيقاف صوت السؤال', en: 'Stop question audio', th: 'หยุดเสียงคำถาม' },
    speak_match_btn: { ar: 'انطق المطابقة', en: 'Speak match', th: 'พูดคำที่จับคู่' },
    stop_voice_btn: { ar: 'إيقاف وإرسال للتحقق', en: 'Stop & check', th: 'หยุดและตรวจคำตอบ' },
    analyzing_msg: { ar: 'جارٍ التحليل...', en: 'Analyzing...', th: 'กำลังวิเคราะห์...' },
    voice_prompt_ready: { ar: 'اضغط زر الميكروفون وانطق الكلمة المطابقة من العمود الثاني:', en: 'Tap the microphone and speak the matching word from Column B:', th: 'แตะปุ่มไมโครโฟนแล้วพูดคำที่จับคู่จากคอลัมน์ที่ 2:' },
    voice_prompt_start: { ar: '١) اختر بطاقة من العمود الأول  •  ٢) اضغط الميكروفون وانطق الإجابة المطابقة', en: '1) Pick a card from Column A  •  2) Tap the mic and speak the match', th: '1) เลือกการ์ดจากคอลัมน์ที่ 1  •  2) แตะไมโครโฟนแล้วพูดคำตอบที่จับคู่' },
    check_answers_btn: { ar: 'تحقق من الإجابات', en: 'Check Answers', th: 'ตรวจคำตอบ' },
    submit_btn: { ar: 'حفظ وإرسال', en: 'Save & Submit', th: 'บันทึกและส่ง' },
    reset_btn: { ar: 'إعادة التمرين', en: 'Try Again', th: 'เริ่มใหม่อีกครั้ง' },
    score_label: { ar: 'الدرجة', en: 'Score', th: 'คะแนน' },
    completed_badge: { ar: 'مكتمل ✓', en: 'Completed ✓', th: 'เสร็จสมบูรณ์ ✓' },
    finished_heading: { ar: 'أحسنت! اكتمل التمرين', en: 'Great job! Exercise completed', th: 'เก่งมาก! ทำแบบฝึกหัดเสร็จแล้ว' },
    saving_result: { ar: 'جارٍ حفظ النتيجة...', en: 'Saving result...', th: 'กำลังบันทึกผล...' },
    correct_msg: { ar: 'أحسنت! إجابة صحيحة', en: 'Great job! Correct match', th: 'เก่งมาก! จับคู่ถูกต้อง' },
    wrong_msg: { ar: 'حاول مرة أخرى', en: 'Try again', th: 'ลองใหม่อีกครั้ง' },
    teacher_review_btn: { ar: 'تصحيح المعلم', en: 'Teacher Review', th: 'ผลตรวจจากครู' },
    voice_hint: { ar: 'اضغط الميكروفون لنطق الإجابة أو اختر من الخيارات', en: 'Tap the mic to speak or choose an option', th: 'แตะไมโครโฟนเพื่อพูดหรือเลือกคำตอบ' },
    sec_unit: { ar: 'ث', en: 's', th: 'วิ' },
  },
  dictation: {
    title_badge: { ar: 'تمرين الإملاء', en: 'Dictation Exercise', th: 'แบบฝึกหัดเขียนตามคำบอก' },
    preview_notice: { ar: 'وضع المعاينة: لا تُحفظ الإجابات إلا بحساب مشترك.', en: 'Preview mode: answers save for signed-in subscribers only.', th: 'โหมดตัวอย่าง: บันทึกคำตอบเฉพาะสมาชิกที่เข้าสู่ระบบ' },
    voice_only_badge: { ar: 'إدخال صوت فقط', en: 'Voice only', th: 'ตอบด้วยเสียงเท่านั้น' },
    no_undo_badge: { ar: 'لا يمكن التراجع', en: 'No undo', th: 'ไม่สามารถย้อนกลับได้' },
    listen_btn: { ar: 'استمع للكلمة / الجملة', en: 'Listen to Audio', th: 'ฟังเสียงคำ/ประโยค' },
    stop_audio_btn: { ar: 'إيقاف الصوت', en: 'Stop Audio', th: 'หยุดเสียง' },
    preparing_msg: { ar: 'جارٍ التحضير...', en: 'Preparing...', th: 'กำลังเตรียมเสียง...' },
    slow_btn: { ar: 'بطيء', en: 'Slow', th: 'ช้า' },
    stop_short: { ar: 'إيقاف', en: 'Stop', th: 'หยุด' },
    show_hint_btn: { ar: 'عرض تلميح', en: 'Show hint', th: 'ดูคำใบ้' },
    hide_hint_btn: { ar: 'إخفاء التلميح', en: 'Hide hint', th: 'ซ่อนคำใบ้' },
    voice_only_prompt: { ar: 'أجب بصوتك فقط', en: 'Answer with your voice only', th: 'ตอบด้วยเสียงของคุณเท่านั้น' },
    voice_or_tap_prompt: { ar: 'يمكنك الإجابة بالفأرة أو بالصوت', en: 'You can answer by tapping or speaking', th: 'สามารถตอบด้วยการแตะหรือพูดได้' },
    answer_voice_btn: { ar: 'أجب بالصوت', en: 'Answer by voice', th: 'ตอบด้วยเสียง' },
    analyzing_msg: { ar: 'جارٍ التحليل...', en: 'Analyzing...', th: 'กำลังวิเคราะห์...' },
    heard_label: { ar: 'المسموع', en: 'Heard', th: 'เสียงที่ได้ยิน' },
    blank_letter_prompt: { ar: 'أكمل الحرف الناقص داخل الكلمة:', en: 'Fill in the missing letter:', th: 'เติมตัวอักษรที่หายไปในคำ:' },
    blank_word_prompt: { ar: 'أكمل الكلمة الناقصة داخل الجملة:', en: 'Fill in the missing word:', th: 'เติมคำที่หายไปในประโยค:' },
    blank_default_title: { ar: 'اختر الحرف أو الكلمة المناسبة لإكمال الفراغ', en: 'Choose the right letter or word to fill the blank', th: 'เลือกตัวอักษรหรือคำที่ถูกต้องเพื่อเติมช่องว่าง' },
    order_default_title: { ar: 'رتّب البطاقات لتكوين الإجابة الصحيحة', en: 'Arrange the cards to form the correct answer', th: 'เรียงการ์ดให้เป็นคำตอบที่ถูกต้อง' },
    choose_options_label: { ar: 'اختر من الخيارات التالية:', en: 'Choose from the options below:', th: 'เลือกจากตัวเลือกต่อไปนี้:' },
    type_answer_label: { ar: 'اكتب الإجابة هنا:', en: 'Type your answer here:', th: 'พิมพ์คำตอบของคุณที่นี่:' },
    input_placeholder: { ar: 'استمع أولاً ثم اكتب الجملة أو الكلمة...', en: 'Listen first, then type the word or sentence...', th: 'ฟังเสียงก่อนแล้วพิมพ์คำหรือประโยค...' },
    your_order_label: { ar: 'إجابتك بالترتيب:', en: 'Your answer in order:', th: 'คำตอบตามลำดับของคุณ:' },
    reorder_btn: { ar: 'إعادة الترتيب', en: 'Reset order', th: 'เรียงใหม่' },
    tap_cards_hint: { ar: 'اضغط على البطاقات بالأسفل لوضعها هنا بالترتيب الصحيح...', en: 'Tap cards below to place them here in order...', th: 'แตะการ์ดด้านล่างเพื่อนำมาเรียงที่นี่...' },
    available_cards_label: { ar: 'البطاقات المتاحة:', en: 'Available cards:', th: 'การ์ดที่มีให้เลือก:' },
    all_cards_used: { ar: 'تم استخدام كل البطاقات — اضغط «تحقق وإرسال».', en: 'All cards placed — tap Check & Submit.', th: 'ใช้การ์ดครบแล้ว — กด «ตรวจและส่งคำตอบ»' },
    clear_btn: { ar: 'مسح', en: 'Clear', th: 'ล้าง' },
    submit_btn: { ar: 'تحقق وإرسال', en: 'Check & Submit', th: 'ตรวจและส่งคำตอบ' },
    next_btn: { ar: 'التالي', en: 'Next', th: 'ถัดไป' },
    reset_btn: { ar: 'إعادة المحاولة', en: 'Try Again', th: 'ลองอีกครั้ง' },
    score_label: { ar: 'الدرجة', en: 'Score', th: 'คะแนน' },
    completed_badge: { ar: 'مكتمل ✓', en: 'Completed ✓', th: 'เสร็จสมบูรณ์ ✓' },
    correct_msg: { ar: 'إجابة صحيحة تماماً!', en: 'Completely correct!', th: 'คำตอบถูกต้องสมบูรณ์!' },
    almost_msg: { ar: 'إجابة قريبة جداً!', en: 'Very close answer!', th: 'ใกล้เคียงมากแล้ว!' },
    wrong_msg: { ar: 'حاول مرة أخرى لمطابقة الإجابة الصحيحة', en: 'Try again to match the correct answer', th: 'ลองใหม่อีกครั้งเพื่อให้ตรงกับคำตอบที่ถูกต้อง' },
    expected_label: { ar: 'الإجابة الصحيحة', en: 'Correct answer', th: 'คำตอบที่ถูกต้อง' },
    attempts_unlimited: { ar: 'محاولات غير محدودة', en: 'Unlimited attempts', th: 'ไม่จำกัดจำนวนครั้ง' },
    attempt_single: { ar: 'محاولة واحدة فقط', en: 'Single attempt only', th: 'ส่งได้เพียงครั้งเดียว' },
    attempts_remaining: { ar: 'المتبقي', en: 'Remaining', th: 'เหลืออีก' },
    attempts_locked: { ar: 'تم قفل التمرين بعد المحاولة', en: 'Exercise locked after attempt', th: 'ล็อกแบบฝึกหัดแล้วหลังส่งคำตอบ' },
    previous_attempts_title: { ar: 'محاولاتك السابقة لهذا التمرين', en: 'Your previous attempts', th: 'ความพยายามก่อนหน้าของคุณ' },
    teacher_review_btn: { ar: 'تصحيح المعلم', en: 'Teacher Review', th: 'ผลตรวจจากครู' },
    sec_unit: { ar: 'ث', en: 's', th: 'วิ' },
  },
  pronunciation: {
    title_badge: { ar: 'تمرين النطق', en: 'Pronunciation Practice', th: 'แบบฝึกหัดออกเสียง' },
    preview_notice: { ar: 'وضع المعاينة: لا تُحفظ التسجيلات إلا بحساب مشترك.', en: 'Preview mode: recordings save for signed-in subscribers only.', th: 'โหมดตัวอย่าง: บันทึกเสียงเฉพาะสมาชิกที่เข้าสู่ระบบ' },
    listen_btn: { ar: 'استمع للنطق النموذجي', en: 'Listen to Model', th: 'ฟังการออกเสียงตัวอย่าง' },
    stop_audio_btn: { ar: 'إيقاف الصوت', en: 'Stop Audio', th: 'หยุดเสียง' },
    preparing_msg: { ar: 'جارٍ التحضير...', en: 'Preparing...', th: 'กำลังเตรียมเสียง...' },
    slow_btn: { ar: 'بطيء', en: 'Slow', th: 'ช้า' },
    stop_short: { ar: 'إيقاف', en: 'Stop', th: 'หยุด' },
    studio_title: { ar: 'سجّل نطقك الآن', en: 'Record your pronunciation', th: 'บันทึกเสียงการออกเสียงของคุณ' },
    max_duration_label: { ar: 'الحد الأقصى', en: 'Max', th: 'สูงสุด' },
    attempts_unlimited: { ar: 'محاولات غير محدودة', en: 'Unlimited attempts', th: 'ไม่จำกัดครั้ง' },
    attempt_single: { ar: 'محاولة واحدة فقط', en: 'Single attempt only', th: 'ครั้งเดียวเท่านั้น' },
    attempts_done: { ar: 'تمت المحاولة', en: 'Attempt completed', th: 'ใช้สิทธิ์แล้ว' },
    attempts_remaining: { ar: 'المتبقي', en: 'Remaining', th: 'เหลืออีก' },
    record_btn: { ar: 'ابدأ التسجيل', en: 'Start Recording', th: 'เริ่มบันทึกเสียง' },
    attempts_exhausted: { ar: 'اكتملت المحاولات المسموحة', en: 'No attempts left', th: 'ครบจำนวนครั้งที่กำหนดแล้ว' },
    stop_btn: { ar: 'إيقاف التسجيل', en: 'Stop Recording', th: 'หยุดบันทึกเสียง' },
    reset_btn: { ar: 'إعادة التسجيل', en: 'Re-record', th: 'บันทึกเสียงใหม่' },
    submit_btn: { ar: 'تحليل النطق', en: 'Analyze Pronunciation', th: 'วิเคราะห์การออกเสียง' },
    send_teacher_btn: { ar: 'تقييم وإرسال للمعلم', en: 'Evaluate & Send to Teacher', th: 'ประเมินและส่งให้ครู' },
    sending_teacher_msg: { ar: 'جارٍ التقييم والإرسال...', en: 'Evaluating & sending...', th: 'กำลังประเมินและส่ง...' },
    analyzing_msg: { ar: 'جارٍ تحليل النطق...', en: 'Analyzing pronunciation...', th: 'กำลังวิเคราะห์การออกเสียง...' },
    tab_result: { ar: 'النتيجة', en: 'Result', th: 'ผลลัพธ์' },
    tab_acoustic: { ar: 'مقارنة صوتية', en: 'Acoustic', th: 'เปรียบเทียบเสียง' },
    tab_visual: { ar: 'مقارنة بصرية', en: 'Visual', th: 'กราฟเสียง' },
    grade_label: { ar: 'التقدير', en: 'Grade', th: 'เกรด' },
    heard_label: { ar: 'النطق المسموع', en: 'Heard', th: 'เสียงที่ได้ยิน' },
    makhraj_label: { ar: 'نصيحة المخرج', en: 'Articulation tip', th: 'คำแนะนำการออกเสียง' },
    text_match_label: { ar: 'مطابقة النص والتشكيل', en: 'Text & diacritics match', th: 'ความตรงของคำและสระ' },
    acoustic_match_label: { ar: 'تطابق البصمة مع المعلم', en: 'Acoustic match with teacher', th: 'ความคล้ายคลึงเสียงกับครู' },
    previous_recordings_title: { ar: 'تسجيلاتك السابقة لهذه البطاقة', en: 'Your previous recordings', th: 'การบันทึกเสียงก่อนหน้าของคุณ' },
    open_recording_btn: { ar: 'فتح التسجيل', en: 'Open Recording', th: 'เปิดฟังเสียง' },
    score_label: { ar: 'النتيجة', en: 'Score', th: 'คะแนน' },
    completed_badge: { ar: 'تم التسليم ✓', en: 'Submitted ✓', th: 'ส่งงานเรียบร้อย ✓' },
    teacher_review_btn: { ar: 'تصحيح المعلم', en: 'Teacher Review', th: 'ผลตรวจจากครู' },
    sec_unit: { ar: 'ث', en: 's', th: 'วิ' },
  },
  catch: {
    title_badge: { ar: 'تحدي اصطياد الكلمات AR', en: 'AR Word Catch', th: 'เกมจับคำ AR' },
    preview_notice: { ar: 'وضع المعاينة: لا تُحفظ النقاط إلا بحساب مشترك.', en: 'Preview mode: scores save for signed-in subscribers only.', th: 'โหมดตัวอย่าง: บันทึกคะแนนเฉพาะสมาชิกที่เข้าสู่ระบบ' },
    start_btn: { ar: 'ابدأ التحدي', en: 'Start Challenge', th: 'เริ่มเกม' },
    retry_btn: { ar: 'إعادة اللعب', en: 'Play Again', th: 'เล่นอีกครั้ง' },
    score_label: { ar: 'النقاط', en: 'Points', th: 'คะแนน' },
    time_label: { ar: 'الوقت', en: 'Time', th: 'เวลา' },
    completed_badge: { ar: 'أتممت التحدي ✓', en: 'Challenge Complete ✓', th: 'ผ่านด่านเรียบร้อย ✓' },
    camera_hint: { ar: 'اسمح بالوصول إلى الكاميرا للاستمتاع بتحدي الواقع المعزز', en: 'Allow camera access to play the AR challenge', th: 'อนุญาตการใช้กล้องเพื่อเล่นเกม AR' },
  },
  writing: {
    title_badge: { ar: 'تمرين الكتابة AR', en: 'AR Writing Practice', th: 'แบบฝึกหัดเขียน AR' },
    preview_notice: { ar: 'وضع المعاينة: لا تُحفظ الكتابة إلا بحساب مشترك.', en: 'Preview mode: submissions save for signed-in subscribers only.', th: 'โหมดตัวอย่าง: บันทึกงานเขียนเฉพาะสมาชิกที่เข้าสู่ระบบ' },
    clear_btn: { ar: 'مسح اللوحة', en: 'Clear Board', th: 'ล้างกระดาน' },
    submit_btn: { ar: 'إرسال الكتابة', en: 'Submit Writing', th: 'ส่งงานเขียน' },
    save_photo_btn: { ar: 'حفظ الصورة', en: 'Save Image', th: 'บันทึกรูปภาพ' },
    next_step_btn: { ar: 'الخطوة التالية', en: 'Next Step', th: 'ขั้นตอนถัดไป' },
    completed_badge: { ar: 'تم الإرسال ✓', en: 'Submitted ✓', th: 'ส่งเรียบร้อย ✓' },
    guide_hint: { ar: 'تتبّع مسار الحرف داخل اللوحة بدقة', en: 'Trace the letter strokes carefully on the board', th: 'ลากเส้นตามรอยตัวอักษรบนกระดานอย่างตั้งใจ' },
  },
  hotspots: {
    card_badge: { ar: 'بطاقة تفاعلية', en: 'Interactive Card', th: 'การ์ดโต้ตอบ' },
    page_label: { ar: 'صفحة', en: 'Page', th: 'หน้า' },
    close_btn: { ar: 'إغلاق', en: 'Close', th: 'ปิด' },
    images_heading: { ar: 'الصور التوضيحية', en: 'Illustrations', th: 'ภาพประกอบ' },
    zoom_fullscreen: { ar: 'تكبير ملء الشاشة', en: 'Full screen', th: 'ขยายเต็มหน้าจอ' },
    zoom_out: { ar: 'تصغير الصورة', en: 'Close zoom', th: 'ย่อรูปภาพ' },
    video_heading: { ar: 'فيديو الشرح', en: 'Explanation Video', th: 'วิดีโออธิบาย' },
    open_new_tab: { ar: 'فتح في نافذة جديدة', en: 'Open in new tab', th: 'เปิดในหน้าต่างใหม่' },
    video_unsupported: { ar: 'المتصفح لا يدعم تشغيل الفيديو.', en: 'Your browser does not support video playback.', th: 'เบราว์เซอร์ของคุณไม่รองรับการเล่นวิดีโอ' },
    audio_heading: { ar: 'الشرح الصوتي', en: 'Audio Explanation', th: 'เสียงอธิบาย' },
    audio_error: { ar: 'تعذر تشغيل الملف الصوتي مباشرة.', en: 'Could not play the audio file directly.', th: 'ไม่สามารถเล่นไฟล์เสียงโดยตรงได้' },
    model3d_heading: { ar: 'نموذج ثلاثي الأبعاد (3D)', en: '3D Model', th: 'โมเดล 3 มิติ (3D)' },
    open_file: { ar: 'فتح الملف', en: 'Open file', th: 'เปิดไฟล์' },
    open_link: { ar: 'فتح الرابط', en: 'Open Link', th: 'เปิดลิงก์' },
    transparent_label: { ar: 'شفاف', en: 'Transparent', th: 'โปร่งใส' },
    solid_label: { ar: 'صلب', en: 'Solid', th: 'ทึบ' },
    auto_rotate: { ar: 'دوران تلقائي', en: 'Auto-rotate', th: 'หมุนอัตโนมัติ' },
    reset_view: { ar: 'إعادة ضبط الزاوية', en: 'Reset view', th: 'รีเซ็ตมุมมอง' },
    drag_hint: { ar: 'اسحب للتدوير · قرّب بالإصبعين', en: 'Drag to rotate · Pinch to zoom', th: 'ลากเพื่อหมุน · ถ่างนิ้วเพื่อซูม' },
    schedule_locked_title: { ar: 'هذا الدرس مغلق حالياً حسب الجدول الزمني', en: 'This lesson is currently locked by schedule', th: 'บทเรียนนี้ถูกล็อกตามตารางเรียนในขณะนี้' },
  },
};

function storageKey(mod: ExerciseModuleKey): string {
  return `flipbook_exercise_tr_v1_${mod}`;
}

export function getExerciseBlockId(mod: ExerciseModuleKey): string {
  return `${EXERCISE_TR_BLOCK_PREFIX}${mod}__`;
}

export function getActiveUiLang(
  preferredLang?: string | null,
  langOverride?: ExerciseLang | null
): ExerciseLang {
  if (langOverride === 'ar' || langOverride === 'en' || langOverride === 'th') {
    return langOverride;
  }
  try {
    const saved = String(localStorage.getItem('flipbook_portal_lang') || '').trim().toLowerCase();
    if (saved === 'ar' || saved === 'en' || saved === 'th') return saved;
  } catch {}
  const sub = String(preferredLang || '').trim().toLowerCase();
  if (sub === 'ar' || sub === 'en' || sub === 'th') return sub;
  return 'ar';
}

export function normalizeExerciseTr(
  mod: ExerciseModuleKey,
  raw?: unknown
): ExerciseTranslationsData {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, any>) : {};
  const defaults = EXERCISE_DEFAULT_STATIC_TEXTS[mod];
  const staticTexts: Record<string, TrEntry> = {};
  for (const key of Object.keys(defaults)) {
    const src = obj.staticTexts?.[key];
    staticTexts[key] = {
      ar: src?.ar !== undefined ? String(src.ar) : defaults[key].ar,
      en: src?.en !== undefined ? String(src.en) : defaults[key].en,
      th: src?.th !== undefined ? String(src.th) : defaults[key].th,
    };
  }
  const dynamicTexts: Record<string, TrEntry> = {};
  if (obj.dynamicTexts && typeof obj.dynamicTexts === 'object') {
    for (const [k, v] of Object.entries(obj.dynamicTexts as Record<string, any>)) {
      if (!v || typeof v !== 'object') continue;
      dynamicTexts[k] = {
        ar: v.ar !== undefined ? String(v.ar) : '',
        en: v.en !== undefined ? String(v.en) : '',
        th: v.th !== undefined ? String(v.th) : '',
      };
    }
  }
  return { staticTexts, dynamicTexts };
}

export function getExerciseTrLocal(mod: ExerciseModuleKey): ExerciseTranslationsData {
  try {
    const raw = localStorage.getItem(storageKey(mod));
    if (!raw) return normalizeExerciseTr(mod);
    return normalizeExerciseTr(mod, JSON.parse(raw));
  } catch {
    return normalizeExerciseTr(mod);
  }
}

export function saveExerciseTrLocal(
  mod: ExerciseModuleKey,
  data: ExerciseTranslationsData
): void {
  try {
    localStorage.setItem(storageKey(mod), JSON.stringify(normalizeExerciseTr(mod, data)));
  } catch {}
}

export async function fetchExerciseTrFromSheets(
  mod: ExerciseModuleKey
): Promise<ExerciseTranslationsData> {
  try {
    const res = await fetchHomeContentFromSheets();
    const blockId = getExerciseBlockId(mod);
    const block = Array.isArray(res.blocks) ? res.blocks.find((b) => b.id === blockId) : undefined;
    if (block?.body) {
      const normalized = normalizeExerciseTr(mod, JSON.parse(block.body));
      saveExerciseTrLocal(mod, normalized);
      return normalized;
    }
  } catch {}
  return getExerciseTrLocal(mod);
}

export async function saveExerciseTrToSheets(
  adminToken: string,
  mod: ExerciseModuleKey,
  data: ExerciseTranslationsData
): Promise<{ success: boolean; message: string }> {
  const normalized = normalizeExerciseTr(mod, data);
  saveExerciseTrLocal(mod, normalized);
  setPortalAuthContext({ adminToken });

  const blockId = getExerciseBlockId(mod);
  const fetched = await fetchHomeContentFromSheets();
  const baseBlocks = Array.isArray(fetched.blocks) ? fetched.blocks : [];
  const filtered = baseBlocks.filter((b) => b.id !== blockId);
  const newBlock: HomeContentBlock = {
    id: blockId,
    type: 'announcement',
    title: `ترجمات ${EXERCISE_MODULE_LABELS[mod]}`,
    body: JSON.stringify(normalized),
    enabled: false,
    sortOrder: 10010,
  };
  const res = await saveHomeContentToSheets('/api/portal', [...filtered, newBlock]);
  return {
    success: res.success,
    message: res.success
      ? `تم حفظ ترجمات ${EXERCISE_MODULE_LABELS[mod]} ومزامنتها بنجاح.`
      : res.message || 'تم الحفظ محلياً، وتعذر الحفظ السحابي.',
  };
}

export function getExStaticText(
  data: ExerciseTranslationsData | undefined,
  mod: ExerciseModuleKey,
  key: string,
  lang: ExerciseLang
): string {
  const entry = data?.staticTexts?.[key] || EXERCISE_DEFAULT_STATIC_TEXTS[mod]?.[key];
  if (!entry) return '';
  if (lang === 'th') return (entry.th || entry.ar || '').trim();
  if (lang === 'en') return (entry.en || entry.ar || '').trim();
  return (entry.ar || '').trim();
}

export function getExDynamicText(
  data: ExerciseTranslationsData | undefined,
  key: string,
  fallbackAr: string,
  lang: ExerciseLang
): string {
  if (lang === 'ar') return fallbackAr;
  const entry = data?.dynamicTexts?.[key];
  if (!entry) return fallbackAr;
  if (lang === 'th') return (entry.th || entry.en || fallbackAr).trim();
  return (entry.en || fallbackAr).trim();
}

export function getExLocalizedAudioUrl(
  data: ExerciseTranslationsData | undefined,
  itemKey: string,
  fallbackArUrl: string,
  lang: ExerciseLang
): string {
  if (lang === 'ar') return fallbackArUrl;
  const entry = data?.dynamicTexts?.[`${itemKey}__aud`];
  if (!entry) return fallbackArUrl;
  const picked = lang === 'th' ? entry.th : entry.en;
  return (picked || '').trim() || fallbackArUrl;
}

export function makeExerciseAudioKey(
  subjectName: string,
  exerciseNumber: number | string,
  suffix = 'q'
): string {
  const normSubj = String(subjectName || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '_');
  const num = Math.max(1, Number(exerciseNumber) || 1);
  return `exk_${normSubj}_${num}_${suffix}`;
}

export function getExLocalizedAudioUrlMulti(
  data: ExerciseTranslationsData | undefined,
  candidateKeys: string[],
  fallbackArUrl: string,
  lang: ExerciseLang
): string {
  if (lang === 'ar') return fallbackArUrl;
  for (const key of candidateKeys) {
    if (!key) continue;
    const entry = data?.dynamicTexts?.[`${key}__aud`];
    if (!entry) continue;
    const picked = (lang === 'th' ? entry.th : entry.en || '').trim();
    if (picked) return picked;
  }
  return fallbackArUrl;
}


