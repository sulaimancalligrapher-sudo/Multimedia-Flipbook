export type StoreLang = 'ar' | 'th' | 'en';

export type StoreOrderStatus =
  | 'pending_review'
  | 'confirmed'
  | 'preparing'
  | 'shipped'
  | 'delivered'
  | 'cancelled';

export interface StoreSettings {
  store_name: string;
  store_name_th?: string;
  store_name_en?: string;
  tagline: string;
  tagline_th?: string;
  tagline_en?: string;
  logo_url?: string;
  currency_symbol: string;
  whatsapp_phone?: string;
  bank_name?: string;
  bank_account_name?: string;
  bank_account_number?: string;
  bank_note?: string;
  bank_note_th?: string;
  bank_note_en?: string;
  default_delivery_fee: number;
  free_shipping_global_min: number;
  notify_telegram_on_order: boolean;
  show_in_public_portal: boolean;
  allow_cod: boolean;
}

export interface StoreCategory {
  id: string;
  name: string;
  name_th?: string;
  name_en?: string;
  slug: string;
  image_url?: string;
  sort_order: number;
  is_active: boolean;
}

export interface StoreBanner {
  id: string;
  title: string;
  title_th?: string;
  title_en?: string;
  subtitle?: string;
  subtitle_th?: string;
  subtitle_en?: string;
  image_url: string;
  link_url?: string;
  sort_order: number;
  is_active: boolean;
}

export interface StoreProduct {
  id: string;
  category_id: string;
  name: string;
  name_th?: string;
  name_en?: string;
  sku?: string;
  description?: string;
  description_th?: string;
  description_en?: string;
  price: number;
  compare_at_price?: number;
  stock: number;
  image_url: string;
  gallery_urls?: string[];
  is_featured: boolean;
  show_on_home: boolean;
  is_active: boolean;
  sort_order: number;
  created_at?: string;
}

export interface StoreCity {
  id: string;
  name: string;
  name_th?: string;
  name_en?: string;
  delivery_fee: number;
  estimated_days?: string;
  estimated_days_th?: string;
  estimated_days_en?: string;
  free_shipping_min: number;
  is_active: boolean;
}

export interface StoreCoupon {
  id: string;
  code: string;
  discount_type: 'percent' | 'fixed';
  discount_value: number;
  min_order: number;
  max_uses: number;
  used_count: number;
  expires_at?: string;
  is_active: boolean;
  free_shipping: boolean;
}

export interface StoreOrderItem {
  product_id: string;
  name: string;
  sku?: string;
  image_url?: string;
  unit_price: number;
  quantity: number;
  line_total: number;
  is_program?: boolean;
}

export interface StoreOrder {
  id: string;
  created_at: string;
  customer_name: string;
  customer_phone: string;
  customer_city: string;
  customer_address: string;
  telegram_username?: string;
  payment_method: 'bank_transfer' | 'cod';
  bank_reference?: string;
  receipt_url?: string;
  coupon_code?: string;
  discount_amount: number;
  items: StoreOrderItem[];
  subtotal: number;
  delivery_fee: number;
  total: number;
  status: StoreOrderStatus;
  notes?: string;
}

export interface StoreDataPayload {
  settings: StoreSettings;
  categories: StoreCategory[];
  banners: StoreBanner[];
  products: StoreProduct[];
  cities: StoreCity[];
  coupons: StoreCoupon[];
  orders?: StoreOrder[];
}

export const DEFAULT_STORE_SETTINGS: StoreSettings = {
  store_name: 'متجر أدوات الكتابة والبرامج',
  store_name_th: 'ร้านอุปกรณ์คัดลายมือและหลักสูตร',
  store_name_en: 'Calligraphy Tools & Programs Store',
  tagline: 'أقلام وحبر وورق مختار بعناية لمتدربي البرامج التعليمية',
  tagline_th: 'ปากกา หมึก และกระดาษคัดสรรอย่างดีสำหรับผู้เรียนทุกหลักสูตร',
  tagline_en: 'Carefully curated pens, ink, and paper for program learners',
  logo_url: '',
  currency_symbol: 'THB',
  whatsapp_phone: '',
  bank_name: '',
  bank_account_name: '',
  bank_account_number: '',
  bank_note: 'يرجى إرفاق صورة إيصال التحويل لتسريع مراجعة وتأكيد طلبك.',
  bank_note_th: 'กรุณาแนบสลิปการโอนเงินเพื่อความรวดเร็วในการตรวจสอบคำสั่งซื้อ',
  bank_note_en: 'Please attach a screenshot of your transfer receipt to speed up confirmation.',
  default_delivery_fee: 50,
  free_shipping_global_min: 0,
  notify_telegram_on_order: true,
  show_in_public_portal: true,
  allow_cod: false,
};

export const EMPTY_STORE_DATA: StoreDataPayload = {
  settings: DEFAULT_STORE_SETTINGS,
  categories: [],
  banners: [],
  products: [],
  cities: [],
  coupons: [],
  orders: [],
};
