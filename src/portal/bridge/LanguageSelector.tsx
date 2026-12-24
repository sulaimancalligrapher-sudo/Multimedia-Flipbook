import { Globe } from 'lucide-react';
import type { SupportedLang } from './translations';

interface LanguageSelectorProps {
  currentLang: SupportedLang;
  onSelectLang: (lang: SupportedLang) => void;
  iconOnly?: boolean;
}

const LANG_OPTIONS: Array<{ code: SupportedLang; label: string; short: string }> = [
  { code: 'ar', label: 'العربية', short: 'AR' },
  { code: 'en', label: 'English', short: 'EN' },
  { code: 'th', label: 'ไทย', short: 'TH' },
];

export const LanguageSelector: React.FC<LanguageSelectorProps> = ({
  currentLang,
  onSelectLang,
  iconOnly = false,
}) => {
  return (
    <div className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white/90 px-2 py-1 text-xs font-bold text-slate-700">
      <Globe className="w-3.5 h-3.5 text-slate-500 shrink-0" />
      {LANG_OPTIONS.map((opt) => (
        <button
          key={opt.code}
          type="button"
          onClick={() => onSelectLang(opt.code)}
          className={`px-1.5 py-0.5 rounded-lg transition-colors cursor-pointer ${
            currentLang === opt.code
              ? 'bg-emerald-600 text-white'
              : 'hover:bg-slate-100 text-slate-600'
          }`}
        >
          {iconOnly ? opt.short : opt.label}
        </button>
      ))}
    </div>
  );
};
