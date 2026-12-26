import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import QRCode from 'qrcode';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Award,
  BadgeCheck,
  BadgePercent,
  Calculator,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  Download,
  Edit3,
  ExternalLink,
  Eye,
  EyeOff,
  FolderTree,
  GraduationCap,
  Image as ImageIcon,
  Languages,
  LayoutDashboard,
  Link2,
  Loader2,
  MapPin,
  Package,
  Plus,
  Printer,
  QrCode,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Settings as SettingsIcon,
  Share2,
  ShoppingCart,
  Sparkles,
  Tag,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import type {
  PortalContentItem,
  PortalCustomCardColor,
  PortalProgramCardColorTheme,
  PortalProgramDurationUnit,
  PortalProgramEnrollmentMode,
  PortalProgramFilterRule,
  PortalProgramFilterTab,
  PortalProgramPostStartAction,
  PortalPublicData,
  ProgramRequestRecord,
  StoreBanner,
  StoreCategory,
  StoreCityZone,
  StoreCoupon,
  StoreFeatureCard,
  StoreFeatureCardIcon,
  StoreOrder,
  StoreOrderStatus,
  StoreProduct,
  StorePublicData,
  StoreSubscriberDiscountConfig,
  StoreTrainingFormat,
  StudentRegistrant,
} from '../../bridge/types';
import type { CourseClassroom, CourseProgram } from '../../bridge/types';
import {
  buildStoreProductShareUrl,
  fetchStoreDataFromSheets,
  getBannerSlideUrls,
  isBannerCurrentlyActive,
  normalizeDatetimeLocalValue,
  parseStoreFeatureCards,
  parseSubscriberDiscount,
  resolveEffectiveProductPricing,
  saveStoreDataToSheets,
  updateStoreOrderAdminDiscountInSheets,
  updateStoreOrderStatusInSheets,
  updateStoreOrderVisibilityInSheets,
  deleteStoreOrderInSheets,
} from '../../utils/storeSheets';
import {
  DEFAULT_STORE_CITIES,
  DEFAULT_STORE_FEATURE_CARDS,
  DEFAULT_SUBSCRIBER_DISCOUNT,
} from '../../utils/storeSeed';
import {
  DEFAULT_PORTAL_UI_TEXTS,
  DEFAULT_PROGRAM_FILTER_TABS,
  buildProgramShareUrl,
  formatProgramDurationByLang,
  getAvailableProgramCardColors,
  getProgramEnrollmentState,
  getTodayLocalYmd,
  isDevPreviewOrigin,
  isHexColorDark,
  parseProgramStartIsoDate,
  resolveProgramCardVisuals,
  savePortalDataToSheets,
  suggestAccentForBgHex,
  updateProgramRequestStatusInSheets,
  deleteProgramRequestInSheets,
} from '../../utils/portalSheets';
import { normalizeDigits } from '../../bridge/portalApi';
import { shareBlobFileIfSupported, triggerScopedPrint } from '../../utils/storePrintHelpers';
import { translateBatchWithAI, translateSingleWithAI } from '../../bridge/translations';
import { StoreImage } from './StoreImage';
import { ProductFormModal } from './ProductFormModal';
import { StoreTranslationsTab, countMissingStoreTranslations } from './StoreTranslationsTab';
import { StoreReceiptExportModal } from './StoreReceiptExportModal';
import { StoreAccountingTab } from './StoreAccountingTab';

interface StoreAdminManagerProps {
  storeData: StorePublicData;
  onUpdateStoreData: (next: StorePublicData) => void;
  portalData: PortalPublicData;
  onUpdatePortalData: (next: PortalPublicData) => void;
  programs: CourseProgram[];
  courseClassrooms?: CourseClassroom[];
  registrants?: StudentRegistrant[];
  programRequests: ProgramRequestRecord[];
  loadingProgramRequests?: boolean;
  onRefreshProgramRequests: () =>
    | Promise<{ success: boolean; count: number; needsScriptUpdate?: boolean } | void>
    | void;
  onRefreshRegistrants?: () => void;
  webhookUrl: string;
  geminiApiKey?: string;
  onOpenStorePreview?: () => void;
  quickFocusOrdersOnly?: boolean;
}

type StoreAdminTab =
  | 'overview'
  | 'hero'
  | 'products'
  | 'programMarketing'
  | 'orders'
  | 'accounting'
  | 'catalog'
  | 'marketing'
  | 'settings'
  | 'translations';

const ORDER_STATUS_META: Record<StoreOrderStatus, { label: string; cls: string }> = {
  pending: { label: 'قيد المراجعة', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
  confirmed: { label: 'تم التأكيد', cls: 'bg-sky-50 text-sky-800 border-sky-200' },
  shipped: { label: 'جاري التوصيل', cls: 'bg-indigo-50 text-indigo-800 border-indigo-200' },
  delivered: { label: 'تم التسليم', cls: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
  cancelled: { label: 'ملغي', cls: 'bg-rose-50 text-rose-800 border-rose-200' },
};

const FORMAT_LABELS: Record<StoreTrainingFormat, string> = {
  online_live: 'عن بُعد مباشر',
  in_person: 'حضوري',
  recorded: 'مسجل بالكامل',
};

export const StoreAdminManager: React.FC<StoreAdminManagerProps> = ({
  storeData,
  onUpdateStoreData,
  portalData,
  onUpdatePortalData,
  programs,
  courseClassrooms = [],
  registrants = [],
  programRequests,
  loadingProgramRequests = false,
  onRefreshProgramRequests,
  onRefreshRegistrants,
  webhookUrl,
  geminiApiKey,
  onOpenStorePreview,
  quickFocusOrdersOnly = false,
}) => {
  const [tab, setTab] = useState<StoreAdminTab>(quickFocusOrdersOnly ? 'orders' : 'overview');
  const [busy, setBusy] = useState(false);
  const [refreshingProgramReqs, setRefreshingProgramReqs] = useState(false);
  const [banner, setBanner] = useState<{ success: boolean; text: string } | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const copyTextWithFeedback = (key: string, text: string) => {
    if (!text) return;
    navigator.clipboard?.writeText(text).then(() => {
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 2000);
    }).catch(() => {});
  };

  // Products state
  const [productQuery, setProductQuery] = useState('');
  const [editingProduct, setEditingProduct] = useState<StoreProduct | null | undefined>(undefined);
  const [confirmDeleteProdId, setConfirmDeleteProdId] = useState<string | null>(null);

  // Orders state
  const [orderStatusFilter, setOrderStatusFilter] = useState<'all' | StoreOrderStatus>('all');
  const [orderVisibilityFilter, setOrderVisibilityFilter] = useState<'visible' | 'hidden' | 'all'>(
    'visible'
  );
  const [ordersSectionCollapsed, setOrdersSectionCollapsed] = useState(false);
  const [confirmDeleteOrdId, setConfirmDeleteOrdId] = useState<string | null>(null);
  const [exportReceiptOrder, setExportReceiptOrder] = useState<StoreOrder | null>(null);
  const [editingDiscountOrderId, setEditingDiscountOrderId] = useState<string | null>(null);
  const [editAdminDiscAmount, setEditAdminDiscAmount] = useState('');
  const [editAdminDiscReason, setEditAdminDiscReason] = useState('');
  const [savingDiscount, setSavingDiscount] = useState(false);
  const storeDataRef = useRef(storeData);
  storeDataRef.current = storeData;
  const busyRef = useRef(busy);
  busyRef.current = busy;

  // Hero Banners & Feature Cards state
  const [selectedBannerId, setSelectedBannerId] = useState<string>(
    () => storeData.banners[0]?.id || ''
  );
  const [heroSlideInput, setHeroSlideInput] = useState('');
  const [translatingHero, setTranslatingHero] = useState(false);
  const [newFeatTitle, setNewFeatTitle] = useState('');
  const [newFeatDesc, setNewFeatDesc] = useState('');
  const [newFeatIcon, setNewFeatIcon] = useState<StoreFeatureCardIcon>('sparkles');

  // Unified Program Marketing Editor
  const [editingProgCard, setEditingProgCard] = useState<PortalContentItem | null>(null);
  const [isAddingNewProg, setIsAddingNewProg] = useState(false);
  const [confirmDeleteProgId, setConfirmDeleteProgId] = useState<string | null>(null);
  const [syllabusDraft, setSyllabusDraft] = useState('');
  const [syllabusEnDraft, setSyllabusEnDraft] = useState('');
  const [syllabusThDraft, setSyllabusThDraft] = useState('');
  const [priceInputDraft, setPriceInputDraft] = useState('');
  const [comparePriceDraft, setComparePriceDraft] = useState('');
  const [seatsTotalDraft, setSeatsTotalDraft] = useState('30');
  const [editingProgOrigSeatsTotal, setEditingProgOrigSeatsTotal] = useState(30);
  const [translatingProgKey, setTranslatingProgKey] = useState<string | null>(null);
  const startDatePickerRef = useRef<HTMLInputElement | null>(null);
  const [reqTargetProgMap, setReqTargetProgMap] = useState<Record<string, string>>({});
  const [reqTargetClsMap, setReqTargetClsMap] = useState<Record<string, string>>({});
  const [processingReqId, setProcessingReqId] = useState<string | null>(null);
  const [newFilterTabLabel, setNewFilterTabLabel] = useState('');
  const [newFilterTabLabelEn, setNewFilterTabLabelEn] = useState('');
  const [newFilterTabLabelTh, setNewFilterTabLabelTh] = useState('');
  const [newFilterTabRule, setNewFilterTabRule] = useState<PortalProgramFilterRule>('custom');
  const [showAddColorForm, setShowAddColorForm] = useState(false);
  const [newColorLabel, setNewColorLabel] = useState('');
  const [newColorBgHex, setNewColorBgHex] = useState('#dcfce7');
  const [newColorAccentHex, setNewColorAccentHex] = useState('#166534');

  // Catalog (Category form)
  const [catName, setCatName] = useState('');
  const [catImage, setCatImage] = useState('');

  // Marketing (Coupon & City forms)
  const [coupCode, setCoupCode] = useState('');
  const [coupType, setCoupType] = useState<'percent' | 'fixed'>('percent');
  const [coupVal, setCoupVal] = useState('10');
  const [coupUseMinOrder, setCoupUseMinOrder] = useState(false);
  const [coupMin, setCoupMin] = useState('300');
  const [coupMinScope, setCoupMinScope] = useState<'eligible_items' | 'order_subtotal'>('eligible_items');
  const [coupProductIds, setCoupProductIds] = useState<string[]>([]);
  const [coupFreeShipping, setCoupFreeShipping] = useState(false);
  const [coupMaxUses, setCoupMaxUses] = useState('200');
  const [coupExpires, setCoupExpires] = useState('2027-12-31');
  const [editingCouponId, setEditingCouponId] = useState<string | null>(null);
  const [editCoupCode, setEditCoupCode] = useState('');
  const [editCoupType, setEditCoupType] = useState<'percent' | 'fixed'>('percent');
  const [editCoupVal, setEditCoupVal] = useState('10');
  const [editCoupUseMinOrder, setEditCoupUseMinOrder] = useState(false);
  const [editCoupMin, setEditCoupMin] = useState('0');
  const [editCoupMinScope, setEditCoupMinScope] = useState<'eligible_items' | 'order_subtotal'>('eligible_items');
  const [editCoupProductIds, setEditCoupProductIds] = useState<string[]>([]);
  const [editCoupFreeShipping, setEditCoupFreeShipping] = useState(false);
  const [editCoupMaxUses, setEditCoupMaxUses] = useState('0');
  const [editCoupExpires, setEditCoupExpires] = useState('');
  const [couponQrTarget, setCouponQrTarget] = useState<StoreCoupon | null>(null);
  const [couponQrDataUrl, setCouponQrDataUrl] = useState<string>('');
  const [couponQrDownloading, setCouponQrDownloading] = useState(false);

  useEffect(() => {
    let cancelled = false;
    if (!couponQrTarget) {
      setCouponQrDataUrl('');
      return;
    }
    QRCode.toDataURL(couponQrTarget.code.trim().toUpperCase(), {
      width: 460,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: { dark: '#0f172a', light: '#ffffff' },
    })
      .then((url) => {
        if (!cancelled) setCouponQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setCouponQrDataUrl('');
      });
    return () => {
      cancelled = true;
    };
  }, [couponQrTarget]);

  useEffect(() => {
    const onAfterPrint = () => {
      document.body.classList.remove('store-printing-active');
    };
    window.addEventListener('afterprint', onAfterPrint);
    return () => {
      document.body.classList.remove('store-printing-active');
      window.removeEventListener('afterprint', onAfterPrint);
    };
  }, []);

  const [cityName, setCityName] = useState('');
  const [cityFee, setCityFee] = useState('60');
  const [cityDays, setCityDays] = useState('2 - 3 أيام');
  const [cityFreeMin, setCityFreeMin] = useState('0');
  const [editingCityId, setEditingCityId] = useState<string | null>(null);
  const [editCityName, setEditCityName] = useState('');
  const [editCityFee, setEditCityFee] = useState('0');
  const [editCityDays, setEditCityDays] = useState('');
  const [editCityFreeMin, setEditCityFreeMin] = useState('0');

  const currency = storeData.settings.currency || '฿';

  const portalPrograms = useMemo(
    () =>
      (portalData.items || [])
        .filter((i) => i.section === 'programs')
        .sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0)),
    [portalData.items]
  );

  const missingStoreTrCount = useMemo(
    () => countMissingStoreTranslations(storeData, portalPrograms),
    [storeData, portalPrograms]
  );

  const storeProgramRequests = useMemo(() => programRequests, [programRequests]);

  const filterTabsList = useMemo<PortalProgramFilterTab[]>(() => {
    const existing = portalData.settings.programFilterTabs;
    return existing && existing.length > 0
      ? [...existing].sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0))
      : DEFAULT_PROGRAM_FILTER_TABS.map((t) => ({ ...t }));
  }, [portalData.settings.programFilterTabs]);

  const availableCardColors = useMemo(
    () => getAvailableProgramCardColors(portalData.settings),
    [portalData.settings]
  );

  const handleAddCustomCardColor = async () => {
    const label = newColorLabel.trim() || 'لون مخصص';
    const bgHex = newColorBgHex || '#dcfce7';
    const accentHex = newColorAccentHex || suggestAccentForBgHex(bgHex);
    const id = `custom_col_${Date.now().toString().slice(-5)}`;
    const newEntry: PortalCustomCardColor = {
      id,
      label,
      bgHex,
      accentHex,
      isDark: isHexColorDark(bgHex),
    };
    const nextPortal: PortalPublicData = {
      ...portalData,
      settings: {
        ...portalData.settings,
        customCardColors: [...(portalData.settings.customCardColors || []), newEntry],
      },
    };
    onUpdatePortalData(nextPortal);
    if (editingProgCard) {
      setEditingProgCard({ ...editingProgCard, cardColorTheme: id });
    }
    setNewColorLabel('');
    setShowAddColorForm(false);
    await savePortalDataToSheets(webhookUrl, nextPortal);
  };

  const handleDeleteCardColor = async (colorId: string, isPreset?: boolean) => {
    if (colorId === 'white') return;
    const nextCustom = isPreset
      ? portalData.settings.customCardColors || []
      : (portalData.settings.customCardColors || []).filter((c) => c.id !== colorId);
    const nextHidden = isPreset
      ? Array.from(new Set([...(portalData.settings.hiddenPresetCardColors || []), colorId]))
      : portalData.settings.hiddenPresetCardColors || [];
    const nextItems = (portalData.items || []).map((it) =>
      it.section === 'programs' && it.cardColorTheme === colorId
        ? { ...it, cardColorTheme: 'white' as PortalProgramCardColorTheme }
        : it
    );
    const nextPortal: PortalPublicData = {
      ...portalData,
      settings: {
        ...portalData.settings,
        customCardColors: nextCustom,
        hiddenPresetCardColors: nextHidden,
      },
      items: nextItems,
    };
    onUpdatePortalData(nextPortal);
    if (editingProgCard?.cardColorTheme === colorId) {
      setEditingProgCard({ ...editingProgCard, cardColorTheme: 'white' });
    }
    await savePortalDataToSheets(webhookUrl, nextPortal);
  };

  const handleRestorePresetCardColors = async () => {
    const nextPortal: PortalPublicData = {
      ...portalData,
      settings: {
        ...portalData.settings,
        hiddenPresetCardColors: [],
      },
    };
    onUpdatePortalData(nextPortal);
    await savePortalDataToSheets(webhookUrl, nextPortal);
  };

  const countActiveStudentsInClassroom = (programId?: string, classroomId?: string): number => {
    if (!programId || !registrants || registrants.length === 0) return 0;
    const progObj = programs.find((p) => p.id === programId);
    const progNameLow = String(progObj?.name || '').trim().toLowerCase();
    const clsObj = classroomId ? courseClassrooms.find((c) => c.id === classroomId) : undefined;
    const clsNameLow = String(clsObj?.name || '').trim().toLowerCase();

    return registrants.filter((reg) => {
      const stLow = String(reg.status || '').trim().toLowerCase();
      const disabled =
        stLow === 'معطل' ||
        stLow === 'معطّل' ||
        stLow === 'لا' ||
        stLow === 'no' ||
        stLow === 'false' ||
        stLow === 'disabled' ||
        stLow === '0';
      if (disabled) return false;
      const rProg = String(reg.programId || '').trim();
      const rProgLow = rProg.toLowerCase();
      const progMatch = rProg === programId || (Boolean(progNameLow) && rProgLow === progNameLow);
      if (!progMatch) return false;
      if (classroomId) {
        const rCls = String(reg.classroomId || '').trim();
        const rClsLow = rCls.toLowerCase();
        return rCls === classroomId || (Boolean(clsNameLow) && rClsLow === clsNameLow);
      }
      return true;
    }).length;
  };

  const lowStockProducts = useMemo(
    () => storeData.products.filter((p) => p.is_active && p.stock <= 5),
    [storeData.products]
  );

  const totalRevenue = useMemo(
    () =>
      storeData.orders
        .filter((o) => o.status !== 'cancelled')
        .reduce((sum, o) => sum + (Number(o.total) || 0), 0),
    [storeData.orders]
  );

  const pendingOrdersCount = useMemo(
    () => storeData.orders.filter((o) => o.status === 'pending').length,
    [storeData.orders]
  );

  const filteredProducts = useMemo(() => {
    const q = productQuery.trim().toLowerCase();
    const sorted = [...storeData.products].sort(
      (a, b) => (a.sort_order ?? 999) - (b.sort_order ?? 999)
    );
    if (!q) return sorted;
    return sorted.filter(
      (p) => p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q)
    );
  }, [storeData.products, productQuery]);

  const filteredOrders = useMemo(() => {
    return storeData.orders.filter((o) => {
      if (orderStatusFilter !== 'all' && o.status !== orderStatusFilter) return false;
      if (orderVisibilityFilter === 'visible' && o.is_hidden) return false;
      if (orderVisibilityFilter === 'hidden' && !o.is_hidden) return false;
      return true;
    });
  }, [storeData.orders, orderStatusFilter, orderVisibilityFilter]);

  const sortedBanners = useMemo(
    () =>
      [...storeData.banners].sort(
        (a, b) => (a.sort_order ?? 999) - (b.sort_order ?? 999)
      ),
    [storeData.banners]
  );

  const heroBanner = useMemo<StoreBanner>(() => {
    return (
      sortedBanners.find((b) => b.id === selectedBannerId) ||
      sortedBanners[0] || {
        id: 'ban_main',
        title: 'متجر الخط العربي والأدوات التراثية',
        subtitle: 'أقلام قصب طبيعية وأوراق مقهرة أصلية لشغفك بالخط',
        image_url: '',
        slides: [],
        link_url: '#catalog',
        sort_order: 1,
        is_active: true,
        animate_slides: false,
        starts_at: '',
        ends_at: '',
      }
    );
  }, [sortedBanners, selectedBannerId]);

  const heroSlides = useMemo(() => getBannerSlideUrls(heroBanner), [heroBanner]);

  const featureCards = useMemo(
    () => parseStoreFeatureCards(storeData.settings.feature_cards_json),
    [storeData.settings.feature_cards_json]
  );

  const subscriberDiscount = useMemo<StoreSubscriberDiscountConfig>(
    () => parseSubscriberDiscount(storeData.settings.subscriber_discount_json),
    [storeData.settings.subscriber_discount_json]
  );

  const orphanedProducts = useMemo(() => {
    const validIds = new Set(storeData.categories.map((c) => c.id));
    return storeData.products.filter((p) => !validIds.has(p.category_id));
  }, [storeData.categories, storeData.products]);

  // Silent live orders auto-sync every 25s while panel is open and tab is visible
  useEffect(() => {
    if (!webhookUrl || !(webhookUrl.trim().startsWith('http') || webhookUrl.trim().startsWith('/'))) return;
    let active = true;

    const silentSyncOrders = async () => {
      if (!active || busyRef.current || document.visibilityState !== 'visible') return;
      try {
        const res = await fetchStoreDataFromSheets(webhookUrl, true);
        if (!active || !res.success || !res.data) return;
        const cur = storeDataRef.current;
        const sameOrders = JSON.stringify(cur.orders) === JSON.stringify(res.data.orders);
        if (sameOrders) return;
        onUpdateStoreData({
          ...cur,
          orders: res.data.orders,
          products: cur.products.map((p) => {
            const remote = res.data.products.find((rp) => rp.id === p.id);
            return remote ? { ...p, stock: remote.stock } : p;
          }),
          coupons: cur.coupons.map((c) => {
            const remote = res.data.coupons.find((rc) => rc.id === c.id);
            return remote ? { ...c, used_count: remote.used_count } : c;
          }),
        });
      } catch {
        // non-fatal silent sync
      }
    };

    const timer = window.setInterval(silentSyncOrders, 25000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [webhookUrl, onUpdateStoreData]);

  const copyText = (key: string, val: string) => {
    navigator.clipboard.writeText(val);
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey(null), 1800);
  };

  const handlePullStore = async () => {
    setBusy(true);
    setBanner(null);
    try {
      const res = await fetchStoreDataFromSheets(webhookUrl, true);
      onUpdateStoreData(res.data);
      onRefreshProgramRequests();
      setBanner({
        success: res.success,
        text: res.success
          ? 'تمت مزامنة المنتجات والطلبات وإعدادات المتجر من Google Sheets بنجاح!'
          : res.needsScriptUpdate
          ? 'تم عرض البيانات المحلية — يرجى تحديث نشر Google Apps Script (New Version) لقراءة أوراق متجر_* من السحابة.'
          : 'تعذر السحب من الشيت؛ تم عرض البيانات المحلية.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleSaveStore = async (overrideStore?: StorePublicData) => {
    setBusy(true);
    setBanner(null);
    try {
      const target = overrideStore || storeData;
      const res = await saveStoreDataToSheets(webhookUrl, target);
      setBanner({ success: res.success, text: res.message });
    } finally {
      setBusy(false);
    }
  };

  const handleSaveProduct = async (saved: StoreProduct) => {
    const exists = storeData.products.some((p) => p.id === saved.id);
    const nextProducts = exists
      ? storeData.products.map((p) => (p.id === saved.id ? saved : p))
      : [saved, ...storeData.products];
    const nextStore = { ...storeData, products: nextProducts };
    onUpdateStoreData(nextStore);
    setEditingProduct(undefined);
    await handleSaveStore(nextStore);
  };

  const handleDeleteProduct = async (id: string) => {
    const nextStore = {
      ...storeData,
      products: storeData.products.filter((p) => p.id !== id),
    };
    onUpdateStoreData(nextStore);
    setConfirmDeleteProdId(null);
    await handleSaveStore(nextStore);
  };

  const handleMoveProductOrder = async (productId: string, dir: -1 | 1) => {
    const ordered = [...storeData.products].sort(
      (a, b) => (a.sort_order ?? 999) - (b.sort_order ?? 999)
    );
    const idx = ordered.findIndex((p) => p.id === productId);
    const swapIdx = idx + dir;
    if (idx < 0 || swapIdx < 0 || swapIdx >= ordered.length) return;
    const tmp = ordered[idx];
    ordered[idx] = ordered[swapIdx];
    ordered[swapIdx] = tmp;
    const reindexed = ordered.map((p, i) => ({ ...p, sort_order: i + 1 }));
    const nextStore: StorePublicData = { ...storeData, products: reindexed };
    onUpdateStoreData(nextStore);
    await handleSaveStore(nextStore);
  };

  const handleUpdateOrderStatus = async (orderId: string, nextStatus: StoreOrderStatus) => {
    const nextStore: StorePublicData = {
      ...storeData,
      orders: storeData.orders.map((o) => (o.id === orderId ? { ...o, status: nextStatus } : o)),
    };
    onUpdateStoreData(nextStore);
    const res = await updateStoreOrderStatusInSheets(webhookUrl, orderId, nextStatus);
    setBanner({ success: res.success, text: res.message });
  };

  const handleToggleOrderVisibility = async (orderId: string, nextHidden: boolean) => {
    const nextStore: StorePublicData = {
      ...storeData,
      orders: storeData.orders.map((o) =>
        o.id === orderId ? { ...o, is_hidden: nextHidden } : o
      ),
    };
    onUpdateStoreData(nextStore);
    const res = await updateStoreOrderVisibilityInSheets(webhookUrl, orderId, nextHidden);
    setBanner({ success: res.success, text: res.message });
  };

  const handleDeleteOrder = async (orderId: string) => {
    const nextStore: StorePublicData = {
      ...storeData,
      orders: storeData.orders.filter((o) => o.id !== orderId),
    };
    onUpdateStoreData(nextStore);
    setConfirmDeleteOrdId(null);
    const res = await deleteStoreOrderInSheets(webhookUrl, orderId);
    setBanner({ success: res.success, text: res.message });
  };

  const handleSaveOrderAdminDiscount = async (orderId: string) => {
    const cleanAmt = Math.max(0, Number(normalizeDigits(editAdminDiscAmount)) || 0);
    setSavingDiscount(true);
    try {
      const res = await updateStoreOrderAdminDiscountInSheets(
        webhookUrl,
        orderId,
        cleanAmt,
        editAdminDiscReason.trim()
      );
      if (res.updatedOrder) {
        onUpdateStoreData({
          ...storeData,
          orders: storeData.orders.map((ord) => (ord.id === orderId ? res.updatedOrder! : ord)),
        });
      }
      setEditingDiscountOrderId(null);
      setBanner({ success: res.success, text: res.message });
    } finally {
      setSavingDiscount(false);
    }
  };

  const updateHeroBanner = (patch: Partial<StoreBanner>) => {
    const base = heroBanner;
    const nextHero: StoreBanner = { ...base, ...patch };
    const exists = storeData.banners.some((b) => b.id === base.id);
    let nextBanners = exists
      ? storeData.banners.map((b) => (b.id === base.id ? nextHero : b))
      : [...storeData.banners, nextHero];
    if (patch.is_primary === true) {
      nextBanners = nextBanners.map((b) =>
        b.id === nextHero.id ? b : { ...b, is_primary: false }
      );
    }
    onUpdateStoreData({ ...storeData, banners: nextBanners });
  };

  const handleAddBannerCard = () => {
    const newId = `ban_${Date.now().toString().slice(-6)}`;
    const newBan: StoreBanner = {
      id: newId,
      title: `عرض أو بطاقة جديدة #${sortedBanners.length + 1}`,
      subtitle: '',
      image_url: '',
      slides: [],
      link_url: '#catalog',
      sort_order: sortedBanners.length + 1,
      is_active: true,
      animate_slides: false,
      starts_at: '',
      ends_at: '',
    };
    onUpdateStoreData({
      ...storeData,
      banners: [...storeData.banners, newBan],
    });
    setSelectedBannerId(newId);
    setHeroSlideInput('');
  };

  const handleDeleteBannerCard = (bannerId: string) => {
    const remaining = storeData.banners.filter((b) => b.id !== bannerId);
    onUpdateStoreData({
      ...storeData,
      banners: remaining.map((b, i) => ({ ...b, sort_order: i + 1 })),
    });
    if (selectedBannerId === bannerId) {
      setSelectedBannerId(remaining[0]?.id || '');
    }
  };

  const handleMoveBannerCard = (bannerId: string, dir: -1 | 1) => {
    const ordered = [...sortedBanners];
    const idx = ordered.findIndex((b) => b.id === bannerId);
    const swapIdx = idx + dir;
    if (idx < 0 || swapIdx < 0 || swapIdx >= ordered.length) return;
    const tmp = ordered[idx];
    ordered[idx] = ordered[swapIdx];
    ordered[swapIdx] = tmp;
    onUpdateStoreData({
      ...storeData,
      banners: ordered.map((b, i) => ({ ...b, sort_order: i + 1 })),
    });
  };

  const updateFeatureCards = (nextCards: StoreFeatureCard[]) => {
    const normalized = nextCards.map((c, idx) => ({ ...c, sort_order: idx + 1 }));
    onUpdateStoreData({
      ...storeData,
      settings: {
        ...storeData.settings,
        feature_cards_json: JSON.stringify(normalized),
      },
    });
  };

  const updateSubscriberDiscount = (patch: Partial<StoreSubscriberDiscountConfig>) => {
    const next: StoreSubscriberDiscountConfig = { ...subscriberDiscount, ...patch };
    onUpdateStoreData({
      ...storeData,
      settings: {
        ...storeData.settings,
        subscriber_discount_json: JSON.stringify(next),
      },
    });
  };

  const handleAutoTranslateHeroAndFeatures = async () => {
    const targetBanners = storeData.banners.length > 0 ? storeData.banners : [heroBanner];
    const batch: { id: string; text: string }[] = [];
    targetBanners.forEach((b) => {
      if (b.title?.trim()) batch.push({ id: `ban::${b.id}::title`, text: b.title.trim() });
      if (b.subtitle?.trim()) batch.push({ id: `ban::${b.id}::sub`, text: b.subtitle.trim() });
    });
    featureCards.forEach((fc) => {
      if (fc.title?.trim()) batch.push({ id: `fc::${fc.id}::title`, text: fc.title.trim() });
      if (fc.description?.trim())
        batch.push({ id: `fc::${fc.id}::desc`, text: fc.description.trim() });
    });
    if (batch.length === 0) return;
    setTranslatingHero(true);
    try {
      const res = await translateBatchWithAI(batch, geminiApiKey);
      const nextBanners = targetBanners.map((b) => ({
        ...b,
        title_th: res[`ban::${b.id}::title`]?.th || b.title_th,
        title_en: res[`ban::${b.id}::title`]?.en || b.title_en,
        subtitle_th: res[`ban::${b.id}::sub`]?.th || b.subtitle_th,
        subtitle_en: res[`ban::${b.id}::sub`]?.en || b.subtitle_en,
      }));
      const nextCards = featureCards.map((fc) => ({
        ...fc,
        title_th: res[`fc::${fc.id}::title`]?.th || fc.title_th,
        title_en: res[`fc::${fc.id}::title`]?.en || fc.title_en,
        description_th: res[`fc::${fc.id}::desc`]?.th || fc.description_th,
        description_en: res[`fc::${fc.id}::desc`]?.en || fc.description_en,
      }));
      const nextStore: StorePublicData = {
        ...storeData,
        banners: nextBanners,
        settings: {
          ...storeData.settings,
          feature_cards_json: JSON.stringify(nextCards),
        },
      };
      onUpdateStoreData(nextStore);
      setBanner({
        success: true,
        text: 'تمت ترجمة جميع بطاقات العرض وبطاقات المميزات للتايلاندية والإنجليزية بنجاح!',
      });
    } finally {
      setTranslatingHero(false);
    }
  };

  // Save unified program marketing + core fields directly to PortalPublicData (محتوى_البوابة_العامة)
  const handleSaveProgramMarketing = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingProgCard) return;
    const cleanedSyllabus = syllabusDraft
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);
    const cleanedSyllabusEn = syllabusEnDraft
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);
    const cleanedSyllabusTh = syllabusThDraft
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);
    const parsedPrice = Math.max(0, Number(normalizeDigits(priceInputDraft.trim())) || 0);
    const parsedCompare = comparePriceDraft.trim()
      ? Math.max(0, Number(normalizeDigits(comparePriceDraft.trim())) || 0)
      : null;
    const selectedClsObj = editingProgCard.targetClassroomId
      ? courseClassrooms.find((c) => c.id === editingProgCard.targetClassroomId)
      : undefined;
    const cleanSeatsStr = normalizeDigits(seatsTotalDraft.trim()).replace(/[^0-9]/g, '');
    const seatsTotalNum =
      cleanSeatsStr !== ''
        ? Math.max(0, Number(cleanSeatsStr) || 0)
        : editingProgCard.seatsTotal !== undefined
        ? Math.max(0, Number(editingProgCard.seatsTotal) || 0)
        : 30;
    const computedSeatsLeft = editingProgCard.targetProgramId
      ? Math.max(
          0,
          seatsTotalNum -
            countActiveStudentsInClassroom(editingProgCard.targetProgramId, editingProgCard.targetClassroomId)
        )
      : isAddingNewProg || seatsTotalNum !== editingProgOrigSeatsTotal
      ? seatsTotalNum
      : Math.max(0, Number(editingProgCard.seatsLeft ?? seatsTotalNum));
    const formattedArDur = editingProgCard.durationValue?.trim()
      ? formatProgramDurationByLang(editingProgCard, 'ar')
      : editingProgCard.duration;

    const updatedCard: PortalContentItem = {
      ...editingProgCard,
      section: 'programs',
      slug: (editingProgCard.slug || editingProgCard.id || '').trim(),
      price: parsedPrice,
      compareAtPrice: parsedCompare && parsedCompare > 0 ? parsedCompare : null,
      targetClassroomName: selectedClsObj?.name || editingProgCard.targetClassroomName || undefined,
      duration: formattedArDur,
      seatsTotal: seatsTotalNum,
      seatsLeft: computedSeatsLeft,
      showSeats: editingProgCard.showSeats !== false,
      enrollmentMode: editingProgCard.enrollmentMode || 'open',
      postStartAction: editingProgCard.postStartAction || 'announcement_ended',
      announcementMessage: editingProgCard.announcementMessage?.trim() || undefined,
      announcementMessageEn: editingProgCard.announcementMessageEn?.trim() || undefined,
      announcementMessageTh: editingProgCard.announcementMessageTh?.trim() || undefined,
      cardColorTheme: editingProgCard.cardColorTheme || 'white',
      syllabus: cleanedSyllabus,
      syllabusEn: cleanedSyllabusEn.length > 0 ? cleanedSyllabusEn : undefined,
      syllabusTh: cleanedSyllabusTh.length > 0 ? cleanedSyllabusTh : undefined,
      actionType: 'open_program_request',
    };
    const exists = portalData.items.some((it) => it.id === updatedCard.id);
    const nextItems = exists
      ? portalData.items.map((it) => (it.id === updatedCard.id ? updatedCard : it))
      : [...portalData.items, updatedCard];
    const nextPortal: PortalPublicData = {
      ...portalData,
      items: nextItems,
    };
    onUpdatePortalData(nextPortal);
    setEditingProgCard(null);
    setIsAddingNewProg(false);
    setBusy(true);
    try {
      const res = await savePortalDataToSheets(webhookUrl, nextPortal);
      setBanner({
        success: res.success,
        text: res.success
          ? `تم حفظ بيانات البرنامج «${updatedCard.title}» ومزامنتها في الصفحة العامة والمتجر بنجاح!`
          : res.message,
      });
    } finally {
      setBusy(false);
    }
  };

  const handleSaveProgramsSectionAndFilters = async (overridePortal?: PortalPublicData) => {
    const target = overridePortal || portalData;
    setBusy(true);
    try {
      const res = await savePortalDataToSheets(webhookUrl, target);
      setBanner({
        success: res.success,
        text: res.success
          ? 'تم حفظ عناوين قسم البرامج وأزرار التصنيف ومزامنتها في الصفحة العامة والمتجر!'
          : res.message,
      });
    } finally {
      setBusy(false);
    }
  };

  const updateProgramFilterTabs = (nextTabs: PortalProgramFilterTab[], persist = false) => {
    const reordered = nextTabs.map((t, i) => ({ ...t, sortOrder: i + 1 }));
    const nextPortal: PortalPublicData = {
      ...portalData,
      settings: {
        ...portalData.settings,
        programFilterTabs: reordered,
      },
    };
    onUpdatePortalData(nextPortal);
    if (persist) {
      handleSaveProgramsSectionAndFilters(nextPortal);
    }
  };

  const updateProgramUiHeading = (
    key: 'programs_kicker' | 'programs_heading' | 'programs_subheading',
    langField: 'ar' | 'en' | 'th',
    val: string
  ) => {
    const currEntry = portalData.settings.uiTexts?.[key] ||
      DEFAULT_PORTAL_UI_TEXTS[key] || { ar: '', en: '', th: '', visible: true };
    onUpdatePortalData({
      ...portalData,
      settings: {
        ...portalData.settings,
        uiTexts: {
          ...(portalData.settings.uiTexts || {}),
          [key]: { ...currEntry, [langField]: val },
        },
      },
    });
  };

  // --- AI Translation Helpers inside Program Marketing Tab ---
  const handleTranslateHeadingKey = async (
    key: 'programs_kicker' | 'programs_heading' | 'programs_subheading'
  ) => {
    const entry = portalData.settings.uiTexts?.[key] ||
      DEFAULT_PORTAL_UI_TEXTS[key] || { ar: '', en: '', th: '', visible: true };
    const arText = (entry.ar || '').trim();
    if (!arText) return;
    setTranslatingProgKey(`heading_${key}`);
    try {
      const res = await translateSingleWithAI(arText, geminiApiKey);
      onUpdatePortalData({
        ...portalData,
        settings: {
          ...portalData.settings,
          uiTexts: {
            ...(portalData.settings.uiTexts || {}),
            [key]: { ...entry, en: res.en || entry.en, th: res.th || entry.th },
          },
        },
      });
    } finally {
      setTranslatingProgKey(null);
    }
  };

  const handleTranslateFilterTab = async (tabId: string, arText: string) => {
    const clean = (arText || '').trim();
    if (!clean) return;
    setTranslatingProgKey(`ftab_${tabId}`);
    try {
      const res = await translateSingleWithAI(clean, geminiApiKey);
      updateProgramFilterTabs(
        filterTabsList.map((x) =>
          x.id === tabId
            ? { ...x, labelEn: res.en || x.labelEn, labelTh: res.th || x.labelTh }
            : x
        )
      );
    } finally {
      setTranslatingProgKey(null);
    }
  };

  const handleTranslateNewFilterTab = async () => {
    const clean = newFilterTabLabel.trim();
    if (!clean) return;
    setTranslatingProgKey('ftab_new');
    try {
      const res = await translateSingleWithAI(clean, geminiApiKey);
      if (res.en) setNewFilterTabLabelEn(res.en);
      if (res.th) setNewFilterTabLabelTh(res.th);
    } finally {
      setTranslatingProgKey(null);
    }
  };

  const handleTranslateAllHeadingsAndTabs = async () => {
    const batch: { id: string; text: string }[] = [];
    (['programs_kicker', 'programs_heading', 'programs_subheading'] as const).forEach((k) => {
      const ar = (portalData.settings.uiTexts?.[k]?.ar || DEFAULT_PORTAL_UI_TEXTS[k]?.ar || '').trim();
      if (ar) batch.push({ id: `hd::${k}`, text: ar });
    });
    filterTabsList.forEach((ft) => {
      if (ft.label?.trim()) batch.push({ id: `ft::${ft.id}`, text: ft.label.trim() });
    });
    if (batch.length === 0) return;

    setTranslatingProgKey('all_headings_tabs');
    try {
      const translated = await translateBatchWithAI(batch, geminiApiKey);
      const nextUiTexts = { ...(portalData.settings.uiTexts || {}) };
      (['programs_kicker', 'programs_heading', 'programs_subheading'] as const).forEach((k) => {
        const t = translated[`hd::${k}`];
        if (t) {
          const curr = nextUiTexts[k] || DEFAULT_PORTAL_UI_TEXTS[k] || { ar: '', en: '', th: '', visible: true };
          nextUiTexts[k] = { ...curr, en: t.en || curr.en, th: t.th || curr.th };
        }
      });
      const nextTabs = filterTabsList.map((ft) => {
        const t = translated[`ft::${ft.id}`];
        return t ? { ...ft, labelEn: t.en || ft.labelEn, labelTh: t.th || ft.labelTh } : ft;
      });
      onUpdatePortalData({
        ...portalData,
        settings: {
          ...portalData.settings,
          uiTexts: nextUiTexts,
          programFilterTabs: nextTabs.map((t, i) => ({ ...t, sortOrder: i + 1 })),
        },
      });
      setBanner({
        success: true,
        text: 'تمت ترجمة جميع العناوين وأزرار التصنيف إلى الإنجليزية والتايلندية — اضغط «حفظ العناوين والأقسام» للاعتماد.',
      });
    } finally {
      setTranslatingProgKey(null);
    }
  };

  const handleTranslateProgramSingleField = async (
    field: 'title' | 'badgeText' | 'description' | 'startDate' | 'instructor' | 'linkLabel' | 'announcementMessage'
  ) => {
    if (!editingProgCard) return;
    const arText = String((editingProgCard as unknown as Record<string, unknown>)[field] || '').trim();
    if (!arText) return;
    setTranslatingProgKey(`prog_${field}`);
    try {
      const res = await translateSingleWithAI(arText, geminiApiKey);
      setEditingProgCard((prev) =>
        prev
          ? {
              ...prev,
              [`${field}En`]: res.en || (prev as unknown as Record<string, string>)[`${field}En`] || '',
              [`${field}Th`]: res.th || (prev as unknown as Record<string, string>)[`${field}Th`] || '',
            }
          : prev
      );
    } finally {
      setTranslatingProgKey(null);
    }
  };

  const handleTranslateAllEditingProgramFields = async () => {
    if (!editingProgCard) return;
    const batch: { id: string; text: string }[] = [];
    const fields: Array<
      'title' | 'badgeText' | 'description' | 'startDate' | 'instructor' | 'linkLabel' | 'announcementMessage'
    > = [
      'title',
      'badgeText',
      'description',
      'startDate',
      'instructor',
      'linkLabel',
      'announcementMessage',
    ];
    fields.forEach((f) => {
      const val = String((editingProgCard as unknown as Record<string, unknown>)[f] || '').trim();
      if (val) batch.push({ id: `f::${f}`, text: val });
    });
    const syllabusLines = syllabusDraft
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);
    syllabusLines.forEach((line, i) => {
      batch.push({ id: `syl::${i}`, text: line });
    });

    if (batch.length === 0) return;
    setTranslatingProgKey('prog_all');
    try {
      const translated = await translateBatchWithAI(batch, geminiApiKey);
      setEditingProgCard((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          titleEn: translated['f::title']?.en || prev.titleEn,
          titleTh: translated['f::title']?.th || prev.titleTh,
          badgeTextEn: translated['f::badgeText']?.en || prev.badgeTextEn,
          badgeTextTh: translated['f::badgeText']?.th || prev.badgeTextTh,
          descriptionEn: translated['f::description']?.en || prev.descriptionEn,
          descriptionTh: translated['f::description']?.th || prev.descriptionTh,
          startDateEn: translated['f::startDate']?.en || prev.startDateEn,
          startDateTh: translated['f::startDate']?.th || prev.startDateTh,
          instructorEn: translated['f::instructor']?.en || prev.instructorEn,
          instructorTh: translated['f::instructor']?.th || prev.instructorTh,
          linkLabelEn: translated['f::linkLabel']?.en || prev.linkLabelEn,
          linkLabelTh: translated['f::linkLabel']?.th || prev.linkLabelTh,
          announcementMessageEn:
            translated['f::announcementMessage']?.en || prev.announcementMessageEn,
          announcementMessageTh:
            translated['f::announcementMessage']?.th || prev.announcementMessageTh,
        };
      });
      if (syllabusLines.length > 0) {
        setSyllabusEnDraft(syllabusLines.map((l, i) => translated[`syl::${i}`]?.en || l).join('\n'));
        setSyllabusThDraft(syllabusLines.map((l, i) => translated[`syl::${i}`]?.th || l).join('\n'));
      }
    } finally {
      setTranslatingProgKey(null);
    }
  };

  const handleMoveProgramOrder = async (progId: string, dir: -1 | 1) => {
    const idx = portalPrograms.findIndex((p) => p.id === progId);
    const swapIdx = idx + dir;
    if (idx < 0 || swapIdx < 0 || swapIdx >= portalPrograms.length) return;
    const reordered = [...portalPrograms];
    const tmp = reordered[idx];
    reordered[idx] = reordered[swapIdx];
    reordered[swapIdx] = tmp;
    const orderMap = new Map<string, number>();
    reordered.forEach((p, i) => orderMap.set(p.id, i + 1));
    const nextPortal: PortalPublicData = {
      ...portalData,
      items: portalData.items.map((it) =>
        it.section === 'programs' && orderMap.has(it.id)
          ? { ...it, sortOrder: orderMap.get(it.id)! }
          : it
      ),
    };
    onUpdatePortalData(nextPortal);
    await savePortalDataToSheets(webhookUrl, nextPortal);
  };

  const handleDeleteProgramCard = async (progId: string) => {
    const nextPortal: PortalPublicData = {
      ...portalData,
      items: portalData.items.filter((it) => it.id !== progId),
    };
    onUpdatePortalData(nextPortal);
    setConfirmDeleteProgId(null);
    const res = await savePortalDataToSheets(webhookUrl, nextPortal);
    setBanner({ success: res.success, text: res.success ? 'تم حذف بطاقة البرنامج ومزامنة الشيت.' : res.message });
  };

  const handleApproveOrRejectStoreReq = async (
    req: ProgramRequestRecord,
    status: 'approved' | 'rejected'
  ) => {
    const linkedCard = portalPrograms.find((p) => p.id === req.targetProgramCardId);
    const chosenProgId =
      reqTargetProgMap[req.requestId] ||
      req.targetProgramId ||
      linkedCard?.targetProgramId ||
      programs[0]?.id ||
      '';
    const chosenProgName =
      programs.find((p) => p.id === chosenProgId)?.name || req.targetProgramTitle;
    const progClassrooms = courseClassrooms.filter((c) => c.programId === chosenProgId);
    const chosenClsId =
      reqTargetClsMap[req.requestId] ??
      req.targetClassroomId ??
      linkedCard?.targetClassroomId ??
      (progClassrooms.find((c) => c.isDefault)?.id || progClassrooms[0]?.id || '');
    const chosenClsName =
      progClassrooms.find((c) => c.id === chosenClsId)?.name || req.targetClassroomName || '';

    if (status === 'approved' && !chosenProgId) {
      setBanner({
        success: false,
        text: 'يرجى تحديد البرنامج الدراسي من قائمة الجدول قبل الاعتماد حتى يتم تفعيل حساب المشترك عليه.',
      });
      return;
    }

    setProcessingReqId(req.requestId);
    try {
      const res = await updateProgramRequestStatusInSheets(webhookUrl, {
        requestId: req.requestId,
        rowIndex: req.rowIndex,
        registrationId: req.registrationId,
        studentName: req.studentName,
        status,
        targetProgramId: chosenProgId,
        targetProgramName: chosenProgName,
        targetClassroomId: chosenClsId,
        targetClassroomName: chosenClsName,
        notifyStudentTelegram: true,
      });
      setBanner({ success: res.success, text: res.message });
      onRefreshProgramRequests();
      if (status === 'approved') {
        onRefreshRegistrants?.();
      }
    } finally {
      setProcessingReqId(null);
    }
  };

  const storeDirectUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname}#store`
      : '#store';
  const storeOrdersUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname}#store-orders`
      : '#store-orders';

  const tabs: { id: StoreAdminTab; label: string; icon: React.ReactNode; badge?: number }[] = [
    { id: 'overview', label: 'نظرة عامة', icon: <LayoutDashboard className="w-3.5 h-3.5" /> },
    { id: 'hero', label: 'بطاقات العرض والمميزات', icon: <ImageIcon className="w-3.5 h-3.5" />, badge: sortedBanners.length },
    { id: 'products', label: 'المنتجات والمخزون', icon: <ShoppingCart className="w-3.5 h-3.5" />, badge: storeData.products.length },
    { id: 'programMarketing', label: 'إدارة البرامج والتسويق', icon: <GraduationCap className="w-3.5 h-3.5" />, badge: portalPrograms.length },
    { id: 'orders', label: 'الطلبات', icon: <Package className="w-3.5 h-3.5" />, badge: pendingOrdersCount || undefined },
    { id: 'accounting', label: 'المدخلات والمخرجات', icon: <Calculator className="w-3.5 h-3.5" /> },
    { id: 'catalog', label: 'الأقسام', icon: <FolderTree className="w-3.5 h-3.5" />, badge: storeData.categories.length },
    { id: 'marketing', label: 'الكوبونات والتوصيل', icon: <Tag className="w-3.5 h-3.5" /> },
    { id: 'settings', label: 'إعدادات المتجر', icon: <SettingsIcon className="w-3.5 h-3.5" /> },
    { id: 'translations', label: '🌐 الترجمة', icon: <Languages className="w-3.5 h-3.5" />, badge: missingStoreTrCount || undefined },
  ];

  return (
    <div className="space-y-4">
      {/* Header Toolbar & Sub-navigation (hidden in Quick-Control orders-only mode) */}
      {!quickFocusOrdersOnly && (
      <div className="bg-white rounded-3xl p-5 border border-slate-200/80 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h3 className="text-base sm:text-lg font-extrabold text-slate-900">
            مركز إدارة المتجر وتسويق البرامج (متجر_*)
          </h3>
          <p className="text-xs text-slate-600 mt-0.5">
            مربوط تلقائياً ببوابة الدروس وبوت تيليغرام الموحد — بطاقات البرامج في المتجر هي نفس برامج البوابة العامة دون أي تكرار.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onOpenStorePreview && (
            <button
              type="button"
              onClick={onOpenStorePreview}
              className="px-3.5 py-2 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>معاينة المتجر (#store)</span>
            </button>
          )}
          <button
            type="button"
            disabled={busy}
            onClick={handlePullStore}
            className="px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-800 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />
            <span>سحب من الشيت</span>
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => handleSaveStore()}
            className="px-4 py-2 rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            <Save className="w-3.5 h-3.5" />
            <span>حفظ ومزامنة المتجر للشيت</span>
          </button>
        </div>
      </div>
      )}

      {banner && (
        <div
          className={`rounded-2xl px-4 py-3 border text-xs font-bold flex items-center justify-between gap-3 ${
            banner.success
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          <div className="flex items-center gap-2">
            {banner.success ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertTriangle className="w-4 h-4 shrink-0" />}
            <span>{banner.text}</span>
          </div>
          <button type="button" onClick={() => setBanner(null)} className="underline cursor-pointer shrink-0">
            إغلاق
          </button>
        </div>
      )}

      {!quickFocusOrdersOnly && (
      <div className="flex flex-wrap gap-1.5 bg-slate-100 p-1.5 rounded-2xl border border-slate-200">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`px-3.5 py-2 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
              tab === t.id
                ? 'bg-white text-emerald-900 shadow-xs border border-slate-200'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {t.icon}
            <span>{t.label}</span>
            {t.badge !== undefined && t.badge > 0 && (
              <span className="px-1.5 py-0.5 rounded-md bg-emerald-100 text-emerald-900 text-[10px] tabular-nums">
                {t.badge}
              </span>
            )}
          </button>
        ))}
      </div>
      )}

      {/* TAB 1: OVERVIEW */}
      {tab === 'overview' && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white rounded-2xl p-5 border border-slate-200">
              <p className="text-xs font-bold text-slate-500">إجمالي المبيعات (غير الملغاة)</p>
              <p className="mt-2 text-2xl font-extrabold text-slate-900 tabular-nums">
                {totalRevenue} {currency}
              </p>
            </div>
            <div className="bg-white rounded-2xl p-5 border border-slate-200">
              <p className="text-xs font-bold text-slate-500">طلبات المتجر</p>
              <p className="mt-2 text-2xl font-extrabold text-slate-900 tabular-nums">
                {storeData.orders.length}{' '}
                <span className="text-xs font-bold text-amber-700">({pendingOrdersCount} قيد المراجعة)</span>
              </p>
            </div>
            <div className="bg-white rounded-2xl p-5 border border-slate-200">
              <p className="text-xs font-bold text-slate-500">تسجيلات البرامج عبر المتجر</p>
              <p className="mt-2 text-2xl font-extrabold text-slate-900 tabular-nums">
                {storeProgramRequests.length}
              </p>
            </div>
            <div className="bg-white rounded-2xl p-5 border border-slate-200">
              <p className="text-xs font-bold text-slate-500">تنبيه المخزون المنخفض (&le; 5)</p>
              <p className="mt-2 text-2xl font-extrabold text-slate-900 tabular-nums">
                {lowStockProducts.length}
              </p>
            </div>
          </div>

          {/* Direct Store URLs */}
          <div className="bg-white rounded-2xl p-5 border border-slate-200 space-y-3">
            <h4 className="text-sm font-extrabold text-slate-900">الروابط المباشرة للمتجر وتتبع الطلبات ونقطة البيع</h4>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[11px] font-bold text-slate-500">رابط واجهة المتجر</div>
                  <div dir="ltr" className="text-xs font-mono text-slate-800 truncate">{storeDirectUrl}</div>
                </div>
                <button
                  type="button"
                  onClick={() => copyText('storeUrl', storeDirectUrl)}
                  className="px-3 py-1.5 rounded-lg bg-white border border-slate-300 text-xs font-bold text-slate-700 inline-flex items-center gap-1 shrink-0 cursor-pointer"
                >
                  {copiedKey === 'storeUrl' ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedKey === 'storeUrl' ? 'تم النسخ' : 'نسخ'}</span>
                </button>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[11px] font-bold text-slate-500">رابط تتبع الطلبات المباشر</div>
                  <div dir="ltr" className="text-xs font-mono text-slate-800 truncate">{storeOrdersUrl}</div>
                </div>
                <button
                  type="button"
                  onClick={() => copyText('ordersUrl', storeOrdersUrl)}
                  className="px-3 py-1.5 rounded-lg bg-white border border-slate-300 text-xs font-bold text-slate-700 inline-flex items-center gap-1 shrink-0 cursor-pointer"
                >
                  {copiedKey === 'ordersUrl' ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedKey === 'ordersUrl' ? 'تم النسخ' : 'نسخ'}</span>
                </button>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="bg-white rounded-2xl p-5 border border-slate-200 space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-extrabold text-slate-900">أحدث طلبات المتجر</h4>
                <button type="button" onClick={() => setTab('orders')} className="text-xs font-bold text-emerald-800 hover:underline cursor-pointer">
                  عرض الكل
                </button>
              </div>
              {storeData.orders.length === 0 ? (
                <p className="text-xs text-slate-500 py-4">لا توجد طلبات متجر مسجلة حتى الآن.</p>
              ) : (
                storeData.orders.slice(0, 5).map((o) => (
                  <div key={o.id} className="flex items-center justify-between py-2 border-b border-slate-100 last:border-0 text-xs">
                    <div>
                      <span className="font-extrabold text-slate-900">{o.customer_name}</span>{' '}
                      <span className="font-mono text-slate-500">({o.id})</span>
                      <div className="text-[11px] text-slate-500">{o.customer_city} · {ORDER_STATUS_META[o.status]?.label || o.status}</div>
                    </div>
                    <span className="font-extrabold text-slate-900 tabular-nums">{o.total} {currency}</span>
                  </div>
                ))
              )}
            </div>

            <div className="bg-white rounded-2xl p-5 border border-slate-200 space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-extrabold text-slate-900 flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4 text-amber-600" />
                  <span>تنبيهات المخزون المنخفض</span>
                </h4>
                <button type="button" onClick={() => setTab('products')} className="text-xs font-bold text-emerald-800 hover:underline cursor-pointer">
                  إدارة المخزون
                </button>
              </div>
              {lowStockProducts.length === 0 ? (
                <p className="text-xs text-slate-500 py-4">جميع المنتجات تتوفر بكميات كافية.</p>
              ) : (
                lowStockProducts.map((p) => (
                  <div key={p.id} className="flex items-center justify-between py-2 border-b border-slate-100 last:border-0 text-xs">
                    <span className="font-bold text-slate-800 truncate">{p.name}</span>
                    <span className="font-mono font-extrabold text-rose-700 shrink-0">المتبقي: {p.stock}</span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 1B: MULTI-CARD SCHEDULED BANNERS & DYNAMIC FEATURE CARDS */}
      {tab === 'hero' && (
        <div className="space-y-5">
          {/* Scheduled Banner Cards Manager */}
          <div className="bg-white rounded-2xl p-5 border border-slate-200 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h4 className="text-sm font-extrabold text-slate-900">
                  بطاقات العرض والسلايد شو المجدولة (متجر_البانرات)
                </h4>
                <p className="text-xs text-slate-500 mt-0.5">
                  أضف بطاقة واحدة أو أكثر بصور متعددة أو صور GIF متحركة، مع عنوان ووصف وتواريخ ظهور واختفاء تلقائية (بدون أزرار).
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleAddBannerCard}
                  className="px-3.5 py-2 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>إضافة بطاقة عرض</span>
                </button>
                <button
                  type="button"
                  disabled={translatingHero}
                  onClick={handleAutoTranslateHeroAndFeatures}
                  className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {translatingHero ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5" />
                  )}
                  <span>ترجمة البطاقات والمميزات بالذكاء الاصطناعي</span>
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleSaveStore()}
                  className="px-4 py-2 rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>حفظ للشيت</span>
                </button>
              </div>
            </div>

            {/* Cards List Selector */}
            {sortedBanners.length > 0 && (
              <div className="space-y-2">
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-[11px] font-bold text-emerald-900">
                  نظام الظهور الذكي: البطاقة المعلّمة كـ «بطاقة أساسية» تظهر تلقائياً كافتراضي، وعند دخول أي بطاقة أخرى مجدولة ضمن تاريخها ووقتها تختفي البطاقة الأساسية وتظهر البطاقات السارية تحت بعضها بالتتابع، ثم تعود الأساسية فور انتهاء المواعيد.
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {sortedBanners.map((b, bIdx) => {
                    const isSel = b.id === heroBanner.id;
                    const hasSched = Boolean(b.starts_at?.trim() || b.ends_at?.trim());
                    const isLiveNow = isBannerCurrentlyActive(b);
                    return (
                      <div
                        key={b.id}
                        onClick={() => setSelectedBannerId(b.id)}
                        className={`p-3 rounded-xl border transition-all cursor-pointer flex items-center justify-between gap-2 ${
                          isSel
                            ? 'bg-emerald-50/70 border-emerald-600 ring-1 ring-emerald-500/30'
                            : 'bg-slate-50 border-slate-200 hover:border-slate-300'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-extrabold text-slate-900 truncate flex items-center gap-1.5">
                            <span>#{bIdx + 1} · {b.title || 'بطاقة بدون عنوان'}</span>
                          </div>
                          <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-1.5 mt-0.5">
                            {b.is_primary && (
                              <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 font-extrabold text-[10px]">
                                بطاقة أساسية
                              </span>
                            )}
                            <span
                              className={
                                b.is_active === false
                                  ? 'text-rose-700 font-bold'
                                  : hasSched
                                    ? isLiveNow
                                      ? 'text-emerald-700 font-bold'
                                      : 'text-amber-700 font-bold'
                                    : 'text-emerald-700 font-bold'
                              }
                            >
                              {b.is_active === false
                                ? 'مخفية'
                                : hasSched
                                  ? isLiveNow
                                    ? 'سارية الآن'
                                    : 'مجدولة'
                                  : 'ظاهرة'}
                            </span>
                            {b.animate_slides && <span className="text-indigo-700 font-bold">GIF متحرك</span>}
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                          <button
                            type="button"
                            disabled={bIdx === 0}
                            onClick={() => handleMoveBannerCard(b.id, -1)}
                            className="p-1 rounded hover:bg-white disabled:opacity-30 cursor-pointer"
                            title="تحريك للأعلى"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={bIdx === sortedBanners.length - 1}
                            onClick={() => handleMoveBannerCard(b.id, 1)}
                            className="p-1 rounded hover:bg-white disabled:opacity-30 cursor-pointer"
                            title="تحريك للأسفل"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteBannerCard(b.id)}
                            className="p-1 rounded text-rose-700 hover:bg-rose-100 cursor-pointer"
                            title="حذف البطاقة"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Schedule & Visibility Controls for Selected Card */}
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <label className="inline-flex items-center gap-2 text-xs font-extrabold text-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={heroBanner.is_active !== false}
                    onChange={(e) => updateHeroBanner({ is_active: e.target.checked })}
                    className="h-4 w-4 rounded accent-emerald-700"
                  />
                  <span>إظهار هذه البطاقة في المتجر</span>
                </label>

                <label className="inline-flex items-center gap-2 text-xs font-extrabold text-amber-900 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(heroBanner.is_primary)}
                    onChange={(e) => updateHeroBanner({ is_primary: e.target.checked })}
                    className="h-4 w-4 rounded accent-amber-600"
                  />
                  <span>بطاقة أساسية (افتراضية — تختفي تلقائياً عند وجود بطاقات مجدولة سارية)</span>
                </label>

                <label className="inline-flex items-center gap-2 text-xs font-extrabold text-indigo-900 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(heroBanner.animate_slides)}
                    onChange={(e) => updateHeroBanner({ animate_slides: e.target.checked })}
                    className="h-4 w-4 rounded accent-indigo-600"
                  />
                  <span>صور متحركة (GIF / WebP) — عرض بالحركة والسرعة الأصلية</span>
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    تاريخ الظهور التلقائي (اختياري — اتركه فارغاً للظهور الفوري)
                  </label>
                  <input
                    type="datetime-local"
                    dir="ltr"
                    value={normalizeDatetimeLocalValue(heroBanner.starts_at)}
                    onChange={(e) => updateHeroBanner({ starts_at: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    تاريخ الاختفاء التلقائي (اختياري — اتركه فارغاً للاستمرار)
                  </label>
                  <input
                    type="datetime-local"
                    dir="ltr"
                    value={normalizeDatetimeLocalValue(heroBanner.ends_at)}
                    onChange={(e) => updateHeroBanner({ ends_at: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                  />
                </div>
              </div>
            </div>

            {/* Slideshow Multi-Image Manager */}
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
              <label className="block text-xs font-extrabold text-slate-800">
                صور السلايد شو للبطاقة المحددة ({heroSlides.length} صور) — تُعرض كاملة بدون قص أو تمديد
              </label>
              <div className="flex gap-2">
                <input
                  dir="ltr"
                  value={heroSlideInput}
                  onChange={(e) => setHeroSlideInput(e.target.value)}
                  placeholder="أضف رابط صورة ثابتة أو متحركة (GIF) أو رابط Google Drive..."
                  className="flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-mono"
                />
                <button
                  type="button"
                  onClick={() => {
                    const url = heroSlideInput.trim();
                    if (!url) return;
                    const nextSlides = [...heroSlides, url];
                    updateHeroBanner({ slides: nextSlides, image_url: nextSlides[0] || '' });
                    setHeroSlideInput('');
                  }}
                  className="px-4 py-2 rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>إضافة صورة</span>
                </button>
              </div>
              {heroSlides.length > 0 && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
                  {heroSlides.map((url, idx) => (
                    <div
                      key={`${url}-${idx}`}
                      className="rounded-xl border border-slate-200 bg-white overflow-hidden space-y-1.5 p-1.5"
                    >
                      <StoreImage
                        src={url}
                        alt={`Slide ${idx + 1}`}
                        aspectClass="aspect-[16/10]"
                        fitMode="contain"
                        preserveAnimation={Boolean(heroBanner.animate_slides)}
                      />
                      <div className="flex items-center justify-between gap-1 text-[10px] font-bold text-slate-600 px-1">
                        <span>#{idx + 1}</span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => {
                              const arr = [...heroSlides];
                              const tmp = arr[idx - 1];
                              arr[idx - 1] = arr[idx];
                              arr[idx] = tmp;
                              updateHeroBanner({ slides: arr, image_url: arr[0] || '' });
                            }}
                            className="p-1 rounded hover:bg-slate-100 disabled:opacity-30 cursor-pointer"
                          >
                            <ArrowUp className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === heroSlides.length - 1}
                            onClick={() => {
                              const arr = [...heroSlides];
                              const tmp = arr[idx + 1];
                              arr[idx + 1] = arr[idx];
                              arr[idx] = tmp;
                              updateHeroBanner({ slides: arr, image_url: arr[0] || '' });
                            }}
                            className="p-1 rounded hover:bg-slate-100 disabled:opacity-30 cursor-pointer"
                          >
                            <ArrowDown className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const arr = heroSlides.filter((_, i) => i !== idx);
                              updateHeroBanner({ slides: arr, image_url: arr[0] || '' });
                            }}
                            className="p-1 rounded text-rose-700 hover:bg-rose-50 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Banner Title & Description (AR/TH/EN — No CTA buttons) */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">العنوان الرئيسي (AR)</label>
                <input
                  value={heroBanner.title || ''}
                  onChange={(e) => updateHeroBanner({ title: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 text-xs font-bold"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">العنوان (TH)</label>
                <input
                  dir="ltr"
                  value={heroBanner.title_th || ''}
                  onChange={(e) => updateHeroBanner({ title_th: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">العنوان (EN)</label>
                <input
                  dir="ltr"
                  value={heroBanner.title_en || ''}
                  onChange={(e) => updateHeroBanner({ title_en: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 text-xs"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">الوصف (AR)</label>
                <textarea
                  rows={2}
                  value={heroBanner.subtitle || ''}
                  onChange={(e) => updateHeroBanner({ subtitle: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">الوصف (TH)</label>
                <textarea
                  rows={2}
                  dir="ltr"
                  value={heroBanner.subtitle_th || ''}
                  onChange={(e) => updateHeroBanner({ subtitle_th: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">الوصف (EN)</label>
                <textarea
                  rows={2}
                  dir="ltr"
                  value={heroBanner.subtitle_en || ''}
                  onChange={(e) => updateHeroBanner({ subtitle_en: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 text-xs"
                />
              </div>
            </div>
          </div>

          {/* Dynamic Service Feature Cards */}
          <div className="bg-white rounded-2xl p-5 border border-slate-200 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h4 className="text-sm font-extrabold text-slate-900">
                  بطاقات المميزات أسفل البطاقة الرئيسية ({featureCards.length})
                </h4>
                <p className="text-xs text-slate-500 mt-0.5">
                  يمكنك إضافة بطاقات بلا حدود، تعديل أيقوناتها ونصوصها، ترتيبها، أو إخفاؤها وحذفها.
                </p>
              </div>
              <button
                type="button"
                onClick={() => updateFeatureCards(DEFAULT_STORE_FEATURE_CARDS)}
                className="px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>استعادة الافتراضية</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
              <input
                value={newFeatTitle}
                onChange={(e) => setNewFeatTitle(e.target.value)}
                placeholder="عنوان البطاقة..."
                className="px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 text-xs"
              />
              <input
                value={newFeatDesc}
                onChange={(e) => setNewFeatDesc(e.target.value)}
                placeholder="الوصف المختصر..."
                className="px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 text-xs"
              />
              <select
                value={newFeatIcon}
                onChange={(e) => setNewFeatIcon(e.target.value as StoreFeatureCardIcon)}
                className="px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 text-xs font-bold"
              >
                <option value="truck">أيقونة شحن / توصيل</option>
                <option value="graduation">أيقونة تعليم / منهج</option>
                <option value="shield">أيقونة جودة / ضمان</option>
                <option value="award">أيقونة شهادة / تميز</option>
                <option value="sparkles">أيقونة عرض / نجمة</option>
                <option value="package">أيقونة منتج / تغليف</option>
                <option value="message">أيقونة تواصل / دعم</option>
              </select>
              <button
                type="button"
                onClick={() => {
                  if (!newFeatTitle.trim()) return;
                  const newCard: StoreFeatureCard = {
                    id: `feat_${Date.now().toString().slice(-5)}`,
                    icon: newFeatIcon,
                    title: newFeatTitle.trim(),
                    description: newFeatDesc.trim(),
                    is_active: true,
                  };
                  updateFeatureCards([...featureCards, newCard]);
                  setNewFeatTitle('');
                  setNewFeatDesc('');
                }}
                className="px-3 py-2 rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>إضافة بطاقة ميزة</span>
              </button>
            </div>

            <div className="space-y-2.5">
              {featureCards.map((fc, idx) => (
                <div
                  key={fc.id}
                  className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/80 space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-extrabold text-slate-900">#{idx + 1}</span>
                      <select
                        value={fc.icon}
                        onChange={(e) =>
                          updateFeatureCards(
                            featureCards.map((c) =>
                              c.id === fc.id
                                ? { ...c, icon: e.target.value as StoreFeatureCardIcon }
                                : c
                            )
                          )
                        }
                        className="px-2 py-1 rounded-lg border border-slate-300 bg-white text-xs font-bold"
                      >
                        <option value="truck">توصيل</option>
                        <option value="graduation">تعليم</option>
                        <option value="shield">جودة</option>
                        <option value="award">تميز</option>
                        <option value="sparkles">عرض</option>
                        <option value="package">تغليف</option>
                        <option value="message">تواصل</option>
                      </select>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => {
                          const arr = [...featureCards];
                          const t = arr[idx - 1];
                          arr[idx - 1] = arr[idx];
                          arr[idx] = t;
                          updateFeatureCards(arr);
                        }}
                        className="p-1.5 rounded-lg bg-white border border-slate-200 disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === featureCards.length - 1}
                        onClick={() => {
                          const arr = [...featureCards];
                          const t = arr[idx + 1];
                          arr[idx + 1] = arr[idx];
                          arr[idx] = t;
                          updateFeatureCards(arr);
                        }}
                        className="p-1.5 rounded-lg bg-white border border-slate-200 disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          updateFeatureCards(
                            featureCards.map((c) =>
                              c.id === fc.id ? { ...c, is_active: !c.is_active } : c
                            )
                          )
                        }
                        className={`px-2 py-1 rounded-lg text-[10px] font-bold cursor-pointer ${
                          fc.is_active
                            ? 'bg-emerald-100 text-emerald-900'
                            : 'bg-slate-200 text-slate-600'
                        }`}
                      >
                        {fc.is_active ? 'ظاهرة' : 'مخفية'}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          updateFeatureCards(featureCards.filter((c) => c.id !== fc.id))
                        }
                        className="p-1.5 rounded-lg bg-white border border-slate-200 text-rose-700 hover:bg-rose-50 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <input
                      value={fc.title}
                      onChange={(e) =>
                        updateFeatureCards(
                          featureCards.map((c) =>
                            c.id === fc.id ? { ...c, title: e.target.value } : c
                          )
                        )
                      }
                      placeholder="العنوان (AR)"
                      className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-bold"
                    />
                    <input
                      dir="ltr"
                      value={fc.title_th || ''}
                      onChange={(e) =>
                        updateFeatureCards(
                          featureCards.map((c) =>
                            c.id === fc.id ? { ...c, title_th: e.target.value } : c
                          )
                        )
                      }
                      placeholder="Title (TH)"
                      className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
                    />
                    <input
                      dir="ltr"
                      value={fc.title_en || ''}
                      onChange={(e) =>
                        updateFeatureCards(
                          featureCards.map((c) =>
                            c.id === fc.id ? { ...c, title_en: e.target.value } : c
                          )
                        )
                      }
                      placeholder="Title (EN)"
                      className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
                    />
                    <input
                      value={fc.description}
                      onChange={(e) =>
                        updateFeatureCards(
                          featureCards.map((c) =>
                            c.id === fc.id ? { ...c, description: e.target.value } : c
                          )
                        )
                      }
                      placeholder="الوصف (AR)"
                      className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
                    />
                    <input
                      dir="ltr"
                      value={fc.description_th || ''}
                      onChange={(e) =>
                        updateFeatureCards(
                          featureCards.map((c) =>
                            c.id === fc.id ? { ...c, description_th: e.target.value } : c
                          )
                        )
                      }
                      placeholder="Description (TH)"
                      className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
                    />
                    <input
                      dir="ltr"
                      value={fc.description_en || ''}
                      onChange={(e) =>
                        updateFeatureCards(
                          featureCards.map((c) =>
                            c.id === fc.id ? { ...c, description_en: e.target.value } : c
                          )
                        )
                      }
                      placeholder="Description (EN)"
                      className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: PRODUCTS */}
      {tab === 'products' && (
        <div className="bg-white rounded-2xl p-5 border border-slate-200 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[220px] max-w-md">
              <Search className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <input
                value={productQuery}
                onChange={(e) => setProductQuery(e.target.value)}
                placeholder="ابحث باسم المنتج أو رمز SKU..."
                className="w-full rounded-xl border border-slate-300 bg-slate-50 pr-9 pl-3 py-2 text-xs focus:border-emerald-700 focus:bg-white focus:outline-none"
              />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setEditingProduct(null)}
                className="px-4 py-2 rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>إضافة منتج جديد</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {filteredProducts.map((p, idx) => {
              const catName =
                storeData.categories.find((c) => c.id === p.category_id)?.name || '⚠️ قسم غير مربوط';
              const eff = resolveEffectiveProductPricing(p);
              const prodShareLink = buildStoreProductShareUrl(p.id);
              const copiedThisLink = copiedKey === `prodLink_${p.id}`;
              return (
                <div
                  key={p.id}
                  className="p-3.5 rounded-2xl border border-slate-200 bg-slate-50/50 flex items-center gap-3.5 justify-between"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-16 h-16 rounded-xl overflow-hidden border border-slate-200 shrink-0 bg-white">
                      <StoreImage
                        src={p.image_url}
                        alt={p.name}
                        aspectClass="w-full h-full"
                        fitMode="contain"
                      />
                    </div>
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-1.5">
                        <span className="px-1.5 py-0.5 rounded bg-slate-200 text-slate-800 text-[10px] font-mono font-extrabold">
                          #{p.sort_order ?? idx + 1}
                        </span>
                        <span className="text-xs font-extrabold text-slate-900 truncate">
                          {p.name}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-2">
                        <span>{catName}</span>
                        <span className="font-mono">{p.sku}</span>
                        <span className="font-bold text-emerald-800 tabular-nums">
                          {eff.effectiveBasePrice} {currency}
                        </span>
                        {p.cost_price !== null && p.cost_price !== undefined && (
                          <span className="text-slate-500 tabular-nums">
                            التكلفة: {p.cost_price} {currency}
                          </span>
                        )}
                        {eff.isPromoActive && (
                          <span className="px-1.5 py-0.5 rounded bg-rose-100 text-rose-800 font-bold text-[10px]">
                            عرض مؤقت (-{eff.discountPercent}%)
                          </span>
                        )}
                        <span className={`font-bold tabular-nums ${p.stock <= 5 ? 'text-rose-700' : 'text-slate-600'}`}>
                          المخزون: {p.stock}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 pt-0.5">
                        {p.show_on_home && (
                          <span className="inline-block px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-900 text-[10px] font-bold">
                            معروض في الصفحة العامة
                          </span>
                        )}
                        {!p.is_active && (
                          <span className="inline-block text-[10px] font-bold text-rose-700">مخفي عن الزوار</span>
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1 shrink-0">
                    {!productQuery.trim() && (
                      <>
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => handleMoveProductOrder(p.id, -1)}
                          className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 disabled:opacity-30 cursor-pointer"
                          title="رفع الترتيب"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === filteredProducts.length - 1}
                          onClick={() => handleMoveProductOrder(p.id, 1)}
                          className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 disabled:opacity-30 cursor-pointer"
                          title="خفض الترتيب"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => copyTextWithFeedback(`prodLink_${p.id}`, prodShareLink)}
                      className={`p-1.5 rounded-lg border cursor-pointer ${
                        copiedThisLink
                          ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                      title="نسخ رابط المنتج المباشر"
                    >
                      {copiedThisLink ? (
                        <Check className="w-3.5 h-3.5" />
                      ) : (
                        <Share2 className="w-3.5 h-3.5" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        const nextStore: StorePublicData = {
                          ...storeData,
                          products: storeData.products.map((it) =>
                            it.id === p.id ? { ...it, show_on_home: !it.show_on_home } : it
                          ),
                        };
                        onUpdateStoreData(nextStore);
                        await handleSaveStore(nextStore);
                      }}
                      className={`px-2 py-1.5 rounded-lg border text-[10px] font-bold cursor-pointer ${
                        p.show_on_home
                          ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                          : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                      }`}
                      title="عرض أو إخفاء في الصفحة العامة"
                    >
                      {p.show_on_home ? 'ظاهر بالرئيسية' : 'إظهار بالرئيسية'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingProduct(p)}
                      className="p-2 rounded-lg border border-slate-200 bg-white text-indigo-700 hover:bg-indigo-50 cursor-pointer"
                      title="تعديل"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    {confirmDeleteProdId === p.id ? (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleDeleteProduct(p.id)}
                          className="px-2 py-1 rounded-lg bg-rose-600 text-white text-[10px] font-bold cursor-pointer"
                        >
                          تأكيد
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteProdId(null)}
                          className="px-2 py-1 rounded-lg bg-slate-200 text-slate-700 text-[10px] font-bold cursor-pointer"
                        >
                          إلغاء
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteProdId(p.id)}
                        className="p-2 rounded-lg border border-slate-200 bg-white text-rose-700 hover:bg-rose-50 cursor-pointer"
                        title="حذف"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 3: UNIFIED PROGRAM MANAGEMENT & MARKETING */}
      {tab === 'programMarketing' && (
        <div className="space-y-5">
          {/* Unified Headings & Filter Tabs Controller */}
          <div className="bg-white rounded-2xl p-5 border border-slate-200 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
              <div>
                <h4 className="text-sm font-extrabold text-slate-900">
                  عناوين قسم البرامج وأزرار التصنيف (المتجر + الصفحة العامة)
                </h4>
                <p className="text-xs text-slate-600 mt-0.5">
                  تحكم في العناوين الرئيسية والنصوص وأزرار التصفية مع زر ترجمة فورية وتعديل يدوي كامل.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={translatingProgKey !== null}
                  onClick={handleTranslateAllHeadingsAndTabs}
                  className="px-3.5 py-2 rounded-xl border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-900 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {translatingProgKey === 'all_headings_tabs' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5" />
                  )}
                  <span>ترجمة العناوين والأزرار (EN + TH)</span>
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleSaveProgramsSectionAndFilters()}
                  className="px-4 py-2 rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>حفظ العناوين والأقسام</span>
                </button>
              </div>
            </div>

            {/* Section Titles Editor */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {(['programs_kicker', 'programs_heading', 'programs_subheading'] as const).map((uKey) => {
                const labelMap: Record<typeof uKey, string> = {
                  programs_kicker: 'العنوان التمهيدي الصغير (Kicker)',
                  programs_heading: 'العنوان الرئيسي لقسم البرامج',
                  programs_subheading: 'النص الوصفي تحت العنوان',
                };
                const entry = portalData.settings.uiTexts?.[uKey] ||
                  DEFAULT_PORTAL_UI_TEXTS[uKey] || { ar: '', en: '', th: '' };
                const isTr = translatingProgKey === `heading_${uKey}`;
                return (
                  <div key={uKey} className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-extrabold text-slate-800">{labelMap[uKey]}</span>
                      <button
                        type="button"
                        disabled={isTr || !entry.ar?.trim()}
                        onClick={() => handleTranslateHeadingKey(uKey)}
                        className="px-2 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 text-[10px] font-extrabold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40 shrink-0"
                        title="ترجمة النص العربي إلى الإنجليزية والتايلندية"
                      >
                        {isTr ? <Loader2 className="w-3 h-3 animate-spin" /> : <Languages className="w-3 h-3" />}
                        <span>ترجمة</span>
                      </button>
                    </div>
                    <input
                      value={entry.ar}
                      onChange={(e) => updateProgramUiHeading(uKey, 'ar', e.target.value)}
                      placeholder="النص العربي"
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-bold"
                    />
                    <div className="grid grid-cols-2 gap-1.5">
                      <input
                        dir="ltr"
                        value={entry.en}
                        onChange={(e) => updateProgramUiHeading(uKey, 'en', e.target.value)}
                        placeholder="English"
                        className="w-full px-2 py-1 rounded-lg border border-slate-200 bg-white text-[11px]"
                      />
                      <input
                        value={entry.th}
                        onChange={(e) => updateProgramUiHeading(uKey, 'th', e.target.value)}
                        placeholder="ภาษาไทย"
                        className="w-full px-2 py-1 rounded-lg border border-slate-200 bg-white text-[11px]"
                      />
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Filter Tabs Manager */}
            <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 space-y-3">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <span className="text-xs font-extrabold text-slate-900">
                  أزرار تصفية البرامج الظاهرة للزائر
                </span>
                <span className="text-[11px] text-slate-500">
                  يمكنك إخفاء أو حذف أو إضافة أي زر وترجمته بضغطة زر مع إمكانية التعديل اليدوي
                </span>
              </div>

              <div className="space-y-2">
                {filterTabsList.map((ft, fIdx) => {
                  const isFtTr = translatingProgKey === `ftab_${ft.id}`;
                  return (
                    <div
                      key={ft.id}
                      className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white p-2.5"
                    >
                      <label className="inline-flex items-center gap-1.5 text-xs font-bold cursor-pointer shrink-0">
                        <input
                          type="checkbox"
                          checked={ft.enabled !== false}
                          onChange={(e) =>
                            updateProgramFilterTabs(
                              filterTabsList.map((x) =>
                                x.id === ft.id ? { ...x, enabled: e.target.checked } : x
                              )
                            )
                          }
                        />
                        <span className="text-[11px] text-slate-500">ظاهر</span>
                      </label>
                      <input
                        value={ft.label}
                        onChange={(e) =>
                          updateProgramFilterTabs(
                            filterTabsList.map((x) =>
                              x.id === ft.id ? { ...x, label: e.target.value } : x
                            )
                          )
                        }
                        placeholder="عربي"
                        className="px-2.5 py-1 rounded-lg border border-slate-300 text-xs font-bold w-32"
                      />
                      <button
                        type="button"
                        disabled={isFtTr || !ft.label?.trim()}
                        onClick={() => handleTranslateFilterTab(ft.id, ft.label)}
                        className="px-2 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 text-[10px] font-extrabold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
                        title="ترجمة اسم الزر للإنجليزية والتايلندية"
                      >
                        {isFtTr ? <Loader2 className="w-3 h-3 animate-spin" /> : <Languages className="w-3 h-3" />}
                        <span>ترجمة</span>
                      </button>
                      <input
                        dir="ltr"
                        value={ft.labelEn || ''}
                        onChange={(e) =>
                          updateProgramFilterTabs(
                            filterTabsList.map((x) =>
                              x.id === ft.id ? { ...x, labelEn: e.target.value } : x
                            )
                          )
                        }
                        placeholder="English"
                        className="px-2 py-1 rounded-lg border border-slate-200 text-[11px] w-28"
                      />
                      <input
                        value={ft.labelTh || ''}
                        onChange={(e) =>
                          updateProgramFilterTabs(
                            filterTabsList.map((x) =>
                              x.id === ft.id ? { ...x, labelTh: e.target.value } : x
                            )
                          )
                        }
                        placeholder="ภาษาไทย"
                        className="px-2 py-1 rounded-lg border border-slate-200 text-[11px] w-28"
                      />
                      <select
                        disabled={ft.id === 'all'}
                        value={ft.rule}
                        onChange={(e) =>
                          updateProgramFilterTabs(
                            filterTabsList.map((x) =>
                              x.id === ft.id
                                ? { ...x, rule: e.target.value as PortalProgramFilterRule }
                                : x
                            )
                          )
                        }
                        className="px-2 py-1 rounded-lg border border-slate-200 bg-slate-50 text-[11px] font-bold"
                      >
                        {ft.id === 'all' && <option value="all">الكل (تلقائي)</option>}
                        <option value="online_live">تلقائي: عن بُعد مباشر</option>
                        <option value="in_person">تلقائي: حضوري</option>
                        <option value="recorded">تلقائي: مسجل</option>
                        <option value="free">تلقائي: مجاني</option>
                        <option value="offers">تلقائي: عروض (سعر مخفّض)</option>
                        <option value="custom">مخصص (ربط يدوي من داخل البرنامج)</option>
                      </select>
                      <div className="flex items-center gap-1 mr-auto">
                        <button
                          type="button"
                          disabled={fIdx === 0}
                          onClick={() => {
                            const copy = [...filterTabsList];
                            [copy[fIdx - 1], copy[fIdx]] = [copy[fIdx], copy[fIdx - 1]];
                            updateProgramFilterTabs(copy);
                          }}
                          className="p-1 rounded border border-slate-200 disabled:opacity-30 cursor-pointer"
                          title="تقديم"
                        >
                          <ArrowUp className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          disabled={fIdx === filterTabsList.length - 1}
                          onClick={() => {
                            const copy = [...filterTabsList];
                            [copy[fIdx + 1], copy[fIdx]] = [copy[fIdx], copy[fIdx + 1]];
                            updateProgramFilterTabs(copy);
                          }}
                          className="p-1 rounded border border-slate-200 disabled:opacity-30 cursor-pointer"
                          title="تأخير"
                        >
                          <ArrowDown className="w-3 h-3" />
                        </button>
                        {ft.id !== 'all' && (
                          <button
                            type="button"
                            onClick={() =>
                              updateProgramFilterTabs(filterTabsList.filter((x) => x.id !== ft.id))
                            }
                            className="p-1 rounded border border-slate-200 text-rose-700 hover:bg-rose-50 cursor-pointer"
                            title="حذف الزر"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Add new Filter Tab row */}
              <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-200">
                <input
                  value={newFilterTabLabel}
                  onChange={(e) => setNewFilterTabLabel(e.target.value)}
                  placeholder="اسم زر جديد (مثلاً: دبلومات / إجازة)"
                  className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-bold w-44"
                />
                <button
                  type="button"
                  disabled={translatingProgKey === 'ftab_new' || !newFilterTabLabel.trim()}
                  onClick={handleTranslateNewFilterTab}
                  className="px-2.5 py-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
                >
                  {translatingProgKey === 'ftab_new' ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <Languages className="w-3 h-3" />
                  )}
                  <span>ترجمة</span>
                </button>
                <input
                  dir="ltr"
                  value={newFilterTabLabelEn}
                  onChange={(e) => setNewFilterTabLabelEn(e.target.value)}
                  placeholder="EN (optional)"
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs w-28"
                />
                <input
                  value={newFilterTabLabelTh}
                  onChange={(e) => setNewFilterTabLabelTh(e.target.value)}
                  placeholder="TH (optional)"
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs w-28"
                />
                <select
                  value={newFilterTabRule}
                  onChange={(e) => setNewFilterTabRule(e.target.value as PortalProgramFilterRule)}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-bold"
                >
                  <option value="custom">مخصص (تحدده لكل برنامج)</option>
                  <option value="free">تلقائي: مجاني</option>
                  <option value="offers">تلقائي: عروض</option>
                  <option value="online_live">تلقائي: عن بُعد مباشر</option>
                  <option value="in_person">تلقائي: حضوري</option>
                  <option value="recorded">تلقائي: مسجل</option>
                </select>
                <button
                  type="button"
                  onClick={() => {
                    const cleanLabel = newFilterTabLabel.trim();
                    if (!cleanLabel) return;
                    const newTab: PortalProgramFilterTab = {
                      id: `ftab_${Date.now().toString().slice(-5)}`,
                      label: cleanLabel,
                      labelEn: newFilterTabLabelEn.trim() || undefined,
                      labelTh: newFilterTabLabelTh.trim() || undefined,
                      rule: newFilterTabRule,
                      enabled: true,
                      sortOrder: filterTabsList.length + 1,
                    };
                    updateProgramFilterTabs([...filterTabsList, newTab]);
                    setNewFilterTabLabel('');
                    setNewFilterTabLabelEn('');
                    setNewFilterTabLabelTh('');
                  }}
                  className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-emerald-800 text-white text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>إضافة قسم تصفية</span>
                </button>
              </div>
            </div>
          </div>

          <div className="bg-white rounded-2xl p-5 border border-slate-200 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
              <div>
                <h4 className="text-sm font-extrabold text-slate-900">
                  إدارة البرامج التدريبية الموحّدة (المتجر + الصفحة العامة)
                </h4>
                <p className="text-xs text-slate-600 mt-0.5">
                  مكان واحد لإضافة وتعديل جميع البرامج التدريبية؛ مع لون البطاقة ونص الشارة وربط الفصل وحساب المقاعد تلقائياً.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setIsAddingNewProg(true);
                  setSyllabusDraft('');
                  setSyllabusEnDraft('');
                  setSyllabusThDraft('');
                  setPriceInputDraft('0');
                  setComparePriceDraft('');
                  setSeatsTotalDraft('30');
                  setEditingProgOrigSeatsTotal(30);
                  setEditingProgCard({
                    id: `prog_card_${Date.now().toString().slice(-5)}`,
                    section: 'programs',
                    title: '',
                    subtitle: '',
                    description: '',
                    badgeText: 'برنامج تدريبي',
                    slug: `program-${portalPrograms.length + 1}`,
                    enabled: true,
                    sortOrder: portalPrograms.length + 1,
                    showOnHome: true,
                    showInStore: true,
                    cardColorTheme: 'white',
                    price: 0,
                    compareAtPrice: null,
                    format: 'online_live',
                    duration: '4 أسابيع',
                    durationValue: '4',
                    durationUnit: 'weeks',
                    startDate: 'تسجيل مفتوح',
                    instructor: '',
                    seatsTotal: 30,
                    seatsLeft: 30,
                    showSeats: true,
                    enrollmentMode: 'open',
                    postStartAction: 'announcement_ended',
                    announcementMessage: '',
                    filterTabIds: [],
                    syllabus: [],
                    recommendedProductIds: [],
                    actionType: 'open_program_request',
                  });
                }}
                className="px-4 py-2 rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>إضافة برنامج جديد</span>
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {portalPrograms.map((prog, idx) => {
                const showInStore = prog.showInStore !== false;
                const showOnHome = prog.showOnHome !== false;
                const priceVal = Number(prog.price) || 0;
                const linkedProgName = programs.find((p) => p.id === prog.targetProgramId)?.name;
                const linkedClsName =
                  courseClassrooms.find((c) => c.id === prog.targetClassroomId)?.name ||
                  prog.targetClassroomName;
                const activeCount = prog.targetProgramId
                  ? countActiveStudentsInClassroom(prog.targetProgramId, prog.targetClassroomId)
                  : 0;
                const liveSeatsLeft =
                  prog.targetProgramId && prog.seatsTotal !== undefined
                    ? Math.max(0, Number(prog.seatsTotal) - activeCount)
                    : prog.seatsLeft;
                const enrollState = getProgramEnrollmentState({ ...prog, seatsLeft: liveSeatsLeft });
                const colorInfo = resolveProgramCardVisuals(prog.cardColorTheme, portalData.settings);
                return (
                  <div
                    key={prog.id}
                    style={colorInfo.cardStyle}
                    className="p-4 rounded-2xl border space-y-3 transition-colors"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="space-y-1.5 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span
                            className="w-3.5 h-3.5 rounded-full border border-black/15 shrink-0"
                            style={{ backgroundColor: colorInfo.bgHex }}
                            title={colorInfo.label}
                          />
                          <span className="text-sm font-extrabold" style={{ color: colorInfo.titleColor }}>
                            {prog.title || 'برنامج بدون عنوان'}
                          </span>
                          {prog.badgeText && (
                            <span
                              style={colorInfo.badgeStyle}
                              className="px-2 py-0.5 rounded-md border text-[10px] font-extrabold"
                            >
                              {prog.badgeText}
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${
                              showOnHome ? 'bg-indigo-100 text-indigo-900' : 'bg-slate-200 text-slate-700'
                            }`}
                          >
                            {showOnHome ? 'بالصفحة العامة' : 'مخفي من الرئيسية'}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${
                              showInStore ? 'bg-emerald-100 text-emerald-900' : 'bg-slate-200 text-slate-700'
                            }`}
                          >
                            {showInStore ? 'بالمتجر' : 'مخفي من المتجر'}
                          </span>
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-white/85 text-slate-800 border border-slate-300/60">
                            {colorInfo.label}
                          </span>
                          {enrollState.isExpiredEnded ? (
                            <span className="px-2 py-0.5 rounded-md text-[10px] font-extrabold bg-rose-100 text-rose-900 border border-rose-300">
                              انتهى التسجيل (تجاوز تاريخ البدء)
                            </span>
                          ) : enrollState.isAnnouncement ? (
                            <span className="px-2 py-0.5 rounded-md text-[10px] font-extrabold bg-purple-100 text-purple-900 border border-purple-300">
                              إعلان فقط (بدون تسجيل)
                            </span>
                          ) : null}
                          {enrollState.isWaitlist && (
                            <span className="px-2 py-0.5 rounded-md text-[10px] font-extrabold bg-amber-200 text-amber-950 border border-amber-400">
                              {enrollState.isExpiredWaitlist ? 'انتظار (بعد تاريخ البدء)' : 'قائمة انتظار'}
                            </span>
                          )}
                          {prog.showSeats === false && (
                            <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-teal-100 text-teal-900 border border-teal-300">
                              مفتوح بلا حد
                            </span>
                          )}
                        </div>
                        <div className="text-xs flex flex-wrap items-center gap-2" style={{ color: colorInfo.metaColor }}>
                          <span className="font-extrabold tabular-nums" style={{ color: colorInfo.priceColor }}>
                            {priceVal > 0 ? `${priceVal} ${currency}` : 'مجاني'}
                          </span>
                          <span>·</span>
                          <span>{FORMAT_LABELS[prog.format || 'online_live']}</span>
                          <span>·</span>
                          <span>{formatProgramDurationByLang(prog, 'ar', 'مدة مرنة')}</span>
                          {prog.showSeats !== false && liveSeatsLeft !== undefined && (
                            <>
                              <span>·</span>
                              <span className="tabular-nums font-bold">
                                المتاح: {liveSeatsLeft} / {prog.seatsTotal ?? liveSeatsLeft}
                              </span>
                            </>
                          )}
                        </div>
                        {linkedProgName && (
                          <div
                            className="text-[11px] font-bold"
                            style={{ color: colorInfo.isDark ? '#fde68a' : '#3730a3' }}
                          >
                            مربوط بـ: {linkedProgName}
                            {linkedClsName ? ` — فصل: ${linkedClsName}` : ''}
                            {registrants.length > 0 ? ` (${activeCount} مشترك مفعّل)` : ''}
                          </div>
                        )}
                      </div>

                      <div className="flex flex-col items-end gap-1.5 shrink-0">
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => handleMoveProgramOrder(prog.id, -1)}
                            className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-800 disabled:opacity-30 cursor-pointer"
                            title="تقديم للأعلى"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === portalPrograms.length - 1}
                            onClick={() => handleMoveProgramOrder(prog.id, 1)}
                            className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-800 disabled:opacity-30 cursor-pointer"
                            title="تأخير للأسفل"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => copyTextWithFeedback(`prog_${prog.id}`, buildProgramShareUrl(prog))}
                            className="px-2 py-1.5 rounded-xl bg-white border border-slate-300 hover:border-sky-600 text-[11px] font-bold text-slate-800 inline-flex items-center gap-1 cursor-pointer"
                            title="نسخ الرابط المباشر للبرنامج"
                          >
                            {copiedKey === `prog_${prog.id}` ? (
                              <>
                                <Check className="w-3.5 h-3.5 text-emerald-700" />
                                <span className="text-emerald-800">تم النسخ</span>
                              </>
                            ) : (
                              <>
                                <Link2 className="w-3.5 h-3.5 text-sky-700" />
                                <span>رابط</span>
                              </>
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const initTotal = prog.seatsTotal ?? 30;
                              setIsAddingNewProg(false);
                              setSyllabusDraft((prog.syllabus || []).join('\n'));
                              setSyllabusEnDraft((prog.syllabusEn || []).join('\n'));
                              setSyllabusThDraft((prog.syllabusTh || []).join('\n'));
                              setPriceInputDraft(String(prog.price ?? 0));
                              setComparePriceDraft(prog.compareAtPrice ? String(prog.compareAtPrice) : '');
                              setSeatsTotalDraft(String(initTotal));
                              setEditingProgOrigSeatsTotal(initTotal);
                              setEditingProgCard({
                                ...prog,
                                slug: prog.slug || prog.id,
                                showOnHome: prog.showOnHome !== false,
                                showInStore: prog.showInStore !== false,
                                showSeats: prog.showSeats !== false,
                                enrollmentMode: prog.enrollmentMode || 'open',
                                postStartAction: prog.postStartAction || 'announcement_ended',
                                announcementMessage: prog.announcementMessage || '',
                                cardColorTheme: prog.cardColorTheme || 'white',
                                price: prog.price ?? 0,
                                format: prog.format || 'online_live',
                                durationUnit: prog.durationUnit || 'weeks',
                                durationValue: prog.durationValue || '',
                                seatsTotal: initTotal,
                                seatsLeft: prog.seatsLeft ?? initTotal,
                                filterTabIds: prog.filterTabIds || [],
                                recommendedProductIds: prog.recommendedProductIds || [],
                              });
                            }}
                            className="px-2.5 py-1.5 rounded-xl bg-white border border-slate-300 hover:border-emerald-700 text-xs font-bold text-slate-800 inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5 text-emerald-700" />
                            <span>تعديل</span>
                          </button>

                          {confirmDeleteProgId === prog.id ? (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => handleDeleteProgramCard(prog.id)}
                                className="px-2 py-1 rounded bg-rose-600 text-white text-[10px] font-bold cursor-pointer"
                              >
                                حذف
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteProgId(null)}
                                className="px-2 py-1 rounded bg-slate-200 text-slate-700 text-[10px] font-bold cursor-pointer"
                              >
                                إلغاء
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteProgId(prog.id)}
                              className="p-1.5 rounded-xl bg-white border border-slate-200 text-rose-700 hover:bg-rose-50 cursor-pointer"
                              title="حذف البرنامج"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Program Enrollment Requests (طلبات_البرامج) */}
          <div className="bg-white rounded-2xl p-5 border border-slate-200 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h4 className="text-sm font-extrabold text-slate-900">
                  طلبات الالتحاق بالبرامج (طلبات_البرامج)
                </h4>
                <p className="text-xs text-slate-600 mt-0.5">
                  عند الاعتماد يُنقل المشترك تلقائياً إلى البرنامج والفصل المحددين في ID registrants وتصله رسالة تيليغرام بالقبول.
                </p>
              </div>
              <button
                type="button"
                disabled={refreshingProgramReqs || loadingProgramRequests}
                onClick={async () => {
                  setRefreshingProgramReqs(true);
                  setBanner(null);
                  try {
                    const res = await onRefreshProgramRequests();
                    onRefreshRegistrants?.();
                    if (res && typeof res === 'object' && 'success' in res) {
                      if (res.needsScriptUpdate) {
                        setBanner({
                          success: false,
                          text: 'كود Google Apps Script يحتاج نشر نسخة جديدة (New Version) لقراءة ورقة طلبات_البرامج.',
                        });
                      } else if (res.success) {
                        setBanner({
                          success: true,
                          text: `تم تحديث طلبات البرامج من الشيت بنجاح (${res.count} طلب).`,
                        });
                      } else {
                        setBanner({
                          success: false,
                          text: 'تعذر تحديث طلبات البرامج من Google Sheets حالياً.',
                        });
                      }
                    } else {
                      setBanner({
                        success: true,
                        text: 'تم إرسال طلب تحديث قائمة البرامج والمشتركين من الشيت.',
                      });
                    }
                  } finally {
                    setRefreshingProgramReqs(false);
                  }
                }}
                className="px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 disabled:opacity-60 text-xs font-bold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${
                    refreshingProgramReqs || loadingProgramRequests ? 'animate-spin text-emerald-700' : ''
                  }`}
                />
                <span>
                  {refreshingProgramReqs || loadingProgramRequests ? 'جاري التحديث...' : 'تحديث الطلبات'}
                </span>
              </button>
            </div>

            {storeProgramRequests.length === 0 ? (
              <p className="text-xs text-slate-500 py-4 text-center">
                لا توجد طلبات التحاق برامج مسجلة بعد.
              </p>
            ) : (
              <div className="space-y-3">
                {storeProgramRequests.map((req) => {
                  const linkedCard = portalPrograms.find((p) => p.id === req.targetProgramCardId);
                  const chosenProg =
                    reqTargetProgMap[req.requestId] ??
                    req.targetProgramId ??
                    linkedCard?.targetProgramId ??
                    (programs[0]?.id || '');
                  const progClassrooms = courseClassrooms.filter((c) => c.programId === chosenProg);
                  const chosenCls =
                    reqTargetClsMap[req.requestId] ??
                    req.targetClassroomId ??
                    linkedCard?.targetClassroomId ??
                    (progClassrooms.find((c) => c.isDefault)?.id || progClassrooms[0]?.id || '');
                  return (
                    <div
                      key={req.requestId}
                      className="p-4 rounded-2xl border border-slate-200 bg-slate-50/70 space-y-3"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-extrabold text-slate-900">{req.studentName}</span>
                            <span className="font-mono text-xs px-2 py-0.5 rounded bg-white border border-slate-200 text-slate-700">
                              {req.registrationId === 'NEW' || !req.registrationId ? 'متقدم جديد' : `ID: ${req.registrationId}`}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded text-[11px] font-bold ${
                                req.status === 'approved'
                                  ? 'bg-emerald-100 text-emerald-900'
                                  : req.status === 'rejected'
                                  ? 'bg-rose-100 text-rose-900'
                                  : 'bg-amber-100 text-amber-900'
                              }`}
                            >
                              {req.statusLabel}
                            </span>
                            {(req.isWaitlist || (req.statusLabel || '').includes('انتظار')) && (
                              <span className="px-2 py-0.5 rounded text-[11px] font-extrabold bg-amber-200 text-amber-950 border border-amber-400">
                                قائمة انتظار
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-slate-600 flex flex-wrap gap-x-3 gap-y-1">
                            <span>البرنامج: <strong>{req.targetProgramTitle}</strong></span>
                            {req.phone && (
                              <span dir="ltr" className="font-mono text-emerald-900 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded">
                                📱 {req.phone}
                              </span>
                            )}
                            {req.telegramUsername && (
                              <span dir="ltr" className="font-mono text-sky-900 bg-sky-50 border border-sky-200 px-1.5 py-0.5 rounded">
                                @{req.telegramUsername.replace(/^@/, '')}
                              </span>
                            )}
                            {req.email && (
                              <span dir="ltr" className="font-mono text-slate-700 bg-white border border-slate-200 px-1.5 py-0.5 rounded">
                                ✉️ {req.email}
                              </span>
                            )}
                            {req.studentNote && (
                              <span className="text-slate-700">ملاحظة المشترك: {req.studentNote}</span>
                            )}
                          </div>
                          {(() => {
                            const regNorm = normalizeDigits(req.registrationId);
                            if (!regNorm || regNorm === 'NEW') {
                              return (
                                <div className="text-[11px] font-bold text-amber-700">
                                  لم يُنشأ رقم ID لهذا المتقدم بعد في ID registrants
                                </div>
                              );
                            }
                            const liveReg = registrants.find((r) => normalizeDigits(r.id) === regNorm);
                            if (!liveReg) {
                              return registrants.length > 0 ? (
                                <div className="text-[11px] font-bold text-rose-700">
                                  غير موجود حالياً في ورقة ID registrants
                                </div>
                              ) : null;
                            }
                            const liveProg = programs.find(
                              (p) =>
                                p.id === liveReg.programId ||
                                p.name.trim().toLowerCase() ===
                                  String(liveReg.programId || '').trim().toLowerCase()
                            );
                            const liveCls = courseClassrooms.find(
                              (c) =>
                                c.id === liveReg.classroomId ||
                                c.name.trim().toLowerCase() ===
                                  String(liveReg.classroomId || '').trim().toLowerCase()
                            );
                            return (
                              <div className="inline-flex flex-wrap items-center gap-1.5 px-2 py-0.5 rounded-lg bg-emerald-50 border border-emerald-200 text-[11px] font-bold text-emerald-900">
                                <CheckCircle2 className="w-3 h-3 text-emerald-700 shrink-0" />
                                <span>
                                  مسجّل حالياً في ID registrants:{' '}
                                  {liveProg?.name || liveReg.programId || 'البرنامج الافتراضي'} ·{' '}
                                  {liveCls?.name || liveReg.classroomId || 'الفصل الأساسي'}
                                </span>
                              </div>
                            );
                          })()}
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <select
                            value={chosenProg}
                            onChange={(e) => {
                              const nextPid = e.target.value;
                              setReqTargetProgMap((prev) => ({ ...prev, [req.requestId]: nextPid }));
                              const nextClsList = courseClassrooms.filter((c) => c.programId === nextPid);
                              setReqTargetClsMap((prev) => ({
                                ...prev,
                                [req.requestId]: nextClsList[0]?.id || '',
                              }));
                            }}
                            className="px-2.5 py-1.5 rounded-xl border border-slate-300 bg-white text-xs font-bold"
                          >
                            {programs.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.name}
                              </option>
                            ))}
                          </select>
                          {progClassrooms.length > 0 && (
                            <select
                              value={chosenCls}
                              onChange={(e) =>
                                setReqTargetClsMap((prev) => ({ ...prev, [req.requestId]: e.target.value }))
                              }
                              className="px-2.5 py-1.5 rounded-xl border border-slate-300 bg-white text-xs font-bold"
                            >
                              <option value="">-- اختر الفصل --</option>
                              {progClassrooms.map((c) => (
                                <option key={c.id} value={c.id}>
                                  {c.name}
                                </option>
                              ))}
                            </select>
                          )}
                          {req.status !== 'approved' && (
                            <button
                              type="button"
                              disabled={processingReqId === req.requestId}
                              onClick={() => handleApproveOrRejectStoreReq(req, 'approved')}
                              className="px-3 py-1.5 rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                            >
                              <Award className="w-3.5 h-3.5" />
                              <span>اعتماد وتفعيل ID</span>
                            </button>
                          )}
                          {req.status === 'pending' && (
                            <button
                              type="button"
                              disabled={processingReqId === req.requestId}
                              onClick={() => handleApproveOrRejectStoreReq(req, 'rejected')}
                              className="px-3 py-1.5 rounded-xl border border-rose-300 bg-white text-rose-700 text-xs font-bold cursor-pointer"
                            >
                              تأجيل
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={async () => {
                              await deleteProgramRequestInSheets(webhookUrl, req.requestId, req.rowIndex);
                              onRefreshProgramRequests();
                            }}
                            className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-400 hover:text-rose-700 cursor-pointer"
                            title="حذف الطلب (يتيح للمشترك إعادة التقديم)"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: ORDERS */}
      {tab === 'orders' && (
        <div className="bg-white rounded-2xl p-5 border border-slate-200 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <h4 className="text-sm font-extrabold text-slate-900">
                سجل طلبات المتجر (متجر_الطلبات)
              </h4>
              <span className="px-2 py-0.5 rounded-lg bg-slate-100 text-slate-700 text-[11px] font-bold tabular-nums">
                {filteredOrders.length}
              </span>
              <button
                type="button"
                onClick={() => setOrdersSectionCollapsed((v) => !v)}
                className="p-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-600 cursor-pointer"
                title={ordersSectionCollapsed ? 'إظهار قائمة الطلبات' : 'طيّ وإخفاء قائمة الطلبات'}
              >
                {ordersSectionCollapsed ? (
                  <ChevronDown className="w-4 h-4" />
                ) : (
                  <ChevronUp className="w-4 h-4" />
                )}
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {quickFocusOrdersOnly && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={handlePullStore}
                  className="px-3 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />
                  <span>تحديث الطلبات</span>
                </button>
              )}
              {(
                [
                  { id: 'visible', label: 'الظاهرة' },
                  { id: 'hidden', label: 'المخفية' },
                  { id: 'all', label: 'الكل' },
                ] as const
              ).map((vf) => (
                <button
                  key={vf.id}
                  type="button"
                  onClick={() => setOrderVisibilityFilter(vf.id)}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                    orderVisibilityFilter === vf.id
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {vf.label}
                </button>
              ))}
              {(['all', 'pending', 'confirmed', 'shipped', 'delivered', 'cancelled'] as const).map(
                (st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setOrderStatusFilter(st)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                      orderStatusFilter === st
                        ? 'bg-emerald-800 text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    {st === 'all' ? 'كل الحالات' : ORDER_STATUS_META[st].label}
                  </button>
                )
              )}
            </div>
          </div>

          {!ordersSectionCollapsed && (
            <>
              {filteredOrders.length === 0 ? (
                <p className="text-xs text-slate-500 py-8 text-center">
                  لا توجد طلبات في هذا التصنيف.
                </p>
              ) : (
                <div className="space-y-3">
                  {filteredOrders.map((o) => {
                    const chEntries = Object.entries(o.contact_channels || {}).filter(([, v]) =>
                      String(v || '').trim()
                    );
                    return (
                      <div
                        key={o.id}
                        className={`p-4 rounded-2xl border space-y-3 ${
                          o.is_hidden
                            ? 'border-slate-300 bg-slate-100/70 opacity-85'
                            : 'border-slate-200 bg-slate-50/60'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono font-extrabold text-sm text-slate-900">
                                {o.id}
                              </span>
                              <span className="text-sm font-bold text-slate-800">
                                {o.customer_name}
                              </span>
                              <span dir="ltr" className="text-xs font-mono text-slate-600">
                                {o.customer_phone}
                              </span>
                              <span className="text-[11px] font-bold text-slate-600">
                                ·{' '}
                                {o.subscriber_id
                                  ? `مشترك #${o.subscriber_id}`
                                  : 'مشتري عام'}
                                {o.order_source === 'pos'
                                  ? ` · كاشير POS (${o.cashier_name || 'موظف'})`
                                  : ''}
                              </span>
                            </div>
                            <div className="text-xs text-slate-500 mt-1 flex flex-wrap items-center gap-2">
                              <span>
                                {o.customer_city} — {o.customer_address}
                              </span>
                              {chEntries.length > 0
                                ? chEntries.map(([k, v]) => (
                                    <span
                                      key={k}
                                      className="px-1.5 py-0.5 rounded bg-white border border-slate-200 text-[11px] font-bold text-slate-700"
                                      dir="ltr"
                                    >
                                      {k.toUpperCase()}: {v}
                                    </span>
                                  ))
                                : o.telegram_username && (
                                    <span>· تيليغرام: {o.telegram_username}</span>
                                  )}
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setExportReceiptOrder(o)}
                              className="px-2.5 py-1.5 rounded-lg border border-emerald-200 bg-white hover:bg-emerald-50 text-emerald-900 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                              title="طباعة أو تصدير الفاتورة PDF / صورة"
                            >
                              <Printer className="w-3.5 h-3.5" />
                              <span>فاتورة PDF</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => {
                                if (editingDiscountOrderId === o.id) {
                                  setEditingDiscountOrderId(null);
                                } else {
                                  setEditingDiscountOrderId(o.id);
                                  setEditAdminDiscAmount(String(o.admin_discount || 0));
                                  setEditAdminDiscReason(o.admin_discount_reason || '');
                                }
                              }}
                              className={`px-2.5 py-1.5 rounded-lg border text-xs font-bold inline-flex items-center gap-1 cursor-pointer ${
                                editingDiscountOrderId === o.id
                                  ? 'border-amber-400 bg-amber-100 text-amber-950'
                                  : 'border-amber-200 bg-white hover:bg-amber-50 text-amber-900'
                              }`}
                              title="تخصيص أو تعديل خصم إداري للطلب"
                            >
                              <BadgePercent className="w-3.5 h-3.5" />
                              <span>خصم إداري</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => handleToggleOrderVisibility(o.id, !o.is_hidden)}
                              className={`p-1.5 rounded-lg border bg-white cursor-pointer ${
                                o.is_hidden
                                  ? 'border-emerald-300 text-emerald-700 hover:bg-emerald-50'
                                  : 'border-slate-200 text-slate-500 hover:bg-slate-100'
                              }`}
                              title={o.is_hidden ? 'إظهار الطلب' : 'إخفاء الطلب'}
                            >
                              {o.is_hidden ? (
                                <Eye className="w-3.5 h-3.5" />
                              ) : (
                                <EyeOff className="w-3.5 h-3.5" />
                              )}
                            </button>

                            <select
                              value={o.status}
                              onChange={(e) =>
                                handleUpdateOrderStatus(o.id, e.target.value as StoreOrderStatus)
                              }
                              className={`px-3 py-1.5 rounded-xl border text-xs font-bold ${
                                ORDER_STATUS_META[o.status]?.cls || 'bg-white border-slate-300'
                              }`}
                            >
                              <option value="pending">قيد المراجعة</option>
                              <option value="confirmed">تم التأكيد</option>
                              <option value="shipped">جاري التوصيل</option>
                              <option value="delivered">تم التسليم</option>
                              <option value="cancelled">ملغي</option>
                            </select>

                            {confirmDeleteOrdId === o.id ? (
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => handleDeleteOrder(o.id)}
                                  className="px-2 py-1 rounded bg-rose-600 text-white text-[10px] font-bold cursor-pointer"
                                >
                                  حذف
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteOrdId(null)}
                                  className="px-2 py-1 rounded bg-slate-200 text-slate-700 text-[10px] font-bold cursor-pointer"
                                >
                                  تراجع
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteOrdId(o.id)}
                                className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-400 hover:text-rose-700 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>

                        {editingDiscountOrderId === o.id && (
                          <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 flex flex-wrap items-end gap-2 text-xs">
                            <div className="w-36">
                              <label className="mb-1 block text-[11px] font-bold text-amber-950">
                                مبلغ الخصم ({currency})
                              </label>
                              <input
                                type="number"
                                min="0"
                                step="0.01"
                                dir="ltr"
                                value={editAdminDiscAmount}
                                onChange={(e) => setEditAdminDiscAmount(e.target.value)}
                                className="w-full px-2.5 py-1.5 rounded-lg border border-amber-300 bg-white text-xs tabular-nums"
                              />
                            </div>
                            <div className="flex-1 min-w-[200px]">
                              <label className="mb-1 block text-[11px] font-bold text-amber-950">
                                سبب الخصم الإداري (اختياري)
                              </label>
                              <input
                                value={editAdminDiscReason}
                                onChange={(e) => setEditAdminDiscReason(e.target.value)}
                                placeholder="مثال: خصم ترضية / شراء كمية / اتفاق خاص"
                                className="w-full px-2.5 py-1.5 rounded-lg border border-amber-300 bg-white text-xs"
                              />
                            </div>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={savingDiscount}
                                onClick={() => void handleSaveOrderAdminDiscount(o.id)}
                                className="px-3.5 py-1.5 rounded-lg bg-amber-700 hover:bg-amber-800 disabled:opacity-60 text-white font-extrabold cursor-pointer inline-flex items-center gap-1"
                              >
                                {savingDiscount ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <Check className="w-3.5 h-3.5" />
                                )}
                                <span>حفظ الخصم</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingDiscountOrderId(null)}
                                className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-700 font-bold cursor-pointer"
                              >
                                إلغاء
                              </button>
                            </div>
                          </div>
                        )}

                        <div className="space-y-1 text-xs">
                          {o.items.map((it, idx) => (
                            <div key={idx} className="flex justify-between gap-2 text-slate-700">
                              <div>
                                <span>
                                  {it.name} {it.variant ? `(${it.variant})` : ''} × {it.qty}
                                </span>
                                {it.custom_text && (
                                  <span className="block text-[11px] font-bold text-amber-800">
                                    النص المخصص: {it.custom_text}
                                  </span>
                                )}
                              </div>
                              <span className="font-bold tabular-nums shrink-0">
                                {it.line_total} {currency}
                              </span>
                            </div>
                          ))}
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-2.5 text-xs">
                          <span className="text-slate-600">
                            {o.payment_method === 'cash'
                              ? 'نقداً (كاش)'
                              : o.payment_method === 'bank_transfer'
                              ? 'تحويل بنكي'
                              : o.payment_method === 'cod'
                              ? 'الدفع عند الاستلام'
                              : 'تواصل مباشر مع الإدارة'}
                            {o.coupon_code ? ` · كوبون ${o.coupon_code} (-${o.discount_amount})` : ''}
                            {(o.subscriber_discount || 0) > 0
                              ? ` · خصم مشترك (-${o.subscriber_discount})`
                              : ''}
                            {(o.admin_discount || 0) > 0
                              ? ` · خصم إداري (-${o.admin_discount}${
                                  o.admin_discount_reason ? `: ${o.admin_discount_reason}` : ''
                                })`
                              : ''}
                            {` · التوصيل: ${o.delivery_fee} ${currency}`}
                            {o.payment_method === 'cash' &&
                            o.amount_paid !== undefined &&
                            o.amount_paid > 0
                              ? ` · المدفوع: ${o.amount_paid} / الباقي: ${o.change_given || 0}`
                              : ''}
                          </span>
                          <span className="text-sm font-extrabold text-emerald-900 tabular-nums">
                            الإجمالي: {o.total} {currency}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* TAB 5: CATEGORIES ONLY (Banners consolidated into Tab 1B) */}
      {tab === 'catalog' && (
        <div className="space-y-5">
          {/* Categories */}
          <div className="bg-white rounded-2xl p-5 border border-slate-200 space-y-4">
            <h4 className="text-sm font-extrabold text-slate-900">الأقسام (متجر_الأقسام)</h4>
            {orphanedProducts.length > 0 && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-bold text-amber-900 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>
                  يوجد {orphanedProducts.length} منتج(ات) مربوطة بأقسام محذوفة أو غير مطابقة — راجعها من تبويب المنتجات.
                </span>
              </div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <input
                value={catName}
                onChange={(e) => setCatName(e.target.value)}
                placeholder="اسم القسم الجديد..."
                className="sm:col-span-1 px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 text-xs"
              />
              <input
                dir="ltr"
                value={catImage}
                onChange={(e) => setCatImage(e.target.value)}
                placeholder="رابط صورة اختياري"
                className="sm:col-span-1 px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 text-xs"
              />
              <button
                type="button"
                onClick={async () => {
                  if (!catName.trim()) return;
                  const newCat: StoreCategory = {
                    id: `cat_${Date.now().toString().slice(-5)}`,
                    name: catName.trim(),
                    slug: `cat-${Date.now().toString().slice(-4)}`,
                    image_url: catImage.trim(),
                    sort_order: storeData.categories.length + 1,
                    is_active: true,
                  };
                  const nextStore = { ...storeData, categories: [...storeData.categories, newCat] };
                  onUpdateStoreData(nextStore);
                  setCatName('');
                  setCatImage('');
                  await handleSaveStore(nextStore);
                }}
                className="px-3 py-2 rounded-xl bg-emerald-800 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>إضافة قسم</span>
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {storeData.categories.map((cat) => {
                const countInCat = storeData.products.filter(
                  (p) => p.category_id === cat.id
                ).length;
                return (
                  <div
                    key={cat.id}
                    className="p-3 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-slate-900">{cat.name}</span>
                      <span className="px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-900 text-[10px] font-bold tabular-nums">
                        {countInCat} منتج
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        const nextStore = {
                          ...storeData,
                          categories: storeData.categories.filter((c) => c.id !== cat.id),
                        };
                        onUpdateStoreData(nextStore);
                        await handleSaveStore(nextStore);
                      }}
                      className="p-1 rounded text-rose-700 hover:bg-rose-50 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* TAB 6: COUPONS, SUBSCRIBER DISCOUNT & DELIVERY ZONES */}
      {tab === 'marketing' && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Coupons */}
            <div className="bg-white rounded-2xl p-5 border border-slate-200 space-y-4">
              <h4 className="text-sm font-extrabold text-slate-900">كوبونات الخصم (متجر_الكوبونات)</h4>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                <input
                  value={coupCode}
                  onChange={(e) => setCoupCode(e.target.value.toUpperCase())}
                  placeholder="كود الخصم (FASEEH10)"
                  className="px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 text-xs uppercase font-mono"
                />
                <select
                  value={coupType}
                  onChange={(e) => setCoupType(e.target.value as 'percent' | 'fixed')}
                  className="px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 text-xs"
                >
                  <option value="percent">نسبة مئوية %</option>
                  <option value="fixed">مبلغ ثابت ({currency})</option>
                </select>
                <input
                  type="number"
                  value={coupVal}
                  onChange={(e) => setCoupVal(e.target.value)}
                  placeholder="قيمة الخصم"
                  className="px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 text-xs tabular-nums"
                />
                <input
                  type="number"
                  value={coupMaxUses}
                  onChange={(e) => setCoupMaxUses(e.target.value)}
                  placeholder="عدد الاستخدام (0=بلا حد)"
                  className="px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 text-xs tabular-nums"
                />
                <input
                  type="date"
                  dir="ltr"
                  value={coupExpires}
                  onChange={(e) => setCoupExpires(e.target.value)}
                  title="تاريخ انتهاء العرض"
                  className="px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 text-xs"
                />
                <div className="flex flex-wrap items-center gap-3 px-2">
                  <label className="inline-flex items-center gap-1.5 text-[11px] font-bold text-slate-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={coupUseMinOrder}
                      onChange={(e) => setCoupUseMinOrder(e.target.checked)}
                      className="h-3.5 w-3.5 rounded accent-emerald-700"
                    />
                    <span>شرط حد أدنى</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5 text-[11px] font-bold text-teal-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={coupFreeShipping}
                      onChange={(e) => setCoupFreeShipping(e.target.checked)}
                      className="h-3.5 w-3.5 rounded accent-teal-700"
                    />
                    <span>توصيل مجاني</span>
                  </label>
                </div>

                {coupUseMinOrder && (
                  <div className="col-span-2 sm:col-span-3 grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input
                      type="number"
                      min="0"
                      value={coupMin}
                      onChange={(e) => setCoupMin(e.target.value)}
                      placeholder={`السعر الأدنى للطلب (${currency})`}
                      className="px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 text-xs tabular-nums"
                    />
                    {coupProductIds.length > 0 && (
                      <select
                        value={coupMinScope}
                        onChange={(e) =>
                          setCoupMinScope(
                            e.target.value as 'eligible_items' | 'order_subtotal'
                          )
                        }
                        className="px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 text-xs font-bold"
                      >
                        <option value="eligible_items">الحد الأدنى على المنتجات المحددة فقط</option>
                        <option value="order_subtotal">الحد الأدنى على إجمالي السلة</option>
                      </select>
                    )}
                  </div>
                )}

                {/* Product-specific Coupon selector */}
                <div className="col-span-2 sm:col-span-3 rounded-xl border border-slate-200 bg-slate-50 p-2.5 space-y-2">
                  <div className="flex items-center justify-between gap-2 text-[11px] font-bold text-slate-700">
                    <span>
                      تخصيص لمنتجات محددة (
                      {coupProductIds.length === 0
                        ? 'كل المنتجات'
                        : `${coupProductIds.length} منتج محدد`}
                      )
                    </span>
                    {coupProductIds.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setCoupProductIds([])}
                        className="text-emerald-800 underline cursor-pointer"
                      >
                        تطبيق على الكل
                      </button>
                    )}
                  </div>
                  <div className="max-h-28 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                    {storeData.products.map((prod) => {
                      const checked = coupProductIds.includes(prod.id);
                      return (
                        <label
                          key={prod.id}
                          className={`flex items-center gap-1.5 px-2 py-1 rounded-lg border text-[11px] cursor-pointer ${
                            checked
                              ? 'bg-emerald-50 border-emerald-300 text-emerald-950 font-bold'
                              : 'bg-white border-slate-200 text-slate-700'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              setCoupProductIds((prev) =>
                                prev.includes(prod.id)
                                  ? prev.filter((id) => id !== prod.id)
                                  : [...prev, prod.id]
                              )
                            }
                            className="h-3.5 w-3.5 rounded accent-emerald-700 shrink-0"
                          />
                          <span className="truncate">{prod.name}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={async () => {
                    if (!coupCode.trim()) return;
                    const newCoup: StoreCoupon = {
                      id: `coup_${Date.now().toString().slice(-5)}`,
                      code: coupCode.trim().toUpperCase(),
                      discount_type: coupType,
                      discount_value: Math.max(0, Number(coupVal) || 0),
                      min_order: coupUseMinOrder ? Math.max(0, Number(coupMin) || 0) : 0,
                      min_order_scope: coupMinScope,
                      product_ids: [...coupProductIds],
                      free_shipping: coupFreeShipping,
                      max_uses: Math.max(0, Number(coupMaxUses) || 0),
                      used_count: 0,
                      expires_at: coupExpires,
                      is_active: true,
                    };
                    const nextStore = { ...storeData, coupons: [newCoup, ...storeData.coupons] };
                    onUpdateStoreData(nextStore);
                    setCoupCode('');
                    setCoupProductIds([]);
                    setCoupFreeShipping(false);
                    await handleSaveStore(nextStore);
                  }}
                  className="col-span-2 sm:col-span-3 px-3 py-2 rounded-xl bg-emerald-800 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>إضافة كوبون خصم</span>
                </button>
              </div>
              <div className="space-y-2">
                {storeData.coupons.map((c) => {
                  const targetCount = Array.isArray(c.product_ids) ? c.product_ids.length : 0;
                  const targetNames = targetCount
                    ? c.product_ids!
                        .map((pid) => storeData.products.find((p) => p.id === pid)?.name)
                        .filter(Boolean)
                        .join('، ')
                    : '';

                  if (editingCouponId === c.id) {
                    return (
                      <div
                        key={c.id}
                        className="p-3 rounded-xl border border-emerald-400 bg-emerald-50/40 space-y-2.5 text-xs"
                      >
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                          <input
                            value={editCoupCode}
                            onChange={(e) => setEditCoupCode(e.target.value.toUpperCase())}
                            placeholder="الكود"
                            className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white font-mono uppercase text-xs"
                          />
                          <select
                            value={editCoupType}
                            onChange={(e) => setEditCoupType(e.target.value as 'percent' | 'fixed')}
                            className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
                          >
                            <option value="percent">نسبة %</option>
                            <option value="fixed">ثابت ({currency})</option>
                          </select>
                          <input
                            type="number"
                            value={editCoupVal}
                            onChange={(e) => setEditCoupVal(e.target.value)}
                            placeholder="القيمة"
                            className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs tabular-nums"
                          />
                          <input
                            type="number"
                            value={editCoupMaxUses}
                            onChange={(e) => setEditCoupMaxUses(e.target.value)}
                            placeholder="عدد الاستخدام"
                            className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs tabular-nums"
                          />
                          <input
                            type="date"
                            dir="ltr"
                            value={editCoupExpires}
                            onChange={(e) => setEditCoupExpires(e.target.value)}
                            className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
                          />
                          <div className="flex flex-wrap items-center gap-3 px-1">
                            <label className="inline-flex items-center gap-1.5 text-[11px] font-bold text-slate-800 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={editCoupUseMinOrder}
                                onChange={(e) => setEditCoupUseMinOrder(e.target.checked)}
                                className="h-3.5 w-3.5 rounded accent-emerald-700"
                              />
                              <span>شرط حد أدنى</span>
                            </label>
                            <label className="inline-flex items-center gap-1.5 text-[11px] font-bold text-teal-800 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={editCoupFreeShipping}
                                onChange={(e) => setEditCoupFreeShipping(e.target.checked)}
                                className="h-3.5 w-3.5 rounded accent-teal-700"
                              />
                              <span>توصيل مجاني</span>
                            </label>
                          </div>
                        </div>
                        {editCoupUseMinOrder && (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <input
                              type="number"
                              min="0"
                              value={editCoupMin}
                              onChange={(e) => setEditCoupMin(e.target.value)}
                              placeholder={`الحد الأدنى (${currency})`}
                              className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs tabular-nums"
                            />
                            {editCoupProductIds.length > 0 && (
                              <select
                                value={editCoupMinScope}
                                onChange={(e) =>
                                  setEditCoupMinScope(
                                    e.target.value as 'eligible_items' | 'order_subtotal'
                                  )
                                }
                                className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
                              >
                                <option value="eligible_items">على المنتجات المحددة فقط</option>
                                <option value="order_subtotal">على إجمالي السلة</option>
                              </select>
                            )}
                          </div>
                        )}
                        <div className="rounded-lg border border-slate-200 bg-white p-2 space-y-1.5">
                          <div className="flex items-center justify-between text-[11px] font-bold text-slate-700">
                            <span>
                              المنتجات المشمولة ({editCoupProductIds.length === 0 ? 'كل المنتجات' : editCoupProductIds.length})
                            </span>
                            {editCoupProductIds.length > 0 && (
                              <button
                                type="button"
                                onClick={() => setEditCoupProductIds([])}
                                className="text-emerald-800 underline cursor-pointer"
                              >
                                الكل
                              </button>
                            )}
                          </div>
                          <div className="max-h-24 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-1">
                            {storeData.products.map((prod) => {
                              const checked = editCoupProductIds.includes(prod.id);
                              return (
                                <label
                                  key={prod.id}
                                  className="flex items-center gap-1.5 text-[11px] cursor-pointer"
                                >
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={() =>
                                      setEditCoupProductIds((prev) =>
                                        prev.includes(prod.id)
                                          ? prev.filter((id) => id !== prod.id)
                                          : [...prev, prod.id]
                                      )
                                    }
                                    className="h-3.5 w-3.5 rounded accent-emerald-700 shrink-0"
                                  />
                                  <span className="truncate">{prod.name}</span>
                                </label>
                              );
                            })}
                          </div>
                        </div>
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={async () => {
                              if (!editCoupCode.trim()) return;
                              const nextStore = {
                                ...storeData,
                                coupons: storeData.coupons.map((x) =>
                                  x.id === c.id
                                    ? {
                                        ...x,
                                        code: editCoupCode.trim().toUpperCase(),
                                        discount_type: editCoupType,
                                        discount_value: Math.max(0, Number(editCoupVal) || 0),
                                        min_order: editCoupUseMinOrder
                                          ? Math.max(0, Number(editCoupMin) || 0)
                                          : 0,
                                        min_order_scope: editCoupMinScope,
                                        product_ids: [...editCoupProductIds],
                                        free_shipping: editCoupFreeShipping,
                                        max_uses: Math.max(0, Number(editCoupMaxUses) || 0),
                                        expires_at: editCoupExpires,
                                      }
                                    : x
                                ),
                              };
                              onUpdateStoreData(nextStore);
                              setEditingCouponId(null);
                              await handleSaveStore(nextStore);
                            }}
                            className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-bold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>حفظ</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingCouponId(null)}
                            className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-600 cursor-pointer"
                          >
                            إلغاء
                          </button>
                        </div>
                      </div>
                    );
                  }

                  return (
                    <div
                      key={c.id}
                      className="p-3 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-between text-xs gap-2"
                    >
                      <div className="min-w-0">
                        <span className="font-mono font-extrabold text-slate-900">{c.code}</span>{' '}
                        <span className="text-emerald-800 font-bold">
                          (
                          {c.discount_type === 'percent'
                            ? `${c.discount_value}%`
                            : `${c.discount_value} ${currency}`}
                          )
                        </span>
                        <div className="text-[11px] text-slate-500">
                          {c.min_order > 0 ? `حد أدنى: ${c.min_order}` : 'بدون حد أدنى'} · الاستخدام:{' '}
                          {c.used_count}/{c.max_uses || '∞'}
                          {c.expires_at ? ` · ينتهي: ${c.expires_at}` : ''}
                        </div>
                        <div className="text-[11px] text-teal-800 font-bold truncate flex flex-wrap items-center gap-1.5">
                          <span>
                            {targetCount > 0
                              ? `مخصص لـ ${targetCount} منتج: ${targetNames}`
                              : 'يشمل كل المنتجات'}
                          </span>
                          {c.free_shipping && (
                            <span className="px-1.5 py-0.5 rounded bg-teal-100 text-teal-900 text-[10px] font-extrabold">
                              + توصيل مجاني
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={async () => {
                            const nextStore = {
                              ...storeData,
                              coupons: storeData.coupons.map((x) =>
                                x.id === c.id ? { ...x, is_active: !x.is_active } : x
                              ),
                            };
                            onUpdateStoreData(nextStore);
                            await handleSaveStore(nextStore);
                          }}
                          className={`px-2 py-1 rounded text-[10px] font-bold cursor-pointer ${
                            c.is_active
                              ? 'bg-emerald-100 text-emerald-900'
                              : 'bg-slate-200 text-slate-600'
                          }`}
                        >
                          {c.is_active ? 'فعّال' : 'معطّل'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setCouponQrTarget(c)}
                          className="p-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 hover:bg-emerald-100 cursor-pointer"
                          title="عرض وطباعة باركود QR للكوبون"
                          aria-label={`QR ${c.code}`}
                        >
                          <QrCode className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingCouponId(c.id);
                            setEditCoupCode(c.code);
                            setEditCoupType(c.discount_type);
                            setEditCoupVal(String(c.discount_value));
                            setEditCoupUseMinOrder((c.min_order || 0) > 0);
                            setEditCoupMin(String(c.min_order || 0));
                            setEditCoupMinScope(c.min_order_scope || 'eligible_items');
                            setEditCoupProductIds(Array.isArray(c.product_ids) ? c.product_ids : []);
                            setEditCoupFreeShipping(Boolean(c.free_shipping));
                            setEditCoupMaxUses(String(c.max_uses || 0));
                            setEditCoupExpires(c.expires_at || '');
                          }}
                          className="p-1 rounded text-slate-700 hover:bg-slate-200/70 cursor-pointer"
                          title="تعديل الكوبون"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            const nextStore = {
                              ...storeData,
                              coupons: storeData.coupons.filter((x) => x.id !== c.id),
                            };
                            onUpdateStoreData(nextStore);
                            await handleSaveStore(nextStore);
                          }}
                          className="p-1 rounded text-rose-700 hover:bg-rose-50 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Dedicated Subscriber Discount Card */}
            <div className="bg-white rounded-2xl p-5 border border-emerald-200 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <BadgeCheck className="w-4 h-4 text-emerald-700" />
                  <h4 className="text-sm font-extrabold text-slate-900">
                    خصم المشتركين (بالرقم الشخصي ID)
                  </h4>
                </div>
                <label className="inline-flex items-center gap-2 text-xs font-extrabold text-emerald-900 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={subscriberDiscount.enabled}
                    onChange={(e) => updateSubscriberDiscount({ enabled: e.target.checked })}
                    className="h-4 w-4 rounded accent-emerald-700"
                  />
                  <span>{subscriberDiscount.enabled ? 'مفعّل' : 'معطّل'}</span>
                </label>
              </div>
              <p className="text-xs text-slate-500">
                يُطبق تلقائياً عند تحقق المشتري من رقم مشتركه الفعّال في أوراق التسجيل داخل سلة المشتريات.
              </p>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-slate-700">
                    نوع الخصم
                  </label>
                  <select
                    value={subscriberDiscount.discount_type}
                    onChange={(e) =>
                      updateSubscriberDiscount({
                        discount_type: e.target.value as 'percent' | 'fixed',
                      })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 text-xs font-bold"
                  >
                    <option value="percent">نسبة مئوية (%)</option>
                    <option value="fixed">مبلغ ثابت ({currency})</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-slate-700">
                    {subscriberDiscount.discount_type === 'percent'
                      ? 'قيمة النسبة (%)'
                      : `المبلغ (${currency})`}
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={subscriberDiscount.discount_value}
                    onChange={(e) =>
                      updateSubscriberDiscount({
                        discount_value: Math.max(0, Number(e.target.value) || 0),
                      })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 text-xs tabular-nums"
                  />
                </div>
                <div>
                  <label className="mb-1 flex items-center justify-between gap-1 text-[11px] font-bold text-slate-700">
                    <span>الحد الأدنى ({currency})</span>
                    <input
                      type="checkbox"
                      checked={subscriberDiscount.min_order > 0}
                      onChange={(e) =>
                        updateSubscriberDiscount({
                          min_order: e.target.checked
                            ? subscriberDiscount.min_order > 0
                              ? subscriberDiscount.min_order
                              : 300
                            : 0,
                        })
                      }
                      title="تفعيل أو إلغاء شرط الحد الأدنى للطلب"
                      className="h-3.5 w-3.5 rounded accent-emerald-700 cursor-pointer"
                    />
                  </label>
                  <input
                    type="number"
                    min="0"
                    placeholder="0 = بدون حد أدنى"
                    value={subscriberDiscount.min_order}
                    onChange={(e) =>
                      updateSubscriberDiscount({
                        min_order: Math.max(0, Number(e.target.value) || 0),
                      })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 text-xs tabular-nums"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-slate-700">
                    الحد الأقصى لاستخدام كل مشترك (0 = بلا حد)
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={subscriberDiscount.max_uses}
                    onChange={(e) =>
                      updateSubscriberDiscount({
                        max_uses: Math.max(0, Number(e.target.value) || 0),
                      })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 text-xs tabular-nums"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-slate-700">
                    تاريخ انتهاء العرض
                  </label>
                  <input
                    type="date"
                    dir="ltr"
                    value={subscriberDiscount.expires_at || ''}
                    onChange={(e) => updateSubscriberDiscount({ expires_at: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 text-xs"
                  />
                </div>
                <div className="flex flex-col justify-end">
                  <div className="px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-[11px] font-bold text-emerald-900 flex items-center justify-between gap-2">
                    <span>
                      طلبات المشتركين:{' '}
                      {
                        storeData.orders.filter(
                          (o) => o.status !== 'cancelled' && (Number(o.subscriber_discount) || 0) > 0
                        ).length
                      }
                    </span>
                    {subscriberDiscount.used_count > 0 && (
                      <button
                        type="button"
                        onClick={() => updateSubscriberDiscount({ used_count: 0 })}
                        className="underline text-rose-700 cursor-pointer shrink-0"
                      >
                        تصفير العداد
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <label className="inline-flex items-center gap-2 px-3 py-2 rounded-xl border border-teal-200 bg-teal-50/70 text-xs font-extrabold text-teal-900 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(subscriberDiscount.free_shipping)}
                  onChange={(e) => updateSubscriberDiscount({ free_shipping: e.target.checked })}
                  className="h-4 w-4 rounded accent-teal-700"
                />
                <span>توصيل مجاني للمشتركين عند استيفاء الشروط (بدلاً من رسوم الشحن)</span>
              </label>

              {(subscriberDiscount.product_ids?.length || 0) > 0 &&
                subscriberDiscount.min_order > 0 && (
                  <div>
                    <label className="mb-1 block text-[11px] font-bold text-slate-700">
                      نطاق شرط الحد الأدنى للطلب
                    </label>
                    <select
                      value={subscriberDiscount.min_order_scope || 'eligible_items'}
                      onChange={(e) =>
                        updateSubscriberDiscount({
                          min_order_scope: e.target.value as 'eligible_items' | 'order_subtotal',
                        })
                      }
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 text-xs font-bold"
                    >
                      <option value="eligible_items">الحد الأدنى على المنتجات المحددة فقط</option>
                      <option value="order_subtotal">الحد الأدنى على إجمالي السلة</option>
                    </select>
                  </div>
                )}

              {/* Product-specific Subscriber Discount selector */}
              <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/40 p-3 space-y-2">
                <div className="flex items-center justify-between gap-2 text-[11px] font-extrabold text-emerald-950">
                  <span>
                    تخصيص خصم المشتركين لمنتجات محددة (
                    {(subscriberDiscount.product_ids?.length || 0) === 0
                      ? 'كل المنتجات'
                      : `${subscriberDiscount.product_ids!.length} منتج محدد`}
                    )
                  </span>
                  {(subscriberDiscount.product_ids?.length || 0) > 0 && (
                    <button
                      type="button"
                      onClick={() => updateSubscriberDiscount({ product_ids: [] })}
                      className="text-emerald-800 underline cursor-pointer"
                    >
                      تطبيق على الكل
                    </button>
                  )}
                </div>
                <div className="max-h-32 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  {storeData.products.map((prod) => {
                    const selectedIds = subscriberDiscount.product_ids || [];
                    const checked = selectedIds.includes(prod.id);
                    return (
                      <label
                        key={prod.id}
                        className={`flex items-center gap-1.5 px-2 py-1 rounded-lg border text-[11px] cursor-pointer ${
                          checked
                            ? 'bg-emerald-100/80 border-emerald-400 text-emerald-950 font-bold'
                            : 'bg-white border-slate-200 text-slate-700'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            updateSubscriberDiscount({
                              product_ids: checked
                                ? selectedIds.filter((id) => id !== prod.id)
                                : [...selectedIds, prod.id],
                            })
                          }
                          className="h-3.5 w-3.5 rounded accent-emerald-700 shrink-0"
                        />
                        <span className="truncate">{prod.name}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="flex items-center justify-between pt-1">
                <button
                  type="button"
                  onClick={() => updateSubscriberDiscount(DEFAULT_SUBSCRIBER_DISCOUNT)}
                  className="text-xs font-bold text-slate-500 hover:text-slate-800 cursor-pointer"
                >
                  استعادة الافتراضي
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleSaveStore()}
                  className="px-4 py-2 rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>حفظ خصم المشتركين</span>
                </button>
              </div>
            </div>
          </div>

          {/* Delivery Cities */}
          <div className="bg-white rounded-2xl p-5 border border-slate-200 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-sm font-extrabold text-slate-900 flex items-center gap-1.5">
                <MapPin className="w-4 h-4 text-emerald-700" />
                <span>مناطق وأسعار التوصيل (متجر_المدن_والشحن)</span>
              </h4>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    const nextStore: StorePublicData = {
                      ...storeData,
                      cities: storeData.cities.map((c) => ({ ...c, free_shipping_min: 0 })),
                    };
                    onUpdateStoreData(nextStore);
                    await handleSaveStore(nextStore);
                  }}
                  className="px-3 py-1.5 rounded-xl border border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>
                    تطبيق الحد العام للمتجر ({storeData.settings.free_shipping_min} {currency}) على كل المدن
                  </span>
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    const nextStore = { ...storeData, cities: DEFAULT_STORE_CITIES };
                    onUpdateStoreData(nextStore);
                    await handleSaveStore(nextStore);
                  }}
                  className="px-3 py-1.5 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>استعادة مناطق تايلاند الافتراضية ({currency})</span>
                </button>
              </div>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              <input
                value={cityName}
                onChange={(e) => setCityName(e.target.value)}
                placeholder="اسم المنطقة / المدينة..."
                className="px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 text-xs"
              />
              <input
                type="number"
                value={cityFee}
                onChange={(e) => setCityFee(e.target.value)}
                placeholder={`الرسوم (${currency})`}
                className="px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 text-xs tabular-nums"
              />
              <input
                value={cityDays}
                onChange={(e) => setCityDays(e.target.value)}
                placeholder="مدة التوصيل"
                className="px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 text-xs"
              />
              <input
                type="number"
                min="0"
                value={cityFreeMin}
                onChange={(e) => setCityFreeMin(e.target.value)}
                placeholder="الشحن المجاني (0 = الحد العام)"
                title="اتركه 0 لاستخدام الحد العام للمتجر"
                className="px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 text-xs tabular-nums"
              />
              <button
                type="button"
                onClick={async () => {
                  if (!cityName.trim()) return;
                  const newCity: StoreCityZone = {
                    id: `city_${Date.now().toString().slice(-5)}`,
                    name: cityName.trim(),
                    delivery_fee: Math.max(0, Number(cityFee) || 0),
                    estimated_days: cityDays.trim() || '2 - 4 أيام',
                    free_shipping_min: Math.max(0, Number(cityFreeMin) || 0),
                    is_active: true,
                  };
                  const nextStore = { ...storeData, cities: [...storeData.cities, newCity] };
                  onUpdateStoreData(nextStore);
                  setCityName('');
                  setCityFreeMin('0');
                  await handleSaveStore(nextStore);
                }}
                className="col-span-2 sm:col-span-1 px-3 py-2 rounded-xl bg-emerald-800 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>إضافة منطقة</span>
              </button>
            </div>
            <div className="space-y-2">
              {storeData.cities.map((ct) => {
                const isEditing = editingCityId === ct.id;
                if (isEditing) {
                  return (
                    <div
                      key={ct.id}
                      className="p-3 rounded-xl border border-emerald-400 bg-emerald-50/40 grid grid-cols-2 sm:grid-cols-5 gap-2 items-center text-xs"
                    >
                      <input
                        value={editCityName}
                        onChange={(e) => setEditCityName(e.target.value)}
                        placeholder="اسم المنطقة"
                        className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-bold"
                      />
                      <input
                        type="number"
                        min="0"
                        value={editCityFee}
                        onChange={(e) => setEditCityFee(e.target.value)}
                        placeholder={`الرسوم (${currency})`}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs tabular-nums"
                      />
                      <input
                        value={editCityDays}
                        onChange={(e) => setEditCityDays(e.target.value)}
                        placeholder="مدة التوصيل"
                        className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
                      />
                      <input
                        type="number"
                        min="0"
                        value={editCityFreeMin}
                        onChange={(e) => setEditCityFreeMin(e.target.value)}
                        placeholder="الشحن المجاني (0=عام)"
                        className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs tabular-nums"
                      />
                      <div className="col-span-2 sm:col-span-1 flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={async () => {
                            if (!editCityName.trim()) return;
                            const nextStore: StorePublicData = {
                              ...storeData,
                              cities: storeData.cities.map((x) =>
                                x.id === ct.id
                                  ? {
                                      ...x,
                                      name: editCityName.trim(),
                                      delivery_fee: Math.max(0, Number(editCityFee) || 0),
                                      estimated_days: editCityDays.trim() || x.estimated_days,
                                      free_shipping_min: Math.max(0, Number(editCityFreeMin) || 0),
                                    }
                                  : x
                              ),
                            };
                            onUpdateStoreData(nextStore);
                            setEditingCityId(null);
                            await handleSaveStore(nextStore);
                          }}
                          className="px-2.5 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-bold inline-flex items-center gap-1 cursor-pointer"
                          title="حفظ التعديل"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>حفظ</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingCityId(null)}
                          className="p-1.5 rounded-lg border border-slate-300 bg-white text-slate-600 hover:bg-slate-100 cursor-pointer"
                          title="إلغاء"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                }

                return (
                  <div key={ct.id} className="p-3 rounded-xl border border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-bold text-slate-900">{ct.name}</span>
                      <span className="text-slate-600 tabular-nums">
                        — رسوم: {ct.delivery_fee} {currency} ({ct.estimated_days})
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-md font-bold tabular-nums ${
                          ct.free_shipping_min > 0
                            ? 'bg-amber-100 text-amber-900'
                            : 'bg-emerald-100 text-emerald-900'
                        }`}
                      >
                        {ct.free_shipping_min > 0
                          ? `شحن مجاني من ${ct.free_shipping_min} ${currency}`
                          : `شحن مجاني: الحد العام (${storeData.settings.free_shipping_min} ${currency})`}
                      </span>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingCityId(ct.id);
                          setEditCityName(ct.name);
                          setEditCityFee(String(ct.delivery_fee));
                          setEditCityDays(ct.estimated_days);
                          setEditCityFreeMin(String(ct.free_shipping_min || 0));
                        }}
                        className="p-1.5 rounded text-slate-700 hover:bg-slate-200/70 cursor-pointer"
                        title="تعديل المنطقة"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          const nextStore = {
                            ...storeData,
                            cities: storeData.cities.filter((x) => x.id !== ct.id),
                          };
                          onUpdateStoreData(nextStore);
                          await handleSaveStore(nextStore);
                        }}
                        className="p-1.5 rounded text-rose-700 hover:bg-rose-50 cursor-pointer"
                        title="حذف المنطقة"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* TAB 7: STORE SETTINGS */}
      {tab === 'settings' && (
        <div className="bg-white rounded-2xl p-6 border border-slate-200 space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">اسم المتجر</label>
              <input
                value={storeData.settings.store_name}
                onChange={(e) =>
                  onUpdateStoreData({
                    ...storeData,
                    settings: { ...storeData.settings, store_name: e.target.value },
                  })
                }
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-slate-50 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">العملة (الافتراضي ฿)</label>
              <input
                value={storeData.settings.currency}
                onChange={(e) =>
                  onUpdateStoreData({
                    ...storeData,
                    settings: { ...storeData.settings, currency: e.target.value },
                  })
                }
                placeholder="฿"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-slate-50 text-sm"
              />
            </div>
            <div className="md:col-span-2">
              <label className="mb-1 block text-xs font-bold text-slate-700">
                شعار المتجر (رابط صورة الشعار — خاص بالمتجر والكاشير)
              </label>
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-xl border border-slate-200 bg-slate-50 overflow-hidden shrink-0 flex items-center justify-center">
                  {storeData.settings.store_logo_url ? (
                    <StoreImage
                      src={storeData.settings.store_logo_url}
                      alt={storeData.settings.store_name || 'شعار المتجر'}
                      aspectClass="w-full h-full"
                      fitMode="cover"
                    />
                  ) : (
                    <ImageIcon className="w-5 h-5 text-slate-400" />
                  )}
                </div>
                <div className="flex-1 space-y-1">
                  <input
                    dir="ltr"
                    value={storeData.settings.store_logo_url || ''}
                    onChange={(e) =>
                      onUpdateStoreData({
                        ...storeData,
                        settings: { ...storeData.settings, store_logo_url: e.target.value },
                      })
                    }
                    placeholder="https://... أو رابط صورة Google Drive للشعار"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-slate-50 text-xs font-mono"
                  />
                  <p className="text-[11px] text-slate-500">
                    يظهر هذا الشعار في رأس المتجر وشاشة الكاشير السريع (POS) بشكل مستقل عن شعار المنصة الرئيسية.
                  </p>
                </div>
              </div>
            </div>
            <div className="md:col-span-2">
              <label className="mb-1 block text-xs font-bold text-slate-700">شريط الإعلان أعلى المتجر</label>
              <input
                value={storeData.settings.announcement_text}
                onChange={(e) =>
                  onUpdateStoreData({
                    ...storeData,
                    settings: { ...storeData.settings, announcement_text: e.target.value },
                  })
                }
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-slate-50 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">
                رسوم التوصيل الافتراضية ({currency})
              </label>
              <input
                type="number"
                value={storeData.settings.default_delivery_fee}
                onChange={(e) =>
                  onUpdateStoreData({
                    ...storeData,
                    settings: {
                      ...storeData.settings,
                      default_delivery_fee: Math.max(0, Number(e.target.value) || 0),
                    },
                  })
                }
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-slate-50 text-sm tabular-nums"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">
                الحد الأدنى للشحن المجاني ({currency})
              </label>
              <input
                type="number"
                value={storeData.settings.free_shipping_min}
                onChange={(e) =>
                  onUpdateStoreData({
                    ...storeData,
                    settings: {
                      ...storeData.settings,
                      free_shipping_min: Math.max(0, Number(e.target.value) || 0),
                    },
                  })
                }
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-slate-50 text-sm tabular-nums"
              />
              {storeData.cities.some((c) => c.is_active && (c.free_shipping_min || 0) > 0) && (
                <div className="mt-2 rounded-xl border border-amber-200 bg-amber-50 p-2.5 text-[11px] text-amber-900 space-y-1.5">
                  <div className="font-bold flex items-center gap-1">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-amber-700" />
                    <span>
                      تنبيه: توجد مدن لها حد خاص يتجاوز هذا الإعداد (
                      {storeData.cities
                        .filter((c) => c.is_active && (c.free_shipping_min || 0) > 0)
                        .map((c) => `${c.name}: ${c.free_shipping_min}`)
                        .join('، ')}
                      ).
                    </span>
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      const nextStore: StorePublicData = {
                        ...storeData,
                        cities: storeData.cities.map((c) => ({ ...c, free_shipping_min: 0 })),
                      };
                      onUpdateStoreData(nextStore);
                      await handleSaveStore(nextStore);
                    }}
                    className="px-2.5 py-1 rounded-lg bg-amber-800 hover:bg-amber-900 text-white font-bold text-[11px] cursor-pointer disabled:opacity-60"
                  >
                    تطبيق {storeData.settings.free_shipping_min} {currency} على كل المدن
                  </button>
                </div>
              )}
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">
                معرف حساب الدعم في تيليجرام (Admin Telegram)
              </label>
              <input
                dir="ltr"
                value={storeData.settings.telegram_username}
                onChange={(e) =>
                  onUpdateStoreData({
                    ...storeData,
                    settings: { ...storeData.settings, telegram_username: e.target.value },
                  })
                }
                placeholder="username"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-slate-50 text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">
                رابط أو معرف لاين (LINE) الإدارة
              </label>
              <input
                dir="ltr"
                value={storeData.settings.line_url || ''}
                onChange={(e) =>
                  onUpdateStoreData({
                    ...storeData,
                    settings: { ...storeData.settings, line_url: e.target.value },
                  })
                }
                placeholder="https://line.me/ti/p/~... أو @line_id"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-slate-50 text-xs"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-6 pt-2 border-t border-slate-100">
            <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={storeData.settings.notify_telegram_on_order !== false}
                onChange={(e) =>
                  onUpdateStoreData({
                    ...storeData,
                    settings: { ...storeData.settings, notify_telegram_on_order: e.target.checked },
                  })
                }
              />
              <span>إشعار الإدارة عبر بوت تيليغرام الموحد عند كل طلب</span>
            </label>
            <label className="inline-flex items-center gap-2 text-xs font-bold text-emerald-900 cursor-pointer">
              <input
                type="checkbox"
                checked={storeData.settings.show_in_public_portal !== false}
                onChange={async (e) => {
                  const checked = e.target.checked;
                  const nextStore: StorePublicData = {
                    ...storeData,
                    settings: { ...storeData.settings, show_in_public_portal: checked },
                  };
                  onUpdateStoreData(nextStore);
                  const nextPortal: PortalPublicData = {
                    ...portalData,
                    settings: {
                      ...portalData.settings,
                      showStoreNavSlot: checked,
                      sections: (portalData.settings.sections || []).map((s) =>
                        s.key === 'store_slot' ? { ...s, enabled: checked } : s
                      ),
                    },
                  };
                  onUpdatePortalData(nextPortal);
                  await Promise.all([
                    saveStoreDataToSheets(webhookUrl, nextStore),
                    savePortalDataToSheets(webhookUrl, nextPortal),
                  ]);
                }}
              />
              <span>إظهار أيقونة المتجر (عربة التسوق) وقسم المنتجات المختارة في الصفحة العامة</span>
            </label>
          </div>

          <div className="pt-4 border-t border-slate-100 space-y-3">
            <div>
              <h4 className="text-xs font-extrabold text-slate-900">
                ملاحظات إضافية لسياسة الخصوصية والشروط (اختياري)
              </h4>
              <p className="text-[11px] text-slate-500 mt-0.5">
                النصوص الأساسية المتوافقة مع قانون PDPA وحماية المستهلك مدمجة تلقائياً في المتجر وبوابة البرامج. يمكنك إضافة بنود خاصة بك هنا (مثل أرقام الحسابات البنكية أو شروط شحن خاصة).
              </p>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">ملاحظة إضافية (AR)</label>
                <textarea
                  rows={2}
                  value={storeData.settings.privacy_policy_text || ''}
                  onChange={(e) =>
                    onUpdateStoreData({
                      ...storeData,
                      settings: { ...storeData.settings, privacy_policy_text: e.target.value },
                    })
                  }
                  placeholder="اختياري..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">ملاحظة إضافية (TH)</label>
                <textarea
                  rows={2}
                  dir="ltr"
                  value={storeData.settings.privacy_policy_text_th || ''}
                  onChange={(e) =>
                    onUpdateStoreData({
                      ...storeData,
                      settings: { ...storeData.settings, privacy_policy_text_th: e.target.value },
                    })
                  }
                  placeholder="เพิ่มเติม..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">ملاحظة إضافية (EN)</label>
                <textarea
                  rows={2}
                  dir="ltr"
                  value={storeData.settings.privacy_policy_text_en || ''}
                  onChange={(e) =>
                    onUpdateStoreData({
                      ...storeData,
                      settings: { ...storeData.settings, privacy_policy_text_en: e.target.value },
                    })
                  }
                  placeholder="Optional extra terms..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 text-xs"
                />
              </div>
            </div>
          </div>

          <div>
            <button
              type="button"
              disabled={busy}
              onClick={() => handleSaveStore()}
              className="px-6 py-2.5 rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-extrabold inline-flex items-center gap-2 cursor-pointer"
            >
              <Save className="w-4 h-4" />
              <span>حفظ جميع إعدادات المتجر</span>
            </button>
          </div>
        </div>
      )}

      {/* TAB 4B: ACCOUNTING & EXPENSES (المدخلات والمخرجات) */}
      {tab === 'accounting' && (
        <StoreAccountingTab
          storeData={storeData}
          onUpdateStoreData={onUpdateStoreData}
          webhookUrl={webhookUrl}
          onNotifyBanner={setBanner}
        />
      )}

      {/* TAB 8: STORE TRANSLATIONS */}
      {tab === 'translations' && (
        <StoreTranslationsTab
          storeData={storeData}
          onUpdateStoreData={onUpdateStoreData}
          portalData={portalData}
          onUpdatePortalData={onUpdatePortalData}
          portalPrograms={portalPrograms}
          geminiApiKey={geminiApiKey}
          busy={busy}
          onSaveAllTranslations={async (nextStore, nextPortal) => {
            setBusy(true);
            setBanner(null);
            try {
              const [storeRes, portalRes] = await Promise.all([
                saveStoreDataToSheets(webhookUrl, nextStore),
                savePortalDataToSheets(webhookUrl, nextPortal),
              ]);
              setBanner({
                success: storeRes.success && portalRes.success,
                text:
                  storeRes.success && portalRes.success
                    ? 'تم حفظ ومزامنة جميع ترجمات المتجر والبرامج إلى الشيت بنجاح!'
                    : storeRes.message || portalRes.message,
              });
            } finally {
              setBusy(false);
            }
          }}
        />
      )}

      {/* Product Add/Edit Modal */}
      {editingProduct !== undefined && (
        <ProductFormModal
          product={editingProduct}
          categories={storeData.categories}
          currency={currency}
          geminiApiKey={geminiApiKey}
          onSave={handleSaveProduct}
          onClose={() => setEditingProduct(undefined)}
        />
      )}

      {/* Order Receipt PDF / Thermal Print / Image Export Modal */}
      {exportReceiptOrder && (
        <StoreReceiptExportModal
          allowThermalPrint={false}
          order={exportReceiptOrder}
          settings={storeData.settings}
          cities={storeData.cities}
          webhookUrl={webhookUrl}
          botUsername={portalData.settings?.telegramBotUsername}
          onClose={() => setExportReceiptOrder(null)}
        />
      )}

      {/* Unified Program Marketing Modal */}
      {editingProgCard && (
        <div
          className="fixed inset-0 z-[95] flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4 overflow-y-auto"
          onClick={() => setEditingProgCard(null)}
        >
          <div
            className="w-full max-w-2xl rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden my-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4 bg-slate-50">
              <h3 className="text-sm sm:text-base font-extrabold text-slate-900">
                {isAddingNewProg ? 'إضافة برنامج تدريبي جديد' : `تعديل البرنامج: ${editingProgCard.title}`}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setEditingProgCard(null);
                  setIsAddingNewProg(false);
                }}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveProgramMarketing} className="p-6 space-y-4 max-h-[82dvh] overflow-y-auto">
              <div className="flex flex-wrap gap-6 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3">
                <label className="inline-flex items-center gap-2 text-xs font-extrabold text-indigo-900 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editingProgCard.showOnHome !== false}
                    onChange={(e) =>
                      setEditingProgCard({ ...editingProgCard, showOnHome: e.target.checked })
                    }
                  />
                  <span>عرض في الصفحة العامة للزوار</span>
                </label>
                <label className="inline-flex items-center gap-2 text-xs font-extrabold text-emerald-900 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editingProgCard.showInStore !== false}
                    onChange={(e) =>
                      setEditingProgCard({ ...editingProgCard, showInStore: e.target.checked })
                    }
                  />
                  <span>عرض في المتجر</span>
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">اسم البرنامج التدريبي *</label>
                  <input
                    required
                    value={editingProgCard.title}
                    onChange={(e) => setEditingProgCard({ ...editingProgCard, title: e.target.value })}
                    placeholder="مثال: برنامج المستوى التأسيسي"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    نص الشارة على البطاقة (مثل: مجاني / عرض خاص / مميز)
                  </label>
                  <input
                    value={editingProgCard.badgeText || ''}
                    onChange={(e) => setEditingProgCard({ ...editingProgCard, badgeText: e.target.value })}
                    placeholder="مثال: مجاني أو عرض خاص"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs"
                  />
                </div>
              </div>

              {/* Card Color Theme Selector (Diverse Presets + Custom Add/Delete) */}
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-3">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <label className="text-xs font-bold text-slate-800">
                    لون البطاقة (تطبق في الإدارة والصفحة العامة والمتجر)
                  </label>
                  <div className="flex items-center gap-2">
                    {(portalData.settings.hiddenPresetCardColors || []).length > 0 && (
                      <button
                        type="button"
                        onClick={handleRestorePresetCardColors}
                        className="px-2 py-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-[10px] font-bold text-slate-700 cursor-pointer"
                      >
                        استعادة الألوان الافتراضية
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setShowAddColorForm((prev) => !prev)}
                      className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-emerald-800 text-white text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                      <span>{showAddColorForm ? 'إغلاق' : 'إضافة لون جديد'}</span>
                    </button>
                  </div>
                </div>

                {showAddColorForm && (
                  <div className="rounded-xl border border-emerald-200 bg-white p-3 space-y-2.5">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 items-end">
                      <div>
                        <label className="mb-1 block text-[11px] font-bold text-slate-700">اسم اللون</label>
                        <input
                          value={newColorLabel}
                          onChange={(e) => setNewColorLabel(e.target.value)}
                          placeholder="مثال: نعناعي فاتح / عنابي"
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs"
                        />
                      </div>
                      <div className="flex items-center gap-3">
                        <div>
                          <label className="mb-1 block text-[11px] font-bold text-slate-700">لون الخلفية</label>
                          <input
                            type="color"
                            value={newColorBgHex}
                            onChange={(e) => {
                              const bg = e.target.value;
                              setNewColorBgHex(bg);
                              setNewColorAccentHex(suggestAccentForBgHex(bg));
                            }}
                            className="w-11 h-8 rounded cursor-pointer border border-slate-300"
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-[11px] font-bold text-slate-700">لون الأزرار والشارة</label>
                          <input
                            type="color"
                            value={newColorAccentHex}
                            onChange={(e) => setNewColorAccentHex(e.target.value)}
                            className="w-11 h-8 rounded cursor-pointer border border-slate-300"
                          />
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={handleAddCustomCardColor}
                        className="px-3 py-2 rounded-lg bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>حفظ وإضافة اللون</span>
                      </button>
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap gap-2">
                  {availableCardColors.map((col) => {
                    const selected = (editingProgCard.cardColorTheme || 'white') === col.id;
                    return (
                      <div
                        key={col.id}
                        className={`group inline-flex items-center rounded-xl border transition-all ${
                          selected
                            ? 'border-emerald-700 bg-white ring-2 ring-emerald-600/30 text-slate-900 shadow-xs'
                            : 'border-slate-200 bg-white/90 text-slate-700 hover:border-slate-300'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => setEditingProgCard({ ...editingProgCard, cardColorTheme: col.id })}
                          className="px-2.5 py-1.5 text-xs font-bold inline-flex items-center gap-2 cursor-pointer"
                        >
                          <span
                            className="w-4 h-4 rounded-full border border-black/20 shrink-0"
                            style={{ backgroundColor: col.bgHex }}
                          />
                          <span>{col.label}</span>
                        </button>
                        {col.id !== 'white' && (
                          <button
                            type="button"
                            onClick={() => handleDeleteCardColor(col.id, col.isPreset)}
                            title={`حذف لون ${col.label}`}
                            className="pl-2 pr-1.5 py-1.5 text-slate-400 hover:text-rose-600 cursor-pointer"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>

                {(() => {
                  const previewTheme = resolveProgramCardVisuals(
                    editingProgCard.cardColorTheme,
                    portalData.settings
                  );
                  return (
                    <div
                      style={previewTheme.cardStyle}
                      className="rounded-xl border p-3 flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          style={previewTheme.badgeStyle}
                          className="px-2 py-0.5 rounded-lg border text-[10px] font-bold shrink-0"
                        >
                          {editingProgCard.badgeText || 'برنامج تدريبي'}
                        </span>
                        <span
                          className="text-xs font-extrabold truncate"
                          style={{ color: previewTheme.titleColor }}
                        >
                          {editingProgCard.title || 'معاينة عنوان البطاقة'}
                        </span>
                      </div>
                      <span
                        style={previewTheme.buttonStyle}
                        className="px-3 py-1 rounded-lg text-[10px] font-extrabold shrink-0"
                      >
                        {editingProgCard.linkLabel || 'سجّل الآن'}
                      </span>
                    </div>
                  );
                })()}
              </div>

              {/* Enrollment Mode Selector: Open vs Announcement-Only vs Waitlist */}
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2.5">
                <label className="block text-xs font-extrabold text-slate-800">
                  نظام استقبال التسجيل لهذا البرنامج
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {(
                    [
                      {
                        id: 'open',
                        title: 'مفتوح للتسجيل',
                        desc: 'يظهر نموذج الطلب (يتحول لانتظار عند اكتمال المقاعد المحددة)',
                      },
                      {
                        id: 'waitlist',
                        title: 'قائمة انتظار دائماً',
                        desc: 'يستقبل الطلبات كقائمة انتظار للتواصل لاحقاً',
                      },
                      {
                        id: 'announcement',
                        title: 'إعلان فقط (بدون تسجيل)',
                        desc: 'يعرض التفاصيل مع رسالتك المخصصة بدون نموذج طلب',
                      },
                    ] as { id: PortalProgramEnrollmentMode; title: string; desc: string }[]
                  ).map((opt) => {
                    const active = (editingProgCard.enrollmentMode || 'open') === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() =>
                          setEditingProgCard({ ...editingProgCard, enrollmentMode: opt.id })
                        }
                        className={`p-2.5 rounded-xl border text-start transition-all cursor-pointer ${
                          active
                            ? 'border-emerald-700 bg-emerald-50 text-emerald-950 ring-1 ring-emerald-600/30'
                            : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                        }`}
                      >
                        <div className="text-xs font-extrabold">{opt.title}</div>
                        <div className="text-[10px] text-slate-500 mt-0.5 leading-snug">{opt.desc}</div>
                      </button>
                    );
                  })}
                </div>

                {editingProgCard.enrollmentMode === 'announcement' && (
                  <div className="pt-2 space-y-2 border-t border-slate-200">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-xs font-bold text-purple-950">
                        رسالة الإعلان / الانتظار المخصصة (تظهر للزائر بدل نموذج التسجيل)
                      </label>
                      <button
                        type="button"
                        disabled={
                          translatingProgKey !== null ||
                          !(editingProgCard.announcementMessage || '').trim()
                        }
                        onClick={() => handleTranslateProgramSingleField('announcementMessage')}
                        className="px-2.5 py-1 rounded-lg bg-indigo-100 hover:bg-indigo-200 text-indigo-900 text-[10px] font-extrabold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
                      >
                        {translatingProgKey === 'prog_announcementMessage' ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : (
                          <Languages className="w-3 h-3" />
                        )}
                        <span>ترجمة (EN + TH)</span>
                      </button>
                    </div>
                    <textarea
                      rows={2}
                      value={editingProgCard.announcementMessage || ''}
                      onChange={(e) =>
                        setEditingProgCard({
                          ...editingProgCard,
                          announcementMessage: e.target.value,
                        })
                      }
                      placeholder="مثال: ترقبوا فتح باب التسجيل قريباً بإذن الله — هذا إعلان مبدئي للبرنامج."
                      className="w-full px-3 py-2 rounded-xl border border-purple-200 bg-white text-xs"
                    />
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <input
                        dir="ltr"
                        value={editingProgCard.announcementMessageEn || ''}
                        onChange={(e) =>
                          setEditingProgCard({
                            ...editingProgCard,
                            announcementMessageEn: e.target.value,
                          })
                        }
                        placeholder="Announcement message (EN)"
                        className="w-full px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
                      />
                      <input
                        value={editingProgCard.announcementMessageTh || ''}
                        onChange={(e) =>
                          setEditingProgCard({
                            ...editingProgCard,
                            announcementMessageTh: e.target.value,
                          })
                        }
                        placeholder="ข้อความประกาศ (TH)"
                        className="w-full px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
                      />
                    </div>
                  </div>
                )}
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">وصف البرنامج للزوار</label>
                <textarea
                  rows={2}
                  value={editingProgCard.description}
                  onChange={(e) => setEditingProgCard({ ...editingProgCard, description: e.target.value })}
                  placeholder="وصف مختصر يظهر على بطاقة البرنامج وداخل نافذة التفاصيل..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">رابط صورة البرنامج (يدعم Google Drive أو رابط مباشر)</label>
                  <input
                    dir="ltr"
                    value={editingProgCard.mediaUrl || ''}
                    onChange={(e) => setEditingProgCard({ ...editingProgCard, mediaUrl: e.target.value })}
                    placeholder="https://..."
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    صورة مصغّرة لتطبيقات المحادثة (.jpg خفيفة — اختياري)
                  </label>
                  <input
                    dir="ltr"
                    value={editingProgCard.chatThumbnailUrl || ''}
                    onChange={(e) =>
                      setEditingProgCard({ ...editingProgCard, chatThumbnailUrl: e.target.value })
                    }
                    placeholder="https://... (تُستخدم تلقائياً صورة البرنامج بصيغة .jpg إذا تُرك فارغاً)"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-mono"
                  />
                </div>
              </div>

              {/* Price (Free Toggle + Flexible Keyboard Input), Compare Price, Format */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <label className="text-xs font-bold text-slate-700">السعر ({currency})</label>
                    <button
                      type="button"
                      onClick={() => {
                        const isCurrentlyFree = (Number(normalizeDigits(priceInputDraft)) || 0) <= 0;
                        const nextStr = isCurrentlyFree ? '250' : '0';
                        setPriceInputDraft(nextStr);
                        setEditingProgCard({ ...editingProgCard, price: Number(nextStr) });
                      }}
                      className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold cursor-pointer ${
                        (Number(normalizeDigits(priceInputDraft)) || 0) <= 0
                          ? 'bg-emerald-100 text-emerald-900 border border-emerald-300'
                          : 'bg-slate-200 text-slate-700'
                      }`}
                    >
                      {(Number(normalizeDigits(priceInputDraft)) || 0) <= 0 ? 'مجاني ✓' : 'تعيين كمجاني'}
                    </button>
                  </div>
                  <input
                    type="text"
                    inputMode="numeric"
                    dir="ltr"
                    value={priceInputDraft}
                    onChange={(e) => {
                      const raw = e.target.value;
                      setPriceInputDraft(raw);
                      const cleaned = normalizeDigits(raw).replace(/[^0-9.]/g, '');
                      setEditingProgCard({
                        ...editingProgCard,
                        price: cleaned ? Math.max(0, Number(cleaned) || 0) : 0,
                      });
                    }}
                    placeholder="0 أو أي مبلغ مثل 15000"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 text-xs font-mono tabular-nums focus:bg-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">سعر قبل الخصم (لإظهاره ضمن العروض)</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    dir="ltr"
                    value={comparePriceDraft}
                    onChange={(e) => {
                      const raw = e.target.value;
                      setComparePriceDraft(raw);
                      const cleaned = normalizeDigits(raw).replace(/[^0-9.]/g, '');
                      setEditingProgCard({
                        ...editingProgCard,
                        compareAtPrice: cleaned ? Math.max(0, Number(cleaned) || 0) : null,
                      });
                    }}
                    placeholder="اختياري"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 text-xs font-mono tabular-nums focus:bg-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">نمط التدريب</label>
                  <select
                    value={editingProgCard.format || 'online_live'}
                    onChange={(e) =>
                      setEditingProgCard({
                        ...editingProgCard,
                        format: e.target.value as StoreTrainingFormat,
                      })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 text-xs"
                  >
                    <option value="online_live">عن بُعد مباشر</option>
                    <option value="in_person">حضوري</option>
                    <option value="recorded">مسجل بالكامل</option>
                  </select>
                </div>
              </div>

              {/* Program + Classroom Linking + Instructor */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">البرنامج الدراسي (عند القبول)</label>
                  <select
                    value={editingProgCard.targetProgramId || ''}
                    onChange={(e) => {
                      const nextPid = e.target.value;
                      const progCls = courseClassrooms.filter((c) => c.programId === nextPid);
                      const firstCls = progCls.find((c) => c.isDefault) || progCls[0];
                      setEditingProgCard({
                        ...editingProgCard,
                        targetProgramId: nextPid,
                        targetClassroomId: firstCls?.id || '',
                        targetClassroomName: firstCls?.name || '',
                      });
                    }}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 text-xs font-bold"
                  >
                    <option value="">-- اختر البرنامج --</option>
                    {programs.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">الفصل المرتبط (يدخل المشترك إليه تلقائياً)</label>
                  <select
                    disabled={!editingProgCard.targetProgramId}
                    value={editingProgCard.targetClassroomId || ''}
                    onChange={(e) => {
                      const clsId = e.target.value;
                      const clsObj = courseClassrooms.find((c) => c.id === clsId);
                      setEditingProgCard({
                        ...editingProgCard,
                        targetClassroomId: clsId,
                        targetClassroomName: clsObj?.name || '',
                      });
                    }}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 text-xs font-bold disabled:opacity-50"
                  >
                    <option value="">-- كل الفصول / بدون تحديد فصل --</option>
                    {courseClassrooms
                      .filter((c) => c.programId === editingProgCard.targetProgramId)
                      .map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">اسم المدرب / المشرف</label>
                  <input
                    value={editingProgCard.instructor || ''}
                    onChange={(e) =>
                      setEditingProgCard({ ...editingProgCard, instructor: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 text-xs"
                  />
                </div>
              </div>

              {/* Duration (Value + Days/Weeks/Months) + Start Date + Seats linked to Classroom */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">المدة</label>
                  <div className="grid grid-cols-2 gap-1.5">
                    <input
                      type="text"
                      inputMode="numeric"
                      dir="ltr"
                      value={editingProgCard.durationValue || ''}
                      onChange={(e) =>
                        setEditingProgCard({ ...editingProgCard, durationValue: e.target.value })
                      }
                      placeholder="مثال: 4"
                      className="w-full px-2.5 py-2 rounded-xl border border-slate-300 bg-slate-50 text-xs font-mono tabular-nums"
                    />
                    <select
                      value={editingProgCard.durationUnit || 'weeks'}
                      onChange={(e) =>
                        setEditingProgCard({
                          ...editingProgCard,
                          durationUnit: e.target.value as PortalProgramDurationUnit,
                        })
                      }
                      className="w-full px-2 py-2 rounded-xl border border-slate-300 bg-slate-50 text-xs font-bold"
                    >
                      <option value="days">أيام</option>
                      <option value="weeks">أسابيع</option>
                      <option value="months">شهور</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">تاريخ البدء (نص حر أو من التقويم)</label>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={editingProgCard.startDate || ''}
                      onChange={(e) =>
                        setEditingProgCard({ ...editingProgCard, startDate: e.target.value })
                      }
                      placeholder="مثال: قريباً أو 2026-12-25"
                      className="flex-1 min-w-0 px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 text-xs focus:bg-white focus:outline-none focus:border-emerald-700"
                    />
                    <div className="relative shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          const el = startDatePickerRef.current;
                          if (!el) return;
                          if (typeof (el as HTMLInputElement & { showPicker?: () => void }).showPicker === 'function') {
                            try {
                              (el as HTMLInputElement & { showPicker?: () => void }).showPicker!();
                              return;
                            } catch {}
                          }
                          el.focus();
                          el.click();
                        }}
                        className="px-2.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-emerald-50 hover:border-emerald-600 text-emerald-800 inline-flex items-center justify-center"
                        title="فتح التقويم لاختيار يوم البدء"
                      >
                        <Calendar className="w-4 h-4" />
                      </button>
                      <input
                        ref={startDatePickerRef}
                        type="date"
                        value={
                          /^\d{4}-\d{2}-\d{2}$/.test(editingProgCard.startDate || '')
                            ? editingProgCard.startDate
                            : ''
                        }
                        onChange={(e) => {
                          if (e.target.value) {
                            setEditingProgCard({ ...editingProgCard, startDate: e.target.value });
                          }
                        }}
                        onClick={(e) => {
                          try {
                            (e.currentTarget as HTMLInputElement & { showPicker?: () => void }).showPicker?.();
                          } catch {}
                        }}
                        aria-label="اختيار تاريخ من التقويم"
                        title="فتح التقويم لاختيار اليوم"
                        className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                      />
                    </div>
                  </div>
                </div>
                <div>
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <label className="text-xs font-bold text-slate-700">نظام المقاعد</label>
                    <div className="inline-flex rounded-lg border border-slate-300 bg-white p-0.5 text-[10px] font-bold">
                      <button
                        type="button"
                        onClick={() => setEditingProgCard({ ...editingProgCard, showSeats: true })}
                        className={`px-2 py-0.5 rounded-md cursor-pointer ${
                          editingProgCard.showSeats !== false
                            ? 'bg-emerald-800 text-white'
                            : 'text-slate-600 hover:bg-slate-100'
                        }`}
                      >
                        عدد محدد
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingProgCard({ ...editingProgCard, showSeats: false })}
                        className={`px-2 py-0.5 rounded-md cursor-pointer ${
                          editingProgCard.showSeats === false
                            ? 'bg-teal-700 text-white'
                            : 'text-slate-600 hover:bg-slate-100'
                        }`}
                      >
                        مفتوح (إخفاء العدد)
                      </button>
                    </div>
                  </div>
                  {editingProgCard.showSeats === false ? (
                    <div className="rounded-xl border border-teal-200 bg-teal-50/80 px-3 py-2 text-[11px] font-bold text-teal-900 leading-snug">
                      التسجيل مفتوح دائماً بدون حد أقصى للمقاعد، ولن يتحول تلقائياً إلى قائمة انتظار.
                    </div>
                  ) : (
                    <>
                      <input
                        type="text"
                        inputMode="numeric"
                        dir="ltr"
                        value={seatsTotalDraft}
                        onChange={(e) => {
                          const raw = e.target.value;
                          setSeatsTotalDraft(raw);
                          const clean = normalizeDigits(raw).replace(/[^0-9]/g, '');
                          setEditingProgCard({
                            ...editingProgCard,
                            seatsTotal: clean !== '' ? Math.max(0, Number(clean) || 0) : 0,
                          });
                        }}
                        placeholder="30"
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 text-xs font-mono tabular-nums focus:bg-white"
                      />
                      {editingProgCard.targetProgramId ? (
                        <div className="mt-1 text-[11px] font-bold text-emerald-800">
                          المفعّلون حالياً بالفصل:{' '}
                          {countActiveStudentsInClassroom(
                            editingProgCard.targetProgramId,
                            editingProgCard.targetClassroomId
                          )}{' '}
                          · المتبقي:{' '}
                          {Math.max(
                            0,
                            (Number(normalizeDigits(seatsTotalDraft.trim())) || 0) -
                              countActiveStudentsInClassroom(
                                editingProgCard.targetProgramId,
                                editingProgCard.targetClassroomId
                              )
                          )}
                        </div>
                      ) : (
                        <div className="mt-1 text-[10px] text-slate-500">
                          عند وصول المتبقي إلى 0 يتحول التسجيل تلقائياً لقائمة الانتظار
                        </div>
                      )}
                    </>
                  )}
                </div>
              </div>

              {/* Post-Start-Date Behavior + Direct Shareable Link */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <label className="text-xs font-extrabold text-slate-800">
                      بعد تاريخ البدء (من اليوم التالي لتاريخ البدء المحدد)
                    </label>
                    {(() => {
                      const iso = parseProgramStartIsoDate(editingProgCard.startDate);
                      if (!iso) {
                        return (
                          <span className="text-[10px] text-slate-500">
                            يعمل مع تواريخ YYYY-MM-DD
                          </span>
                        );
                      }
                      const expired = getTodayLocalYmd() > iso;
                      return (
                        <span
                          className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold ${
                            expired
                              ? 'bg-rose-100 text-rose-900'
                              : 'bg-emerald-100 text-emerald-900'
                          }`}
                        >
                          {expired ? `انتهى (${iso})` : `ساري حتى (${iso})`}
                        </span>
                      );
                    })()}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
                    {(
                      [
                        { id: 'announcement_ended', title: 'إغلاق (انتهى التسجيل)' },
                        { id: 'waitlist_next', title: 'تحويل لقائمة انتظار' },
                        { id: 'keep_open', title: 'إبقاء التسجيل مفتوحاً' },
                      ] as { id: PortalProgramPostStartAction; title: string }[]
                    ).map((opt) => {
                      const active = (editingProgCard.postStartAction || 'announcement_ended') === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() =>
                            setEditingProgCard({ ...editingProgCard, postStartAction: opt.id })
                          }
                          className={`px-2.5 py-2 rounded-lg border text-[11px] font-bold cursor-pointer transition-colors ${
                            active
                              ? 'border-emerald-700 bg-emerald-50 text-emerald-950'
                              : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                          }`}
                        >
                          {opt.title}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-extrabold text-slate-800">
                      رابط البرنامج المباشر (يفتح تفاصيل البطاقة فوراً)
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        copyTextWithFeedback('modal_prog_link', buildProgramShareUrl(editingProgCard))
                      }
                      className="px-2.5 py-1 rounded-lg bg-sky-700 hover:bg-sky-800 text-white text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer"
                    >
                      {copiedKey === 'modal_prog_link' ? (
                        <>
                          <Check className="w-3 h-3" />
                          <span>تم النسخ</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" />
                          <span>نسخ الرابط</span>
                        </>
                      )}
                    </button>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      dir="ltr"
                      value={editingProgCard.slug || ''}
                      onChange={(e) =>
                        setEditingProgCard({
                          ...editingProgCard,
                          slug: e.target.value.replace(/\s+/g, '-'),
                        })
                      }
                      placeholder={editingProgCard.id}
                      className="w-36 shrink-0 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-mono"
                      title="المعرّف المختصر للرابط"
                    />
                    <div
                      dir="ltr"
                      className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-[11px] font-mono text-slate-600 truncate select-all"
                    >
                      {buildProgramShareUrl(editingProgCard)}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                    <span className="text-[10px] font-bold text-slate-500">نسخ مباشر بلغة محددة:</span>
                    {(
                      [
                        { lang: 'ar', label: '🇸🇦 عربي' },
                        { lang: 'th', label: '🇹🇭 تايلاندي' },
                        { lang: 'en', label: '🇬🇧 إنجليزي' },
                      ] as const
                    ).map((lOpt) => {
                      const k = `modal_prog_link_${lOpt.lang}`;
                      return (
                        <button
                          key={lOpt.lang}
                          type="button"
                          onClick={() =>
                            copyTextWithFeedback(k, buildProgramShareUrl(editingProgCard, lOpt.lang))
                          }
                          className="px-2 py-0.5 rounded-md bg-white hover:bg-sky-50 border border-slate-200 text-[10px] font-bold text-slate-700 inline-flex items-center gap-1 cursor-pointer"
                        >
                          {copiedKey === k ? <Check className="w-2.5 h-2.5 text-emerald-700" /> : <Copy className="w-2.5 h-2.5 text-sky-700" />}
                          <span>{copiedKey === k ? 'تم النسخ' : lOpt.label}</span>
                        </button>
                      );
                    })}
                  </div>
                  {isDevPreviewOrigin() && (
                    <div className="mt-1.5 rounded-lg bg-amber-50 border border-amber-200 px-2.5 py-1.5 text-[11px] font-bold text-amber-900 flex items-start gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                      <span>
                        أنت في بيئة معاينة خاصة (ais-dev / localhost). لإظهار الصورة عند إرسال الرابط في LINE أو واتساب أو تيليغرام، انسخ الرابط من الدومين العام المنشور للمنصة.
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {/* Filter Tabs Assignment */}
              {filterTabsList.some((ft) => ft.id !== 'all') && (
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2">
                  <div className="text-xs font-extrabold text-slate-800">
                    ربط البرنامج بأزرار التصفية / الأقسام (اختياري)
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {filterTabsList
                      .filter((ft) => ft.id !== 'all')
                      .map((ft) => {
                        const selectedIds = editingProgCard.filterTabIds || [];
                        const checked = selectedIds.includes(ft.id);
                        return (
                          <label
                            key={ft.id}
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-bold cursor-pointer ${
                              checked
                                ? 'border-emerald-600 bg-emerald-50 text-emerald-900'
                                : 'border-slate-200 bg-white text-slate-600'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) => {
                                const nextIds = e.target.checked
                                  ? [...selectedIds, ft.id]
                                  : selectedIds.filter((x) => x !== ft.id);
                                setEditingProgCard({ ...editingProgCard, filterTabIds: nextIds });
                              }}
                            />
                            <span>{ft.label}</span>
                          </label>
                        );
                      })}
                  </div>
                </div>
              )}

              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">محاور البرنامج (كل محور في سطر)</label>
                <textarea
                  rows={4}
                  value={syllabusDraft}
                  onChange={(e) => setSyllabusDraft(e.target.value)}
                  placeholder="المحور الأول..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 text-xs"
                />
              </div>

              {storeData.products.length > 0 && (
                <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                  <div className="text-xs font-extrabold text-slate-900">
                    أدوات المتجر الموصى بها لهذا البرنامج (تظهر داخل بطاقة التسجيل لسهولة الشراء)
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-40 overflow-y-auto">
                    {storeData.products.map((prod) => {
                      const selectedIds = editingProgCard.recommendedProductIds || [];
                      const checked = selectedIds.includes(prod.id);
                      return (
                        <label
                          key={prod.id}
                          className="flex items-center gap-2 text-xs text-slate-700 bg-white px-2.5 py-2 rounded-lg border border-slate-200 cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) => {
                              const nextIds = e.target.checked
                                ? [...selectedIds, prod.id]
                                : selectedIds.filter((x) => x !== prod.id);
                              setEditingProgCard({ ...editingProgCard, recommendedProductIds: nextIds });
                            }}
                          />
                          <span className="truncate">{prod.name}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Bilingual Program Translations (EN / TH) with Built-in Auto-Translate Button */}
              <details open className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-3.5">
                <summary className="flex flex-wrap items-center justify-between gap-2 text-xs font-extrabold text-slate-900 cursor-pointer select-none">
                  <span>ترجمة تفاصيل البرنامج (English / ภาษาไทย) — زر ترجمة جاهزة + تعديل يدوي</span>
                  <button
                    type="button"
                    disabled={translatingProgKey !== null}
                    onClick={(e) => {
                      e.preventDefault();
                      handleTranslateAllEditingProgramFields();
                    }}
                    className="px-3 py-1.5 rounded-lg bg-indigo-700 hover:bg-indigo-800 text-white text-[11px] font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    {translatingProgKey === 'prog_all' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="w-3.5 h-3.5" />
                    )}
                    <span>ترجمة جميع الحقول الآن</span>
                  </button>
                </summary>

                <div className="mt-3 space-y-3">
                  {/* Title EN/TH */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold text-slate-700">اسم البرنامج (EN / TH)</span>
                      <button
                        type="button"
                        disabled={translatingProgKey !== null || !editingProgCard.title?.trim()}
                        onClick={() => handleTranslateProgramSingleField('title')}
                        className="px-2 py-0.5 rounded bg-indigo-100 hover:bg-indigo-200 text-indigo-900 text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
                      >
                        {translatingProgKey === 'prog_title' ? <Loader2 className="w-3 h-3 animate-spin" /> : <Languages className="w-3 h-3" />}
                        <span>ترجمة الاسم</span>
                      </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <input
                        dir="ltr"
                        value={editingProgCard.titleEn || ''}
                        onChange={(e) =>
                          setEditingProgCard({ ...editingProgCard, titleEn: e.target.value })
                        }
                        placeholder="Program Title (EN)"
                        className="w-full px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
                      />
                      <input
                        value={editingProgCard.titleTh || ''}
                        onChange={(e) =>
                          setEditingProgCard({ ...editingProgCard, titleTh: e.target.value })
                        }
                        placeholder="ชื่อหลักสูตร (TH)"
                        className="w-full px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
                      />
                    </div>
                  </div>

                  {/* Badge EN/TH */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold text-slate-700">نص الشارة (EN / TH)</span>
                      <button
                        type="button"
                        disabled={translatingProgKey !== null || !editingProgCard.badgeText?.trim()}
                        onClick={() => handleTranslateProgramSingleField('badgeText')}
                        className="px-2 py-0.5 rounded bg-indigo-100 hover:bg-indigo-200 text-indigo-900 text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
                      >
                        {translatingProgKey === 'prog_badgeText' ? <Loader2 className="w-3 h-3 animate-spin" /> : <Languages className="w-3 h-3" />}
                        <span>ترجمة الشارة</span>
                      </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <input
                        dir="ltr"
                        value={editingProgCard.badgeTextEn || ''}
                        onChange={(e) =>
                          setEditingProgCard({ ...editingProgCard, badgeTextEn: e.target.value })
                        }
                        placeholder="Badge (EN)"
                        className="w-full px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
                      />
                      <input
                        value={editingProgCard.badgeTextTh || ''}
                        onChange={(e) =>
                          setEditingProgCard({ ...editingProgCard, badgeTextTh: e.target.value })
                        }
                        placeholder="ป้ายกำกับ (TH)"
                        className="w-full px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
                      />
                    </div>
                  </div>

                  {/* Description EN/TH */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold text-slate-700">وصف البرنامج (EN / TH)</span>
                      <button
                        type="button"
                        disabled={translatingProgKey !== null || !editingProgCard.description?.trim()}
                        onClick={() => handleTranslateProgramSingleField('description')}
                        className="px-2 py-0.5 rounded bg-indigo-100 hover:bg-indigo-200 text-indigo-900 text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
                      >
                        {translatingProgKey === 'prog_description' ? <Loader2 className="w-3 h-3 animate-spin" /> : <Languages className="w-3 h-3" />}
                        <span>ترجمة الوصف</span>
                      </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <textarea
                        rows={2}
                        dir="ltr"
                        value={editingProgCard.descriptionEn || ''}
                        onChange={(e) =>
                          setEditingProgCard({ ...editingProgCard, descriptionEn: e.target.value })
                        }
                        placeholder="Program description (EN)"
                        className="w-full px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
                      />
                      <textarea
                        rows={2}
                        value={editingProgCard.descriptionTh || ''}
                        onChange={(e) =>
                          setEditingProgCard({ ...editingProgCard, descriptionTh: e.target.value })
                        }
                        placeholder="รายละเอียดหลักสูตร (TH)"
                        className="w-full px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
                      />
                    </div>
                  </div>

                  {/* Start Date + Instructor EN/TH */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-bold text-slate-700">تاريخ البدء (EN / TH)</span>
                        <button
                          type="button"
                          disabled={translatingProgKey !== null || !editingProgCard.startDate?.trim()}
                          onClick={() => handleTranslateProgramSingleField('startDate')}
                          className="px-2 py-0.5 rounded bg-indigo-100 hover:bg-indigo-200 text-indigo-900 text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
                        >
                          <Languages className="w-3 h-3" />
                          <span>ترجمة</span>
                        </button>
                      </div>
                      <div className="grid grid-cols-2 gap-1.5">
                        <input
                          dir="ltr"
                          value={editingProgCard.startDateEn || ''}
                          onChange={(e) =>
                            setEditingProgCard({ ...editingProgCard, startDateEn: e.target.value })
                          }
                          placeholder="Start Date (EN)"
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
                        />
                        <input
                          value={editingProgCard.startDateTh || ''}
                          onChange={(e) =>
                            setEditingProgCard({ ...editingProgCard, startDateTh: e.target.value })
                          }
                          placeholder="วันเริ่มเรียน (TH)"
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
                        />
                      </div>
                    </div>

                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-bold text-slate-700">اسم المدرب (EN / TH)</span>
                        <button
                          type="button"
                          disabled={translatingProgKey !== null || !editingProgCard.instructor?.trim()}
                          onClick={() => handleTranslateProgramSingleField('instructor')}
                          className="px-2 py-0.5 rounded bg-indigo-100 hover:bg-indigo-200 text-indigo-900 text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
                        >
                          <Languages className="w-3 h-3" />
                          <span>ترجمة</span>
                        </button>
                      </div>
                      <div className="grid grid-cols-2 gap-1.5">
                        <input
                          dir="ltr"
                          value={editingProgCard.instructorEn || ''}
                          onChange={(e) =>
                            setEditingProgCard({ ...editingProgCard, instructorEn: e.target.value })
                          }
                          placeholder="Instructor (EN)"
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
                        />
                        <input
                          value={editingProgCard.instructorTh || ''}
                          onChange={(e) =>
                            setEditingProgCard({ ...editingProgCard, instructorTh: e.target.value })
                          }
                          placeholder="ผู้สอน (TH)"
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Button Label EN/TH */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold text-slate-700">نص زر البطاقة (EN / TH)</span>
                      <button
                        type="button"
                        disabled={translatingProgKey !== null || !editingProgCard.linkLabel?.trim()}
                        onClick={() => handleTranslateProgramSingleField('linkLabel')}
                        className="px-2 py-0.5 rounded bg-indigo-100 hover:bg-indigo-200 text-indigo-900 text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
                      >
                        <Languages className="w-3 h-3" />
                        <span>ترجمة الزر</span>
                      </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <input
                        dir="ltr"
                        value={editingProgCard.linkLabelEn || ''}
                        onChange={(e) =>
                          setEditingProgCard({ ...editingProgCard, linkLabelEn: e.target.value })
                        }
                        placeholder="Enroll Now (EN)"
                        className="w-full px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
                      />
                      <input
                        value={editingProgCard.linkLabelTh || ''}
                        onChange={(e) =>
                          setEditingProgCard({ ...editingProgCard, linkLabelTh: e.target.value })
                        }
                        placeholder="สมัครเรียน (TH)"
                        className="w-full px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
                      />
                    </div>
                  </div>

                  {/* Syllabus EN/TH */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="mb-1 block text-[11px] font-bold text-slate-600">
                        Syllabus (EN — 1 per line)
                      </label>
                      <textarea
                        rows={3}
                        dir="ltr"
                        value={syllabusEnDraft}
                        onChange={(e) => setSyllabusEnDraft(e.target.value)}
                        placeholder="Topic 1..."
                        className="w-full px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-bold text-slate-600">
                        หัวข้อหลักสูตร (TH — บรรทัดละ 1 หัวข้อ)
                      </label>
                      <textarea
                        rows={3}
                        value={syllabusThDraft}
                        onChange={(e) => setSyllabusThDraft(e.target.value)}
                        placeholder="หัวข้อที่ 1..."
                        className="w-full px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
                      />
                    </div>
                  </div>
                </div>
              </details>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setEditingProgCard(null)}
                  className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-bold cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-5 py-2 rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-extrabold cursor-pointer"
                >
                  حفظ ومزامنة إعدادات التسويق
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Coupon QR Code Preview & Print Modal */}
      {couponQrTarget && (
        <div
          className="fixed inset-0 z-[105] flex items-center justify-center bg-slate-950/65 backdrop-blur-xs p-4 overflow-y-auto"
          onClick={() => setCouponQrTarget(null)}
        >
          <div
            dir="rtl"
            className="w-full max-w-md rounded-3xl border border-slate-200 bg-white shadow-2xl overflow-hidden my-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2 px-5 py-4 border-b border-slate-200 bg-slate-50">
              <div className="flex items-center gap-2 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-emerald-800 text-white flex items-center justify-center shrink-0">
                  <QrCode className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm font-extrabold text-slate-900 truncate">
                    بطاقة QR لكوبون الخصم
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    امسح الكود من كاميرا الكاشير للتطبيق الفوري
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setCouponQrTarget(null)}
                className="p-2 rounded-xl text-slate-500 hover:bg-slate-200 cursor-pointer"
                aria-label="إغلاق"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-center">
              <div className="mx-auto w-60 h-60 rounded-2xl border border-slate-200 bg-white p-3 flex items-center justify-center shadow-xs">
                {couponQrDataUrl ? (
                  <img
                    src={couponQrDataUrl}
                    alt={couponQrTarget.code}
                    className="w-full h-full object-contain"
                  />
                ) : (
                  <Loader2 className="w-6 h-6 animate-spin text-emerald-700" />
                )}
              </div>

              <div className="space-y-1">
                <div
                  dir="ltr"
                  className="inline-block px-4 py-1.5 rounded-xl bg-slate-900 text-white font-mono text-lg font-extrabold tracking-wider"
                >
                  {couponQrTarget.code}
                </div>
                <div className="text-sm font-extrabold text-emerald-800">
                  قيمة الخصم:{' '}
                  {couponQrTarget.discount_type === 'percent'
                    ? `${couponQrTarget.discount_value}%`
                    : `${couponQrTarget.discount_value} ${currency}`}
                  {couponQrTarget.free_shipping ? ' + توصيل مجاني' : ''}
                </div>
                <div className="text-xs text-slate-500">
                  {couponQrTarget.min_order > 0
                    ? `الحد الأدنى للطلب: ${couponQrTarget.min_order} ${currency}`
                    : 'بدون حد أدنى للطلب'}
                  {couponQrTarget.expires_at ? ` · ينتهي: ${couponQrTarget.expires_at}` : ''}
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => copyTextWithFeedback(`qr_${couponQrTarget.id}`, couponQrTarget.code)}
                  className="min-h-[42px] px-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-extrabold inline-flex items-center justify-center gap-1 cursor-pointer"
                >
                  {copiedKey === `qr_${couponQrTarget.id}` ? (
                    <Check className="w-4 h-4 text-emerald-700" />
                  ) : (
                    <Copy className="w-4 h-4 text-slate-600" />
                  )}
                  <span>{copiedKey === `qr_${couponQrTarget.id}` ? 'نُسخ' : 'نسخ'}</span>
                </button>

                <button
                  type="button"
                  disabled={!couponQrDataUrl || couponQrDownloading}
                  onClick={async () => {
                    if (!couponQrDataUrl) return;
                    setCouponQrDownloading(true);
                    try {
                      const canvas = document.createElement('canvas');
                      canvas.width = 560;
                      canvas.height = 680;
                      const ctx = canvas.getContext('2d')!;
                      ctx.fillStyle = '#ffffff';
                      ctx.fillRect(0, 0, canvas.width, canvas.height);
                      ctx.strokeStyle = '#065f46';
                      ctx.lineWidth = 6;
                      ctx.strokeRect(12, 12, canvas.width - 24, canvas.height - 24);
                      const img = new Image();
                      img.src = couponQrDataUrl;
                      await new Promise<void>((resolve) => {
                        img.onload = () => resolve();
                        img.onerror = () => resolve();
                      });
                      ctx.drawImage(img, 90, 60, 380, 380);
                      ctx.fillStyle = '#0f172a';
                      ctx.textAlign = 'center';
                      ctx.font = '800 34px monospace';
                      ctx.fillText(couponQrTarget.code, 280, 492);
                      ctx.fillStyle = '#065f46';
                      ctx.font = "800 24px 'Cairo', sans-serif";
                      const discTxt =
                        couponQrTarget.discount_type === 'percent'
                          ? `خصم ${couponQrTarget.discount_value}%`
                          : `خصم ${couponQrTarget.discount_value} ${currency}`;
                      ctx.fillText(discTxt, 280, 548);
                      ctx.fillStyle = '#475569';
                      ctx.font = "700 18px 'Cairo', sans-serif";
                      ctx.fillText(storeData.settings.store_name || 'كوبون المتجر', 280, 604);
                      const blob = await new Promise<Blob>((resolve, reject) =>
                        canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG error'))), 'image/png')
                      );
                      await shareBlobFileIfSupported(
                        blob,
                        `coupon-qr-${couponQrTarget.code}.png`,
                        `كوبون ${couponQrTarget.code}`
                      );
                    } finally {
                      setCouponQrDownloading(false);
                    }
                  }}
                  className="min-h-[42px] px-2.5 rounded-xl bg-emerald-800 hover:bg-emerald-900 disabled:opacity-50 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1 cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  <span>حفظ PNG</span>
                </button>

                <button
                  type="button"
                  disabled={!couponQrDataUrl}
                  onClick={() => {
                    document.body.classList.add('store-printing-active');
                    window.setTimeout(() => {
                      triggerScopedPrint('@page { size: A6 portrait; margin: 8mm; }');
                    }, 50);
                  }}
                  className="min-h-[42px] px-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1 cursor-pointer"
                >
                  <Printer className="w-4 h-4" />
                  <span>طباعة</span>
                </button>
              </div>
            </div>
          </div>

          {typeof document !== 'undefined' &&
            couponQrDataUrl &&
            createPortal(
              <div id="store-print-portal" dir="rtl" className="font-cairo text-slate-900 bg-white">
                <div className="p-6 text-center space-y-3 border-2 border-emerald-800 rounded-2xl max-w-[340px] mx-auto">
                  <div className="text-sm font-extrabold text-slate-900">
                    {storeData.settings.store_name || 'المتجر الإلكتروني'}
                  </div>
                  <img
                    src={couponQrDataUrl}
                    alt={couponQrTarget.code}
                    className="w-56 h-56 mx-auto object-contain"
                  />
                  <div dir="ltr" className="font-mono text-2xl font-extrabold text-slate-950">
                    {couponQrTarget.code}
                  </div>
                  <div className="text-base font-extrabold text-emerald-800">
                    {couponQrTarget.discount_type === 'percent'
                      ? `خصم ${couponQrTarget.discount_value}%`
                      : `خصم ${couponQrTarget.discount_value} ${currency}`}
                    {couponQrTarget.free_shipping ? ' + توصيل مجاني' : ''}
                  </div>
                  {couponQrTarget.expires_at && (
                    <div className="text-xs text-slate-600">
                      صالح حتى: {couponQrTarget.expires_at}
                    </div>
                  )}
                </div>
              </div>,
              document.body
            )}
        </div>
      )}
    </div>
  );
};
