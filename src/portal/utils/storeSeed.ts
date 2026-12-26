import type {
  StoreBanner,
  StoreCategory,
  StoreCityZone,
  StoreCoupon,
  StoreFeatureCard,
  StoreProduct,
  StorePublicData,
  StoreSettings,
  StoreSubscriberDiscountConfig,
} from '../bridge/types';









const heroCalligraphyAtelierImg = '';
const heroNukhbaBannerImg = '';
const prodAharPaperImg = '';
const prodBambooQalamImg = '';
const prodCourseCurriculumImg = '';
const prodInkwellSetImg = '';
const prodLeatherSleeveImg = '';
const prodSmartDeskLampImg = '';

export const DEFAULT_STORE_HERO_IMAGE = heroCalligraphyAtelierImg;
export const DEFAULT_STORE_BANNER_IMAGE = heroNukhbaBannerImg;

export const DEFAULT_STORE_FEATURE_CARDS: StoreFeatureCard[] = [
  {
    id: 'feat_shipping',
    icon: 'truck',
    title: 'شحن سريع لجميع المناطق',
    title_th: 'จัดส่งรวดเร็วทั่วประเทศ',
    title_en: 'Fast Nationwide Shipping',
    description: 'تغليف آمن وشحن مجاني عند تجاوز الحد الأدنى للطلب',
    description_th: 'แพ็กสินค้าปลอดภัย พร้อมส่งฟรีเมื่อถึงยอดขั้นต่ำ',
    description_en: 'Secure packaging with free shipping above minimum order',
    is_active: true,
  },
  {
    id: 'feat_programs',
    icon: 'graduation',
    title: 'برامج تدريبية معتمدة',
    title_th: 'หลักสูตรฝึกอบรมรับรอง',
    title_en: 'Certified Training Programs',
    description: 'ربط مباشر مع البوابة التعليمية والدروس التطبيقية',
    description_th: 'เชื่อมต่อโดยตรงกับพอร์ทัลการเรียนและบทเรียนฝึกปฏิบัติ',
    description_en: 'Directly linked to your learning portal & lessons',
    is_active: true,
  },
  {
    id: 'feat_support',
    icon: 'message',
    title: 'متابعة مباشرة عبر تيليجرام ولاين',
    title_th: 'ติดตามตรงผ่าน Telegram และ LINE',
    title_en: 'Direct Follow-up via Telegram & LINE',
    description: 'تواصل فوري مع الإدارة لترتيب التسليم ومتابعة الشحن',
    description_th: 'ติดต่อแอดมินได้ทันทีเพื่อยืนยันและติดตามพัสดุ',
    description_en: 'Instant coordination with admin for order & delivery updates',
    is_active: true,
  },
];

export const DEFAULT_SUBSCRIBER_DISCOUNT: StoreSubscriberDiscountConfig = {
  enabled: false,
  discount_type: 'percent',
  discount_value: 15,
  min_order: 200,
  max_uses: 0,
  used_count: 0,
  expires_at: '2027-12-31',
};

export const DEFAULT_STORE_SETTINGS: StoreSettings = {
  store_name: 'متجر فصيح لأدوات الخط والقرطاسية',
  store_logo_url: '',
  currency: '฿',
  default_delivery_fee: 60,
  free_shipping_min: 1500,
  whatsapp: '',
  telegram_username: '',
  line_url: '',
  bank_name: '',
  bank_account_name: '',
  bank_iban: '',
  cod_enabled: false,
  bank_transfer_enabled: false,
  announcement_text:
    'شحن مجاني للطلبات فوق 1500 ฿ · استلم تأكيد طلبك وتواصل مباشرة عبر تيليجرام ولاين',
  feature_cards_json: JSON.stringify(DEFAULT_STORE_FEATURE_CARDS),
  subscriber_discount_json: JSON.stringify(DEFAULT_SUBSCRIBER_DISCOUNT),
  notify_telegram_on_order: true,
  show_in_public_portal: true,
};

export const DEFAULT_STORE_CATEGORIES: StoreCategory[] = [
  {
    id: 'cat_qalam',
    name: 'أقلام القصب والخط',
    name_th: 'ปากกาอ้อและพู่กันอักษร',
    name_en: 'Reed Pens & Qalam',
    slug: 'qalam',
    image_url: prodBambooQalamImg,
    sort_order: 1,
    is_active: true,
  },
  {
    id: 'cat_ink_paper',
    name: 'الحبر والورق المقهر',
    name_th: 'หมึกและกระดาษอาฮาร์',
    name_en: 'Ink & Ahar Paper',
    slug: 'ink-paper',
    image_url: prodInkwellSetImg,
    sort_order: 2,
    is_active: true,
  },
  {
    id: 'cat_curriculum',
    name: 'الكراسات والمناهج المطبوعة',
    name_th: 'สมุดคัดลายมือและหลักสูตรพิมพ์',
    name_en: 'Workbooks & Curricula',
    slug: 'curriculum-books',
    image_url: prodCourseCurriculumImg,
    sort_order: 3,
    is_active: true,
  },
  {
    id: 'cat_studio_gear',
    name: 'مستلزمات المكتب والجلديات',
    name_th: 'อุปกรณ์โต๊ะทำงานและเครื่องหนัง',
    name_en: 'Desk Gear & Leather',
    slug: 'studio-gear',
    image_url: prodSmartDeskLampImg,
    sort_order: 4,
    is_active: true,
  },
];

export const DEFAULT_STORE_PRODUCTS: StoreProduct[] = [
  {
    id: 'prod_1001',
    category_id: 'cat_qalam',
    name: 'طقم أقلام قصب جاوي وبامبو مقطوطة يدوياً (5 مقاسات)',
    sku: 'FSH-QLM-01',
    description:
      'طقم احترافي يضم 5 أقلام قصب وبامبو معالجة حرارياً ومقطوطة بزاوية دقيقة لخطوط النسخ والرقعة والثلث، مع حافظة قماشية.',
    price: 450,
    compare_at_price: 590,
    stock: 22,
    image_url: prodBambooQalamImg,
    gallery_urls: [heroCalligraphyAtelierImg],
    variants: [
      { label: 'قطّة يمين (عربي تقليدي)', price: 450 },
      { label: 'طقم موسّع (8 مقاسات + سكين بري)', price: 690 },
    ],
    sort_order: 1,
    promo_enabled: false,
    promo_price: null,
    promo_starts_at: '',
    promo_ends_at: '',
    promo_show_countdown: true,
    is_featured: true,
    show_on_home: true,
    is_active: true,
    created_at: '2026-11-01T10:00:00.000Z',
  },
  {
    id: 'prod_1002',
    category_id: 'cat_ink_paper',
    name: 'طقم المحبرة التقليدية بالحبر العربي الأصلي والليقة',
    sku: 'FSH-INK-02',
    description:
      'محبرة خزفية مصقولة مع ليقة حرير طبيعي وزجاجة حبر عربي أسود فاحم ناعم التدفق لا يسيل على الورق المقهر.',
    price: 380,
    compare_at_price: 460,
    stock: 19,
    image_url: prodInkwellSetImg,
    gallery_urls: [],
    variants: [
      { label: 'حبر أسود فاحم (60 مل)', price: 380 },
      { label: 'طقم حبر أسود + بني جوزي (قطعتان)', price: 520 },
    ],
    sort_order: 2,
    promo_enabled: false,
    promo_price: null,
    promo_starts_at: '',
    promo_ends_at: '',
    promo_show_countdown: true,
    is_featured: true,
    show_on_home: true,
    is_active: true,
    created_at: '2026-11-03T12:00:00.000Z',
  },
  {
    id: 'prod_1003',
    category_id: 'cat_ink_paper',
    name: 'رزمة ورق مقهّر (آهار) فاخر للتمرين واللوحات — 25 ورقة',
    sku: 'FSH-PPR-03',
    description:
      'ورق مقهر يدوياً بالنشا وبياض البيض يمنح القلم انزلاقاً سلساً وقابلية التصحيح بالمسح دون تلف الألياف.',
    price: 320,
    compare_at_price: null,
    stock: 28,
    image_url: prodAharPaperImg,
    gallery_urls: [],
    variants: [
      { label: 'مقاس A4 للتمرين اليومي (25 ورقة)', price: 320 },
      { label: 'مقاس A3 للوحات الكاملة (20 ورقة)', price: 480 },
    ],
    sort_order: 3,
    promo_enabled: false,
    promo_price: null,
    promo_starts_at: '',
    promo_ends_at: '',
    promo_show_countdown: true,
    is_featured: true,
    show_on_home: true,
    is_active: true,
    created_at: '2026-11-04T09:00:00.000Z',
  },
  {
    id: 'prod_1004',
    category_id: 'cat_curriculum',
    name: 'حقيبة المنهج التأسيسي: كراسة أمشق + كتيب المخارج والنطق',
    sku: 'FSH-BK-04',
    description:
      'مطبوعة تعليمية مرافقة لمسارات الأكاديمية تحتوي على شواهد مشروحة بخط واضح وشبكات مسطرة بميزان النقاط.',
    price: 260,
    compare_at_price: 340,
    stock: 35,
    image_url: prodCourseCurriculumImg,
    gallery_urls: [],
    variants: [
      { label: 'نسخة المستوى التمهيدي والمبتدئ', price: 260 },
      { label: 'المجموعة الكاملة (المبتدئ + المتقدم)', price: 460 },
    ],
    sort_order: 4,
    promo_enabled: false,
    promo_price: null,
    promo_starts_at: '',
    promo_ends_at: '',
    promo_show_countdown: true,
    is_featured: true,
    show_on_home: false,
    is_active: true,
    created_at: '2026-11-05T11:30:00.000Z',
  },
  {
    id: 'prod_1005',
    category_id: 'cat_studio_gear',
    name: 'حافظة أدوات ولابتوب من الجلد الطبيعي المخيط يدوياً',
    sku: 'FSH-LTH-05',
    description:
      'طقم جلد طبيعي فاخر يحمي دفتر المخطوطات والأقلام أو الحاسب المحمول مع محفظة بطاقات مطابقة.',
    price: 890,
    compare_at_price: 1050,
    stock: 11,
    image_url: prodLeatherSleeveImg,
    gallery_urls: [],
    variants: [
      { label: '14 بوصة - بني جملي', price: 890 },
      { label: '16 بوصة - بني جملي', price: 990 },
    ],
    sort_order: 5,
    promo_enabled: false,
    promo_price: null,
    promo_starts_at: '',
    promo_ends_at: '',
    promo_show_countdown: true,
    is_featured: true,
    show_on_home: false,
    is_active: true,
    created_at: '2026-11-06T09:30:00.000Z',
  },
  {
    id: 'prod_1006',
    category_id: 'cat_studio_gear',
    name: 'مصباح مكتب معماري ألمنيوم وخشب بلوط لورش الخط',
    sku: 'FSH-DSK-06',
    description:
      'مصباح عمل بإضاءة دافئة عالية الدقة اللونية مريحة للعين أثناء الكتابة والتدقيق في تفاصيل الحروف.',
    price: 790,
    compare_at_price: 950,
    stock: 7,
    image_url: prodSmartDeskLampImg,
    gallery_urls: [],
    variants: [{ label: 'ألمنيوم وبلوط فاتح', price: null }],
    sort_order: 6,
    promo_enabled: false,
    promo_price: null,
    promo_starts_at: '',
    promo_ends_at: '',
    promo_show_countdown: true,
    is_featured: true,
    show_on_home: false,
    is_active: true,
    created_at: '2026-11-08T14:15:00.000Z',
  },
];

export const DEFAULT_STORE_BANNERS: StoreBanner[] = [
  {
    id: 'ban_1',
    title: 'أدوات الخط العربي الأصيلة ومناهج التدريب المعتمدة',
    title_th: 'อุปกรณ์คัดลายมืออาหรับแท้และหลักสูตรฝึกอบรมมาตรฐาน',
    title_en: 'Authentic Arabic Calligraphy Tools & Certified Curricula',
    subtitle:
      'اقتنِ مستلزمات التطبيق العملي أو التحق بالبرامج التدريبية المرتبطة بحسابك التعليمي مباشرة.',
    subtitle_th:
      'เลือกซื้ออุปกรณ์ฝึกเขียนจริง หรือสมัครเข้าร่วมหลักสูตรที่เชื่อมต่อกับบัญชีผู้เรียนของคุณโดยตรง',
    subtitle_en:
      'Shop handcrafted practice tools or enroll in certified courses directly linked to your student account.',
    image_url: heroCalligraphyAtelierImg,
    slides: [heroCalligraphyAtelierImg, heroNukhbaBannerImg],
    primary_btn_label: 'تصفح المنتجات والأدوات',
    primary_btn_label_th: 'เลือกชมสินค้าและอุปกรณ์',
    primary_btn_label_en: 'Browse Products & Tools',
    secondary_btn_label: 'البرامج التدريبية',
    secondary_btn_label_th: 'หลักสูตรฝึกอบรม',
    secondary_btn_label_en: 'Training Programs',
    link_url: '#catalog',
    sort_order: 1,
    is_primary: true,
    is_active: true,
  },
  {
    id: 'ban_2',
    title: 'تجهيز بيئة الدراسة والكتابة الهادئة',
    subtitle: 'خامات طبيعية منتقاة بعناية تصلك لباب منزلك مع تتبع فوري للطلبات.',
    image_url: heroNukhbaBannerImg,
    slides: [heroNukhbaBannerImg],
    link_url: '#programs',
    sort_order: 2,
    is_active: false,
  },
];

export const DEFAULT_STORE_CITIES: StoreCityZone[] = [
  {
    id: 'city_bangkok',
    name: 'بانكوك وضواحيها',
    name_th: 'กรุงเทพฯ และปริมณฑล',
    name_en: 'Bangkok & Metro',
    delivery_fee: 50,
    estimated_days: '1 - 2 أيام',
    estimated_days_th: '1 - 2 วันทำการ',
    estimated_days_en: '1 - 2 Business Days',
    free_shipping_min: 1000,
    is_active: true,
  },
  {
    id: 'city_central',
    name: 'المحافظات الوسطى',
    name_th: 'ภาคกลาง',
    name_en: 'Central Provinces',
    delivery_fee: 70,
    estimated_days: '2 - 3 أيام',
    estimated_days_th: '2 - 3 วันทำการ',
    estimated_days_en: '2 - 3 Business Days',
    free_shipping_min: 1500,
    is_active: true,
  },
  {
    id: 'city_south',
    name: 'الجنوب التايلاندي',
    name_th: 'ภาคใต้',
    name_en: 'Southern Thailand',
    delivery_fee: 85,
    estimated_days: '2 - 4 أيام',
    estimated_days_th: '2 - 4 วันทำการ',
    estimated_days_en: '2 - 4 Business Days',
    free_shipping_min: 1800,
    is_active: true,
  },
  {
    id: 'city_north_isaan',
    name: 'الشمال والشمال الشرقي',
    name_th: 'ภาคเหนือและภาคอีสาน',
    name_en: 'North & Northeast Thailand',
    delivery_fee: 80,
    estimated_days: '2 - 4 أيام',
    estimated_days_th: '2 - 4 วันทำการ',
    estimated_days_en: '2 - 4 Business Days',
    free_shipping_min: 1800,
    is_active: true,
  },
  {
    id: 'city_international',
    name: 'الشحن الدولي',
    name_th: 'จัดส่งต่างประเทศ',
    name_en: 'International Shipping',
    delivery_fee: 350,
    estimated_days: '5 - 10 أيام',
    estimated_days_th: '5 - 10 วันทำการ',
    estimated_days_en: '5 - 10 Business Days',
    free_shipping_min: 0,
    is_active: true,
  },
];

export const DEFAULT_STORE_COUPONS: StoreCoupon[] = [
  {
    id: 'coup_1',
    code: 'FASEEH10',
    discount_type: 'percent',
    discount_value: 10,
    min_order: 300,
    max_uses: 500,
    used_count: 0,
    expires_at: '2027-12-31',
    is_active: true,
  },
];

export const DEFAULT_STORE_DATA: StorePublicData = {
  settings: DEFAULT_STORE_SETTINGS,
  categories: DEFAULT_STORE_CATEGORIES,
  products: DEFAULT_STORE_PRODUCTS,
  banners: DEFAULT_STORE_BANNERS,
  cities: DEFAULT_STORE_CITIES,
  coupons: DEFAULT_STORE_COUPONS,
  orders: [],
};
