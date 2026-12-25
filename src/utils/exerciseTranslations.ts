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
  | 'writing';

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
};

export const EXERCISE_STATIC_METADATA: Record<ExerciseModuleKey, ExerciseStaticMeta[]> = {
  matching: [
    { key: 'title_badge', labelAr: 'شارة اسم التمرين', group: 'الترويسة والواجهة' },
    { key: 'preview_notice', labelAr: 'تنبيه وضع المعاينة', group: 'الترويسة والواجهة' },
    { key: 'refresh_btn', labelAr: 'زر «تحديث»', group: 'الترويسة والواجهة' },
    { key: 'check_answers_btn', labelAr: 'زر «تحقق من الإجابات»', group: 'التحكم والنتائج' },
    { key: 'submit_btn', labelAr: 'زر «حفظ وإرسال»', group: 'التحكم والنتائج' },
    { key: 'reset_btn', labelAr: 'زر «إعادة المحاولة»', group: 'التحكم والنتائج' },
    { key: 'score_label', labelAr: 'تسمية «الدرجة»', group: 'التحكم والنتائج' },
    { key: 'completed_badge', labelAr: 'شارة «مكتمل ✓»', group: 'التحكم والنتائج' },
    { key: 'correct_msg', labelAr: 'رسالة الإجابة الصحيحة', group: 'التحكم والنتائج' },
    { key: 'wrong_msg', labelAr: 'رسالة الإجابة غير الصحيحة', group: 'التحكم والنتائج' },
    { key: 'teacher_review_btn', labelAr: 'زر «تصحيح المعلم»', group: 'الترويسة والواجهة' },
    { key: 'voice_hint', labelAr: 'توجيه الإجابة الصوتية', group: 'التحكم والنتائج' },
  ],
  dictation: [
    { key: 'title_badge', labelAr: 'شارة اسم التمرين', group: 'الترويسة والواجهة' },
    { key: 'preview_notice', labelAr: 'تنبيه وضع المعاينة', group: 'الترويسة والواجهة' },
    { key: 'listen_btn', labelAr: 'زر «استمع»', group: 'التحكم والنتائج' },
    { key: 'input_placeholder', labelAr: 'نص خانة كتابة الإملاء', group: 'التحكم والنتائج' },
    { key: 'submit_btn', labelAr: 'زر «تحقق / إرسال»', group: 'التحكم والنتائج' },
    { key: 'next_btn', labelAr: 'زر «التالي»', group: 'التحكم والنتائج' },
    { key: 'reset_btn', labelAr: 'زر «إعادة المحاولة»', group: 'التحكم والنتائج' },
    { key: 'score_label', labelAr: 'تسمية «الدرجة»', group: 'التحكم والنتائج' },
    { key: 'completed_badge', labelAr: 'شارة «مكتمل ✓»', group: 'التحكم والنتائج' },
    { key: 'correct_msg', labelAr: 'رسالة الإجابة الصحيحة', group: 'التحكم والنتائج' },
    { key: 'wrong_msg', labelAr: 'رسالة الإجابة غير الصحيحة', group: 'التحكم والنتائج' },
    { key: 'teacher_review_btn', labelAr: 'زر «تصحيح المعلم»', group: 'الترويسة والواجهة' },
  ],
  pronunciation: [
    { key: 'title_badge', labelAr: 'شارة اسم التمرين', group: 'الترويسة والواجهة' },
    { key: 'preview_notice', labelAr: 'تنبيه وضع المعاينة', group: 'الترويسة والواجهة' },
    { key: 'listen_btn', labelAr: 'زر «استمع للنطق الصحيح»', group: 'التحكم والنتائج' },
    { key: 'record_btn', labelAr: 'زر «ابدأ التسجيل»', group: 'التحكم والنتائج' },
    { key: 'stop_btn', labelAr: 'زر «إيقاف التسجيل»', group: 'التحكم والنتائج' },
    { key: 'submit_btn', labelAr: 'زر «إرسال للتقييم»', group: 'التحكم والنتائج' },
    { key: 'reset_btn', labelAr: 'زر «إعادة التسجيل»', group: 'التحكم والنتائج' },
    { key: 'score_label', labelAr: 'تسمية «النتيجة»', group: 'التحكم والنتائج' },
    { key: 'completed_badge', labelAr: 'شارة «تم التسليم ✓»', group: 'التحكم والنتائج' },
    { key: 'analyzing_msg', labelAr: 'رسالة «جارٍ تحليل النطق...»', group: 'التحكم والنتائج' },
    { key: 'teacher_review_btn', labelAr: 'زر «تصحيح المعلم»', group: 'الترويسة والواجهة' },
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
};

export const EXERCISE_DEFAULT_STATIC_TEXTS: Record<ExerciseModuleKey, Record<string, TrEntry>> = {
  matching: {
    title_badge: { ar: 'تمرين وصل / المطابقة', en: 'Word Matching', th: 'แบบฝึกหัดจับคู่คำ' },
    preview_notice: { ar: 'وضع المعاينة: لا تُحفظ الإجابات إلا بحساب مشترك.', en: 'Preview mode: answers save for signed-in subscribers only.', th: 'โหมดตัวอย่าง: บันทึกคำตอบเฉพาะสมาชิกที่เข้าสู่ระบบ' },
    refresh_btn: { ar: 'تحديث', en: 'Refresh', th: 'รีเฟรช' },
    check_answers_btn: { ar: 'تحقق من الإجابات', en: 'Check Answers', th: 'ตรวจคำตอบ' },
    submit_btn: { ar: 'حفظ وإرسال', en: 'Save & Submit', th: 'บันทึกและส่ง' },
    reset_btn: { ar: 'إعادة المحاولة', en: 'Try Again', th: 'ลองอีกครั้ง' },
    score_label: { ar: 'الدرجة', en: 'Score', th: 'คะแนน' },
    completed_badge: { ar: 'مكتمل ✓', en: 'Completed ✓', th: 'เสร็จสมบูรณ์ ✓' },
    correct_msg: { ar: 'أحسنت! إجابة صحيحة', en: 'Great job! Correct match', th: 'เก่งมาก! จับคู่ถูกต้อง' },
    wrong_msg: { ar: 'حاول مرة أخرى', en: 'Try again', th: 'ลองใหม่อีกครั้ง' },
    teacher_review_btn: { ar: 'تصحيح المعلم', en: 'Teacher Review', th: 'ผลตรวจจากครู' },
    voice_hint: { ar: 'اضغط الميكروفون لنطق الإجابة أو اختر من الخيارات', en: 'Tap the mic to speak or choose an option', th: 'แตะไมโครโฟนเพื่อพูดหรือเลือกคำตอบ' },
  },
  dictation: {
    title_badge: { ar: 'تمرين الإملاء', en: 'Dictation Exercise', th: 'แบบฝึกหัดเขียนตามคำบอก' },
    preview_notice: { ar: 'وضع المعاينة: لا تُحفظ الإجابات إلا بحساب مشترك.', en: 'Preview mode: answers save for signed-in subscribers only.', th: 'โหมดตัวอย่าง: บันทึกคำตอบเฉพาะสมาชิกที่เข้าสู่ระบบ' },
    listen_btn: { ar: 'استمع', en: 'Listen', th: 'ฟังเสียง' },
    input_placeholder: { ar: 'اكتب ما سمعته هنا...', en: 'Type what you hear...', th: 'พิมพ์สิ่งที่คุณได้ยินที่นี่...' },
    submit_btn: { ar: 'تحقق وإرسال', en: 'Check & Submit', th: 'ตรวจและส่งคำตอบ' },
    next_btn: { ar: 'التالي', en: 'Next', th: 'ถัดไป' },
    reset_btn: { ar: 'إعادة المحاولة', en: 'Try Again', th: 'ลองอีกครั้ง' },
    score_label: { ar: 'الدرجة', en: 'Score', th: 'คะแนน' },
    completed_badge: { ar: 'مكتمل ✓', en: 'Completed ✓', th: 'เสร็จสมบูรณ์ ✓' },
    correct_msg: { ar: 'ممتاز! إملاء صحيح', en: 'Excellent! Correct spelling', th: 'ยอดเยี่ยม! สะกดถูกต้อง' },
    wrong_msg: { ar: 'توجد أخطاء إملائية، حاول مجدداً', en: 'Spelling mismatch, please try again', th: 'การสะกดยังไม่ถูกต้อง ลองอีกครั้ง' },
    teacher_review_btn: { ar: 'تصحيح المعلم', en: 'Teacher Review', th: 'ผลตรวจจากครู' },
  },
  pronunciation: {
    title_badge: { ar: 'تمرين النطق', en: 'Pronunciation Practice', th: 'แบบฝึกหัดออกเสียง' },
    preview_notice: { ar: 'وضع المعاينة: لا تُحفظ التسجيلات إلا بحساب مشترك.', en: 'Preview mode: recordings save for signed-in subscribers only.', th: 'โหมดตัวอย่าง: บันทึกเสียงเฉพาะสมาชิกที่เข้าสู่ระบบ' },
    listen_btn: { ar: 'استمع للنطق الصحيح', en: 'Listen to Model', th: 'ฟังการออกเสียงที่ถูกต้อง' },
    record_btn: { ar: 'ابدأ التسجيل', en: 'Start Recording', th: 'เริ่มบันทึกเสียง' },
    stop_btn: { ar: 'إيقاف التسجيل', en: 'Stop Recording', th: 'หยุดบันทึกเสียง' },
    submit_btn: { ar: 'إرسال للتقييم', en: 'Submit for Review', th: 'ส่งเพื่อตรวจประเมิน' },
    reset_btn: { ar: 'إعادة التسجيل', en: 'Re-record', th: 'บันทึกเสียงใหม่' },
    score_label: { ar: 'النتيجة', en: 'Score', th: 'คะแนน' },
    completed_badge: { ar: 'تم التسليم ✓', en: 'Submitted ✓', th: 'ส่งงานเรียบร้อย ✓' },
    analyzing_msg: { ar: 'جارٍ تحليل النطق...', en: 'Analyzing pronunciation...', th: 'กำลังวิเคราะห์การออกเสียง...' },
    teacher_review_btn: { ar: 'تصحيح المعلم', en: 'Teacher Review', th: 'ผลตรวจจากครู' },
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
};

function storageKey(mod: ExerciseModuleKey): string {
  return `flipbook_exercise_tr_v1_${mod}`;
}

export function getExerciseBlockId(mod: ExerciseModuleKey): string {
  return `${EXERCISE_TR_BLOCK_PREFIX}${mod}__`;
}

export function getActiveUiLang(preferredLang?: string | null): ExerciseLang {
  const sub = String(preferredLang || '').trim().toLowerCase();
  if (sub === 'ar' || sub === 'en' || sub === 'th') return sub;
  try {
    const saved = String(localStorage.getItem('flipbook_portal_lang') || '').trim().toLowerCase();
    if (saved === 'ar' || saved === 'en' || saved === 'th') return saved;
  } catch {}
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
