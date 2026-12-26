import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Link2,
  Megaphone,
  MessageCircle,
  RefreshCw,
  ShoppingCart,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type {
  PortalContentItem,
  ProgramRequestStatus,
  StoreProduct,
  StoreSettings,
  StoreTrainingFormat,
} from '../../bridge/types';
import type { SupportedLang } from '../../bridge/translations';
import {
  buildProgramShareUrl,
  buildTelegramBotStartLink,
  formatProgramDurationByLang,
  getLocalProgramCardReceipt,
  getLocalizedItemField,
  getProgramEnrollmentState,
  submitProgramRequestToSheets,
} from '../../utils/portalSheets';
import { getLocalizedStoreProductName, getStoreUiText } from '../../utils/storeI18n';
import { StoreImage } from './StoreImage';

interface StoreProgramModalProps {
  program: PortalContentItem;
  settings: StoreSettings;
  recommendedProducts: StoreProduct[];
  botUsername?: string;
  webhookUrl: string;
  lang?: SupportedLang;
  onSelectLang?: (lang: SupportedLang) => void;
  source?: 'portal' | 'store';
  onAddToCart: (product: StoreProduct) => void;
  onEnrolled: (programId: string) => void;
  onOpenStage1Onboarding?: (programTitle: string) => void;
  onClose: () => void;
}

export const StoreProgramModal: React.FC<StoreProgramModalProps> = ({
  program,
  settings,
  recommendedProducts,
  botUsername,
  webhookUrl,
  lang: propLang = 'ar',
  onSelectLang,
  source = 'portal',
  onAddToCart,
  onEnrolled,
  onOpenStage1Onboarding,
  onClose,
}) => {
  const [localLang, setLocalLang] = useState<SupportedLang>(propLang);
  useEffect(() => {
    setLocalLang(propLang);
  }, [propLang]);
  const lang: SupportedLang = onSelectLang ? propLang : localLang;
  const handleChangeLang = (nextLang: SupportedLang) => {
    setLocalLang(nextLang);
    onSelectLang?.(nextLang);
  };
  const tUi = (key: string) => getStoreUiText(settings, key, lang);

  const formatLabels: Record<StoreTrainingFormat, string> = {
    online_live: tUi('format_online_live'),
    in_person: tUi('format_in_person'),
    recorded: tUi('format_recorded'),
  };

  const price = Math.max(0, Number(program.price) || 0);
  const isFree = price <= 0;
  const enrollState = getProgramEnrollmentState(program);
  const showSeats = enrollState.showSeats;
  const seatsLeft = enrollState.seatsLeft;
  const isAnnouncement = enrollState.isAnnouncement;
  const isWaitlist = enrollState.isWaitlist;

  const progTitle = getLocalizedItemField(program, 'title', lang);
  const progBadge =
    getLocalizedItemField(program, 'badgeText', lang) || tUi('program_badge_default');
  const progDesc = getLocalizedItemField(program, 'description', lang);
  const progDuration = formatProgramDurationByLang(program, lang, tUi('flexible_duration'));
  const progStart = getLocalizedItemField(program, 'startDate', lang) || tUi('open_start');
  const customAnnouncementText =
    getLocalizedItemField(program, 'announcementMessage', lang) ||
    (lang === 'th'
      ? 'หลักสูตรนี้เผยแพร่เป็นประกาศเบื้องต้นเท่านั้น ยังไม่เปิดรับสมัครในขณะนี้'
      : lang === 'en'
      ? 'This program is currently announced for preview only — registration is not open yet.'
      : 'هذا البرنامج معلن عنه حالياً للاطلاع فقط، وسيتم إشعاركم عند فتح باب التسجيل.');

  const localizedSyllabus = (program.syllabus || []).map((line, i) => {
    if (lang === 'th') return (program.syllabusTh?.[i] || '').trim() || line;
    if (lang === 'en') return (program.syllabusEn?.[i] || '').trim() || line;
    return line;
  });

  const initialReceipt = getLocalProgramCardReceipt(program.id);

  const [studentName, setStudentName] = useState(initialReceipt?.studentName || '');
  const [studentId, setStudentId] = useState(initialReceipt?.studentId || '');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const programShareUrl = buildProgramShareUrl(program, lang);

  const handleCopyShareLink = () => {
    if (!programShareUrl) return;
    navigator.clipboard?.writeText(programShareUrl).then(() => {
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2000);
    }).catch(() => {});
  };
  const [receiptState, setReceiptState] = useState<{
    status: ProgramRequestStatus;
    requestId: string;
    tgNotifiedStudent?: boolean;
    justSubmitted?: boolean;
    isWaitlist?: boolean;
  } | null>(() =>
    initialReceipt
      ? {
          status: initialReceipt.status,
          requestId: initialReceipt.requestId,
        }
      : null
  );

  const tgHandle = (botUsername || settings.telegram_username || '').replace(/^@/, '').trim();
  const tgDirectLink =
    buildTelegramBotStartLink(tgHandle, studentId) || (tgHandle ? `https://t.me/${tgHandle}` : '');
  const tgSupportHandle = (settings.telegram_username || botUsername || '').replace(/^@/, '').trim();
  const tgSupportUrl = tgSupportHandle ? `https://t.me/${tgSupportHandle}` : tgDirectLink;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isAnnouncement || submitting) return;

    const cleanName = studentName.trim();
    const cleanId = studentId.trim();

    if (!cleanName || !cleanId) {
      setErrorMsg(
        lang === 'th'
          ? 'กรุณากรอกชื่อ-นามสกุล และรหัสผู้เรียน (ID) ให้ครบถ้วน'
          : lang === 'en'
          ? 'Please enter both your full name and Subscriber ID.'
          : 'يرجى إدخال الاسم الكامل ورقم الاشتراك (ID) معاً.'
      );
      return;
    }

    setErrorMsg('');
    setSubmitting(true);
    try {
      const res = await submitProgramRequestToSheets(webhookUrl, {
        studentName: cleanName,
        studentId: cleanId,
        targetProgramCardId: program.id,
        targetProgramTitle: program.title,
        targetProgramId: program.targetProgramId,
        targetClassroomId: program.targetClassroomId,
        targetClassroomName: program.targetClassroomName,
        studentNote: notes.trim(),
        source,
        isWaitlist,
      });

      if (res.success) {
        setReceiptState({
          status: 'pending',
          requestId: res.requestId || `PR-${Date.now().toString().slice(-6)}`,
          tgNotifiedStudent: Boolean(res.telegramNotifiedStudent),
          justSubmitted: true,
          isWaitlist: Boolean(res.isWaitlist || isWaitlist),
        });
        onEnrolled(program.id);
        return;
      }

      if (
        res.requestStatus === 'pending' ||
        res.requestStatus === 'approved' ||
        res.requestStatus === 'rejected'
      ) {
        setReceiptState({
          status: res.requestStatus,
          requestId: res.requestId || '',
          justSubmitted: false,
        });
        return;
      }

      if (res.notFound) {
        setErrorMsg(
          res.error ||
            (lang === 'th'
              ? 'ไม่พบชื่อหรือรหัสสมาชิก (ID) นี้ในระบบ หากเป็นสมาชิกใหม่กรุณาใช้ปุ่มลงทะเบียนสมาชิกใหม่ด้านบน'
              : lang === 'en'
              ? 'Name and Subscriber ID do not match our records. If you are new, please use the New Subscriber Registration button above.'
              : 'الاسم أو رقم الاشتراك (ID) غير مطابق لسجلاتنا. إذا كنت مشتركاً جديداً اضغط على زر «سجّل كمشترك جديد الآن» أعلاه.')
        );
        return;
      }

      setErrorMsg(
        res.error ||
          (lang === 'th'
            ? 'ไม่สามารถส่งคำขอได้ในขณะนี้'
            : lang === 'en'
            ? 'Unable to submit enrollment right now.'
            : 'تعذر تسجيل الطلب حالياً.')
      );
    } finally {
      setSubmitting(false);
    }
  };

  const renderStatusCard = () => {
    if (!receiptState) return null;

    if (receiptState.status === 'approved') {
      return (
        <div className="space-y-4 py-2">
          <div className="rounded-2xl border border-emerald-300 bg-emerald-50 p-5 text-center space-y-2.5">
            <CheckCircle2 className="h-11 w-11 text-emerald-700 mx-auto" />
            <h3 className="text-lg font-extrabold text-emerald-950">
              {lang === 'th'
                ? 'คุณได้รับการตอบรับในหลักสูตรนี้แล้ว'
                : lang === 'en'
                ? 'Your Request Was Already Approved'
                : 'تم قبول طلبك مسبقاً في هذا البرنامج'}
            </h3>
            <p className="text-xs text-emerald-900 leading-relaxed">
              {lang === 'th'
                ? 'บัญชีของคุณเปิดใช้งานสำหรับหลักสูตรนี้เรียบร้อยแล้ว สามารถเข้าใช้งานผ่านพอร์ทัลสมาชิกได้ทันที'
                : lang === 'en'
                ? 'Your enrollment has already been approved. You can access your classes from the Subscriber Portal.'
                : 'تم اعتماد التحاقك بهذا البرنامج مسبقاً، ويمكنك متابعة حصصك وجدولك مباشرة من بوابة المشترك.'}
            </p>
            {receiptState.requestId && (
              <div className="text-[11px] font-mono font-bold text-emerald-800">
                #{receiptState.requestId}
              </div>
            )}
          </div>

          <div className="flex flex-col gap-2">
            {tgDirectLink && (
              <a
                href={tgDirectLink}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-sky-600 px-4 py-2.5 text-xs font-extrabold text-white hover:bg-sky-700 transition-colors"
              >
                <MessageCircle className="h-4 w-4" />
                <span>{tUi('tg_confirm_activation')}</span>
              </a>
            )}
            <button
              type="button"
              onClick={() => {
                setReceiptState(null);
                setErrorMsg('');
              }}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 py-2.5 text-xs font-bold text-slate-700 inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>
                {lang === 'th'
                  ? 'ตรวจสอบด้วยรหัสผู้เรียนอื่น'
                  : lang === 'en'
                  ? 'Check or Submit with Another ID'
                  : 'التحقق أو التقديم برقم اشتراك آخر'}
              </span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="w-full rounded-xl border border-slate-300 bg-white py-2.5 text-xs font-extrabold text-slate-800 hover:bg-slate-50 cursor-pointer"
            >
              {tUi('close_back_store')}
            </button>
          </div>
        </div>
      );
    }

    if (receiptState.status === 'rejected') {
      return (
        <div className="space-y-4 py-2">
          <div className="rounded-2xl border border-amber-300 bg-amber-50 p-5 text-center space-y-2.5">
            <AlertCircle className="h-11 w-11 text-amber-700 mx-auto" />
            <h3 className="text-lg font-extrabold text-amber-950">
              {lang === 'th'
                ? 'กรุณาติดต่อฝ่ายบริหาร'
                : lang === 'en'
                ? 'Please Contact Administration'
                : 'يرجى التواصل مع الإدارة'}
            </h3>
            <p className="text-xs text-amber-900 leading-relaxed">
              {lang === 'th'
                ? 'กรุณาติดต่อฝ่ายบริหารเกี่ยวกับคำขอสมัครหลักสูตรนี้ของคุณเพื่อดำเนินการต่อ'
                : lang === 'en'
                ? 'Please reach out to the academy administration regarding your request for this program.'
                : 'يرجى التواصل مع إدارة الأكاديمية بخصوص طلبك لهذا البرنامج لاستكمال الإجراءات اللازمة.'}
            </p>
            {receiptState.requestId && (
              <div className="text-[11px] font-mono font-bold text-amber-800">
                #{receiptState.requestId}
              </div>
            )}
          </div>

          <div className="flex flex-col gap-2">
            {tgSupportUrl && (
              <a
                href={tgSupportUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-sky-600 px-4 py-2.5 text-xs font-extrabold text-white hover:bg-sky-700 transition-colors"
              >
                <MessageCircle className="h-4 w-4" />
                <span>
                  {lang === 'th'
                    ? 'ติดต่อฝ่ายบริหารผ่าน Telegram'
                    : lang === 'en'
                    ? 'Contact Administration on Telegram'
                    : 'التواصل مع الإدارة عبر تيليغرام'}
                </span>
              </a>
            )}
            <button
              type="button"
              onClick={() => {
                setReceiptState(null);
                setErrorMsg('');
              }}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 py-2.5 text-xs font-bold text-slate-700 inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>
                {lang === 'th'
                  ? 'ตรวจสอบด้วยรหัสผู้เรียนอื่น'
                  : lang === 'en'
                  ? 'Check with Another Subscriber ID'
                  : 'التحقق أو التقديم برقم اشتراك آخر'}
              </span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="w-full rounded-xl border border-slate-300 bg-white py-2.5 text-xs font-extrabold text-slate-800 hover:bg-slate-50 cursor-pointer"
            >
              {tUi('close_back_store')}
            </button>
          </div>
        </div>
      );
    }

    // Pending confirmation / waiting view
    return (
      <div className="space-y-4 py-2">
        <div className="flex flex-col items-center text-center space-y-2">
          <CheckCircle2 className="h-12 w-12 text-emerald-700" />
          <h3 className="text-xl font-extrabold text-slate-900">
            {receiptState.justSubmitted
              ? receiptState.isWaitlist
                ? lang === 'th'
                  ? 'ได้รับคำขอในรายชื่อรอเรียบร้อยแล้ว'
                  : lang === 'en'
                  ? 'Added to Waitlist Successfully'
                  : 'تم استقبال تسجيلك في قائمة الانتظار'
                : tUi('enroll_success_title')
              : lang === 'th'
              ? 'คำขอของคุณอยู่ระหว่างรอการตรวจสอบ'
              : lang === 'en'
              ? 'Your Request Is Pending Review'
              : 'طلبك قيد الانتظار والمراجعة'}
          </h3>
          <p className="text-xs sm:text-sm text-slate-600 leading-relaxed max-w-sm">
            {receiptState.isWaitlist
              ? lang === 'th'
                ? 'บันทึกคำขอของคุณในรายชื่อรอเรียบร้อยแล้ว และจะติดต่อกลับทันทีที่มีที่นั่งว่าง'
                : lang === 'en'
                ? 'Your waitlist request has been received and we will contact you as soon as a spot becomes available.'
                : 'تم استقبال طلبك في قائمة الانتظار بنجاح، وسنتواصل معك فور توفر مقعد بإذن الله.'
              : lang === 'th'
              ? 'ได้รับคำขอของคุณเรียบร้อยแล้ว ขณะนี้อยู่ระหว่างรอการยืนยันและจะติดต่อกลับโดยเร็ว'
              : lang === 'en'
              ? 'Your request is queued for confirmation and we will contact you soon.'
              : 'تم استلام طلبك وهو حالياً في انتظار التأكيد وسنتواصل معك قريباً بإذن الله.'}
          </p>
          {receiptState.requestId && (
            <p className="text-xs text-slate-500">
              {tUi('ref_number_label')}{' '}
              <span className="font-mono font-extrabold text-slate-900 select-all">
                {receiptState.requestId}
              </span>
            </p>
          )}
        </div>

        <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 space-y-2 text-xs sm:text-sm">
          {studentName && (
            <div className="flex justify-between gap-2">
              <span className="text-slate-500">{tUi('trainee_label')}</span>
              <span className="font-bold text-slate-900">
                {studentName} {studentId ? `(${studentId})` : ''}
              </span>
            </div>
          )}
          <div className="flex justify-between gap-2">
            <span className="text-slate-500">{tUi('program_label')}</span>
            <span className="font-bold text-emerald-900">{progTitle}</span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-slate-500">{tUi('fees_label')}</span>
            <span className="font-extrabold text-slate-900 tabular-nums">
              {isFree ? tUi('free_label') : `${price} ${settings.currency}`}
            </span>
          </div>
          <div className="pt-2 border-t border-slate-200 text-xs text-slate-600 leading-relaxed">
            {receiptState.tgNotifiedStudent ? tUi('enroll_tg_notified') : tUi('enroll_sheet_saved')}
          </div>
        </div>

        <div className="flex flex-col gap-2">
          {tgDirectLink && (
            <a
              href={tgDirectLink}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-sky-600 px-5 py-3 text-xs font-extrabold text-white hover:bg-sky-700 transition-colors"
            >
              <MessageCircle className="h-4 w-4" />
              <span>{tUi('tg_confirm_activation')}</span>
            </a>
          )}

          <button
            type="button"
            onClick={() => {
              setReceiptState(null);
              setErrorMsg('');
            }}
            className="w-full rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 py-2.5 text-xs font-bold text-slate-700 inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>
              {lang === 'th'
                ? 'ตรวจสอบสถานะ / สมัครด้วยรหัสผู้เรียนอื่น'
                : lang === 'en'
                ? 'Refresh Status / Submit Another ID'
                : 'تحديث الحالة / التقديم برقم اشتراك آخر'}
            </span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="w-full rounded-xl border border-slate-300 bg-white py-2.5 text-xs font-extrabold text-slate-800 hover:bg-slate-50 cursor-pointer"
          >
            {tUi('close_back_store')}
          </button>
        </div>
      </div>
    );
  };

  return (
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-950/65 backdrop-blur-xs p-4 overflow-y-auto"
      dir={lang === 'ar' ? 'rtl' : 'ltr'}
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-4xl rounded-3xl border border-slate-200 bg-white shadow-2xl overflow-hidden my-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className={`absolute top-4 ${lang === 'ar' ? 'left-4' : 'right-4'} z-10 flex items-center gap-1.5 flex-wrap`}
        >
          <div
            className="inline-flex items-center rounded-xl border border-slate-200 bg-white/95 p-0.5 shadow-xs"
            role="group"
            aria-label="Language"
          >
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
                onClick={() => handleChangeLang(item.code)}
                className={`px-2 py-1.5 rounded-lg text-[11px] font-extrabold transition-colors cursor-pointer ${
                  lang === item.code
                    ? 'bg-emerald-800 text-white'
                    : 'text-slate-700 hover:bg-slate-100'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          {programShareUrl && (
            <button
              type="button"
              onClick={handleCopyShareLink}
              className="rounded-xl border border-slate-200 bg-white/95 px-2.5 py-2 text-xs font-extrabold text-slate-700 hover:bg-emerald-50 hover:text-emerald-800 hover:border-emerald-300 inline-flex items-center gap-1.5 cursor-pointer shadow-xs"
              title={
                lang === 'th'
                  ? 'คัดลอกลิงก์หลักสูตร'
                  : lang === 'en'
                  ? 'Copy Program Link'
                  : 'نسخ رابط البرنامج المباشر'
              }
            >
              {copiedLink ? (
                <>
                  <Check className="h-4 w-4 text-emerald-700" />
                  <span className="text-emerald-800">
                    {lang === 'th' ? 'คัดลอกแล้ว' : lang === 'en' ? 'Copied' : 'تم النسخ'}
                  </span>
                </>
              ) : (
                <>
                  <Link2 className="h-4 w-4" />
                  <span className="hidden sm:inline">
                    {lang === 'th'
                      ? 'แชร์ลิงก์'
                      : lang === 'en'
                      ? 'Copy Link'
                      : 'نسخ الرابط'}
                  </span>
                </>
              )}
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-200 bg-white/95 p-2 text-slate-800 hover:bg-slate-100 cursor-pointer"
            aria-label={tUi('close_label')}
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12">
          {/* Info Column */}
          <div
            className={`md:col-span-6 bg-slate-50 p-6 pt-16 md:pt-6 space-y-5 border-b md:border-b-0 ${
              lang === 'ar' ? 'md:border-l' : 'md:border-r'
            } border-slate-200 max-h-[86dvh] overflow-y-auto`}
          >
            <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
              <StoreImage src={program.mediaUrl} alt={progTitle} aspectClass="aspect-[16/10]" />
            </div>

            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 font-bold">
                <span className="text-emerald-800">{progBadge}</span>
                <span aria-hidden="true">·</span>
                <span>{formatLabels[program.format || 'online_live']}</span>
                {getLocalizedItemField(program, 'instructor', lang) && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>
                      {tUi('instructor_prefix')} {getLocalizedItemField(program, 'instructor', lang)}
                    </span>
                  </>
                )}
              </div>

              <h2 className="text-xl font-extrabold text-slate-900 leading-snug">{progTitle}</h2>

              <div className="flex items-baseline gap-3">
                <span className="text-2xl font-extrabold text-emerald-900 tabular-nums">
                  {isFree ? tUi('free_label') : `${price} ${settings.currency}`}
                </span>
                {program.compareAtPrice && program.compareAtPrice > price && (
                  <span className="text-sm text-slate-400 line-through tabular-nums">
                    {program.compareAtPrice} {settings.currency}
                  </span>
                )}
              </div>

              <div
                className={`grid ${
                  showSeats ? 'grid-cols-3' : 'grid-cols-2'
                } gap-2 pt-1 text-xs text-slate-700 font-bold`}
              >
                <div className="flex items-center gap-1.5">
                  <Clock className="h-3.5 w-3.5 text-amber-600 shrink-0" />
                  <span className="truncate">{progDuration}</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <Calendar className="h-3.5 w-3.5 text-amber-600 shrink-0" />
                  <span className="tabular-nums truncate">{progStart}</span>
                </div>
                {showSeats && (
                  <div className="flex items-center gap-1.5">
                    <Users className="h-3.5 w-3.5 text-amber-600 shrink-0" />
                    <span className={`tabular-nums ${isWaitlist ? 'text-amber-700 font-extrabold' : ''}`}>
                      {isWaitlist
                        ? lang === 'th'
                          ? 'รายชื่อรอ'
                          : lang === 'en'
                          ? 'Waitlist'
                          : 'قائمة انتظار'
                        : `${seatsLeft} ${tUi('seats_available_suffix')}`}
                    </span>
                  </div>
                )}
              </div>

              {progDesc && <p className="text-sm leading-relaxed text-slate-600 pt-1">{progDesc}</p>}

              {localizedSyllabus.length > 0 && (
                <div className="space-y-2 border-t border-slate-200 pt-4">
                  <h3 className="text-xs font-extrabold text-slate-900">
                    {tUi('program_syllabus_heading')}
                  </h3>
                  <ol className="space-y-1.5 text-xs text-slate-700">
                    {localizedSyllabus.map((item, idx) => (
                      <li key={idx} className="flex items-start gap-2 leading-relaxed">
                        <span className="font-mono font-extrabold text-amber-700 shrink-0">
                          {String(idx + 1).padStart(2, '0')}.
                        </span>
                        <span>{item}</span>
                      </li>
                    ))}
                  </ol>
                </div>
              )}

              {/* Recommended Store Supplies */}
              {recommendedProducts.length > 0 && (
                <div className="space-y-2.5 border-t border-slate-200 pt-4">
                  <h3 className="text-xs font-extrabold text-slate-900">
                    {tUi('recommended_products_heading')}
                  </h3>
                  <div className="space-y-2">
                    {recommendedProducts.map((prod) => {
                      const pName = getLocalizedStoreProductName(prod, lang);
                      return (
                        <div
                          key={prod.id}
                          className="flex items-center justify-between gap-2.5 rounded-xl border border-slate-200 bg-white p-2.5"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className="w-11 h-11 rounded-lg overflow-hidden shrink-0 border border-slate-200">
                              <StoreImage src={prod.image_url} alt={pName} aspectClass="w-full h-full" />
                            </div>
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-slate-900 truncate">{pName}</div>
                              <div className="text-[11px] font-extrabold text-emerald-800 tabular-nums">
                                {prod.price} {settings.currency}
                              </div>
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={prod.stock <= 0}
                            onClick={() => onAddToCart(prod)}
                            title={tUi('add_to_cart')}
                            aria-label={tUi('add_to_cart')}
                            className="p-2.5 rounded-lg bg-slate-900 hover:bg-emerald-900 disabled:bg-slate-300 text-white inline-flex items-center justify-center shrink-0 cursor-pointer"
                          >
                            <ShoppingCart className="w-4 h-4" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Enrollment Form / Announcement / Status Column */}
          <div className="md:col-span-6 p-6 md:p-7 md:pt-16 flex flex-col justify-center space-y-4">
            {isAnnouncement ? (
              <div className="space-y-4 py-3">
                <div
                  className={`rounded-2xl border p-5 text-center space-y-3 ${
                    enrollState.isExpiredEnded
                      ? 'border-rose-200 bg-rose-50/90'
                      : 'border-purple-200 bg-purple-50/90'
                  }`}
                >
                  <div
                    className={`w-12 h-12 rounded-2xl flex items-center justify-center mx-auto ${
                      enrollState.isExpiredEnded
                        ? 'bg-rose-100 text-rose-800'
                        : 'bg-purple-100 text-purple-800'
                    }`}
                  >
                    <Megaphone className="h-6 w-6" />
                  </div>
                  <h3
                    className={`text-lg font-extrabold ${
                      enrollState.isExpiredEnded ? 'text-rose-950' : 'text-purple-950'
                    }`}
                  >
                    {enrollState.isExpiredEnded
                      ? lang === 'th'
                        ? 'ปิดรับสมัครสำหรับรอบนี้แล้ว'
                        : lang === 'en'
                        ? 'Registration Closed for This Cohort'
                        : 'انتهى التسجيل للدفعة الحالية'
                      : lang === 'th'
                      ? 'ประกาศหลักสูตร'
                      : lang === 'en'
                      ? 'Program Announcement'
                      : 'إعلان البرنامج'}
                  </h3>
                  {enrollState.isExpiredEnded && (
                    <p className="text-xs font-bold text-rose-900">
                      {lang === 'th'
                        ? `รอบนี้เริ่มเมื่อวันที่ ${enrollState.parsedStartIsoDate} จึงปิดรับสมัครเรียบร้อยแล้ว`
                        : lang === 'en'
                        ? `This cohort started on ${enrollState.parsedStartIsoDate}, so enrollment is now closed.`
                        : `بدأ هذا البرنامج في ${enrollState.parsedStartIsoDate}، وأُغلق باب التسجيل للدفعة الحالية.`}
                    </p>
                  )}
                  {(!enrollState.isExpiredEnded ||
                    Boolean(getLocalizedItemField(program, 'announcementMessage', lang))) && (
                    <p
                      className={`text-sm leading-relaxed whitespace-pre-line ${
                        enrollState.isExpiredEnded ? 'text-rose-950/90' : 'text-purple-950/90'
                      }`}
                    >
                      {customAnnouncementText}
                    </p>
                  )}
                </div>

                <div className="flex flex-col gap-2">
                  {tgSupportUrl && (
                    <a
                      href={tgSupportUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-sky-600 px-4 py-2.5 text-xs font-extrabold text-white hover:bg-sky-700 transition-colors"
                    >
                      <MessageCircle className="h-4 w-4" />
                      <span>
                        {lang === 'th'
                          ? 'ติดต่อสอบถามผ่าน Telegram'
                          : lang === 'en'
                          ? 'Inquire via Telegram'
                          : 'التواصل للاستفسار عبر تيليغرام'}
                      </span>
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={onClose}
                    className="w-full rounded-xl border border-slate-300 bg-white py-2.5 text-xs font-extrabold text-slate-800 hover:bg-slate-50 cursor-pointer"
                  >
                    {tUi('close_back_store')}
                  </button>
                </div>
              </div>
            ) : (
              <>
                {/* Always-Visible New Subscriber Direct Registration Button */}
                {onOpenStage1Onboarding && (
                  <div className="rounded-2xl border border-emerald-200 bg-emerald-50/90 p-3.5 flex flex-wrap items-center justify-between gap-2.5">
                    <div className="text-xs text-emerald-950 font-bold leading-snug">
                      {lang === 'th'
                        ? 'ยังไม่มีรหัสสมาชิก? สมัครเป็นสมาชิกใหม่ได้ทันที'
                        : lang === 'en'
                        ? 'New subscriber without an ID yet?'
                        : 'مشترك جديد وليس لديك رقم اشتراك؟'}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenStage1Onboarding(program.title);
                      }}
                      className="px-3.5 py-2 rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer shrink-0 transition-colors"
                    >
                      <UserPlus className="w-3.5 h-3.5" />
                      <span>
                        {lang === 'th'
                          ? 'ลงทะเบียนสมาชิกใหม่'
                          : lang === 'en'
                          ? 'Register New Subscriber'
                          : 'سجّل كمشترك جديد الآن'}
                      </span>
                    </button>
                  </div>
                )}

                {receiptState ? (
                  renderStatusCard()
                ) : (
                  <form onSubmit={handleSubmit} autoComplete="off" className="space-y-4">
                    {isWaitlist && (
                      <div className="rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs font-bold text-amber-950 leading-relaxed flex items-start gap-2">
                        <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                        <span>
                          {enrollState.isExpiredWaitlist
                            ? lang === 'th'
                              ? `รอบนี้เริ่มเมื่อ ${enrollState.parsedStartIsoDate} แล้ว — คุณสามารถลงชื่อในรายชื่อรอสำหรับรอบถัดไปได้เลย`
                              : lang === 'en'
                              ? `This cohort began on ${enrollState.parsedStartIsoDate} — submit your request to join the Waitlist for the next cohort.`
                              : `بدأ هذا الموعد في ${enrollState.parsedStartIsoDate} — يمكنك إرسال طلبك للانضمام في قائمة الانتظار للدفعة القادمة وسنتواصل معك.`
                            : lang === 'th'
                            ? 'กลุ่มนี้เต็มแล้วในขณะนี้ — คุณสามารถส่งคำขอลงทะเบียนในรายชื่อรอ และเราจะติดต่อกลับทันทีที่มีที่นั่งว่าง'
                            : lang === 'en'
                            ? 'Seats in this cohort are currently full — submit your request to join the Waitlist and we will contact you soon.'
                            : 'اكتمل العدد حالياً في هذا الفصل — يمكنك إرسال طلبك للتسجيل في قائمة الانتظار وسنتواصل معك فور توفر مقعد.'}
                        </span>
                      </div>
                    )}

                    <div>
                      <h3 className="text-lg font-extrabold text-slate-900">
                        {isWaitlist
                          ? lang === 'th'
                            ? 'ลงทะเบียนในรายชื่อรอ (Waitlist)'
                            : lang === 'en'
                            ? 'Waitlist Request for Subscribers'
                            : 'تسجيل في قائمة الانتظار للمشتركين'
                          : lang === 'th'
                          ? 'สมัครเข้าร่วมหลักสูตรสำหรับผู้เรียนปัจจุบัน'
                          : lang === 'en'
                          ? 'Subscriber Program Request'
                          : 'طلب الالتحاق للمشتركين الحاليين'}
                      </h3>
                      <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                        {lang === 'th'
                          ? 'กรอกชื่อ-นามสกุลและรหัสผู้เรียน (ID) ให้ตรงกับทะเบียนผู้เรียนเพื่อส่งคำขอ'
                          : lang === 'en'
                          ? 'Enter your full name and Subscriber ID matching your academy record.'
                          : 'أدخل اسمك الكامل ورقم الاشتراك (ID) المطابق لسجل المشتركين لإرسال طلب الانضمام.'}
                      </p>
                    </div>

                    {errorMsg && (
                      <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-bold text-rose-800 leading-relaxed">
                        {errorMsg}
                      </div>
                    )}

                    <div>
                      <label className="mb-1 block text-xs font-bold text-slate-700">
                        {tUi('full_name_label')}
                      </label>
                      <input
                        required
                        value={studentName}
                        onChange={(e) => setStudentName(e.target.value)}
                        placeholder={tUi('full_name_placeholder')}
                        className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-sm focus:border-emerald-700 focus:bg-white focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-bold text-slate-700">
                        {tUi('student_id_label')}
                      </label>
                      <input
                        required
                        dir="ltr"
                        value={studentId}
                        onChange={(e) => setStudentId(e.target.value)}
                        placeholder="1001"
                        className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-sm font-mono focus:border-emerald-700 focus:bg-white focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-bold text-slate-700">
                        {tUi('notes_label')}
                      </label>
                      <textarea
                        rows={2}
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                        placeholder={tUi('notes_placeholder')}
                        className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2 text-sm focus:border-emerald-700 focus:bg-white focus:outline-none resize-none"
                      />
                    </div>

                    <button
                      type="submit"
                      disabled={submitting}
                      className="w-full rounded-xl bg-emerald-800 py-3 text-xs sm:text-sm font-extrabold text-white hover:bg-emerald-900 disabled:bg-slate-300 disabled:cursor-not-allowed transition-colors cursor-pointer"
                    >
                      {submitting
                        ? tUi('submitting_enroll')
                        : lang === 'th'
                        ? 'ยืนยันคำขอ'
                        : lang === 'en'
                        ? 'Confirm Request'
                        : 'تأكيد الطلب'}
                    </button>
                  </form>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
