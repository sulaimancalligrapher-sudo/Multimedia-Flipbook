import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Globe,
  LogIn,
  LogOut,
  Menu,
  PackageSearch,
  ShieldCheck,
  ShoppingCart,
  UserCheck,
  X,
} from 'lucide-react';
import type {
  PortalContentItem,
  PortalPublicData,
  StoreCartCustomSelection,
  StoreCartEntry,
  StoreOrder,
  StoreProduct,
  StorePublicData,
  StudentRegistrant,
} from '../../bridge/types';
import {
  computeProductTotalStock,
  fetchStoreDataFromSheets,
  getLocalSavedStoreOrders,
  getLocalStoreCart,
  getLocalStoreFavorites,
  parseProductCustomOptions,
  parseProductVariants,
  resolveVariantAvailableStock,
  saveLocalSavedStoreOrders,
  saveLocalStoreCart,
  saveLocalStoreFavorites,
} from '../../utils/storeSheets';
import { getDirectImageUrl } from '../../utils/mediaUrl';
import { getSavedPortalBotUsername } from '../../utils/portalSheets';
import { LANGUAGE_OPTIONS, type SupportedLang } from '../../bridge/translations';
import {
  getLocalizedStoreProductName,
  getLocalizedStoreSetting,
  getStoreUiText,
} from '../../utils/storeI18n';
import { StorefrontView } from './StorefrontView';
import { OrdersTrackingView } from './OrdersTrackingView';
import { ProductModal } from './ProductModal';
import { StoreProgramModal } from './StoreProgramModal';
import { CartCheckoutDrawer } from './CartCheckoutDrawer';
import { PrivacyPolicyModal } from './PrivacyPolicyModal';

interface StorePortalShellProps {
  storeData: StorePublicData;
  onUpdateStoreData: (next: StorePublicData) => void;
  portalData: PortalPublicData;
  onUpdatePortalData?: (next: PortalPublicData) => void;
  initialView?: 'store' | 'orders';
  initialProductId?: string | null;
  onClearInitialProductId?: () => void;
  initialToast?: string | null;
  onClearInitialToast?: () => void;
  webhookUrl: string;
  registrants?: StudentRegistrant[];
  activeStudent?: StudentRegistrant | null;
  lang?: SupportedLang;
  onSelectLang?: (lang: SupportedLang) => void;
  onBackToPortal: () => void;
  onOpenStage1Registration: (programTitle?: string) => void;
  onOpenStudentLogin: () => void;
  onLogoutStudent?: () => void;
}

export const StorePortalShell: React.FC<StorePortalShellProps> = ({
  storeData,
  onUpdateStoreData,
  portalData,
  onUpdatePortalData,
  initialView = 'store',
  initialProductId,
  onClearInitialProductId,
  initialToast,
  onClearInitialToast,
  webhookUrl,
  registrants,
  activeStudent,
  lang,
  onSelectLang,
  onBackToPortal,
  onOpenStage1Registration,
  onOpenStudentLogin,
  onLogoutStudent,
}) => {
  const [fallbackLang, setFallbackLang] = useState<SupportedLang>('ar');
  const activeLang: SupportedLang = lang || fallbackLang;
  const handleChangeLang = (nextLang: SupportedLang) => {
    setFallbackLang(nextLang);
    onSelectLang?.(nextLang);
  };

  const tUi = (key: string) => getStoreUiText(storeData.settings, key, activeLang);

  const [activeView, setActiveView] = useState<'store' | 'orders'>(initialView);
  const [cart, setCart] = useState<StoreCartEntry[]>(() => getLocalStoreCart());
  const [favorites, setFavorites] = useState<string[]>(() => getLocalStoreFavorites());
  const [savedOrders, setSavedOrders] = useState<StoreOrder[]>(() => getLocalSavedStoreOrders());

  const [selectedProduct, setSelectedProduct] = useState<StoreProduct | null>(null);
  const [selectedProgram, setSelectedProgram] = useState<PortalContentItem | null>(null);
  const [cartOpen, setCartOpen] = useState(false);
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [langMenuOpen, setLangMenuOpen] = useState(false);
  const langMenuRef = useRef<HTMLDivElement>(null);
  const handledProductIdRef = useRef<string | null>(null);
  const lastCloudRefreshRef = useRef<number>(0);
  const onUpdateStoreDataRef = useRef(onUpdateStoreData);
  onUpdateStoreDataRef.current = onUpdateStoreData;
  const [toastMsg, setToastMsg] = useState<string | null>(initialToast || null);

  useEffect(() => {
    setCart(getLocalStoreCart());
  }, []);

  // Auto-sync fresh store catalog, banners & subscriber discount settings when entering Store or returning to tab
  useEffect(() => {
    const cleanUrl = (webhookUrl || '').trim();
    if (!(cleanUrl.startsWith('http') || cleanUrl.startsWith('/'))) return;
    let cancelled = false;

    const refreshStoreNow = () => {
      const now = Date.now();
      if (now - lastCloudRefreshRef.current < 15000) return;
      lastCloudRefreshRef.current = now;
      fetchStoreDataFromSheets(cleanUrl, false)
        .then((res) => {
          if (!cancelled && res.success && res.data) {
            onUpdateStoreDataRef.current(res.data);
          }
        })
        .catch(() => {});
    };

    refreshStoreNow();

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        refreshStoreNow();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [webhookUrl]);

  useEffect(() => {
    const cleanTargetId = (initialProductId || '').trim();
    if (!cleanTargetId || handledProductIdRef.current === cleanTargetId) return;
    const match = storeData.products.find(
      (p) => p.id === cleanTargetId || p.sku === cleanTargetId
    );
    if (match) {
      handledProductIdRef.current = cleanTargetId;
      setActiveView('store');
      setSelectedProduct(match);
    }
  }, [initialProductId, storeData.products]);

  useEffect(() => {
    if (!langMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (langMenuRef.current && !langMenuRef.current.contains(e.target as Node)) {
        setLangMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [langMenuOpen]);

  React.useEffect(() => {
    if (!initialToast) return;
    setToastMsg(initialToast);
    const t = window.setTimeout(() => {
      setToastMsg(null);
      onClearInitialToast?.();
    }, 3000);
    return () => window.clearTimeout(t);
  }, [initialToast, onClearInitialToast]);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => setToastMsg(null), 2600);
  };

  const portalPrograms = useMemo(
    () => (portalData.items || []).filter((i) => i.section === 'programs'),
    [portalData.items]
  );

  const recommendedForActiveProgram = useMemo(() => {
    if (!selectedProgram || !Array.isArray(selectedProgram.recommendedProductIds)) return [];
    const idSet = new Set(selectedProgram.recommendedProductIds);
    return storeData.products.filter((p) => p.is_active && idSet.has(p.id));
  }, [selectedProgram, storeData.products]);

  const handleAddToCart = (
    product: StoreProduct,
    variantLabel?: string,
    qty = 1,
    customText?: string,
    customFee?: number,
    customSelections?: StoreCartCustomSelection[],
    silentToast = false
  ) => {
    const parsedVars = parseProductVariants(product.variants);
    const chosenVariant =
      variantLabel !== undefined
        ? variantLabel
        : parsedVars.length > 0
        ? parsedVars.find((v) => resolveVariantAvailableStock(product, v.label) > 0)?.label ||
          parsedVars[0].label
        : '';
    const availStock = resolveVariantAvailableStock(product, chosenVariant);
    if (availStock <= 0) return;

    const cleanCustom = String(customText || '').trim();
    const cleanFee =
      customFee !== undefined && !Number.isNaN(Number(customFee))
        ? Math.max(0, Number(customFee))
        : undefined;
    const key = `${product.id}::${chosenVariant}::${cleanCustom}::${cleanFee ?? ''}`;

    setCart((prev) => {
      const existing = prev.find((x) => x.key === key);
      const next = existing
        ? prev.map((x) =>
            x.key === key ? { ...x, qty: Math.min(availStock, x.qty + qty) } : x
          )
        : [
            ...prev,
            {
              key,
              product,
              variant: chosenVariant,
              ...(cleanCustom ? { custom_text: cleanCustom } : {}),
              ...(cleanFee !== undefined ? { custom_fee: cleanFee } : {}),
              ...(customSelections && customSelections.length > 0
                ? { custom_selections: customSelections }
                : {}),
              qty: Math.min(availStock, Math.max(1, qty)),
            },
          ];
      saveLocalStoreCart(next);
      return next;
    });

    if (!silentToast) {
      const pName = getLocalizedStoreProductName(product, activeLang);
      showToast(`${tUi('toast_added_prefix')} «${pName}» ${tUi('toast_added_suffix')}`);
    }
  };

  const handleUpdateQty = (key: string, qty: number) => {
    setCart((prev) => {
      const next =
        qty <= 0
          ? prev.filter((x) => x.key !== key)
          : prev.map((x) => {
              if (x.key !== key) return x;
              const maxAvail = resolveVariantAvailableStock(x.product, x.variant);
              return { ...x, qty: Math.min(Math.max(1, maxAvail), qty) };
            });
      saveLocalStoreCart(next);
      return next;
    });
  };

  const handleRemoveItem = (key: string) => {
    setCart((prev) => {
      const next = prev.filter((x) => x.key !== key);
      saveLocalStoreCart(next);
      return next;
    });
  };

  const handleClearCart = () => {
    setCart([]);
    saveLocalStoreCart([]);
  };

  const handleToggleFavorite = (productId: string) => {
    setFavorites((prev) => {
      const exists = prev.includes(productId);
      const next = exists ? prev.filter((id) => id !== productId) : [...prev, productId];
      saveLocalStoreFavorites(next);
      return next;
    });
  };

  const handleOrderCreated = (order: StoreOrder, updatedStoreData?: StorePublicData) => {
    if (updatedStoreData) {
      onUpdateStoreData(updatedStoreData);
    }
    setSavedOrders((prev) => {
      const next = [order, ...prev.filter((o) => o.id !== order.id)];
      saveLocalSavedStoreOrders(next);
      return next;
    });
  };

  const handleUpdateSavedOrder = (order: StoreOrder) => {
    setSavedOrders((prev) => {
      const next = [order, ...prev.filter((o) => o.id !== order.id)];
      saveLocalSavedStoreOrders(next);
      return next;
    });
  };

  const handleProgramEnrolled = (_programCardId: string) => {
    // Classroom-linked seat counts update dynamically once admin approves the enrollment request.
  };

  const totalCartItems = useMemo(() => cart.reduce((sum, x) => sum + x.qty, 0), [cart]);
  const botUsername = portalData.settings?.telegramBotUsername || getSavedPortalBotUsername();
  const storeDisplayName = getLocalizedStoreSetting(storeData.settings, 'store_name', activeLang);
  const announcementText = getLocalizedStoreSetting(storeData.settings, 'announcement_text', activeLang);

  return (
    <div
      className="min-h-screen bg-[#F8FAF9] text-slate-800 font-cairo flex flex-col"
      dir={activeLang === 'ar' ? 'rtl' : 'ltr'}
    >
      {/* Announcement Ribbon */}
      {announcementText && (
        <div className="bg-emerald-950 text-emerald-50 text-xs font-semibold py-2 px-4 text-center">
          <span>{announcementText}</span>
        </div>
      )}

      {/* 3-Zone Top Header */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-slate-200/80">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          {/* Zone 1: Brand + Back to Public Portal */}
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={onBackToPortal}
              className="px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
              title={tUi('header_home_portal')}
            >
              <ArrowRight className={`w-3.5 h-3.5 ${activeLang !== 'ar' ? 'rotate-180' : ''}`} />
              <span className="hidden sm:inline">{tUi('header_home_portal')}</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveView('store')}
              className="flex items-center gap-2 text-base font-extrabold text-slate-900 truncate cursor-pointer"
            >
              {(storeData.settings.store_logo_url || portalData.settings?.logoUrl) ? (
                <img
                  src={getDirectImageUrl(storeData.settings.store_logo_url || portalData.settings?.logoUrl || '')}
                  alt={storeDisplayName}
                  referrerPolicy="no-referrer"
                  className="w-8 h-8 rounded-xl object-cover border border-slate-200 shrink-0"
                />
              ) : null}
              <span className="truncate">{storeDisplayName}</span>
            </button>
          </div>

          {/* Zone 2: Store Nav (Desktop lg+) */}
          <nav className="hidden lg:flex items-center gap-5 text-sm font-bold text-slate-600">
            <button
              type="button"
              onClick={() => {
                setActiveView('store');
                window.location.hash = '#store';
              }}
              className={`cursor-pointer transition-colors ${
                activeView === 'store' ? 'text-emerald-800 font-extrabold' : 'hover:text-emerald-800'
              }`}
            >
              {tUi('nav_store')}
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveView('orders');
                window.location.hash = '#store-orders';
              }}
              className={`inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                activeView === 'orders' ? 'text-emerald-800 font-extrabold' : 'hover:text-emerald-800'
              }`}
            >
              <PackageSearch className="w-4 h-4" />
              <span>{tUi('nav_orders')}</span>
            </button>
          </nav>

          {/* Zone 3: Language Icon Dropdown (lg+) + Student Login (lg+) + Cart Button + Responsive Menu (<lg) */}
          <div className="flex items-center gap-2 shrink-0">
            {/* Desktop Icon-Only Language Dropdown */}
            <div className="relative hidden lg:inline-block" ref={langMenuRef}>
              <button
                type="button"
                onClick={() => setLangMenuOpen((v) => !v)}
                aria-label="Language"
                title={
                  LANGUAGE_OPTIONS.find((opt) => opt.code === activeLang)?.nativeName || 'Language'
                }
                aria-expanded={langMenuOpen}
                className="w-10 h-10 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 inline-flex items-center justify-center cursor-pointer transition-colors"
              >
                <Globe className="w-4 h-4 text-emerald-800" />
              </button>

              {langMenuOpen && (
                <div
                  className={`absolute ${
                    activeLang === 'ar' ? 'left-0' : 'right-0'
                  } mt-1.5 w-40 rounded-2xl bg-white border border-slate-200 shadow-2xl py-1 z-50`}
                >
                  {LANGUAGE_OPTIONS.map((opt) => {
                    const isSelected = opt.code === activeLang;
                    return (
                      <button
                        key={opt.code}
                        type="button"
                        onClick={() => {
                          handleChangeLang(opt.code);
                          setLangMenuOpen(false);
                        }}
                        className={`w-full flex items-center justify-between px-3 py-2 text-xs font-bold transition-colors cursor-pointer ${
                          isSelected
                            ? 'bg-emerald-50 text-emerald-950 font-extrabold'
                            : 'text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <span className="text-base leading-none">{opt.flag}</span>
                          <span>{opt.nativeName}</span>
                        </div>
                        {isSelected && <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={onOpenStudentLogin}
              className="hidden lg:inline-flex px-3 py-2 rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-100 text-xs font-bold items-center gap-1.5 cursor-pointer"
            >
              <LogIn className="w-3.5 h-3.5 text-emerald-700" />
              <span>{tUi('nav_student_portal')}</span>
            </button>

            <button
              type="button"
              onClick={() => setCartOpen(true)}
              aria-label={tUi('cart_label')}
              title={tUi('cart_label')}
              className="relative p-2.5 rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white inline-flex items-center justify-center cursor-pointer"
            >
              <ShoppingCart className="w-5 h-5 text-amber-300" />
              {totalCartItems > 0 && (
                <span className="absolute -top-1.5 -left-1.5 min-w-[20px] h-5 px-1 rounded-full bg-amber-400 text-slate-950 text-[11px] font-extrabold tabular-nums flex items-center justify-center border-2 border-white">
                  {totalCartItems}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="lg:hidden p-2 rounded-xl border border-slate-200 text-slate-700 cursor-pointer"
              aria-label={tUi('menu_label')}
            >
              {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {/* Mobile & Tablet Drawer (<lg): Sections + Student Portal + Language Selector */}
        {mobileMenuOpen && (
          <div className="lg:hidden border-t border-slate-200 bg-white px-4 py-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setActiveView('store');
                    window.location.hash = '#store';
                    setMobileMenuOpen(false);
                  }}
                  className={`px-3 py-2 rounded-xl text-xs font-bold cursor-pointer ${
                    activeView === 'store'
                      ? 'bg-emerald-800 text-white'
                      : 'bg-slate-100 text-slate-700'
                  }`}
                >
                  {tUi('nav_store')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveView('orders');
                    window.location.hash = '#store-orders';
                    setMobileMenuOpen(false);
                  }}
                  className={`px-3 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer ${
                    activeView === 'orders'
                      ? 'bg-emerald-800 text-white'
                      : 'bg-slate-100 text-slate-700'
                  }`}
                >
                  <PackageSearch className="w-3.5 h-3.5" />
                  <span>{tUi('nav_orders')}</span>
                </button>
              </div>

              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onOpenStudentLogin();
                }}
                className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-bold text-slate-800 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <LogIn className="w-3.5 h-3.5 text-emerald-700" />
                <span>{tUi('nav_student_portal')}</span>
              </button>
            </div>

            <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-500">
                <Globe className="w-3.5 h-3.5 text-emerald-700" />
                <span>Language</span>
              </span>
              <div className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 p-1">
                {LANGUAGE_OPTIONS.map((opt) => {
                  const isSelected = opt.code === activeLang;
                  return (
                    <button
                      key={opt.code}
                      type="button"
                      onClick={() => {
                        handleChangeLang(opt.code);
                        setMobileMenuOpen(false);
                      }}
                      className={`px-2.5 py-1 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                        isSelected
                          ? 'bg-emerald-800 text-white'
                          : 'text-slate-700 hover:bg-white'
                      }`}
                    >
                      <span>{opt.flag}</span>
                      <span>{opt.nativeName}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </header>

      {/* Logged-in Subscriber Identity Bar */}
      {activeStudent?.id && (
        <div className="bg-emerald-50/90 border-b border-emerald-200/80 px-4 sm:px-6 py-2">
          <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <div className="flex items-center gap-2 font-extrabold text-emerald-950">
                <UserCheck className="w-4 h-4 text-emerald-700 shrink-0" />
                <span>
                  {tUi('subscriber_welcome_prefix')} {activeStudent.name} · #{activeStudent.id}
                </span>
              </div>
              <span className="text-[11px] font-bold text-emerald-800">
                {tUi('subscriber_welcome_verified_note')}
              </span>
            </div>
            {onLogoutStudent && (
              <button
                type="button"
                onClick={onLogoutStudent}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-white hover:bg-rose-50 text-rose-700 border border-rose-200 text-[11px] font-extrabold transition-colors cursor-pointer shrink-0"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>
                  {activeLang === 'en' ? 'Logout' : activeLang === 'th' ? 'ออกจากระบบ' : 'خروج'}
                </span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1">
        {activeView === 'orders' ? (
          <OrdersTrackingView
            savedOrders={savedOrders}
            settings={storeData.settings}
            cities={storeData.cities}
            webhookUrl={webhookUrl}
            lang={activeLang}
            onUpdateSavedOrder={handleUpdateSavedOrder}
          />
        ) : (
          <StorefrontView
            storeData={storeData}
            portalPrograms={portalPrograms}
            portalSettings={portalData.settings}
            favorites={favorites}
            botUsername={botUsername}
            lang={activeLang}
            onSelectProduct={(p) => setSelectedProduct(p)}
            onQuickAdd={(p) => {
              const hasVars = parseProductVariants(p.variants).length > 0;
              const hasCust = parseProductCustomOptions(p).length > 0;
              const totalStock = computeProductTotalStock(p);
              if (totalStock <= 0 || hasVars || hasCust) {
                setSelectedProduct(p);
              } else {
                handleAddToCart(p);
              }
            }}
            onToggleFavorite={handleToggleFavorite}
            onSelectProgram={(prog) => setSelectedProgram(prog)}
          />
        )}
      </main>

      {/* Quiet Store Footer with Privacy Policy */}
      <footer className="border-t border-slate-200 bg-white py-4 px-4 sm:px-6">
        <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500 font-semibold">
          <span>{storeDisplayName}</span>
          <button
            type="button"
            onClick={() => setPrivacyOpen(true)}
            className="inline-flex items-center gap-1.5 text-slate-600 hover:text-emerald-800 font-bold cursor-pointer transition-colors"
          >
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-700" />
            <span>{tUi('privacy_policy_link')}</span>
          </button>
        </div>
      </footer>

      {/* Toast Feedback */}
      {toastMsg && (
        <div className="fixed bottom-5 right-5 z-[96] rounded-2xl bg-slate-900 text-white px-4 py-3 text-xs font-extrabold shadow-xl border border-slate-700 inline-flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{toastMsg}</span>
        </div>
      )}

      {/* Modals & Drawer */}
      {selectedProduct && (
        <ProductModal
          product={selectedProduct}
          category={storeData.categories.find((c) => c.id === selectedProduct.category_id)}
          settings={storeData.settings}
          botUsername={botUsername}
          lang={activeLang}
          cartItems={cart.filter((e) => e.product.id === selectedProduct.id)}
          isFavorite={favorites.includes(selectedProduct.id)}
          onToggleFavorite={handleToggleFavorite}
          onClose={() => {
            setSelectedProduct(null);
            onClearInitialProductId?.();
          }}
          onAddToCart={(prod, variant, qty, customText, customFee, customSelections, silent) =>
            handleAddToCart(prod, variant, qty, customText, customFee, customSelections, silent)
          }
        />
      )}

      {selectedProgram && (
        <StoreProgramModal
          program={selectedProgram}
          settings={storeData.settings}
          recommendedProducts={recommendedForActiveProgram}
          botUsername={botUsername}
          webhookUrl={webhookUrl}
          lang={activeLang}
          onSelectLang={handleChangeLang}
          source="store"
          onAddToCart={(prod) => handleAddToCart(prod)}
          onEnrolled={handleProgramEnrolled}
          onOpenStage1Onboarding={(title) => onOpenStage1Registration(title)}
          onClose={() => setSelectedProgram(null)}
        />
      )}

      <CartCheckoutDrawer
        open={cartOpen}
        items={cart}
        storeData={storeData}
        webhookUrl={webhookUrl}
        botUsername={botUsername}
        registrants={registrants}
        activeStudent={activeStudent}
        lang={activeLang}
        onClose={() => setCartOpen(false)}
        onOpenPrivacy={() => setPrivacyOpen(true)}
        onUpdateQty={handleUpdateQty}
        onRemoveItem={handleRemoveItem}
        onClearCart={handleClearCart}
        onOrderCreated={handleOrderCreated}
      />

      <PrivacyPolicyModal
        open={privacyOpen}
        onClose={() => setPrivacyOpen(false)}
        lang={activeLang}
        context="store"
        storeSettings={storeData.settings}
        brandName={storeDisplayName}
      />
    </div>
  );
};
