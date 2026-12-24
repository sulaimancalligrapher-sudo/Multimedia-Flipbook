import React, { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  X,
  UserPlus,
  Send,
  Upload,
  Camera,
  Check,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  Loader2,
  ExternalLink,
  Copy,
  Trash2,
  RotateCw,
  ArrowLeft,
  Bot,
  FileText,
  Sparkles,
  LogIn,
  Download,
  Mail,
  ShieldCheck,
  ShieldOff,
  Phone,
  MessageCircle,
} from 'lucide-react';
import {
  PortalSettingsConfig,
  RegistrationAttachment,
  RegistrationQuestion,
  StudentRegistrant,
} from '../bridge/types';
import {
  buildTelegramBotStartLink,
  submitPortalRegistrationToSheets,
  uploadPortalFileToDrive,
} from '../utils/portalSheets';
import { getDirectImageUrl } from '../utils/mediaUrl';
import {
  getFastOptionalGeolocation,
  getOrCreateDeviceId,
  sanitizeExternalUrl,
} from '../bridge/portalApi';
import { SupportedLang } from '../bridge/translations';
import { PrivacyPolicyModal } from '../bridge/storeStub';

interface PortalRegistrationModalProps {
  isOpen: boolean;
  onClose: () => void;
  questions: RegistrationQuestion[];
  portalSettings: PortalSettingsConfig;
  stage1ProgramName?: string;
  preselectedProgramLabel?: string;
  initialPrefilledName?: string;
  webhookUrl: string;
  currentLang?: SupportedLang;
  onSelectLang?: (lang: SupportedLang) => void;
  onInstantEnterStudentPage: (student: StudentRegistrant) => void;
  onOpenExistingLogin: () => void;
}

const REG_UI = {
  ar: {
    title: 'استمارة التسجيل والالتحاق بالمنصة',
    subtitle: 'أكمل البيانات التالية للدخول الفوري إلى القسم التمهيدي الافتراضي وتجربة الآلية',
    required: 'مطلوب',
    optional: 'اختياري',
    guideLink: 'دليل توضيحي',
    uploadFile: 'رفع ملف أو صورة',
    cameraCapture: 'تصوير بالكاميرا',
    uploading: 'جاري الرفع إلى Google Drive...',
    uploadedOk: 'تم الحفظ في Google Drive',
    openFile: 'معاينة الملف',
    removeFile: 'حذف',
    submitBtn: 'إرسال التسجيل وإنشاء رقم الدخول',
    submittingBtn: 'جاري التسجيل وإرسال الإشعارات...',
    haveAccount: 'لديك رقم مشترك بالفعل؟ تسجيل الدخول',
    successBadge: 'تم التسجيل بنجاح — المرحلة التمهيدية',
    successTitle: 'أهلاً بك! حسابك جاهز للدخول المباشر',
    successSubtitle:
      'تم حفظ طلبك وإشعار الإدارة بنجاح. يمكنك ربط تيليغرام عبر الرابط أو رمز QR أدناه ثم الدخول المباشر باسمك ورقمك.',
    emailSentBadge: 'تم إرسال رسالة تأكيد بالرابطين ورمزي QR إلى بريدك الإلكتروني:',
    emailFailedTitle: 'تعذر إرسال رسالة البريد الإلكتروني تلقائياً إلى:',
    emailFailedHint: 'يمكنك حفظ بيانات الدخول أعلاه وتصوير رمز QR لتيليغرام مباشرة.',
    regIdLabel: 'رقم التسجيل الخاص بك (ID)',
    copyId: 'نسخ الرقم',
    copied: 'تم النسخ',
    tgStepTitle: 'ربط بوت تيليغرام المباشر (رابط + QR)',
    tgStepDesc:
      'افتح الرابط أو امسح رمز QR واضغط Start في تيليغرام ليتم ربط معرفك تلقائياً وتلقي إشعار قبولك وترقيتك للبرنامج الأساسي.',
    tgBtn: 'فتح رابط تيليغرام المباشر الآن',
    tgNoBotHint:
      'بمجرد ضبط اسم مستخدم البوت في إعدادات تيليغرام، سيظهر رابط الربط التلقائي هنا.',
    enterNowBtn: 'الدخول الآن إلى صفحتي الخاصة والبيانات الافتراضية',
    camTitle: 'التقاط صورة مباشرة بالكاميرا',
    camRetake: 'إعادة التقاط',
    camConfirm: 'اعتماد ورفع الصورة',
    camSnap: 'التقاط الآن',
    camSwitch: 'تبديل الكاميرا',
    langLabel: 'لغة واجهة المشترك والتقارير المفضلة (PDF / البريد / تيليغرام)',
    selectPlaceholder: '-- اختر من القائمة --',
    humanCheckTitle: 'التحقق الأمني لحماية التسجيل',
    humanCheckLabel: 'أنا لست روبوتاً',
    humanVerified: 'تم التحقق بنجاح',
    humanQuestionPrefix: 'أجب عن السؤال السريع:',
    humanPlaceholder: 'الناتج',
    humanError: 'يرجى تأكيد أنك لست روبوتاً والإجابة عن سؤال التحقق بشكل صحيح.',
    humanFastError: 'يرجى مراجعة بيانات الاستمارة لثوانٍ قبل الإرسال.',
    requiredFieldError: 'هذا الحقل مطلوب، يرجى إكماله قبل الإرسال.',
    emailInvalidError: 'صيغة البريد الإلكتروني غير صحيحة (مثال: name@gmail.com).',
    emailTypoHint: 'هل تقصد:',
    emailApplyFix: 'تصحيح تلقائي',
    phoneInvalidError: 'يرجى إدخال رقم هاتف صحيح (9 إلى 15 رقماً، مثل 0812345678 أو +66812345678).',
    formErrorsBanner: 'يرجى مراجعة الحقول المظللة باللون الأحمر أسفلها وإكمال المطلوب:',
    socialPrimaryHint: 'سجّل حساب لاين أو فيسبوك (أو اضغط «لا يوجد» لإظهار قنوات أخرى)',
    socialLineLabel: 'حساب LINE (لاين)',
    socialLinePlaceholder: 'معرّف LINE أو رابط الدعوة',
    socialFacebookLabel: 'حساب Facebook (فيسبوك)',
    socialFacebookPlaceholder: 'اسم الحساب أو رابط الملف الشخصي',
    socialNoneBtn: 'لا يوجد',
    socialNoneSelected: 'تم التحديد: لا يوجد',
    socialAltTitle: 'بما أنه لا يوجد لاين أو فيسبوك، يُرجى تسجيل قناة تواصل واحدة على الأقل (أو تحديد لا يوجد):',
    socialAltNoneAllBtn: 'لا أملك أياً من هذه الحسابات الأربعة',
    socialWhatsappLabel: 'WhatsApp (واتساب)',
    socialTelegramLabel: 'Telegram (تيليغرام)',
    socialInstagramLabel: 'Instagram (إنستغرام)',
    socialXLabel: 'X (تويتر سابقاً)',
    socialFallbackLabel: 'كيف نتواصل معك؟ (إلزامي عند عدم توفر أي حساب)',
    socialFallbackPlaceholder: 'اكتب الطريقة المناسبة للتواصل معك (مثل: عبر هاتف ولي الأمر، بريد آخر، وقت محدد...)',
    socialPrimaryError: 'يرجى إدخال معرّف LINE أو Facebook، أو الضغط على زر «لا يوجد» بجانب الحقل غير المتوفر.',
    socialSecondaryError: 'يرجى إدخال إحدى القنوات البديلة أعلاه، أو تحديد «لا يوجد» لها ليظهر حقل «كيف نتواصل معك؟».',
    socialFallbackError: 'يرجى كتابة طريقة التواصل المناسبة معك في الحقل الأخير.',
    socialInvalidValueError: 'يرجى كتابة معرّف أو رابط صحيح أو استخدام زر «لا يوجد».',
    blockedBadge: 'تنبيه إداري',
    blockedTitle: 'تعذّر إتمام التسجيل المباشر',
    blockedBody:
      'توجد مشكلة تمنع إتمام التسجيل تلقائياً في الوقت الحالي. يُرجى التواصل المباشر مع الإدارة عبر أي من قنوات التواصل التالية لاستكمال التحقق والتسجيل:',
    blockedChannelsTitle: 'قنوات التواصل المتاحة مع الإدارة:',
    blockedPhoneLabel: 'الاتصال / الهاتف',
    blockedEmailLabel: 'البريد الإلكتروني',
    blockedWhatsappLabel: 'واتساب المباشر',
    blockedTelegramLabel: 'بوت تيليغرام',
    blockedNoChannels: 'يرجى التواصل مباشرة مع إدارة المنصة.',
    blockedCloseBtn: 'إغلاق النافذة',
  },
  en: {
    title: 'Academy Registration Application',
    subtitle: 'Complete your details for instant access to the introductory stage',
    required: 'Required',
    optional: 'Optional',
    guideLink: 'Guide',
    uploadFile: 'Upload File / Image',
    cameraCapture: 'Camera Photo',
    uploading: 'Uploading to Google Drive...',
    uploadedOk: 'Saved to Google Drive',
    openFile: 'Open File',
    removeFile: 'Remove',
    submitBtn: 'Submit Registration & Generate ID',
    submittingBtn: 'Submitting & sending notifications...',
    haveAccount: 'Already have a Subscriber ID? Sign In',
    successBadge: 'Registration Complete — Stage 1',
    successTitle: 'Welcome! Your introductory account is ready',
    successSubtitle:
      'Your application has been saved. Link Telegram via the button or QR code below, then enter directly using your Name & ID.',
    emailSentBadge: 'Welcome email with links & QR codes sent to:',
    emailFailedTitle: 'Automatic welcome email could not be delivered to:',
    emailFailedHint: 'Please copy your Registration ID and scan/save the Telegram QR below.',
    regIdLabel: 'Your Registration ID',
    copyId: 'Copy ID',
    copied: 'Copied',
    tgStepTitle: 'Direct Telegram Connection (Link + QR)',
    tgStepDesc:
      'Open the direct link or scan the QR code and press Start in Telegram so we receive your Telegram ID for instant promotion & teacher updates.',
    tgBtn: 'Open Direct Telegram Link',
    tgNoBotHint: 'Configure bot username in Admin Telegram Settings to enable instant deep linking.',
    enterNowBtn: 'Enter My Private Page (Introductory Stage)',
    camTitle: 'Direct Camera Capture',
    camRetake: 'Retake',
    camConfirm: 'Use Photo',
    camSnap: 'Capture',
    camSwitch: 'Switch Camera',
    langLabel: 'Preferred Subscriber Language (Reports, Certificates, Email & Telegram)',
    selectPlaceholder: '-- Select from list --',
    humanCheckTitle: 'Security Verification',
    humanCheckLabel: 'I am not a robot',
    humanVerified: 'Verified',
    humanQuestionPrefix: 'Quick check:',
    humanPlaceholder: 'Answer',
    humanError: 'Please confirm "I am not a robot" and enter the correct sum.',
    humanFastError: 'Please take a moment to review the form before submitting.',
    requiredFieldError: 'This field is required. Please complete it before submitting.',
    emailInvalidError: 'Please enter a valid email address (e.g. name@gmail.com).',
    emailTypoHint: 'Did you mean:',
    emailApplyFix: 'Fix',
    phoneInvalidError: 'Please enter a valid phone number (9–15 digits, e.g. 0812345678 or +66812345678).',
    formErrorsBanner: 'Please review the highlighted fields below and correct the marked errors:',
    socialPrimaryHint: 'Enter LINE or Facebook (or tap "Don\'t have" to reveal alternative channels)',
    socialLineLabel: 'LINE ID / Link',
    socialLinePlaceholder: 'LINE ID or invite link',
    socialFacebookLabel: 'Facebook Account',
    socialFacebookPlaceholder: 'Name or profile link',
    socialNoneBtn: "Don't have",
    socialNoneSelected: "Selected: Don't have",
    socialAltTitle: 'Since neither LINE nor Facebook is available, please enter at least one alternative channel (or mark "Don\'t have"):',
    socialAltNoneAllBtn: "I don't have any of these 4 channels",
    socialWhatsappLabel: 'WhatsApp',
    socialTelegramLabel: 'Telegram',
    socialInstagramLabel: 'Instagram',
    socialXLabel: 'X (Twitter)',
    socialFallbackLabel: 'How can we contact you? (Required if no social accounts)',
    socialFallbackPlaceholder: 'Write how we can reach you (e.g. guardian phone, alternate contact, preferred hours...)',
    socialPrimaryError: 'Please enter your LINE or Facebook ID, or tap "Don\'t have" beside any unavailable field.',
    socialSecondaryError: 'Please enter at least one alternative channel above, or mark all as "Don\'t have" to answer how we can contact you.',
    socialFallbackError: 'Please tell us how we can contact you in the last field.',
    socialInvalidValueError: 'Please enter a valid username/link or click "Don\'t have".',
    blockedBadge: 'Administration Notice',
    blockedTitle: 'Unable to Complete Automatic Registration',
    blockedBody:
      'There is an issue preventing automatic registration right now. Please contact the administration directly using any of the channels below to complete your verification:',
    blockedChannelsTitle: 'Available Administration Contact Channels:',
    blockedPhoneLabel: 'Phone',
    blockedEmailLabel: 'Email',
    blockedWhatsappLabel: 'WhatsApp',
    blockedTelegramLabel: 'Telegram Bot',
    blockedNoChannels: 'Please contact platform administration directly.',
    blockedCloseBtn: 'Close',
  },
  th: {
    title: 'แบบฟอร์มสมัครเรียนและลงทะเบียน',
    subtitle: 'กรอกข้อมูลเพื่อรับรหัสสมาชิกและเข้าสู่หน้าทดลองเบื้องต้นได้ทันที',
    required: 'จำเป็น',
    optional: 'ไม่บังคับ',
    guideLink: 'คำแนะนำ',
    uploadFile: 'อัปโหลดไฟล์ / รูปภาพ',
    cameraCapture: 'ถ่ายภาพด้วยกล้อง',
    uploading: 'กำลังอัปโหลดไปยัง Google Drive...',
    uploadedOk: 'บันทึกใน Google Drive แล้ว',
    openFile: 'ดูไฟล์',
    removeFile: 'ลบ',
    submitBtn: 'ส่งใบสมัครและสร้างรหัสเข้าเรียน',
    submittingBtn: 'กำลังบันทึกและส่งการแจ้งเตือน...',
    haveAccount: 'มีรหัสผู้เรียนอยู่แล้ว? เข้าสู่ระบบ',
    successBadge: 'ลงทะเบียนสำเร็จ — ขั้นตอนที่ 1',
    successTitle: 'ยินดีต้อนรับ! บัญชีเบื้องต้นของคุณพร้อมใช้งานแล้ว',
    successSubtitle:
      'ระบบได้บันทึกข้อมูลเรียบร้อยแล้ว เชื่อมต่อ Telegram ผ่านปุ่มหรือสแกน QR ด้านล่าง จากนั้นเข้าสู่หน้าส่วนตัวด้วยชื่อและรหัสของคุณทันที',
    emailSentBadge: 'ส่งอีเมลยืนยันพร้อมลิงก์และ QR Code ไปยังอีเมลของคุณแล้ว:',
    emailFailedTitle: 'ไม่สามารถส่งอีเมลอัตโนมัติไปยัง:',
    emailFailedHint: 'กรุณาบันทึกรหัสผู้เรียนและสแกน QR Telegram ด้านล่างไว้ใช้งาน',
    regIdLabel: 'รหัสลงทะเบียนของคุณ (ID)',
    copyId: 'คัดลอกรหัส',
    copied: 'คัดลอกแล้ว',
    tgStepTitle: 'เชื่อมต่อบอท Telegram โดยตรง (ลิงก์ + QR)',
    tgStepDesc: 'กดลิงก์หรือสแกน QR Code เพื่อเปิด Telegram แล้วกด Start เพื่อให้ระบบบันทึกรหัส Telegram สำหรับแจ้งเตือนผลการอนุมัติ',
    tgBtn: 'เปิดลิงก์ Telegram โดยตรง',
    tgNoBotHint: 'ผู้ดูแลระบบสามารถตั้งค่าชื่อบอทในหน้าตั้งค่า Telegram เพื่อเปิดใช้งานลิงก์ตรง',
    enterNowBtn: 'เข้าสู่หน้าส่วนตัวและข้อมูลเบื้องต้นทันที',
    camTitle: 'ถ่ายภาพด้วยกล้องโดยตรง',
    camRetake: 'ถ่ายใหม่',
    camConfirm: 'ใช้ภาพนี้',
    camSnap: 'ถ่ายภาพ',
    camSwitch: 'สลับกล้อง',
    langLabel: 'ภาษาที่ต้องการสำหรับรายงาน เกียรติบัตร และข้อความแจ้งเตือน',
    selectPlaceholder: '-- เลือกจากรายการ --',
    humanCheckTitle: 'การยืนยันความปลอดภัย',
    humanCheckLabel: 'ฉันไม่ใช่โปรแกรมอัตโนมัติ (ไม่ใช่บอท)',
    humanVerified: 'ยืนยันแล้ว',
    humanQuestionPrefix: 'คำถามยืนยัน:',
    humanPlaceholder: 'คำตอบ',
    humanError: 'กรุณาติ๊กยืนยันว่าไม่ใช่บอท และตอบคำถามบวกเลขให้ถูกต้อง',
    humanFastError: 'กรุณาตรวจสอบข้อมูลสักครู่ก่อนกดส่ง',
    requiredFieldError: 'กรุณากรอกข้อมูลในช่องนี้ให้เรียบร้อยก่อนส่ง',
    emailInvalidError: 'รูปแบบอีเมลไม่ถูกต้อง (ตัวอย่าง: name@gmail.com)',
    emailTypoHint: 'คุณหมายถึง:',
    emailApplyFix: 'แก้ไขทันที',
    phoneInvalidError: 'กรุณากรอกเบอร์โทรศัพท์ให้ถูกต้อง (9–15 หลัก เช่น 0812345678 หรือ +66812345678)',
    formErrorsBanner: 'กรุณาตรวจสอบช่องที่มีกรอบสีแดงด้านล่างและกรอกข้อมูลให้ครบถ้วน:',
    socialPrimaryHint: 'กรอก LINE หรือ Facebook (หรือกด "ไม่มี" เพื่อแสดงช่องทางติดต่ออื่น)',
    socialLineLabel: 'บัญชี LINE (ไลน์)',
    socialLinePlaceholder: 'LINE ID หรือลิงก์เพิ่มเพื่อน',
    socialFacebookLabel: 'บัญชี Facebook (เฟซบุ๊ก)',
    socialFacebookPlaceholder: 'ชื่อบัญชี หรือลิงก์โปรไฟล์',
    socialNoneBtn: 'ไม่มี',
    socialNoneSelected: 'เลือกแล้ว: ไม่มี',
    socialAltTitle: 'เนื่องจากไม่มี LINE และ Facebook กรุณากรอกช่องทางติดต่อสำรองอย่างน้อย 1 ช่องทาง (หรือกด "ไม่มี"):',
    socialAltNoneAllBtn: 'ไม่มีทั้ง 4 ช่องทางนี้',
    socialWhatsappLabel: 'WhatsApp',
    socialTelegramLabel: 'Telegram',
    socialInstagramLabel: 'Instagram',
    socialXLabel: 'X (Twitter)',
    socialFallbackLabel: 'เราจะติดต่อคุณได้อย่างไร? (จำเป็นหากไม่มีบัญชีข้างต้น)',
    socialFallbackPlaceholder: 'ระบุวิธีติดต่อที่สะดวก (เช่น เบอร์ผู้ปกครอง อีเมลสำรอง หรือช่วงเวลาที่ติดต่อได้...)',
    socialPrimaryError: 'กรุณากรอก LINE หรือ Facebook หรือกดปุ่ม "ไม่มี" ด้านข้างช่องที่ไม่มี',
    socialSecondaryError: 'กรุณากรอกช่องทางสำรองอย่างน้อย 1 ช่องทาง หรือกด "ไม่มี" ทั้งหมดเพื่อระบุวิธีติดต่ออื่น',
    socialFallbackError: 'กรุณาระบุวิธีการติดต่อของคุณในช่องสุดท้าย',
    socialInvalidValueError: 'กรุณากรอกชื่อบัญชีหรือลิงก์ที่ถูกต้อง หรือกด "ไม่มี"',
    blockedBadge: 'แจ้งเตือนจากฝ่ายบริหาร',
    blockedTitle: 'ไม่สามารถดำเนินการลงทะเบียนอัตโนมัติได้',
    blockedBody:
      'พบปัญหาในการดำเนินการลงทะเบียนของคุณในขณะนี้ กรุณาติดต่อฝ่ายบริหารโดยตรงผ่านช่องทางติดต่อทั้งหมดด้านล่างเพื่อดำเนินการตรวจสอบและลงทะเบียน:',
    blockedChannelsTitle: 'ช่องทางติดต่อฝ่ายบริหารทั้งหมด:',
    blockedPhoneLabel: 'โทรศัพท์',
    blockedEmailLabel: 'อีเมล',
    blockedWhatsappLabel: 'WhatsApp',
    blockedTelegramLabel: 'บอท Telegram',
    blockedNoChannels: 'กรุณาติดต่อฝ่ายบริหารโดยตรง',
    blockedCloseBtn: 'ปิดหน้าต่าง',
  },
} as const;

const STORAGE_KEY_REG_ATTEMPTS = 'faseeh_reg_device_attempts_v1';

interface SocialChannelsState {
  line: string;
  lineNone: boolean;
  facebook: string;
  facebookNone: boolean;
  whatsapp: string;
  whatsappNone: boolean;
  telegram: string;
  telegramNone: boolean;
  instagram: string;
  instagramNone: boolean;
  x: string;
  xNone: boolean;
  fallbackMethod: string;
}

const INITIAL_SOCIAL_STATE: SocialChannelsState = {
  line: '',
  lineNone: false,
  facebook: '',
  facebookNone: false,
  whatsapp: '',
  whatsappNone: false,
  telegram: '',
  telegramNone: false,
  instagram: '',
  instagramNone: false,
  x: '',
  xNone: false,
  fallbackMethod: '',
};

const DODGE_SOCIAL_VALUES = new Set([
  'لا يوجد',
  'لايوجد',
  'ما عندي',
  'ليس لدي',
  'ماعندي',
  'لا اعرف',
  'لا أعرف',
  'none',
  'no',
  'n/a',
  'na',
  'nil',
  'ไม่มี',
  '-',
  '—',
  '.',
]);

function normalizeAsciiDigitsClient(val: string): string {
  return String(val || '')
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
}

function validatePhoneNumberStrict(raw: string): { valid: boolean; cleaned: string } {
  const ascii = normalizeAsciiDigitsClient(raw).trim();
  if (!ascii) return { valid: false, cleaned: '' };
  // Reject letters (Arabic, Thai, English)
  if (/[a-zA-Z\u0600-\u06FF\u0E00-\u0E7F]/.test(ascii)) {
    return { valid: false, cleaned: ascii };
  }
  const hasPlus = ascii.startsWith('+');
  const digits = ascii.replace(/\D+/g, '');
  if (digits.length < 9 || digits.length > 15) {
    return { valid: false, cleaned: ascii };
  }
  // Reject obvious fake repeating numbers like 0000000000 or 1111111111
  if (/^(\d)\1{6,}$/.test(digits) || digits === '123456789' || digits === '0123456789') {
    return { valid: false, cleaned: ascii };
  }
  // If local number starting with 0, expect 9-11 digits (e.g. Thailand 08/09/06 10 digits or landline 9 digits, Saudi 05 10 digits)
  if (!hasPlus && digits.startsWith('0') && (digits.length < 9 || digits.length > 11)) {
    return { valid: false, cleaned: ascii };
  }
  // If international +, expect 10-15 digits
  if (hasPlus && digits.length < 10) {
    return { valid: false, cleaned: ascii };
  }
  const cleaned = hasPlus ? `+${digits}` : digits;
  return { valid: true, cleaned };
}

function validateEmailStrict(raw: string): boolean {
  const clean = String(raw || '').trim();
  if (!clean || clean.length > 254 || /\s/.test(clean)) return false;
  if (/[^\x20-\x7E]/.test(clean)) return false;
  if (clean.includes('..')) return false;
  const parts = clean.split('@');
  if (parts.length !== 2) return false;
  const [local, domain] = parts;
  if (!local || !domain || local.startsWith('.') || local.endsWith('.')) return false;
  if (!/^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+$/.test(local)) return false;
  if (!/^[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)+$/.test(domain)) return false;
  const tld = domain.split('.').pop() || '';
  if (!/^[a-zA-Z]{2,}$/.test(tld)) return false;
  return true;
}

const COMMON_EMAIL_DOMAIN_FIXES: Record<string, string> = {
  'gmial.com': 'gmail.com',
  'gamil.com': 'gmail.com',
  'gnail.com': 'gmail.com',
  'gmal.com': 'gmail.com',
  'gmai.com': 'gmail.com',
  'gmail.con': 'gmail.com',
  'gmail.co': 'gmail.com',
  'hotmal.com': 'hotmail.com',
  'hotmial.com': 'hotmail.com',
  'hotmail.con': 'hotmail.com',
  'yaho.com': 'yahoo.com',
  'yahoo.con': 'yahoo.com',
  'outlok.com': 'outlook.com',
  'iclod.com': 'icloud.com',
};

function getEmailTypoSuggestion(raw: string): string | null {
  const clean = String(raw || '').trim();
  const atIdx = clean.indexOf('@');
  if (atIdx <= 0) return null;
  const local = clean.slice(0, atIdx);
  const domain = clean.slice(atIdx + 1).toLowerCase();
  const fixedDomain = COMMON_EMAIL_DOMAIN_FIXES[domain];
  return fixedDomain ? `${local}@${fixedDomain}` : null;
}

function isValidSocialInput(raw: string): boolean {
  const clean = String(raw || '').trim();
  if (clean.length < 2) return false;
  if (DODGE_SOCIAL_VALUES.has(clean.toLowerCase())) return false;
  return true;
}

function getDeviceRegistrationAttemptCount(): number {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_REG_ATTEMPTS);
    const parsed = Number(raw || '0');
    return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : 0;
  } catch {
    return 0;
  }
}

function incrementDeviceRegistrationAttemptCount(): void {
  try {
    const next = getDeviceRegistrationAttemptCount() + 1;
    localStorage.setItem(STORAGE_KEY_REG_ATTEMPTS, String(next));
  } catch {}
}

export const PortalRegistrationModal: React.FC<PortalRegistrationModalProps> = ({
  isOpen,
  onClose,
  questions,
  portalSettings,
  stage1ProgramName,
  preselectedProgramLabel,
  initialPrefilledName,
  webhookUrl,
  currentLang = 'ar',
  onSelectLang,
  onInstantEnterStudentPage,
  onOpenExistingLogin,
}) => {
  const ui = REG_UI[currentLang] || REG_UI.ar;
  const dir = currentLang === 'ar' ? 'rtl' : 'ltr';

  const activeQuestions = React.useMemo(
    () =>
      questions
        .filter((q) => q.enabled !== false)
        .sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0)),
    [questions]
  );

  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [socialState, setSocialState] = useState<SocialChannelsState>(INITIAL_SOCIAL_STATE);
  const [preferredLang, setPreferredLang] = useState<SupportedLang>(currentLang);
  const [uploadingQId, setUploadingQId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [copiedId, setCopiedId] = useState(false);
  const [copiedTgLink, setCopiedTgLink] = useState(false);
  const [tgQrDataUrl, setTgQrDataUrl] = useState<string>('');
  const [blockedMode, setBlockedMode] = useState(false);
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const questionRefs = useRef<Record<string, HTMLDivElement | null>>({});

  // Human verification ("أنا لست روبوتاً"): hidden on first registration from device, shown on repeat registrations
  const createHumanChallenge = () => ({
    a: Math.floor(Math.random() * 8) + 1,
    b: Math.floor(Math.random() * 8) + 1,
  });
  const [requiresHumanChallenge, setRequiresHumanChallenge] = useState<boolean>(
    () => getDeviceRegistrationAttemptCount() > 0
  );
  const [humanChecked, setHumanChecked] = useState(false);
  const [humanChallenge, setHumanChallenge] = useState<{ a: number; b: number }>(() =>
    createHumanChallenge()
  );
  const [humanAnswer, setHumanAnswer] = useState('');
  const [honeypotValue, setHoneypotValue] = useState('');
  const openedAtRef = useRef<number>(Date.now());

  const [completedResult, setCompletedResult] = useState<{
    registrationId: string;
    student: StudentRegistrant;
    telegramDeepLink: string;
    botUsername: string;
    studentEmail?: string;
    studentEmailSent?: boolean;
    studentEmailError?: string;
  } | null>(null);

  // Camera capture state
  const [cameraQuestionId, setCameraQuestionId] = useState<string | null>(null);
  const [cameraFacing, setCameraFacing] = useState<'environment' | 'user'>('environment');
  const [capturedDataUrl, setCapturedDataUrl] = useState<string | null>(null);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((tr) => tr.stop());
      streamRef.current = null;
    }
    setCameraQuestionId(null);
    setCapturedDataUrl(null);
    setCameraError(null);
  };

  useEffect(() => {
    if (!isOpen) {
      stopCamera();
      setErrorMsg(null);
      setFieldErrors({});
      setBlockedMode(false);
      setHumanChecked(false);
      setHumanAnswer('');
      setHoneypotValue('');
    } else {
      openedAtRef.current = Date.now();
      setBlockedMode(false);
      setErrorMsg(null);
      setFieldErrors({});
      setRequiresHumanChallenge(getDeviceRegistrationAttemptCount() > 0);
      setHumanChallenge(createHumanChallenge());
      setPreferredLang(currentLang);
      if (initialPrefilledName) {
        const nameQ =
          activeQuestions.find((q) => q.id === 'q_full_name') ||
          activeQuestions.find((q) => q.label.includes('الاسم') || q.type === 'text');
        if (nameQ) {
          setAnswers((prev) =>
            prev[nameQ.id] ? prev : { ...prev, [nameQ.id]: initialPrefilledName }
          );
        }
      }
    }
  }, [isOpen, initialPrefilledName, currentLang]);

  useEffect(() => {
    const deepUrl = completedResult?.telegramDeepLink;
    if (!deepUrl) {
      setTgQrDataUrl('');
      return;
    }
    let active = true;
    QRCode.toDataURL(deepUrl, {
      width: 240,
      margin: 2,
      color: { dark: '#0369a1', light: '#ffffff' },
    })
      .then((url) => {
        if (active) setTgQrDataUrl(url);
      })
      .catch(() => {
        if (active) setTgQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [completedResult?.telegramDeepLink]);

  useEffect(() => {
    if (!cameraQuestionId || capturedDataUrl) return;
    let active = true;
    const startCam = async () => {
      setCameraError(null);
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: cameraFacing },
          audio: false,
        });
        if (!active) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
      } catch {
        setCameraError('تعذر تشغيل الكاميرا. تأكد من منح إذن الكاميرا في المتصفح.');
      }
    };
    startCam();
    return () => {
      active = false;
    };
  }, [cameraQuestionId, cameraFacing, capturedDataUrl]);

  if (!isOpen) return null;

  const getQuestionLabel = (q: RegistrationQuestion): string => {
    if (currentLang === 'en' && q.labelEn) return q.labelEn;
    if (currentLang === 'th' && q.labelTh) return q.labelTh;
    return q.label;
  };

  const getQuestionDescription = (q: RegistrationQuestion): string => {
    if (currentLang === 'en' && q.descriptionEn) return q.descriptionEn;
    if (currentLang === 'th' && q.descriptionTh) return q.descriptionTh;
    return q.description || '';
  };

  const getQuestionPlaceholder = (q: RegistrationQuestion): string => {
    if (currentLang === 'en' && q.placeholderEn) return q.placeholderEn;
    if (currentLang === 'th' && q.placeholderTh) return q.placeholderTh;
    return q.placeholder || '';
  };

  const getQuestionOptionLabel = (q: RegistrationQuestion, optIdx: number, fallback: string): string => {
    if (currentLang === 'en' && q.optionsEn?.[optIdx]) return q.optionsEn[optIdx];
    if (currentLang === 'th' && q.optionsTh?.[optIdx]) return q.optionsTh[optIdx];
    return fallback;
  };

  const clearFieldError = (key: string) => {
    setFieldErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
    setErrorMsg(null);
  };

  const handleFileSelected = async (qId: string, file: File) => {
    setErrorMsg(null);
    setUploadingQId(qId);
    try {
      const reader = new FileReader();
      const base64: string = await new Promise((resolve, reject) => {
        reader.onload = () => {
          const result = String(reader.result || '');
          const commaIdx = result.indexOf(',');
          resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
        };
        reader.onerror = () => reject(new Error('تعذر قراءة الملف.'));
        reader.readAsDataURL(file);
      });

      const uploadRes = await uploadPortalFileToDrive(
        webhookUrl,
        base64,
        `reg_${Date.now()}_${file.name}`,
        file.type || 'application/octet-stream'
      );
      if (uploadRes.success && uploadRes.url) {
        setAnswers((prev) => ({ ...prev, [qId]: uploadRes.url! }));
      } else {
        setErrorMsg(uploadRes.error || 'تعذر رفع الملف إلى Google Drive.');
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'حدث خطأ أثناء رفع الملف.');
    } finally {
      setUploadingQId(null);
    }
  };

  const handleCapturePhoto = () => {
    const vid = videoRef.current;
    if (!vid) return;
    const canvas = document.createElement('canvas');
    canvas.width = vid.videoWidth || 1280;
    canvas.height = vid.videoHeight || 720;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(vid, 0, 0, canvas.width, canvas.height);
    setCapturedDataUrl(canvas.toDataURL('image/jpeg', 0.85));
  };

  const handleConfirmCapturedPhoto = async () => {
    if (!cameraQuestionId || !capturedDataUrl) return;
    const qId = cameraQuestionId;
    const commaIdx = capturedDataUrl.indexOf(',');
    const base64 = commaIdx >= 0 ? capturedDataUrl.slice(commaIdx + 1) : capturedDataUrl;
    stopCamera();
    setUploadingQId(qId);
    try {
      const uploadRes = await uploadPortalFileToDrive(
        webhookUrl,
        base64,
        `camera_reg_${Date.now()}.jpg`,
        'image/jpeg'
      );
      if (uploadRes.success && uploadRes.url) {
        setAnswers((prev) => ({ ...prev, [qId]: uploadRes.url! }));
      } else {
        setErrorMsg(uploadRes.error || 'تعذر رفع الصورة الملتقطة إلى Google Drive.');
      }
    } finally {
      setUploadingQId(null);
    }
  };

  const scrollToFirstError = (errorsMap: Record<string, string>) => {
    const firstKey = Object.keys(errorsMap)[0];
    if (firstKey && questionRefs.current[firstKey]) {
      questionRefs.current[firstKey]?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || uploadingQId) return;
    setErrorMsg(null);

    const nextErrors: Record<string, string> = {};
    const cleanedPhones: Record<string, string> = {};

    for (const q of activeQuestions) {
      if (q.type === 'social_channels') {
        const lineEntered = socialState.line.trim();
        const fbEntered = socialState.facebook.trim();
        const lineOk = socialState.lineNone || isValidSocialInput(lineEntered);
        const fbOk = socialState.facebookNone || isValidSocialInput(fbEntered);

        if (!socialState.lineNone && lineEntered && !isValidSocialInput(lineEntered)) {
          nextErrors[q.id] = ui.socialInvalidValueError;
          continue;
        }
        if (!socialState.facebookNone && fbEntered && !isValidSocialInput(fbEntered)) {
          nextErrors[q.id] = ui.socialInvalidValueError;
          continue;
        }

        const primarySatisfied =
          (lineOk && fbOk) &&
          (!socialState.lineNone || !socialState.facebookNone);

        if (!primarySatisfied) {
          if (socialState.lineNone && socialState.facebookNone) {
            // Check secondary channels (WhatsApp, Telegram, Instagram, X)
            const hasSecondaryValue =
              (!socialState.whatsappNone && isValidSocialInput(socialState.whatsapp)) ||
              (!socialState.telegramNone && isValidSocialInput(socialState.telegram)) ||
              (!socialState.instagramNone && isValidSocialInput(socialState.instagram)) ||
              (!socialState.xNone && isValidSocialInput(socialState.x));
            const allSecondaryNone =
              socialState.whatsappNone &&
              socialState.telegramNone &&
              socialState.instagramNone &&
              socialState.xNone;

            if (!hasSecondaryValue) {
              if (allSecondaryNone) {
                if (!socialState.fallbackMethod.trim()) {
                  nextErrors[q.id] = ui.socialFallbackError;
                }
              } else {
                nextErrors[q.id] = ui.socialSecondaryError;
              }
            }
          } else {
            nextErrors[q.id] = ui.socialPrimaryError;
          }
        }
        continue;
      }

      const val = (answers[q.id] || '').trim();
      if (q.required && !val) {
        nextErrors[q.id] = ui.requiredFieldError;
        continue;
      }
      if (val && q.type === 'email' && !validateEmailStrict(val)) {
        nextErrors[q.id] = ui.emailInvalidError;
        continue;
      }
      if (val && q.type === 'phone') {
        const pRes = validatePhoneNumberStrict(val);
        if (!pRes.valid) {
          nextErrors[q.id] = ui.phoneInvalidError;
          continue;
        }
        cleanedPhones[q.id] = pRes.cleaned;
      }
    }

    if (honeypotValue.trim()) {
      setErrorMsg(ui.humanError);
      return;
    }
    if (Date.now() - openedAtRef.current < 1200) {
      setErrorMsg(ui.humanFastError);
      return;
    }

    if (requiresHumanChallenge) {
      const normalizedAns = normalizeAsciiDigitsClient(humanAnswer).trim();
      if (!humanChecked || !normalizedAns || Number(normalizedAns) !== humanChallenge.a + humanChallenge.b) {
        nextErrors.__human__ = ui.humanError;
      }
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      setErrorMsg(ui.formErrorsBanner);
      scrollToFirstError(nextErrors);
      return;
    }

    setFieldErrors({});

    // Resolve key identity values cleanly from active questions
    const nameQ =
      activeQuestions.find((q) => q.id === 'q_full_name') ||
      activeQuestions.find((q) => q.label.includes('الاسم') || q.type === 'text');
    const phoneQ =
      activeQuestions.find((q) => q.id === 'q_phone') ||
      activeQuestions.find((q) => q.type === 'phone');
    const emailQ =
      activeQuestions.find((q) => q.id === 'q_email') ||
      activeQuestions.find((q) => q.type === 'email');
    const tgQ =
      activeQuestions.find((q) => q.id === 'q_telegram') ||
      activeQuestions.find((q) => q.label.toLowerCase().includes('تيليغرام') || q.label.toLowerCase().includes('telegram'));

    const resolvedName = (nameQ ? answers[nameQ.id] : '') || Object.values(answers)[0] || '';
    if (!resolvedName.trim()) {
      const targetKey = nameQ?.id || activeQuestions[0]?.id || '__name__';
      const errMap = { [targetKey]: ui.requiredFieldError };
      setFieldErrors(errMap);
      setErrorMsg(ui.formErrorsBanner);
      scrollToFirstError(errMap);
      return;
    }

    const formattedAnswers: Record<string, string> = {};
    const attachments: RegistrationAttachment[] = [];
    const socialSummaryParts: string[] = [];
    if (tgQ && answers[tgQ.id]?.trim()) {
      socialSummaryParts.push(answers[tgQ.id].trim());
    }

    activeQuestions.forEach((q) => {
      if (q.type === 'social_channels') {
        const channelEntries: string[] = [];
        if (!socialState.lineNone && socialState.line.trim()) {
          const v = socialState.line.trim();
          formattedAnswers['LINE'] = v;
          channelEntries.push(`LINE: ${v}`);
          socialSummaryParts.push(`LINE: ${v}`);
        } else if (socialState.lineNone) {
          channelEntries.push('LINE: لا يوجد');
        }
        if (!socialState.facebookNone && socialState.facebook.trim()) {
          const v = socialState.facebook.trim();
          formattedAnswers['Facebook'] = v;
          channelEntries.push(`Facebook: ${v}`);
          socialSummaryParts.push(`Facebook: ${v}`);
        } else if (socialState.facebookNone) {
          channelEntries.push('Facebook: لا يوجد');
        }
        if (socialState.lineNone && socialState.facebookNone) {
          if (!socialState.whatsappNone && socialState.whatsapp.trim()) {
            const v = socialState.whatsapp.trim();
            formattedAnswers['WhatsApp'] = v;
            channelEntries.push(`WhatsApp: ${v}`);
            socialSummaryParts.push(`WhatsApp: ${v}`);
          }
          if (!socialState.telegramNone && socialState.telegram.trim()) {
            const v = socialState.telegram.trim();
            formattedAnswers['Telegram'] = v;
            channelEntries.push(`Telegram: ${v}`);
            socialSummaryParts.push(`Telegram: ${v}`);
          }
          if (!socialState.instagramNone && socialState.instagram.trim()) {
            const v = socialState.instagram.trim();
            formattedAnswers['Instagram'] = v;
            channelEntries.push(`Instagram: ${v}`);
            socialSummaryParts.push(`Instagram: ${v}`);
          }
          if (!socialState.xNone && socialState.x.trim()) {
            const v = socialState.x.trim();
            formattedAnswers['X'] = v;
            channelEntries.push(`X: ${v}`);
            socialSummaryParts.push(`X: ${v}`);
          }
          if (
            socialState.whatsappNone &&
            socialState.telegramNone &&
            socialState.instagramNone &&
            socialState.xNone &&
            socialState.fallbackMethod.trim()
          ) {
            const fbNote = socialState.fallbackMethod.trim();
            formattedAnswers['كيف نتواصل معك'] = fbNote;
            channelEntries.push(`تواصل بديل: ${fbNote}`);
            socialSummaryParts.push(`تواصل بديل: ${fbNote}`);
          }
        }
        if (channelEntries.length > 0) {
          formattedAnswers['قنوات التواصل'] = channelEntries.join(' · ');
        }
        return;
      }

      const rawV = (answers[q.id] || '').trim();
      const v = q.type === 'phone' ? cleanedPhones[q.id] || rawV : rawV;
      if (v) {
        formattedAnswers[q.label] = v;
        if (q.type === 'file') {
          attachments.push({ questionId: q.id, questionLabel: q.label, url: v });
        }
      }
    });
    if (preselectedProgramLabel) {
      formattedAnswers['المسار المهتم به'] = preselectedProgramLabel;
    }

    const resolvedPhone = phoneQ
      ? cleanedPhones[phoneQ.id] || answers[phoneQ.id]?.trim()
      : undefined;

    setSubmitting(true);
    try {
      const deviceId = getOrCreateDeviceId();
      const geo = await getFastOptionalGeolocation(250);
      const resolvedPrimarySocial = socialSummaryParts.join(' · ');
      const res = await submitPortalRegistrationToSheets(webhookUrl, {
        studentName: resolvedName.trim(),
        phone: resolvedPhone,
        email: emailQ ? answers[emailQ.id]?.trim() : undefined,
        telegramUsername: resolvedPrimarySocial || undefined,
        preferredLang,
        answers: formattedAnswers,
        attachments,
        settings: portalSettings,
        stage1ProgramName,
        deviceId,
        lat: geo.lat,
        lng: geo.lng,
      });

      if (res.blocked) {
        setBlockedMode(true);
        return;
      }

      if (res.success && res.registrationId && res.student) {
        incrementDeviceRegistrationAttemptCount();
        setRequiresHumanChallenge(true);
        const botU = res.botUsername || portalSettings.telegramBotUsername || '';
        const tgLink =
          res.telegramDeepLink || buildTelegramBotStartLink(botU, res.registrationId);
        const submittedEmail = emailQ ? answers[emailQ.id]?.trim() : undefined;
        setCompletedResult({
          registrationId: res.registrationId,
          student: res.student,
          telegramDeepLink: tgLink,
          botUsername: botU,
          studentEmail: submittedEmail,
          studentEmailSent: res.studentEmailSent,
          studentEmailError: res.studentEmailError,
        });
      } else {
        setErrorMsg(res.message || 'تعذر إكمال التسجيل حالياً. حاول مرة أخرى.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const resetAndClose = () => {
    stopCamera();
    setCompletedResult(null);
    setBlockedMode(false);
    setAnswers({});
    setSocialState(INITIAL_SOCIAL_STATE);
    setErrorMsg(null);
    setFieldErrors({});
    setHumanChecked(false);
    setHumanAnswer('');
    setHoneypotValue('');
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-[95] flex items-center justify-center p-3 sm:p-5 bg-slate-950/75 backdrop-blur-sm font-cairo"
      dir={dir}
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) resetAndClose();
      }}
    >
      <div className="bg-white rounded-3xl max-w-2xl w-full max-h-[92dvh] shadow-2xl border border-slate-200 overflow-hidden flex flex-col">
        {/* Top Modal Header */}
        <div
          className={`${
            blockedMode ? 'bg-slate-900' : 'bg-emerald-950'
          } text-white px-5 py-4 sm:px-7 sm:py-5 flex items-center justify-between shrink-0`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-white/10 border border-white/15 flex items-center justify-center shrink-0">
              {blockedMode ? (
                <ShieldOff className="w-5 h-5 text-amber-300" />
              ) : completedResult ? (
                <CheckCircle2 className="w-5 h-5 text-emerald-300" />
              ) : (
                <UserPlus className="w-5 h-5 text-amber-300" />
              )}
            </div>
            <div className="min-w-0">
              <h3 className="text-base sm:text-lg font-extrabold text-white truncate">
                {blockedMode
                  ? ui.blockedTitle
                  : completedResult
                  ? ui.successTitle
                  : ui.title}
              </h3>
              <p className="text-xs text-emerald-100/80 truncate">
                {blockedMode
                  ? ui.blockedBadge
                  : completedResult
                  ? ui.successBadge
                  : preselectedProgramLabel
                  ? `${preselectedProgramLabel} · ${ui.subtitle}`
                  : ui.subtitle}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {onSelectLang && (
              <div className="inline-flex items-center rounded-xl bg-white/10 border border-white/15 p-0.5">
                {(
                  [
                    { code: 'ar', label: 'عربي' },
                    { code: 'th', label: 'ไทย' },
                    { code: 'en', label: 'EN' },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.code}
                    type="button"
                    onClick={() => {
                      onSelectLang(item.code);
                      setPreferredLang(item.code);
                    }}
                    className={`px-2 py-1 rounded-lg text-[11px] font-extrabold transition-colors cursor-pointer ${
                      currentLang === item.code
                        ? 'bg-amber-400 text-emerald-950'
                        : 'text-white/80 hover:text-white'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            )}
            <button
              type="button"
              onClick={resetAndClose}
              disabled={submitting}
              className="p-2 rounded-xl text-white/75 hover:text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0"
              aria-label="إغلاق"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-5 sm:p-7 overflow-y-auto flex-1 space-y-5">
          {blockedMode ? (
            <div className="space-y-5">
              <div className="p-5 rounded-2xl bg-amber-50 border border-amber-200 flex items-start gap-3">
                <AlertTriangle className="w-6 h-6 text-amber-600 shrink-0 mt-0.5" />
                <div className="space-y-1.5">
                  <div className="text-sm font-extrabold text-amber-950">{ui.blockedTitle}</div>
                  <p className="text-xs sm:text-sm text-amber-900 leading-relaxed">
                    {ui.blockedBody}
                  </p>
                </div>
              </div>

              <div className="space-y-3">
                <div className="text-xs font-extrabold text-slate-700">
                  {ui.blockedChannelsTitle}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {portalSettings.contactPhone && (
                    <a
                      href={`tel:${portalSettings.contactPhone.replace(/[^\d+]/g, '')}`}
                      className="p-3.5 rounded-2xl bg-slate-50 hover:bg-emerald-50 border border-slate-200 flex items-center gap-3 transition-colors min-h-[54px]"
                    >
                      <div className="w-9 h-9 rounded-xl bg-emerald-100 text-emerald-800 flex items-center justify-center shrink-0">
                        <Phone className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-[11px] font-bold text-slate-500">
                          {ui.blockedPhoneLabel}
                        </div>
                        <div dir="ltr" className="text-xs font-extrabold text-slate-900 truncate">
                          {portalSettings.contactPhone}
                        </div>
                      </div>
                    </a>
                  )}

                  {portalSettings.contactEmail && (
                    <a
                      href={`mailto:${portalSettings.contactEmail}`}
                      className="p-3.5 rounded-2xl bg-slate-50 hover:bg-blue-50 border border-slate-200 flex items-center gap-3 transition-colors min-h-[54px]"
                    >
                      <div className="w-9 h-9 rounded-xl bg-blue-100 text-blue-800 flex items-center justify-center shrink-0">
                        <Mail className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-[11px] font-bold text-slate-500">
                          {ui.blockedEmailLabel}
                        </div>
                        <div dir="ltr" className="text-xs font-extrabold text-slate-900 truncate">
                          {portalSettings.contactEmail}
                        </div>
                      </div>
                    </a>
                  )}

                  {sanitizeExternalUrl(portalSettings.whatsappUrl) && (
                    <a
                      href={sanitizeExternalUrl(portalSettings.whatsappUrl)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="p-3.5 rounded-2xl bg-emerald-50/70 hover:bg-emerald-100 border border-emerald-200 flex items-center justify-between gap-2 transition-colors min-h-[54px]"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
                          <MessageCircle className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-extrabold text-emerald-950 truncate">
                            {ui.blockedWhatsappLabel}
                          </div>
                        </div>
                      </div>
                      <ExternalLink className="w-4 h-4 text-emerald-700 shrink-0" />
                    </a>
                  )}

                  {portalSettings.telegramBotUsername && (
                    <a
                      href={`https://t.me/${portalSettings.telegramBotUsername.replace(/^@/, '').trim()}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="p-3.5 rounded-2xl bg-sky-50/70 hover:bg-sky-100 border border-sky-200 flex items-center justify-between gap-2 transition-colors min-h-[54px]"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-9 h-9 rounded-xl bg-sky-600 text-white flex items-center justify-center shrink-0">
                          <Bot className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-extrabold text-sky-950 truncate">
                            {ui.blockedTelegramLabel}
                          </div>
                          <div dir="ltr" className="text-[11px] font-bold text-sky-700 truncate">
                            @{portalSettings.telegramBotUsername.replace(/^@/, '').trim()}
                          </div>
                        </div>
                      </div>
                      <ExternalLink className="w-4 h-4 text-sky-700 shrink-0" />
                    </a>
                  )}

                  {(portalSettings.socialChannels || [])
                    .filter((ch) => ch && ch.enabled !== false && sanitizeExternalUrl(ch.url))
                    .map((ch) => (
                      <a
                        key={ch.id}
                        href={sanitizeExternalUrl(ch.url)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="p-3.5 rounded-2xl bg-slate-50 hover:bg-indigo-50 border border-slate-200 flex items-center justify-between gap-2 transition-colors min-h-[54px]"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          {ch.iconUrl ? (
                            <img
                              src={getDirectImageUrl(ch.iconUrl)}
                              alt={ch.appName}
                              className="w-9 h-9 rounded-xl object-cover border border-slate-200 shrink-0"
                            />
                          ) : (
                            <div className="w-9 h-9 rounded-xl bg-indigo-100 text-indigo-800 flex items-center justify-center shrink-0">
                              <MessageCircle className="w-4 h-4" />
                            </div>
                          )}
                          <div className="min-w-0">
                            <div className="text-xs font-extrabold text-slate-900 truncate">
                              {ch.appName}
                            </div>
                          </div>
                        </div>
                        <ExternalLink className="w-4 h-4 text-slate-500 shrink-0" />
                      </a>
                    ))}
                </div>

                {!portalSettings.contactPhone &&
                  !portalSettings.contactEmail &&
                  !sanitizeExternalUrl(portalSettings.whatsappUrl) &&
                  !portalSettings.telegramBotUsername &&
                  (portalSettings.socialChannels || []).filter(
                    (ch) => ch && ch.enabled !== false && sanitizeExternalUrl(ch.url)
                  ).length === 0 && (
                    <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold text-slate-700 text-center">
                      {ui.blockedNoChannels}
                    </div>
                  )}
              </div>

              <button
                type="button"
                onClick={resetAndClose}
                className="w-full py-3.5 px-5 rounded-2xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-extrabold cursor-pointer min-h-[46px]"
              >
                {ui.blockedCloseBtn}
              </button>
            </div>
          ) : completedResult ? (
            /* =========================================================
               POST-REGISTRATION VIEW:
               1) Registration ID Card
               2) Direct Telegram Bot Deep-Link
               3) One-Click Enter Private Page (Stage 1 Default)
               ========================================================= */
            <div className="space-y-5">
              <p className="text-sm text-slate-600 leading-relaxed">{ui.successSubtitle}</p>

              {completedResult.studentEmail && completedResult.studentEmailSent === true ? (
                <div className="px-4 py-2.5 rounded-xl bg-blue-50 border border-blue-200 text-blue-950 text-xs font-bold flex flex-wrap items-center gap-2">
                  <Mail className="w-4 h-4 text-blue-600 shrink-0" />
                  <span>{ui.emailSentBadge}</span>
                  <span dir="ltr" className="font-mono underline">
                    {completedResult.studentEmail}
                  </span>
                </div>
              ) : completedResult.studentEmail ? (
                <div className="px-4 py-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-950 text-xs space-y-1">
                  <div className="font-bold flex flex-wrap items-center gap-2">
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                    <span>{ui.emailFailedTitle}</span>
                    <span dir="ltr" className="font-mono underline">
                      {completedResult.studentEmail}
                    </span>
                  </div>
                  <div className="text-[11px] text-amber-800 leading-relaxed">
                    {ui.emailFailedHint}
                    {completedResult.studentEmailError
                      ? ` (${completedResult.studentEmailError})`
                      : portalSettings.sendStudentWelcomeEmail === false
                      ? ''
                      : ' — تأكد من نشر أحدث إصدار Apps Script ومنح صلاحية البريد (MailApp).'}
                  </div>
                </div>
              ) : null}

              {/* 1. Registration ID Showcase */}
              <div className="p-5 rounded-2xl bg-emerald-50/70 border border-emerald-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <div className="text-xs font-bold text-emerald-800">{ui.regIdLabel}</div>
                  <div className="mt-1 flex items-baseline gap-3">
                    <span className="text-3xl font-black font-mono tabular-nums text-emerald-950 tracking-wider">
                      {completedResult.registrationId}
                    </span>
                    <span className="text-sm font-bold text-slate-700">
                      · {completedResult.student.name}
                    </span>
                  </div>
                  <div className="mt-1 text-xs text-slate-600 font-semibold">
                    {stage1ProgramName || 'القسم الافتراضي (المرحلة التمهيدية)'}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(completedResult.registrationId);
                    setCopiedId(true);
                    setTimeout(() => setCopiedId(false), 2000);
                  }}
                  className="px-4 py-2.5 rounded-xl bg-white hover:bg-emerald-100 text-emerald-900 border border-emerald-300 text-xs font-extrabold flex items-center justify-center gap-2 transition-colors cursor-pointer shrink-0 min-h-[42px]"
                >
                  {copiedId ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
                  <span>{copiedId ? ui.copied : ui.copyId}</span>
                </button>
              </div>

              {/* 2. Direct Telegram Link + Scannable QR Code */}
              <div className="p-5 rounded-2xl bg-sky-50/70 border border-sky-200 space-y-4">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-xl bg-sky-600 text-white flex items-center justify-center shrink-0">
                    <Bot className="w-5 h-5" />
                  </div>
                  <div className="space-y-1">
                    <h4 className="text-sm font-extrabold text-slate-900">{ui.tgStepTitle}</h4>
                    <p className="text-xs text-slate-600 leading-relaxed">{ui.tgStepDesc}</p>
                  </div>
                </div>

                {completedResult.telegramDeepLink ? (
                  <div className="flex flex-col sm:flex-row items-center gap-4">
                    {tgQrDataUrl && (
                      <div className="p-2.5 bg-white rounded-2xl border border-sky-200 shadow-2xs shrink-0 flex flex-col items-center gap-1.5">
                        <img
                          src={tgQrDataUrl}
                          alt="Telegram Quick-Join QR"
                          className="w-32 h-32 object-contain rounded-lg"
                        />
                        <a
                          href={tgQrDataUrl}
                          download={`telegram_qr_${completedResult.registrationId}.png`}
                          className="inline-flex items-center gap-1 text-[11px] font-bold text-sky-700 hover:text-sky-900"
                        >
                          <Download className="w-3 h-3" />
                          <span>حفظ QR</span>
                        </a>
                      </div>
                    )}

                    <div className="flex-1 w-full space-y-2.5">
                      <a
                        href={completedResult.telegramDeepLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="w-full py-3 px-4 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs sm:text-sm font-extrabold flex items-center justify-center gap-2 transition-colors min-h-[44px]"
                      >
                        <Send className="w-4 h-4" />
                        <span>{ui.tgBtn}</span>
                        <ExternalLink className="w-3.5 h-3.5 opacity-80" />
                      </a>

                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(completedResult.telegramDeepLink);
                          setCopiedTgLink(true);
                          setTimeout(() => setCopiedTgLink(false), 2000);
                        }}
                        className="w-full py-2 px-3 rounded-xl bg-white hover:bg-sky-100 border border-sky-200 text-sky-900 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer min-h-[40px]"
                      >
                        {copiedTgLink ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                        <span>{copiedTgLink ? ui.copied : 'نسخ رابط تيليغرام المباشر'}</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="text-xs text-sky-900 bg-white/80 border border-sky-200 rounded-xl p-3 font-medium">
                    {ui.tgNoBotHint}
                  </div>
                )}
              </div>

              {/* 3. One-Click Direct Enter Private Student Workspace */}
              <div className="pt-2 space-y-3">
                <button
                  type="button"
                  onClick={() => {
                    const studentToEnter = completedResult.student;
                    resetAndClose();
                    onInstantEnterStudentPage(studentToEnter);
                  }}
                  className="w-full py-4 px-5 rounded-2xl bg-emerald-700 hover:bg-emerald-800 text-white text-sm sm:text-base font-extrabold flex items-center justify-center gap-2.5 shadow-lg shadow-emerald-900/15 transition-all cursor-pointer min-h-[52px]"
                >
                  <Sparkles className="w-5 h-5 text-amber-300" />
                  <span>{ui.enterNowBtn}</span>
                  <ArrowLeft className="w-4 h-4" />
                </button>
              </div>
            </div>
          ) : (
            /* =========================================================
               REGISTRATION FORM
               ========================================================= */
            <form onSubmit={handleSubmit} noValidate className="space-y-4">
              {errorMsg && (
                <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-300 text-rose-900 text-xs font-bold flex items-start gap-2.5">
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <span>{errorMsg}</span>
                </div>
              )}

              {activeQuestions.map((q, idx) => {
                const labelText = getQuestionLabel(q);
                const descText = getQuestionDescription(q);
                const placeholderText = getQuestionPlaceholder(q);
                const val = answers[q.id] || '';
                const safeGuide = sanitizeExternalUrl(q.guideUrl);
                const fieldErr = fieldErrors[q.id];
                const emailSuggestion = q.type === 'email' && val ? getEmailTypoSuggestion(val) : null;
                const bothPrimaryNone = socialState.lineNone && socialState.facebookNone;
                const allSecondaryNone =
                  bothPrimaryNone &&
                  socialState.whatsappNone &&
                  socialState.telegramNone &&
                  socialState.instagramNone &&
                  socialState.xNone;

                return (
                  <div
                    key={q.id}
                    ref={(el) => {
                      questionRefs.current[q.id] = el;
                    }}
                    className={`p-4 rounded-2xl border space-y-2.5 transition-colors ${
                      fieldErr
                        ? 'bg-rose-50/70 border-rose-400 ring-2 ring-rose-200'
                        : 'bg-slate-50/70 border-slate-200/80'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="text-xs sm:text-sm font-extrabold text-slate-900">
                        <span className="text-emerald-700 font-mono tabular-nums ml-1.5">
                          {String(idx + 1).padStart(2, '0')}.
                        </span>
                        {labelText}
                        <span
                          className={`text-xs font-medium mr-2 ${
                            q.required ? 'text-rose-600' : 'text-slate-500'
                          }`}
                        >
                          {q.required ? `· ${ui.required}` : `· ${ui.optional}`}
                        </span>
                      </label>

                      {safeGuide && (
                        <a
                          href={safeGuide}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-[11px] font-bold text-indigo-700 hover:underline inline-flex items-center gap-1"
                        >
                          <span>{ui.guideLink}</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </div>

                    {descText && (
                      <p className="text-[11px] sm:text-xs text-slate-600 leading-relaxed">
                        {descText}
                      </p>
                    )}

                    {q.type === 'social_channels' ? (
                      <div className="space-y-3 pt-1">
                        <div className="text-[11px] font-bold text-emerald-900 bg-emerald-50/80 border border-emerald-200 rounded-xl px-3 py-2">
                          {ui.socialPrimaryHint}
                        </div>

                        {/* Tier 1: LINE & Facebook */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          {/* LINE */}
                          <div className="p-3 rounded-xl bg-white border border-slate-200 space-y-2">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-extrabold text-slate-900">
                                {ui.socialLineLabel}
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  clearFieldError(q.id);
                                  setSocialState((prev) => ({
                                    ...prev,
                                    lineNone: !prev.lineNone,
                                    line: !prev.lineNone ? '' : prev.line,
                                  }));
                                }}
                                className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold border transition-colors cursor-pointer ${
                                  socialState.lineNone
                                    ? 'bg-amber-600 text-white border-amber-600'
                                    : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-300'
                                }`}
                              >
                                {socialState.lineNone ? ui.socialNoneSelected : ui.socialNoneBtn}
                              </button>
                            </div>
                            <input
                              type="text"
                              dir="ltr"
                              disabled={socialState.lineNone}
                              value={socialState.line}
                              onChange={(e) => {
                                clearFieldError(q.id);
                                setSocialState((prev) => ({
                                  ...prev,
                                  line: e.target.value,
                                  lineNone: false,
                                }));
                              }}
                              placeholder={socialState.lineNone ? ui.socialNoneBtn : ui.socialLinePlaceholder}
                              className={`w-full px-3 py-2 rounded-xl border text-xs focus:outline-none focus:ring-2 focus:ring-emerald-600 ${
                                socialState.lineNone
                                  ? 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed'
                                  : 'bg-white text-slate-900 border-slate-300'
                              }`}
                            />
                          </div>

                          {/* Facebook */}
                          <div className="p-3 rounded-xl bg-white border border-slate-200 space-y-2">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-extrabold text-slate-900">
                                {ui.socialFacebookLabel}
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  clearFieldError(q.id);
                                  setSocialState((prev) => ({
                                    ...prev,
                                    facebookNone: !prev.facebookNone,
                                    facebook: !prev.facebookNone ? '' : prev.facebook,
                                  }));
                                }}
                                className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold border transition-colors cursor-pointer ${
                                  socialState.facebookNone
                                    ? 'bg-amber-600 text-white border-amber-600'
                                    : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-300'
                                }`}
                              >
                                {socialState.facebookNone ? ui.socialNoneSelected : ui.socialNoneBtn}
                              </button>
                            </div>
                            <input
                              type="text"
                              dir="ltr"
                              disabled={socialState.facebookNone}
                              value={socialState.facebook}
                              onChange={(e) => {
                                clearFieldError(q.id);
                                setSocialState((prev) => ({
                                  ...prev,
                                  facebook: e.target.value,
                                  facebookNone: false,
                                }));
                              }}
                              placeholder={
                                socialState.facebookNone ? ui.socialNoneBtn : ui.socialFacebookPlaceholder
                              }
                              className={`w-full px-3 py-2 rounded-xl border text-xs focus:outline-none focus:ring-2 focus:ring-emerald-600 ${
                                socialState.facebookNone
                                  ? 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed'
                                  : 'bg-white text-slate-900 border-slate-300'
                              }`}
                            />
                          </div>
                        </div>

                        {/* Tier 2: Revealed only if BOTH LINE and Facebook are marked "لا يوجد" */}
                        {bothPrimaryNone && (
                          <div className="p-3.5 rounded-2xl bg-indigo-50/70 border border-indigo-200 space-y-3">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="text-xs font-extrabold text-indigo-950">
                                {ui.socialAltTitle}
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  clearFieldError(q.id);
                                  setSocialState((prev) => ({
                                    ...prev,
                                    whatsapp: '',
                                    telegram: '',
                                    instagram: '',
                                    x: '',
                                    whatsappNone: true,
                                    telegramNone: true,
                                    instagramNone: true,
                                    xNone: true,
                                  }));
                                }}
                                className="px-2.5 py-1 rounded-lg bg-white hover:bg-amber-50 border border-indigo-300 text-indigo-900 text-[11px] font-extrabold cursor-pointer"
                              >
                                {ui.socialAltNoneAllBtn}
                              </button>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                              {(
                                [
                                  {
                                    key: 'whatsapp',
                                    noneKey: 'whatsappNone',
                                    label: ui.socialWhatsappLabel,
                                    ph: '0812345678 / +66...',
                                  },
                                  {
                                    key: 'telegram',
                                    noneKey: 'telegramNone',
                                    label: ui.socialTelegramLabel,
                                    ph: '@username',
                                  },
                                  {
                                    key: 'instagram',
                                    noneKey: 'instagramNone',
                                    label: ui.socialInstagramLabel,
                                    ph: '@username',
                                  },
                                  {
                                    key: 'x',
                                    noneKey: 'xNone',
                                    label: ui.socialXLabel,
                                    ph: '@username',
                                  },
                                ] as const
                              ).map((item) => {
                                const isNone = socialState[item.noneKey];
                                return (
                                  <div
                                    key={item.key}
                                    className="p-2.5 rounded-xl bg-white border border-indigo-200/80 space-y-1.5"
                                  >
                                    <div className="flex items-center justify-between gap-2">
                                      <span className="text-[11px] font-extrabold text-slate-800">
                                        {item.label}
                                      </span>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          clearFieldError(q.id);
                                          setSocialState((prev) => ({
                                            ...prev,
                                            [item.noneKey]: !prev[item.noneKey],
                                            [item.key]: !prev[item.noneKey] ? '' : prev[item.key],
                                          }));
                                        }}
                                        className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold border cursor-pointer ${
                                          isNone
                                            ? 'bg-amber-600 text-white border-amber-600'
                                            : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-300'
                                        }`}
                                      >
                                        {isNone ? ui.socialNoneSelected : ui.socialNoneBtn}
                                      </button>
                                    </div>
                                    <input
                                      type="text"
                                      dir="ltr"
                                      disabled={isNone}
                                      value={socialState[item.key]}
                                      onChange={(e) => {
                                        clearFieldError(q.id);
                                        setSocialState((prev) => ({
                                          ...prev,
                                          [item.key]: e.target.value,
                                          [item.noneKey]: false,
                                        }));
                                      }}
                                      placeholder={isNone ? ui.socialNoneBtn : item.ph}
                                      className={`w-full px-2.5 py-1.5 rounded-lg border text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
                                        isNone
                                          ? 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed'
                                          : 'bg-white text-slate-900 border-slate-300'
                                      }`}
                                    />
                                  </div>
                                );
                              })}
                            </div>

                            {/* Tier 3: Revealed if ALL 4 secondary channels are marked "لا يوجد" */}
                            {allSecondaryNone && (
                              <div className="p-3 rounded-xl bg-amber-50 border border-amber-300 space-y-1.5">
                                <label className="block text-xs font-extrabold text-amber-950">
                                  {ui.socialFallbackLabel}
                                </label>
                                <textarea
                                  rows={2}
                                  value={socialState.fallbackMethod}
                                  onChange={(e) => {
                                    clearFieldError(q.id);
                                    setSocialState((prev) => ({
                                      ...prev,
                                      fallbackMethod: e.target.value,
                                    }));
                                  }}
                                  placeholder={ui.socialFallbackPlaceholder}
                                  className="w-full px-3 py-2 rounded-xl bg-white border border-amber-300 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
                                />
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    ) : q.type === 'textarea' ? (
                      <textarea
                        rows={3}
                        value={val}
                        onChange={(e) => {
                          clearFieldError(q.id);
                          setAnswers((p) => ({ ...p, [q.id]: e.target.value }));
                        }}
                        placeholder={placeholderText}
                        className={`w-full px-3.5 py-2.5 rounded-xl bg-white border text-sm text-slate-900 focus:outline-none focus:ring-2 ${
                          fieldErr
                            ? 'border-rose-400 focus:ring-rose-500'
                            : 'border-slate-300 focus:ring-emerald-600'
                        }`}
                      />
                    ) : q.type === 'select' ? (
                      <select
                        value={val}
                        onChange={(e) => {
                          clearFieldError(q.id);
                          setAnswers((p) => ({ ...p, [q.id]: e.target.value }));
                        }}
                        className={`w-full px-3.5 py-2.5 rounded-xl bg-white border text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 ${
                          fieldErr
                            ? 'border-rose-400 focus:ring-rose-500'
                            : 'border-slate-300 focus:ring-emerald-600'
                        }`}
                      >
                        <option value="">{ui.selectPlaceholder}</option>
                        {(q.options || []).map((opt, optIdx) => (
                          <option key={opt} value={opt}>
                            {getQuestionOptionLabel(q, optIdx, opt)}
                          </option>
                        ))}
                      </select>
                    ) : q.type === 'file' ? (
                      <div className="space-y-3">
                        <div className="flex flex-wrap gap-2">
                          <label className="flex-1 min-w-[160px] py-2.5 px-4 rounded-xl bg-white hover:bg-emerald-50 border border-slate-300 text-slate-800 text-xs font-bold flex items-center justify-center gap-2 cursor-pointer min-h-[42px] transition-colors">
                            <Upload className="w-4 h-4 text-emerald-700" />
                            <span>{ui.uploadFile}</span>
                            <input
                              type="file"
                              accept="image/*,.pdf,.doc,.docx"
                              className="hidden"
                              onChange={(e) => {
                                clearFieldError(q.id);
                                const f = e.target.files?.[0];
                                if (f) handleFileSelected(q.id, f);
                                e.target.value = '';
                              }}
                            />
                          </label>

                          <button
                            type="button"
                            onClick={() => {
                              clearFieldError(q.id);
                              setCameraQuestionId(q.id);
                            }}
                            className="flex-1 min-w-[160px] py-2.5 px-4 rounded-xl bg-white hover:bg-amber-50 border border-slate-300 text-slate-800 text-xs font-bold flex items-center justify-center gap-2 cursor-pointer min-h-[42px] transition-colors"
                          >
                            <Camera className="w-4 h-4 text-amber-600" />
                            <span>{ui.cameraCapture}</span>
                          </button>
                        </div>

                        {uploadingQId === q.id && (
                          <div className="flex items-center gap-2 text-xs font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl p-2.5">
                            <Loader2 className="w-4 h-4 animate-spin" />
                            <span>{ui.uploading}</span>
                          </div>
                        )}

                        {val && uploadingQId !== q.id && (
                          <div className="flex items-center justify-between gap-3 p-2.5 rounded-xl bg-white border border-emerald-200">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <img
                                src={getDirectImageUrl(val)}
                                alt={labelText}
                                referrerPolicy="no-referrer"
                                className="w-11 h-11 rounded-lg object-cover border border-slate-200 shrink-0"
                                onError={(e) => {
                                  (e.currentTarget as HTMLImageElement).style.display = 'none';
                                }}
                              />
                              <div className="min-w-0">
                                <div className="text-xs font-extrabold text-emerald-800 flex items-center gap-1">
                                  <FileText className="w-3.5 h-3.5 shrink-0" />
                                  <span className="truncate">{ui.uploadedOk}</span>
                                </div>
                                <a
                                  href={sanitizeExternalUrl(val)}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="text-[11px] text-indigo-700 hover:underline inline-flex items-center gap-1"
                                >
                                  <span>{ui.openFile}</span>
                                  <ExternalLink className="w-3 h-3" />
                                </a>
                              </div>
                            </div>

                            <button
                              type="button"
                              onClick={() => setAnswers((p) => ({ ...p, [q.id]: '' }))}
                              className="px-2.5 py-1.5 rounded-lg text-rose-700 hover:bg-rose-50 text-xs font-bold cursor-pointer inline-flex items-center gap-1"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>{ui.removeFile}</span>
                            </button>
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="space-y-1.5">
                        <input
                          type={
                            q.type === 'number'
                              ? 'number'
                              : q.type === 'email'
                              ? 'email'
                              : q.type === 'phone'
                              ? 'tel'
                              : 'text'
                          }
                          dir={q.type === 'phone' || q.type === 'email' ? 'ltr' : undefined}
                          value={val}
                          onChange={(e) => {
                            clearFieldError(q.id);
                            setAnswers((p) => ({ ...p, [q.id]: e.target.value }));
                          }}
                          placeholder={placeholderText}
                          className={`w-full px-3.5 py-2.5 rounded-xl bg-white border text-sm text-slate-900 focus:outline-none focus:ring-2 ${
                            fieldErr
                              ? 'border-rose-400 focus:ring-rose-500'
                              : 'border-slate-300 focus:ring-emerald-600'
                          }`}
                        />
                        {emailSuggestion && (
                          <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-amber-50 border border-amber-200 text-[11px] font-bold text-amber-950">
                            <span>
                              {ui.emailTypoHint}{' '}
                              <span dir="ltr" className="font-mono underline">
                                {emailSuggestion}
                              </span>
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                clearFieldError(q.id);
                                setAnswers((p) => ({ ...p, [q.id]: emailSuggestion }));
                              }}
                              className="px-2.5 py-0.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-extrabold cursor-pointer"
                            >
                              {ui.emailApplyFix}
                            </button>
                          </div>
                        )}
                      </div>
                    )}

                    {fieldErr && (
                      <div className="flex items-center gap-1.5 text-xs font-extrabold text-rose-700 pt-0.5">
                        <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                        <span>{fieldErr}</span>
                      </div>
                    )}
                  </div>
                );
              })}

              <div className="p-4 rounded-2xl bg-slate-50/70 border border-slate-200/80 space-y-2">
                <label className="block text-xs sm:text-sm font-extrabold text-slate-900">
                  {ui.langLabel}
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { code: 'ar', label: 'العربية', flag: '🇸🇦' },
                      { code: 'th', label: 'ภาษาไทย', flag: '🇹🇭' },
                      { code: 'en', label: 'English', flag: '🇬🇧' },
                    ] as const
                  ).map((item) => {
                    const active = preferredLang === item.code;
                    return (
                      <button
                        key={item.code}
                        type="button"
                        onClick={() => setPreferredLang(item.code)}
                        className={`py-2.5 px-3 rounded-xl border text-xs font-extrabold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                          active
                            ? 'bg-emerald-700 text-white border-emerald-700 shadow-xs'
                            : 'bg-white text-slate-700 border-slate-300 hover:bg-emerald-50'
                        }`}
                      >
                        <span>{item.flag}</span>
                        <span>{item.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Hidden honeypot always active on every attempt */}
              <input
                type="text"
                name="website_hp"
                value={honeypotValue}
                onChange={(e) => setHoneypotValue(e.target.value)}
                tabIndex={-1}
                autoComplete="off"
                aria-hidden="true"
                className="hidden"
              />

              {/* Visible "أنا لست روبوتاً" shown from 2nd registration attempt onward on the device */}
              {requiresHumanChallenge && (
                <div
                  ref={(el) => {
                    questionRefs.current.__human__ = el;
                  }}
                  className={`p-4 rounded-2xl border space-y-3 transition-colors ${
                    fieldErrors.__human__
                      ? 'bg-rose-50/70 border-rose-400 ring-2 ring-rose-200'
                      : 'bg-slate-50 border-slate-200'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <label className="inline-flex items-center gap-2.5 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={humanChecked}
                        onChange={(e) => {
                          setHumanChecked(e.target.checked);
                          clearFieldError('__human__');
                        }}
                        className="w-5 h-5 rounded-md border-slate-300 accent-emerald-700 cursor-pointer"
                      />
                      <span className="text-xs sm:text-sm font-extrabold text-slate-900">
                        {ui.humanCheckLabel}
                      </span>
                    </label>
                    {(() => {
                      const cleanDigits = normalizeAsciiDigitsClient(humanAnswer).trim();
                      const isVerified =
                        humanChecked &&
                        Boolean(cleanDigits) &&
                        Number(cleanDigits) === humanChallenge.a + humanChallenge.b;
                      return isVerified ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-100 text-emerald-900 border border-emerald-200 text-[11px] font-extrabold">
                          <ShieldCheck className="w-3.5 h-3.5" />
                          <span>{ui.humanVerified}</span>
                        </span>
                      ) : (
                        <span className="text-[11px] font-bold text-slate-500">
                          {ui.humanCheckTitle}
                        </span>
                      );
                    })()}
                  </div>

                  {humanChecked && (
                    <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-200/80">
                      <span className="text-xs font-bold text-slate-700">
                        {ui.humanQuestionPrefix}
                      </span>
                      <span
                        dir="ltr"
                        className="px-2.5 py-1 rounded-lg bg-white border border-slate-300 font-mono text-xs font-extrabold text-slate-900"
                      >
                        {humanChallenge.a} + {humanChallenge.b} = ?
                      </span>
                      <input
                        type="text"
                        inputMode="numeric"
                        dir="ltr"
                        value={humanAnswer}
                        onChange={(e) => {
                          clearFieldError('__human__');
                          setHumanAnswer(e.target.value);
                        }}
                        placeholder={ui.humanPlaceholder}
                        className="w-24 px-3 py-1.5 rounded-xl bg-white border border-slate-300 text-xs font-mono font-bold text-center text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          setHumanChallenge(createHumanChallenge());
                          setHumanAnswer('');
                        }}
                        className="p-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-slate-500 cursor-pointer"
                        title="سؤال جديد"
                      >
                        <RotateCw className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}

                  {fieldErrors.__human__ && (
                    <div className="flex items-center gap-1.5 text-xs font-extrabold text-rose-700 pt-0.5">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                      <span>{fieldErrors.__human__}</span>
                    </div>
                  )}
                </div>
              )}

              <div className="pt-2 space-y-3">
                <div className="flex items-start gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-[11px] text-slate-600 leading-relaxed">
                  <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                  <span>
                    {currentLang === 'th'
                      ? 'การส่งแบบฟอร์มถือว่าคุณรับทราบและยินยอมให้ใช้ข้อมูลเพื่อการสมัครและติดตามการเรียนตาม '
                      : currentLang === 'en'
                      ? 'By submitting, you agree to our handling of your data for enrollment and training support under the '
                      : 'بإرسال استمارة التسجيل فإنك توافق على استخدام بياناتك لأغراض القبول والمتابعة التعليمية وفق '}
                    <button
                      type="button"
                      onClick={() => setPrivacyOpen(true)}
                      className="font-extrabold text-emerald-800 underline hover:text-emerald-950 cursor-pointer"
                    >
                      {currentLang === 'th'
                        ? 'นโยบายความเป็นส่วนตัว (PDPA)'
                        : currentLang === 'en'
                        ? 'Privacy Policy (PDPA)'
                        : 'سياسة الخصوصية والشروط (PDPA)'}
                    </button>
                  </span>
                </div>

                <button
                  type="submit"
                  disabled={submitting || Boolean(uploadingQId)}
                  className="w-full py-3.5 px-5 rounded-2xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white text-sm font-extrabold flex items-center justify-center gap-2 shadow-md shadow-emerald-900/15 transition-all cursor-pointer min-h-[48px]"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>{ui.submittingBtn}</span>
                    </>
                  ) : (
                    <>
                      <Send className="w-4 h-4" />
                      <span>{ui.submitBtn}</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    resetAndClose();
                    onOpenExistingLogin();
                  }}
                  className="w-full py-2 text-xs font-bold text-slate-600 hover:text-emerald-800 flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  <span>{ui.haveAccount}</span>
                </button>
              </div>
            </form>
          )}
        </div>
      </div>

      {/* Camera Overlay Sub-Modal */}
      {cameraQuestionId && (
        <div className="fixed inset-0 z-[105] bg-slate-950/90 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full overflow-hidden shadow-2xl border border-slate-200">
            <div className="px-5 py-3.5 bg-slate-900 text-white flex items-center justify-between">
              <span className="text-sm font-bold">{ui.camTitle}</span>
              <button
                type="button"
                onClick={stopCamera}
                className="p-1.5 rounded-lg hover:bg-white/10 text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 space-y-4">
              {cameraError ? (
                <div className="p-4 rounded-xl bg-rose-50 text-rose-800 text-xs font-bold text-center">
                  {cameraError}
                </div>
              ) : capturedDataUrl ? (
                <img
                  src={capturedDataUrl}
                  alt="Preview"
                  className="w-full rounded-2xl border border-slate-200 max-h-72 object-contain bg-slate-100"
                />
              ) : (
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  className="w-full rounded-2xl bg-black max-h-72 object-cover"
                />
              )}

              <div className="flex flex-wrap gap-2">
                {capturedDataUrl ? (
                  <>
                    <button
                      type="button"
                      onClick={() => setCapturedDataUrl(null)}
                      className="flex-1 py-2.5 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold cursor-pointer"
                    >
                      {ui.camRetake}
                    </button>
                    <button
                      type="button"
                      onClick={handleConfirmCapturedPhoto}
                      className="flex-1 py-2.5 px-3 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-extrabold cursor-pointer"
                    >
                      {ui.camConfirm}
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() =>
                        setCameraFacing((prev) => (prev === 'environment' ? 'user' : 'environment'))
                      }
                      className="py-2.5 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                    >
                      <RotateCw className="w-3.5 h-3.5" />
                      <span>{ui.camSwitch}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleCapturePhoto}
                      disabled={Boolean(cameraError)}
                      className="flex-1 py-2.5 px-4 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Camera className="w-4 h-4" />
                      <span>{ui.camSnap}</span>
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      <PrivacyPolicyModal
        open={privacyOpen}
        onClose={() => setPrivacyOpen(false)}
        lang={currentLang}
        context="portal"
        brandName={portalSettings?.academyName}
      />
    </div>
  );
};
