import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Clock,
  Heart,
  Link2,
  MessageCircle,
  Minus,
  PenLine,
  PlayCircle,
  ShoppingCart,
  Truck,
  Plus,
  X,
} from 'lucide-react';
import type {
  StoreCartCustomSelection,
  StoreCartEntry,
  StoreCategory,
  StoreProduct,
  StoreSettings,
} from '../../bridge/types';
import { dedupeMediaUrls, extractDriveFileId } from '../../utils/mediaUrl';
import {
  buildLineContactUrl,
  buildStoreProductShareUrl,
  computeProductTotalStock,
  formatCountdownParts,
  formatCustomSelectionsSummary,
  parseProductCustomOptions,
  parseProductVariants,
  resolveCartEntryUnitPrice,
  resolveEffectiveProductPricing,
  resolveProductPreserveAnimation,
  resolveVariantAvailableStock,
  resolveVariantUnitPrice,
} from '../../utils/storeSheets';
import type { SupportedLang } from '../../bridge/translations';
import {
  getLocalizedCustomOptionLabel,
  getLocalizedCustomOptionNote,
  getLocalizedStoreCategoryName,
  getLocalizedStoreProductDesc,
  getLocalizedStoreProductName,
  getLocalizedStoreVariantLabel,
  getStoreUiText,
} from '../../utils/storeI18n';
import { StoreImage } from './StoreImage';

interface ProductModalProps {
  product: StoreProduct;
  category?: StoreCategory;
  settings: StoreSettings;
  botUsername?: string;
  lang?: SupportedLang;
  cartItems?: StoreCartEntry[];
  isFavorite: boolean;
  onToggleFavorite: (id: string) => void;
  onAddToCart: (
    product: StoreProduct,
    variant: string,
    qty: number,
    customText?: string,
    customFee?: number,
    customSelections?: StoreCartCustomSelection[],
    silentToast?: boolean
  ) => void;
  onClose: () => void;
}

function resolveEmbedVideoSource(
  rawUrl?: string
): { kind: 'iframe' | 'video'; src: string } | null {
  const s = String(rawUrl || '').trim();
  if (!s) return null;

  // YouTube
  const ytMatch = s.match(
    /(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([a-zA-Z0-9_-]{6,})/
  );
  if (ytMatch && ytMatch[1]) {
    return {
      kind: 'iframe',
      src: `https://www.youtube.com/embed/${encodeURIComponent(ytMatch[1])}?autoplay=1&rel=0`,
    };
  }

  // Vimeo
  const vimeoMatch = s.match(/vimeo\.com\/(?:video\/)?(\d+)/);
  if (vimeoMatch && vimeoMatch[1]) {
    return {
      kind: 'iframe',
      src: `https://player.vimeo.com/video/${encodeURIComponent(vimeoMatch[1])}?autoplay=1`,
    };
  }

  // Google Drive video preview
  const driveId = extractDriveFileId(s);
  if (driveId) {
    return {
      kind: 'iframe',
      src: `https://drive.google.com/file/d/${encodeURIComponent(driveId)}/preview`,
    };
  }

  // Direct video file URL (.mp4 / .webm / .mov)
  return { kind: 'video', src: s };
}

export const ProductModal: React.FC<ProductModalProps> = ({
  product,
  category,
  settings,
  botUsername,
  lang = 'ar',
  cartItems = [],
  isFavorite,
  onToggleFavorite,
  onAddToCart,
  onClose,
}) => {
  const tUi = (key: string) => getStoreUiText(settings, key, lang);

  const parsedVariants = useMemo(() => parseProductVariants(product.variants), [product.variants]);
  const parsedCustomOptions = useMemo(() => parseProductCustomOptions(product), [product]);

  const inCartQtyByVariant = useMemo(() => {
    const map = new Map<string, number>();
    cartItems.forEach((entry) => {
      const k = (entry.variant || '').trim();
      map.set(k, (map.get(k) || 0) + entry.qty);
    });
    return map;
  }, [cartItems]);

  const images = useMemo(
    () =>
      dedupeMediaUrls([
        product.image_url,
        ...(product.gallery_urls || []),
        ...parsedVariants.map((v) => v.image_url || ''),
      ]),
    [product.image_url, product.gallery_urls, parsedVariants]
  );

  const [activeImgIdx, setActiveImgIdx] = useState(0);
  const [selectedVariants, setSelectedVariants] = useState<string[]>([]);

  const [checkedCustomIds, setCheckedCustomIds] = useState<string[]>(() =>
    parsedCustomOptions.filter((o) => o.required).map((o) => o.id)
  );
  const [customInputValues, setCustomInputValues] = useState<Record<string, string>>({});
  const [customError, setCustomError] = useState('');
  const [videoOpen, setVideoOpen] = useState(false);
  const [qty, setQty] = useState(1);
  const [copiedLink, setCopiedLink] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const videoSource = useMemo(
    () => resolveEmbedVideoSource(product.video_url),
    [product.video_url]
  );

  useEffect(() => {
    setSelectedVariants([]);
    setCheckedCustomIds(parsedCustomOptions.filter((o) => o.required).map((o) => o.id));
    setCustomInputValues({});
    setCustomError('');
    setActiveImgIdx(0);
  }, [product.id]);

  const pricing = resolveEffectiveProductPricing(product, nowMs);
  useEffect(() => {
    if (!pricing.isPromoActive || pricing.endsAtMs === null) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [pricing.isPromoActive, pricing.endsAtMs]);

  useEffect(() => {
    if (!videoOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setVideoOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [videoOpen]);

  const totalProdStock = computeProductTotalStock(product);
  const outOfStock = totalProdStock <= 0;

  const builtCustomSelections = useMemo<StoreCartCustomSelection[]>(() => {
    const out: StoreCartCustomSelection[] = [];
    parsedCustomOptions.forEach((opt) => {
      if (!checkedCustomIds.includes(opt.id)) return;
      out.push({
        id: opt.id,
        label: getLocalizedCustomOptionLabel(opt, lang),
        fee: Math.max(0, Number(opt.fee) || 0),
        ...(opt.requires_input && customInputValues[opt.id]?.trim()
          ? { input_text: customInputValues[opt.id].trim() }
          : {}),
      });
    });
    return out;
  }, [parsedCustomOptions, checkedCustomIds, customInputValues, lang]);

  const customSummary = useMemo(
    () => formatCustomSelectionsSummary(builtCustomSelections, settings.currency),
    [builtCustomSelections, settings.currency]
  );

  const primaryVariant = selectedVariants[0] || '';
  const currentPrice =
    parsedVariants.length > 0 && selectedVariants.length > 1
      ? selectedVariants.reduce(
          (sum, vLabel) =>
            sum +
            resolveCartEntryUnitPrice(product, vLabel, customSummary.text, nowMs, customSummary.totalFee),
          0
        )
      : resolveCartEntryUnitPrice(
          product,
          primaryVariant,
          customSummary.text,
          nowMs,
          customSummary.totalFee
        );

  const prodName = getLocalizedStoreProductName(product, lang);
  const prodDesc = getLocalizedStoreProductDesc(product, lang);
  const catName = category
    ? getLocalizedStoreCategoryName(category, lang)
    : tUi('default_category_label');

  const countdown =
    pricing.isPromoActive && pricing.showCountdown && pricing.endsAtMs !== null
      ? formatCountdownParts(pricing.endsAtMs, nowMs)
      : null;

  const tgHandle = (settings.telegram_username || botUsername || '').replace(/^@/, '').trim();
  const tgUrl = tgHandle ? `https://t.me/${tgHandle}` : '';
  const lineUrl = buildLineContactUrl(settings.line_url);

  const handleToggleVariant = (variantLabel: string, variantImageUrl?: string) => {
    setSelectedVariants((prev) =>
      prev.includes(variantLabel)
        ? prev.filter((item) => item !== variantLabel)
        : [...prev, variantLabel]
    );
    if (customError) setCustomError('');
    if (variantImageUrl && variantImageUrl.trim()) {
      const dTarget = extractDriveFileId(variantImageUrl);
      const foundIdx = images.findIndex((u) => {
        const du = extractDriveFileId(u);
        return (du && dTarget && du === dTarget) || u === variantImageUrl.trim();
      });
      if (foundIdx >= 0) setActiveImgIdx(foundIdx);
    }
  };

  const handleAdd = () => {
    if (outOfStock) return;
    if (parsedVariants.length > 0 && selectedVariants.length === 0) {
      setCustomError(
        lang === 'th'
          ? 'กรุณาเลือกตัวเลือกสินค้าอย่างน้อย 1 รายการ'
          : lang === 'en'
          ? 'Please select at least one option.'
          : 'يرجى تحديد خيار واحد على الأقل قبل الإضافة.'
      );
      return;
    }

    for (const opt of parsedCustomOptions) {
      const isChecked = checkedCustomIds.includes(opt.id);
      if (opt.required && !isChecked) {
        setCustomError(
          lang === 'th'
            ? `กรุณาเลือกตัวเลือกบังคับ: ${getLocalizedCustomOptionLabel(opt, lang)}`
            : lang === 'en'
            ? `Required option: ${getLocalizedCustomOptionLabel(opt, lang)}`
            : `يرجى تحديد خيار التخصيص الإجباري: ${getLocalizedCustomOptionLabel(opt, lang)}`
        );
        return;
      }
      if (isChecked && opt.required && opt.requires_input && !String(customInputValues[opt.id] || '').trim()) {
        setCustomError(tUi('custom_text_required_err'));
        return;
      }
    }

    const targets = parsedVariants.length > 0 ? selectedVariants : [''];
    targets.forEach((varLabel, idx) => {
      onAddToCart(
        product,
        varLabel,
        targets.length > 1 ? 1 : qty,
        customSummary.text || undefined,
        customSummary.totalFee,
        builtCustomSelections,
        idx > 0
      );
    });
    onClose();
  };

  const handleCopyLink = () => {
    const shareUrl = buildStoreProductShareUrl(product.id);
    navigator.clipboard
      ?.writeText(shareUrl)
      .then(() => {
        setCopiedLink(true);
        window.setTimeout(() => setCopiedLink(false), 2000);
      })
      .catch(() => {});
  };

  return (
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-950/65 backdrop-blur-xs p-4 overflow-y-auto"
      dir={lang === 'ar' ? 'rtl' : 'ltr'}
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-4xl rounded-3xl border border-slate-200 bg-white shadow-2xl overflow-hidden my-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className={`absolute top-4 ${lang === 'ar' ? 'left-4' : 'right-4'} z-10 flex items-center gap-2`}
        >
          <button
            type="button"
            onClick={handleCopyLink}
            className="rounded-xl border border-slate-200 bg-white/95 px-2.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100 inline-flex items-center gap-1.5 cursor-pointer"
            title={tUi('share_product_btn')}
          >
            {copiedLink ? (
              <Check className="h-4 w-4 text-emerald-700" />
            ) : (
              <Link2 className="h-4 w-4 text-sky-700" />
            )}
            <span className="hidden sm:inline">
              {copiedLink ? tUi('copied_btn') : tUi('share_product_btn')}
            </span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-200 bg-white/95 p-2 text-slate-800 hover:bg-slate-100 cursor-pointer"
            aria-label={tUi('close_label')}
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12">
          {/* Gallery */}
          <div className="md:col-span-6 bg-slate-50 p-5 space-y-3 border-b md:border-b-0 md:border-l border-slate-200">
            <div className="relative overflow-hidden rounded-2xl border border-slate-200 bg-white">
              <StoreImage
                src={images[activeImgIdx] || product.image_url}
                alt={prodName}
                aspectClass="aspect-[4/3]"
                fitMode="contain"
                preserveAnimation={resolveProductPreserveAnimation(product)}
              />
              {pricing.isPromoActive && pricing.discountPercent > 0 && (
                <div className="absolute top-3 right-3 px-2.5 py-1 rounded-lg bg-rose-600 text-white text-xs font-extrabold shadow-xs tabular-nums">
                  -{pricing.discountPercent}%
                </div>
              )}
              {product.free_shipping && (
                <div
                  className={`absolute ${
                    pricing.isPromoActive && pricing.discountPercent > 0 ? 'top-11' : 'top-3'
                  } right-3 px-2.5 py-1 rounded-lg bg-teal-700 text-white text-[11px] font-extrabold shadow-xs inline-flex items-center gap-1`}
                >
                  <Truck className="w-3.5 h-3.5 shrink-0" />
                  <span>{tUi('free_shipping_included_badge')}</span>
                </div>
              )}
            </div>

            {(images.length > 1 || videoSource) && (
              <div className="flex gap-2 overflow-x-auto pb-1">
                {images.map((url, idx) => (
                  <button
                    key={`${url}-${idx}`}
                    type="button"
                    onClick={() => setActiveImgIdx(idx)}
                    className={`w-16 h-12 shrink-0 overflow-hidden rounded-xl border-2 cursor-pointer transition-colors bg-white ${
                      activeImgIdx === idx
                        ? 'border-emerald-800'
                        : 'border-slate-200 opacity-75 hover:opacity-100'
                    }`}
                  >
                    <StoreImage
                      src={url}
                      alt={`${prodName} ${idx + 1}`}
                      aspectClass="w-full h-full"
                      fitMode="contain"
                    />
                  </button>
                ))}
                {videoSource && (
                  <button
                    type="button"
                    onClick={() => setVideoOpen(true)}
                    className="w-16 h-12 shrink-0 rounded-xl border-2 border-emerald-300 bg-emerald-950 text-white flex flex-col items-center justify-center gap-0.5 cursor-pointer hover:bg-emerald-900 transition-colors"
                    title={tUi('watch_video_btn')}
                  >
                    <PlayCircle className="w-5 h-5 text-amber-300" />
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Details */}
          <div className="md:col-span-6 p-6 md:p-7 flex flex-col justify-between gap-5">
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 font-bold">
                <span>{catName}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono" dir="ltr">
                  {product.sku}
                </span>
                {outOfStock ? (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-rose-700 font-extrabold">{tUi('out_of_stock')}</span>
                  </>
                ) : product.stock <= 5 ? (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-amber-700 font-extrabold">
                      {tUi('low_stock_prefix')} {product.stock} {tUi('low_stock_suffix')}
                    </span>
                  </>
                ) : null}
              </div>

              <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900 leading-snug">
                {prodName}
              </h2>

              <div className="flex flex-wrap items-center gap-3">
                <span
                  className={`text-2xl font-extrabold tabular-nums ${
                    pricing.isPromoActive ? 'text-rose-700' : 'text-emerald-900'
                  }`}
                >
                  {currentPrice} {settings.currency}
                </span>
                {pricing.crossedOutPrice !== null && pricing.crossedOutPrice > currentPrice && (
                  <span className="text-sm text-slate-400 line-through tabular-nums">
                    {pricing.crossedOutPrice} {settings.currency}
                  </span>
                )}
                {product.free_shipping && (
                  <span className="px-2.5 py-1 rounded-lg bg-teal-50 border border-teal-200 text-teal-900 text-xs font-extrabold inline-flex items-center gap-1">
                    <Truck className="w-3.5 h-3.5 text-teal-700 shrink-0" />
                    <span>{tUi('free_shipping_included_badge')}</span>
                  </span>
                )}
              </div>

              {countdown && countdown.active && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2 flex items-center justify-between gap-2 text-xs font-extrabold text-amber-900">
                  <span className="inline-flex items-center gap-1.5">
                    <Clock className="w-4 h-4 text-amber-700" />
                    <span>{tUi('promo_ends_in')}</span>
                  </span>
                  <span dir="ltr" className="font-mono tabular-nums text-rose-700">
                    {countdown.days > 0 ? `${countdown.days}d ` : ''}
                    {countdown.hours}:{countdown.minutes}:{countdown.seconds}
                  </span>
                </div>
              )}

              <p className="text-sm leading-relaxed text-slate-600">{prodDesc}</p>

              {videoSource && (
                <button
                  type="button"
                  onClick={() => setVideoOpen(true)}
                  className="inline-flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 px-3.5 py-2 text-xs font-extrabold text-emerald-900 transition-colors cursor-pointer"
                >
                  <PlayCircle className="w-4 h-4 text-emerald-700 shrink-0" />
                  <span>{tUi('watch_video_btn')}</span>
                </button>
              )}

              {parsedVariants.length > 0 && (
                <div className="space-y-2 pt-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="block text-xs font-extrabold text-slate-900">
                      {tUi('choose_variant')}
                    </span>
                    <span className="text-[11px] font-bold text-slate-500">
                      {lang === 'th'
                        ? 'เลือกได้หลายตัวเลือก'
                        : lang === 'en'
                        ? 'Select one or more'
                        : 'يمكنك اختيار أكثر من نوع'}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {parsedVariants.map((variant) => {
                      const variantPrice = resolveVariantUnitPrice(product, variant.label, nowMs);
                      const varStock = resolveVariantAvailableStock(product, variant.label);
                      const hasVarStockNum = variant.stock !== null && variant.stock !== undefined;
                      const varOut = varStock <= 0;
                      const active = selectedVariants.includes(variant.label);
                      const alreadyQty = inCartQtyByVariant.get(variant.label.trim()) || 0;
                      return (
                        <button
                          key={variant.label}
                          type="button"
                          disabled={varOut}
                          onClick={() => handleToggleVariant(variant.label, variant.image_url)}
                          className={`rounded-xl border px-3 py-2 text-xs font-bold transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
                            varOut
                              ? 'border-slate-200 bg-slate-100 text-slate-400 cursor-not-allowed line-through'
                              : active
                              ? 'border-emerald-800 bg-emerald-800 text-white cursor-pointer'
                              : alreadyQty > 0
                              ? 'border-teal-600 bg-teal-50 text-teal-900 hover:border-emerald-700 cursor-pointer'
                              : 'border-slate-300 bg-white text-slate-700 hover:border-emerald-700 cursor-pointer'
                          }`}
                        >
                          {active && <Check className="w-3.5 h-3.5 shrink-0" />}
                          <span>{getLocalizedStoreVariantLabel(variant, lang)}</span>
                          <span
                            className={`tabular-nums ${
                              active ? 'text-emerald-100' : 'text-slate-500'
                            }`}
                          >
                            · {variantPrice} {settings.currency}
                          </span>
                          {hasVarStockNum && (
                            <span
                              className={`text-[10px] font-extrabold px-1.5 py-0.5 rounded-md tabular-nums ${
                                varOut
                                  ? 'bg-rose-100 text-rose-700'
                                  : active
                                  ? 'bg-emerald-700 text-emerald-50'
                                  : 'bg-slate-100 text-slate-600'
                              }`}
                            >
                              {varOut ? tUi('out_of_stock') : `${varStock}`}
                            </span>
                          )}
                          {alreadyQty > 0 && (
                            <span
                              className={`text-[10px] font-extrabold px-1.5 py-0.5 rounded-md ${
                                active ? 'bg-amber-400 text-slate-950' : 'bg-teal-700 text-white'
                              }`}
                            >
                              ✓ {alreadyQty}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {parsedCustomOptions.length > 0 && (
                <div className="rounded-2xl border border-teal-200 bg-teal-50/50 p-3.5 space-y-2.5">
                  <div className="flex items-center gap-1.5 text-xs font-extrabold text-teal-950">
                    <PenLine className="w-3.5 h-3.5 text-teal-700 shrink-0" />
                    <span>
                      {lang === 'th'
                        ? 'ตัวเลือกปรับแต่งเพิ่มเติม'
                        : lang === 'en'
                        ? 'Custom Options'
                        : 'التخصيص حسب الطلب'}
                    </span>
                  </div>

                  <div className="space-y-2">
                    {parsedCustomOptions.map((opt) => {
                      const isChecked = checkedCustomIds.includes(opt.id);
                      const optLabel = getLocalizedCustomOptionLabel(opt, lang);
                      const optNote = getLocalizedCustomOptionNote(opt, lang);
                      const maxLen = Math.max(10, Number(opt.max_length) || 80);
                      const val = customInputValues[opt.id] || '';
                      return (
                        <div
                          key={opt.id}
                          className={`rounded-xl border p-2.5 space-y-2 transition-colors ${
                            isChecked
                              ? 'border-teal-600 bg-white'
                              : 'border-teal-200/80 bg-white/70'
                          }`}
                        >
                          <label className="flex items-center justify-between gap-2 cursor-pointer text-xs">
                            <span className="inline-flex items-center gap-2 font-extrabold text-slate-900">
                              <input
                                type="checkbox"
                                checked={isChecked}
                                onChange={(e) => {
                                  const nextChecked = e.target.checked;
                                  setCheckedCustomIds((prev) =>
                                    nextChecked
                                      ? [...prev, opt.id]
                                      : prev.filter((id) => id !== opt.id)
                                  );
                                  if (customError) setCustomError('');
                                }}
                                className="h-4 w-4 rounded accent-teal-700"
                              />
                              <span>
                                {optLabel}
                                {opt.required ? ' *' : ''}
                              </span>
                            </span>
                            <span className="text-[11px] font-extrabold text-teal-800 tabular-nums shrink-0">
                              {opt.fee > 0 ? `+${opt.fee} ${settings.currency}` : tUi('free_label')}
                            </span>
                          </label>

                          {optNote && !opt.requires_input && (
                            <p className="text-[11px] text-slate-600 px-6">{optNote}</p>
                          )}

                          {isChecked && opt.requires_input && (
                            <div className="space-y-1">
                              <input
                                value={val}
                                maxLength={maxLen}
                                onChange={(e) => {
                                  setCustomInputValues((prev) => ({
                                    ...prev,
                                    [opt.id]: e.target.value,
                                  }));
                                  if (customError) setCustomError('');
                                }}
                                placeholder={optNote || optLabel}
                                className="w-full rounded-lg border border-teal-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-900 focus:border-teal-600 focus:bg-white focus:outline-none"
                              />
                              <div className="flex justify-end text-[10px] font-bold text-slate-400 tabular-nums">
                                {val.length}/{maxLen}
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {customError && (
                    <p className="text-[11px] font-extrabold text-rose-700">{customError}</p>
                  )}
                </div>
              )}

              {parsedCustomOptions.length === 0 && customError && (
                <p className="text-xs font-extrabold text-rose-700">{customError}</p>
              )}
            </div>

            <div className="space-y-3 border-t border-slate-200 pt-4">
              <div className="flex items-center gap-2.5">
                {selectedVariants.length <= 1 && (
                  <div className="flex items-center rounded-xl border border-slate-300 bg-slate-50">
                    <button
                      type="button"
                      onClick={() => setQty((q) => Math.max(1, q - 1))}
                      className="p-2.5 text-slate-800 hover:bg-slate-200 rounded-r-xl cursor-pointer"
                      aria-label={tUi('decrease_qty')}
                    >
                      <Minus className="h-4 w-4" />
                    </button>
                    <span className="w-10 text-center text-sm font-extrabold tabular-nums">{qty}</span>
                    <button
                      type="button"
                      onClick={() => {
                        const maxAvail = resolveVariantAvailableStock(product, primaryVariant);
                        setQty((q) => Math.min(Math.max(1, maxAvail), q + 1));
                      }}
                      className="p-2.5 text-slate-800 hover:bg-slate-200 rounded-l-xl cursor-pointer"
                      aria-label={tUi('increase_qty')}
                    >
                      <Plus className="h-4 w-4" />
                    </button>
                  </div>
                )}

                <button
                  type="button"
                  disabled={outOfStock}
                  onClick={handleAdd}
                  title={outOfStock ? tUi('out_of_stock') : tUi('add_to_cart')}
                  aria-label={outOfStock ? tUi('out_of_stock') : tUi('add_to_cart')}
                  className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-800 px-4 py-3 text-white text-xs font-extrabold hover:bg-emerald-900 disabled:bg-slate-300 disabled:cursor-not-allowed transition-colors cursor-pointer"
                >
                  <ShoppingCart className="h-4 w-4 shrink-0" />
                  <span>
                    {selectedVariants.length > 1
                      ? `${tUi('add_to_cart')} (${selectedVariants.length})`
                      : tUi('add_to_cart')}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => onToggleFavorite(product.id)}
                  className={`rounded-xl border p-3 transition-colors cursor-pointer ${
                    isFavorite
                      ? 'border-rose-200 bg-rose-50 text-rose-600'
                      : 'border-slate-300 bg-white text-slate-500 hover:text-slate-900'
                  }`}
                  aria-label={tUi('favorite_label')}
                >
                  <Heart className={`h-5 w-5 ${isFavorite ? 'fill-current' : ''}`} />
                </button>
              </div>

              {(tgUrl || lineUrl) && (
                <div className={`grid ${tgUrl && lineUrl ? 'grid-cols-2' : 'grid-cols-1'} gap-2`}>
                  {tgUrl && (
                    <a
                      href={tgUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-50 py-2.5 px-3 text-xs font-bold text-slate-800 hover:bg-sky-50 hover:border-sky-200 transition-colors"
                    >
                      <MessageCircle className="h-4 w-4 text-sky-600 shrink-0" />
                      <span className="truncate">{tUi('ask_tg_product')}</span>
                    </a>
                  )}
                  {lineUrl && (
                    <a
                      href={lineUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center justify-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 py-2.5 px-3 text-xs font-bold text-emerald-900 hover:bg-emerald-100 transition-colors"
                    >
                      <MessageCircle className="h-4 w-4 text-emerald-700 shrink-0" />
                      <span className="truncate">{tUi('line_follow_order_btn')}</span>
                    </a>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Inline Video Lightbox Modal */}
      {videoOpen && videoSource && (
        <div
          className="fixed inset-0 z-[105] bg-slate-950/85 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={(e) => {
            e.stopPropagation();
            setVideoOpen(false);
          }}
        >
          <div
            className="w-full max-w-3xl rounded-3xl border border-slate-700 bg-slate-900 overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 border-b border-slate-800 flex items-center justify-between text-white">
              <span className="text-xs sm:text-sm font-extrabold truncate">
                {tUi('video_modal_title')} · {prodName}
              </span>
              <button
                type="button"
                onClick={() => setVideoOpen(false)}
                className="p-1.5 rounded-xl hover:bg-white/10 text-slate-300 hover:text-white cursor-pointer"
                aria-label={tUi('close_label')}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="aspect-video bg-black w-full">
              {videoSource.kind === 'iframe' ? (
                <iframe
                  src={videoSource.src}
                  title={prodName}
                  className="w-full h-full border-0"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                />
              ) : (
                <video
                  src={videoSource.src}
                  controls
                  autoPlay
                  playsInline
                  className="w-full h-full object-contain"
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
