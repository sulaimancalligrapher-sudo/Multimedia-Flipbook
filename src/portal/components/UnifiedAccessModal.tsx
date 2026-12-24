import React from 'react';
import { LogIn, UserPlus, X } from 'lucide-react';
import type { PortalSettingsConfig } from '../bridge/types';
import type { SupportedLang } from '../bridge/translations';
import { getPortalUiText } from '../utils/portalSheets';

interface UnifiedAccessModalProps {
  isOpen: boolean;
  onClose: () => void;
  portalSettings?: PortalSettingsConfig;
  currentLang: SupportedLang;
  onSelectRegister: () => void;
  onSelectLogin: () => void;
}

export const UnifiedAccessModal: React.FC<UnifiedAccessModalProps> = ({
  isOpen,
  onClose,
  portalSettings,
  currentLang,
  onSelectRegister,
  onSelectLogin,
}) => {
  if (!isOpen) return null;

  const isRtl = currentLang === 'ar';
  const academyName = portalSettings
    ? (currentLang === 'en'
        ? portalSettings.academyNameEn
        : currentLang === 'th'
        ? portalSettings.academyNameTh
        : portalSettings.academyName) || portalSettings.academyName
    : '';

  const title =
    (portalSettings && getPortalUiText(portalSettings, 'unified_auth_title', currentLang)) ||
    (currentLang === 'en'
      ? 'Welcome to the Academy Portal'
      : currentLang === 'th'
      ? 'ยินดีต้อนรับสู่พอร์ทัลสถาบัน'
      : 'مرحباً بك في بوابة المنصة');
  const subtitle =
    (portalSettings && getPortalUiText(portalSettings, 'unified_auth_subtitle', currentLang)) ||
    (currentLang === 'en'
      ? 'Choose New Subscriber Registration to start immediately, or Subscriber Sign In if you already have a Subscriber ID.'
      : currentLang === 'th'
      ? 'เลือกสมัครสมาชิกใหม่เพื่อเริ่มทันที หรือเข้าสู่ระบบสมาชิกหากคุณมีรหัสสมาชิกแล้ว'
      : 'اختر تسجيل مشترك جديد للبدء الفوري بالمرحلة التمهيدية، أو دخول المشتركين إذا كان لديك رقم تسجيل (ID).');
  const registerLabel =
    (portalSettings && getPortalUiText(portalSettings, 'unified_auth_register_btn', currentLang)) ||
    (currentLang === 'en'
      ? 'New Subscriber Registration'
      : currentLang === 'th'
      ? 'สมัครสมาชิกใหม่'
      : 'تسجيل مشترك جديد');
  const loginLabel =
    (portalSettings && getPortalUiText(portalSettings, 'unified_auth_login_btn', currentLang)) ||
    (currentLang === 'en'
      ? 'Subscriber Sign In'
      : currentLang === 'th'
      ? 'เข้าสู่ระบบผู้เรียน'
      : 'دخول المشتركين');

  return (
    <div
      dir={isRtl ? 'rtl' : 'ltr'}
      className="fixed inset-0 z-[95] bg-slate-950/55 backdrop-blur-[2px] flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 px-6 pt-6 pb-4 border-b border-slate-100">
          <div className="space-y-1 min-w-0">
            {academyName && (
              <p className="text-[11px] font-bold text-emerald-700 truncate">{academyName}</p>
            )}
            <h2 className="text-lg font-extrabold text-slate-900 leading-snug">{title}</h2>
            <p className="text-xs text-slate-600 leading-relaxed">{subtitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={currentLang === 'ar' ? 'إغلاق' : 'Close'}
            className="w-8 h-8 rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-100 hover:text-slate-900 flex items-center justify-center shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-3">
          <button
            type="button"
            onClick={() => {
              onClose();
              onSelectRegister();
            }}
            className="w-full flex items-center gap-3.5 rounded-2xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 px-4 py-4 text-start transition-colors cursor-pointer group"
          >
            <div className="w-11 h-11 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-xs">
              <UserPlus className="w-5 h-5" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-sm font-extrabold text-emerald-950">{registerLabel}</div>
              <div className="text-xs text-emerald-800/80 mt-0.5">
                {currentLang === 'en'
                  ? 'Fill the form and receive your ID immediately'
                  : currentLang === 'th'
                  ? 'กรอกแบบฟอร์มและรับรหัสสมาชิกทันที'
                  : 'تعبئة استمارة الاشتراك واستلام رقم ID للدخول الفوري'}
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              onClose();
              onSelectLogin();
            }}
            className="w-full flex items-center gap-3.5 rounded-2xl border border-slate-200 bg-slate-50 hover:bg-slate-100 px-4 py-4 text-start transition-colors cursor-pointer group"
          >
            <div className="w-11 h-11 rounded-xl bg-slate-900 text-white flex items-center justify-center shrink-0 shadow-xs">
              <LogIn className="w-5 h-5" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-sm font-extrabold text-slate-900">{loginLabel}</div>
              <div className="text-xs text-slate-600 mt-0.5">
                {currentLang === 'en'
                  ? 'Already registered? Sign in with your name and ID'
                  : currentLang === 'th'
                  ? 'มีบัญชีอยู่แล้ว? เข้าสู่ระบบด้วยชื่อและรหัส ID'
                  : 'لديك حساب بالفعل؟ ادخل بالاسم ورقم المشترك (ID)'}
              </div>
            </div>
          </button>
        </div>
      </div>
    </div>
  );
};
