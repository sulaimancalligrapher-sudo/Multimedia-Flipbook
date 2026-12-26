import React, { useEffect } from 'react';
import { FileCheck2, Lock, ShieldCheck, X } from 'lucide-react';
import type { SupportedLang } from '../../bridge/translations';
import type { StoreSettings } from '../../bridge/types';
import { getStoreUiText } from '../../utils/storeI18n';

interface PrivacyPolicyModalProps {
  open: boolean;
  onClose: () => void;
  lang: SupportedLang;
  context?: 'store' | 'portal' | 'both';
  storeSettings?: StoreSettings;
  brandName?: string;
}

export const PrivacyPolicyModal: React.FC<PrivacyPolicyModalProps> = ({
  open,
  onClose,
  lang,
  storeSettings,
  brandName,
}) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const isRtl = lang === 'ar';
  const title = getStoreUiText(storeSettings, 'privacy_modal_title', lang);
  const subtitle = getStoreUiText(storeSettings, 'privacy_modal_subtitle', lang);
  const closeBtn = getStoreUiText(storeSettings, 'close_label', lang);
  const scopeBadge = getStoreUiText(storeSettings, 'privacy_scope_badge', lang);
  const customNoteHeading = getStoreUiText(storeSettings, 'privacy_custom_note_heading', lang);
  const sections = [1, 2, 3, 4, 5].map((num) => ({
    heading: getStoreUiText(storeSettings, `privacy_sec${num}_heading`, lang),
    body: getStoreUiText(storeSettings, `privacy_sec${num}_body`, lang),
  }));

  const customNote =
    lang === 'th'
      ? (storeSettings?.privacy_policy_text_th || storeSettings?.privacy_policy_text || '').trim()
      : lang === 'en'
      ? (storeSettings?.privacy_policy_text_en || storeSettings?.privacy_policy_text || '').trim()
      : (storeSettings?.privacy_policy_text || '').trim();

  return (
    <div
      className="fixed inset-0 z-[110] bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4"
      dir={isRtl ? 'rtl' : 'ltr'}
      onClick={onClose}
    >
      <div
        className="bg-white rounded-3xl max-w-2xl w-full max-h-[88vh] overflow-hidden shadow-2xl border border-slate-200 flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 bg-slate-900 text-white flex items-start justify-between gap-4 shrink-0">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-600/20 border border-emerald-400/30 flex items-center justify-center shrink-0 mt-0.5">
              <ShieldCheck className="w-5 h-5 text-emerald-300" />
            </div>
            <div>
              <h3 className="text-base font-extrabold leading-snug">{title}</h3>
              <p className="text-[11px] text-slate-300 mt-0.5">
                {brandName ? `${brandName} · ` : ''}
                {subtitle}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={closeBtn}
            className="p-2 rounded-xl hover:bg-white/10 text-slate-300 hover:text-white cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 sm:p-6 overflow-y-auto space-y-4 text-slate-700 leading-relaxed">
          <div className="flex items-center gap-2 text-xs font-bold text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-xl px-3.5 py-2.5">
            <Lock className="w-4 h-4 shrink-0 text-emerald-700" />
            <span>{scopeBadge}</span>
          </div>

          {sections.map((sec, idx) => (
            <div key={idx} className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-1.5">
              <h4 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                <FileCheck2 className="w-4 h-4 text-emerald-700 shrink-0" />
                <span>{sec.heading}</span>
              </h4>
              <p className="text-xs text-slate-600 whitespace-pre-line">{sec.body}</p>
            </div>
          ))}

          {customNote && (
            <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 space-y-1">
              <h4 className="text-xs font-extrabold text-amber-950">{customNoteHeading}</h4>
              <p className="text-xs text-amber-900 whitespace-pre-line">{customNote}</p>
            </div>
          )}
        </div>

        <div className="px-6 py-3.5 border-t border-slate-200 bg-slate-50 flex justify-end shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-extrabold cursor-pointer"
          >
            {closeBtn}
          </button>
        </div>
      </div>
    </div>
  );
};
