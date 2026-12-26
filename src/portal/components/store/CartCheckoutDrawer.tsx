import React, { useEffect, useMemo, useState } from 'react';
import {
  BadgeCheck,
  CheckCircle2,
  FileText,
  Loader2,
  MapPin,
  MessageCircle,
  Minus,
  PenLine,
  Plus,
  ShieldCheck,
  ShoppingCart,
  Tag,
  Trash2,
  Truck,
  UserCheck,
  UserRound,
  X,
} from 'lucide-react';
import type {
  StoreCartEntry,
  StoreOrder,
  StoreOrderContactChannelType,
  StorePublicData,
  StudentRegistrant,
} from '../../bridge/types';
import {
  buildLineContactUrl,
  calculateStoreCartShipping,
  clearLocalStoreGuestProfile,
  countSubscriberDiscountOrders,
  createStoreOrderInSheets,
  type DiscountEvalCartItem,
  evaluateStoreCoupon,
  evaluateSubscriberDiscount,
  findStoreCityZone,
  getLocalStoreGuestProfile,
  getLocalSubscriberAddress,
  parseProductVariants,
  parseSubscriberDiscount,
  resolveCartEntryUnitPrice,
  resolveProductPreserveAnimation,
  saveLocalStoreGuestProfile,
  verifyStoreSubscriberInSheets,
} from '../../utils/storeSheets';
import { normalizeDigits } from '../../bridge/portalApi';
import type { SupportedLang } from '../../bridge/translations';
import {
  getLocalizedStoreCityDays,
  getLocalizedStoreCityName,
  getLocalizedStoreProductName,
  getLocalizedStoreVariantLabel,
  getStoreUiText,
} from '../../utils/storeI18n';
import { StoreImage } from './StoreImage';
import { StoreReceiptExportModal } from './StoreReceiptExportModal';

interface CartCheckoutDrawerProps {
  open: boolean;
  items: StoreCartEntry[];
  storeData: StorePublicData;
  webhookUrl: string;
  botUsername?: string;
  registrants?: StudentRegistrant[];
  activeStudent?: StudentRegistrant | null;
  lang?: SupportedLang;
  onClose: () => void;
  onOpenPrivacy?: () => void;
  onUpdateQty: (key: string, qty: number) => void;
  onRemoveItem: (key: string) => void;
  onClearCart: () => void;
  onOrderCreated: (order: StoreOrder, updatedStoreData?: StorePublicData) => void;
}

const CONTACT_CHANNEL_OPTIONS: {
  id: StoreOrderContactChannelType;
  labelAr: string;
  labelTh: string;
  labelEn: string;
  placeholder: string;
}[] = [
  {
    id: 'line',
    labelAr: 'لاين (LINE)',
    labelTh: 'LINE ID',
    labelEn: 'LINE ID',
    placeholder: 'line_id / link',
  },
  {
    id: 'whatsapp',
    labelAr: 'واتساب',
    labelTh: 'WhatsApp',
    labelEn: 'WhatsApp',
    placeholder: '08xxxxxxxx / +66...',
  },
  {
    id: 'telegram',
    labelAr: 'تيليغرام',
    labelTh: 'Telegram',
    labelEn: 'Telegram',
    placeholder: '@username',
  },
  {
    id: 'facebook',
    labelAr: 'فيسبوك',
    labelTh: 'Facebook',
    labelEn: 'Facebook',
    placeholder: 'fb.com/username أو الاسم',
  },
];

function validatePhoneStrict(raw: string): { valid: boolean; cleaned: string } {
  const ascii = normalizeDigits(String(raw || '')).trim();
  if (!ascii) return { valid: false, cleaned: '' };
  if (/[a-zA-Z\u0600-\u06FF\u0E00-\u0E7F]/.test(ascii)) {
    return { valid: false, cleaned: ascii };
  }
  const hasPlus = ascii.startsWith('+');
  const digits = ascii.replace(/\D+/g, '');
  if (digits.length < 9 || digits.length > 15) {
    return { valid: false, cleaned: ascii };
  }
  if (/^(\d)\1{6,}$/.test(digits) || digits === '123456789' || digits === '0123456789') {
    return { valid: false, cleaned: ascii };
  }
  if (!hasPlus && digits.startsWith('0') && (digits.length < 9 || digits.length > 11)) {
    return { valid: false, cleaned: ascii };
  }
  if (hasPlus && digits.length < 10) {
    return { valid: false, cleaned: ascii };
  }
  return { valid: true, cleaned: hasPlus ? `+${digits}` : digits };
}

export const CartCheckoutDrawer: React.FC<CartCheckoutDrawerProps> = ({
  open,
  items,
  storeData,
  webhookUrl,
  botUsername,
  registrants,
  activeStudent,
  lang = 'ar',
  onClose,
  onOpenPrivacy,
  onUpdateQty,
  onRemoveItem,
  onClearCart,
  onOrderCreated,
}) => {
  const { settings, cities, coupons, orders } = storeData;
  const tUi = (key: string) => getStoreUiText(settings, key, lang);
  const activeCities = useMemo(() => cities.filter((c) => c.is_active), [cities]);
  const subDiscountCfg = useMemo(
    () => parseSubscriberDiscount(settings.subscriber_discount_json),
    [settings.subscriber_discount_json]
  );

  const [step, setStep] = useState<'cart' | 'checkout' | 'receipt'>('cart');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerCity, setCustomerCity] = useState(activeCities[0]?.name || '');
  const [customerAddress, setCustomerAddress] = useState('');
  const [notes, setNotes] = useState('');

  // Mandatory contact channels (multi-select + value input)
  const [selectedChannels, setSelectedChannels] = useState<StoreOrderContactChannelType[]>(['line']);
  const [channelValues, setChannelValues] = useState<
    Partial<Record<StoreOrderContactChannelType, string>>
  >({});

  // Guest profile prefill tracking
  const [guestPrefilled, setGuestPrefilled] = useState(false);

  // Coupon state
  const [couponInput, setCouponInput] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState<{ code: string; discount: number } | null>(
    null
  );
  const [couponMessage, setCouponMessage] = useState('');

  // Subscriber verification + saved address state
  const [subscriberIdInput, setSubscriberIdInput] = useState('');
  const [verifyingSubscriber, setVerifyingSubscriber] = useState(false);
  const [proceedBusy, setProceedBusy] = useState(false);
  const [useCustomAddress, setUseCustomAddress] = useState(true);
  const [verifiedSubscriber, setVerifiedSubscriber] = useState<{
    id: string;
    name: string;
    phone: string;
    telegramUsername: string;
    lineId: string;
    savedCity: string;
    savedAddress: string;
    usedCount: number;
    valid: boolean;
    statusKind: 'auto_linked' | 'verified' | 'disabled' | 'not_found' | 'enter_id';
  } | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [receipt, setReceipt] = useState<StoreOrder | null>(null);
  const [receiptModalOpen, setReceiptModalOpen] = useState(false);
  const [tgNotified, setTgNotified] = useState(false);

  const resolveCanonicalCityName = (raw?: string): string => {
    const trimmed = String(raw || '').trim();
    if (!trimmed) return '';
    return findStoreCityZone(cities, trimmed)?.name || trimmed;
  };

  useEffect(() => {
    if (!customerCity && activeCities.length > 0) {
      setCustomerCity(activeCities[0].name);
    }
  }, [activeCities, customerCity]);

  // Auto-link logged-in subscriber when activeStudent exists
  useEffect(() => {
    if (!open || !activeStudent?.id) return;
    const cleanId = normalizeDigits(String(activeStudent.id || '')).trim();
    if (!cleanId) return;
    const stLow = String(activeStudent.status || '').trim().toLowerCase();
    const isDisabled = ['معطل', 'معطّل', 'لا', 'no', 'false', 'disabled', '0'].includes(stLow);
    const localAddr = getLocalSubscriberAddress(cleanId);
    const localUsed = countSubscriberDiscountOrders(orders, cleanId);

    setSubscriberIdInput(cleanId);
    if (activeStudent.name) setCustomerName(activeStudent.name);
    if (localAddr?.city) setCustomerCity(resolveCanonicalCityName(localAddr.city));
    if (localAddr?.address) {
      setCustomerAddress(localAddr.address);
      setUseCustomAddress(false);
    }

    setVerifiedSubscriber((prev) =>
      prev && prev.id === cleanId
        ? { ...prev, usedCount: Math.max(prev.usedCount, localUsed) }
        : {
            id: cleanId,
            name: String(activeStudent.name || ''),
            phone: '',
            telegramUsername: '',
            lineId: '',
            savedCity: resolveCanonicalCityName(localAddr?.city),
            savedAddress: localAddr?.address || '',
            usedCount: localUsed,
            valid: !isDisabled,
            statusKind: isDisabled ? 'disabled' : 'auto_linked',
          }
    );

    let cancelled = false;
    verifyStoreSubscriberInSheets(webhookUrl, cleanId, registrants)
      .then((res) => {
        if (cancelled) return;
        const savedCity = resolveCanonicalCityName(res.savedCity);
        const savedAddress = String(res.savedAddress || '').trim();
        const effectiveUsed = Math.max(
          Number(res.subscriberUsedCount) || 0,
          countSubscriberDiscountOrders(orders, cleanId)
        );
        const effValid = res.found ? res.valid : !isDisabled;
        setVerifiedSubscriber({
          id: res.studentId || cleanId,
          name: res.studentName || activeStudent.name || '',
          phone: res.phone || '',
          telegramUsername: res.telegramUsername || '',
          lineId: res.lineId || '',
          savedCity: savedCity || resolveCanonicalCityName(localAddr?.city),
          savedAddress: savedAddress || localAddr?.address || '',
          usedCount: effectiveUsed,
          valid: effValid,
          statusKind: res.found
            ? res.valid
              ? 'verified'
              : 'disabled'
            : isDisabled
            ? 'disabled'
            : 'auto_linked',
        });
        if (res.phone) setCustomerPhone(res.phone);
        if (savedCity) setCustomerCity(savedCity);
        if (savedAddress) {
          setCustomerAddress(savedAddress);
          setUseCustomAddress(false);
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [open, activeStudent?.id, activeStudent?.name, activeStudent?.status, webhookUrl]);

  // Prefill from saved guest profile when opening drawer for non-subscribers
  useEffect(() => {
    if (!open || activeStudent?.id || verifiedSubscriber?.valid) return;
    if (customerName.trim() || customerPhone.trim() || customerAddress.trim()) return;
    const guest = getLocalStoreGuestProfile();
    if (!guest) return;
    if (guest.name) setCustomerName(guest.name);
    if (guest.phone) setCustomerPhone(guest.phone);
    if (guest.city) setCustomerCity(resolveCanonicalCityName(guest.city));
    if (guest.address) setCustomerAddress(guest.address);
    if (Array.isArray(guest.selectedChannels) && guest.selectedChannels.length > 0) {
      setSelectedChannels(guest.selectedChannels);
    }
    if (guest.channelValues) setChannelValues(guest.channelValues);
    if (guest.name || guest.phone || guest.address) {
      setGuestPrefilled(true);
    }
  }, [open, activeStudent?.id, verifiedSubscriber?.valid]);

  useEffect(() => {
    const tg = (
      window as unknown as {
        Telegram?: {
          WebApp?: {
            initDataUnsafe?: { user?: { first_name?: string; last_name?: string; username?: string } };
          };
        };
      }
    ).Telegram?.WebApp;
    const u = tg?.initDataUnsafe?.user;
    if (u) {
      if (!customerName) {
        const fullName = [u.first_name, u.last_name].filter(Boolean).join(' ').trim();
        if (fullName) setCustomerName(fullName);
      }
      if (u.username && !channelValues.telegram) {
        setSelectedChannels((prev) => (prev.includes('telegram') ? prev : [...prev, 'telegram']));
        setChannelValues((prev) => ({ ...prev, telegram: `@${u.username}` }));
      }
    }
  }, [customerName, channelValues.telegram]);

  const nowMs = Date.now();

  const evalCartItems = useMemo<DiscountEvalCartItem[]>(
    () =>
      items.map((x) => ({
        product_id: x.product.id,
        line_total:
          resolveCartEntryUnitPrice(x.product, x.variant, x.custom_text, nowMs, x.custom_fee) * x.qty,
      })),
    [items, nowMs]
  );

  const subtotal = useMemo(
    () => evalCartItems.reduce((sum, x) => sum + x.line_total, 0),
    [evalCartItems]
  );

  const activeCouponEval = useMemo(() => {
    if (!appliedCoupon) return null;
    return evaluateStoreCoupon(
      coupons,
      appliedCoupon.code,
      subtotal,
      settings.currency,
      evalCartItems,
      lang,
      settings
    );
  }, [appliedCoupon, coupons, subtotal, settings, evalCartItems, lang]);

  const activeCouponDiscount =
    activeCouponEval && activeCouponEval.valid ? activeCouponEval.discount : 0;

  const effectiveSubscriberUsedCount = useMemo(() => {
    if (!verifiedSubscriber?.id) return 0;
    return Math.max(
      verifiedSubscriber.usedCount || 0,
      countSubscriberDiscountOrders(orders, verifiedSubscriber.id)
    );
  }, [verifiedSubscriber?.id, verifiedSubscriber?.usedCount, orders]);

  const activeSubscriberDiscountEval = useMemo(() => {
    if (!verifiedSubscriber?.valid) {
      return { valid: false, discount: 0, freeShipping: false, eligibleSubtotal: 0, message: '' };
    }
    return evaluateSubscriberDiscount(
      subDiscountCfg,
      subtotal,
      settings.currency,
      true,
      effectiveSubscriberUsedCount,
      evalCartItems,
      lang,
      settings
    );
  }, [verifiedSubscriber, subDiscountCfg, subtotal, settings, effectiveSubscriberUsedCount, evalCartItems, lang]);

  const activeSubscriberDiscount = activeSubscriberDiscountEval.valid
    ? activeSubscriberDiscountEval.discount
    : 0;

  const couponGrantedFreeShipping = Boolean(
    activeCouponEval?.valid && activeCouponEval.freeShipping
  );
  const subscriberGrantedFreeShipping = Boolean(
    activeSubscriberDiscountEval.valid && activeSubscriberDiscountEval.freeShipping
  );

  const verifiedSubscriberMessage = useMemo(() => {
    if (!verifiedSubscriber) return '';
    const subName = verifiedSubscriber.name || activeStudent?.name || '';
    switch (verifiedSubscriber.statusKind) {
      case 'verified':
        return `${tUi('subscriber_welcome_prefix')} ${subName} — ${tUi('subscriber_verified_ok')}`;
      case 'auto_linked':
        return `${tUi('subscriber_welcome_prefix')} ${subName} — ${tUi('subscriber_auto_linked_msg')}`;
      case 'disabled':
        return tUi('subscriber_disabled_err');
      case 'enter_id':
        return tUi('subscriber_enter_id_err');
      case 'not_found':
      default:
        return tUi('subscriber_not_found_err');
    }
  }, [verifiedSubscriber, activeStudent?.name, lang, settings.ui_translations_json]);

  const combinedDiscount = Math.min(subtotal, activeCouponDiscount + activeSubscriberDiscount);

  const selectedCityZone = useMemo(
    () => findStoreCityZone(activeCities, customerCity),
    [activeCities, customerCity]
  );
  const cityFee = selectedCityZone ? selectedCityZone.delivery_fee : settings.default_delivery_fee;
  const effectiveFreeMin =
    selectedCityZone && selectedCityZone.free_shipping_min > 0
      ? selectedCityZone.free_shipping_min
      : settings.free_shipping_min;

  const shippingCalc = useMemo(
    () =>
      calculateStoreCartShipping(
        items.map((x) => ({
          line_total:
            resolveCartEntryUnitPrice(x.product, x.variant, x.custom_text, nowMs, x.custom_fee) * x.qty,
          free_shipping: Boolean(x.product.free_shipping),
        })),
        cityFee,
        effectiveFreeMin
      ),
    [items, cityFee, effectiveFreeMin, nowMs]
  );
  const deliveryFee =
    couponGrantedFreeShipping || subscriberGrantedFreeShipping ? 0 : shippingCalc.deliveryFee;

  const total = Math.max(0, subtotal - combinedDiscount + deliveryFee);

  const tgHandle = (settings.telegram_username || botUsername || '').replace(/^@/, '').trim();
  const lineHref = buildLineContactUrl(settings.line_url);

  if (!open) return null;

  const handleApplyCoupon = (): boolean => {
    const res = evaluateStoreCoupon(
      coupons,
      couponInput,
      subtotal,
      settings.currency,
      evalCartItems,
      lang,
      settings
    );
    if (res.valid) {
      setAppliedCoupon({ code: res.normalizedCode, discount: res.discount });
      setCouponMessage(res.message);
      return true;
    } else {
      setAppliedCoupon(null);
      setCouponMessage(res.message);
      return false;
    }
  };

  const handleVerifySubscriber = async (overrideId?: string): Promise<boolean> => {
    const clean = normalizeDigits(overrideId ?? subscriberIdInput).trim();
    if (!clean) {
      setVerifiedSubscriber({
        id: '',
        name: '',
        phone: '',
        telegramUsername: '',
        lineId: '',
        savedCity: '',
        savedAddress: '',
        usedCount: 0,
        valid: false,
        statusKind: 'enter_id',
      });
      return false;
    }

    setVerifyingSubscriber(true);
    try {
      let localList: StudentRegistrant[] | undefined = registrants;
      if (!localList || localList.length === 0) {
        try {
          const cached = localStorage.getItem('faseeh_cached_registrants');
          if (cached) localList = JSON.parse(cached);
        } catch {}
      }

      const res = await verifyStoreSubscriberInSheets(webhookUrl, clean, localList);
      const savedCity = resolveCanonicalCityName(res.savedCity);
      const savedAddress = String(res.savedAddress || '').trim();
      const usedCount = Math.max(
        Number(res.subscriberUsedCount) || 0,
        countSubscriberDiscountOrders(orders, res.studentId || clean)
      );
      setVerifiedSubscriber({
        id: res.studentId,
        name: res.studentName,
        phone: res.phone,
        telegramUsername: res.telegramUsername,
        lineId: res.lineId,
        savedCity,
        savedAddress,
        usedCount,
        valid: res.valid,
        statusKind: res.valid ? 'verified' : res.found ? 'disabled' : 'not_found',
      });

      if (res.valid) {
        if (res.studentName) setCustomerName(res.studentName);
        if (res.phone) setCustomerPhone(res.phone);
        if (res.telegramUsername) {
          setSelectedChannels((prev) => (prev.includes('telegram') ? prev : [...prev, 'telegram']));
          setChannelValues((prev) => ({
            ...prev,
            telegram: prev.telegram || res.telegramUsername,
          }));
        }
        if (res.lineId) {
          setSelectedChannels((prev) => (prev.includes('line') ? prev : [...prev, 'line']));
          setChannelValues((prev) => ({
            ...prev,
            line: prev.line || res.lineId,
          }));
        }
        if (savedCity || savedAddress) {
          if (savedCity) setCustomerCity(savedCity);
          if (savedAddress) setCustomerAddress(savedAddress);
          setUseCustomAddress(false);
        } else {
          setUseCustomAddress(true);
        }
      }
      return res.valid;
    } finally {
      setVerifyingSubscriber(false);
    }
  };

  // Auto-apply typed coupon & verify typed subscriber ID when clicking Proceed
  const handleProceedToCheckout = async () => {
    if (proceedBusy) return;
    setProceedBusy(true);
    try {
      const trimmedCoupon = couponInput.trim().toUpperCase();
      if (trimmedCoupon && trimmedCoupon !== appliedCoupon?.code) {
        const okCoupon = handleApplyCoupon();
        if (!okCoupon) return;
      }

      const trimmedSub = normalizeDigits(subscriberIdInput).trim();
      if (trimmedSub && (!verifiedSubscriber?.valid || verifiedSubscriber.id !== trimmedSub)) {
        const okSub = await handleVerifySubscriber(trimmedSub);
        if (!okSub) return;
      }

      setErrorMsg('');
      setStep('checkout');
    } finally {
      setProceedBusy(false);
    }
  };

  const toggleContactChannel = (ch: StoreOrderContactChannelType) => {
    setSelectedChannels((prev) =>
      prev.includes(ch) ? prev.filter((item) => item !== ch) : [...prev, ch]
    );
  };

  const handleClearGuestPrefill = () => {
    clearLocalStoreGuestProfile();
    setCustomerName('');
    setCustomerPhone('');
    setCustomerAddress('');
    setSelectedChannels(['line']);
    setChannelValues({});
    setGuestPrefilled(false);
  };

  const handleClose = () => {
    setReceiptModalOpen(false);
    if (step === 'receipt') {
      setStep('cart');
      setReceipt(null);
    }
    onClose();
  };

  const handleSubmitOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || items.length === 0) return;

    setErrorMsg('');
    const isSub = Boolean(verifiedSubscriber?.valid);

    const finalName = isSub
      ? (verifiedSubscriber?.name || customerName || '').trim()
      : customerName.trim();

    if (!finalName || finalName.length < 2) {
      setErrorMsg(
        lang === 'th'
          ? 'กรุณากรอกชื่อ-นามสกุลให้ถูกต้อง'
          : lang === 'en'
          ? 'Please enter your full name.'
          : 'يرجى كتابة الاسم الكامل بشكل صحيح.'
      );
      return;
    }

    const rawPhoneCandidate = isSub ? verifiedSubscriber?.phone || customerPhone : customerPhone;
    const phoneCheck = validatePhoneStrict(rawPhoneCandidate);
    if ((!isSub || !verifiedSubscriber?.phone) && !phoneCheck.valid) {
      setErrorMsg(
        lang === 'th'
          ? 'กรุณากรอกเบอร์โทรศัพท์ที่ถูกต้อง (9–15 หลัก ขึ้นต้นด้วย 0 หรือ +)'
          : lang === 'en'
          ? 'Please enter a valid phone number (9–15 digits, keeping leading 0 or +).'
          : 'رقم الجوال غير صحيح — يرجى إدخال رقم حقيقي من 9 إلى 15 رقماً (يُحفظ الصفر تلقائياً).'
      );
      return;
    }
    const finalPhone = phoneCheck.valid
      ? phoneCheck.cleaned
      : normalizeDigits(rawPhoneCandidate || '').trim();

    const cleanedChannels: Partial<Record<StoreOrderContactChannelType, string>> = {};
    if (isSub) {
      if (verifiedSubscriber?.lineId) cleanedChannels.line = verifiedSubscriber.lineId;
      if (verifiedSubscriber?.telegramUsername) {
        cleanedChannels.telegram = verifiedSubscriber.telegramUsername;
      }
      selectedChannels.forEach((ch) => {
        const val = String(channelValues[ch] || '').trim();
        if (val && !cleanedChannels[ch]) cleanedChannels[ch] = val;
      });
    } else {
      selectedChannels.forEach((ch) => {
        const val = String(channelValues[ch] || '').trim();
        if (val) cleanedChannels[ch] = val;
      });
      if (Object.keys(cleanedChannels).length === 0) {
        setErrorMsg(tUi('contact_channel_required_err'));
        return;
      }
    }

    const finalCity =
      resolveCanonicalCityName(customerCity) ||
      (isSub && verifiedSubscriber?.savedCity ? resolveCanonicalCityName(verifiedSubscriber.savedCity) : '') ||
      activeCities[0]?.name ||
      'بانكوك';
    const finalAddress =
      isSub && !useCustomAddress && verifiedSubscriber?.savedAddress
        ? verifiedSubscriber.savedAddress
        : customerAddress.trim();

    if (!finalAddress) {
      setErrorMsg(
        lang === 'th'
          ? 'กรุณากรอกที่อยู่จัดส่ง'
          : lang === 'en'
          ? 'Please enter your shipping address.'
          : 'يرجى كتابة العنوان التفصيلي للتوصيل.'
      );
      return;
    }

    setSubmitting(true);
    try {
      const res = await createStoreOrderInSheets(webhookUrl, {
        customer_name: finalName,
        customer_phone: finalPhone,
        customer_city: finalCity,
        customer_address: finalAddress,
        telegram_username: cleanedChannels.telegram || verifiedSubscriber?.telegramUsername || '',
        payment_method: 'direct_contact',
        coupon_code: appliedCoupon?.code || '',
        subscriber_id: isSub ? verifiedSubscriber!.id : '',
        subscriber_verified: isSub,
        subscriber_used_count: effectiveSubscriberUsedCount,
        contact_channels: cleanedChannels,
        notes: notes.trim(),
        items: items.map((x) => ({
          product_id: x.product.id,
          variant: x.variant,
          ...(x.custom_text ? { custom_text: x.custom_text } : {}),
          ...(x.custom_fee !== undefined ? { custom_fee: x.custom_fee } : {}),
          qty: x.qty,
        })),
        storeData,
      });

      if (!res.success || !res.order) {
        setErrorMsg(
          res.error ||
            (lang === 'th'
              ? 'ไม่สามารถส่งคำสั่งซื้อได้ในขณะนี้'
              : lang === 'en'
              ? 'Unable to place order right now, please try again.'
              : 'تعذر إرسال الطلب حالياً، يرجى المحاولة مرة أخرى.')
        );
        return;
      }

      if (isSub && verifiedSubscriber) {
        const appliedSubDisc = (res.order.subscriber_discount || 0) > 0;
        setVerifiedSubscriber((prev) =>
          prev
            ? {
                ...prev,
                savedCity: finalCity,
                savedAddress: finalAddress,
                usedCount: appliedSubDisc ? prev.usedCount + 1 : prev.usedCount,
              }
            : prev
        );
      } else {
        saveLocalStoreGuestProfile({
          name: finalName,
          phone: finalPhone,
          city: finalCity,
          address: finalAddress,
          selectedChannels,
          channelValues: cleanedChannels,
          updatedAt: new Date().toISOString(),
        });
      }

      setReceipt(res.order);
      setTgNotified(Boolean(res.telegramNotified));
      onOrderCreated(res.order, res.updatedStoreData);
      onClearCart();
      setAppliedCoupon(null);
      setCouponMessage('');
      setCouponInput('');
      setStep('receipt');
    } finally {
      setSubmitting(false);
    }
  };

  const selectedCityDisplayName = selectedCityZone
    ? getLocalizedStoreCityName(selectedCityZone, lang)
    : findStoreCityZone(cities, customerCity)
    ? getLocalizedStoreCityName(findStoreCityZone(cities, customerCity)!, lang)
    : customerCity;

  const receiptCityZone = receipt ? findStoreCityZone(cities, receipt.customer_city) : undefined;
  const receiptCityDisplay = receiptCityZone
    ? getLocalizedStoreCityName(receiptCityZone, lang)
    : receipt?.customer_city || '';

  return (
    <div
      className="fixed inset-0 z-[95] flex justify-end bg-slate-950/60 backdrop-blur-xs"
      dir={lang === 'ar' ? 'rtl' : 'ltr'}
      onClick={handleClose}
    >
      <div
        className="flex h-full w-full max-w-md flex-col bg-white shadow-2xl border-r border-slate-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 bg-white">
          <div className="flex items-center gap-2.5">
            <ShoppingCart className="h-5 w-5 text-emerald-800" />
            <h2 className="text-base font-extrabold text-slate-900">
              {step === 'cart'
                ? `${tUi('cart_label')} (${items.reduce((s, x) => s + x.qty, 0)})`
                : step === 'checkout'
                ? tUi('checkout_title')
                : tUi('receipt_title')}
            </h2>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="rounded-xl p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
            aria-label={tUi('close_label')}
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 bg-[#F8FAF9]">
          {step === 'receipt' && receipt ? (
            <div className="space-y-4 py-2">
              <div className="flex flex-col items-center text-center space-y-2">
                <CheckCircle2 className="h-14 w-14 text-emerald-700" />
                <h3 className="text-xl font-extrabold text-slate-900">
                  {tUi('receipt_success_heading')}
                </h3>
                <p className="text-sm text-slate-600">
                  {tUi('ref_number_label')}{' '}
                  <span className="font-mono font-extrabold text-slate-900 select-all">
                    {receipt.id}
                  </span>
                </p>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-2.5 text-sm shadow-xs">
                <div className="flex justify-between">
                  <span className="text-slate-500">{tUi('customer_label')}</span>
                  <span className="font-bold text-slate-900">{receipt.customer_name}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">{tUi('buyer_type_label')}</span>
                  <span className="font-bold text-emerald-800">
                    {receipt.subscriber_id
                      ? `${tUi('buyer_subscriber_badge')} (#${receipt.subscriber_id})`
                      : tUi('buyer_visitor_badge')}
                  </span>
                </div>
                {receipt.customer_phone && (
                  <div className="flex justify-between">
                    <span className="text-slate-500">{tUi('phone_label')}</span>
                    <span className="tabular-nums font-bold text-slate-900" dir="ltr">
                      {receipt.customer_phone}
                    </span>
                  </div>
                )}
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500 shrink-0">{tUi('city_label')}</span>
                  <span className="font-bold text-slate-900 text-end">
                    {receiptCityDisplay}
                  </span>
                </div>
                {receipt.customer_address && (
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500 shrink-0">{tUi('detail_address_label')}</span>
                    <span className="font-semibold text-slate-800 text-end break-words">
                      {receipt.customer_address}
                    </span>
                  </div>
                )}
                {receipt.contact_channels && Object.keys(receipt.contact_channels).length > 0 && (
                  <div className="flex justify-between gap-2 text-xs pt-1 border-t border-slate-100">
                    <span className="text-slate-500 shrink-0">{tUi('contact_channels_title')}</span>
                    <span className="font-bold text-slate-800 text-end" dir="ltr">
                      {Object.entries(receipt.contact_channels)
                        .map(([k, v]) => `${k.toUpperCase()}: ${v}`)
                        .join(' · ')}
                    </span>
                  </div>
                )}

                {/* Full Itemized Breakdown */}
                <div className="border-t border-slate-100 pt-2.5 space-y-1.5">
                  {receipt.items.map((it, idx) => (
                    <div key={idx} className="text-xs space-y-0.5">
                      <div className="flex justify-between text-slate-800">
                        <span className="font-semibold">
                          {it.name} {it.variant ? `(${it.variant})` : ''} × {it.qty}
                        </span>
                        <span className="font-bold tabular-nums shrink-0">
                          {it.line_total} {settings.currency}
                        </span>
                      </div>
                      {it.custom_text && (
                        <p className="text-[11px] font-bold text-teal-800 flex items-center gap-1">
                          <PenLine className="w-3 h-3 shrink-0" />
                          <span>{it.custom_text}</span>
                        </p>
                      )}
                    </div>
                  ))}
                </div>

                {/* Financial Totals Breakdown */}
                <div className="border-t border-slate-100 pt-2.5 space-y-1 text-xs">
                  <div className="flex justify-between text-slate-600">
                    <span>{tUi('subtotal_label')}</span>
                    <span className="tabular-nums font-bold text-slate-900">
                      {receipt.subtotal} {settings.currency}
                    </span>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span>{tUi('delivery_fee_label')}</span>
                    <span className="tabular-nums font-bold text-slate-900">
                      {receipt.delivery_fee === 0
                        ? tUi('free_label')
                        : `${receipt.delivery_fee} ${settings.currency}`}
                    </span>
                  </div>
                  {receipt.discount_amount > 0 && (
                    <div className="flex justify-between text-emerald-700 font-bold">
                      <span>
                        {tUi('coupon_discount_label')} ({receipt.coupon_code})
                      </span>
                      <span className="tabular-nums">
                        -{receipt.discount_amount} {settings.currency}
                      </span>
                    </div>
                  )}
                  {(receipt.subscriber_discount || 0) > 0 && (
                    <div className="flex justify-between text-emerald-700 font-bold">
                      <span>{tUi('subscriber_discount_applied_label')}</span>
                      <span className="tabular-nums">
                        -{receipt.subscriber_discount} {settings.currency}
                      </span>
                    </div>
                  )}
                </div>

                <div className="flex justify-between border-t border-slate-200 pt-2.5 text-base">
                  <span className="font-extrabold text-slate-900">{tUi('total_label')}</span>
                  <span className="font-extrabold text-emerald-900 tabular-nums">
                    {receipt.total} {settings.currency}
                  </span>
                </div>
              </div>

              <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-xs text-emerald-950 font-semibold leading-relaxed">
                {tUi('order_direct_confirm_msg')}
                {tgNotified && (
                  <span className="block mt-1 text-emerald-800">{tUi('order_tg_notified')}</span>
                )}
              </div>

              <div className="grid grid-cols-1 gap-2.5">
                <button
                  type="button"
                  onClick={() => setReceiptModalOpen(true)}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 hover:bg-slate-800 px-5 py-3 text-sm font-extrabold text-white transition-colors cursor-pointer"
                >
                  <FileText className="h-4 w-4" />
                  <span>
                    {lang === 'th'
                      ? 'ดูและดาวน์โหลดใบเสร็จ (PDF / รูปภาพ)'
                      : lang === 'en'
                      ? 'View & Download Invoice (PDF / Image)'
                      : 'عرض وتحميل الفاتورة (PDF / صورة)'}
                  </span>
                </button>

                {tgHandle && (
                  <a
                    href={`https://t.me/${tgHandle}?text=${encodeURIComponent(
                      `Order ${receipt.id} · ${receipt.total} ${settings.currency}`
                    )}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-sky-600 px-5 py-3 text-sm font-extrabold text-white hover:bg-sky-700 transition-colors"
                  >
                    <MessageCircle className="h-4 w-4" />
                    <span>{tUi('tg_follow_order_btn')}</span>
                  </a>
                )}

                {lineHref && (
                  <a
                    href={lineHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#06C755] hover:bg-[#05b34c] px-5 py-3 text-sm font-extrabold text-white transition-colors"
                  >
                    <MessageCircle className="h-4 w-4" />
                    <span>{tUi('line_follow_order_btn')}</span>
                  </a>
                )}
              </div>

              <button
                type="button"
                onClick={handleClose}
                className="w-full rounded-xl border border-slate-300 bg-white py-2.5 text-sm font-extrabold text-slate-800 hover:bg-slate-50 cursor-pointer"
              >
                {tUi('continue_shopping_btn')}
              </button>
            </div>
          ) : items.length === 0 ? (
            <div className="flex h-64 flex-col items-center justify-center text-center space-y-3">
              <ShoppingCart className="h-12 w-12 text-slate-300" />
              <p className="text-sm font-bold text-slate-500">{tUi('cart_empty')}</p>
            </div>
          ) : step === 'cart' ? (
            <div className="space-y-4">
              <div className="space-y-3">
                {items.map((item) => {
                  const unitPrice = resolveCartEntryUnitPrice(
                    item.product,
                    item.variant,
                    item.custom_text,
                    nowMs,
                    item.custom_fee
                  );
                  const prodName = getLocalizedStoreProductName(item.product, lang);
                  const matchedVar = parseProductVariants(item.product.variants).find(
                    (v) => v.label === item.variant
                  );
                  const variantDisplay = matchedVar
                    ? getLocalizedStoreVariantLabel(matchedVar, lang)
                    : item.variant;
                  const thumbUrl = matchedVar?.image_url?.trim() || item.product.image_url;
                  return (
                    <div
                      key={item.key}
                      className="flex gap-3 rounded-2xl border border-slate-200 bg-white p-3 shadow-xs"
                    >
                      <div className="w-16 h-16 rounded-xl overflow-hidden border border-slate-200 shrink-0 bg-white">
                        <StoreImage
                          src={thumbUrl}
                          alt={prodName}
                          aspectClass="w-full h-full"
                          fitMode="contain"
                          preserveAnimation={resolveProductPreserveAnimation(item.product)}
                        />
                      </div>
                      <div className="flex-1 min-w-0 space-y-1">
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="text-xs font-extrabold text-slate-900 truncate">
                            {prodName}
                          </h3>
                          <button
                            type="button"
                            onClick={() => onRemoveItem(item.key)}
                            className="text-slate-400 hover:text-rose-600 cursor-pointer p-0.5"
                            aria-label="Remove"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                        {variantDisplay && (
                          <p className="text-[11px] text-slate-500 font-semibold">
                            {variantDisplay}
                          </p>
                        )}
                        {item.product.free_shipping && (
                          <p className="text-[10px] font-extrabold text-teal-800 inline-flex items-center gap-1">
                            <Truck className="w-3 h-3 shrink-0" />
                            <span>{tUi('free_shipping_included_badge')}</span>
                          </p>
                        )}
                        {item.custom_text && (
                          <p className="text-[11px] font-bold text-teal-800 inline-flex items-center gap-1 break-words">
                            <PenLine className="w-3 h-3 shrink-0" />
                            <span>{item.custom_text}</span>
                          </p>
                        )}
                        <div className="flex items-center justify-between pt-1">
                          <div className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-50">
                            <button
                              type="button"
                              onClick={() => onUpdateQty(item.key, item.qty - 1)}
                              className="px-2 py-1 text-slate-700 hover:bg-slate-200/70 cursor-pointer"
                              aria-label={tUi('decrease_qty')}
                            >
                              <Minus className="h-3 w-3" />
                            </button>
                            <span className="px-2.5 text-xs font-extrabold tabular-nums">
                              {item.qty}
                            </span>
                            <button
                              type="button"
                              onClick={() => onUpdateQty(item.key, item.qty + 1)}
                              className="px-2 py-1 text-slate-700 hover:bg-slate-200/70 cursor-pointer"
                              aria-label={tUi('increase_qty')}
                            >
                              <Plus className="h-3 w-3" />
                            </button>
                          </div>
                          <span className="text-xs font-extrabold text-emerald-900 tabular-nums">
                            {unitPrice * item.qty} {settings.currency}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Coupon Box */}
              <div className="rounded-2xl border border-slate-200 bg-white p-3.5 space-y-2 shadow-xs">
                <label className="text-xs font-extrabold text-slate-700 flex items-center gap-1.5">
                  <Tag className="h-3.5 w-3.5 text-amber-600" />
                  <span>{tUi('coupon_question')}</span>
                </label>
                <div className="flex gap-2">
                  <input
                    dir="ltr"
                    value={couponInput}
                    onChange={(e) => setCouponInput(e.target.value)}
                    placeholder="FASEEH10"
                    className="flex-1 rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-mono uppercase focus:border-emerald-700 focus:bg-white focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleApplyCoupon}
                    className="rounded-xl bg-slate-900 hover:bg-emerald-900 px-3.5 py-2 text-xs font-extrabold text-white cursor-pointer"
                  >
                    {tUi('coupon_apply')}
                  </button>
                </div>
                {(activeCouponEval?.message || couponMessage) && (
                  <p
                    className={`text-xs font-bold ${
                      activeCouponEval?.valid || activeCouponDiscount > 0
                        ? 'text-emerald-700'
                        : 'text-rose-700'
                    }`}
                  >
                    {appliedCoupon && activeCouponEval ? activeCouponEval.message : couponMessage}
                  </p>
                )}
              </div>

              {/* Subscriber Identity Card (Logged-in Student: Auto-linked) OR Manual Verification Box (Visitor) */}
              {activeStudent?.id ? (
                <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-3.5 space-y-1.5 shadow-xs">
                  <div className="flex items-center justify-between gap-2 text-xs font-extrabold text-emerald-950">
                    <span className="inline-flex items-center gap-1.5">
                      <BadgeCheck className="h-4 w-4 text-emerald-700 shrink-0" />
                      <span>
                        {verifiedSubscriber?.name || activeStudent.name} (#{activeStudent.id})
                      </span>
                    </span>
                    <span className="text-[11px] font-bold text-emerald-800">
                      {tUi('buyer_subscriber_badge')}
                    </span>
                  </div>
                  {verifiedSubscriber && (
                    <p
                      className={`text-xs font-bold ${
                        verifiedSubscriber.valid ? 'text-emerald-800' : 'text-rose-700'
                      }`}
                    >
                      {verifiedSubscriberMessage}
                    </p>
                  )}
                  {verifiedSubscriber?.valid && subDiscountCfg.enabled && (
                    <p
                      className={`text-[11px] font-bold ${
                        activeSubscriberDiscountEval.valid ? 'text-emerald-700' : 'text-amber-700'
                      }`}
                    >
                      {activeSubscriberDiscountEval.message}
                    </p>
                  )}
                </div>
              ) : (
                <div className="rounded-2xl border border-emerald-200/80 bg-emerald-50/40 p-3.5 space-y-2 shadow-xs">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-extrabold text-emerald-950 flex items-center gap-1.5">
                      <BadgeCheck className="h-4 w-4 text-emerald-700" />
                      <span>{tUi('subscriber_question')}</span>
                    </label>
                    {verifiedSubscriber?.valid && (
                      <button
                        type="button"
                        onClick={() => {
                          setVerifiedSubscriber(null);
                          setSubscriberIdInput('');
                          setUseCustomAddress(true);
                        }}
                        className="text-[11px] font-bold text-slate-500 hover:text-rose-600 cursor-pointer"
                      >
                        {tUi('close_label')}
                      </button>
                    )}
                  </div>
                  <div className="flex gap-2">
                    <input
                      dir="ltr"
                      value={subscriberIdInput}
                      onChange={(e) => setSubscriberIdInput(e.target.value)}
                      placeholder={tUi('subscriber_id_placeholder')}
                      className="flex-1 rounded-xl border border-emerald-200 bg-white px-3 py-2 text-xs font-mono focus:border-emerald-700 focus:outline-none"
                    />
                    <button
                      type="button"
                      disabled={verifyingSubscriber}
                      onClick={() => handleVerifySubscriber()}
                      className="rounded-xl bg-emerald-800 hover:bg-emerald-900 px-3.5 py-2 text-xs font-extrabold text-white cursor-pointer inline-flex items-center gap-1.5 disabled:opacity-60"
                    >
                      {verifyingSubscriber && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                      <span>{tUi('subscriber_verify_btn')}</span>
                    </button>
                  </div>
                  {verifiedSubscriber && (
                    <div className="space-y-1">
                      <p
                        className={`text-xs font-bold ${
                          verifiedSubscriber.valid ? 'text-emerald-800' : 'text-rose-700'
                        }`}
                      >
                        {verifiedSubscriberMessage}
                      </p>
                      {verifiedSubscriber.valid && subDiscountCfg.enabled && (
                        <p
                          className={`text-[11px] font-bold ${
                            activeSubscriberDiscountEval.valid ? 'text-emerald-700' : 'text-amber-700'
                          }`}
                        >
                          {activeSubscriberDiscountEval.message}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Delivery Zone Preview inside Cart for Shipping Clarity */}
              {activeCities.length > 0 && (
                <div className="rounded-2xl border border-slate-200 bg-white p-3.5 space-y-1.5 shadow-xs">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <label className="font-extrabold text-slate-700 flex items-center gap-1.5">
                      <MapPin className="h-3.5 w-3.5 text-emerald-700 shrink-0" />
                      <span>{tUi('delivery_city_label')}</span>
                    </label>
                    {effectiveFreeMin > 0 && (
                      <span className="text-[11px] font-bold text-emerald-800 tabular-nums">
                        {lang === 'th'
                          ? `ส่งฟรีเมื่อครบ ${effectiveFreeMin} ${settings.currency}`
                          : lang === 'en'
                          ? `Free ≥ ${effectiveFreeMin} ${settings.currency}`
                          : `شحن مجاني من ${effectiveFreeMin} ${settings.currency}`}
                      </span>
                    )}
                  </div>
                  <select
                    value={customerCity}
                    onChange={(e) => setCustomerCity(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-900 focus:border-emerald-700 focus:bg-white focus:outline-none"
                  >
                    {activeCities.map((c) => (
                      <option key={c.id} value={c.name}>
                        {getLocalizedStoreCityName(c, lang)} ({c.delivery_fee} {settings.currency} ·{' '}
                        {getLocalizedStoreCityDays(c, lang)})
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          ) : (
            <form id="store-checkout-form" onSubmit={handleSubmitOrder} className="space-y-4">
              {errorMsg && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-bold text-rose-800">
                  {errorMsg}
                </div>
              )}

              {/* Buyer Identity Status Banner */}
              <div
                className={`rounded-2xl border p-3.5 space-y-1.5 text-xs ${
                  verifiedSubscriber?.valid
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-950'
                    : 'border-slate-200 bg-white text-slate-700'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-extrabold">
                    {verifiedSubscriber?.valid ? (
                      <UserCheck className="w-4 h-4 text-emerald-700 shrink-0" />
                    ) : (
                      <UserRound className="w-4 h-4 text-slate-500 shrink-0" />
                    )}
                    <span>
                      {verifiedSubscriber?.valid
                        ? `${verifiedSubscriber.name} (#${verifiedSubscriber.id})`
                        : tUi('buyer_visitor_badge')}
                    </span>
                  </div>
                  {!activeStudent?.id && (
                    <button
                      type="button"
                      onClick={() => setStep('cart')}
                      className="text-[11px] font-bold text-emerald-800 underline cursor-pointer shrink-0"
                    >
                      {verifiedSubscriber?.valid
                        ? lang === 'th'
                          ? 'แก้ไข'
                          : lang === 'en'
                          ? 'Edit'
                          : 'تعديل'
                        : tUi('subscriber_verify_btn')}
                    </button>
                  )}
                </div>
                {verifiedSubscriber?.valid && (
                  <p className="text-[11px] font-semibold text-emerald-800">
                    {tUi('subscriber_verified_identity')}
                  </p>
                )}
              </div>

              {/* Phone fallback if logged-in/verified subscriber record lacks stored phone */}
              {verifiedSubscriber?.valid && !verifiedSubscriber.phone && (
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    {tUi('phone_label')}
                  </label>
                  <input
                    required
                    type="tel"
                    dir="ltr"
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    placeholder="08xxxxxxxx"
                    className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm tabular-nums focus:border-emerald-700 focus:outline-none"
                  />
                </div>
              )}

              {/* Guest Prefill Notice */}
              {!verifiedSubscriber?.valid && guestPrefilled && (
                <div className="rounded-xl border border-sky-200 bg-sky-50 px-3 py-2 flex items-center justify-between gap-2 text-[11px] font-bold text-sky-900">
                  <span>{tUi('guest_prefilled_note')}</span>
                  <button
                    type="button"
                    onClick={handleClearGuestPrefill}
                    className="text-sky-700 underline hover:text-rose-700 cursor-pointer shrink-0"
                  >
                    {tUi('clear_saved_info_btn')}
                  </button>
                </div>
              )}

              {/* Visitor-only Identity & Contact Fields (Hidden cleanly for Verified Subscribers) */}
              {!verifiedSubscriber?.valid && (
                <>
                  <div>
                    <label className="mb-1 block text-xs font-bold text-slate-700">
                      {tUi('full_name_label')}
                    </label>
                    <input
                      required
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      placeholder={tUi('full_name_placeholder')}
                      className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm focus:border-emerald-700 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-bold text-slate-700">
                      {tUi('phone_label')}
                    </label>
                    <input
                      required
                      type="tel"
                      dir="ltr"
                      value={customerPhone}
                      onChange={(e) => setCustomerPhone(e.target.value)}
                      placeholder="08xxxxxxxx"
                      className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm tabular-nums focus:border-emerald-700 focus:outline-none"
                    />
                  </div>

                  {/* Mandatory Contact Channels Picker */}
                  <div className="rounded-2xl border border-slate-200 bg-white p-3.5 space-y-2.5">
                    <div>
                      <label className="block text-xs font-extrabold text-slate-900">
                        {tUi('contact_channels_title')} *
                      </label>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        {tUi('contact_channels_hint')}
                      </p>
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {CONTACT_CHANNEL_OPTIONS.map((ch) => {
                        const checked = selectedChannels.includes(ch.id);
                        const lbl =
                          lang === 'th' ? ch.labelTh : lang === 'en' ? ch.labelEn : ch.labelAr;
                        return (
                          <button
                            key={ch.id}
                            type="button"
                            onClick={() => toggleContactChannel(ch.id)}
                            className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                              checked
                                ? 'bg-emerald-800 border-emerald-800 text-white'
                                : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                            }`}
                          >
                            {lbl}
                          </button>
                        );
                      })}
                    </div>

                    {selectedChannels.length > 0 && (
                      <div className="space-y-2 pt-1">
                        {selectedChannels.map((chId) => {
                          const meta = CONTACT_CHANNEL_OPTIONS.find((x) => x.id === chId)!;
                          const lbl =
                            lang === 'th'
                              ? meta.labelTh
                              : lang === 'en'
                              ? meta.labelEn
                              : meta.labelAr;
                          return (
                            <div key={chId} className="flex items-center gap-2">
                              <span className="w-20 text-[11px] font-extrabold text-slate-700 shrink-0">
                                {lbl}
                              </span>
                              <input
                                dir="ltr"
                                value={channelValues[chId] || ''}
                                onChange={(e) =>
                                  setChannelValues((prev) => ({
                                    ...prev,
                                    [chId]: e.target.value,
                                  }))
                                }
                                placeholder={meta.placeholder}
                                className="flex-1 rounded-xl border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs focus:border-emerald-700 focus:bg-white focus:outline-none"
                              />
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </>
              )}

              {/* Subscriber Saved Address Memory OR Standard City + Address Form */}
              {verifiedSubscriber?.valid &&
              (verifiedSubscriber.savedCity || verifiedSubscriber.savedAddress) &&
              !useCustomAddress ? (
                <div className="rounded-2xl border border-emerald-200 bg-white p-4 space-y-2 shadow-2xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-slate-900">
                      <MapPin className="w-4 h-4 text-emerald-700 shrink-0" />
                      <span>{tUi('saved_address_title')}</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => setUseCustomAddress(true)}
                      className="text-xs font-extrabold text-emerald-800 hover:underline cursor-pointer"
                    >
                      {tUi('change_address_btn')}
                    </button>
                  </div>
                  <p className="text-xs text-slate-700 font-semibold leading-relaxed">
                    {selectedCityDisplayName}
                    {verifiedSubscriber.savedAddress
                      ? ` — ${verifiedSubscriber.savedAddress}`
                      : ''}
                  </p>
                </div>
              ) : (
                <>
                  {verifiedSubscriber?.valid &&
                    (verifiedSubscriber.savedCity || verifiedSubscriber.savedAddress) && (
                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={() => {
                            if (verifiedSubscriber.savedCity) {
                              setCustomerCity(verifiedSubscriber.savedCity);
                            }
                            if (verifiedSubscriber.savedAddress) {
                              setCustomerAddress(verifiedSubscriber.savedAddress);
                            }
                            setUseCustomAddress(false);
                          }}
                          className="text-xs font-bold text-emerald-800 underline cursor-pointer"
                        >
                          {tUi('use_saved_address_btn')}
                        </button>
                      </div>
                    )}

                  <div>
                    <label className="mb-1 block text-xs font-bold text-slate-700">
                      {tUi('delivery_city_label')}
                    </label>
                    <select
                      required
                      value={customerCity}
                      onChange={(e) => setCustomerCity(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-bold text-slate-900 focus:border-emerald-700 focus:outline-none"
                    >
                      {activeCities.length > 0 ? (
                        activeCities.map((c) => (
                          <option key={c.id} value={c.name}>
                            {getLocalizedStoreCityName(c, lang)} ({c.delivery_fee}{' '}
                            {settings.currency} · {getLocalizedStoreCityDays(c, lang)})
                          </option>
                        ))
                      ) : (
                        <option value="بانكوك">
                          {lang === 'th'
                            ? `จัดส่งมาตรฐาน (${settings.default_delivery_fee} ${settings.currency})`
                            : lang === 'en'
                            ? `Standard Delivery (${settings.default_delivery_fee} ${settings.currency})`
                            : `التوصيل القياسي (${settings.default_delivery_fee} ${settings.currency})`}
                        </option>
                      )}
                    </select>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-bold text-slate-700">
                      {tUi('address_label')}
                    </label>
                    <textarea
                      required
                      rows={2}
                      value={customerAddress}
                      onChange={(e) => setCustomerAddress(e.target.value)}
                      placeholder={tUi('address_placeholder')}
                      className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm focus:border-emerald-700 focus:outline-none"
                    />
                  </div>
                </>
              )}

              <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 text-xs font-bold text-emerald-950">
                {tUi('direct_contact_payment_label')}
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  {tUi('order_notes_label')}
                </label>
                <input
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder={tUi('order_notes_placeholder')}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm focus:border-emerald-700 focus:outline-none"
                />
              </div>

              {/* PDPA Privacy Consent Notice */}
              <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-[11px] text-slate-600 leading-relaxed flex items-start gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                <span>
                  {tUi('privacy_consent_store')}{' '}
                  <button
                    type="button"
                    onClick={() => onOpenPrivacy?.()}
                    className="font-extrabold text-emerald-800 underline hover:text-emerald-950 cursor-pointer"
                  >
                    {tUi('privacy_policy_link')}
                  </button>
                  .
                </span>
              </div>
            </form>
          )}
        </div>

        {/* Footer Totals & Actions */}
        {step !== 'receipt' && items.length > 0 && (
          <div className="border-t border-slate-200 bg-white p-5 space-y-3">
            <div className="space-y-1.5 text-xs">
              <div className="flex justify-between text-slate-600">
                <span>{tUi('subtotal_label')}</span>
                <span className="tabular-nums font-bold text-slate-900">
                  {subtotal} {settings.currency}
                </span>
              </div>
              {activeCouponDiscount > 0 && (
                <div className="flex justify-between text-emerald-700 font-bold">
                  <span>
                    {tUi('coupon_discount_label')} ({appliedCoupon?.code})
                  </span>
                  <span className="tabular-nums">
                    -{activeCouponDiscount} {settings.currency}
                  </span>
                </div>
              )}
              {activeSubscriberDiscount > 0 && (
                <div className="flex justify-between text-emerald-700 font-bold">
                  <span>
                    {tUi('subscriber_discount_applied_label')} (#{verifiedSubscriber?.id})
                  </span>
                  <span className="tabular-nums">
                    -{activeSubscriberDiscount} {settings.currency}
                  </span>
                </div>
              )}
              <div className="flex justify-between text-slate-600">
                <span>
                  {tUi('delivery_fee_label')}{' '}
                  {selectedCityDisplayName ? `(${selectedCityDisplayName})` : ''}
                </span>
                <span className="tabular-nums font-bold text-slate-900">
                  {deliveryFee === 0 ? tUi('free_label') : `${deliveryFee} ${settings.currency}`}
                </span>
              </div>
              {couponGrantedFreeShipping ? (
                <p className="text-[11px] font-bold text-teal-800">
                  {tUi('free_shipping_by_coupon_note')}
                </p>
              ) : subscriberGrantedFreeShipping ? (
                <p className="text-[11px] font-bold text-teal-800">
                  {tUi('free_shipping_by_subscriber_note')}
                </p>
              ) : shippingCalc.allFreeShipping ? (
                <p className="text-[11px] font-bold text-teal-800">
                  {tUi('free_shipping_all_items_note')}
                </p>
              ) : (
                shippingCalc.remainingForFreeShipping > 0 && (
                  <p className="text-[11px] font-bold text-amber-700">
                    {tUi('free_shipping_add_prefix')} {shippingCalc.remainingForFreeShipping}{' '}
                    {settings.currency} {tUi('free_shipping_add_suffix')}
                    {selectedCityDisplayName
                      ? ` (${selectedCityDisplayName} · ${effectiveFreeMin} ${settings.currency})`
                      : ''}
                  </p>
                )
              )}
              <div className="flex justify-between border-t border-slate-200 pt-2 text-base font-extrabold text-slate-900">
                <span>{tUi('final_total_label')}</span>
                <span className="tabular-nums text-emerald-900">
                  {total} {settings.currency}
                </span>
              </div>
            </div>

            {step === 'cart' ? (
              <button
                type="button"
                disabled={proceedBusy}
                onClick={handleProceedToCheckout}
                className="w-full rounded-xl bg-emerald-800 hover:bg-emerald-900 disabled:opacity-60 py-3.5 text-sm font-extrabold text-white transition-colors cursor-pointer inline-flex items-center justify-center gap-2"
              >
                {proceedBusy && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>{tUi('proceed_checkout_btn')}</span>
              </button>
            ) : (
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setStep('cart')}
                  className="rounded-xl border border-slate-300 bg-white px-4 py-3 text-xs font-extrabold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  {tUi('back_to_cart_btn')}
                </button>
                <button
                  type="submit"
                  form="store-checkout-form"
                  disabled={submitting}
                  className="flex-1 rounded-xl bg-emerald-800 hover:bg-emerald-900 py-3 text-sm font-extrabold text-white transition-colors disabled:opacity-60 cursor-pointer"
                >
                  {submitting ? tUi('sending_order') : tUi('confirm_send_order_btn')}
                </button>
              </div>
            )}
          </div>
        )}
      </div>
      {receiptModalOpen && receipt && (
        <StoreReceiptExportModal
          order={receipt}
          settings={settings}
          cities={cities}
          webhookUrl={webhookUrl}
          botUsername={botUsername}
          allowThermalPrint={false}
          onClose={() => setReceiptModalOpen(false)}
        />
      )}
    </div>
  );
};
