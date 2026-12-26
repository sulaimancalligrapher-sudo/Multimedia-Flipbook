/**
 * Real Store bridge (replaces former stub).
 * Exports the full original spoke-2 Online Store & Program Marketing modules
 * (WITHOUT POS cashier, barcode labels, or thermal ESC/POS printing).
 */
export const STORE_ENABLED = true;

export {
  DEFAULT_STORE_SETTINGS,
  DEFAULT_STORE_DATA,
  DEFAULT_STORE_FEATURE_CARDS,
  DEFAULT_SUBSCRIBER_DISCOUNT,
} from '../utils/storeSeed';

export {
  getLocalStoreData,
  saveLocalStoreData,
  fetchStoreDataFromSheets,
  saveStoreDataToSheets,
  createStoreOrderInSheets,
  trackStoreOrderInSheets,
  getLocalStoreCart,
  saveLocalStoreCart,
  getLocalStoreFavorites,
  saveLocalStoreFavorites,
  getProductPriceSummary,
} from '../utils/storeSheets';

export {
  getStoreUiText,
  getLocalizedStoreCategoryName,
  getLocalizedStoreProductName,
  getLocalizedStoreProductDesc,
  getLocalizedStoreCityName,
  getLocalizedStoreBannerTitle,
  getLocalizedStoreBannerSubtitle,
} from '../utils/storeI18n';

export function formatStorePrice(amount: number, symbol = '฿'): string {
  return `${Number(amount || 0).toLocaleString()} ${symbol}`.trim();
}

export function getCartTotalCount(): number {
  try {
    const raw = window.localStorage.getItem('faseeh_store_cart_v1');
    const items = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(items)) return 0;
    return items.reduce((sum: number, it: any) => sum + Math.max(0, Number(it?.qty || 0)), 0);
  } catch {
    return 0;
  }
}

export function clearStoreCart(): void {
  try {
    window.localStorage.removeItem('faseeh_store_cart_v1');
  } catch {
    // ignore
  }
}

export { StoreImage } from '../components/store/StoreImage';
export { ProductModal } from '../components/store/ProductModal';
export { StoreProgramModal } from '../components/store/StoreProgramModal';
export { PrivacyPolicyModal } from '../components/store/PrivacyPolicyModal';
export { StoreAdminManager } from '../components/store/StoreAdminManager';
export { StorePortalShell } from '../components/store/StorePortalShell';

export function resolveStoreText(val?: string): string {
  return String(val || '').trim();
}

export function getStoreLocalizedField<T extends Record<string, any>>(
  item: T | null | undefined,
  field: string,
  lang: 'ar' | 'en' | 'th' = 'ar'
): string {
  if (!item) return '';
  if (lang === 'en') return String(item[`${field}_en`] || item[`${field}En`] || item[field] || '').trim();
  if (lang === 'th') return String(item[`${field}_th`] || item[`${field}Th`] || item[field] || '').trim();
  return String(item[field] || '').trim();
}

export function computeStoreDiscountedPrice(price: number): number {
  return Number(price || 0);
}

export function getStoreFeatureIcon(): null {
  return null;
}

export function buildStoreShareUrl(): string {
  try {
    return `${window.location.origin}/?page=store`;
  } catch {
    return '/?page=store';
  }
}

export function buildProductShareUrl(productId: string): string {
  try {
    return `${window.location.origin}/?page=store&product=${encodeURIComponent(productId)}`;
  } catch {
    return `/?page=store&product=${encodeURIComponent(productId)}`;
  }
}

export function getStoreCart(): any[] {
  try {
    const raw = window.localStorage.getItem('faseeh_store_cart_v1');
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveStoreCart(items: any[]): void {
  try {
    window.localStorage.setItem('faseeh_store_cart_v1', JSON.stringify(items));
  } catch {
    // ignore storage errors
  }
}

export function submitStoreOrderToSheets(
  _url?: string,
  _payload?: any
): Promise<{ success: boolean; error?: string }> {
  return Promise.resolve({ success: false, error: 'Use createStoreOrderInSheets' });
}
