// Intentional Store stub: Store section is hidden in Public Portal until ported later.
import React from 'react';
import type { StorePublicData, StoreSettings } from './types';

export const STORE_ENABLED = false;

export const DEFAULT_STORE_SETTINGS: StoreSettings = {
  enabled: false,
  storeName: 'المتجر',
  storeNameEn: 'Store',
  storeNameTh: 'ร้านค้า',
  tagline: '',
  taglineEn: '',
  taglineTh: '',
  currencySymbol: '฿',
  currencyCode: 'THB',
  orderContactChannel: 'telegram',
  orderContactHandle: '',
  bankTransferInfo: '',
  codEnabled: false,
  bankTransferEnabled: false,
  directContactEnabled: true,
  freeShippingThreshold: 0,
  announcementBar: '',
  announcementBarEn: '',
  announcementBarTh: '',
  privacyPolicyText: '',
  privacyPolicyTextEn: '',
  privacyPolicyTextTh: '',
  termsText: '',
  termsTextEn: '',
  termsTextTh: '',
  heroBannerTitle: '',
  heroBannerTitleEn: '',
  heroBannerTitleTh: '',
  heroBannerSubtitle: '',
  heroBannerSubtitleEn: '',
  heroBannerSubtitleTh: '',
  heroBannerImageUrl: '',
  showProductsTab: false,
  showProgramsTab: false,
  showSearchBar: false,
  showCategoriesFilter: false,
  showSubscriberDiscountBadge: false,
  featureCards: [],
  subscriberDiscount: {
    enabled: false,
    percent: 0,
    label: '',
    labelEn: '',
    labelTh: '',
    applyToProducts: false,
    applyToPrograms: false,
  },
} as unknown as StoreSettings;

const EMPTY_STORE_DATA: StorePublicData = {
  settings: DEFAULT_STORE_SETTINGS,
  categories: [],
  products: [],
  banners: [],
  cityZones: [],
  coupons: [],
} as unknown as StorePublicData;

export function getLocalStoreData(): StorePublicData {
  return EMPTY_STORE_DATA;
}

export function saveLocalStoreData(_data: StorePublicData): void {}

export function resolveStoreText(..._args: any[]): string {
  const first = _args[0];
  if (typeof first === 'string') return first;
  return '';
}

export function getStoreLocalizedField<T extends Record<string, any>>(
  item: T | null | undefined,
  field: string,
  lang: 'ar' | 'en' | 'th' = 'ar'
): string {
  if (!item) return '';
  if (lang === 'en') return String(item[`${field}En`] || item[field] || '').trim();
  if (lang === 'th') return String(item[`${field}Th`] || item[field] || '').trim();
  return String(item[field] || '').trim();
}

export function formatStorePrice(amount: number, symbol = ''): string {
  return `${Number(amount || 0).toLocaleString()} ${symbol}`.trim();
}

export function computeStoreDiscountedPrice(price: number, ..._rest: any[]): number {
  return Number(price || 0);
}

export function getStoreFeatureIcon(..._args: any[]): React.ReactNode {
  return null;
}

export function getStoreUiText(_settingsOrKey?: any, _keyOrLang?: any, _lang?: any): string {
  return '';
}

export function buildStoreShareUrl(..._args: any[]): string {
  return '';
}

export function buildProductShareUrl(..._args: any[]): string {
  return '';
}

export function getCartTotalCount(): number {
  return 0;
}

export function getStoreCart(): any[] {
  return [];
}

export function saveStoreCart(_items: any[]): void {}
export function getLocalStoreCart(): any[] {
  return [];
}
export function saveLocalStoreCart(_items: any[]): void {}
export function getLocalStoreFavorites(): string[] {
  return [];
}
export function saveLocalStoreFavorites(_ids: string[]): void {}
export function getProductPriceSummary(prod: any): {
  regular: number;
  current: number;
  sale?: number;
  hasDiscount: boolean;
  discountPercent: number;
  hasRange: boolean;
  minPrice: number;
  maxPrice: number;
  defaultPrice: number;
} {
  const regular = Number(prod?.price || 0);
  return {
    regular,
    current: regular,
    hasDiscount: false,
    discountPercent: 0,
    hasRange: false,
    minPrice: regular,
    maxPrice: regular,
    defaultPrice: regular,
  };
}
export function getLocalizedStoreCategoryName(cat: any, lang: 'ar' | 'en' | 'th' = 'ar'): string {
  return getStoreLocalizedField(cat, 'name', lang);
}
export function getLocalizedStoreProductName(prod: any, lang: 'ar' | 'en' | 'th' = 'ar'): string {
  return getStoreLocalizedField(prod, 'name', lang);
}
export function getLocalizedStoreProductDesc(prod: any, lang: 'ar' | 'en' | 'th' = 'ar'): string {
  return getStoreLocalizedField(prod, 'description', lang);
}
export function clearStoreCart(): void {}
export function fetchStoreDataFromSheets(_url?: string): Promise<{ success: boolean; data: StorePublicData }> {
  return Promise.resolve({ success: true, data: EMPTY_STORE_DATA });
}
export function submitStoreOrderToSheets(_url?: string, _payload?: any): Promise<{ success: boolean; error?: string }> {
  return Promise.resolve({ success: false, error: 'قسم المتجر مخفي حالياً.' });
}

export const StoreImage: React.FC<{
  src?: string;
  alt?: string;
  className?: string;
  aspectClass?: string;
  fitMode?: string;
}> = ({ src, alt, className, aspectClass }) => (
  <div className={aspectClass || ''}>
    {src ? <img src={src} alt={alt || ''} className={className} /> : null}
  </div>
);

export const ProductModal: React.FC<{
  onAddToCart?: (prod: any, variant?: any, qty?: any, customText?: any) => void;
  [key: string]: any;
}> = () => null;
export const StoreProgramModal: React.FC<{
  onAddToCart?: (prod: any) => void;
  onOpenStage1Onboarding?: (programTitle?: string) => void;
  [key: string]: any;
}> = () => null;
export const PrivacyPolicyModal: React.FC<{
  open?: boolean;
  isOpen?: boolean;
  onClose?: () => void;
  lang?: 'ar' | 'en' | 'th';
  context?: string;
  storeSettings?: StoreSettings;
  brandName?: string;
}> = ({ open, isOpen, onClose }) =>
  open || isOpen ? (
    <div dir="rtl" className="fixed inset-0 z-[90] bg-slate-950/50 flex items-center justify-center p-4">
      <div className="max-w-md w-full rounded-2xl bg-white p-5 space-y-3 shadow-xl">
        <h3 className="text-base font-extrabold text-slate-900">سياسة الخصوصية</h3>
        <p className="text-xs text-slate-600 leading-relaxed">
          تُستخدم البيانات المدخلة فقط لإدارة اشتراكك ومتابعة تقدمك الدراسي داخل المنصة، ولا تتم مشاركتها مع أي طرف ثالث.
        </p>
        <button
          type="button"
          onClick={onClose}
          className="w-full rounded-xl bg-slate-900 text-white py-2 text-xs font-bold cursor-pointer"
        >
          إغلاق
        </button>
      </div>
    </div>
  ) : null;

export const StoreAdminManager: React.FC<any> = () => (
  <div dir="rtl" className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-8 text-center space-y-2">
    <h3 className="text-sm font-extrabold text-slate-800">قسم المتجر مخفي حالياً</h3>
    <p className="text-xs text-slate-500">تم تأجيل نقل المتجر والكاشير POS لمرحلة لاحقة، وسيظهر هنا تلقائياً عند إضافته.</p>
  </div>
);
