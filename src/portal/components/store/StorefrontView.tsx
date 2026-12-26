import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpDown,
  Award,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Clock,
  GalleryHorizontalEnd,
  Globe,
  GraduationCap,
  Heart,
  LayoutList,
  MessageCircle,
  Package,
  Search,
  ShieldCheck,
  ShoppingCart,
  Sparkles,
  Star,
  Truck,
  Users,
} from 'lucide-react';
import type {
  PortalContentItem,
  PortalSettingsConfig,
  StoreBanner,
  StoreFeatureCardIcon,
  StoreProduct,
  StorePublicData,
  StoreSettings,
  StoreTrainingFormat,
} from '../../bridge/types';
import {
  formatCountdownParts,
  getBannerSlideUrls,
  getProductPriceSummary,
  parseStoreFeatureCards,
  resolveDisplayedStoreBanners,
  resolveEffectiveProductPricing,
  resolveProductPreserveAnimation,
} from '../../utils/storeSheets';
import type { SupportedLang } from '../../bridge/translations';
import {
  doesProgramMatchFilterTab,
  formatProgramDurationByLang,
  getEffectiveProgramFilterTabs,
  getLocalizedItemField,
  getLocalizedProgramFilterLabel,
  getPortalUiText,
  getProgramEnrollmentState,
  resolveProgramCardVisuals,
} from '../../utils/portalSheets';
import {
  getLocalizedStoreBannerSubtitle,
  getLocalizedStoreBannerTitle,
  getLocalizedStoreCategoryName,
  getLocalizedStoreProductDesc,
  getLocalizedStoreProductName,
  getLocalizedStoreSetting,
  getStoreUiText,
} from '../../utils/storeI18n';
import { StoreImage } from './StoreImage';

interface StorefrontViewProps {
  storeData: StorePublicData;
  portalPrograms: PortalContentItem[];
  portalSettings?: PortalSettingsConfig;
  favorites: string[];
  botUsername?: string;
  lang?: SupportedLang;
  onSelectProduct: (product: StoreProduct) => void;
  onQuickAdd: (product: StoreProduct) => void;
  onToggleFavorite: (productId: string) => void;
  onSelectProgram: (program: PortalContentItem) => void;
}

const FEATURE_ICON_MAP: Record<StoreFeatureCardIcon, { icon: React.ReactNode; tone: string }> = {
  truck: { icon: <Truck className="w-4 h-4" />, tone: 'bg-emerald-50 text-emerald-800' },
  graduation: { icon: <GraduationCap className="w-4 h-4" />, tone: 'bg-amber-50 text-amber-700' },
  message: { icon: <MessageCircle className="w-4 h-4" />, tone: 'bg-sky-50 text-sky-700' },
  sparkles: { icon: <Sparkles className="w-4 h-4" />, tone: 'bg-violet-50 text-violet-700' },
  shield: { icon: <ShieldCheck className="w-4 h-4" />, tone: 'bg-teal-50 text-teal-800' },
  award: { icon: <Award className="w-4 h-4" />, tone: 'bg-amber-50 text-amber-800' },
  clock: { icon: <Clock className="w-4 h-4" />, tone: 'bg-indigo-50 text-indigo-700' },
  package: { icon: <Package className="w-4 h-4" />, tone: 'bg-slate-100 text-slate-800' },
  star: { icon: <Star className="w-4 h-4" />, tone: 'bg-yellow-50 text-amber-700' },
  globe: { icon: <Globe className="w-4 h-4" />, tone: 'bg-cyan-50 text-cyan-800' },
};

const HeroBannerCard: React.FC<{
  banner: StoreBanner;
  settings: StoreSettings;
  storeDisplayName: string;
  tagSuffix: string;
  lang: SupportedLang;
  isPrimaryHeading: boolean;
}> = ({ banner, storeDisplayName, tagSuffix, lang, isPrimaryHeading }) => {
  const slideUrls = useMemo(() => getBannerSlideUrls(banner), [banner]);
  const [slideIdx, setSlideIdx] = useState(0);

  useEffect(() => {
    setSlideIdx(0);
  }, [banner.id, slideUrls.length]);

  useEffect(() => {
    if (slideUrls.length <= 1) return;
    const id = window.setInterval(() => {
      setSlideIdx((prev) => (prev + 1) % slideUrls.length);
    }, 5500);
    return () => window.clearInterval(id);
  }, [slideUrls.length]);

  const currentImg = slideUrls[slideIdx % Math.max(1, slideUrls.length)] || '';
  const bannerTitle = getLocalizedStoreBannerTitle(banner, lang);
  const bannerSubtitle = getLocalizedStoreBannerSubtitle(banner, lang);

  return (
    <div className="relative overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-xs">
      <div className="grid grid-cols-1 lg:grid-cols-12 items-center">
        <div className="lg:col-span-6 p-7 sm:p-10 space-y-3.5">
          <p className="text-xs font-extrabold uppercase tracking-wide text-amber-700">
            {storeDisplayName} · {tagSuffix}
          </p>
          {isPrimaryHeading ? (
            <h1 className="text-2xl sm:text-3xl lg:text-4xl font-extrabold text-slate-900 font-amiri leading-snug">
              {bannerTitle}
            </h1>
          ) : (
            <h2 className="text-xl sm:text-2xl lg:text-3xl font-extrabold text-slate-900 font-amiri leading-snug">
              {bannerTitle}
            </h2>
          )}
          {bannerSubtitle && (
            <p className="text-sm sm:text-base text-slate-600 leading-relaxed max-w-xl">
              {bannerSubtitle}
            </p>
          )}
        </div>

        {/* Clean Slideshow Column (Fit Contain + Optional Animated GIF Pass-Through) */}
        <div className="lg:col-span-6 h-full relative group bg-slate-50 border-t lg:border-t-0 lg:border-s border-slate-100">
          <StoreImage
            src={currentImg}
            alt={bannerTitle || storeDisplayName}
            aspectClass="aspect-[16/10] lg:aspect-[16/11]"
            fitMode="contain"
            preserveAnimation={Boolean(banner.animate_slides)}
          />
          {slideUrls.length > 1 && (
            <>
              <button
                type="button"
                onClick={() =>
                  setSlideIdx((prev) => (prev - 1 + slideUrls.length) % slideUrls.length)
                }
                aria-label="Previous slide"
                className="absolute top-1/2 -translate-y-1/2 left-3 w-9 h-9 rounded-xl bg-white/90 hover:bg-white text-slate-900 shadow-md flex items-center justify-center opacity-85 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setSlideIdx((prev) => (prev + 1) % slideUrls.length)}
                aria-label="Next slide"
                className="absolute top-1/2 -translate-y-1/2 right-3 w-9 h-9 rounded-xl bg-white/90 hover:bg-white text-slate-900 shadow-md flex items-center justify-center opacity-85 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
              <div className="absolute bottom-3 inset-x-0 flex items-center justify-center gap-1.5">
                {slideUrls.map((_, sIdx) => (
                  <button
                    key={sIdx}
                    type="button"
                    onClick={() => setSlideIdx(sIdx)}
                    aria-label={`Slide ${sIdx + 1}`}
                    className={`h-2 rounded-full transition-all cursor-pointer ${
                      sIdx === slideIdx
                        ? 'w-6 bg-emerald-800 shadow'
                        : 'w-2 bg-slate-400/70 hover:bg-slate-600'
                    }`}
                  />
                ))}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

export const StorefrontView: React.FC<StorefrontViewProps> = ({
  storeData,
  portalPrograms,
  portalSettings,
  favorites,
  botUsername,
  lang = 'ar',
  onSelectProduct,
  onQuickAdd,
  onToggleFavorite,
  onSelectProgram,
}) => {
  const { settings, categories, products, banners } = storeData;
  const tUi = (key: string) => getStoreUiText(settings, key, lang);

  const formatLabels: Record<StoreTrainingFormat, string> = {
    online_live: tUi('format_online_live'),
    in_person: tUi('format_in_person'),
    recorded: tUi('format_recorded'),
  };

  const [activeCategory, setActiveCategory] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [sortBy, setSortBy] = useState<
    'featured' | 'promos' | 'price_asc' | 'price_desc' | 'favorites'
  >('featured');
  const [activeProgramTabId, setActiveProgramTabId] = useState<string>('all');
  const [mobileViewMode, setMobileViewMode] = useState<'slideshow' | 'compact'>('slideshow');
  const [mobileSlideIdx, setMobileSlideIdx] = useState<number>(0);
  const [mobileAutoPausedUntil, setMobileAutoPausedUntil] = useState<number>(0);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const mobileThumbStripRef = useRef<HTMLDivElement | null>(null);
  const mobileThumbBtnRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const [programMobileViewMode, setProgramMobileViewMode] = useState<'slideshow' | 'compact'>(
    'slideshow'
  );
  const [programSlideIdx, setProgramSlideIdx] = useState<number>(0);
  const [programAutoPausedUntil, setProgramAutoPausedUntil] = useState<number>(0);
  const programTouchStartRef = useRef<{ x: number; y: number } | null>(null);
  const programThumbStripRef = useRef<HTMLDivElement | null>(null);
  const programThumbBtnRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    setNowMs(Date.now());
  }, [banners, products]);

  const activeBanners = useMemo(
    () => resolveDisplayedStoreBanners(banners, nowMs),
    [banners, nowMs]
  );

  const hasLiveScheduleOrCountdown = useMemo(
    () =>
      products.some((p) => {
        if (!p.is_active || !p.promo_enabled) return false;
        const pr = resolveEffectiveProductPricing(p, nowMs);
        return pr.endsAtMs !== null || pr.startsAtMs !== null;
      }) ||
      banners.some(
        (b) =>
          b.is_active !== false &&
          Boolean((b.starts_at || '').trim() || (b.ends_at || '').trim())
      ),
    [products, banners, nowMs]
  );

  useEffect(() => {
    if (!hasLiveScheduleOrCountdown) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [hasLiveScheduleOrCountdown]);

  const activeFeatureCards = useMemo(
    () => parseStoreFeatureCards(settings.feature_cards_json).filter((c) => c.is_active !== false),
    [settings.feature_cards_json]
  );

  const activeCategories = useMemo(
    () =>
      categories
        .filter((c) => c.is_active)
        .sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0)),
    [categories]
  );

  const activePromoCount = useMemo(
    () =>
      products.filter((p) => p.is_active && resolveEffectiveProductPricing(p, nowMs).isPromoActive)
        .length,
    [products, nowMs]
  );

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = products.filter((p) => {
      if (!p.is_active) return false;
      if (activeCategory !== 'all' && p.category_id !== activeCategory) return false;
      if (sortBy === 'favorites' && !favorites.includes(p.id)) return false;
      if (sortBy === 'promos' && !resolveEffectiveProductPricing(p, nowMs).isPromoActive) {
        return false;
      }
      if (q) {
        const hay = [
          p.name,
          p.name_th,
          p.name_en,
          p.description,
          p.description_th,
          p.description_en,
          p.sku,
        ]
          .filter(Boolean)
          .some((s) => String(s).toLowerCase().includes(q));
        if (!hay) return false;
      }
      return true;
    });

    if (sortBy === 'price_asc') {
      return [...list].sort(
        (a, b) => getProductPriceSummary(a, nowMs).minPrice - getProductPriceSummary(b, nowMs).minPrice
      );
    }
    if (sortBy === 'price_desc') {
      return [...list].sort(
        (a, b) => getProductPriceSummary(b, nowMs).minPrice - getProductPriceSummary(a, nowMs).minPrice
      );
    }
    return [...list].sort((a, b) => {
      const orderDiff = (a.sort_order ?? 9999) - (b.sort_order ?? 9999);
      if (orderDiff !== 0) return orderDiff;
      return Number(b.is_featured) - Number(a.is_featured);
    });
  }, [products, activeCategory, searchQuery, sortBy, favorites, nowMs]);

  useEffect(() => {
    setMobileSlideIdx(0);
  }, [activeCategory, searchQuery, sortBy]);

  useEffect(() => {
    if (filteredProducts.length > 0 && mobileSlideIdx >= filteredProducts.length) {
      setMobileSlideIdx(0);
    }
  }, [filteredProducts.length, mobileSlideIdx]);

  useEffect(() => {
    if (mobileViewMode !== 'slideshow' || filteredProducts.length <= 1) return;
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (prefersReducedMotion) return;

    const id = window.setInterval(() => {
      if (Date.now() < mobileAutoPausedUntil) return;
      setMobileSlideIdx((prev) => (prev + 1) % filteredProducts.length);
    }, 4500);
    return () => window.clearInterval(id);
  }, [mobileViewMode, filteredProducts.length, mobileAutoPausedUntil]);

  useEffect(() => {
    if (mobileViewMode !== 'slideshow') return;
    const strip = mobileThumbStripRef.current;
    const btn = mobileThumbBtnRefs.current[mobileSlideIdx];
    if (!strip || !btn) return;
    const targetLeft = btn.offsetLeft - strip.clientWidth / 2 + btn.clientWidth / 2;
    strip.scrollTo({ left: targetLeft, behavior: 'smooth' });
  }, [mobileSlideIdx, mobileViewMode, filteredProducts.length]);

  const programFilterTabs = useMemo(
    () => getEffectiveProgramFilterTabs(portalSettings),
    [portalSettings]
  );

  const activeProgramTab = useMemo(
    () => programFilterTabs.find((t) => t.id === activeProgramTabId) || null,
    [programFilterTabs, activeProgramTabId]
  );

  const storePrograms = useMemo(() => {
    return portalPrograms
      .filter((p) => p.enabled !== false && p.showInStore !== false)
      .filter((p) => doesProgramMatchFilterTab(p, activeProgramTab))
      .sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0));
  }, [portalPrograms, activeProgramTab]);

  useEffect(() => {
    setProgramSlideIdx(0);
  }, [activeProgramTabId]);

  useEffect(() => {
    if (storePrograms.length > 0 && programSlideIdx >= storePrograms.length) {
      setProgramSlideIdx(0);
    }
  }, [storePrograms.length, programSlideIdx]);

  useEffect(() => {
    if (programMobileViewMode !== 'slideshow' || storePrograms.length <= 1) return;
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (prefersReducedMotion) return;

    const id = window.setInterval(() => {
      if (Date.now() < programAutoPausedUntil) return;
      setProgramSlideIdx((prev) => (prev + 1) % storePrograms.length);
    }, 5200);
    return () => window.clearInterval(id);
  }, [programMobileViewMode, storePrograms.length, programAutoPausedUntil]);

  useEffect(() => {
    if (programMobileViewMode !== 'slideshow') return;
    const strip = programThumbStripRef.current;
    const btn = programThumbBtnRefs.current[programSlideIdx];
    if (!strip || !btn) return;
    const targetLeft = btn.offsetLeft - strip.clientWidth / 2 + btn.clientWidth / 2;
    strip.scrollTo({ left: targetLeft, behavior: 'smooth' });
  }, [programSlideIdx, programMobileViewMode, storePrograms.length]);

  const tgHandle = (settings.telegram_username || botUsername || '').replace(/^@/, '').trim();
  const categoryNameById = useMemo(() => {
    const m = new Map<string, string>();
    categories.forEach((c) => m.set(c.id, getLocalizedStoreCategoryName(c, lang)));
    return m;
  }, [categories, lang]);

  const storeDisplayName = getLocalizedStoreSetting(settings, 'store_name', lang);

  return (
    <div className="space-y-12 pb-16">
      {/* Scheduled Multi-Card Banners & Dynamic Feature Cards */}
      {(activeBanners.length > 0 || activeFeatureCards.length > 0) && (
        <section className="mx-auto max-w-6xl px-4 sm:px-6 pt-6 sm:pt-8 space-y-5">
          {activeBanners.map((ban, idx) => (
            <HeroBannerCard
              key={ban.id}
              banner={ban}
              settings={settings}
              storeDisplayName={storeDisplayName}
              tagSuffix={tUi('hero_tag_suffix')}
              lang={lang}
              isPrimaryHeading={idx === 0}
            />
          ))}

          {/* Dynamic Service Feature Cards */}
          {activeFeatureCards.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {activeFeatureCards.map((fc) => {
                const iconMeta = FEATURE_ICON_MAP[fc.icon] || FEATURE_ICON_MAP.sparkles;
                const fcTitle =
                  lang === 'th'
                    ? fc.title_th?.trim() || fc.title
                    : lang === 'en'
                    ? fc.title_en?.trim() || fc.title
                    : fc.title;
                const fcDesc =
                  lang === 'th'
                    ? fc.description_th?.trim() || fc.description
                    : lang === 'en'
                    ? fc.description_en?.trim() || fc.description
                    : fc.description;
                return (
                  <div
                    key={fc.id}
                    className="rounded-2xl border border-slate-200 bg-white px-4 py-3.5 flex items-center gap-3 shadow-2xs"
                  >
                    <div
                      className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${iconMeta.tone}`}
                    >
                      {iconMeta.icon}
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-extrabold text-slate-900 truncate">{fcTitle}</div>
                      {fcDesc && <div className="text-[11px] text-slate-500 line-clamp-2">{fcDesc}</div>}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Store Product Catalog */}
      <section id="store-catalog" className="mx-auto max-w-6xl px-4 sm:px-6 space-y-6">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs font-extrabold text-emerald-800">{tUi('catalog_kicker')}</p>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 font-amiri">
              {tUi('catalog_title')}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative min-w-[210px] flex-1 sm:flex-initial">
              <Search
                className={`w-4 h-4 text-slate-400 absolute ${
                  lang === 'ar' ? 'right-3' : 'left-3'
                } top-1/2 -translate-y-1/2 pointer-events-none`}
              />
              <input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={tUi('search_placeholder')}
                className={`w-full rounded-xl border border-slate-300 bg-white ${
                  lang === 'ar' ? 'pr-9 pl-3' : 'pl-9 pr-3'
                } py-2 text-xs font-semibold text-slate-900 focus:border-emerald-700 focus:outline-none`}
              />
            </div>

            <div className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2">
              <ArrowUpDown className="w-3.5 h-3.5 text-slate-500" />
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
                className="bg-transparent text-xs font-bold text-slate-800 focus:outline-none cursor-pointer"
              >
                <option value="featured">{tUi('sort_featured')}</option>
                <option value="promos">
                  {tUi('sort_promos')} ({activePromoCount})
                </option>
                <option value="price_asc">{tUi('sort_price_asc')}</option>
                <option value="price_desc">{tUi('sort_price_desc')}</option>
                <option value="favorites">
                  {tUi('sort_favorites')} ({favorites.length})
                </option>
              </select>
            </div>
          </div>
        </div>

        {/* Category Filter Tabs & Mobile View Switch */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setActiveCategory('all')}
              className={`px-4 py-2 rounded-xl text-xs font-extrabold whitespace-nowrap cursor-pointer border transition-colors ${
                activeCategory === 'all'
                  ? 'bg-emerald-800 text-white border-emerald-800'
                  : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300'
              }`}
            >
              {tUi('cat_all')} ({products.filter((p) => p.is_active).length})
            </button>
            {activeCategories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setActiveCategory(cat.id)}
                className={`px-4 py-2 rounded-xl text-xs font-extrabold whitespace-nowrap cursor-pointer border transition-colors ${
                  activeCategory === cat.id
                    ? 'bg-emerald-800 text-white border-emerald-800'
                    : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300'
                }`}
              >
                {getLocalizedStoreCategoryName(cat, lang)}
              </button>
            ))}
          </div>

          {filteredProducts.length > 0 && (
            <div className="inline-flex lg:hidden items-center gap-1 rounded-xl border border-slate-200 bg-white p-1 self-start sm:self-auto shrink-0">
              <button
                type="button"
                onClick={() => {
                  setMobileViewMode('slideshow');
                  setMobileAutoPausedUntil(Date.now() + 5000);
                }}
                className={`px-3 py-1.5 rounded-lg text-[11px] font-extrabold whitespace-nowrap inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                  mobileViewMode === 'slideshow'
                    ? 'bg-emerald-800 text-white'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                <GalleryHorizontalEnd className="w-3.5 h-3.5 shrink-0" />
                <span>{tUi('mobile_view_slideshow')}</span>
              </button>
              <button
                type="button"
                onClick={() => setMobileViewMode('compact')}
                className={`px-3 py-1.5 rounded-lg text-[11px] font-extrabold whitespace-nowrap inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                  mobileViewMode === 'compact'
                    ? 'bg-emerald-800 text-white'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                <LayoutList className="w-3.5 h-3.5 shrink-0" />
                <span>{tUi('mobile_view_compact')}</span>
              </button>
            </div>
          )}
        </div>

        {/* Product Catalog Content */}
        {filteredProducts.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm font-semibold text-slate-500">
            {tUi('no_products_found')}
          </div>
        ) : (
          <>
            {/* Mobile & Tablet (< lg): Slideshow + Thumbnail Strip OR Compact List */}
            <div className="lg:hidden">
              {mobileViewMode === 'slideshow' ? (
                (() => {
                  const safeIdx = Math.min(mobileSlideIdx, filteredProducts.length - 1);
                  const product = filteredProducts[safeIdx];
                  const summary = getProductPriceSummary(product, nowMs);
                  const { pricing } = summary;
                  const isFav = favorites.includes(product.id);
                  const outOfStock = product.stock <= 0;
                  const catLabel =
                    categoryNameById.get(product.category_id) || tUi('default_category_label');
                  const prodName = getLocalizedStoreProductName(product, lang);
                  const prodDesc = getLocalizedStoreProductDesc(product, lang);
                  const countdown =
                    pricing.isPromoActive && pricing.showCountdown && pricing.endsAtMs !== null
                      ? formatCountdownParts(pricing.endsAtMs, nowMs)
                      : null;
                  const promoBadgeText =
                    lang === 'th'
                      ? product.promo_label_th?.trim() || product.promo_label?.trim()
                      : lang === 'en'
                      ? product.promo_label_en?.trim() || product.promo_label?.trim()
                      : product.promo_label?.trim();

                  const goNextSlide = () => {
                    setMobileAutoPausedUntil(Date.now() + 9000);
                    setMobileSlideIdx((prev) => (prev + 1) % filteredProducts.length);
                  };
                  const goPrevSlide = () => {
                    setMobileAutoPausedUntil(Date.now() + 9000);
                    setMobileSlideIdx(
                      (prev) => (prev - 1 + filteredProducts.length) % filteredProducts.length
                    );
                  };

                  return (
                    <div className="space-y-3.5">
                      <article
                        className="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-xs"
                        onTouchStart={(e) => {
                          const t = e.touches[0];
                          if (t) touchStartRef.current = { x: t.clientX, y: t.clientY };
                        }}
                        onTouchEnd={(e) => {
                          const start = touchStartRef.current;
                          touchStartRef.current = null;
                          const end = e.changedTouches[0];
                          if (!start || !end || filteredProducts.length <= 1) return;
                          const dx = end.clientX - start.x;
                          const dy = end.clientY - start.y;
                          if (Math.abs(dx) > 42 && Math.abs(dx) > Math.abs(dy)) {
                            const isRtl = lang === 'ar';
                            if ((isRtl && dx > 0) || (!isRtl && dx < 0)) {
                              goNextSlide();
                            } else {
                              goPrevSlide();
                            }
                          }
                        }}
                      >
                        <div
                          onClick={() => onSelectProduct(product)}
                          className="relative cursor-pointer overflow-hidden border-b border-slate-100 bg-white"
                        >
                          <StoreImage
                            src={product.image_url}
                            alt={prodName}
                            aspectClass="aspect-[4/3]"
                            fitMode="contain"
                            preserveAnimation={resolveProductPreserveAnimation(product)}
                            className="w-full h-full object-contain p-3"
                          />

                          {pricing.isPromoActive && pricing.discountPercent > 0 && (
                            <div className="absolute top-3 right-3 px-2.5 py-1 rounded-lg bg-rose-600 text-white text-[11px] font-extrabold shadow-xs tabular-nums">
                              -{pricing.discountPercent}%{promoBadgeText ? ` · ${promoBadgeText}` : ''}
                            </div>
                          )}

                          {product.free_shipping && (
                            <div
                              className={`absolute ${
                                pricing.isPromoActive && pricing.discountPercent > 0 ? 'top-11' : 'top-3'
                              } right-3 px-2 py-0.5 rounded-lg bg-teal-700 text-white text-[10px] font-extrabold shadow-xs inline-flex items-center gap-1`}
                            >
                              <Truck className="w-3 h-3 shrink-0" />
                              <span>{tUi('free_shipping_included_badge')}</span>
                            </div>
                          )}

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setMobileAutoPausedUntil(Date.now() + 9000);
                              onToggleFavorite(product.id);
                            }}
                            aria-label={tUi('favorite_label')}
                            className={`absolute top-3 left-3 w-11 h-11 rounded-xl border backdrop-blur-xs cursor-pointer transition-colors flex items-center justify-center ${
                              isFav
                                ? 'bg-rose-50 text-rose-600 border-rose-200'
                                : 'bg-white/95 text-slate-500 border-slate-200 hover:text-rose-600'
                            }`}
                          >
                            <Heart className={`w-4 h-4 ${isFav ? 'fill-current' : ''}`} />
                          </button>

                          {filteredProducts.length > 1 && (
                            <>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  lang === 'ar' ? goNextSlide() : goPrevSlide();
                                }}
                                aria-label="Previous product"
                                className="absolute top-1/2 -translate-y-1/2 left-2.5 w-11 h-11 rounded-xl bg-white/90 hover:bg-white text-slate-800 border border-slate-200 shadow-sm flex items-center justify-center cursor-pointer"
                              >
                                <ChevronLeft className="w-5 h-5" />
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  lang === 'ar' ? goPrevSlide() : goNextSlide();
                                }}
                                aria-label="Next product"
                                className="absolute top-1/2 -translate-y-1/2 right-2.5 w-11 h-11 rounded-xl bg-white/90 hover:bg-white text-slate-800 border border-slate-200 shadow-sm flex items-center justify-center cursor-pointer"
                              >
                                <ChevronRight className="w-5 h-5" />
                              </button>
                            </>
                          )}

                          {outOfStock && (
                            <div className="absolute inset-0 bg-slate-950/55 flex items-center justify-center">
                              <span className="px-3 py-1 rounded-lg bg-white text-slate-900 text-xs font-extrabold">
                                {tUi('out_of_stock')}
                              </span>
                            </div>
                          )}
                        </div>

                        <div className="p-4 sm:p-5 space-y-2.5">
                          <div className="flex items-center justify-between gap-2 text-[11px] font-bold text-slate-500">
                            <span>
                              {catLabel} · <span className="font-mono tabular-nums">{product.sku}</span>
                            </span>
                            <span dir="ltr" className="font-mono tabular-nums text-slate-600">
                              {safeIdx + 1} / {filteredProducts.length}
                            </span>
                          </div>

                          <h3
                            onClick={() => onSelectProduct(product)}
                            className="text-base sm:text-lg font-extrabold text-slate-900 hover:text-emerald-800 cursor-pointer"
                          >
                            {prodName}
                          </h3>

                          {prodDesc && (
                            <p className="text-xs text-slate-600 leading-relaxed line-clamp-2">
                              {prodDesc}
                            </p>
                          )}

                          {countdown && countdown.active && (
                            <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-1.5 flex items-center justify-between gap-2 text-[11px] font-extrabold text-amber-900">
                              <span className="inline-flex items-center gap-1">
                                <Clock className="w-3.5 h-3.5 text-amber-700" />
                                <span>{tUi('promo_ends_in')}</span>
                              </span>
                              <span dir="ltr" className="font-mono tabular-nums text-rose-700">
                                {countdown.days > 0 ? `${countdown.days}d ` : ''}
                                {countdown.hours}:{countdown.minutes}:{countdown.seconds}
                              </span>
                            </div>
                          )}

                          <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-3">
                            <div>
                              <span
                                className={`text-lg font-extrabold tabular-nums ${
                                  pricing.isPromoActive ? 'text-rose-700' : 'text-emerald-900'
                                }`}
                              >
                                {summary.hasRange
                                  ? `${summary.minPrice} - ${summary.maxPrice}`
                                  : summary.defaultPrice}{' '}
                                {settings.currency}
                              </span>
                              {pricing.crossedOutPrice !== null &&
                                pricing.crossedOutPrice > summary.minPrice && (
                                  <span className="block text-[11px] text-slate-400 line-through tabular-nums">
                                    {pricing.crossedOutPrice} {settings.currency}
                                  </span>
                                )}
                            </div>

                            <button
                              type="button"
                              disabled={outOfStock}
                              onClick={() => {
                                setMobileAutoPausedUntil(Date.now() + 9000);
                                onQuickAdd(product);
                              }}
                              className="min-h-[44px] px-4 py-2 rounded-xl bg-emerald-800 hover:bg-emerald-900 disabled:bg-slate-300 text-white text-xs font-extrabold inline-flex items-center gap-2 transition-colors cursor-pointer shrink-0"
                            >
                              <ShoppingCart className="w-4 h-4 shrink-0" />
                              <span>{outOfStock ? tUi('out_of_stock') : tUi('add_to_cart')}</span>
                            </button>
                          </div>
                        </div>
                      </article>

                      {/* Bottom Thumbnail Strip */}
                      {filteredProducts.length > 1 && (
                        <div
                          ref={mobileThumbStripRef}
                          className="flex items-stretch gap-2.5 overflow-x-auto pb-1.5"
                        >
                          {filteredProducts.map((item, idx) => {
                            const itemSum = getProductPriceSummary(item, nowMs);
                            const itemTitle = getLocalizedStoreProductName(item, lang);
                            const active = idx === safeIdx;
                            return (
                              <button
                                key={item.id}
                                ref={(el) => {
                                  mobileThumbBtnRefs.current[idx] = el;
                                }}
                                type="button"
                                onClick={() => {
                                  setMobileAutoPausedUntil(Date.now() + 9000);
                                  setMobileSlideIdx(idx);
                                }}
                                className={`shrink-0 w-36 rounded-xl border p-2 text-start transition-colors cursor-pointer flex items-center gap-2 ${
                                  active
                                    ? 'border-emerald-700 bg-emerald-50/70 ring-1 ring-emerald-700/20'
                                    : 'border-slate-200 bg-white hover:border-slate-300'
                                }`}
                              >
                                <div className="w-11 h-11 rounded-lg bg-slate-50 border border-slate-100 overflow-hidden shrink-0">
                                  <StoreImage
                                    src={item.image_url}
                                    alt={itemTitle}
                                    aspectClass="aspect-square"
                                    fitMode="contain"
                                  />
                                </div>
                                <div className="min-w-0 flex-1">
                                  <div className="text-[11px] font-extrabold text-slate-900 truncate">
                                    {itemTitle}
                                  </div>
                                  <div className="text-[11px] font-bold text-emerald-800 tabular-nums mt-0.5">
                                    {itemSum.minPrice} {settings.currency}
                                  </div>
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })()
              ) : (
                <div className="space-y-2.5">
                  {filteredProducts.map((product) => {
                    const summary = getProductPriceSummary(product, nowMs);
                    const { pricing } = summary;
                    const isFav = favorites.includes(product.id);
                    const outOfStock = product.stock <= 0;
                    const catLabel =
                      categoryNameById.get(product.category_id) || tUi('default_category_label');
                    const prodName = getLocalizedStoreProductName(product, lang);

                    return (
                      <article
                        key={product.id}
                        className="rounded-2xl border border-slate-200 bg-white p-3 flex items-center gap-3 shadow-2xs"
                      >
                        <div
                          onClick={() => onSelectProduct(product)}
                          className="w-16 h-16 rounded-xl border border-slate-100 bg-slate-50 overflow-hidden shrink-0 cursor-pointer relative"
                        >
                          <StoreImage
                            src={product.image_url}
                            alt={prodName}
                            aspectClass="aspect-square"
                            fitMode="contain"
                            preserveAnimation={resolveProductPreserveAnimation(product)}
                          />
                          {pricing.isPromoActive && pricing.discountPercent > 0 && (
                            <span className="absolute bottom-0.5 right-0.5 px-1 py-0.5 rounded bg-rose-600 text-white text-[9px] font-extrabold tabular-nums">
                              -{pricing.discountPercent}%
                            </span>
                          )}
                        </div>

                        <div
                          onClick={() => onSelectProduct(product)}
                          className="min-w-0 flex-1 cursor-pointer space-y-0.5"
                        >
                          <div className="text-[10px] font-bold text-slate-500 truncate flex items-center gap-1.5">
                            <span className="truncate">{catLabel}</span>
                            {product.free_shipping && (
                              <span className="px-1.5 py-0.5 rounded bg-teal-50 text-teal-800 font-extrabold text-[9px] shrink-0 inline-flex items-center gap-0.5">
                                <Truck className="w-2.5 h-2.5" />
                                <span>{tUi('free_shipping_included_badge')}</span>
                              </span>
                            )}
                          </div>
                          <h3 className="text-sm font-extrabold text-slate-900 truncate">
                            {prodName}
                          </h3>
                          <div className="flex items-baseline gap-1.5">
                            <span
                              className={`text-sm font-extrabold tabular-nums ${
                                pricing.isPromoActive ? 'text-rose-700' : 'text-emerald-900'
                              }`}
                            >
                              {summary.hasRange
                                ? `${summary.minPrice} - ${summary.maxPrice}`
                                : summary.defaultPrice}{' '}
                              {settings.currency}
                            </span>
                            {pricing.crossedOutPrice !== null &&
                              pricing.crossedOutPrice > summary.minPrice && (
                                <span className="text-[11px] text-slate-400 line-through tabular-nums">
                                  {pricing.crossedOutPrice}
                                </span>
                              )}
                            {outOfStock && (
                              <span className="text-[10px] font-extrabold text-rose-700">
                                · {tUi('out_of_stock')}
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => onToggleFavorite(product.id)}
                            aria-label={tUi('favorite_label')}
                            className={`w-10 h-10 rounded-xl border flex items-center justify-center cursor-pointer transition-colors ${
                              isFav
                                ? 'bg-rose-50 text-rose-600 border-rose-200'
                                : 'bg-white text-slate-500 border-slate-200 hover:text-rose-600'
                            }`}
                          >
                            <Heart className={`w-4 h-4 ${isFav ? 'fill-current' : ''}`} />
                          </button>
                          <button
                            type="button"
                            disabled={outOfStock}
                            onClick={() => onQuickAdd(product)}
                            aria-label={outOfStock ? tUi('out_of_stock') : tUi('add_to_cart')}
                            className="w-11 h-11 rounded-xl bg-emerald-800 hover:bg-emerald-900 disabled:bg-slate-300 text-white flex items-center justify-center cursor-pointer transition-colors"
                          >
                            <ShoppingCart className="w-4 h-4" />
                          </button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Desktop (>= lg): Classic 3-Column Product Grid */}
            <div className="hidden lg:grid lg:grid-cols-3 gap-6">
              {filteredProducts.map((product) => {
                const summary = getProductPriceSummary(product, nowMs);
                const { pricing } = summary;
                const isFav = favorites.includes(product.id);
                const outOfStock = product.stock <= 0;
                const catLabel =
                  categoryNameById.get(product.category_id) || tUi('default_category_label');
                const prodName = getLocalizedStoreProductName(product, lang);
                const prodDesc = getLocalizedStoreProductDesc(product, lang);
                const countdown =
                  pricing.isPromoActive && pricing.showCountdown && pricing.endsAtMs !== null
                    ? formatCountdownParts(pricing.endsAtMs, nowMs)
                    : null;
                const promoBadgeText =
                  lang === 'th'
                    ? product.promo_label_th?.trim() || product.promo_label?.trim()
                    : lang === 'en'
                    ? product.promo_label_en?.trim() || product.promo_label?.trim()
                    : product.promo_label?.trim();

                return (
                  <article
                    key={product.id}
                    className="group rounded-2xl border border-slate-200 bg-white overflow-hidden flex flex-col justify-between shadow-xs hover:border-emerald-300 transition-colors"
                  >
                    <div>
                      <div
                        onClick={() => onSelectProduct(product)}
                        className="relative cursor-pointer overflow-hidden border-b border-slate-100 bg-white"
                      >
                        <StoreImage
                          src={product.image_url}
                          alt={prodName}
                          aspectClass="aspect-[4/3]"
                          fitMode="contain"
                          preserveAnimation={resolveProductPreserveAnimation(product)}
                          className="w-full h-full object-contain p-2 group-hover:scale-[1.03] transition-transform duration-300"
                        />

                        {pricing.isPromoActive && pricing.discountPercent > 0 && (
                          <div className="absolute top-3 right-3 px-2.5 py-1 rounded-lg bg-rose-600 text-white text-[11px] font-extrabold shadow-xs tabular-nums">
                            -{pricing.discountPercent}%{promoBadgeText ? ` · ${promoBadgeText}` : ''}
                          </div>
                        )}

                        {product.free_shipping && (
                          <div
                            className={`absolute ${
                              pricing.isPromoActive && pricing.discountPercent > 0 ? 'top-11' : 'top-3'
                            } right-3 px-2 py-0.5 rounded-lg bg-teal-700 text-white text-[10px] font-extrabold shadow-xs inline-flex items-center gap-1`}
                          >
                            <Truck className="w-3 h-3 shrink-0" />
                            <span>{tUi('free_shipping_included_badge')}</span>
                          </div>
                        )}

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onToggleFavorite(product.id);
                          }}
                          aria-label={tUi('favorite_label')}
                          className={`absolute top-3 left-3 p-2 rounded-xl border backdrop-blur-xs cursor-pointer transition-colors ${
                            isFav
                              ? 'bg-rose-50 text-rose-600 border-rose-200'
                              : 'bg-white/90 text-slate-500 border-slate-200 hover:text-rose-600'
                          }`}
                        >
                          <Heart className={`w-4 h-4 ${isFav ? 'fill-current' : ''}`} />
                        </button>

                        {outOfStock && (
                          <div className="absolute inset-0 bg-slate-950/55 flex items-center justify-center">
                            <span className="px-3 py-1 rounded-lg bg-white text-slate-900 text-xs font-extrabold">
                              {tUi('out_of_stock')}
                            </span>
                          </div>
                        )}
                      </div>

                      <div className="p-5 space-y-2">
                        <div className="flex items-center justify-between gap-2 text-[11px] font-bold text-slate-500">
                          <span>{catLabel}</span>
                          <span className="font-mono tabular-nums">{product.sku}</span>
                        </div>

                        <h3
                          onClick={() => onSelectProduct(product)}
                          className="text-base font-extrabold text-slate-900 hover:text-emerald-800 cursor-pointer line-clamp-1"
                        >
                          {prodName}
                        </h3>

                        <p className="text-xs text-slate-600 leading-relaxed line-clamp-2 min-h-[36px]">
                          {prodDesc}
                        </p>

                        {countdown && countdown.active && (
                          <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-1.5 flex items-center justify-between gap-2 text-[11px] font-extrabold text-amber-900">
                            <span className="inline-flex items-center gap-1">
                              <Clock className="w-3.5 h-3.5 text-amber-700" />
                              <span>{tUi('promo_ends_in')}</span>
                            </span>
                            <span dir="ltr" className="font-mono tabular-nums text-rose-700">
                              {countdown.days > 0 ? `${countdown.days}d ` : ''}
                              {countdown.hours}:{countdown.minutes}:{countdown.seconds}
                            </span>
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="px-5 pb-5 pt-2 flex items-center justify-between gap-3 border-t border-slate-100">
                      <div>
                        <div className="flex items-baseline gap-1.5">
                          <span
                            className={`text-lg font-extrabold tabular-nums ${
                              pricing.isPromoActive ? 'text-rose-700' : 'text-emerald-900'
                            }`}
                          >
                            {summary.hasRange
                              ? `${summary.minPrice} - ${summary.maxPrice}`
                              : summary.defaultPrice}{' '}
                            {settings.currency}
                          </span>
                        </div>
                        {pricing.crossedOutPrice !== null && pricing.crossedOutPrice > summary.minPrice && (
                          <span className="text-[11px] text-slate-400 line-through tabular-nums">
                            {pricing.crossedOutPrice} {settings.currency}
                          </span>
                        )}
                      </div>

                      <button
                        type="button"
                        disabled={outOfStock}
                        onClick={() => onQuickAdd(product)}
                        title={outOfStock ? tUi('out_of_stock') : tUi('add_to_cart')}
                        aria-label={outOfStock ? tUi('out_of_stock') : tUi('add_to_cart')}
                        className="p-2.5 rounded-xl bg-emerald-800 hover:bg-emerald-900 disabled:bg-slate-300 text-white inline-flex items-center justify-center transition-colors cursor-pointer shrink-0"
                      >
                        <ShoppingCart className="w-4 h-4" />
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          </>
        )}
      </section>

      {/* Unified Training Programs Section */}
      <section id="store-programs" className="mx-auto max-w-6xl px-4 sm:px-6 space-y-6 pt-4">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-t border-slate-200 pt-10">
          <div className="space-y-1">
            <p className="text-xs font-extrabold text-amber-700">
              {portalSettings
                ? getPortalUiText(portalSettings, 'programs_kicker', lang) || tUi('programs_kicker')
                : tUi('programs_kicker')}
            </p>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 font-amiri">
              {portalSettings
                ? getPortalUiText(portalSettings, 'programs_heading', lang) || tUi('programs_title')
                : tUi('programs_title')}
            </h2>
            <p className="text-xs sm:text-sm text-slate-600">
              {portalSettings
                ? getPortalUiText(portalSettings, 'programs_subheading', lang) || tUi('programs_desc')
                : tUi('programs_desc')}
            </p>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
            <div className="flex flex-wrap gap-2">
              {programFilterTabs.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveProgramTabId(tab.id)}
                  className={`px-3.5 py-2 rounded-xl text-xs font-extrabold border cursor-pointer transition-colors ${
                    activeProgramTabId === tab.id
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300'
                  }`}
                >
                  {getLocalizedProgramFilterLabel(tab, lang)}
                </button>
              ))}
            </div>

            {storePrograms.length > 0 && (
              <div className="inline-flex lg:hidden items-center gap-1 rounded-xl border border-slate-200 bg-white p-1 self-start sm:self-auto shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setProgramMobileViewMode('slideshow');
                    setProgramAutoPausedUntil(Date.now() + 5000);
                  }}
                  className={`px-3 py-1.5 rounded-lg text-[11px] font-extrabold whitespace-nowrap inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                    programMobileViewMode === 'slideshow'
                      ? 'bg-emerald-800 text-white'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  <GalleryHorizontalEnd className="w-3.5 h-3.5 shrink-0" />
                  <span>{tUi('mobile_view_slideshow')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setProgramMobileViewMode('compact')}
                  className={`px-3 py-1.5 rounded-lg text-[11px] font-extrabold whitespace-nowrap inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                    programMobileViewMode === 'compact'
                      ? 'bg-emerald-800 text-white'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  <LayoutList className="w-3.5 h-3.5 shrink-0" />
                  <span>{tUi('mobile_view_compact')}</span>
                </button>
              </div>
            )}
          </div>
        </div>

        {storePrograms.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
            {tUi('no_programs_found')}
          </div>
        ) : (
          <>
            {/* Mobile & Tablet (< lg): Slideshow + Thumbnail Strip OR Compact List */}
            <div className="lg:hidden">
              {programMobileViewMode === 'slideshow' ? (
                (() => {
                  const safeProgIdx = Math.min(programSlideIdx, storePrograms.length - 1);
                  const prog = storePrograms[safeProgIdx];
                  const price = Math.max(0, Number(prog.price) || 0);
                  const isFree = price <= 0;
                  const enrollState = getProgramEnrollmentState(prog);
                  const showSeats = enrollState.showSeats;
                  const seatsLeft = enrollState.seatsLeft;
                  const progTitle = getLocalizedItemField(prog, 'title', lang);
                  const progBadge =
                    getLocalizedItemField(prog, 'badgeText', lang) || tUi('program_badge_default');
                  const progDesc = getLocalizedItemField(prog, 'description', lang);
                  const progDuration = formatProgramDurationByLang(
                    prog,
                    lang,
                    tUi('flexible_duration')
                  );
                  const progStart =
                    getLocalizedItemField(prog, 'startDate', lang) || tUi('open_start');
                  const progBtnLabel = enrollState.isAnnouncement
                    ? lang === 'th'
                      ? 'ดูรายละเอียด'
                      : lang === 'en'
                      ? 'View Details'
                      : 'عرض التفاصيل'
                    : getLocalizedItemField(prog, 'linkLabel', lang) || tUi('details_enroll_btn');
                  const theme = resolveProgramCardVisuals(prog.cardColorTheme, portalSettings);
                  const waitlistBadgeLabel =
                    lang === 'th' ? 'รายชื่อรอ' : lang === 'en' ? 'Waitlist' : 'قائمة انتظار';
                  const announcementBadgeLabel = enrollState.isExpiredEnded
                    ? lang === 'th'
                      ? 'ปิดรับสมัครแล้ว'
                      : lang === 'en'
                      ? 'Ended'
                      : 'انتهى التسجيل'
                    : lang === 'th'
                    ? 'ประกาศเท่านั้น'
                    : lang === 'en'
                    ? 'Announcement'
                    : 'إعلان فقط';

                  const goNextProgSlide = () => {
                    setProgramAutoPausedUntil(Date.now() + 9000);
                    setProgramSlideIdx((prev) => (prev + 1) % storePrograms.length);
                  };
                  const goPrevProgSlide = () => {
                    setProgramAutoPausedUntil(Date.now() + 9000);
                    setProgramSlideIdx(
                      (prev) => (prev - 1 + storePrograms.length) % storePrograms.length
                    );
                  };

                  return (
                    <div className="space-y-3.5">
                      <article
                        style={theme.cardStyle}
                        className="rounded-2xl border overflow-hidden shadow-xs transition-all"
                        onTouchStart={(e) => {
                          const t = e.touches[0];
                          if (t) programTouchStartRef.current = { x: t.clientX, y: t.clientY };
                        }}
                        onTouchEnd={(e) => {
                          const start = programTouchStartRef.current;
                          programTouchStartRef.current = null;
                          const end = e.changedTouches[0];
                          if (!start || !end || storePrograms.length <= 1) return;
                          const dx = end.clientX - start.x;
                          const dy = end.clientY - start.y;
                          if (Math.abs(dx) > 42 && Math.abs(dx) > Math.abs(dy)) {
                            const isRtl = lang === 'ar';
                            if ((isRtl && dx > 0) || (!isRtl && dx < 0)) {
                              goNextProgSlide();
                            } else {
                              goPrevProgSlide();
                            }
                          }
                        }}
                      >
                        <div
                          onClick={() => onSelectProgram(prog)}
                          className="relative cursor-pointer overflow-hidden"
                        >
                          <StoreImage
                            src={prog.mediaUrl}
                            alt={progTitle}
                            aspectClass="aspect-[16/10]"
                          />
                          {storePrograms.length > 1 && (
                            <>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  lang === 'ar' ? goNextProgSlide() : goPrevProgSlide();
                                }}
                                aria-label="Previous program"
                                className="absolute top-1/2 -translate-y-1/2 left-2.5 w-11 h-11 rounded-xl bg-white/90 hover:bg-white text-slate-800 border border-slate-200 shadow-sm flex items-center justify-center cursor-pointer"
                              >
                                <ChevronLeft className="w-5 h-5" />
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  lang === 'ar' ? goPrevProgSlide() : goNextProgSlide();
                                }}
                                aria-label="Next program"
                                className="absolute top-1/2 -translate-y-1/2 right-2.5 w-11 h-11 rounded-xl bg-white/90 hover:bg-white text-slate-800 border border-slate-200 shadow-sm flex items-center justify-center cursor-pointer"
                              >
                                <ChevronRight className="w-5 h-5" />
                              </button>
                            </>
                          )}
                        </div>

                        <div className="p-4 sm:p-5 space-y-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-bold">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span style={theme.badgeStyle} className="px-2 py-0.5 rounded-lg border">
                                {progBadge}
                              </span>
                              {enrollState.isAnnouncement && (
                                <span
                                  className={`px-2 py-0.5 rounded-lg border ${
                                    enrollState.isExpiredEnded
                                      ? 'border-rose-300 bg-rose-100 text-rose-900'
                                      : 'border-purple-300 bg-purple-100 text-purple-900'
                                  }`}
                                >
                                  {announcementBadgeLabel}
                                </span>
                              )}
                              <span aria-hidden="true" style={{ color: theme.metaColor }}>
                                ·
                              </span>
                              <span style={{ color: theme.metaColor }}>
                                {formatLabels[prog.format || 'online_live']}
                              </span>
                            </div>
                            <span dir="ltr" className="font-mono tabular-nums" style={{ color: theme.metaColor }}>
                              {safeProgIdx + 1} / {storePrograms.length}
                            </span>
                          </div>

                          <h3
                            onClick={() => onSelectProgram(prog)}
                            className="text-base sm:text-lg font-extrabold leading-snug cursor-pointer"
                            style={{ color: theme.titleColor }}
                          >
                            {progTitle}
                          </h3>

                          {progDesc && (
                            <p className="text-xs leading-relaxed line-clamp-2" style={{ color: theme.descColor }}>
                              {progDesc}
                            </p>
                          )}

                          <div
                            className={`grid ${
                              showSeats ? 'grid-cols-3' : 'grid-cols-2'
                            } gap-2 pt-1 text-[11px] font-bold`}
                            style={{ color: theme.metaColor }}
                          >
                            <div className="flex items-center gap-1 truncate">
                              <Clock className="w-3.5 h-3.5 shrink-0" style={{ color: theme.iconColor }} />
                              <span className="truncate">{progDuration}</span>
                            </div>
                            <div className="flex items-center gap-1 truncate">
                              <Calendar className="w-3.5 h-3.5 shrink-0" style={{ color: theme.iconColor }} />
                              <span className="tabular-nums truncate">{progStart}</span>
                            </div>
                            {showSeats && (
                              <div className="flex items-center gap-1 truncate">
                                <Users className="w-3.5 h-3.5 shrink-0" style={{ color: theme.iconColor }} />
                                <span
                                  className={`tabular-nums ${enrollState.isWaitlist ? 'font-extrabold' : ''}`}
                                  style={
                                    enrollState.isWaitlist
                                      ? { color: theme.isDark ? '#fde68a' : '#b45309' }
                                      : undefined
                                  }
                                >
                                  {enrollState.isWaitlist
                                    ? waitlistBadgeLabel
                                    : `${seatsLeft} ${tUi('seats_suffix')}`}
                                </span>
                              </div>
                            )}
                          </div>

                          <div
                            style={theme.dividerStyle}
                            className="pt-3 border-t flex items-center justify-between gap-3"
                          >
                            <div>
                              <span className="text-lg font-extrabold tabular-nums" style={{ color: theme.priceColor }}>
                                {isFree ? tUi('free_label') : `${price} ${settings.currency}`}
                              </span>
                              {prog.compareAtPrice && prog.compareAtPrice > price && (
                                <span
                                  className="block text-[11px] line-through tabular-nums"
                                  style={{ color: theme.comparePriceColor }}
                                >
                                  {prog.compareAtPrice} {settings.currency}
                                </span>
                              )}
                            </div>

                            <button
                              type="button"
                              onClick={() => {
                                setProgramAutoPausedUntil(Date.now() + 9000);
                                onSelectProgram(prog);
                              }}
                              style={theme.buttonStyle}
                              className="min-h-[44px] px-4 py-2 rounded-xl text-xs font-extrabold transition-opacity hover:opacity-90 cursor-pointer shrink-0"
                            >
                              {progBtnLabel}
                            </button>
                          </div>
                        </div>
                      </article>

                      {/* Bottom Program Thumbnail Strip */}
                      {storePrograms.length > 1 && (
                        <div
                          ref={programThumbStripRef}
                          className="flex items-stretch gap-2.5 overflow-x-auto pb-1.5"
                        >
                          {storePrograms.map((item, idx) => {
                            const itemTitle = getLocalizedItemField(item, 'title', lang);
                            const itemPrice = Math.max(0, Number(item.price) || 0);
                            const active = idx === safeProgIdx;
                            return (
                              <button
                                key={item.id}
                                ref={(el) => {
                                  programThumbBtnRefs.current[idx] = el;
                                }}
                                type="button"
                                onClick={() => {
                                  setProgramAutoPausedUntil(Date.now() + 9000);
                                  setProgramSlideIdx(idx);
                                }}
                                className={`shrink-0 w-40 rounded-xl border p-2 text-start transition-colors cursor-pointer flex items-center gap-2 ${
                                  active
                                    ? 'border-emerald-700 bg-emerald-50/70 ring-1 ring-emerald-700/20'
                                    : 'border-slate-200 bg-white hover:border-slate-300'
                                }`}
                              >
                                {item.mediaUrl ? (
                                  <div className="w-11 h-11 rounded-lg bg-slate-50 border border-slate-100 overflow-hidden shrink-0">
                                    <StoreImage
                                      src={item.mediaUrl}
                                      alt={itemTitle}
                                      aspectClass="aspect-square"
                                      fitMode="cover"
                                    />
                                  </div>
                                ) : (
                                  <span className="w-11 h-11 rounded-lg bg-emerald-950 text-amber-300 text-xs font-extrabold flex items-center justify-center shrink-0">
                                    {idx + 1}
                                  </span>
                                )}
                                <div className="min-w-0 flex-1">
                                  <div className="text-[11px] font-extrabold text-slate-900 truncate">
                                    {itemTitle}
                                  </div>
                                  <div className="text-[11px] font-bold text-emerald-800 tabular-nums mt-0.5">
                                    {itemPrice <= 0
                                      ? tUi('free_label')
                                      : `${itemPrice} ${settings.currency}`}
                                  </div>
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })()
              ) : (
                <div className="space-y-2.5">
                  {storePrograms.map((prog) => {
                    const price = Math.max(0, Number(prog.price) || 0);
                    const isFree = price <= 0;
                    const enrollState = getProgramEnrollmentState(prog);
                    const progTitle = getLocalizedItemField(prog, 'title', lang);
                    const progBadge =
                      getLocalizedItemField(prog, 'badgeText', lang) || tUi('program_badge_default');
                    const progBtnLabel = enrollState.isAnnouncement
                      ? lang === 'th'
                        ? 'ดูรายละเอียด'
                        : lang === 'en'
                        ? 'View Details'
                        : 'عرض التفاصيل'
                      : getLocalizedItemField(prog, 'linkLabel', lang) || tUi('details_enroll_btn');

                    return (
                      <article
                        key={prog.id}
                        onClick={() => onSelectProgram(prog)}
                        className="rounded-2xl border border-slate-200 bg-white p-3 flex items-center gap-3 shadow-2xs cursor-pointer hover:border-emerald-300 transition-colors"
                      >
                        <div className="w-16 h-16 rounded-xl border border-slate-100 bg-slate-50 overflow-hidden shrink-0">
                          <StoreImage
                            src={prog.mediaUrl}
                            alt={progTitle}
                            aspectClass="aspect-square"
                            fitMode="cover"
                          />
                        </div>

                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="text-[10px] font-bold text-slate-500 truncate flex items-center gap-1.5">
                            <span className="truncate text-emerald-800">{progBadge}</span>
                            <span>·</span>
                            <span className="truncate">{formatLabels[prog.format || 'online_live']}</span>
                          </div>
                          <h3 className="text-sm font-extrabold text-slate-900 truncate">
                            {progTitle}
                          </h3>
                          <div className="flex items-baseline gap-1.5">
                            <span className="text-sm font-extrabold tabular-nums text-emerald-900">
                              {isFree ? tUi('free_label') : `${price} ${settings.currency}`}
                            </span>
                            {prog.compareAtPrice && prog.compareAtPrice > price && (
                              <span className="text-[11px] text-slate-400 line-through tabular-nums">
                                {prog.compareAtPrice}
                              </span>
                            )}
                            {enrollState.showSeats && (
                              <span className="text-[10px] font-bold text-slate-500">
                                ·{' '}
                                {enrollState.isWaitlist
                                  ? lang === 'th'
                                    ? 'รายชื่อรอ'
                                    : lang === 'en'
                                    ? 'Waitlist'
                                    : 'قائمة انتظار'
                                  : `${enrollState.seatsLeft} ${tUi('seats_suffix')}`}
                              </span>
                            )}
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectProgram(prog);
                          }}
                          className="min-h-[40px] px-3 py-2 rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white text-[11px] font-extrabold shrink-0 cursor-pointer transition-colors"
                        >
                          {progBtnLabel}
                        </button>
                      </article>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Desktop (>= lg): Classic 3-Column Program Grid */}
            <div className="hidden lg:grid lg:grid-cols-3 gap-6">
              {storePrograms.map((prog) => {
                const price = Math.max(0, Number(prog.price) || 0);
                const isFree = price <= 0;
                const enrollState = getProgramEnrollmentState(prog);
                const showSeats = enrollState.showSeats;
                const seatsLeft = enrollState.seatsLeft;

                const progTitle = getLocalizedItemField(prog, 'title', lang);
                const progBadge =
                  getLocalizedItemField(prog, 'badgeText', lang) || tUi('program_badge_default');
                const progDesc = getLocalizedItemField(prog, 'description', lang);
                const progDuration = formatProgramDurationByLang(
                  prog,
                  lang,
                  tUi('flexible_duration')
                );
                const progStart =
                  getLocalizedItemField(prog, 'startDate', lang) || tUi('open_start');
                const progBtnLabel = enrollState.isAnnouncement
                  ? lang === 'th'
                    ? 'ดูรายละเอียด'
                    : lang === 'en'
                    ? 'View Details'
                    : 'عرض التفاصيل'
                  : getLocalizedItemField(prog, 'linkLabel', lang) || tUi('details_enroll_btn');
                const theme = resolveProgramCardVisuals(prog.cardColorTheme, portalSettings);
                const waitlistBadgeLabel =
                  lang === 'th' ? 'รายชื่อรอ' : lang === 'en' ? 'Waitlist' : 'قائمة انتظار';
                const announcementBadgeLabel = enrollState.isExpiredEnded
                  ? lang === 'th'
                    ? 'ปิดรับสมัครแล้ว'
                    : lang === 'en'
                    ? 'Ended'
                    : 'انتهى التسجيل'
                  : lang === 'th'
                  ? 'ประกาศเท่านั้น'
                  : lang === 'en'
                  ? 'Announcement'
                  : 'إعلان فقط';

                return (
                  <article
                    key={prog.id}
                    style={theme.cardStyle}
                    className="rounded-2xl border overflow-hidden flex flex-col justify-between shadow-xs transition-all"
                  >
                    <div>
                      <div
                        onClick={() => onSelectProgram(prog)}
                        className="cursor-pointer overflow-hidden"
                      >
                        <StoreImage
                          src={prog.mediaUrl}
                          alt={progTitle}
                          aspectClass="aspect-[16/10]"
                        />
                      </div>
                      <div className="p-5 space-y-3">
                        <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold">
                          <span style={theme.badgeStyle} className="px-2 py-0.5 rounded-lg border">
                            {progBadge}
                          </span>
                          {enrollState.isAnnouncement && (
                            <span
                              className={`px-2 py-0.5 rounded-lg border ${
                                enrollState.isExpiredEnded
                                  ? 'border-rose-300 bg-rose-100 text-rose-900'
                                  : 'border-purple-300 bg-purple-100 text-purple-900'
                              }`}
                            >
                              {announcementBadgeLabel}
                            </span>
                          )}
                          <span aria-hidden="true" style={{ color: theme.metaColor }}>
                            ·
                          </span>
                          <span style={{ color: theme.metaColor }}>
                            {formatLabels[prog.format || 'online_live']}
                          </span>
                        </div>

                        <h3 className="text-lg font-extrabold leading-snug" style={{ color: theme.titleColor }}>
                          {progTitle}
                        </h3>

                        {progDesc && (
                          <p className="text-xs leading-relaxed line-clamp-2" style={{ color: theme.descColor }}>
                            {progDesc}
                          </p>
                        )}

                        <div
                          className={`grid ${
                            showSeats ? 'grid-cols-3' : 'grid-cols-2'
                          } gap-2 pt-1 text-[11px] font-bold`}
                          style={{ color: theme.metaColor }}
                        >
                          <div className="flex items-center gap-1 truncate">
                            <Clock className="w-3.5 h-3.5 shrink-0" style={{ color: theme.iconColor }} />
                            <span className="truncate">{progDuration}</span>
                          </div>
                          <div className="flex items-center gap-1 truncate">
                            <Calendar className="w-3.5 h-3.5 shrink-0" style={{ color: theme.iconColor }} />
                            <span className="tabular-nums truncate">{progStart}</span>
                          </div>
                          {showSeats && (
                            <div className="flex items-center gap-1 truncate">
                              <Users className="w-3.5 h-3.5 shrink-0" style={{ color: theme.iconColor }} />
                              <span
                                className={`tabular-nums ${enrollState.isWaitlist ? 'font-extrabold' : ''}`}
                                style={
                                  enrollState.isWaitlist
                                    ? { color: theme.isDark ? '#fde68a' : '#b45309' }
                                    : undefined
                                }
                              >
                                {enrollState.isWaitlist
                                  ? waitlistBadgeLabel
                                  : `${seatsLeft} ${tUi('seats_suffix')}`}
                              </span>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>

                    <div
                      style={theme.dividerStyle}
                      className="px-5 pb-5 pt-3 border-t flex items-center justify-between gap-3"
                    >
                      <div>
                        <span className="text-lg font-extrabold tabular-nums" style={{ color: theme.priceColor }}>
                          {isFree ? tUi('free_label') : `${price} ${settings.currency}`}
                        </span>
                        {prog.compareAtPrice && prog.compareAtPrice > price && (
                          <span
                            className="block text-[11px] line-through tabular-nums"
                            style={{ color: theme.comparePriceColor }}
                          >
                            {prog.compareAtPrice} {settings.currency}
                          </span>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => onSelectProgram(prog)}
                        style={theme.buttonStyle}
                        className="px-4 py-2.5 rounded-xl text-xs font-extrabold transition-opacity hover:opacity-90 cursor-pointer"
                      >
                        {progBtnLabel}
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          </>
        )}
      </section>

      {/* Bottom Telegram Assistance */}
      {tgHandle && (
        <section className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="rounded-3xl border border-slate-200 bg-white p-6 sm:p-8 flex flex-col sm:flex-row items-center justify-between gap-4 shadow-xs">
            <div className={`space-y-1 text-center ${lang === 'ar' ? 'sm:text-right' : 'sm:text-left'}`}>
              <h3 className="text-lg font-extrabold text-slate-900">{tUi('help_box_title')}</h3>
              <p className="text-xs sm:text-sm text-slate-600">{tUi('help_box_desc')}</p>
            </div>
            <a
              href={`https://t.me/${tgHandle}`}
              target="_blank"
              rel="noopener noreferrer"
              className="px-5 py-3 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs sm:text-sm font-extrabold inline-flex items-center gap-2 shrink-0 transition-colors"
            >
              <MessageCircle className="w-4 h-4" />
              <span>{tUi('help_box_btn')}</span>
            </a>
          </div>
        </section>
      )}
    </div>
  );
};
