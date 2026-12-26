import type {
  PortalPublicData,
  ProgramRequestRecord,
  StoreBanner,
  StoreCartCustomSelection,
  StoreCartEntry,
  StoreCategory,
  StoreCityZone,
  StoreCoupon,
  StoreExpense,
  StoreFeatureCard,
  StoreOrder,
  StoreOrderContactChannelType,
  StoreOrderStatus,
  StorePaymentMethod,
  StoreProduct,
  StoreProductCustomOption,
  StoreProductVariantOption,
  StorePublicData,
  StoreSettings,
  StoreSubscriberDiscountConfig,
  StudentRegistrant,
} from '../bridge/types';
import {
  callStoreApiPost as callGoogleSheetsPost,
  DEFAULT_WEBHOOK_URL,
  normalizeDigits,
} from '../bridge/portalApi';
import {
  DEFAULT_STORE_DATA,
  DEFAULT_STORE_FEATURE_CARDS,
  DEFAULT_STORE_HERO_IMAGE,
  DEFAULT_STORE_SETTINGS,
  DEFAULT_SUBSCRIBER_DISCOUNT,
} from './storeSeed';
export { DEFAULT_STORE_SETTINGS };
import {
  getLocalProgramRequests,
  saveLocalProgramRequests,
} from './portalSheets';
import {
  getDirectAnimatedImageUrl,
  getDirectImageUrl,
  isLikelyAnimatedUrl,
} from './mediaUrl';
import type { SupportedLang } from '../bridge/translations';
import { getStoreUiText } from './storeI18n';

const STORAGE_KEY_STORE_DATA = 'faseeh_store_data_v1';
const STORAGE_KEY_STORE_CART = 'faseeh_store_cart_v1';
const STORAGE_KEY_STORE_FAVORITES = 'faseeh_store_favorites_v1';
const STORAGE_KEY_STORE_SAVED_ORDERS = 'faseeh_store_orders_v1';
const STORAGE_KEY_STORE_GUEST_PROFILE = 'faseeh_store_guest_profile_v1';
const STORAGE_KEY_SUBSCRIBER_ADDRESSES = 'faseeh_subscriber_addresses_v1';

export interface StoreGuestProfile {
  name: string;
  phone: string;
  city: string;
  address: string;
  selectedChannels: StoreOrderContactChannelType[];
  channelValues: Partial<Record<StoreOrderContactChannelType, string>>;
  updatedAt: string;
}

export interface StoreSavedAddressRecord {
  city: string;
  address: string;
  updatedAt: string;
}

// =========================================================================
// Feature Cards & Subscriber Discount Parsers
// =========================================================================

export function parseStoreFeatureCards(rawJson?: string): StoreFeatureCard[] {
  if (rawJson === undefined || rawJson === null || rawJson.trim() === '') {
    return DEFAULT_STORE_FEATURE_CARDS.map((c) => ({ ...c }));
  }
  try {
    const parsed = JSON.parse(rawJson);
    if (Array.isArray(parsed)) {
      return parsed.map((c, idx) => ({
        id: String(c?.id || `feat_${idx + 1}`),
        icon: c?.icon || 'sparkles',
        title: String(c?.title || '').trim(),
        title_th: c?.title_th ? String(c.title_th).trim() : '',
        title_en: c?.title_en ? String(c.title_en).trim() : '',
        description: String(c?.description || '').trim(),
        description_th: c?.description_th ? String(c.description_th).trim() : '',
        description_en: c?.description_en ? String(c.description_en).trim() : '',
        is_active: c?.is_active !== false,
      }));
    }
  } catch {}
  return DEFAULT_STORE_FEATURE_CARDS.map((c) => ({ ...c }));
}

export function parseProductIdList(raw: unknown): string[] {
  if (!raw) return [];
  if (Array.isArray(raw)) {
    return Array.from(new Set(raw.map((x) => String(x || '').trim()).filter(Boolean)));
  }
  const s = String(raw).trim();
  if (!s) return [];
  if (s.startsWith('[')) {
    try {
      const arr = JSON.parse(s);
      if (Array.isArray(arr)) {
        return Array.from(new Set(arr.map((x) => String(x || '').trim()).filter(Boolean)));
      }
    } catch {}
  }
  return Array.from(
    new Set(
      s
        .split(',')
        .map((x) => x.trim())
        .filter(Boolean)
    )
  );
}

export function resolveProductPreserveAnimation(product?: {
  image_url?: string;
  animate_image?: boolean;
}): boolean {
  if (!product) return false;
  return Boolean(product.animate_image) || isLikelyAnimatedUrl(product.image_url);
}

export interface DiscountEvalCartItem {
  product_id: string;
  line_total: number;
}

export function calculateStoreCartShipping(
  items: Array<{ line_total: number; free_shipping?: boolean }>,
  cityFee: number,
  effectiveFreeMin: number
): {
  deliveryFee: number;
  allFreeShipping: boolean;
  hasAnyFreeShippingItem: boolean;
  shippingEligibleSubtotal: number;
  remainingForFreeShipping: number;
} {
  if (!Array.isArray(items) || items.length === 0) {
    return {
      deliveryFee: 0,
      allFreeShipping: false,
      hasAnyFreeShippingItem: false,
      shippingEligibleSubtotal: 0,
      remainingForFreeShipping: 0,
    };
  }
  const hasAnyFreeShippingItem = items.some((x) => Boolean(x.free_shipping));
  const allFreeShipping = items.every((x) => Boolean(x.free_shipping));
  const shippingEligibleSubtotal = items.reduce(
    (sum, x) => (x.free_shipping ? sum : sum + Math.max(0, Number(x.line_total) || 0)),
    0
  );
  if (allFreeShipping || shippingEligibleSubtotal <= 0) {
    return {
      deliveryFee: 0,
      allFreeShipping: true,
      hasAnyFreeShippingItem,
      shippingEligibleSubtotal: 0,
      remainingForFreeShipping: 0,
    };
  }
  const cleanFreeMin = Math.max(0, Number(effectiveFreeMin) || 0);
  const cleanCityFee = Math.max(0, Number(cityFee) || 0);
  const reachedFreeMin = cleanFreeMin > 0 && shippingEligibleSubtotal >= cleanFreeMin;
  return {
    deliveryFee: reachedFreeMin ? 0 : cleanCityFee,
    allFreeShipping: false,
    hasAnyFreeShippingItem,
    shippingEligibleSubtotal,
    remainingForFreeShipping:
      cleanFreeMin > 0 && !reachedFreeMin ? cleanFreeMin - shippingEligibleSubtotal : 0,
  };
}

export function findStoreCityZone(
  cities: StoreCityZone[],
  rawCity?: string
): StoreCityZone | undefined {
  const key = String(rawCity || '').trim().toLowerCase();
  if (!key || !Array.isArray(cities) || cities.length === 0) return undefined;
  return cities.find((c) => {
    const candidates = [c.id, c.name, c.name_th, c.name_en]
      .map((v) => String(v || '').trim().toLowerCase())
      .filter(Boolean);
    return candidates.includes(key);
  });
}

export function parseSubscriberDiscount(rawJson?: string): StoreSubscriberDiscountConfig {
  if (!rawJson || !rawJson.trim()) {
    return { ...DEFAULT_SUBSCRIBER_DISCOUNT };
  }
  try {
    const p = JSON.parse(rawJson);
    if (p && typeof p === 'object') {
      return {
        enabled: Boolean(p.enabled),
        discount_type: p.discount_type === 'fixed' ? 'fixed' : 'percent',
        discount_value: Math.max(0, Number(p.discount_value) || 0),
        min_order: Math.max(0, Number(p.min_order) || 0),
        min_order_scope: p.min_order_scope === 'order_subtotal' ? 'order_subtotal' : 'eligible_items',
        product_ids: parseProductIdList(p.product_ids),
        free_shipping: Boolean(p.free_shipping),
        max_uses: Math.max(0, Number(p.max_uses) || 0),
        used_count: Math.max(0, Number(p.used_count) || 0),
        expires_at: String(p.expires_at || ''),
      };
    }
  } catch {}
  return { ...DEFAULT_SUBSCRIBER_DISCOUNT };
}

export function countSubscriberDiscountOrders(
  orders: StoreOrder[],
  subscriberId: string
): number {
  const cleanId = normalizeDigits(String(subscriberId || '').trim()).replace(/[^0-9A-Za-z_-]/g, '');
  if (!cleanId || !Array.isArray(orders)) return 0;
  return orders.filter((o) => {
    if (!o || o.status === 'cancelled') return false;
    const orderSubId = normalizeDigits(String(o.subscriber_id || '').trim()).replace(/[^0-9A-Za-z_-]/g, '');
    return orderSubId === cleanId && Number(o.subscriber_discount || 0) > 0;
  }).length;
}

export function evaluateSubscriberDiscount(
  config: StoreSubscriberDiscountConfig,
  subtotal: number,
  currency: string,
  isVerifiedSubscriber: boolean,
  subscriberUsedCount = 0,
  cartItems?: DiscountEvalCartItem[],
  lang: SupportedLang = 'ar',
  settings?: StoreSettings
): { valid: boolean; discount: number; freeShipping: boolean; eligibleSubtotal: number; message: string } {
  const t = (key: string) => getStoreUiText(settings, key, lang);

  if (!isVerifiedSubscriber) {
    return {
      valid: false,
      discount: 0,
      freeShipping: false,
      eligibleSubtotal: 0,
      message: t('subscriber_enter_id_err'),
    };
  }
  if (!config.enabled) {
    return {
      valid: false,
      discount: 0,
      freeShipping: false,
      eligibleSubtotal: 0,
      message: t('subscriber_discount_disabled_msg'),
    };
  }
  if (config.expires_at) {
    const expTime = parseEndDateMs(config.expires_at);
    if (expTime !== null && Date.now() > expTime) {
      return {
        valid: false,
        discount: 0,
        freeShipping: false,
        eligibleSubtotal: 0,
        message: t('subscriber_discount_expired_err'),
      };
    }
  }
  if (config.max_uses > 0 && subscriberUsedCount >= config.max_uses) {
    return {
      valid: false,
      discount: 0,
      freeShipping: false,
      eligibleSubtotal: 0,
      message: `${t('subscriber_max_uses_err')} (${config.max_uses}).`,
    };
  }

  const targetIds = Array.isArray(config.product_ids) ? config.product_ids.filter(Boolean) : [];
  let eligibleSubtotal = subtotal;
  if (targetIds.length > 0 && Array.isArray(cartItems)) {
    const allowedSet = new Set(targetIds);
    eligibleSubtotal = cartItems.reduce(
      (sum, item) => (allowedSet.has(item.product_id) ? sum + Math.max(0, Number(item.line_total) || 0) : sum),
      0
    );
    if (eligibleSubtotal <= 0) {
      return {
        valid: false,
        discount: 0,
        freeShipping: false,
        eligibleSubtotal: 0,
        message: t('discount_not_applicable_products_err'),
      };
    }
  }

  if (config.min_order > 0) {
    const minBase =
      config.min_order_scope === 'order_subtotal' ? subtotal : eligibleSubtotal;
    if (minBase < config.min_order) {
      return {
        valid: false,
        discount: 0,
        freeShipping: false,
        eligibleSubtotal,
        message: `${t('subscriber_min_order_err')} ${config.min_order} ${currency}.`,
      };
    }
  }

  const rawDiscount =
    config.discount_type === 'percent'
      ? Math.round((eligibleSubtotal * config.discount_value) / 100)
      : config.discount_value;
  const discount = Math.min(eligibleSubtotal, Math.max(0, rawDiscount));
  const freeShipping = Boolean(config.free_shipping);
  const msg =
    discount > 0 && freeShipping
      ? `${t('subscriber_discount_applied_msg')} (${discount} ${currency} + ${t('free_shipping_included_badge')}).`
      : freeShipping
      ? `${t('subscriber_free_shipping_applied_msg')}.`
      : `${t('subscriber_discount_applied_msg')} (${discount} ${currency}).`;

  return {
    valid: true,
    discount,
    freeShipping,
    eligibleSubtotal,
    message: msg,
  };
}

// =========================================================================
// Timed Promotional Pricing & Variant Helpers
// =========================================================================

function parseScheduleTimestampMs(raw?: string, isEndBoundary = false): number | null {
  const s = String(raw || '').trim();
  if (!s) return null;
  const localMatch = s.match(
    /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T\s](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/
  );
  if (localMatch) {
    const yr = Number(localMatch[1]);
    const mo = Number(localMatch[2]) - 1;
    const da = Number(localMatch[3]);
    const hasTime = localMatch[4] !== undefined && localMatch[5] !== undefined;
    const hr = hasTime ? Number(localMatch[4]) : isEndBoundary ? 23 : 0;
    const min = hasTime ? Number(localMatch[5]) : isEndBoundary ? 59 : 0;
    const sec =
      localMatch[6] !== undefined ? Number(localMatch[6]) : hasTime ? 0 : isEndBoundary ? 59 : 0;
    const ms = hasTime ? 0 : isEndBoundary ? 999 : 0;
    const dt = new Date(yr, mo, da, hr, min, sec, ms);
    return Number.isNaN(dt.getTime()) ? null : dt.getTime();
  }
  const parsed = new Date(s).getTime();
  return Number.isNaN(parsed) ? null : parsed;
}

export function normalizeDatetimeLocalValue(raw?: string): string {
  const s = String(raw || '').trim();
  if (!s) return '';
  const localMatch = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T\s](\d{1,2}):(\d{2}))?/);
  if (localMatch && !/[Z+-]\d*:?\d*$/i.test(s)) {
    const yr = localMatch[1];
    const mo = localMatch[2].padStart(2, '0');
    const da = localMatch[3].padStart(2, '0');
    const hr = (localMatch[4] || '00').padStart(2, '0');
    const min = (localMatch[5] || '00').padStart(2, '0');
    return `${yr}-${mo}-${da}T${hr}:${min}`;
  }
  const dt = new Date(s);
  if (Number.isNaN(dt.getTime())) return '';
  const yr = dt.getFullYear();
  const mo = String(dt.getMonth() + 1).padStart(2, '0');
  const da = String(dt.getDate()).padStart(2, '0');
  const hr = String(dt.getHours()).padStart(2, '0');
  const min = String(dt.getMinutes()).padStart(2, '0');
  return `${yr}-${mo}-${da}T${hr}:${min}`;
}

function parseStartDateMs(raw?: string): number | null {
  return parseScheduleTimestampMs(raw, false);
}

function parseEndDateMs(raw?: string): number | null {
  return parseScheduleTimestampMs(raw, true);
}

export interface EffectiveProductPricing {
  isPromoActive: boolean;
  effectiveBasePrice: number;
  regularBasePrice: number;
  crossedOutPrice: number | null;
  discountPercent: number;
  startsAtMs: number | null;
  endsAtMs: number | null;
  showCountdown: boolean;
}

export function resolveEffectiveProductPricing(
  product: Pick<
    StoreProduct,
    | 'price'
    | 'compare_at_price'
    | 'promo_enabled'
    | 'promo_price'
    | 'promo_starts_at'
    | 'promo_ends_at'
    | 'promo_show_countdown'
  >,
  nowMs = Date.now()
): EffectiveProductPricing {
  const regularBasePrice = Math.max(0, Number(product.price) || 0);
  const startsAtMs = parseStartDateMs(product.promo_starts_at);
  const endsAtMs = parseEndDateMs(product.promo_ends_at);
  const showCountdown = product.promo_show_countdown !== false;

  const promoPriceRaw =
    product.promo_price !== null && product.promo_price !== undefined
      ? Number(product.promo_price)
      : NaN;

  const withinStart = startsAtMs === null || nowMs >= startsAtMs;
  const withinEnd = endsAtMs === null || nowMs <= endsAtMs;
  const validPromoAmount =
    !Number.isNaN(promoPriceRaw) && promoPriceRaw >= 0 && promoPriceRaw < regularBasePrice;

  const isPromoActive = Boolean(product.promo_enabled) && validPromoAmount && withinStart && withinEnd;

  if (isPromoActive) {
    const discountPercent =
      regularBasePrice > 0
        ? Math.max(1, Math.round(((regularBasePrice - promoPriceRaw) / regularBasePrice) * 100))
        : 0;
    return {
      isPromoActive: true,
      effectiveBasePrice: promoPriceRaw,
      regularBasePrice,
      crossedOutPrice: regularBasePrice,
      discountPercent,
      startsAtMs,
      endsAtMs,
      showCountdown,
    };
  }

  const comparePrice =
    product.compare_at_price && product.compare_at_price > regularBasePrice
      ? product.compare_at_price
      : null;

  return {
    isPromoActive: false,
    effectiveBasePrice: regularBasePrice,
    regularBasePrice,
    crossedOutPrice: comparePrice,
    discountPercent: 0,
    startsAtMs,
    endsAtMs,
    showCountdown,
  };
}

export function formatCountdownParts(endsAtMs: number | null, nowMs = Date.now()): {
  active: boolean;
  days: number;
  hours: string;
  minutes: string;
  seconds: string;
} {
  if (endsAtMs === null || endsAtMs <= nowMs) {
    return { active: false, days: 0, hours: '00', minutes: '00', seconds: '00' };
  }
  const diffSec = Math.max(0, Math.floor((endsAtMs - nowMs) / 1000));
  const days = Math.floor(diffSec / 86400);
  const hrs = Math.floor((diffSec % 86400) / 3600);
  const mins = Math.floor((diffSec % 3600) / 60);
  const secs = diffSec % 60;
  return {
    active: diffSec > 0,
    days,
    hours: String(hrs).padStart(2, '0'),
    minutes: String(mins).padStart(2, '0'),
    seconds: String(secs).padStart(2, '0'),
  };
}

export function parseProductVariants(raw: unknown): StoreProductVariantOption[] {
  if (!raw) return [];
  let list: unknown[] = [];

  if (Array.isArray(raw)) {
    list = raw;
  } else if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return [];
    if (trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) list = parsed;
      } catch {
        list = trimmed.split(',').map((s) => s.trim()).filter(Boolean);
      }
    } else {
      list = trimmed.split(',').map((s) => s.trim()).filter(Boolean);
    }
  }

  const out: StoreProductVariantOption[] = [];
  const seen = new Set<string>();

  for (const item of list) {
    let label = '';
    let label_th: string | undefined;
    let label_en: string | undefined;
    let image_url: string | undefined;
    let price: number | null = null;
    let stock: number | null = null;

    if (typeof item === 'string') {
      const pipeIdx = item.indexOf('|');
      if (pipeIdx > -1) {
        label = item.slice(0, pipeIdx).trim();
        const pNum = Number(item.slice(pipeIdx + 1).trim());
        price = !Number.isNaN(pNum) && pNum >= 0 ? pNum : null;
      } else {
        label = item.trim();
      }
    } else if (item && typeof item === 'object') {
      const obj = item as {
        label?: unknown;
        label_th?: unknown;
        label_en?: unknown;
        price?: unknown;
        stock?: unknown;
        image_url?: unknown;
      };
      label = String(obj.label || '').trim();
      if (obj.label_th) label_th = String(obj.label_th).trim();
      if (obj.label_en) label_en = String(obj.label_en).trim();
      if (obj.image_url) image_url = String(obj.image_url).trim();
      if (obj.price !== null && obj.price !== undefined && obj.price !== '') {
        const pNum = Number(obj.price);
        if (!Number.isNaN(pNum) && pNum >= 0) price = pNum;
      }
      if (obj.stock !== null && obj.stock !== undefined && obj.stock !== '') {
        const sNum = Number(obj.stock);
        if (!Number.isNaN(sNum) && sNum >= 0) stock = Math.floor(sNum);
      }
    }

    if (label && !seen.has(label)) {
      seen.add(label);
      const entry: StoreProductVariantOption = { label, price };
      if (stock !== null) entry.stock = stock;
      if (label_th) entry.label_th = label_th;
      if (label_en) entry.label_en = label_en;
      if (image_url) entry.image_url = image_url;
      out.push(entry);
    }
  }

  return out;
}

export function parseProductCustomOptions(
  product?: Partial<
    Pick<
      StoreProduct,
      | 'custom_options'
      | 'custom_text_enabled'
      | 'custom_text_label'
      | 'custom_text_label_th'
      | 'custom_text_label_en'
      | 'custom_text_required'
      | 'custom_text_max_length'
      | 'custom_text_fee'
    >
  > | null
): StoreProductCustomOption[] {
  if (!product) return [];
  let rawList: unknown[] = [];
  if (Array.isArray(product.custom_options)) {
    rawList = product.custom_options;
  } else if (typeof (product as { custom_options?: unknown }).custom_options === 'string') {
    const str = String((product as { custom_options?: unknown }).custom_options || '').trim();
    if (str.startsWith('[')) {
      try {
        const parsed = JSON.parse(str);
        if (Array.isArray(parsed)) rawList = parsed;
      } catch {}
    }
  }

  const out: StoreProductCustomOption[] = [];
  rawList.forEach((rawItem, idx) => {
    if (!rawItem || typeof rawItem !== 'object') return;
    const obj = rawItem as Record<string, unknown>;
    const label = String(obj.label || '').trim();
    if (!label) return;
    out.push({
      id: String(obj.id || `cust_${idx + 1}`).trim(),
      label,
      ...(obj.label_th ? { label_th: String(obj.label_th).trim() } : {}),
      ...(obj.label_en ? { label_en: String(obj.label_en).trim() } : {}),
      fee: Math.max(0, Number(obj.fee) || 0),
      ...(obj.note ? { note: String(obj.note).trim() } : {}),
      ...(obj.note_th ? { note_th: String(obj.note_th).trim() } : {}),
      ...(obj.note_en ? { note_en: String(obj.note_en).trim() } : {}),
      requires_input: obj.requires_input !== undefined ? Boolean(obj.requires_input) : Boolean(obj.note || obj.required),
      required: Boolean(obj.required),
      max_length: Math.max(10, Math.floor(Number(obj.max_length) || 80)),
    });
  });

  if (out.length > 0) return out;

  if (product.custom_text_enabled) {
    return [
      {
        id: 'legacy_custom_text',
        label: String(product.custom_text_label || '').trim() || 'كتابة الاسم أو العبارة المطلوبة',
        ...(product.custom_text_label_th ? { label_th: String(product.custom_text_label_th).trim() } : {}),
        ...(product.custom_text_label_en ? { label_en: String(product.custom_text_label_en).trim() } : {}),
        fee: Math.max(0, Number(product.custom_text_fee) || 0),
        note: '',
        requires_input: true,
        required: Boolean(product.custom_text_required),
        max_length: Math.max(10, Math.floor(Number(product.custom_text_max_length) || 60)),
      },
    ];
  }

  return [];
}

export function hasVariantLevelStock(
  product?: Pick<StoreProduct, 'variants'> | null
): boolean {
  if (!product || !Array.isArray(product.variants) || product.variants.length === 0) return false;
  return product.variants.some((v) => v.stock !== null && v.stock !== undefined && !Number.isNaN(Number(v.stock)));
}

export function computeProductTotalStock(
  product?: Pick<StoreProduct, 'stock' | 'variants'> | null
): number {
  if (!product) return 0;
  if (hasVariantLevelStock(product)) {
    return product.variants.reduce(
      (sum, v) =>
        sum + (v.stock !== null && v.stock !== undefined && !Number.isNaN(Number(v.stock))
          ? Math.max(0, Math.floor(Number(v.stock)))
          : 0),
      0
    );
  }
  return Math.max(0, Math.floor(Number(product.stock) || 0));
}

export function resolveVariantAvailableStock(
  product: Pick<StoreProduct, 'stock' | 'variants'>,
  variantLabel?: string
): number {
  const vars = Array.isArray(product.variants) ? product.variants : [];
  if (variantLabel && vars.length > 0) {
    const matched = vars.find((v) => v.label.trim() === variantLabel.trim());
    if (matched && matched.stock !== null && matched.stock !== undefined && !Number.isNaN(Number(matched.stock))) {
      return Math.max(0, Math.floor(Number(matched.stock)));
    }
  }
  return computeProductTotalStock(product);
}

export function formatCustomSelectionsSummary(
  selections: StoreCartCustomSelection[],
  currency = ''
): { text: string; totalFee: number; signature: string } {
  const valid = (selections || []).filter((s) => s && s.label.trim());
  if (valid.length === 0) {
    return { text: '', totalFee: 0, signature: '' };
  }
  const totalFee = valid.reduce((sum, s) => sum + Math.max(0, Number(s.fee) || 0), 0);
  const parts = valid.map((s) => {
    const input = String(s.input_text || '').trim();
    const fee = Math.max(0, Number(s.fee) || 0);
    const feeTag = fee > 0 ? ` (+${fee}${currency ? ` ${currency}` : ''})` : '';
    return input ? `${s.label.trim()}: ${input}${feeTag}` : `${s.label.trim()}${feeTag}`;
  });
  const signature = valid
    .map((s) => `${s.id}:${Math.max(0, Number(s.fee) || 0)}:${String(s.input_text || '').trim()}`)
    .join('|');
  return {
    text: parts.join(' · '),
    totalFee,
    signature,
  };
}

export function resolveVariantUnitPrice(
  product: Pick<
    StoreProduct,
    | 'price'
    | 'compare_at_price'
    | 'variants'
    | 'promo_enabled'
    | 'promo_price'
    | 'promo_starts_at'
    | 'promo_ends_at'
    | 'promo_show_countdown'
  >,
  variantLabel: string,
  nowMs = Date.now()
): number {
  const pricing = resolveEffectiveProductPricing(product, nowMs);
  const ratio =
    pricing.isPromoActive && pricing.regularBasePrice > 0
      ? pricing.effectiveBasePrice / pricing.regularBasePrice
      : 1;

  if (!variantLabel || !Array.isArray(product.variants)) {
    return pricing.effectiveBasePrice;
  }
  const matched = product.variants.find((v) => v.label.trim() === variantLabel.trim());
  if (matched && matched.price !== null && matched.price !== undefined && !Number.isNaN(Number(matched.price))) {
    const rawVarPrice = Math.max(0, Number(matched.price));
    return pricing.isPromoActive ? Math.max(0, Math.round(rawVarPrice * ratio)) : rawVarPrice;
  }
  return pricing.effectiveBasePrice;
}

export function getProductPriceSummary(
  product: Pick<
    StoreProduct,
    | 'price'
    | 'compare_at_price'
    | 'variants'
    | 'promo_enabled'
    | 'promo_price'
    | 'promo_starts_at'
    | 'promo_ends_at'
    | 'promo_show_countdown'
  >,
  nowMs = Date.now()
): {
  defaultPrice: number;
  minPrice: number;
  maxPrice: number;
  hasRange: boolean;
  pricing: EffectiveProductPricing;
} {
  const pricing = resolveEffectiveProductPricing(product, nowMs);
  if (!Array.isArray(product.variants) || product.variants.length === 0) {
    return {
      defaultPrice: pricing.effectiveBasePrice,
      minPrice: pricing.effectiveBasePrice,
      maxPrice: pricing.effectiveBasePrice,
      hasRange: false,
      pricing,
    };
  }
  const prices = product.variants.map((v) => resolveVariantUnitPrice(product, v.label, nowMs));
  const minPrice = Math.min(...prices);
  const maxPrice = Math.max(...prices);
  return {
    defaultPrice: prices[0] ?? pricing.effectiveBasePrice,
    minPrice,
    maxPrice,
    hasRange: minPrice !== maxPrice,
    pricing,
  };
}

export function resolveCustomFeeForItem(
  product: Pick<StoreProduct, 'custom_text_enabled' | 'custom_text_fee'>,
  customText?: string,
  customFeeOverride?: number
): number {
  if (
    customFeeOverride !== undefined &&
    customFeeOverride !== null &&
    !Number.isNaN(Number(customFeeOverride))
  ) {
    return Math.max(0, Number(customFeeOverride));
  }
  if (!product.custom_text_enabled || !String(customText || '').trim()) return 0;
  return Math.max(0, Number(product.custom_text_fee) || 0);
}

export function resolveCartEntryUnitPrice(
  product: Pick<
    StoreProduct,
    | 'price'
    | 'compare_at_price'
    | 'variants'
    | 'promo_enabled'
    | 'promo_price'
    | 'promo_starts_at'
    | 'promo_ends_at'
    | 'promo_show_countdown'
    | 'custom_text_enabled'
    | 'custom_text_fee'
  >,
  variantLabel: string,
  customText?: string,
  nowMs = Date.now(),
  customFeeOverride?: number
): number {
  return (
    resolveVariantUnitPrice(product, variantLabel, nowMs) +
    resolveCustomFeeForItem(product, customText, customFeeOverride)
  );
}

export function resolveStoreImageUrl(raw?: string, preserveAnimation = false): string {
  const s = (raw || '').trim();
  if (!s) return DEFAULT_STORE_HERO_IMAGE;
  if (preserveAnimation) {
    return getDirectAnimatedImageUrl(s) || DEFAULT_STORE_HERO_IMAGE;
  }
  return getDirectImageUrl(s) || DEFAULT_STORE_HERO_IMAGE;
}

export function isBannerCurrentlyActive(banner: StoreBanner, nowMs = Date.now()): boolean {
  if (banner.is_active === false) return false;
  const startsMs = parseStartDateMs(banner.starts_at);
  const endsMs = parseEndDateMs(banner.ends_at);
  if (startsMs !== null && nowMs < startsMs) return false;
  if (endsMs !== null && nowMs > endsMs) return false;
  return true;
}

export function resolveDisplayedStoreBanners(
  banners: StoreBanner[],
  nowMs = Date.now()
): StoreBanner[] {
  const sorted = [...(banners || [])].sort(
    (a, b) => (Number(a.sort_order) || 999) - (Number(b.sort_order) || 999)
  );
  const hasExplicitPrimary = sorted.some((b) => Boolean(b.is_primary));
  if (!hasExplicitPrimary) {
    return sorted.filter((b) => isBannerCurrentlyActive(b, nowMs));
  }

  const scheduledActive = sorted.filter(
    (b) =>
      !b.is_primary &&
      Boolean((b.starts_at || '').trim() || (b.ends_at || '').trim()) &&
      isBannerCurrentlyActive(b, nowMs)
  );
  const alwaysSecondary = sorted.filter(
    (b) =>
      !b.is_primary &&
      !(b.starts_at || '').trim() &&
      !(b.ends_at || '').trim() &&
      isBannerCurrentlyActive(b, nowMs)
  );

  if (scheduledActive.length > 0) {
    return [...scheduledActive, ...alwaysSecondary];
  }

  const activePrimaries = sorted.filter(
    (b) => Boolean(b.is_primary) && isBannerCurrentlyActive(b, nowMs)
  );
  return [...activePrimaries, ...alwaysSecondary];
}

export function getBannerSlideUrls(banner?: StoreBanner | null): string[] {
  if (!banner) return [DEFAULT_STORE_HERO_IMAGE];
  const list = [
    ...(Array.isArray(banner.slides) ? banner.slides : []),
    banner.image_url || '',
  ]
    .map((u) => String(u || '').trim())
    .filter(Boolean);
  const deduped = Array.from(new Set(list));
  return deduped.length > 0 ? deduped : [DEFAULT_STORE_HERO_IMAGE];
}

export function buildStoreProductShareUrl(productId: string): string {
  if (typeof window === 'undefined') return `?product=${encodeURIComponent(productId)}#store`;
  const url = new URL(window.location.href);
  url.search = '';
  url.searchParams.set('product', productId);
  url.hash = '#store';
  return url.toString();
}

export function buildLineContactUrl(rawLine?: string): string {
  const s = String(rawLine || '').trim();
  if (!s) return '';
  if (/^https?:\/\//i.test(s)) return s;
  const cleaned = s.replace(/^line\s*:\s*/i, '').trim();
  if (cleaned.startsWith('@')) {
    return `https://line.me/R/ti/p/${encodeURIComponent(cleaned)}`;
  }
  return `https://line.me/ti/p/~${encodeURIComponent(cleaned)}`;
}

// =========================================================================
// Data Normalization & Local Persistence
// =========================================================================

export function normalizeStoreData(raw?: Partial<StorePublicData> | null): StorePublicData {
  const s = (raw?.settings || {}) as Partial<StoreSettings>;
  const settings: StoreSettings = {
    ...DEFAULT_STORE_SETTINGS,
    ...s,
    store_logo_url: s.store_logo_url ? String(s.store_logo_url).trim() : '',
    default_delivery_fee: Math.max(0, Number(s.default_delivery_fee ?? DEFAULT_STORE_SETTINGS.default_delivery_fee) || 0),
    free_shipping_min: Math.max(0, Number(s.free_shipping_min ?? DEFAULT_STORE_SETTINGS.free_shipping_min) || 0),
    cod_enabled: s.cod_enabled !== undefined ? Boolean(s.cod_enabled) : false,
    bank_transfer_enabled: s.bank_transfer_enabled !== undefined ? Boolean(s.bank_transfer_enabled) : false,
    notify_telegram_on_order:
      s.notify_telegram_on_order !== undefined ? Boolean(s.notify_telegram_on_order) : true,
    show_in_public_portal:
      s.show_in_public_portal !== undefined ? Boolean(s.show_in_public_portal) : true,
    feature_cards_json:
      s.feature_cards_json !== undefined ? String(s.feature_cards_json) : DEFAULT_STORE_SETTINGS.feature_cards_json,
    subscriber_discount_json:
      s.subscriber_discount_json !== undefined
        ? String(s.subscriber_discount_json)
        : DEFAULT_STORE_SETTINGS.subscriber_discount_json,
  };

  const categories: StoreCategory[] = (
    Array.isArray(raw?.categories) && raw.categories.length > 0
      ? raw.categories
      : DEFAULT_STORE_DATA.categories
  ).map((c, idx) => ({
    id: String(c.id || `cat_${idx + 1}`),
    name: String(c.name || '').trim() || 'قسم',
    name_th: c.name_th ? String(c.name_th).trim() : '',
    name_en: c.name_en ? String(c.name_en).trim() : '',
    slug: String(c.slug || `cat-${idx + 1}`).trim(),
    image_url: String(c.image_url || '').trim(),
    sort_order: Number(c.sort_order) || idx + 1,
    is_active: c.is_active !== false,
  }));

  const products: StoreProduct[] = (
    Array.isArray(raw?.products) && raw.products.length > 0
      ? raw.products
      : DEFAULT_STORE_DATA.products
  ).map((p, idx) => {
    const normalizedVariants = parseProductVariants(p.variants);
    const normalizedCustomOpts = parseProductCustomOptions(p);
    const baseProd = {
      id: String(p.id || `prod_${idx + 1}`),
      category_id: String(p.category_id || categories[0]?.id || 'cat_qalam'),
      name: String(p.name || '').trim() || 'منتج',
      name_th: p.name_th ? String(p.name_th).trim() : '',
      name_en: p.name_en ? String(p.name_en).trim() : '',
      sku: String(p.sku || `SKU-${idx + 1}`).trim(),
      description: String(p.description || ''),
      description_th: p.description_th ? String(p.description_th).trim() : '',
      description_en: p.description_en ? String(p.description_en).trim() : '',
      price: Math.max(0, Number(p.price) || 0),
      cost_price:
        p.cost_price !== null && p.cost_price !== undefined && String(p.cost_price) !== ''
          ? Math.max(0, Number(p.cost_price) || 0)
          : null,
      compare_at_price:
        p.compare_at_price !== null && p.compare_at_price !== undefined && Number(p.compare_at_price) > 0
          ? Number(p.compare_at_price)
          : null,
      stock: Math.max(0, Number(p.stock ?? 0) || 0),
      image_url: String(p.image_url || '').trim(),
      gallery_urls: Array.isArray(p.gallery_urls) ? p.gallery_urls.map((u) => String(u || '').trim()).filter(Boolean) : [],
      video_url: String(p.video_url || '').trim(),
      variants: normalizedVariants,
      custom_text_enabled: Boolean(p.custom_text_enabled || normalizedCustomOpts.length > 0),
      custom_text_label: String(p.custom_text_label || ''),
      custom_text_label_th: String(p.custom_text_label_th || ''),
      custom_text_label_en: String(p.custom_text_label_en || ''),
      custom_text_required: Boolean(p.custom_text_required),
      custom_text_max_length: Math.max(10, Number(p.custom_text_max_length) || 60),
      custom_text_fee: Math.max(0, Number(p.custom_text_fee) || 0),
      custom_options: normalizedCustomOpts,
      sort_order: Number(p.sort_order) || idx + 1,
      promo_enabled: Boolean(p.promo_enabled),
      promo_price:
        p.promo_price !== null && p.promo_price !== undefined && String(p.promo_price) !== ''
          ? Math.max(0, Number(p.promo_price))
          : null,
      promo_starts_at: String(p.promo_starts_at || ''),
      promo_ends_at: String(p.promo_ends_at || ''),
      promo_show_countdown: p.promo_show_countdown !== undefined ? Boolean(p.promo_show_countdown) : true,
      promo_label: String(p.promo_label || ''),
      promo_label_th: String(p.promo_label_th || ''),
      promo_label_en: String(p.promo_label_en || ''),
      is_featured: Boolean(p.is_featured),
      show_on_home: p.show_on_home !== undefined ? Boolean(p.show_on_home) : idx < 3,
      free_shipping: Boolean(p.free_shipping),
      animate_image: Boolean(p.animate_image),
      is_active: p.is_active !== false,
      created_at: String(p.created_at || new Date().toISOString()),
    };
    return {
      ...baseProd,
      stock: computeProductTotalStock(baseProd),
    };
  });

  const banners: StoreBanner[] = (
    Array.isArray(raw?.banners) && raw.banners.length > 0
      ? raw.banners
      : DEFAULT_STORE_DATA.banners
  ).map((b, idx) => {
    const rawSlides = Array.isArray(b.slides) ? b.slides.map((u) => String(u || '').trim()).filter(Boolean) : [];
    const fallbackSlide = String(b.image_url || '').trim();
    const slides = rawSlides.length > 0 ? rawSlides : (fallbackSlide ? [fallbackSlide] : []);
    return {
      id: String(b.id || `ban_${idx + 1}`),
      title: String(b.title || ''),
      title_th: b.title_th ? String(b.title_th).trim() : '',
      title_en: b.title_en ? String(b.title_en).trim() : '',
      subtitle: String(b.subtitle || ''),
      subtitle_th: b.subtitle_th ? String(b.subtitle_th).trim() : '',
      subtitle_en: b.subtitle_en ? String(b.subtitle_en).trim() : '',
      image_url: fallbackSlide || slides[0] || '',
      slides,
      animate_slides: Boolean(b.animate_slides),
      starts_at: String(b.starts_at || ''),
      ends_at: String(b.ends_at || ''),
      primary_btn_label: b.primary_btn_label ? String(b.primary_btn_label).trim() : '',
      primary_btn_label_th: b.primary_btn_label_th ? String(b.primary_btn_label_th).trim() : '',
      primary_btn_label_en: b.primary_btn_label_en ? String(b.primary_btn_label_en).trim() : '',
      secondary_btn_label: b.secondary_btn_label ? String(b.secondary_btn_label).trim() : '',
      secondary_btn_label_th: b.secondary_btn_label_th ? String(b.secondary_btn_label_th).trim() : '',
      secondary_btn_label_en: b.secondary_btn_label_en ? String(b.secondary_btn_label_en).trim() : '',
      link_url: String(b.link_url || '#catalog'),
      sort_order: Number(b.sort_order) || idx + 1,
      is_primary: Boolean(b.is_primary),
      is_active: b.is_active !== false,
    };
  });

  const cities: StoreCityZone[] = (
    Array.isArray(raw?.cities) && raw.cities.length > 0
      ? raw.cities
      : DEFAULT_STORE_DATA.cities
  ).map((c, idx) => ({
    id: String(c.id || `city_${idx + 1}`),
    name: String(c.name || '').trim() || 'المدينة',
    name_th: c.name_th ? String(c.name_th).trim() : '',
    name_en: c.name_en ? String(c.name_en).trim() : '',
    delivery_fee: Math.max(0, Number(c.delivery_fee) || 0),
    estimated_days: String(c.estimated_days || '2 - 4 أيام'),
    estimated_days_th: c.estimated_days_th ? String(c.estimated_days_th).trim() : '',
    estimated_days_en: c.estimated_days_en ? String(c.estimated_days_en).trim() : '',
    free_shipping_min: Math.max(0, Number(c.free_shipping_min) || 0),
    is_active: c.is_active !== false,
  }));

  const coupons: StoreCoupon[] = (
    Array.isArray(raw?.coupons) && raw.coupons.length > 0
      ? raw.coupons
      : DEFAULT_STORE_DATA.coupons
  ).map((c, idx) => ({
    id: String(c.id || `coup_${idx + 1}`),
    code: String(c.code || '').trim().toUpperCase(),
    discount_type: c.discount_type === 'fixed' ? 'fixed' : 'percent',
    discount_value: Math.max(0, Number(c.discount_value) || 0),
    min_order: Math.max(0, Number(c.min_order) || 0),
    min_order_scope: c.min_order_scope === 'order_subtotal' ? 'order_subtotal' : 'eligible_items',
    product_ids: parseProductIdList(c.product_ids),
    free_shipping: Boolean(c.free_shipping),
    max_uses: Math.max(0, Number(c.max_uses) || 0),
    used_count: Math.max(0, Number(c.used_count) || 0),
    expires_at: String(c.expires_at || ''),
    is_active: c.is_active !== false,
  }));

  const orders: StoreOrder[] = (Array.isArray(raw?.orders) ? raw.orders : []).map((o) => ({
    ...o,
    is_hidden: Boolean(o.is_hidden),
    subscriber_id: o.subscriber_id ? String(o.subscriber_id).trim() : '',
    subscriber_discount: Number(o.subscriber_discount) || 0,
    admin_discount: Math.max(0, Number(o.admin_discount) || 0),
    admin_discount_reason: o.admin_discount_reason ? String(o.admin_discount_reason).trim() : '',
    order_source: o.order_source === 'pos' ? 'pos' : 'online',
    cashier_name: o.cashier_name ? String(o.cashier_name).trim() : '',
    amount_paid: o.amount_paid !== undefined && o.amount_paid !== null ? Number(o.amount_paid) : undefined,
    change_given: o.change_given !== undefined && o.change_given !== null ? Number(o.change_given) : undefined,
    contact_channels: o.contact_channels && typeof o.contact_channels === 'object' ? o.contact_channels : {},
  }));

  const expenses: StoreExpense[] = (Array.isArray(raw?.expenses) ? raw.expenses : []).map((e, idx) => ({
    id: String(e.id || `exp_${idx + 1}`).trim(),
    date: String(e.date || '').trim() || new Date().toISOString().slice(0, 10),
    category: String(e.category || 'مصروفات تشغيلية').trim(),
    description: String(e.description || '').trim(),
    amount: Math.max(0, Number(e.amount) || 0),
    recorded_by: e.recorded_by ? String(e.recorded_by).trim() : '',
    created_at: String(e.created_at || new Date().toISOString()),
  }));

  return { settings, categories, products, banners, cities, coupons, orders, expenses };
}

export function getLocalStoreData(): StorePublicData {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_STORE_DATA);
    if (raw) return normalizeStoreData(JSON.parse(raw));
  } catch {}
  return normalizeStoreData(DEFAULT_STORE_DATA);
}

export function saveLocalStoreData(data: StorePublicData): void {
  try {
    localStorage.setItem(STORAGE_KEY_STORE_DATA, JSON.stringify(normalizeStoreData(data)));
  } catch {}
}

export function getLocalStoreCart(): StoreCartEntry[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_STORE_CART);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {}
  return [];
}

export function saveLocalStoreCart(items: StoreCartEntry[]): void {
  try {
    localStorage.setItem(STORAGE_KEY_STORE_CART, JSON.stringify(items));
  } catch {}
}

export function getLocalStoreFavorites(): string[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_STORE_FAVORITES);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {}
  return [];
}

export function saveLocalStoreFavorites(ids: string[]): void {
  try {
    localStorage.setItem(STORAGE_KEY_STORE_FAVORITES, JSON.stringify(ids));
  } catch {}
}

export function getLocalSavedStoreOrders(): StoreOrder[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_STORE_SAVED_ORDERS);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {}
  return [];
}

export function saveLocalSavedStoreOrders(orders: StoreOrder[]): void {
  try {
    localStorage.setItem(STORAGE_KEY_STORE_SAVED_ORDERS, JSON.stringify(orders));
  } catch {}
}

export function getLocalStoreGuestProfile(): StoreGuestProfile | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_STORE_GUEST_PROFILE);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') return parsed as StoreGuestProfile;
    }
  } catch {}
  return null;
}

export function saveLocalStoreGuestProfile(profile: StoreGuestProfile): void {
  try {
    localStorage.setItem(STORAGE_KEY_STORE_GUEST_PROFILE, JSON.stringify(profile));
  } catch {}
}

export function clearLocalStoreGuestProfile(): void {
  try {
    localStorage.removeItem(STORAGE_KEY_STORE_GUEST_PROFILE);
  } catch {}
}

export function getLocalSubscriberAddress(studentId: string): StoreSavedAddressRecord | null {
  const cleanId = normalizeDigits(String(studentId || '')).trim();
  if (!cleanId) return null;
  try {
    const raw = localStorage.getItem(STORAGE_KEY_SUBSCRIBER_ADDRESSES);
    if (raw) {
      const map = JSON.parse(raw) as Record<string, StoreSavedAddressRecord>;
      if (map && map[cleanId] && (map[cleanId].city || map[cleanId].address)) {
        return map[cleanId];
      }
    }
  } catch {}
  return null;
}

export function saveLocalSubscriberAddress(studentId: string, city: string, address: string): void {
  const cleanId = normalizeDigits(String(studentId || '')).trim();
  if (!cleanId || (!city.trim() && !address.trim())) return;
  try {
    const raw = localStorage.getItem(STORAGE_KEY_SUBSCRIBER_ADDRESSES);
    const map: Record<string, StoreSavedAddressRecord> = raw ? JSON.parse(raw) : {};
    map[cleanId] = {
      city: city.trim(),
      address: address.trim(),
      updatedAt: new Date().toISOString(),
    };
    localStorage.setItem(STORAGE_KEY_SUBSCRIBER_ADDRESSES, JSON.stringify(map));
  } catch {}
}

// =========================================================================
// Coupon & Delivery Calculation Helper
// =========================================================================

export function evaluateStoreCoupon(
  coupons: StoreCoupon[],
  code: string,
  subtotal: number,
  currency: string,
  cartItems?: DiscountEvalCartItem[],
  lang: SupportedLang = 'ar',
  settings?: StoreSettings
): {
  valid: boolean;
  discount: number;
  freeShipping: boolean;
  eligibleSubtotal: number;
  normalizedCode: string;
  message: string;
} {
  const t = (key: string) => getStoreUiText(settings, key, lang);
  const cleanCode = code.trim().toUpperCase();
  if (!cleanCode) {
    return {
      valid: false,
      discount: 0,
      freeShipping: false,
      eligibleSubtotal: 0,
      normalizedCode: '',
      message: t('coupon_enter_code_err'),
    };
  }
  const coupon = coupons.find((c) => c.code.trim().toUpperCase() === cleanCode);
  if (!coupon || !coupon.is_active) {
    return {
      valid: false,
      discount: 0,
      freeShipping: false,
      eligibleSubtotal: 0,
      normalizedCode: cleanCode,
      message: t('coupon_invalid_err'),
    };
  }
  if (coupon.expires_at) {
    const expTime = parseEndDateMs(coupon.expires_at);
    if (expTime !== null && Date.now() > expTime) {
      return {
        valid: false,
        discount: 0,
        freeShipping: false,
        eligibleSubtotal: 0,
        normalizedCode: cleanCode,
        message: t('coupon_expired_err'),
      };
    }
  }
  if (coupon.max_uses > 0 && coupon.used_count >= coupon.max_uses) {
    return {
      valid: false,
      discount: 0,
      freeShipping: false,
      eligibleSubtotal: 0,
      normalizedCode: cleanCode,
      message: t('coupon_max_uses_err'),
    };
  }

  const targetIds = Array.isArray(coupon.product_ids) ? coupon.product_ids.filter(Boolean) : [];
  let eligibleSubtotal = subtotal;
  if (targetIds.length > 0 && Array.isArray(cartItems)) {
    const allowedSet = new Set(targetIds);
    eligibleSubtotal = cartItems.reduce(
      (sum, item) => (allowedSet.has(item.product_id) ? sum + Math.max(0, Number(item.line_total) || 0) : sum),
      0
    );
    if (eligibleSubtotal <= 0) {
      return {
        valid: false,
        discount: 0,
        freeShipping: false,
        eligibleSubtotal: 0,
        normalizedCode: cleanCode,
        message: t('discount_not_applicable_products_err'),
      };
    }
  }

  if (coupon.min_order > 0) {
    const minBase =
      coupon.min_order_scope === 'order_subtotal' ? subtotal : eligibleSubtotal;
    if (minBase < coupon.min_order) {
      return {
        valid: false,
        discount: 0,
        freeShipping: false,
        eligibleSubtotal,
        normalizedCode: cleanCode,
        message: `${t('coupon_min_order_err')} ${coupon.min_order} ${currency}.`,
      };
    }
  }

  const rawDiscount =
    coupon.discount_type === 'percent'
      ? Math.round((eligibleSubtotal * coupon.discount_value) / 100)
      : coupon.discount_value;
  const discount = Math.min(eligibleSubtotal, Math.max(0, rawDiscount));
  const freeShipping = Boolean(coupon.free_shipping);
  const msg =
    discount > 0 && freeShipping
      ? `${t('coupon_applied_msg')} ${discount} ${currency} + ${t('free_shipping_included_badge')}`
      : freeShipping
      ? t('coupon_free_shipping_applied_msg')
      : `${t('coupon_applied_msg')} ${discount} ${currency}`;

  return {
    valid: true,
    discount,
    freeShipping,
    eligibleSubtotal,
    normalizedCode: cleanCode,
    message: msg,
  };
}

// =========================================================================
// Subscriber Verification Endpoint (Single Record Lookup)
// =========================================================================

export interface VerifySubscriberResult {
  found: boolean;
  valid: boolean;
  studentId: string;
  studentName: string;
  phone: string;
  telegramUsername: string;
  lineId: string;
  savedCity?: string;
  savedAddress?: string;
  subscriberUsedCount?: number;
  message: string;
}

export async function verifyStoreSubscriberInSheets(
  webhookUrl: string,
  rawStudentId: string,
  localRegistrants?: StudentRegistrant[]
): Promise<VerifySubscriberResult> {
  const cleanId = normalizeDigits(rawStudentId.trim()).replace(/[^0-9A-Za-z_-]/g, '');
  if (!cleanId) {
    return {
      found: false,
      valid: false,
      studentId: '',
      studentName: '',
      phone: '',
      telegramUsername: '',
      lineId: '',
      subscriberUsedCount: 0,
      message: 'يرجى إدخال رقم المشترك أولاً.',
    };
  }

  const localAddr = getLocalSubscriberAddress(cleanId);
  const localUsedCount = countSubscriberDiscountOrders(getLocalStoreData().orders, cleanId);
  const url = (webhookUrl || DEFAULT_WEBHOOK_URL).trim();
  if ((url.startsWith('http') || url.startsWith('/'))) {
    try {
      const res = await callGoogleSheetsPost(url, {
        action: 'verify_store_subscriber',
        studentId: cleanId,
      });
      if (res.success && res.data?.storeHandled) {
        const cloudCity = String(res.data.savedCity || '').trim();
        const cloudAddr = String(res.data.savedAddress || '').trim();
        if (cloudCity || cloudAddr) {
          saveLocalSubscriberAddress(cleanId, cloudCity, cloudAddr);
        }
        const serverUsedCount =
          res.data.subscriberUsedCount !== undefined
            ? Math.max(0, Number(res.data.subscriberUsedCount) || 0)
            : localUsedCount;
        return {
          found: Boolean(res.data.found),
          valid: Boolean(res.data.valid),
          studentId: String(res.data.studentId || cleanId),
          studentName: String(res.data.studentName || ''),
          phone: String(res.data.phone || ''),
          telegramUsername: String(res.data.telegramUsername || ''),
          lineId: String(res.data.lineId || ''),
          savedCity: cloudCity || localAddr?.city || '',
          savedAddress: cloudAddr || localAddr?.address || '',
          subscriberUsedCount: Math.max(serverUsedCount, localUsedCount),
          message: String(
            res.data.message ||
              (res.data.valid
                ? 'تم التحقق من رقم المشترك بنجاح.'
                : 'لم يتم العثور على هذا الرقم في سجلات المشتركين.')
          ),
        };
      }
    } catch {}
  }

  if (Array.isArray(localRegistrants) && localRegistrants.length > 0) {
    const matched = localRegistrants.find(
      (r) => normalizeDigits(String(r.id || '')).trim() === cleanId
    );
    if (matched) {
      const stLow = String(matched.status || '').trim().toLowerCase();
      const disabled = ['معطل', 'معطّل', 'لا', 'no', 'false', 'disabled', '0'].includes(stLow);
      return {
        found: true,
        valid: !disabled,
        studentId: String(matched.id),
        studentName: String(matched.name || ''),
        phone: '',
        telegramUsername: '',
        lineId: '',
        savedCity: localAddr?.city || '',
        savedAddress: localAddr?.address || '',
        subscriberUsedCount: localUsedCount,
        message: disabled
          ? 'هذا الحساب معطّل حالياً ولا يستحق خصم المشتركين.'
          : `مرحباً ${matched.name} — تم التحقق من رقمك بنجاح.`,
      };
    }
  }

  return {
    found: false,
    valid: false,
    studentId: cleanId,
    studentName: '',
    phone: '',
    telegramUsername: '',
    lineId: '',
    subscriberUsedCount: 0,
    message: 'رقم المشترك غير موجود في سجلات البرامج التدريبية.',
  };
}

// =========================================================================
// Google Sheets Synchronization Endpoints
// =========================================================================

export async function fetchStoreDataFromSheets(
  webhookUrl: string,
  includeAdminData = false
): Promise<{
  success: boolean;
  data: StorePublicData;
  telegramConfigured?: boolean;
  botUsername?: string;
  needsScriptUpdate?: boolean;
}> {
  const url = (webhookUrl || DEFAULT_WEBHOOK_URL).trim();
  if ((url.startsWith('http') || url.startsWith('/'))) {
    try {
      const res = await callGoogleSheetsPost(url, {
        action: 'get_store_data',
        includeAdminData,
      });
      if (res.success && res.data?.storeHandled && res.data?.storeData) {
        const normalized = normalizeStoreData(res.data.storeData);
        saveLocalStoreData(normalized);
        return {
          success: true,
          data: normalized,
          telegramConfigured: Boolean(res.data.telegramConfigured),
          botUsername: String(res.data.botUsername || '').replace(/^@/, '').trim(),
        };
      }
      if (res.success && res.data?.storeHandled !== true) {
        return {
          success: false,
          data: getLocalStoreData(),
          needsScriptUpdate: true,
        };
      }
    } catch (e) {
      console.warn('Error fetching store data from Sheets:', e);
    }
  }
  return { success: false, data: getLocalStoreData() };
}

export async function saveStoreDataToSheets(
  webhookUrl: string,
  storeData: StorePublicData
): Promise<{ success: boolean; message: string; needsScriptUpdate?: boolean }> {
  const normalized = normalizeStoreData(storeData);
  saveLocalStoreData(normalized);

  const url = (webhookUrl || '').trim();
  if (!(url.startsWith('http') || url.startsWith('/'))) {
    return { success: true, message: 'تم حفظ بيانات المتجر محلياً (أضف رابط Google Sheets لمزامنة السحابة).' };
  }

  const res = await callGoogleSheetsPost(url, {
    action: 'save_store_data',
    storeData: {
      settings: normalized.settings,
      categories: normalized.categories,
      banners: normalized.banners,
      products: normalized.products,
      cities: normalized.cities,
      coupons: normalized.coupons,
      ...(Array.isArray(storeData.expenses) ? { expenses: normalized.expenses } : {}),
    },
  });

  if (!res.success) {
    return {
      success: false,
      message: res.error || 'تعذر حفظ بيانات المتجر في Google Sheets.',
    };
  }
  if (res.data?.storeHandled !== true) {
    return {
      success: false,
      needsScriptUpdate: true,
      message: 'تم الحفظ محلياً، يرجى نسخ كود Google Apps Script المحدث ونشر إصدار جديد (New Version) لمزامنة أوراق المتجر.',
    };
  }
  return {
    success: true,
    message: res.message || 'تم حفظ ومزامنة كامل كتالوج وإعدادات المتجر في أوراق متجر_* بنجاح!',
  };
}

export async function createStoreOrderInSheets(
  webhookUrl: string,
  payload: {
    customer_name: string;
    customer_phone: string;
    customer_city: string;
    customer_address: string;
    telegram_username?: string;
    payment_method?: StorePaymentMethod;
    bank_reference?: string;
    coupon_code?: string;
    subscriber_id?: string;
    subscriber_verified?: boolean;
    subscriber_used_count?: number;
    admin_discount?: number;
    admin_discount_reason?: string;
    order_source?: 'online' | 'pos';
    cashier_name?: string;
    amount_paid?: number;
    change_given?: number;
    delivery_fee_override?: number;
    initial_status?: StoreOrderStatus;
    contact_channels?: Partial<Record<StoreOrderContactChannelType, string>>;
    notes?: string;
    items: {
      product_id: string;
      variant: string;
      custom_text?: string;
      custom_fee?: number;
      qty: number;
    }[];
    storeData: StorePublicData;
  }
): Promise<{
  success: boolean;
  order?: StoreOrder;
  updatedStoreData?: StorePublicData;
  telegramNotified?: boolean;
  error?: string;
}> {
  const { storeData } = payload;
  const nowMs = Date.now();
  const orderItems = payload.items
    .map((entry) => {
      const prod = storeData.products.find((p) => p.id === entry.product_id);
      if (!prod) return null;
      const customText = String(entry.custom_text || '').trim();
      const customFee = resolveCustomFeeForItem(prod, customText, entry.custom_fee);
      const unitPrice = resolveCartEntryUnitPrice(
        prod,
        entry.variant,
        customText,
        nowMs,
        entry.custom_fee
      );
      const qty = Math.max(1, Math.floor(Number(entry.qty) || 1));
      const unitCost =
        prod.cost_price !== null && prod.cost_price !== undefined && Number(prod.cost_price) >= 0
          ? Number(prod.cost_price)
          : undefined;
      return {
        product_id: prod.id,
        name: prod.name,
        sku: prod.sku,
        variant: entry.variant || '',
        ...(customText ? { custom_text: customText } : {}),
        ...(customFee > 0 ? { custom_fee: customFee } : {}),
        qty,
        unit_price: unitPrice,
        ...(unitCost !== undefined ? { cost_price: unitCost } : {}),
        line_total: unitPrice * qty,
      };
    })
    .filter(Boolean) as StoreOrder['items'];

  if (orderItems.length === 0) {
    return { success: false, error: 'السلة فارغة أو لم يتم العثور على المنتجات.' };
  }

  const subtotal = orderItems.reduce((sum, x) => sum + x.line_total, 0);
  const evalItems: DiscountEvalCartItem[] = orderItems.map((x) => ({
    product_id: x.product_id,
    line_total: x.line_total,
  }));
  const couponRes = payload.coupon_code
    ? evaluateStoreCoupon(
        storeData.coupons,
        payload.coupon_code,
        subtotal,
        storeData.settings.currency,
        evalItems,
        'ar',
        storeData.settings
      )
    : { valid: false, discount: 0, freeShipping: false, eligibleSubtotal: 0, normalizedCode: '', message: '' };

  const subDiscCfg = parseSubscriberDiscount(storeData.settings.subscriber_discount_json);
  const perSubUsed = Math.max(
    Number(payload.subscriber_used_count) || 0,
    countSubscriberDiscountOrders(storeData.orders || [], payload.subscriber_id || '')
  );
  const subDiscRes =
    payload.subscriber_id && payload.subscriber_verified
      ? evaluateSubscriberDiscount(
          subDiscCfg,
          subtotal,
          storeData.settings.currency,
          true,
          perSubUsed,
          evalItems,
          'ar',
          storeData.settings
        )
      : { valid: false, discount: 0, freeShipping: false, eligibleSubtotal: 0, message: '' };

  const rawAdminDiscount = Math.max(0, Number(payload.admin_discount) || 0);
  const remainingAfterAuto = Math.max(0, subtotal - (couponRes.discount + subDiscRes.discount));
  const appliedAdminDiscount = Math.min(remainingAfterAuto, rawAdminDiscount);
  const totalDiscount = Math.min(subtotal, couponRes.discount + subDiscRes.discount + appliedAdminDiscount);

  const matchedCity = findStoreCityZone(storeData.cities, payload.customer_city);
  const selectedCity = matchedCity && matchedCity.is_active ? matchedCity : undefined;
  const canonicalCity = selectedCity
    ? selectedCity.name
    : matchedCity
    ? matchedCity.name
    : payload.customer_city.trim();
  const cityFee = selectedCity ? selectedCity.delivery_fee : storeData.settings.default_delivery_fee;
  const freeMin =
    selectedCity && selectedCity.free_shipping_min > 0
      ? selectedCity.free_shipping_min
      : storeData.settings.free_shipping_min;
  const shippingCalc = calculateStoreCartShipping(
    orderItems.map((x) => {
      const prod = storeData.products.find((p) => p.id === x.product_id);
      return { line_total: x.line_total, free_shipping: Boolean(prod?.free_shipping) };
    }),
    cityFee,
    freeMin
  );
  const promoFreeShipping =
    Boolean(couponRes.valid && couponRes.freeShipping) ||
    Boolean(subDiscRes.valid && subDiscRes.freeShipping);
  const deliveryFee =
    payload.delivery_fee_override !== undefined
      ? Math.max(0, Number(payload.delivery_fee_override) || 0)
      : promoFreeShipping
      ? 0
      : shippingCalc.deliveryFee;
  const total = Math.max(0, subtotal - totalDiscount + deliveryFee);

  const channelsObj = payload.contact_channels || {};
  const tgHandleFromChannels =
    (payload.telegram_username || channelsObj.telegram || '').trim();
  const orderSource: 'online' | 'pos' = payload.order_source === 'pos' ? 'pos' : 'online';
  const idPrefix = orderSource === 'pos' ? 'POS' : 'ORD';

  const localOrder: StoreOrder = {
    id: `${idPrefix}-${Date.now().toString().slice(-5)}`,
    created_at: new Date().toISOString(),
    customer_name: payload.customer_name.trim(),
    customer_phone: normalizeDigits(payload.customer_phone.trim()),
    customer_city: canonicalCity,
    customer_address: payload.customer_address.trim(),
    telegram_username: tgHandleFromChannels,
    payment_method: payload.payment_method || 'direct_contact',
    bank_reference: (payload.bank_reference || '').trim(),
    coupon_code: couponRes.valid ? couponRes.normalizedCode : '',
    discount_amount: couponRes.discount,
    subscriber_id: payload.subscriber_id?.trim() || '',
    subscriber_discount: subDiscRes.discount,
    admin_discount: appliedAdminDiscount,
    admin_discount_reason: (payload.admin_discount_reason || '').trim(),
    order_source: orderSource,
    cashier_name: (payload.cashier_name || '').trim(),
    amount_paid:
      payload.amount_paid !== undefined ? Math.max(0, Number(payload.amount_paid) || 0) : undefined,
    change_given:
      payload.change_given !== undefined ? Math.max(0, Number(payload.change_given) || 0) : undefined,
    contact_channels: channelsObj,
    is_hidden: false,
    items: orderItems,
    subtotal,
    delivery_fee: deliveryFee,
    total,
    status: payload.initial_status || 'pending',
    notes: (payload.notes || '').trim(),
  };

  if (localOrder.subscriber_id && (localOrder.customer_city || localOrder.customer_address)) {
    saveLocalSubscriberAddress(localOrder.subscriber_id, localOrder.customer_city, localOrder.customer_address);
  }

  const url = (webhookUrl || DEFAULT_WEBHOOK_URL).trim();
  if ((url.startsWith('http') || url.startsWith('/'))) {
    try {
      const res = await callGoogleSheetsPost(url, {
        action: 'create_store_order',
        order: localOrder,
        notifyTelegram: storeData.settings.notify_telegram_on_order !== false,
        currency: storeData.settings.currency,
      });

      if (res.success && res.data?.storeHandled && res.data?.order) {
        const confirmedOrder: StoreOrder = res.data.order;
        if (confirmedOrder.subscriber_id && (confirmedOrder.customer_city || confirmedOrder.customer_address)) {
          saveLocalSubscriberAddress(
            confirmedOrder.subscriber_id,
            confirmedOrder.customer_city,
            confirmedOrder.customer_address
          );
        }
        const savedList = [confirmedOrder, ...getLocalSavedStoreOrders().filter((o) => o.id !== confirmedOrder.id)];
        saveLocalSavedStoreOrders(savedList);

        const applyOrderStockDeduction = (prods: StoreProduct[], itemsList: StoreOrder['items']) =>
          prods.map((p) => {
            const matchingItems = itemsList.filter((i) => i.product_id === p.id);
            if (matchingItems.length === 0) return p;
            if (hasVariantLevelStock(p)) {
              const nextVars = p.variants.map((v) => {
                if (v.stock === null || v.stock === undefined) return v;
                const dedQty = matchingItems
                  .filter((i) => (i.variant || '').trim() === v.label.trim())
                  .reduce((s, i) => s + i.qty, 0);
                return dedQty > 0
                  ? { ...v, stock: Math.max(0, Math.floor(Number(v.stock)) - dedQty) }
                  : v;
              });
              const updatedProd = { ...p, variants: nextVars };
              return { ...updatedProd, stock: computeProductTotalStock(updatedProd) };
            }
            const orderedQty = matchingItems.reduce((s, i) => s + i.qty, 0);
            return { ...p, stock: Math.max(0, p.stock - orderedQty) };
          });

        const nextProducts = applyOrderStockDeduction(storeData.products, confirmedOrder.items);
        const nextCoupons = confirmedOrder.coupon_code
          ? storeData.coupons.map((c) =>
              c.code.toUpperCase() === confirmedOrder.coupon_code.toUpperCase()
                ? { ...c, used_count: (c.used_count || 0) + 1 }
                : c
            )
          : storeData.coupons;

        let nextSettings = storeData.settings;
        if (confirmedOrder.subscriber_id && (confirmedOrder.subscriber_discount || 0) > 0) {
          const curSub = parseSubscriberDiscount(storeData.settings.subscriber_discount_json);
          nextSettings = {
            ...storeData.settings,
            subscriber_discount_json: JSON.stringify({
              ...curSub,
              used_count: (curSub.used_count || 0) + 1,
            }),
          };
        }

        const nextStoreData: StorePublicData = {
          ...storeData,
          settings: nextSettings,
          products: nextProducts,
          coupons: nextCoupons,
          orders: [confirmedOrder, ...storeData.orders],
        };
        saveLocalStoreData(nextStoreData);

        return {
          success: true,
          order: confirmedOrder,
          updatedStoreData: nextStoreData,
          telegramNotified: Boolean(res.data.telegramNotified),
        };
      }
      if (!res.success) {
        return { success: false, error: res.error || 'تعذر تسجيل الطلب في المتجر.' };
      }
    } catch (e) {
      console.warn('create_store_order fallback:', e);
    }
  }

  // Fallback local persistence if webhook unavailable
  const savedList = [localOrder, ...getLocalSavedStoreOrders()];
  saveLocalSavedStoreOrders(savedList);
  const nextStoreData: StorePublicData = {
    ...storeData,
    products: storeData.products.map((p) => {
      const matchingItems = localOrder.items.filter((i) => i.product_id === p.id);
      if (matchingItems.length === 0) return p;
      if (hasVariantLevelStock(p)) {
        const nextVars = p.variants.map((v) => {
          if (v.stock === null || v.stock === undefined) return v;
          const dedQty = matchingItems
            .filter((i) => (i.variant || '').trim() === v.label.trim())
            .reduce((s, i) => s + i.qty, 0);
          return dedQty > 0
            ? { ...v, stock: Math.max(0, Math.floor(Number(v.stock)) - dedQty) }
            : v;
        });
        const updatedProd = { ...p, variants: nextVars };
        return { ...updatedProd, stock: computeProductTotalStock(updatedProd) };
      }
      const orderedQty = matchingItems.reduce((s, i) => s + i.qty, 0);
      return { ...p, stock: Math.max(0, p.stock - orderedQty) };
    }),
    orders: [localOrder, ...storeData.orders],
  };
  saveLocalStoreData(nextStoreData);
  return { success: true, order: localOrder, updatedStoreData: nextStoreData, telegramNotified: false };
}

export async function updateStoreOrderStatusInSheets(
  webhookUrl: string,
  orderId: string,
  status: StoreOrderStatus,
  notifyAdminTelegram = false
): Promise<{ success: boolean; message: string }> {
  const local = getLocalStoreData();
  const nextOrders = local.orders.map((o) => (o.id === orderId ? { ...o, status } : o));
  saveLocalStoreData({ ...local, orders: nextOrders });

  const url = (webhookUrl || '').trim();
  if (!(url.startsWith('http') || url.startsWith('/'))) {
    return { success: true, message: 'تم تحديث حالة الطلب محلياً.' };
  }
  const res = await callGoogleSheetsPost(url, {
    action: 'update_store_order_status',
    orderId,
    status,
    notifyAdminTelegram,
  });
  return {
    success: res.success,
    message: res.message || (res.success ? 'تم تحديث حالة الطلب في ورقة متجر_الطلبات.' : res.error || 'تعذر التحديث.'),
  };
}

export async function updateStoreOrderVisibilityInSheets(
  webhookUrl: string,
  orderId: string,
  isHidden: boolean
): Promise<{ success: boolean; message: string }> {
  const local = getLocalStoreData();
  const nextOrders = local.orders.map((o) =>
    o.id === orderId ? { ...o, is_hidden: isHidden } : o
  );
  saveLocalStoreData({ ...local, orders: nextOrders });

  const url = (webhookUrl || '').trim();
  if (!(url.startsWith('http') || url.startsWith('/'))) {
    return { success: true, message: isHidden ? 'تم إخفاء الطلب محلياً.' : 'تم إظهار الطلب محلياً.' };
  }
  const res = await callGoogleSheetsPost(url, {
    action: 'update_store_order_visibility',
    orderId,
    isHidden,
  });
  return {
    success: res.success,
    message:
      res.message ||
      (res.success
        ? isHidden
          ? 'تم إخفاء الطلب.'
          : 'تم إظهار الطلب.'
        : res.error || 'تعذر تحديث حالة إظهار الطلب.'),
  };
}

export async function deleteStoreOrderInSheets(
  webhookUrl: string,
  orderId: string
): Promise<{ success: boolean; message: string }> {
  const local = getLocalStoreData();
  saveLocalStoreData({ ...local, orders: local.orders.filter((o) => o.id !== orderId) });

  const url = (webhookUrl || '').trim();
  if (!(url.startsWith('http') || url.startsWith('/'))) {
    return { success: true, message: 'تم حذف الطلب محلياً.' };
  }
  const res = await callGoogleSheetsPost(url, {
    action: 'delete_store_order',
    orderId,
  });
  return {
    success: res.success,
    message: res.message || (res.success ? 'تم حذف الطلب.' : res.error || 'تعذر الحذف.'),
  };
}

export async function updateStoreOrderAdminDiscountInSheets(
  webhookUrl: string,
  orderId: string,
  adminDiscount: number,
  adminDiscountReason = ''
): Promise<{ success: boolean; updatedOrder?: StoreOrder; message: string }> {
  const cleanDisc = Math.max(0, Number(adminDiscount) || 0);
  const cleanReason = adminDiscountReason.trim();
  const local = getLocalStoreData();
  let updatedLocal: StoreOrder | undefined;
  const nextOrders = local.orders.map((o) => {
    if (o.id !== orderId) return o;
    const baseAfterAuto = Math.max(
      0,
      (Number(o.subtotal) || 0) - (Number(o.discount_amount) || 0) - (Number(o.subscriber_discount) || 0)
    );
    const applied = Math.min(baseAfterAuto, cleanDisc);
    const nextTotal = Math.max(0, baseAfterAuto - applied + (Number(o.delivery_fee) || 0));
    updatedLocal = {
      ...o,
      admin_discount: applied,
      admin_discount_reason: cleanReason,
      total: nextTotal,
    };
    return updatedLocal;
  });
  saveLocalStoreData({ ...local, orders: nextOrders });

  const url = (webhookUrl || '').trim();
  if (!(url.startsWith('http') || url.startsWith('/'))) {
    return { success: true, updatedOrder: updatedLocal, message: 'تم حفظ الخصم الإداري محلياً.' };
  }
  const res = await callGoogleSheetsPost(url, {
    action: 'update_store_order_admin_discount',
    orderId,
    adminDiscount: cleanDisc,
    adminDiscountReason: cleanReason,
  });
  if (res.success && res.data?.order) {
    const serverOrd = res.data.order as StoreOrder;
    const synced = getLocalStoreData();
    saveLocalStoreData({
      ...synced,
      orders: synced.orders.map((o) => (o.id === orderId ? serverOrd : o)),
    });
    return {
      success: true,
      updatedOrder: serverOrd,
      message: res.message || 'تم تحديث الخصم الإداري وصافي الفاتورة في الشيت.',
    };
  }
  return {
    success: res.success,
    updatedOrder: updatedLocal,
    message: res.message || (res.success ? 'تم التحديث.' : res.error || 'تعذر حفظ الخصم الإداري في الشيت.'),
  };
}

export async function addStoreExpenseInSheets(
  webhookUrl: string,
  expense: Omit<StoreExpense, 'id' | 'created_at'>
): Promise<{ success: boolean; expense?: StoreExpense; message: string }> {
  const rec: StoreExpense = {
    id: `EXP-${Date.now().toString().slice(-6)}`,
    date: (expense.date || '').trim() || new Date().toISOString().slice(0, 10),
    category: (expense.category || 'مصروفات تشغيلية').trim(),
    description: (expense.description || '').trim(),
    amount: Math.max(0, Number(expense.amount) || 0),
    recorded_by: (expense.recorded_by || '').trim(),
    created_at: new Date().toISOString(),
  };

  const local = getLocalStoreData();
  saveLocalStoreData({ ...local, expenses: [rec, ...(local.expenses || [])] });

  const url = (webhookUrl || '').trim();
  if (!(url.startsWith('http') || url.startsWith('/'))) {
    return { success: true, expense: rec, message: 'تم تسجيل المصروف محلياً.' };
  }
  const res = await callGoogleSheetsPost(url, {
    action: 'add_store_expense',
    expense: rec,
  });
  return {
    success: res.success,
    expense: (res.data?.expense as StoreExpense) || rec,
    message: res.message || (res.success ? 'تم تسجيل المصروف في ورقة متجر_المصروفات.' : res.error || 'تعذر التسجيل.'),
  };
}

export async function deleteStoreExpenseInSheets(
  webhookUrl: string,
  expenseId: string
): Promise<{ success: boolean; message: string }> {
  const local = getLocalStoreData();
  saveLocalStoreData({
    ...local,
    expenses: (local.expenses || []).filter((e) => e.id !== expenseId),
  });

  const url = (webhookUrl || '').trim();
  if (!(url.startsWith('http') || url.startsWith('/'))) {
    return { success: true, message: 'تم حذف المصروف محلياً.' };
  }
  const res = await callGoogleSheetsPost(url, {
    action: 'delete_store_expense',
    expenseId,
  });
  return {
    success: res.success,
    message: res.message || (res.success ? 'تم حذف المصروف من الشيت.' : res.error || 'تعذر الحذف.'),
  };
}

export async function trackStoreOrderInSheets(
  webhookUrl: string,
  orderId: string,
  phone: string
): Promise<{ success: boolean; order?: StoreOrder; error?: string }> {
  const cleanId = orderId.trim().toUpperCase();
  const cleanPhone = normalizeDigits(phone.trim());
  if (!cleanId || !cleanPhone) {
    return { success: false, error: 'أدخل رقم الطلب ورقم الجوال للمتابعة.' };
  }

  const url = (webhookUrl || DEFAULT_WEBHOOK_URL).trim();
  if ((url.startsWith('http') || url.startsWith('/'))) {
    try {
      const res = await callGoogleSheetsPost(url, {
        action: 'track_store_order',
        orderId: cleanId,
        phone: cleanPhone,
      });
      if (res.success && res.data?.storeHandled && res.data?.order) {
        return { success: true, order: res.data.order };
      }
      if (res.data?.storeHandled) {
        return { success: false, error: res.error || res.data?.error || 'لم يتم العثور على طلب مطابق.' };
      }
    } catch {}
  }

  const localAll = [...getLocalSavedStoreOrders(), ...getLocalStoreData().orders];
  const matched = localAll.find(
    (o) =>
      o.id.trim().toUpperCase() === cleanId &&
      normalizeDigits(o.customer_phone).slice(-9) === cleanPhone.slice(-9)
  );
  if (matched) return { success: true, order: matched };
  return { success: false, error: 'لم يتم العثور على طلب مطابق لهذه البيانات.' };
}

// =========================================================================
// Unified Program Marketing Enrollment from Store (Writes into طلبات_البرامج)
// =========================================================================

export async function submitStoreProgramEnrollmentToSheets(
  webhookUrl: string,
  payload: {
    programCardId: string;
    programTitle: string;
    targetProgramId?: string;
    studentName: string;
    studentId?: string;
    phone: string;
    telegramUsername?: string;
    paymentMethod: 'cod' | 'bank_transfer' | 'free';
    bankReference?: string;
    pricePaid: number;
    currency: string;
    notes?: string;
    portalData?: PortalPublicData;
  }
): Promise<{
  success: boolean;
  requestId?: string;
  student?: StudentRegistrant;
  telegramNotified?: boolean;
  error?: string;
}> {
  const url = (webhookUrl || DEFAULT_WEBHOOK_URL).trim();
  const cleanName = payload.studentName.trim();
  const cleanPhone = normalizeDigits(payload.phone.trim());
  const cleanId = payload.studentId ? normalizeDigits(payload.studentId.trim()) : '';

  if (!cleanName || !cleanPhone) {
    return { success: false, error: 'يرجى إدخال الاسم الكامل ورقم الجوال.' };
  }

  const localReqId = `ENR-${Date.now().toString().slice(-6)}`;

  if ((url.startsWith('http') || url.startsWith('/'))) {
    try {
      const res = await callGoogleSheetsPost(url, {
        action: 'submit_store_program_enrollment',
        programCardId: payload.programCardId,
        programTitle: payload.programTitle,
        targetProgramId: payload.targetProgramId || '',
        studentName: cleanName,
        studentId: cleanId,
        phone: cleanPhone,
        telegramUsername: (payload.telegramUsername || '').trim(),
        paymentMethod: payload.paymentMethod,
        bankReference: (payload.bankReference || '').trim(),
        pricePaid: Math.max(0, Number(payload.pricePaid) || 0),
        currency: payload.currency,
        notes: (payload.notes || '').trim(),
      });

      if (res.success && res.data?.storeHandled) {
        const finalId = String(res.data.requestId || localReqId);
        const rec: ProgramRequestRecord = {
          requestId: finalId,
          requestedAt: new Date().toLocaleString('en-GB'),
          registrationId: res.data.registrationId || cleanId || 'NEW',
          studentName: cleanName,
          targetProgramCardId: payload.programCardId,
          targetProgramTitle: payload.programTitle,
          targetProgramId: payload.targetProgramId,
          status: 'pending',
          statusLabel: 'طلب من المتجر · قيد المراجعة',
          studentNote: payload.notes,
          phone: cleanPhone,
          telegramUsername: payload.telegramUsername,
          paymentMethod: payload.paymentMethod,
          bankReference: payload.bankReference,
          pricePaid: payload.pricePaid,
          source: 'store',
        };
        saveLocalProgramRequests([rec, ...getLocalProgramRequests()]);
        return {
          success: true,
          requestId: finalId,
          student: res.data.student,
          telegramNotified: Boolean(res.data.telegramNotified),
        };
      }
      if (!res.success && res.data?.storeHandled) {
        return { success: false, error: res.error || res.data?.error || 'تعذر تسجيل طلب البرنامج.' };
      }
    } catch (e) {
      console.warn('submit_store_program_enrollment fallback:', e);
    }
  }

  const rec: ProgramRequestRecord = {
    requestId: localReqId,
    requestedAt: new Date().toLocaleString('en-GB'),
    registrationId: cleanId || 'NEW',
    studentName: cleanName,
    targetProgramCardId: payload.programCardId,
    targetProgramTitle: payload.programTitle,
    targetProgramId: payload.targetProgramId,
    status: 'pending',
    statusLabel: 'طلب من المتجر · قيد المراجعة',
    studentNote: payload.notes,
    phone: cleanPhone,
    telegramUsername: payload.telegramUsername,
    paymentMethod: payload.paymentMethod,
    bankReference: payload.bankReference,
    pricePaid: payload.pricePaid,
    source: 'store',
  };
  saveLocalProgramRequests([rec, ...getLocalProgramRequests()]);
  return { success: true, requestId: localReqId, telegramNotified: false };
}

export async function blobToBase64Raw(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(reader.error || new Error('Failed to encode file'));
    reader.readAsDataURL(blob);
  });
}

export async function sendStoreInvoiceToTelegram(
  webhookUrl: string,
  payload: {
    order: StoreOrder;
    currency?: string;
    storeName?: string;
    subscriberId?: string;
    customerName?: string;
    telegramUsername?: string;
    chatId?: string;
    pdfBase64?: string;
    pngBase64?: string;
  }
): Promise<{
  success: boolean;
  needsBotLink?: boolean;
  needsScriptUpdate?: boolean;
  botUsername?: string;
  message: string;
}> {
  const url = (webhookUrl || DEFAULT_WEBHOOK_URL).trim();
  if (!(url.startsWith('http') || url.startsWith('/'))) {
    return {
      success: false,
      message: 'يرجى ضبط رابط Google Sheets أولاً لإرسال الفاتورة عبر بوت تيليجرام.',
    };
  }

  try {
    const res = await callGoogleSheetsPost(url, {
      action: 'send_store_invoice_telegram',
      order: payload.order,
      currency: payload.currency || '฿',
      storeName: payload.storeName || '',
      subscriberId: (payload.subscriberId || payload.order.subscriber_id || '').trim(),
      customerName: (payload.customerName || payload.order.customer_name || '').trim(),
      telegramUsername: (
        payload.telegramUsername ||
        payload.order.telegram_username ||
        payload.order.contact_channels?.telegram ||
        ''
      ).trim(),
      chatId: (payload.chatId || '').trim(),
      ...(payload.pdfBase64 ? { pdfBase64: payload.pdfBase64 } : {}),
      ...(payload.pngBase64 ? { pngBase64: payload.pngBase64 } : {}),
    });

    const botUsername = String(res.data?.botUsername || '').replace(/^@/, '').trim();
    if (res.data?.storeHandled !== true) {
      return {
        success: false,
        needsScriptUpdate: true,
        botUsername,
        message:
          'يتطلب إرسال الفاتورة عبر تيليجرام نسخ كود Google Apps Script المحدث ونشر إصدار جديد (New Version).',
      };
    }
    if (res.data?.needsBotLink) {
      return {
        success: false,
        needsBotLink: true,
        botUsername,
        message: String(
          res.data?.message ||
            'العميل غير مربوط ببوت تيليجرام بعد — افتح رابط البوت أو أدخل رقم Chat ID لإرسال الفاتورة.'
        ),
      };
    }
    if (res.success) {
      return {
        success: true,
        botUsername,
        message: String(res.message || 'تم إرسال الفاتورة عبر بوت تيليجرام للعميل بنجاح.'),
      };
    }
    return {
      success: false,
      botUsername,
      message: String(res.error || res.data?.error || 'تعذر إرسال الفاتورة عبر تيليجرام.'),
    };
  } catch (err) {
    return {
      success: false,
      message:
        err instanceof Error ? err.message : 'تعذر الاتصال بالخادم لإرسال الفاتورة عبر تيليجرام.',
    };
  }
}

