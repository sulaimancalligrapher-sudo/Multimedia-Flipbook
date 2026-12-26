import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  Copy,
  GraduationCap,
  Loader2,
  Minus,
  Package,
  Plus,
  Search,
  ShoppingBag,
  ShoppingCart,
  Tag,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { PortalContentItem } from '../portal/bridge/types';
import { fetchPortalDataFromSheets } from '../portal/utils/portalSheets';
import type {
  StoreBanner,
  StoreCity,
  StoreCoupon,
  StoreDataPayload,
  StoreLang,
  StoreOrder,
  StoreOrderItem,
  StoreProduct,
} from '../types/store';
import { EMPTY_STORE_DATA } from '../types/store';
import {
  fetchPublicStoreData,
  submitStoreOrder,
  trackStoreOrder,
  uploadReceiptImagePublic,
} from '../utils/storeClient';
import {
  STORE_ORDER_STATUS_LABELS,
  STORE_UI,
  formatStorePrice,
  pickStoreLangField,
} from '../utils/storeI18n';

interface StorefrontPageProps {
  onNavigatePortal: () => void;
  onNavigateLibrary: () => void;
  initialLang?: StoreLang;
}

const CART_STORAGE_KEY = 'flipbook_store_cart_v1';

function loadCart(): StoreOrderItem[] {
  try {
    const raw = window.localStorage.getItem(CART_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as StoreOrderItem[]) : [];
  } catch {
    return [];
  }
}

function saveCart(items: StoreOrderItem[]): void {
  try {
    window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(items));
  } catch {
    // Ignore storage errors
  }
}

export default function StorefrontPage({
  onNavigatePortal,
  onNavigateLibrary,
  initialLang = 'ar',
}: StorefrontPageProps) {
  const [lang, setLang] = useState<StoreLang>(initialLang);
  const [loading, setLoading] = useState(true);
  const [storeData, setStoreData] = useState<StoreDataPayload>(EMPTY_STORE_DATA);
  const [programs, setPrograms] = useState<PortalContentItem[]>([]);

  const [activeCategory, setActiveCategory] = useState<string>('all'); // 'all' | 'programs' | categoryId
  const [searchQuery, setSearchQuery] = useState('');
  const [activeBannerIdx, setActiveBannerIdx] = useState(0);

  const [cart, setCart] = useState<StoreOrderItem[]>(() => loadCart());
  const [cartOpen, setCartOpen] = useState(false);
  const [checkoutStep, setCheckoutStep] = useState<'cart' | 'checkout' | 'done'>('cart');
  const [selectedProduct, setSelectedProduct] = useState<StoreProduct | null>(null);
  const [modalQty, setModalQty] = useState(1);

  // Checkout state
  const [custName, setCustName] = useState('');
  const [custPhone, setCustPhone] = useState('');
  const [selectedCityId, setSelectedCityId] = useState('');
  const [custAddress, setCustAddress] = useState('');
  const [custTelegram, setCustTelegram] = useState('');
  const [custNotes, setCustNotes] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'bank_transfer' | 'cod'>('bank_transfer');
  const [bankRef, setBankRef] = useState('');
  const [receiptUrl, setReceiptUrl] = useState('');
  const [uploadingReceipt, setUploadingReceipt] = useState(false);
  const [couponInput, setCouponInput] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState<StoreCoupon | null>(null);
  const [couponFeedback, setCouponFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [submittingOrder, setSubmittingOrder] = useState(false);
  const [orderError, setOrderError] = useState('');
  const [placedOrderId, setPlacedOrderId] = useState('');
  const [copiedId, setCopiedId] = useState(false);

  // Tracking modal state
  const [trackOpen, setTrackOpen] = useState(false);
  const [trackId, setTrackId] = useState('');
  const [trackPhone, setTrackPhone] = useState('');
  const [trackLoading, setTrackLoading] = useState(false);
  const [trackedOrder, setTrackedOrder] = useState<StoreOrder | null>(null);
  const [trackError, setTrackError] = useState('');

  const t = STORE_UI[lang];
  const isRtl = lang === 'ar';
  const currency = storeData.settings.currency_symbol || 'THB';

  useEffect(() => {
    let active = true;
    const loadAll = async () => {
      setLoading(true);
      try {
        const [stRes, portalRes] = await Promise.all([
          fetchPublicStoreData(),
          fetchPortalDataFromSheets('').catch(() => ({ success: false, data: null })),
        ]);
        if (!active) return;
        setStoreData(stRes.data);
        const firstCity = stRes.data.cities.find((c) => c.is_active);
        if (firstCity) setSelectedCityId(firstCity.id);
        const pItems = portalRes?.data?.items || [];
        setPrograms(
          pItems.filter((it) => it.enabled && it.section === 'programs' && it.showInStore !== false)
        );
      } finally {
        if (active) setLoading(false);
      }
    };
    void loadAll();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    saveCart(cart);
  }, [cart]);

  const activeBanners: StoreBanner[] = useMemo(
    () =>
      storeData.banners
        .filter((b) => b.is_active && b.image_url)
        .sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0)),
    [storeData.banners]
  );

  useEffect(() => {
    if (activeBanners.length <= 1) return;
    const timer = window.setInterval(() => {
      setActiveBannerIdx((i) => (i + 1) % activeBanners.length);
    }, 5500);
    return () => window.clearInterval(timer);
  }, [activeBanners.length]);

  const activeCategories = useMemo(
    () =>
      storeData.categories
        .filter((c) => c.is_active)
        .sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0)),
    [storeData.categories]
  );

  const visibleProducts = useMemo(() => {
    if (activeCategory === 'programs') return [];
    const q = searchQuery.trim().toLowerCase();
    return storeData.products
      .filter((p) => p.is_active)
      .filter((p) => (activeCategory === 'all' ? true : p.category_id === activeCategory))
      .filter((p) => {
        if (!q) return true;
        return (
          p.name.toLowerCase().includes(q) ||
          (p.name_en || '').toLowerCase().includes(q) ||
          (p.name_th || '').toLowerCase().includes(q) ||
          (p.description || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0));
  }, [storeData.products, activeCategory, searchQuery]);

  const visiblePrograms = useMemo(() => {
    if (activeCategory !== 'all' && activeCategory !== 'programs') return [];
    const q = searchQuery.trim().toLowerCase();
    return programs.filter((pr) => {
      if (!q) return true;
      return (
        pr.title.toLowerCase().includes(q) ||
        (pr.titleEn || '').toLowerCase().includes(q) ||
        (pr.titleTh || '').toLowerCase().includes(q)
      );
    });
  }, [programs, activeCategory, searchQuery]);

  const addProductToCart = (prod: StoreProduct, qty = 1) => {
    if (prod.stock <= 0) return;
    const displayName = pickStoreLangField(prod as unknown as Record<string, unknown>, 'name', lang);
    setCart((prev) => {
      const idx = prev.findIndex((x) => x.product_id === prod.id && !x.is_program);
      if (idx >= 0) {
        const nextQty = Math.min(prod.stock || 99, prev[idx].quantity + qty);
        return prev.map((it, i) =>
          i === idx
            ? { ...it, name: displayName, quantity: nextQty, line_total: nextQty * it.unit_price }
            : it
        );
      }
      return [
        ...prev,
        {
          product_id: prod.id,
          name: displayName,
          sku: prod.sku || '',
          image_url: prod.image_url,
          unit_price: prod.price,
          quantity: Math.min(prod.stock || 99, qty),
          line_total: prod.price * Math.min(prod.stock || 99, qty),
        },
      ];
    });
    setSelectedProduct(null);
    setModalQty(1);
    setCheckoutStep('cart');
    setCartOpen(true);
  };

  const subtotal = useMemo(
    () => cart.reduce((sum, it) => sum + Number(it.line_total || it.unit_price * it.quantity), 0),
    [cart]
  );

  const selectedCity: StoreCity | undefined = useMemo(
    () => storeData.cities.find((c) => c.id === selectedCityId && c.is_active),
    [storeData.cities, selectedCityId]
  );

  const discountAmount = useMemo(() => {
    if (!appliedCoupon) return 0;
    if (appliedCoupon.min_order > 0 && subtotal < appliedCoupon.min_order) return 0;
    if (appliedCoupon.discount_type === 'fixed') {
      return Math.min(subtotal, appliedCoupon.discount_value);
    }
    return Math.min(subtotal, Math.round((subtotal * appliedCoupon.discount_value) / 100));
  }, [appliedCoupon, subtotal]);

  const deliveryFee = useMemo(() => {
    if (cart.length === 0) return 0;
    if (appliedCoupon?.free_shipping) return 0;
    const globalMin = storeData.settings.free_shipping_global_min || 0;
    if (globalMin > 0 && subtotal >= globalMin) return 0;
    if (selectedCity) {
      if (selectedCity.free_shipping_min > 0 && subtotal >= selectedCity.free_shipping_min) return 0;
      return selectedCity.delivery_fee || 0;
    }
    return storeData.settings.default_delivery_fee || 0;
  }, [cart.length, appliedCoupon, storeData.settings, subtotal, selectedCity]);

  const grandTotal = Math.max(0, subtotal - discountAmount + deliveryFee);
  const totalCartItems = cart.reduce((sum, it) => sum + it.quantity, 0);

  const handleApplyCoupon = () => {
    const code = couponInput.trim().toUpperCase();
    const found = storeData.coupons.find((c) => c.is_active && c.code.toUpperCase() === code);
    if (!found) {
      setAppliedCoupon(null);
      setCouponFeedback({ ok: false, text: t.couponInvalid });
      return;
    }
    if (found.expires_at && new Date(found.expires_at).getTime() < Date.now()) {
      setAppliedCoupon(null);
      setCouponFeedback({ ok: false, text: t.couponInvalid });
      return;
    }
    if (found.max_uses > 0 && found.used_count >= found.max_uses) {
      setAppliedCoupon(null);
      setCouponFeedback({ ok: false, text: t.couponInvalid });
      return;
    }
    setAppliedCoupon(found);
    setCouponFeedback({ ok: true, text: t.couponApplied });
  };

  const handleUploadReceipt = async (file: File) => {
    setUploadingReceipt(true);
    setOrderError('');
    try {
      const url = await uploadReceiptImagePublic(file);
      setReceiptUrl(url);
    } catch (err) {
      setOrderError(err instanceof Error ? err.message : 'Failed to upload receipt');
    } finally {
      setUploadingReceipt(false);
    }
  };

  const handleSubmitOrder = async () => {
    setOrderError('');
    if (!custName.trim() || !custPhone.trim() || !custAddress.trim()) {
      setOrderError(
        lang === 'th'
          ? 'กรุณากรอกชื่อ เบอร์โทร และที่อยู่ให้ครบถ้วน'
          : lang === 'en'
          ? 'Please enter your name, phone number, and shipping address.'
          : 'يرجى إدخال الاسم ورقم الهاتف والعنوان كاملاً.'
      );
      return;
    }
    setSubmittingOrder(true);
    try {
      const cityLabel = selectedCity
        ? pickStoreLangField(selectedCity as unknown as Record<string, unknown>, 'name', lang)
        : '';
      const res = await submitStoreOrder({
        customer_name: custName.trim(),
        customer_phone: custPhone.trim(),
        customer_city: cityLabel,
        customer_address: custAddress.trim(),
        telegram_username: custTelegram.trim(),
        payment_method: paymentMethod,
        bank_reference: bankRef.trim(),
        receipt_url: receiptUrl,
        coupon_code: appliedCoupon?.code || '',
        discount_amount: discountAmount,
        items: cart,
        subtotal,
        delivery_fee: deliveryFee,
        total: grandTotal,
        notes: custNotes.trim(),
      });
      if (!res.success || !res.orderId) {
        setOrderError(res.error || 'Could not place order');
        return;
      }
      setPlacedOrderId(res.orderId);
      setCart([]);
      setAppliedCoupon(null);
      setCouponInput('');
      setReceiptUrl('');
      setBankRef('');
      setCheckoutStep('done');
    } finally {
      setSubmittingOrder(false);
    }
  };

  const handleTrackOrder = async () => {
    if (!trackId.trim()) return;
    setTrackLoading(true);
    setTrackError('');
    setTrackedOrder(null);
    try {
      const res = await trackStoreOrder(trackId.trim(), trackPhone.trim());
      if (!res.success || !res.order) {
        setTrackError(t.orderNotFound);
        return;
      }
      setTrackedOrder(res.order);
    } finally {
      setTrackLoading(false);
    }
  };

  const storeTitle = pickStoreLangField(
    storeData.settings as unknown as Record<string, unknown>,
    'store_name',
    lang
  );
  const storeTagline = pickStoreLangField(
    storeData.settings as unknown as Record<string, unknown>,
    'tagline',
    lang
  );
  const bankNote = pickStoreLangField(
    storeData.settings as unknown as Record<string, unknown>,
    'bank_note',
    lang
  );

  const pickProgTitle = (pr: PortalContentItem) =>
    lang === 'th' ? pr.titleTh || pr.title : lang === 'en' ? pr.titleEn || pr.title : pr.title;
  const pickProgDesc = (pr: PortalContentItem) =>
    lang === 'th'
      ? pr.descriptionTh || pr.description
      : lang === 'en'
      ? pr.descriptionEn || pr.description
      : pr.description;

  const BackIcon = isRtl ? ArrowRight : ArrowLeft;

  return (
    <div dir={isRtl ? 'rtl' : 'ltr'} className="min-h-screen bg-[#faf7f2] text-slate-900">
      {/* Header */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-stone-200">
        <div className="max-w-7xl mx-auto px-4 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            {storeData.settings.logo_url ? (
              <img
                src={storeData.settings.logo_url}
                alt={storeTitle}
                className="h-9 w-9 rounded-xl object-cover border border-stone-200 shrink-0"
              />
            ) : (
              <div className="h-9 w-9 rounded-xl bg-emerald-900 text-amber-300 flex items-center justify-center shrink-0">
                <ShoppingBag className="w-5 h-5" />
              </div>
            )}
            <div className="min-w-0">
              <h1 className="text-sm sm:text-base font-extrabold text-stone-900 truncate">{storeTitle}</h1>
              <p className="text-[11px] text-stone-500 truncate hidden sm:block">{storeTagline}</p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2">
            {/* 3-Language Switcher */}
            <div className="inline-flex rounded-xl border border-stone-200 bg-stone-50 p-0.5 text-[11px] font-bold">
              {(['ar', 'th', 'en'] as StoreLang[]).map((l) => (
                <button
                  key={l}
                  type="button"
                  onClick={() => setLang(l)}
                  className={`px-2 py-1 rounded-lg transition-colors cursor-pointer ${
                    lang === l ? 'bg-emerald-900 text-white' : 'text-stone-600 hover:text-stone-900'
                  }`}
                >
                  {l.toUpperCase()}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setTrackOpen(true)}
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-stone-200 bg-white hover:bg-stone-50 text-xs font-bold text-stone-700 cursor-pointer"
            >
              <Package className="w-3.5 h-3.5 text-emerald-700" />
              <span>{t.trackOrder}</span>
            </button>

            <button
              type="button"
              onClick={onNavigatePortal}
              className="hidden md:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-stone-200 bg-white hover:bg-stone-50 text-xs font-bold text-stone-700 cursor-pointer"
            >
              <GraduationCap className="w-3.5 h-3.5 text-amber-600" />
              <span>{t.backToPortal}</span>
            </button>

            <button
              type="button"
              onClick={onNavigateLibrary}
              className="hidden lg:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-stone-200 bg-white hover:bg-stone-50 text-xs font-bold text-stone-700 cursor-pointer"
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>{t.backToLibrary}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setCheckoutStep('cart');
                setCartOpen(true);
              }}
              className="relative inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-900 hover:bg-emerald-800 text-white text-xs font-extrabold cursor-pointer"
            >
              <ShoppingCart className="w-4 h-4" />
              <span className="hidden sm:inline">{t.cart}</span>
              {totalCartItems > 0 && (
                <span className="inline-flex items-center justify-center min-w-5 h-5 px-1 rounded-full bg-amber-400 text-stone-950 text-[10px] font-black">
                  {totalCartItems}
                </span>
              )}
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 py-6 space-y-8">
        {/* Hero Banner */}
        {activeBanners.length > 0 && (() => {
          const b = activeBanners[activeBannerIdx % activeBanners.length];
          const bTitle = pickStoreLangField(b as unknown as Record<string, unknown>, 'title', lang);
          const bSub = pickStoreLangField(b as unknown as Record<string, unknown>, 'subtitle', lang);
          return (
            <section className="relative rounded-3xl overflow-hidden border border-stone-200 bg-emerald-950 aspect-[16/7] sm:aspect-[21/7] shadow-sm">
              <img src={b.image_url} alt={bTitle} className="absolute inset-0 w-full h-full object-cover opacity-80" />
              <div className="absolute inset-0 bg-gradient-to-t from-stone-950/80 via-stone-950/30 to-transparent" />
              <div className="relative h-full flex flex-col justify-end p-6 sm:p-10 text-white max-w-2xl">
                {bTitle && <h2 className="text-xl sm:text-3xl font-extrabold leading-tight">{bTitle}</h2>}
                {bSub && <p className="text-xs sm:text-sm text-stone-200 mt-2">{bSub}</p>}
              </div>
              {activeBanners.length > 1 && (
                <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex gap-1.5">
                  {activeBanners.map((item, idx) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setActiveBannerIdx(idx)}
                      className={`h-2 rounded-full transition-all cursor-pointer ${
                        idx === activeBannerIdx % activeBanners.length
                          ? 'w-6 bg-amber-400'
                          : 'w-2 bg-white/60'
                      }`}
                    />
                  ))}
                </div>
              )}
            </section>
          );
        })()}

        {/* Quick Mobile Navigation + Search + Categories */}
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[220px] max-w-md">
              <Search className={`w-4 h-4 absolute top-1/2 -translate-y-1/2 text-stone-400 ${isRtl ? 'right-3.5' : 'left-3.5'}`} />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t.searchPlaceholder}
                className={`w-full py-2.5 rounded-2xl border border-stone-200 bg-white text-xs sm:text-sm focus:outline-none focus:border-emerald-700 ${
                  isRtl ? 'pr-10 pl-4' : 'pl-10 pr-4'
                }`}
              />
            </div>

            <div className="flex sm:hidden items-center gap-2">
              <button
                type="button"
                onClick={() => setTrackOpen(true)}
                className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-stone-200 bg-white text-xs font-bold"
              >
                <Package className="w-3.5 h-3.5 text-emerald-700" />
                {t.trackOrder}
              </button>
              <button
                type="button"
                onClick={onNavigatePortal}
                className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-stone-200 bg-white text-xs font-bold"
              >
                <BackIcon className="w-3.5 h-3.5" />
                {t.backToPortal}
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setActiveCategory('all')}
              className={`px-4 py-2 rounded-2xl text-xs font-extrabold whitespace-nowrap border transition-colors cursor-pointer ${
                activeCategory === 'all'
                  ? 'bg-emerald-900 text-white border-emerald-900'
                  : 'bg-white text-stone-700 border-stone-200 hover:bg-stone-50'
              }`}
            >
              {t.allProducts}
            </button>
            {programs.length > 0 && (
              <button
                type="button"
                onClick={() => setActiveCategory('programs')}
                className={`px-4 py-2 rounded-2xl text-xs font-extrabold whitespace-nowrap border transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
                  activeCategory === 'programs'
                    ? 'bg-amber-500 text-stone-950 border-amber-500'
                    : 'bg-amber-50 text-amber-900 border-amber-200 hover:bg-amber-100'
                }`}
              >
                <GraduationCap className="w-3.5 h-3.5" />
                {t.programsSection} ({programs.length})
              </button>
            )}
            {activeCategories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setActiveCategory(cat.id)}
                className={`px-4 py-2 rounded-2xl text-xs font-extrabold whitespace-nowrap border transition-colors cursor-pointer ${
                  activeCategory === cat.id
                    ? 'bg-emerald-900 text-white border-emerald-900'
                    : 'bg-white text-stone-700 border-stone-200 hover:bg-stone-50'
                }`}
              >
                {pickStoreLangField(cat as unknown as Record<string, unknown>, 'name', lang)}
              </button>
            ))}
          </div>
        </div>

        {loading && (
          <div className="py-16 text-center text-sm text-stone-500 flex items-center justify-center gap-2">
            <Loader2 className="w-5 h-5 animate-spin text-emerald-700" />
            <span>{lang === 'th' ? 'กำลังโหลด...' : lang === 'en' ? 'Loading store...' : 'جاري تحميل المتجر...'}</span>
          </div>
        )}

        {/* Linked Public Portal Training Programs */}
        {!loading && visiblePrograms.length > 0 && (
          <section className="space-y-4">
            <h2 className="text-lg font-extrabold text-stone-900 flex items-center gap-2">
              <GraduationCap className="w-5 h-5 text-amber-600" />
              <span>{t.programsSection}</span>
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {visiblePrograms.map((pr) => {
                const pPrice = Math.max(0, Number(pr.price) || 0);
                return (
                  <article
                    key={pr.id}
                    className="bg-white rounded-3xl border border-amber-200/80 overflow-hidden shadow-xs hover:shadow-md transition-shadow flex flex-col"
                  >
                    {(pr.thumbnailUrl || pr.mediaUrl) && (
                      <div className="aspect-[16/10] bg-stone-100 overflow-hidden">
                        <img
                          src={pr.thumbnailUrl || pr.mediaUrl}
                          alt={pickProgTitle(pr)}
                          className="w-full h-full object-cover"
                        />
                      </div>
                    )}
                    <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                      <div>
                        <div className="flex items-center justify-between gap-2 mb-2">
                          <span className="text-[10px] font-extrabold text-amber-900 bg-amber-100 px-2.5 py-1 rounded-full">
                            {t.programsSection}
                          </span>
                          <span className="text-sm font-black text-emerald-800">
                            {pPrice <= 0 ? t.free : formatStorePrice(pPrice, currency)}
                          </span>
                        </div>
                        <h3 className="text-base font-extrabold text-stone-900 leading-snug">
                          {pickProgTitle(pr)}
                        </h3>
                        {pickProgDesc(pr) && (
                          <p className="text-xs text-stone-600 mt-1.5 line-clamp-2">{pickProgDesc(pr)}</p>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={onNavigatePortal}
                        className="w-full py-2.5 rounded-2xl bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-extrabold cursor-pointer transition-colors"
                      >
                        {t.registerProgram}
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        )}

        {/* Calligraphy Tools & Supplies Products */}
        {!loading && activeCategory !== 'programs' && (
          <section className="space-y-4">
            <h2 className="text-lg font-extrabold text-stone-900 flex items-center gap-2">
              <ShoppingBag className="w-5 h-5 text-emerald-800" />
              <span>{t.toolsSection}</span>
            </h2>
            {visibleProducts.length === 0 ? (
              <div className="rounded-3xl border border-stone-200 bg-white p-12 text-center text-sm text-stone-500">
                {t.emptyProducts}
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
                {visibleProducts.map((prod) => {
                  const pName = pickStoreLangField(prod as unknown as Record<string, unknown>, 'name', lang);
                  const outOfStock = prod.stock <= 0;
                  return (
                    <article
                      key={prod.id}
                      className="bg-white rounded-3xl border border-stone-200 overflow-hidden hover:shadow-md transition-shadow flex flex-col"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedProduct(prod);
                          setModalQty(1);
                        }}
                        className="relative aspect-square bg-stone-100 overflow-hidden cursor-pointer block w-full text-start"
                      >
                        {prod.image_url ? (
                          <img src={prod.image_url} alt={pName} className="w-full h-full object-cover" />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-stone-300">
                            <ShoppingBag className="w-10 h-10" />
                          </div>
                        )}
                        {prod.is_featured && (
                          <span className={`absolute top-2.5 ${isRtl ? 'right-2.5' : 'left-2.5'} bg-amber-400 text-stone-950 text-[10px] font-black px-2 py-0.5 rounded-full`}>
                            {t.featured}
                          </span>
                        )}
                      </button>
                      <div className="p-3.5 flex-1 flex flex-col justify-between gap-3">
                        <div>
                          <h3 className="text-xs sm:text-sm font-extrabold text-stone-900 line-clamp-2 leading-snug">
                            {pName}
                          </h3>
                          <div className="flex items-baseline gap-2 mt-1.5">
                            <span className="text-sm font-black text-emerald-900">
                              {formatStorePrice(prod.price, currency)}
                            </span>
                            {prod.compare_at_price && prod.compare_at_price > prod.price ? (
                              <span className="text-[11px] text-stone-400 line-through">
                                {formatStorePrice(prod.compare_at_price, currency)}
                              </span>
                            ) : null}
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={outOfStock}
                          onClick={() => addProductToCart(prod, 1)}
                          className="w-full py-2 rounded-xl bg-emerald-900 hover:bg-emerald-800 disabled:bg-stone-200 disabled:text-stone-500 text-white text-[11px] sm:text-xs font-extrabold cursor-pointer transition-colors"
                        >
                          {outOfStock ? t.outOfStock : t.addToCart}
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        )}
      </main>

      {/* Product Detail Modal */}
      {selectedProduct && (
        <div className="fixed inset-0 z-50 bg-stone-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-2xl w-full overflow-hidden shadow-2xl max-h-[90vh] flex flex-col">
            <div className="relative aspect-[16/10] bg-stone-100 shrink-0">
              {selectedProduct.image_url && (
                <img
                  src={selectedProduct.image_url}
                  alt={pickStoreLangField(selectedProduct as unknown as Record<string, unknown>, 'name', lang)}
                  className="w-full h-full object-cover"
                />
              )}
              <button
                type="button"
                onClick={() => setSelectedProduct(null)}
                className={`absolute top-3 ${isRtl ? 'left-3' : 'right-3'} p-2 rounded-full bg-white/90 hover:bg-white shadow cursor-pointer`}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 overflow-y-auto space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h3 className="text-lg font-extrabold text-stone-900">
                    {pickStoreLangField(selectedProduct as unknown as Record<string, unknown>, 'name', lang)}
                  </h3>
                  <span className="text-xs font-bold text-emerald-700">
                    {selectedProduct.stock > 0 ? `${t.inStock} (${selectedProduct.stock})` : t.outOfStock}
                  </span>
                </div>
                <div className="text-xl font-black text-emerald-900">
                  {formatStorePrice(selectedProduct.price, currency)}
                </div>
              </div>
              {pickStoreLangField(selectedProduct as unknown as Record<string, unknown>, 'description', lang) && (
                <p className="text-sm text-stone-600 leading-relaxed whitespace-pre-line">
                  {pickStoreLangField(selectedProduct as unknown as Record<string, unknown>, 'description', lang)}
                </p>
              )}
              <div className="flex items-center gap-3 pt-2">
                <div className="inline-flex items-center border border-stone-300 rounded-xl bg-stone-50">
                  <button
                    type="button"
                    onClick={() => setModalQty((q) => Math.max(1, q - 1))}
                    className="p-2.5 cursor-pointer"
                  >
                    <Minus className="w-4 h-4" />
                  </button>
                  <span className="px-3 text-sm font-extrabold">{modalQty}</span>
                  <button
                    type="button"
                    onClick={() => setModalQty((q) => Math.min(Math.max(1, selectedProduct.stock), q + 1))}
                    className="p-2.5 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>
                <button
                  type="button"
                  disabled={selectedProduct.stock <= 0}
                  onClick={() => addProductToCart(selectedProduct, modalQty)}
                  className="flex-1 py-3 rounded-2xl bg-emerald-900 hover:bg-emerald-800 disabled:bg-stone-300 text-white text-sm font-extrabold cursor-pointer"
                >
                  {selectedProduct.stock <= 0 ? t.outOfStock : t.addToCart}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Cart & Checkout Drawer */}
      {cartOpen && (
        <div className="fixed inset-0 z-50 bg-stone-950/60 backdrop-blur-xs flex justify-end">
          <div className="bg-white w-full max-w-md h-full flex flex-col shadow-2xl">
            <div className="px-5 py-4 border-b border-stone-200 flex items-center justify-between">
              <h3 className="text-base font-extrabold text-stone-900 flex items-center gap-2">
                <ShoppingCart className="w-5 h-5 text-emerald-800" />
                <span>{checkoutStep === 'checkout' ? t.checkout : checkoutStep === 'done' ? t.orderSuccessTitle : t.cart}</span>
              </h3>
              <button
                type="button"
                onClick={() => setCartOpen(false)}
                className="p-1.5 rounded-xl hover:bg-stone-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {checkoutStep === 'cart' && (
              <>
                <div className="flex-1 overflow-y-auto p-5 space-y-3">
                  {cart.length === 0 ? (
                    <div className="py-16 text-center text-sm text-stone-500">{t.emptyCart}</div>
                  ) : (
                    cart.map((item) => (
                      <div key={item.product_id} className="flex gap-3 p-3 rounded-2xl border border-stone-200 bg-stone-50/60">
                        {item.image_url && (
                          <img src={item.image_url} alt={item.name} className="w-16 h-16 rounded-xl object-cover shrink-0" />
                        )}
                        <div className="flex-1 min-w-0">
                          <h4 className="text-xs font-extrabold text-stone-900 truncate">{item.name}</h4>
                          <div className="text-xs font-bold text-emerald-800 mt-0.5">
                            {formatStorePrice(item.unit_price, currency)}
                          </div>
                          <div className="flex items-center justify-between mt-2">
                            <div className="inline-flex items-center border border-stone-300 rounded-lg bg-white">
                              <button
                                type="button"
                                onClick={() =>
                                  setCart((prev) =>
                                    prev.map((x) =>
                                      x.product_id === item.product_id
                                        ? {
                                            ...x,
                                            quantity: Math.max(1, x.quantity - 1),
                                            line_total: Math.max(1, x.quantity - 1) * x.unit_price,
                                          }
                                        : x
                                    )
                                  )
                                }
                                className="p-1 cursor-pointer"
                              >
                                <Minus className="w-3 h-3" />
                              </button>
                              <span className="px-2 text-xs font-bold">{item.quantity}</span>
                              <button
                                type="button"
                                onClick={() =>
                                  setCart((prev) =>
                                    prev.map((x) =>
                                      x.product_id === item.product_id
                                        ? {
                                            ...x,
                                            quantity: x.quantity + 1,
                                            line_total: (x.quantity + 1) * x.unit_price,
                                          }
                                        : x
                                    )
                                  )
                                }
                                className="p-1 cursor-pointer"
                              >
                                <Plus className="w-3 h-3" />
                              </button>
                            </div>
                            <button
                              type="button"
                              onClick={() => setCart((prev) => prev.filter((x) => x.product_id !== item.product_id))}
                              className="p-1 text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      </div>
                    ))
                  )}
                </div>
                {cart.length > 0 && (
                  <div className="p-5 border-t border-stone-200 space-y-3 bg-stone-50">
                    <div className="flex justify-between text-sm font-extrabold">
                      <span>{t.subtotal}</span>
                      <span>{formatStorePrice(subtotal, currency)}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setCheckoutStep('checkout')}
                      className="w-full py-3 rounded-2xl bg-emerald-900 hover:bg-emerald-800 text-white text-sm font-extrabold cursor-pointer"
                    >
                      {t.checkout}
                    </button>
                  </div>
                )}
              </>
            )}

            {checkoutStep === 'checkout' && (
              <>
                <div className="flex-1 overflow-y-auto p-5 space-y-3 text-xs">
                  <input
                    type="text"
                    value={custName}
                    onChange={(e) => setCustName(e.target.value)}
                    placeholder={`${t.fullName} *`}
                    className="w-full border border-stone-300 rounded-xl px-3 py-2.5"
                  />
                  <input
                    type="tel"
                    value={custPhone}
                    onChange={(e) => setCustPhone(e.target.value)}
                    placeholder={`${t.phone} *`}
                    className="w-full border border-stone-300 rounded-xl px-3 py-2.5"
                  />
                  {storeData.cities.some((c) => c.is_active) && (
                    <select
                      value={selectedCityId}
                      onChange={(e) => setSelectedCityId(e.target.value)}
                      className="w-full border border-stone-300 rounded-xl px-3 py-2.5 bg-white font-bold"
                    >
                      {storeData.cities
                        .filter((c) => c.is_active)
                        .map((c) => (
                          <option key={c.id} value={c.id}>
                            {pickStoreLangField(c as unknown as Record<string, unknown>, 'name', lang)} ({formatStorePrice(c.delivery_fee, currency)})
                          </option>
                        ))}
                    </select>
                  )}
                  <textarea
                    rows={2}
                    value={custAddress}
                    onChange={(e) => setCustAddress(e.target.value)}
                    placeholder={`${t.address} *`}
                    className="w-full border border-stone-300 rounded-xl px-3 py-2"
                  />
                  <input
                    type="text"
                    value={custTelegram}
                    onChange={(e) => setCustTelegram(e.target.value)}
                    placeholder={t.telegramUser}
                    className="w-full border border-stone-300 rounded-xl px-3 py-2"
                  />

                  {/* Coupon */}
                  <div className="flex gap-1.5">
                    <div className="relative flex-1">
                      <Tag className={`w-3.5 h-3.5 absolute top-1/2 -translate-y-1/2 text-stone-400 ${isRtl ? 'right-3' : 'left-3'}`} />
                      <input
                        type="text"
                        value={couponInput}
                        onChange={(e) => setCouponInput(e.target.value)}
                        placeholder={t.couponCode}
                        className={`w-full py-2 border border-stone-300 rounded-xl uppercase ${isRtl ? 'pr-8 pl-2' : 'pl-8 pr-2'}`}
                      />
                    </div>
                    <button
                      type="button"
                      onClick={handleApplyCoupon}
                      className="px-3 py-2 rounded-xl bg-stone-900 text-white font-bold cursor-pointer"
                    >
                      {t.applyCoupon}
                    </button>
                  </div>
                  {couponFeedback && (
                    <div className={`text-[11px] font-bold ${couponFeedback.ok ? 'text-emerald-700' : 'text-rose-600'}`}>
                      {couponFeedback.text}
                    </div>
                  )}

                  {/* Payment */}
                  <div className="space-y-2 pt-2 border-t border-stone-100">
                    <div className="font-bold text-stone-800">{t.paymentMethod}</div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => setPaymentMethod('bank_transfer')}
                        className={`flex-1 py-2 rounded-xl border font-bold cursor-pointer ${
                          paymentMethod === 'bank_transfer'
                            ? 'bg-emerald-900 text-white border-emerald-900'
                            : 'bg-white border-stone-300'
                        }`}
                      >
                        {t.bankTransfer}
                      </button>
                      {storeData.settings.allow_cod && (
                        <button
                          type="button"
                          onClick={() => setPaymentMethod('cod')}
                          className={`flex-1 py-2 rounded-xl border font-bold cursor-pointer ${
                            paymentMethod === 'cod'
                              ? 'bg-emerald-900 text-white border-emerald-900'
                              : 'bg-white border-stone-300'
                          }`}
                        >
                          {t.cod}
                        </button>
                      )}
                    </div>
                    {paymentMethod === 'bank_transfer' && (
                      <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 space-y-2">
                        {(storeData.settings.bank_name || storeData.settings.bank_account_number) && (
                          <div className="text-[11px] space-y-0.5 text-amber-950 font-bold">
                            {storeData.settings.bank_name && <div>{storeData.settings.bank_name}</div>}
                            {storeData.settings.bank_account_name && <div>{storeData.settings.bank_account_name}</div>}
                            {storeData.settings.bank_account_number && (
                              <div className="font-mono text-xs">{storeData.settings.bank_account_number}</div>
                            )}
                          </div>
                        )}
                        {bankNote && <p className="text-[11px] text-amber-900">{bankNote}</p>}
                        <input
                          type="text"
                          value={bankRef}
                          onChange={(e) => setBankRef(e.target.value)}
                          placeholder={t.bankRef}
                          className="w-full border border-amber-300 bg-white rounded-lg px-2.5 py-1.5"
                        />
                        <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-amber-400 text-amber-950 font-bold cursor-pointer">
                          {uploadingReceipt ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                          <span>{receiptUrl ? t.receiptUploaded : t.uploadReceipt}</span>
                          <input
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              if (f) void handleUploadReceipt(f);
                            }}
                          />
                        </label>
                      </div>
                    )}
                  </div>

                  <textarea
                    rows={2}
                    value={custNotes}
                    onChange={(e) => setCustNotes(e.target.value)}
                    placeholder={t.notes}
                    className="w-full border border-stone-300 rounded-xl px-3 py-2"
                  />

                  {orderError && (
                    <div className="rounded-xl bg-rose-50 border border-rose-200 p-2.5 text-rose-700 font-bold">
                      {orderError}
                    </div>
                  )}
                </div>
                <div className="p-5 border-t border-stone-200 bg-stone-50 space-y-2 text-xs">
                  <div className="flex justify-between">
                    <span>{t.subtotal}</span>
                    <span className="font-bold">{formatStorePrice(subtotal, currency)}</span>
                  </div>
                  {discountAmount > 0 && (
                    <div className="flex justify-between text-emerald-700">
                      <span>{t.discount}</span>
                      <span className="font-bold">-{formatStorePrice(discountAmount, currency)}</span>
                    </div>
                  )}
                  <div className="flex justify-between">
                    <span>{t.deliveryFee}</span>
                    <span className="font-bold">
                      {deliveryFee === 0 ? t.freeShipping : formatStorePrice(deliveryFee, currency)}
                    </span>
                  </div>
                  <div className="flex justify-between text-sm font-black pt-1.5 border-t border-stone-200">
                    <span>{t.total}</span>
                    <span className="text-emerald-900">{formatStorePrice(grandTotal, currency)}</span>
                  </div>
                  <div className="flex gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => setCheckoutStep('cart')}
                      className="px-4 py-3 rounded-2xl border border-stone-300 bg-white font-bold cursor-pointer"
                    >
                      <BackIcon className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      disabled={submittingOrder}
                      onClick={() => void handleSubmitOrder()}
                      className="flex-1 py-3 rounded-2xl bg-emerald-900 hover:bg-emerald-800 text-white text-sm font-extrabold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                    >
                      {submittingOrder && <Loader2 className="w-4 h-4 animate-spin" />}
                      {t.submitOrder}
                    </button>
                  </div>
                </div>
              </>
            )}

            {checkoutStep === 'done' && (
              <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-4">
                <div className="w-16 h-16 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center">
                  <Check className="w-8 h-8" />
                </div>
                <h4 className="text-lg font-extrabold text-stone-900">{t.orderSuccessTitle}</h4>
                <div className="rounded-2xl border border-stone-200 bg-stone-50 px-5 py-3 w-full">
                  <div className="text-[11px] text-stone-500">{t.orderNumber}</div>
                  <div className="text-lg font-mono font-black text-emerald-900 mt-1">{placedOrderId}</div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard?.writeText(placedOrderId);
                    setCopiedId(true);
                    setTimeout(() => setCopiedId(false), 1800);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-stone-300 text-xs font-bold cursor-pointer"
                >
                  {copiedId ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedId ? t.copied : t.copyOrderId}
                </button>
                <button
                  type="button"
                  onClick={() => setCartOpen(false)}
                  className="w-full py-3 rounded-2xl bg-emerald-900 text-white text-sm font-extrabold cursor-pointer"
                >
                  {t.close}
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Order Tracking Modal */}
      {trackOpen && (
        <div className="fixed inset-0 z-50 bg-stone-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-extrabold text-stone-900">{t.trackTitle}</h3>
              <button type="button" onClick={() => setTrackOpen(false)} className="cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="space-y-2.5 text-xs">
              <input
                type="text"
                value={trackId}
                onChange={(e) => setTrackId(e.target.value)}
                placeholder="ORD-123456"
                className="w-full border border-stone-300 rounded-xl px-3 py-2.5 font-mono uppercase"
              />
              <input
                type="tel"
                value={trackPhone}
                onChange={(e) => setTrackPhone(e.target.value)}
                placeholder={t.phone}
                className="w-full border border-stone-300 rounded-xl px-3 py-2.5"
              />
              <button
                type="button"
                disabled={trackLoading}
                onClick={() => void handleTrackOrder()}
                className="w-full py-2.5 rounded-xl bg-emerald-900 text-white font-extrabold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {trackLoading && <Loader2 className="w-4 h-4 animate-spin" />}
                {t.trackBtn}
              </button>
            </div>
            {trackError && (
              <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs font-bold text-rose-700">
                {trackError}
              </div>
            )}
            {trackedOrder && (
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-mono font-black text-stone-900">{trackedOrder.id}</span>
                  <span className="px-2.5 py-0.5 rounded-full bg-emerald-800 text-white font-bold">
                    {STORE_ORDER_STATUS_LABELS[trackedOrder.status]?.[lang] || trackedOrder.status}
                  </span>
                </div>
                <div className="text-stone-700">{trackedOrder.customer_name} — {trackedOrder.customer_city}</div>
                <div className="font-extrabold text-emerald-900 pt-1 border-t border-emerald-200">
                  {t.total}: {formatStorePrice(trackedOrder.total, currency)}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
