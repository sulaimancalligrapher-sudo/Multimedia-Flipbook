import { Globe, Mail } from 'lucide-react';
import type { SocialIconKey, SocialLinkItem } from '../types/flipbook';
import { isSafeUrlScheme } from '../utils/mediaLinks';

function getSocialBrandClasses(iconKey: SocialIconKey) {
  switch (iconKey) {
    case 'whatsapp':
      return {
        bg: 'bg-emerald-50',
        text: 'text-emerald-700',
        border: 'border-emerald-200',
        hover: 'hover:bg-emerald-600 hover:text-white hover:border-emerald-600',
        label: 'واتساب',
      };
    case 'telegram':
      return {
        bg: 'bg-sky-50',
        text: 'text-sky-600',
        border: 'border-sky-200',
        hover: 'hover:bg-sky-500 hover:text-white hover:border-sky-500',
        label: 'تيليجرام',
      };
    case 'line':
      return {
        bg: 'bg-green-50',
        text: 'text-[#06C755]',
        border: 'border-green-200',
        hover: 'hover:bg-[#06C755] hover:text-white hover:border-[#06C755]',
        label: 'لاين',
      };
    case 'youtube':
      return {
        bg: 'bg-red-50',
        text: 'text-red-600',
        border: 'border-red-200',
        hover: 'hover:bg-red-600 hover:text-white hover:border-red-600',
        label: 'يوتيوب',
      };
    case 'instagram':
      return {
        bg: 'bg-rose-50',
        text: 'text-rose-600',
        border: 'border-rose-200',
        hover: 'hover:bg-rose-600 hover:text-white hover:border-rose-600',
        label: 'إنستغرام',
      };
    case 'twitter':
      return {
        bg: 'bg-slate-100',
        text: 'text-slate-800',
        border: 'border-slate-200',
        hover: 'hover:bg-slate-900 hover:text-white hover:border-slate-900',
        label: 'إكس (تويتر)',
      };
    case 'tiktok':
      return {
        bg: 'bg-slate-100',
        text: 'text-slate-900',
        border: 'border-slate-200',
        hover: 'hover:bg-slate-900 hover:text-white hover:border-slate-900',
        label: 'تيك توك',
      };
    case 'facebook':
      return {
        bg: 'bg-blue-50',
        text: 'text-blue-700',
        border: 'border-blue-200',
        hover: 'hover:bg-blue-600 hover:text-white hover:border-blue-600',
        label: 'فيسبوك',
      };
    case 'email':
      return {
        bg: 'bg-amber-50',
        text: 'text-amber-700',
        border: 'border-amber-200',
        hover: 'hover:bg-amber-600 hover:text-white hover:border-amber-600',
        label: 'البريد الإلكتروني',
      };
    default:
      return {
        bg: 'bg-slate-50',
        text: 'text-slate-700',
        border: 'border-slate-200',
        hover: 'hover:bg-slate-900 hover:text-white hover:border-slate-900',
        label: 'الموقع الإلكتروني',
      };
  }
}

function renderSocialSvg(iconKey: SocialIconKey) {
  switch (iconKey) {
    case 'whatsapp':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-5 h-5">
          <path d="M3 21l1.65-3.8a9 9 0 1 1 3.4 2.9L3 21" />
          <path d="M9 10a.5.5 0 0 0 1 0V9a.5.5 0 0 0-1 0v1a5 5 0 0 0 5 5h1a.5.5 0 0 0 0-1h-1a.5.5 0 0 0 0 1" />
        </svg>
      );
    case 'telegram':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-5 h-5">
          <path d="M22 2L11 13" />
          <path d="M22 2L15 22l-4-9-9-4 20-7z" />
        </svg>
      );
    case 'line':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className="w-5 h-5">
          <path d="M12 3C6.48 3 2 6.66 2 11.17c0 4.04 3.58 7.42 8.42 8.06.33.07.78.22.89.5.1.26.07.66.03.92l-.14.86c-.04.26-.2 1.02.9.55 1.1-.46 5.93-3.49 8.09-5.98C21.37 14.79 22 13.06 22 11.17 22 6.66 17.52 3 12 3zm-4.15 9.95H6.2a.45.45 0 0 1-.45-.45V9.16a.45.45 0 1 1 .9 0v2.89h1.2a.45.45 0 1 1 0 .9zm1.73-.45a.45.45 0 1 1-.9 0V9.16a.45.45 0 1 1 .9 0v3.34zm3.94 0a.45.45 0 0 1-.31.43.43.43 0 0 1-.14.02.45.45 0 0 1-.36-.18l-1.57-2.12v1.85a.45.45 0 1 1-.9 0V9.16a.45.45 0 0 1 .31-.43.45.45 0 0 1 .5.16l1.57 2.13V9.16a.45.45 0 1 1 .9 0v3.34zm3.26-2.06a.45.45 0 0 1 0 .9h-1.2v.71h1.2a.45.45 0 1 1 0 .9h-1.65a.45.45 0 0 1-.45-.45V9.16a.45.45 0 0 1 .45-.45h1.65a.45.45 0 1 1 0 .9h-1.2v.83h1.2z" />
        </svg>
      );
    case 'youtube':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-5 h-5">
          <rect x="2" y="5" width="20" height="14" rx="4" />
          <polygon points="10,9 16,12 10,15" fill="currentColor" stroke="none" />
        </svg>
      );
    case 'instagram':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-5 h-5">
          <rect x="3" y="3" width="18" height="18" rx="5" />
          <circle cx="12" cy="12" r="4" />
          <circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none" />
        </svg>
      );
    case 'twitter':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className="w-4 h-4">
          <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
        </svg>
      );
    case 'tiktok':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className="w-4 h-4">
          <path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-2.88 2.5 2.89 2.89 0 0 1-2.89-2.89 2.89 2.89 0 0 1 2.89-2.89c.28 0 .54.04.79.1V9.01a6.3 6.3 0 0 0-.79-.05A6.34 6.34 0 0 0 3.15 15.3a6.34 6.34 0 0 0 6.34 6.34 6.34 6.34 0 0 0 6.34-6.34V8.85a8.18 8.18 0 0 0 4.76 1.52V6.93a4.84 4.84 0 0 1-1-.24z" />
        </svg>
      );
    case 'facebook':
      return (
        <svg viewBox="0 0 24 24" fill="currentColor" className="w-5 h-5">
          <path d="M14 13.5h2.5l1-4H14v-2c0-1.03 0-2 2-2h1.5V2.14c-.326-.043-1.557-.14-2.857-.14C11.928 2 10 3.657 10 6.7v2.8H7v4h3V22h4v-8.5z" />
        </svg>
      );
    case 'email':
      return <Mail className="w-5 h-5" />;
    default:
      return <Globe className="w-5 h-5" />;
  }
}

export default function SocialFooter({ socialLinks }: { socialLinks: SocialLinkItem[] }) {
  const validLinks = (socialLinks || []).filter((item) => {
    const u = (item.url || '').trim();
    if (!u) return false;
    if (item.iconKey === 'email' && u.startsWith('mailto:')) return true;
    return isSafeUrlScheme(u);
  });

  if (validLinks.length === 0) return null;

  return (
    <footer className="border-t border-slate-200/80 bg-white py-5 mt-6">
      <div className="max-w-7xl mx-auto px-4 flex flex-wrap items-center justify-center gap-3">
        {validLinks.map((link, idx) => {
          const brand = getSocialBrandClasses(link.iconKey);
          const href =
            link.iconKey === 'email' && !link.url.startsWith('mailto:') && !link.url.startsWith('http')
              ? `mailto:${link.url.trim()}`
              : link.url.trim();
          return (
            <a
              key={`${link.iconKey}-${idx}`}
              href={href}
              target={href.startsWith('mailto:') ? undefined : '_blank'}
              rel={href.startsWith('mailto:') ? undefined : 'noopener noreferrer'}
              title={link.label || brand.label}
              aria-label={link.label || brand.label}
              className={`w-11 h-11 rounded-2xl flex items-center justify-center border transition-all duration-200 shadow-2xs hover:scale-110 active:scale-95 ${brand.bg} ${brand.text} ${brand.border} ${brand.hover}`}
            >
              {renderSocialSvg(link.iconKey)}
            </a>
          );
        })}
      </div>
    </footer>
  );
}
