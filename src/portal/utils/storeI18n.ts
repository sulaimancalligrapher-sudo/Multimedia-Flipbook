import type {
  StoreBanner,
  StoreCategory,
  StoreCityZone,
  StoreProduct,
  StoreProductCustomOption,
  StoreProductVariantOption,
  StoreSettings,
} from '../bridge/types';
import type { SupportedLang } from '../bridge/translations';

export interface StoreUiTextEntry {
  ar: string;
  th: string;
  en: string;
}

export interface StoreUiTextMeta {
  key: string;
  group: string;
  multiline?: boolean;
}

export const STORE_UI_TEXT_METADATA: StoreUiTextMeta[] = [
  // الشريط العلوي والتنقل
  { key: 'header_home_portal', group: 'الشريط العلوي والتنقل' },
  { key: 'nav_store', group: 'الشريط العلوي والتنقل' },
  { key: 'nav_orders', group: 'الشريط العلوي والتنقل' },
  { key: 'nav_student_portal', group: 'الشريط العلوي والتنقل' },
  { key: 'cart_label', group: 'الشريط العلوي والتنقل' },
  { key: 'menu_label', group: 'الشريط العلوي والتنقل' },
  { key: 'toast_added_prefix', group: 'الشريط العلوي والتنقل' },
  { key: 'toast_added_suffix', group: 'الشريط العلوي والتنقل' },

  // البانر والمميزات
  { key: 'hero_tag_suffix', group: 'البانر الرئيسي والمميزات' },
  { key: 'browse_products_btn', group: 'البانر الرئيسي والمميزات' },
  { key: 'training_programs_btn', group: 'البانر الرئيسي والمميزات' },
  { key: 'feat_shipping_title', group: 'البانر الرئيسي والمميزات' },
  { key: 'feat_shipping_desc_prefix', group: 'البانر الرئيسي والمميزات' },
  { key: 'feat_programs_title', group: 'البانر الرئيسي والمميزات' },
  { key: 'feat_programs_desc', group: 'البانر الرئيسي والمميزات' },
  { key: 'feat_tg_title', group: 'البانر الرئيسي والمميزات' },
  { key: 'feat_tg_desc', group: 'البانر الرئيسي والمميزات' },

  // الكتالوج والمنتجات
  { key: 'catalog_kicker', group: 'الكتالوج والمنتجات' },
  { key: 'catalog_title', group: 'الكتالوج والمنتجات' },
  { key: 'search_placeholder', group: 'الكتالوج والمنتجات' },
  { key: 'sort_featured', group: 'الكتالوج والمنتجات' },
  { key: 'sort_promos', group: 'الكتالوج والمنتجات' },
  { key: 'sort_price_asc', group: 'الكتالوج والمنتجات' },
  { key: 'sort_price_desc', group: 'الكتالوج والمنتجات' },
  { key: 'sort_favorites', group: 'الكتالوج والمنتجات' },
  { key: 'cat_all', group: 'الكتالوج والمنتجات' },
  { key: 'no_products_found', group: 'الكتالوج والمنتجات' },
  { key: 'default_category_label', group: 'الكتالوج والمنتجات' },
  { key: 'favorite_label', group: 'الكتالوج والمنتجات' },
  { key: 'out_of_stock', group: 'الكتالوج والمنتجات' },
  { key: 'low_stock_prefix', group: 'الكتالوج والمنتجات' },
  { key: 'low_stock_suffix', group: 'الكتالوج والمنتجات' },
  { key: 'add_to_cart', group: 'الكتالوج والمنتجات' },
  { key: 'choose_variant', group: 'الكتالوج والمنتجات' },
  { key: 'watch_video_btn', group: 'الكتالوج والمنتجات' },
  { key: 'video_modal_title', group: 'الكتالوج والمنتجات' },
  { key: 'custom_text_default_label', group: 'الكتالوج والمنتجات' },
  { key: 'custom_text_required_err', group: 'الكتالوج والمنتجات' },
  { key: 'ask_tg_product', group: 'الكتالوج والمنتجات' },
  { key: 'close_label', group: 'الكتالوج والمنتجات' },
  { key: 'decrease_qty', group: 'الكتالوج والمنتجات' },
  { key: 'increase_qty', group: 'الكتالوج والمنتجات' },

  // البرامج التدريبية
  { key: 'programs_kicker', group: 'البرامج التدريبية' },
  { key: 'programs_title', group: 'البرامج التدريبية' },
  { key: 'programs_desc', group: 'البرامج التدريبية', multiline: true },
  { key: 'format_all', group: 'البرامج التدريبية' },
  { key: 'format_online_live', group: 'البرامج التدريبية' },
  { key: 'format_in_person', group: 'البرامج التدريبية' },
  { key: 'format_recorded', group: 'البرامج التدريبية' },
  { key: 'no_programs_found', group: 'البرامج التدريبية' },
  { key: 'free_label', group: 'البرامج التدريبية' },
  { key: 'seats_suffix', group: 'البرامج التدريبية' },
  { key: 'seats_available_suffix', group: 'البرامج التدريبية' },
  { key: 'seats_full', group: 'البرامج التدريبية' },
  { key: 'details_enroll_btn', group: 'البرامج التدريبية' },
  { key: 'flexible_duration', group: 'البرامج التدريبية' },
  { key: 'open_start', group: 'البرامج التدريبية' },
  { key: 'program_badge_default', group: 'البرامج التدريبية' },
  { key: 'instructor_prefix', group: 'البرامج التدريبية' },
  { key: 'program_syllabus_heading', group: 'البرامج التدريبية' },
  { key: 'recommended_products_heading', group: 'البرامج التدريبية' },
  { key: 'enroll_form_title', group: 'البرامج التدريبية' },
  { key: 'enroll_form_subtitle', group: 'البرامج التدريبية' },
  { key: 'stage1_free_note', group: 'البرامج التدريبية' },
  { key: 'stage1_free_btn', group: 'البرامج التدريبية' },
  { key: 'applicant_new', group: 'البرامج التدريبية' },
  { key: 'applicant_existing', group: 'البرامج التدريبية' },
  { key: 'full_name_label', group: 'البرامج التدريبية' },
  { key: 'full_name_placeholder', group: 'البرامج التدريبية' },
  { key: 'student_id_label', group: 'البرامج التدريبية' },
  { key: 'phone_label', group: 'البرامج التدريبية' },
  { key: 'tg_username_label', group: 'البرامج التدريبية' },
  { key: 'payment_method_label', group: 'البرامج التدريبية' },
  { key: 'bank_transfer_title', group: 'البرامج التدريبية' },
  { key: 'bank_transfer_note', group: 'البرامج التدريبية' },
  { key: 'pay_at_attendance_title', group: 'البرامج التدريبية' },
  { key: 'pay_at_attendance_note', group: 'البرامج التدريبية' },
  { key: 'bank_ref_placeholder', group: 'البرامج التدريبية' },
  { key: 'notes_label', group: 'البرامج التدريبية' },
  { key: 'notes_placeholder', group: 'البرامج التدريبية' },
  { key: 'submit_enroll_free', group: 'البرامج التدريبية' },
  { key: 'submit_enroll_paid', group: 'البرامج التدريبية' },
  { key: 'submitting_enroll', group: 'البرامج التدريبية' },
  { key: 'enroll_success_title', group: 'البرامج التدريبية' },
  { key: 'ref_number_label', group: 'البرامج التدريبية' },
  { key: 'trainee_label', group: 'البرامج التدريبية' },
  { key: 'program_label', group: 'البرامج التدريبية' },
  { key: 'fees_label', group: 'البرامج التدريبية' },
  { key: 'enroll_tg_notified', group: 'البرامج التدريبية', multiline: true },
  { key: 'enroll_sheet_saved', group: 'البرامج التدريبية', multiline: true },
  { key: 'tg_confirm_activation', group: 'البرامج التدريبية' },
  { key: 'close_back_store', group: 'البرامج التدريبية' },
  { key: 'help_box_title', group: 'البرامج التدريبية' },
  { key: 'help_box_desc', group: 'البرامج التدريبية', multiline: true },
  { key: 'help_box_btn', group: 'البرامج التدريبية' },

  // السلة وإتمام الطلب
  { key: 'cart_empty', group: 'سلة التسوق وإتمام الطلب' },
  { key: 'checkout_title', group: 'سلة التسوق وإتمام الطلب' },
  { key: 'receipt_title', group: 'سلة التسوق وإتمام الطلب' },
  { key: 'receipt_success_heading', group: 'سلة التسوق وإتمام الطلب' },
  { key: 'coupon_question', group: 'سلة التسوق وإتمام الطلب' },
  { key: 'coupon_apply', group: 'سلة التسوق وإتمام الطلب' },
  { key: 'subtotal_label', group: 'سلة التسوق وإتمام الطلب' },
  { key: 'coupon_discount_label', group: 'سلة التسوق وإتمام الطلب' },
  { key: 'delivery_fee_label', group: 'سلة التسوق وإتمام الطلب' },
  { key: 'free_shipping_add_prefix', group: 'سلة التسوق وإتمام الطلب' },
  { key: 'free_shipping_add_suffix', group: 'سلة التسوق وإتمام الطلب' },
  { key: 'final_total_label', group: 'سلة التسوق وإتمام الطلب' },
  { key: 'proceed_checkout_btn', group: 'سلة التسوق وإتمام الطلب' },
  { key: 'back_to_cart_btn', group: 'سلة التسوق وإتمام الطلب' },
  { key: 'confirm_send_order_btn', group: 'سلة التسوق وإتمام الطلب' },
  { key: 'sending_order', group: 'سلة التسوق وإتمام الطلب' },
  { key: 'customer_label', group: 'سلة التسوق وإتمام الطلب' },
  { key: 'city_label', group: 'سلة التسوق وإتمام الطلب' },
  { key: 'delivery_city_label', group: 'سلة التسوق وإتمام الطلب' },
  { key: 'address_label', group: 'سلة التسوق وإتمام الطلب' },
  { key: 'address_placeholder', group: 'سلة التسوق وإتمام الطلب' },
  { key: 'order_notes_label', group: 'سلة التسوق وإتمام الطلب' },
  { key: 'order_notes_placeholder', group: 'سلة التسوق وإتمام الطلب' },
  { key: 'cod_label', group: 'سلة التسوق وإتمام الطلب' },
  { key: 'cod_sub', group: 'سلة التسوق وإتمام الطلب' },
  { key: 'bank_transfer_sub', group: 'سلة التسوق وإتمام الطلب' },
  { key: 'order_tg_notified', group: 'سلة التسوق وإتمام الطلب', multiline: true },
  { key: 'order_saved_note', group: 'سلة التسوق وإتمام الطلب', multiline: true },
  { key: 'order_direct_confirm_msg', group: 'سلة التسوق وإتمام الطلب', multiline: true },
  { key: 'tg_follow_order_btn', group: 'سلة التسوق وإتمام الطلب' },
  { key: 'line_follow_order_btn', group: 'سلة التسوق وإتمام الطلب' },
  { key: 'continue_shopping_btn', group: 'سلة التسوق وإتمام الطلب' },
  { key: 'subscriber_question', group: 'سلة التسوق وإتمام الطلب' },
  { key: 'subscriber_id_placeholder', group: 'سلة التسوق وإتمام الطلب' },
  { key: 'subscriber_verify_btn', group: 'سلة التسوق وإتمام الطلب' },
  { key: 'subscriber_discount_label', group: 'سلة التسوق وإتمام الطلب' },
  { key: 'contact_channels_title', group: 'سلة التسوق وإتمام الطلب' },
  { key: 'contact_channels_hint', group: 'سلة التسوق وإتمام الطلب' },
  { key: 'direct_contact_payment_label', group: 'سلة التسوق وإتمام الطلب' },
  { key: 'promo_ends_in', group: 'الكتالوج والمنتجات' },
  { key: 'share_product_btn', group: 'الكتالوج والمنتجات' },
  { key: 'copy_btn', group: 'سلة التسوق وإتمام الطلب' },
  { key: 'copied_btn', group: 'سلة التسوق وإتمام الطلب' },
  { key: 'saved_address_title', group: 'سلة التسوق وإتمام الطلب' },
  { key: 'change_address_btn', group: 'سلة التسوق وإتمام الطلب' },
  { key: 'use_saved_address_btn', group: 'سلة التسوق وإتمام الطلب' },
  { key: 'guest_prefilled_note', group: 'سلة التسوق وإتمام الطلب' },
  { key: 'clear_saved_info_btn', group: 'سلة التسوق وإتمام الطلب' },
  { key: 'privacy_policy_link', group: 'سلة التسوق وإتمام الطلب' },
  { key: 'privacy_consent_store', group: 'سلة التسوق وإتمام الطلب', multiline: true },
  { key: 'subscriber_verified_identity', group: 'سلة التسوق وإتمام الطلب' },
  { key: 'buyer_type_label', group: 'سلة التسوق وإتمام الطلب' },
  { key: 'buyer_subscriber_badge', group: 'سلة التسوق وإتمام الطلب' },
  { key: 'buyer_visitor_badge', group: 'سلة التسوق وإتمام الطلب' },
  { key: 'subscriber_discount_applied_label', group: 'سلة التسوق وإتمام الطلب' },
  { key: 'contact_channel_required_err', group: 'سلة التسوق وإتمام الطلب' },
  { key: 'free_shipping_included_badge', group: 'الكتالوج والمنتجات' },
  { key: 'free_shipping_all_items_note', group: 'سلة التسوق وإتمام الطلب' },
  { key: 'subscriber_verified_ok', group: 'سلة التسوق وإتمام الطلب' },
  { key: 'subscriber_auto_linked_msg', group: 'سلة التسوق وإتمام الطلب' },
  { key: 'subscriber_disabled_err', group: 'سلة التسوق وإتمام الطلب' },
  { key: 'subscriber_not_found_err', group: 'سلة التسوق وإتمام الطلب' },
  { key: 'subscriber_enter_id_err', group: 'سلة التسوق وإتمام الطلب' },
  { key: 'subscriber_discount_disabled_msg', group: 'سلة التسوق وإتمام الطلب' },
  { key: 'subscriber_discount_expired_err', group: 'سلة التسوق وإتمام الطلب' },
  { key: 'subscriber_max_uses_err', group: 'سلة التسوق وإتمام الطلب' },
  { key: 'subscriber_min_order_err', group: 'سلة التسوق وإتمام الطلب' },
  { key: 'subscriber_discount_applied_msg', group: 'سلة التسوق وإتمام الطلب' },
  { key: 'discount_not_applicable_products_err', group: 'سلة التسوق وإتمام الطلب' },
  { key: 'coupon_enter_code_err', group: 'سلة التسوق وإتمام الطلب' },
  { key: 'coupon_invalid_err', group: 'سلة التسوق وإتمام الطلب' },
  { key: 'coupon_expired_err', group: 'سلة التسوق وإتمام الطلب' },
  { key: 'coupon_max_uses_err', group: 'سلة التسوق وإتمام الطلب' },
  { key: 'coupon_min_order_err', group: 'سلة التسوق وإتمام الطلب' },
  { key: 'coupon_applied_msg', group: 'سلة التسوق وإتمام الطلب' },
  { key: 'detail_address_label', group: 'سلة التسوق وإتمام الطلب' },
  { key: 'free_shipping_by_coupon_note', group: 'سلة التسوق وإتمام الطلب' },
  { key: 'free_shipping_by_subscriber_note', group: 'سلة التسوق وإتمام الطلب' },
  { key: 'coupon_free_shipping_applied_msg', group: 'سلة التسوق وإتمام الطلب' },
  { key: 'subscriber_free_shipping_applied_msg', group: 'سلة التسوق وإتمام الطلب' },

  { key: 'mobile_view_slideshow', group: 'الكتالوج والمنتجات' },
  { key: 'mobile_view_compact', group: 'الكتالوج والمنتجات' },
  { key: 'subscriber_welcome_prefix', group: 'الشريط العلوي والتنقل' },
  { key: 'subscriber_welcome_verified_note', group: 'الشريط العلوي والتنقل' },

  // سياسة الخصوصية والشروط
  { key: 'privacy_modal_title', group: 'سياسة الخصوصية والشروط' },
  { key: 'privacy_modal_subtitle', group: 'سياسة الخصوصية والشروط' },
  { key: 'privacy_scope_badge', group: 'سياسة الخصوصية والشروط' },
  { key: 'privacy_custom_note_heading', group: 'سياسة الخصوصية والشروط' },
  { key: 'privacy_sec1_heading', group: 'سياسة الخصوصية والشروط' },
  { key: 'privacy_sec1_body', group: 'سياسة الخصوصية والشروط', multiline: true },
  { key: 'privacy_sec2_heading', group: 'سياسة الخصوصية والشروط' },
  { key: 'privacy_sec2_body', group: 'سياسة الخصوصية والشروط', multiline: true },
  { key: 'privacy_sec3_heading', group: 'سياسة الخصوصية والشروط' },
  { key: 'privacy_sec3_body', group: 'سياسة الخصوصية والشروط', multiline: true },
  { key: 'privacy_sec4_heading', group: 'سياسة الخصوصية والشروط' },
  { key: 'privacy_sec4_body', group: 'سياسة الخصوصية والشروط', multiline: true },
  { key: 'privacy_sec5_heading', group: 'سياسة الخصوصية والشروط' },
  { key: 'privacy_sec5_body', group: 'سياسة الخصوصية والشروط', multiline: true },

  // تتبع الطلبات
  { key: 'orders_title', group: 'تتبع الطلبات' },
  { key: 'orders_subtitle', group: 'تتبع الطلبات' },
  { key: 'order_id_label', group: 'تتبع الطلبات' },
  { key: 'order_phone_label', group: 'تتبع الطلبات' },
  { key: 'track_order_btn', group: 'تتبع الطلبات' },
  { key: 'searching_btn', group: 'تتبع الطلبات' },
  { key: 'search_result_title', group: 'تتبع الطلبات' },
  { key: 'saved_orders_title', group: 'تتبع الطلبات' },
  { key: 'no_saved_orders', group: 'تتبع الطلبات' },
  { key: 'total_label', group: 'تتبع الطلبات' },
  { key: 'status_pending', group: 'تتبع الطلبات' },
  { key: 'status_confirmed', group: 'تتبع الطلبات' },
  { key: 'status_shipped', group: 'تتبع الطلبات' },
  { key: 'status_delivered', group: 'تتبع الطلبات' },
  { key: 'status_cancelled', group: 'تتبع الطلبات' },
];

export const DEFAULT_STORE_UI_TEXTS: Record<string, StoreUiTextEntry> = {
  header_home_portal: { ar: 'البوابة الرئيسية', th: 'หน้าแรกสถาบัน', en: 'Main Portal' },
  nav_store: { ar: 'المنتجات والبرامج', th: 'สินค้าและหลักสูตร', en: 'Products & Programs' },
  nav_orders: { ar: 'تتبع الطلبات', th: 'ติดตามคำสั่งซื้อ', en: 'Track Orders' },
  nav_student_portal: { ar: 'بوابة المشتركين', th: 'พอร์ทัลผู้เรียน', en: 'Subscriber Portal' },
  cart_label: { ar: 'سلة التسوق', th: 'ตะกร้าสินค้า', en: 'Shopping Cart' },
  menu_label: { ar: 'القائمة', th: 'เมนู', en: 'Menu' },
  toast_added_prefix: { ar: 'تمت إضافة', th: 'เพิ่ม', en: 'Added' },
  toast_added_suffix: { ar: 'إلى السلة', th: 'ลงในตะกร้าแล้ว', en: 'to cart' },

  hero_tag_suffix: { ar: 'أدوات أصلية وبرامج متكاملة', th: 'อุปกรณ์แท้และหลักสูตรครบวงจร', en: 'Authentic Supplies & Complete Programs' },
  browse_products_btn: { ar: 'تصفح المنتجات', th: 'เลือกชมสินค้า', en: 'Browse Products' },
  training_programs_btn: { ar: 'البرامج التدريبية', th: 'หลักสูตรอบรม', en: 'Training Programs' },
  feat_shipping_title: { ar: 'تسعيرة شحن لكل مدينة', th: 'ค่าจัดส่งแยกตามพื้นที่', en: 'City-Based Shipping Rates' },
  feat_shipping_desc_prefix: { ar: 'شحن مجاني للطلبات فوق', th: 'จัดส่งฟรีเมื่อสั่งซื้อครบ', en: 'Free shipping on orders over' },
  feat_programs_title: { ar: 'تسويق البرامج الموحد', th: 'สมัครหลักสูตรครบวงจร', en: 'Integrated Course Enrollment' },
  feat_programs_desc: { ar: 'ربط مباشر مع بوابة المشتركين والجدول', th: 'เชื่อมต่อโดยตรงกับพอร์ทัลผู้เรียนและตารางเรียน', en: 'Directly linked to Subscriber Portal & Schedule' },
  feat_tg_title: { ar: 'تأكيد فوري عبر تيليجرام', th: 'ยืนยันทันทีผ่าน Telegram', en: 'Instant Telegram Confirmation' },
  feat_tg_desc: { ar: 'متابعة لحظية للطلبات والمقاعد', th: 'ติดตามคำสั่งซื้อและที่นั่งแบบเรียลไทม์', en: 'Real-time order and seat tracking' },

  catalog_kicker: { ar: 'المنتجات والأدوات', th: 'สินค้าและอุปกรณ์', en: 'Products & Tools' },
  catalog_title: { ar: 'كتالوج مستلزمات الخط والتدريب', th: 'แคตตาล็อกอุปกรณ์คัดลายมือและฝึกอบรม', en: 'Calligraphy & Training Supplies Catalog' },
  search_placeholder: { ar: 'ابحث بالاسم أو الكود...', th: 'ค้นหาด้วยชื่อหรือรหัสสินค้า...', en: 'Search by name or SKU...' },
  sort_featured: { ar: 'المميزة أولاً', th: 'สินค้าแนะนำ', en: 'Featured First' },
  sort_promos: { ar: 'عروض', th: 'โปรโมชัน', en: 'Offers & Promos' },
  sort_price_asc: { ar: 'السعر: الأقل', th: 'ราคา: ต่ำไปสูง', en: 'Price: Low to High' },
  sort_price_desc: { ar: 'السعر: الأعلى', th: 'ราคา: สูงไปต่ำ', en: 'Price: High to Low' },
  sort_favorites: { ar: 'المفضلة', th: 'รายการโปรด', en: 'Favorites' },
  cat_all: { ar: 'الكل', th: 'ทั้งหมด', en: 'All' },
  no_products_found: { ar: 'لا توجد منتجات مطابقة لخيارات البحث الحالية.', th: 'ไม่พบสินค้าที่ตรงกับการค้นหาของคุณ', en: 'No products match your current search filters.' },
  default_category_label: { ar: 'الأدوات والمستلزمات', th: 'อุปกรณ์', en: 'Supplies' },
  favorite_label: { ar: 'المفضلة', th: 'รายการโปรด', en: 'Favorite' },
  out_of_stock: { ar: 'نفدت الكمية', th: 'สินค้าหมด', en: 'Out of Stock' },
  low_stock_prefix: { ar: 'متبقي', th: 'เหลืออีก', en: 'Only' },
  low_stock_suffix: { ar: 'قطع', th: 'ชิ้น', en: 'left' },
  add_to_cart: { ar: 'أضف للسلة', th: 'เพิ่มลงตะกร้า', en: 'Add to Cart' },
  choose_variant: { ar: 'اختر الخيار:', th: 'เลือกตัวเลือก:', en: 'Choose option:' },
  watch_video_btn: { ar: 'شاهد فيديو توضيحي للمنتج', th: 'ดูวิดีโอแนะนำสินค้า', en: 'Watch Product Video' },
  video_modal_title: { ar: 'فيديو توضيحي للمنتج', th: 'วิดีโอแนะนำสินค้า', en: 'Product Video' },
  custom_text_default_label: { ar: 'تخصيص المنتج حسب الطلب (اكتب الاسم أو العبارة)', th: 'ระบุชื่อหรือข้อความที่ต้องการสลัก/พิมพ์', en: 'Custom Personalization (Name or Note)' },
  custom_text_required_err: { ar: 'يرجى كتابة نص التخصيص المطلوب أولاً.', th: 'กรุณากรอกข้อความสำหรับปรับแต่งสินค้าก่อน', en: 'Please enter the required personalization text first.' },
  ask_tg_product: { ar: 'استفسر عن المنتج مباشرة عبر تيليجرام', th: 'สอบถามสินค้าผ่าน Telegram โดยตรง', en: 'Ask about this product via Telegram' },
  close_label: { ar: 'إغلاق', th: 'ปิด', en: 'Close' },
  decrease_qty: { ar: 'إنقاص الكمية', th: 'ลดจำนวน', en: 'Decrease quantity' },
  increase_qty: { ar: 'زيادة الكمية', th: 'เพิ่มจำนวน', en: 'Increase quantity' },

  programs_kicker: { ar: 'البرامج التدريبية والباقات', th: 'หลักสูตรอบรมและแพ็กเกจ', en: 'Training Programs & Bundles' },
  programs_title: { ar: 'التسجيل في الدورات والمسارات المتاحة', th: 'ลงทะเบียนเรียนในหลักสูตรที่เปิดรับสมัคร', en: 'Enroll in Available Courses & Tracks' },
  programs_desc: { ar: 'برامج موحدة ومربوطة مباشرة بسجل المشتركين وتصلك حالة القبول والتفعيل عبر تيليجرام.', th: 'หลักสูตรเชื่อมโยงโดยตรงกับบัญชีผู้เรียน พร้อมแจ้งผลการอนุมัติผ่าน Telegram', en: 'Programs linked directly to subscriber records with instant Telegram activation updates.' },
  format_all: { ar: 'الكل', th: 'ทั้งหมด', en: 'All' },
  format_online_live: { ar: 'عن بُعد مباشر', th: 'เรียนสดออนไลน์', en: 'Live Online' },
  format_in_person: { ar: 'حضوري', th: 'เรียนในสถานที่', en: 'In-Person' },
  format_recorded: { ar: 'مسجل', th: 'เรียนผ่านวิดีโอบันทึก', en: 'Recorded' },
  no_programs_found: { ar: 'لا توجد برامج تدريبية معروضة تحت هذا التصنيف حالياً.', th: 'ยังไม่มีหลักสูตรในหมวดหมู่นี้ในขณะนี้', en: 'No training programs listed under this filter.' },
  free_label: { ar: 'مجاني', th: 'ฟรี', en: 'Free' },
  seats_suffix: { ar: 'مقعد', th: 'ที่นั่ง', en: 'seats' },
  seats_available_suffix: { ar: 'مقعد متاح', th: 'ที่นั่งว่าง', en: 'seats left' },
  seats_full: { ar: 'مكتمل', th: 'เต็มแล้ว', en: 'Full' },
  details_enroll_btn: { ar: 'التفاصيل والتسجيل', th: 'รายละเอียดและสมัครเรียน', en: 'Details & Enroll' },
  flexible_duration: { ar: 'مرن', th: 'ยืดหยุ่น', en: 'Flexible' },
  open_start: { ar: 'مفتوح', th: 'เปิดรับสมัคร', en: 'Open' },
  program_badge_default: { ar: 'برنامج تدريبي', th: 'หลักสูตรอบรม', en: 'Training Program' },
  instructor_prefix: { ar: 'المدرب:', th: 'ผู้สอน:', en: 'Instructor:' },
  program_syllabus_heading: { ar: 'محاور البرنامج التدريبي:', th: 'เนื้อหาหลักสูตร:', en: 'Program Syllabus:' },
  recommended_products_heading: { ar: 'أدوات ومستلزمات مقترحة مع هذا البرنامج:', th: 'อุปกรณ์ที่แนะนำสำหรับหลักสูตรนี้:', en: 'Recommended Supplies for This Program:' },
  enroll_form_title: { ar: 'التسجيل في البرنامج التدريبي', th: 'สมัครเข้าร่วมหลักสูตรอบรม', en: 'Program Registration' },
  enroll_form_subtitle: { ar: 'يرتبط هذا التسجيل مباشرة بسجل المشتركين وتصلك حالة التفعيل عبر تيليجرام.', th: 'การสมัครนี้เชื่อมต่อกับระบบผู้เรียนโดยตรง และจะแจ้งสถานะผ่าน Telegram', en: 'Linked directly to subscriber records with status updates via Telegram.' },
  stage1_free_note: { ar: 'هذا المسار مجاني ويتيح دخولاً فورياً بالمرحلة التمهيدية.', th: 'หลักสูตรนี้ฟรีและสามารถเข้าสู่ขั้นพื้นฐานได้ทันที', en: 'This track is free with instant introductory access.' },
  stage1_free_btn: { ar: 'التسجيل الفوري والدخول للقسم التمهيدي', th: 'สมัครทันทีและเข้าสู่ขั้นพื้นฐาน', en: 'Instant Registration & Access' },
  applicant_new: { ar: 'متقدم جديد', th: 'ผู้สมัครใหม่', en: 'New Applicant' },
  applicant_existing: { ar: 'لدي رقم ID مسبق', th: 'มีรหัสผู้เรียน (ID) อยู่แล้ว', en: 'I have a Subscriber ID' },
  full_name_label: { ar: 'الاسم الكامل للمتدرب *', th: 'ชื่อ-นามสกุลผู้เรียน *', en: 'Full Name *' },
  full_name_placeholder: { ar: 'اكتب اسمك الكامل', th: 'กรอกชื่อ-นามสกุลของคุณ', en: 'Enter your full name' },
  student_id_label: { ar: 'رقم المشترك (ID) *', th: 'รหัสผู้เรียน (ID) *', en: 'Subscriber ID *' },
  phone_label: { ar: 'رقم الجوال *', th: 'เบอร์โทรศัพท์ *', en: 'Mobile Number *' },
  tg_username_label: { ar: 'معرف تيليجرام (اختياري)', th: 'ชื่อผู้ใช้ Telegram (ไม่บังคับ)', en: 'Telegram Username (Optional)' },
  payment_method_label: { ar: 'طريقة السداد', th: 'วิธีการชำระเงิน', en: 'Payment Method' },
  bank_transfer_title: { ar: 'تحويل بنكي', th: 'โอนเงินผ่านธนาคาร', en: 'Bank Transfer' },
  bank_transfer_note: { ar: 'تأكيد سريع للمقعد', th: 'ยืนยันที่นั่งรวดเร็ว', en: 'Fast seat confirmation' },
  pay_at_attendance_title: { ar: 'الدفع عند الحضور / التواصل', th: 'ชำระเมื่อยืนยัน / ติดต่อเจ้าหน้าที่', en: 'Pay Upon Confirmation' },
  pay_at_attendance_note: { ar: 'يُدفع عند التأكيد', th: 'ชำระหลังยืนยันสิทธิ์', en: 'Paid upon confirmation' },
  bank_ref_placeholder: { ar: 'رقم مرجع الحوالة أو اسم المحول (اختياري)', th: 'เลขอ้างอิงการโอนหรือชื่อผู้โอน (ไม่บังคับ)', en: 'Transfer reference or sender name (optional)' },
  notes_label: { ar: 'ملاحظات إضافية (اختياري)', th: 'หมายเหตุเพิ่มเติม (ไม่บังคับ)', en: 'Additional Notes (Optional)' },
  notes_placeholder: { ar: 'استفسار أو الوقت المفضل', th: 'คำถามหรือเวลาที่สะดวก', en: 'Questions or preferred time' },
  submit_enroll_free: { ar: 'تأكيد الطلب', th: 'ยืนยันคำขอ', en: 'Confirm Request' },
  submit_enroll_paid: { ar: 'تأكيد الطلب', th: 'ยืนยันคำขอ', en: 'Confirm Request' },
  submitting_enroll: { ar: 'جاري تسجيل مقعدك...', th: 'กำลังบันทึกการสมัคร...', en: 'Submitting enrollment...' },
  enroll_success_title: { ar: 'تم تسجيل طلب الالتحاق بنجاح', th: 'ส่งคำขอสมัครเรียนเรียบร้อยแล้ว', en: 'Enrollment Request Submitted' },
  ref_number_label: { ar: 'رقم الطلب المرجعي:', th: 'หมายเลขอ้างอิงคำขอ:', en: 'Reference ID:' },
  trainee_label: { ar: 'المتدرب:', th: 'ผู้เรียน:', en: 'Trainee:' },
  program_label: { ar: 'البرنامج:', th: 'หลักสูตร:', en: 'Program:' },
  fees_label: { ar: 'الرسوم:', th: 'ค่าธรรมเนียม:', en: 'Fee:' },
  enroll_tg_notified: { ar: 'تم إرسال إشعار فوري للإدارة عبر تيليجرام، وفور اعتماد الطلب سيُفعّل البرنامج في حسابك مباشرة.', th: 'ระบบได้แจ้งเตือนผู้ดูแลผ่าน Telegram แล้ว เมื่อได้รับการอนุมัติหลักสูตรจะเปิดใช้งานในบัญชีของคุณทันที', en: 'Admin has been notified via Telegram. Once approved, the program activates directly on your account.' },
  enroll_sheet_saved: { ar: 'تم تسجيل طلبك بنجاح، وفور اعتماد الإدارة سيتم تفعيل البرنامج وإصدار رقم دخولك.', th: 'บันทึกคำขอเรียบร้อยแล้ว เมื่อผู้ดูแลอนุมัติ ระบบจะเปิดใช้งานหลักสูตรให้คุณทันที', en: 'Your request is recorded. Once approved by admin, your program access will be activated.' },
  tg_confirm_activation: { ar: 'تواصل عبر تيليجرام لتأكيد التفعيل', th: 'ติดต่อผ่าน Telegram เพื่อยืนยันการเปิดใช้งาน', en: 'Contact on Telegram for Activation' },
  close_back_store: { ar: 'إغلاق والعودة للمتجر', th: 'ปิดและกลับสู่ร้านค้า', en: 'Close & Return to Store' },
  help_box_title: { ar: 'تحتاج مساعدة في اختيار القلم أو البرنامج المناسب؟', th: 'ต้องการคำแนะนำในการเลือกปากกาหรือหลักสูตรหรือไม่?', en: 'Need help choosing the right pen or program?' },
  help_box_desc: { ar: 'فريقنا متاح للرد الفوري عبر تيليجرام ومساعدتك في اختيار الأدوات المناسبة لمستواك.', th: 'ทีมงานของเราพร้อมตอบกลับผ่าน Telegram และแนะนำอุปกรณ์ที่เหมาะกับระดับของคุณ', en: 'Our team is available on Telegram to help you choose tools suited to your level.' },
  help_box_btn: { ar: 'تواصل معنا عبر تيليجرام', th: 'ติดต่อเราผ่าน Telegram', en: 'Chat on Telegram' },

  cart_empty: { ar: 'سلة المشتريات فارغة حالياً.', th: 'ตะกร้าสินค้าของคุณยังว่างอยู่', en: 'Your shopping cart is currently empty.' },
  checkout_title: { ar: 'إتمام الطلب والشحن', th: 'ชำระเงินและจัดส่ง', en: 'Checkout & Shipping' },
  receipt_title: { ar: 'تأكيد الطلب', th: 'ยืนยันคำสั่งซื้อ', en: 'Order Confirmation' },
  receipt_success_heading: { ar: 'تم استلام طلبك بنجاح!', th: 'ได้รับคำสั่งซื้อของคุณเรียบร้อยแล้ว!', en: 'Order Received Successfully!' },
  coupon_question: { ar: 'هل لديك كوبون خصم؟', th: 'มีรหัสส่วนลดหรือไม่?', en: 'Have a promo code?' },
  coupon_apply: { ar: 'تطبيق', th: 'ใช้โค้ด', en: 'Apply' },
  subtotal_label: { ar: 'المجموع الفرعي', th: 'ยอดรวมสินค้า', en: 'Subtotal' },
  coupon_discount_label: { ar: 'خصم الكوبون', th: 'ส่วนลดคูปอง', en: 'Coupon Discount' },
  delivery_fee_label: { ar: 'رسوم التوصيل', th: 'ค่าจัดส่ง', en: 'Delivery Fee' },
  free_shipping_add_prefix: { ar: 'أضف منتجات بقيمة', th: 'เพิ่มสินค้าอีก', en: 'Add' },
  free_shipping_add_suffix: { ar: 'للحصول على شحن مجاني!', th: 'เพื่อรับสิทธิ์ส่งฟรี!', en: 'more for free shipping!' },
  final_total_label: { ar: 'الإجمالي النهائي', th: 'ยอดรวมสุทธิ', en: 'Total' },
  proceed_checkout_btn: { ar: 'متابعة لإتمام الطلب', th: 'ดำเนินการสั่งซื้อ', en: 'Proceed to Checkout' },
  back_to_cart_btn: { ar: 'رجوع للسلة', th: 'กลับไปที่ตะกร้า', en: 'Back to Cart' },
  confirm_send_order_btn: { ar: 'تأكيد وإرسال الطلب', th: 'ยืนยันและส่งคำสั่งซื้อ', en: 'Place Order' },
  sending_order: { ar: 'جاري إرسال الطلب...', th: 'กำลังส่งคำสั่งซื้อ...', en: 'Submitting order...' },
  customer_label: { ar: 'العميل:', th: 'ผู้สั่งซื้อ:', en: 'Customer:' },
  city_label: { ar: 'المدينة:', th: 'เมือง:', en: 'City:' },
  delivery_city_label: { ar: 'المدينة ومنطقة التوصيل *', th: 'เมือง / เขตจัดส่ง *', en: 'Delivery City / Zone *' },
  address_label: { ar: 'العنوان التفصيلي *', th: 'ที่อยู่จัดส่งโดยละเอียด *', en: 'Detailed Address *' },
  address_placeholder: { ar: 'الحي، اسم الشارع، أقرب معلم', th: 'แขวง/ตำบล ถนน จุดสังเกต', en: 'District, street, nearest landmark' },
  order_notes_label: { ar: 'ملاحظات الطلب (اختياري)', th: 'หมายเหตุคำสั่งซื้อ (ไม่บังคับ)', en: 'Order Notes (Optional)' },
  order_notes_placeholder: { ar: 'ملاحظات للمندوب أو تغليف خاص', th: 'ข้อความถึงผู้จัดส่งหรือการห่อพิเศษ', en: 'Delivery notes or gift wrapping' },
  cod_label: { ar: 'الدفع عند الاستلام', th: 'เก็บเงินปลายทาง', en: 'Cash on Delivery' },
  cod_sub: { ar: 'نقداً للمندوب', th: 'ชำระเงินสดเมื่อรับของ', en: 'Cash to courier' },
  bank_transfer_sub: { ar: 'تحويل بنكي', th: 'โอนเงินผ่านธนาคาร', en: 'Bank Transfer' },
  order_tg_notified: { ar: 'تم إرسال إشعار فوري للإدارة عبر تيليجرام، ويمكنك متابعة حالة الشحن من تبويب «تتبع الطلبات» في أي وقت.', th: 'ส่งการแจ้งเตือนถึงผู้ดูแลผ่าน Telegram แล้ว คุณสามารถติดตามสถานะการจัดส่งได้ที่หน้า «ติดตามคำสั่งซื้อ»', en: 'Admin has been notified on Telegram. Track your shipment anytime under Track Orders.' },
  order_saved_note: { ar: 'تم حفظ الطلب في سجل طلباتك، ويمكنك متابعة حالته في أي وقت عبر رقم الطلب ورقم الجوال.', th: 'บันทึกคำสั่งซื้อเรียบร้อยแล้ว สามารถติดตามสถานะได้ทุกเมื่อด้วยเลขคำสั่งซื้อและเบอร์โทร', en: 'Order saved! You can track it anytime using your Order ID and phone number.' },
  order_direct_confirm_msg: { ar: 'تم إرسال إشعار فوري للإدارة ونشكرك على ثقتك في منتجاتنا وسوف نتواصل معك إن شاء الله، ويمكنك متابعة حالة الشحن من تبويب «تتبع الطلبات» في أي وقت.', th: 'ส่งการแจ้งเตือนไปยังผู้ดูแลเรียบร้อยแล้ว ขอขอบคุณที่ไว้วางใจในสินค้าของเรา ทีมงานจะติดต่อกลับหาคุณโดยเร็ว และคุณสามารถติดตามสถานะการจัดส่งได้จากแท็บ «ติดตามคำสั่งซื้อ» ได้ตลอดเวลา', en: 'An instant notification has been sent to our team. Thank you for trusting our products — we will contact you soon, and you can track your shipment anytime from the Track Orders tab.' },
  tg_follow_order_btn: { ar: 'تواصل تيليغرام الإدارة', th: 'ติดต่อแอดมินทาง Telegram', en: 'Contact Admin on Telegram' },
  line_follow_order_btn: { ar: 'تواصل لاين (LINE) الإدارة', th: 'ติดต่อแอดมินทาง LINE', en: 'Contact Admin on LINE' },
  continue_shopping_btn: { ar: 'متابعة التسوق', th: 'เลือกซื้อสินค้าต่อ', en: 'Continue Shopping' },
  subscriber_question: { ar: 'هل أنت مشترك في برامجنا التدريبية؟ سجل رقمك هنا', th: 'คุณเป็นนักเรียนในหลักสูตรของเราหรือไม่? ใส่รหัสสมาชิกที่นี่', en: 'Enrolled in our training programs? Enter your ID here' },
  subscriber_id_placeholder: { ar: 'رقم المشترك (مثال: 1001234)', th: 'รหัสผู้เรียน (เช่น 1001234)', en: 'Student ID (e.g. 1001234)' },
  subscriber_verify_btn: { ar: 'تحقق', th: 'ตรวจสอบ', en: 'Verify' },
  subscriber_discount_label: { ar: 'خصم المشتركين', th: 'ส่วนลดสำหรับสมาชิก', en: 'Subscriber Discount' },
  contact_channels_title: { ar: 'قنوات التواصل لاستلام التأكيد وترتيب السداد *', th: 'ช่องทางติดต่อเพื่อยืนยันและนัดชำระเงิน *', en: 'Contact Channels for Confirmation & Payment *' },
  contact_channels_hint: { ar: 'اختر قناة تواصل واحدة على الأقل (LINE أو واتساب أو تيليغرام أو فيسبوك) وسجل المعرف بشكل صحيح.', th: 'เลือกอย่างน้อย 1 ช่องทางติดต่อ (LINE, WhatsApp, Telegram หรือ Facebook) และกรอกข้อมูลให้ถูกต้อง', en: 'Select at least one contact channel (LINE, WhatsApp, Telegram, or Facebook) and enter a valid handle.' },
  direct_contact_payment_label: { ar: 'ترتيب السداد عبر التواصل المباشر مع الإدارة', th: 'นัดชำระเงินโดยตรงกับแอดมิน', en: 'Direct Payment Coordination with Admin' },
  promo_ends_in: { ar: 'ينتهي العرض خلال', th: 'โปรโมชันสิ้นสุดใน', en: 'Offer ends in' },
  share_product_btn: { ar: 'نسخ رابط المنتج', th: 'คัดลอกลิงก์สินค้า', en: 'Copy Product Link' },
  copy_btn: { ar: 'نسخ', th: 'คัดลอก', en: 'Copy' },
  copied_btn: { ar: 'تم النسخ', th: 'คัดลอกแล้ว', en: 'Copied' },
  saved_address_title: { ar: 'عنوانك المحفوظ للشحن:', th: 'ที่อยู่จัดส่งที่บันทึกไว้:', en: 'Your Saved Shipping Address:' },
  change_address_btn: { ar: 'تغيير العنوان', th: 'เปลี่ยนที่อยู่', en: 'Change Address' },
  use_saved_address_btn: { ar: 'استخدام العنوان المحفوظ', th: 'ใช้ที่อยู่ที่บันทึกไว้', en: 'Use Saved Address' },
  guest_prefilled_note: { ar: 'تم تعبئة بياناتك تلقائياً من طلبك السابق', th: 'กรอกข้อมูลของคุณอัตโนมัติจากคำสั่งซื้อก่อนหน้า', en: 'Pre-filled from your previous order' },
  clear_saved_info_btn: { ar: 'مسح البيانات المحفوظة', th: 'ล้างข้อมูลที่บันทึกไว้', en: 'Clear Saved Info' },
  privacy_policy_link: { ar: 'سياسة الخصوصية والشروط', th: 'นโยบายความเป็นส่วนตัวและเงื่อนไข', en: 'Privacy Policy & Terms' },
  privacy_consent_store: { ar: 'بإرسال الطلب، أنت توافق على معالجة بيانات التواصل والتوصيل لتنفيذ طلبك فقط وفقاً لـ', th: 'การส่งคำสั่งซื้อถือว่าคุณยินยอมให้ใช้ข้อมูลติดต่อและที่อยู่เพื่อจัดส่งคำสั่งซื้อของคุณเท่านั้น ตาม', en: 'By placing this order, you agree to our use of your contact & shipping details solely to fulfill your order per our' },
  subscriber_verified_identity: { ar: 'مشترك موثق — تُستخدم بيانات اتصالك المسجلة في النظام تلقائياً', th: 'ยืนยันสมาชิกแล้ว — ระบบใช้ข้อมูลติดต่อที่ลงทะเบียนไว้โดยอัตโนมัติ', en: 'Verified subscriber — your registered contact info is applied automatically' },
  buyer_type_label: { ar: 'نوع المشتري:', th: 'ประเภทผู้ซื้อ:', en: 'Buyer Type:' },
  buyer_subscriber_badge: { ar: 'مشترك مسجل', th: 'สมาชิกที่ลงทะเบียน', en: 'Verified Subscriber' },
  buyer_visitor_badge: { ar: 'زائر', th: 'ผู้เยี่ยมชม', en: 'Guest' },
  subscriber_discount_applied_label: { ar: 'خصم المشتركين', th: 'ส่วนลดสมาชิก', en: 'Subscriber Discount' },
  contact_channel_required_err: { ar: 'يرجى اختيار قناة تواصل واحدة على الأقل وإدخال المعرف الصحيح.', th: 'กรุณาเลือกช่องทางติดต่ออย่างน้อย 1 ช่องทางและกรอกข้อมูลให้ถูกต้อง', en: 'Please select at least one contact channel and enter a valid handle.' },
  free_shipping_included_badge: { ar: 'شامل التوصيل', th: 'รวมค่าจัดส่งฟรี', en: 'Free Shipping' },
  free_shipping_all_items_note: { ar: 'كل منتجات سلتك شاملة التوصيل المجاني!', th: 'สินค้าทั้งหมดในตะกร้าของคุณส่งฟรีแล้ว!', en: 'All items in your cart include free shipping!' },
  subscriber_verified_ok: { ar: 'تم التحقق من اشتراكك بنجاح.', th: 'ยืนยันสมาชิกเรียบร้อยแล้ว', en: 'Subscription verified successfully.' },
  subscriber_auto_linked_msg: { ar: 'تم ربط اشتراكك تلقائياً.', th: 'เชื่อมต่อบัญชีสมาชิกโดยอัตโนมัติแล้ว', en: 'Subscription linked automatically.' },
  subscriber_disabled_err: { ar: 'هذا الحساب معطّل حالياً ولا يستحق خصم المشتركين.', th: 'บัญชีนี้ถูกระงับชั่วคราว ไม่สามารถรับส่วนลดสมาชิกได้', en: 'This account is currently inactive and ineligible for subscriber discount.' },
  subscriber_not_found_err: { ar: 'رقم المشترك غير موجود في سجلات البرامج التدريبية.', th: 'ไม่พบรหัสสมาชิกนี้ในระบบหลักสูตรฝึกอบรม', en: 'Subscriber ID was not found in training records.' },
  subscriber_enter_id_err: { ar: 'يرجى إدخال رقم المشترك أولاً.', th: 'กรุณากรอกรหัสสมาชิกก่อน', en: 'Please enter your subscriber ID first.' },
  subscriber_discount_disabled_msg: { ar: 'تم التحقق من رقم المشترك، ولكن خصم المشتركين غير مفعّل حالياً في المتجر.', th: 'ยืนยันรหัสสมาชิกแล้ว แต่ส่วนลดสมาชิกยังไม่เปิดใช้งานในขณะนี้', en: 'Subscriber verified, though subscriber discount is currently disabled.' },
  subscriber_discount_expired_err: { ar: 'انتهت مدة عرض خصم المشتركين.', th: 'โปรโมชันส่วนลดสมาชิกหมดอายุแล้ว', en: 'Subscriber discount offer has expired.' },
  subscriber_max_uses_err: { ar: 'لقد استنفدت الحد الأقصى لاستخدام خصم المشتركين المسموح لحسابك', th: 'คุณใช้สิทธิ์ส่วนลดสมาชิกครบจำนวนสูงสุดที่อนุญาตแล้ว', en: 'You have reached the maximum allowed uses for subscriber discount' },
  subscriber_min_order_err: { ar: 'تم التحقق من اشتراكك! الحد الأدنى لتطبيق خصم المشتركين هو', th: 'ยืนยันสมาชิกแล้ว! ยอดขั้นต่ำสำหรับรับส่วนลดคือ', en: 'Subscriber verified! Minimum spend for this discount is' },
  subscriber_discount_applied_msg: { ar: 'تم التحقق من الاشتراك وتطبيق خصم المشتركين', th: 'ยืนยันสมาชิกและใช้ส่วนลดสมาชิกแล้ว', en: 'Subscriber verified & discount applied' },
  discount_not_applicable_products_err: { ar: 'هذا الخصم مخصص لمنتجات محددة غير موجودة في سلتك الحالية.', th: 'ส่วนลดนี้ใช้ได้เฉพาะสินค้าที่กำหนดซึ่งยังไม่มีในตะกร้าของคุณ', en: 'This discount applies only to specific products not in your cart.' },
  coupon_enter_code_err: { ar: 'يرجى إدخال كود الكوبون.', th: 'กรุณากรอกรหัสคูปอง', en: 'Please enter a coupon code.' },
  coupon_invalid_err: { ar: 'كود الخصم غير صالح أو متوقف.', th: 'รหัสส่วนลดไม่ถูกต้องหรือถูกปิดใช้งาน', en: 'Invalid or inactive promo code.' },
  coupon_expired_err: { ar: 'انتهت صلاحية هذا الكوبون.', th: 'คูปองนี้หมดอายุแล้ว', en: 'This promo code has expired.' },
  coupon_max_uses_err: { ar: 'تم استنفاد الحد الأقصى لاستخدام الكوبون.', th: 'คูปองนี้ถูกใช้ครบจำนวนสิทธิ์แล้ว', en: 'This promo code has reached its usage limit.' },
  coupon_min_order_err: { ar: 'الحد الأدنى لتطبيق الكوبون هو', th: 'ยอดขั้นต่ำสำหรับใช้คูปองนี้คือ', en: 'Minimum spend required for this coupon is' },
  coupon_applied_msg: { ar: 'تم تطبيق خصم', th: 'ใช้ส่วนลดแล้ว', en: 'Discount applied' },
  detail_address_label: { ar: 'العنوان:', th: 'ที่อยู่:', en: 'Address:' },
  free_shipping_by_coupon_note: { ar: 'تم تطبيق التوصيل المجاني عبر الكوبون!', th: 'ใช้สิทธิ์ส่งฟรีจากคูปองแล้ว!', en: 'Free shipping applied via coupon!' },
  free_shipping_by_subscriber_note: { ar: 'تم تطبيق التوصيل المجاني لخصم المشتركين!', th: 'ใช้สิทธิ์ส่งฟรีสำหรับสมาชิกแล้ว!', en: 'Free shipping applied via subscriber benefit!' },
  coupon_free_shipping_applied_msg: { ar: 'تم تفعيل التوصيل المجاني بالكوبون', th: 'ใช้สิทธิ์ส่งฟรีจากคูปองแล้ว', en: 'Free shipping coupon applied' },
  subscriber_free_shipping_applied_msg: { ar: 'تم التحقق من الاشتراك وتفعيل التوصيل المجاني', th: 'ยืนยันสมาชิกและเปิดสิทธิ์ส่งฟรีแล้ว', en: 'Subscriber verified & free shipping applied' },

  mobile_view_slideshow: { ar: 'عرض سلايد شو', th: 'สไลด์โชว์', en: 'Slideshow' },
  mobile_view_compact: { ar: 'قائمة مضغوطة', th: 'รายการย่อ', en: 'Compact List' },
  subscriber_welcome_prefix: { ar: 'مرحباً', th: 'ยินดีต้อนรับ', en: 'Welcome' },
  subscriber_welcome_verified_note: {
    ar: 'تم ربط حسابك وتفعيل مزايا المشتركين تلقائياً',
    th: 'เชื่อมต่อบัญชีสมาชิกและเปิดใช้สิทธิพิเศษอัตโนมัติแล้ว',
    en: 'Account linked — subscriber benefits apply automatically',
  },

  privacy_modal_title: {
    ar: 'سياسة الخصوصية وحماية البيانات الشخصية والشروط',
    th: 'นโยบายความเป็นส่วนตัว การคุ้มครองข้อมูล (PDPA) และเงื่อนไขบริการ',
    en: 'Privacy Policy (PDPA) & Service Terms',
  },
  privacy_modal_subtitle: {
    ar: 'متوافقة مع قانون حماية البيانات الشخصية التايلاندي (PDPA) ومعايير حماية المستهلك',
    th: 'สอดคล้องกับ พ.ร.บ. คุ้มครองข้อมูลส่วนบุคคล (PDPA) และมาตรฐาน สคบ. แห่งประเทศไทย',
    en: 'Compliant with Thailand Personal Data Protection Act (PDPA) & consumer protection standards',
  },
  privacy_scope_badge: {
    ar: 'تشمل المتجر الإلكتروني وبرامج التدريب معاً',
    th: 'ครอบคลุมทั้งร้านค้าออนไลน์และหลักสูตรฝึกอบรม',
    en: 'Covers both the Online Store & Training Programs',
  },
  privacy_custom_note_heading: {
    ar: 'ملاحظات إضافية من الإدارة:',
    th: 'ประกาศเพิ่มเติมจากผู้ดูแลระบบ:',
    en: 'Additional Notice from Administration:',
  },
  privacy_sec1_heading: {
    ar: '1. البيانات التي نجمعها والغرض منها',
    th: '1. ข้อมูลที่จัดเก็บและวัตถุประสงค์การใช้งาน',
    en: '1. Information We Collect & Purpose',
  },
  privacy_sec1_body: {
    ar: 'في المتجر الإلكتروني: نجمع الاسم، رقم الجوال، قنوات التواصل (LINE / تيليغرام / واتساب / فيسبوك)، المدينة وعنوان الشحن فقط لتجهيز الطلبات وتوصيلها والتواصل معك حول حالة الطلب أو خدمة ما بعد البيع.\nفي البرامج التدريبية: نجمع بيانات استمارة التسجيل، معلومات التواصل، والتدريبات والملفات الصوتية أو الخطية المرسلة من المشترك فقط لغرض القبول في البرامج، المتابعة التعليمية، وتقديم التصحيح والملاحظات.',
    th: 'สำหรับร้านค้าออนไลน์: เราจัดเก็บชื่อ เบอร์โทรศัพท์ ช่องทางติดต่อ (LINE / Telegram / WhatsApp / Facebook) เมืองและที่อยู่จัดส่ง เพื่อดำเนินการจัดเตรียมสินค้า จัดส่ง และประสานงานคำสั่งซื้อเท่านั้น\nสำหรับหลักสูตรฝึกอบรม: เราจัดเก็บข้อมูลใบสมัคร ช่องทางติดต่อ รวมถึงผลงานเขียนและไฟล์เสียงฝึกปฏิบัติ เพื่อใช้ในการพิจารณาสมัครเรียน ติดตามผลการเรียน และตรวจแก้คำตอบให้ผู้เรียนเท่านั้น',
    en: 'Online Store: We collect your name, phone number, contact channels (LINE / Telegram / WhatsApp / Facebook), delivery city, and shipping address strictly to process, ship, and support your orders.\nTraining Programs: We collect enrollment application details, contact handles, and submitted writing/audio practice solely for program admission, instructor feedback, and study progress.',
  },
  privacy_sec2_heading: {
    ar: '2. سرية البيانات وعدم مشاركتها',
    th: '2. การรักษาความลับและการไม่เปิดเผยข้อมูล',
    en: '2. Data Confidentiality & Third Parties',
  },
  privacy_sec2_body: {
    ar: 'تُحفظ بيانات المشتركين والعملاء في سجلات النظام المعتمدة ولا يتم بيعها أو مشاركتها أو تأجيرها لأي جهة خارجية لأغراض تسويقية أو إعلانية. تُستخدم أرقام الهواتف أو العناوين فقط مع شركة الشحن عند تسليم طلبك الفعلي.',
    th: 'ข้อมูลทั้งหมดถูกเก็บรักษาอย่างปลอดภัย ไม่มีการจำหน่าย แลกเปลี่ยน หรือส่งต่อให้บุคคลภายนอกเพื่อการตลาด ข้อมูลที่อยู่และเบอร์โทรจะใช้ร่วมกับผู้ให้บริการขนส่งเฉพาะเท่าที่จำเป็นสำหรับการจัดส่งพัสดุของคุณ',
    en: 'Your personal records are never sold, rented, or shared with outside marketers. Delivery address and phone details are used only as required to coordinate parcel delivery with couriers.',
  },
  privacy_sec3_heading: {
    ar: '3. حفظ العناوين وتفضيلات المتصفح',
    th: '3. การบันทึกที่อยู่และข้อมูลอำนวยความสะดวก',
    en: '3. Saved Address & Browser Convenience',
  },
  privacy_sec3_body: {
    ar: 'لتسهيل إعادة الطلب لاحقاً، قد يحفظ النظام عنوان التوصيل للمشترك الموثق في سجله السحابي، كما يحفظ بيانات آخر طلب للزائر محلياً على متصفحه مع إمكانية تعديلها أو مسحها في أي وقت بضطة زر.',
    th: 'เพื่อความสะดวกในการสั่งซื้อครั้งถัดไป ระบบอาจบันทึกที่อยู่จัดส่งของสมาชิกที่ยืนยันตัวตนแล้ว รวมถึงบันทึกข้อมูลผู้สั่งซื้อชั่วคราวบนเบราว์เซอร์ของคุณ ซึ่งคุณสามารถแก้ไขหรือลบออกได้ทุกเมื่อ',
    en: 'For faster repeat checkout, verified subscribers can reuse their saved delivery address while guest details are stored locally in your own browser and can be edited or cleared at any time.',
  },
  privacy_sec4_heading: {
    ar: '4. الاستبدال، التلف، وسياسة الخدمة',
    th: '4. เงื่อนไขการเปลี่ยนคืนและสินค้าสั่งทำพิเศษ',
    en: '4. Replacements & Custom Personalization Terms',
  },
  privacy_sec4_body: {
    ar: 'في حال وصول منتج تالف أو مختلف عن الطلب، نلتزم بالاستبدال أو التعويض العادل خلال 7 أيام من تاريخ الاستلام بعد التواصل مع الإدارة وإرسال صورة واضحة. المنتجات المخصصة حسب الطلب (التي تحتوي على كتابة اسم أو عبارة خاصة) غير قابلة للإرجاع إلا في حال وجود عيب مصنعي أو خطأ في التنفيذ.',
    th: 'หากสินค้าเสียหายระหว่างขนส่งหรือไม่ตรงตามคำสั่งซื้อ กรุณาติดต่อแอดมินพร้อมภาพถ่ายภายใน 7 วันหลังได้รับสินค้าเพื่อเปลี่ยนใหม่ สำหรับสินค้าสั่งทำพิเศษ (เช่น สลักชื่อหรือข้อความเฉพาะบุคคล) ขอสงวนสิทธิ์งดรับคืน ยกเว้นกรณีเกิดความผิดพลาดจากการผลิต',
    en: 'If an item arrives damaged or incorrect, contact support with clear photos within 7 days of delivery for a fair replacement. Custom-personalized items (with requested names or custom text) are final sale unless defective or crafted inaccurately.',
  },
  privacy_sec5_heading: {
    ar: '5. حقوقك (الاطلاع، التصحيح، الحذف)',
    th: '5. สิทธิของเจ้าของข้อมูล (PDPA)',
    en: '5. Your Data Rights',
  },
  privacy_sec5_body: {
    ar: 'يحق لك في أي وقت طلب الاطلاع على بياناتك المسجلة لدينا أو تعديلها أو حذفها أو سحب موافقتك على التواصل عبر مراسلة الإدارة مباشرة عبر قنوات الدعم الرسمية في تيليغرام أو لاين (LINE).',
    th: 'คุณมีสิทธิขอดู แก้ไข หรือขอให้ลบข้อมูลส่วนบุคคลของคุณ รวมถึงถอนความยินยอมได้ตลอดเวลาโดยติดต่อทีมงานผ่านช่องทาง Telegram หรือ LINE อย่างเป็นทางการ',
    en: 'You may request access, correction, or deletion of your personal data at any time by contacting administration via our official Telegram or LINE support channels.',
  },

  orders_title: { ar: 'تتبع الطلبات وطلباتي', th: 'ติดตามคำสั่งซื้อและรายการของฉัน', en: 'Track Orders & My Orders' },
  orders_subtitle: { ar: 'استعلم عن حالة طلبك مباشرة من قاعدة البيانات عبر رقم الطلب ورقم الجوال.', th: 'ตรวจสอบสถานะคำสั่งซื้อจากฐานข้อมูลโดยตรงด้วยรหัสคำสั่งซื้อและเบอร์โทรศัพท์', en: 'Check your order status directly using your Order ID and mobile number.' },
  order_id_label: { ar: 'رقم الطلب', th: 'รหัสคำสั่งซื้อ', en: 'Order ID' },
  order_phone_label: { ar: 'رقم الجوال المستخدم في الطلب', th: 'เบอร์โทรศัพท์ที่ใช้สั่งซื้อ', en: 'Phone Used in Order' },
  track_order_btn: { ar: 'تتبع الطلب', th: 'ค้นหาคำสั่งซื้อ', en: 'Track Order' },
  searching_btn: { ar: 'جاري البحث...', th: 'กำลังค้นหา...', en: 'Searching...' },
  search_result_title: { ar: 'نتيجة البحث', th: 'ผลการค้นหา', en: 'Search Result' },
  saved_orders_title: { ar: 'طلباتي المحفوظة على هذا الجهاز', th: 'คำสั่งซื้อที่บันทึกไว้บนอุปกรณ์นี้', en: 'Orders Saved on This Device' },
  no_saved_orders: { ar: 'لم تقم بإرسال أي طلبات من هذا المتصفح بعد.', th: 'คุณยังไม่ได้สั่งซื้อจากเบราว์เซอร์นี้', en: 'No orders placed from this browser yet.' },
  total_label: { ar: 'الإجمالي:', th: 'รวมทั้งหมด:', en: 'Total:' },
  status_pending: { ar: 'قيد المراجعة', th: 'รอตรวจสอบ', en: 'Pending Review' },
  status_confirmed: { ar: 'تم التأكيد', th: 'ยืนยันแล้ว', en: 'Confirmed' },
  status_shipped: { ar: 'جاري التوصيل', th: 'กำลังจัดส่ง', en: 'Shipped' },
  status_delivered: { ar: 'تم التسليم', th: 'จัดส่งสำเร็จ', en: 'Delivered' },
  status_cancelled: { ar: 'ملغي', th: 'ยกเลิกแล้ว', en: 'Cancelled' },
};

export function parseStoreUiTranslations(rawJson?: string): Record<string, StoreUiTextEntry> {
  const merged: Record<string, StoreUiTextEntry> = {};
  for (const key of Object.keys(DEFAULT_STORE_UI_TEXTS)) {
    merged[key] = { ...DEFAULT_STORE_UI_TEXTS[key] };
  }
  if (rawJson && rawJson.trim().startsWith('{')) {
    try {
      const parsed = JSON.parse(rawJson) as Record<string, Partial<StoreUiTextEntry>>;
      for (const [k, v] of Object.entries(parsed)) {
        if (!v || typeof v !== 'object') continue;
        const base = merged[k] || { ar: '', th: '', en: '' };
        merged[k] = {
          ar: v.ar !== undefined ? String(v.ar) : base.ar,
          th: v.th !== undefined ? String(v.th) : base.th,
          en: v.en !== undefined ? String(v.en) : base.en,
        };
      }
    } catch {}
  }
  return merged;
}

export function getStoreUiText(
  settings: Pick<StoreSettings, 'ui_translations_json'> | undefined,
  key: string,
  lang: SupportedLang,
  fallback?: string
): string {
  const dict = parseStoreUiTranslations(settings?.ui_translations_json);
  const entry = dict[key] || DEFAULT_STORE_UI_TEXTS[key];
  if (!entry) return fallback || '';
  if (lang === 'th') return (entry.th || entry.ar || fallback || '').trim();
  if (lang === 'en') return (entry.en || entry.ar || fallback || '').trim();
  return (entry.ar || fallback || '').trim();
}

export function getLocalizedStoreSetting(
  settings: StoreSettings,
  field: 'store_name' | 'store_tagline' | 'announcement_text',
  lang: SupportedLang
): string {
  const arVal = String(settings[field] || '').trim();
  if (lang === 'th') {
    const thMap: Record<typeof field, string | undefined> = {
      store_name: settings.store_name_th,
      store_tagline: settings.store_tagline_th,
      announcement_text: settings.announcement_text_th,
    };
    return String(thMap[field] || '').trim() || arVal;
  }
  if (lang === 'en') {
    const enMap: Record<typeof field, string | undefined> = {
      store_name: settings.store_name_en,
      store_tagline: settings.store_tagline_en,
      announcement_text: settings.announcement_text_en,
    };
    return String(enMap[field] || '').trim() || arVal;
  }
  return arVal;
}

export function getLocalizedStoreCategoryName(cat: StoreCategory | undefined, lang: SupportedLang): string {
  if (!cat) return '';
  if (lang === 'th') return (cat.name_th || '').trim() || cat.name;
  if (lang === 'en') return (cat.name_en || '').trim() || cat.name;
  return cat.name;
}

export function getLocalizedStoreProductName(prod: StoreProduct, lang: SupportedLang): string {
  if (lang === 'th') return (prod.name_th || '').trim() || prod.name;
  if (lang === 'en') return (prod.name_en || '').trim() || prod.name;
  return prod.name;
}

export function getLocalizedStoreProductDesc(prod: StoreProduct, lang: SupportedLang): string {
  if (lang === 'th') return (prod.description_th || '').trim() || prod.description;
  if (lang === 'en') return (prod.description_en || '').trim() || prod.description;
  return prod.description;
}

export function getLocalizedStoreProductCustomLabel(
  prod: StoreProduct,
  settings: Pick<StoreSettings, 'ui_translations_json'> | undefined,
  lang: SupportedLang
): string {
  const ar = (prod.custom_text_label || '').trim();
  if (lang === 'th') {
    const th = (prod.custom_text_label_th || '').trim();
    if (th) return th;
    if (ar) return ar;
  }
  if (lang === 'en') {
    const en = (prod.custom_text_label_en || '').trim();
    if (en) return en;
    if (ar) return ar;
  }
  return ar || getStoreUiText(settings, 'custom_text_default_label', lang);
}

export function getLocalizedStoreVariantLabel(
  variant: StoreProductVariantOption | undefined,
  lang: SupportedLang
): string {
  if (!variant) return '';
  if (lang === 'th') return (variant.label_th || '').trim() || variant.label;
  if (lang === 'en') return (variant.label_en || '').trim() || variant.label;
  return variant.label;
}

export function getLocalizedCustomOptionLabel(
  opt: StoreProductCustomOption | undefined,
  lang: SupportedLang
): string {
  if (!opt) return '';
  if (lang === 'th') return (opt.label_th || '').trim() || opt.label;
  if (lang === 'en') return (opt.label_en || '').trim() || opt.label;
  return opt.label;
}

export function getLocalizedCustomOptionNote(
  opt: StoreProductCustomOption | undefined,
  lang: SupportedLang
): string {
  if (!opt) return '';
  if (lang === 'th') return (opt.note_th || '').trim() || (opt.note || '').trim();
  if (lang === 'en') return (opt.note_en || '').trim() || (opt.note || '').trim();
  return (opt.note || '').trim();
}

export function getLocalizedStoreBannerTitle(banner: StoreBanner, lang: SupportedLang): string {
  if (lang === 'th') return (banner.title_th || '').trim() || banner.title;
  if (lang === 'en') return (banner.title_en || '').trim() || banner.title;
  return banner.title;
}

export function getLocalizedStoreBannerSubtitle(banner: StoreBanner, lang: SupportedLang): string {
  if (lang === 'th') return (banner.subtitle_th || '').trim() || banner.subtitle;
  if (lang === 'en') return (banner.subtitle_en || '').trim() || banner.subtitle;
  return banner.subtitle;
}

export function getLocalizedStoreBannerPrimaryBtn(
  banner: StoreBanner | undefined,
  settings: StoreSettings,
  lang: SupportedLang
): string {
  if (banner) {
    if (lang === 'th' && banner.primary_btn_label_th?.trim()) return banner.primary_btn_label_th.trim();
    if (lang === 'en' && banner.primary_btn_label_en?.trim()) return banner.primary_btn_label_en.trim();
    if (banner.primary_btn_label?.trim()) return banner.primary_btn_label.trim();
  }
  return getStoreUiText(settings, 'browse_products_btn', lang);
}

export function getLocalizedStoreBannerSecondaryBtn(
  banner: StoreBanner | undefined,
  settings: StoreSettings,
  lang: SupportedLang
): string {
  if (banner) {
    if (lang === 'th' && banner.secondary_btn_label_th?.trim()) return banner.secondary_btn_label_th.trim();
    if (lang === 'en' && banner.secondary_btn_label_en?.trim()) return banner.secondary_btn_label_en.trim();
    if (banner.secondary_btn_label?.trim()) return banner.secondary_btn_label.trim();
  }
  return getStoreUiText(settings, 'training_programs_btn', lang);
}

export function getLocalizedStoreCityName(city: StoreCityZone, lang: SupportedLang): string {
  if (lang === 'th') return (city.name_th || '').trim() || city.name;
  if (lang === 'en') return (city.name_en || '').trim() || city.name;
  return city.name;
}

export function getLocalizedStoreCityDays(city: StoreCityZone, lang: SupportedLang): string {
  if (lang === 'th') return (city.estimated_days_th || '').trim() || city.estimated_days;
  if (lang === 'en') return (city.estimated_days_en || '').trim() || city.estimated_days;
  return city.estimated_days;
}
