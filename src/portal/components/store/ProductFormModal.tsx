import React, { useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Clock,
  Languages,
  Loader2,
  PenLine,
  Plus,
  Sparkles,
  Trash2,
  Video,
  X,
} from 'lucide-react';
import type {
  StoreCategory,
  StoreProduct,
  StoreProductCustomOption,
  StoreProductVariantOption,
} from '../../bridge/types';
import { extractDriveFileId } from '../../utils/mediaUrl';
import { parseProductCustomOptions, parseProductVariants } from '../../utils/storeSheets';
import { translateBatchWithAI } from '../../bridge/translations';
import { StoreImage } from './StoreImage';

interface ProductFormModalProps {
  product: StoreProduct | null;
  categories: StoreCategory[];
  currency: string;
  geminiApiKey?: string;
  onSave: (product: StoreProduct) => void;
  onClose: () => void;
}

interface VariantDraftRow {
  label: string;
  label_th: string;
  label_en: string;
  priceText: string;
  stockText: string;
  imageUrl: string;
}

interface CustomOptionDraftRow {
  id: string;
  label: string;
  label_th: string;
  label_en: string;
  feeText: string;
  note: string;
  note_th: string;
  note_en: string;
  requiresInput: boolean;
  required: boolean;
  maxLengthText: string;
}

function toDatetimeLocalValue(raw?: string): string {
  if (!raw) return '';
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

function fromDatetimeLocalValue(val: string): string {
  if (!val || !val.trim()) return '';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return val;
  return d.toISOString();
}

export const ProductFormModal: React.FC<ProductFormModalProps> = ({
  product,
  categories,
  currency,
  geminiApiKey,
  onSave,
  onClose,
}) => {
  const isEdit = Boolean(product);
  const [name, setName] = useState(product?.name || '');
  const [nameTh, setNameTh] = useState(product?.name_th || '');
  const [nameEn, setNameEn] = useState(product?.name_en || '');
  const [categoryId, setCategoryId] = useState(
    product?.category_id || categories[0]?.id || 'cat_qalam'
  );
  const [sortOrder, setSortOrder] = useState(
    product?.sort_order !== undefined ? String(product.sort_order) : '1'
  );
  const [sku, setSku] = useState(product?.sku || '');
  const [price, setPrice] = useState(product ? String(product.price) : '');
  const [costPrice, setCostPrice] = useState(
    product?.cost_price !== null && product?.cost_price !== undefined
      ? String(product.cost_price)
      : ''
  );
  const [compareAtPrice, setCompareAtPrice] = useState(
    product?.compare_at_price ? String(product.compare_at_price) : ''
  );
  const [stock, setStock] = useState(product ? String(product.stock) : '15');
  const [imageUrl, setImageUrl] = useState(product?.image_url || '');
  const [galleryText, setGalleryText] = useState((product?.gallery_urls || []).join(', '));
  const [videoUrl, setVideoUrl] = useState(product?.video_url || '');
  const [description, setDescription] = useState(product?.description || '');
  const [descriptionTh, setDescriptionTh] = useState(product?.description_th || '');
  const [descriptionEn, setDescriptionEn] = useState(product?.description_en || '');
  const [isFeatured, setIsFeatured] = useState(product?.is_featured ?? true);
  const [showOnHome, setShowOnHome] = useState(product?.show_on_home ?? false);
  const [freeShipping, setFreeShipping] = useState(Boolean(product?.free_shipping));
  const [animateImage, setAnimateImage] = useState(Boolean(product?.animate_image));
  const [isActive, setIsActive] = useState(product?.is_active ?? true);

  // Flexible Multi-Option Custom Personalization
  const [customOptions, setCustomOptions] = useState<CustomOptionDraftRow[]>(() =>
    parseProductCustomOptions(product).map((opt) => ({
      id: opt.id,
      label: opt.label,
      label_th: opt.label_th || '',
      label_en: opt.label_en || '',
      feeText: String(opt.fee || 0),
      note: opt.note || '',
      note_th: opt.note_th || '',
      note_en: opt.note_en || '',
      requiresInput: opt.requires_input !== false,
      required: Boolean(opt.required),
      maxLengthText: String(opt.max_length || 80),
    }))
  );
  const [customTextEnabled, setCustomTextEnabled] = useState(() =>
    Boolean(product?.custom_text_enabled || parseProductCustomOptions(product).length > 0)
  );

  // Timed Promotional Discount state
  const [promoEnabled, setPromoEnabled] = useState(Boolean(product?.promo_enabled));
  const [promoPrice, setPromoPrice] = useState(
    product?.promo_price !== null && product?.promo_price !== undefined
      ? String(product.promo_price)
      : ''
  );
  const [promoStartsAt, setPromoStartsAt] = useState(
    toDatetimeLocalValue(product?.promo_starts_at)
  );
  const [promoEndsAt, setPromoEndsAt] = useState(toDatetimeLocalValue(product?.promo_ends_at));
  const [promoShowCountdown, setPromoShowCountdown] = useState(
    product?.promo_show_countdown !== false
  );
  const [promoLabel, setPromoLabel] = useState(product?.promo_label || '');
  const [promoLabelTh, setPromoLabelTh] = useState(product?.promo_label_th || '');
  const [promoLabelEn, setPromoLabelEn] = useState(product?.promo_label_en || '');

  // Translations collapsible & busy state
  const [showTranslations, setShowTranslations] = useState(false);
  const [translating, setTranslating] = useState(false);

  const [variantRows, setVariantRows] = useState<VariantDraftRow[]>(() => {
    const parsed = parseProductVariants(product?.variants || []);
    return parsed.map((v) => ({
      label: v.label,
      label_th: v.label_th || '',
      label_en: v.label_en || '',
      priceText: v.price !== null && v.price !== undefined ? String(v.price) : '',
      stockText: v.stock !== null && v.stock !== undefined ? String(v.stock) : '',
      imageUrl: v.image_url || '',
    }));
  });

  const hasVariantStockActive = variantRows.some(
    (r) => r.label.trim() && r.stockText.trim() !== ''
  );
  const computedVariantStockSum = variantRows.reduce((sum, r) => {
    if (!r.label.trim()) return sum;
    const raw = r.stockText.trim();
    if (!raw) return sum;
    const n = Number(raw);
    return sum + (!Number.isNaN(n) && n >= 0 ? Math.floor(n) : 0);
  }, 0);
  const displayedMainStock = hasVariantStockActive ? String(computedVariantStockSum) : stock;

  const isOrphanCategory =
    Boolean(categoryId) && !categories.some((c) => c.id === categoryId);

  const handleAutoTranslateProduct = async () => {
    const batch: { id: string; text: string }[] = [];
    if (name.trim()) batch.push({ id: 'name', text: name.trim() });
    if (description.trim()) batch.push({ id: 'desc', text: description.trim() });
    if (promoLabel.trim()) batch.push({ id: 'promo_label', text: promoLabel.trim() });
    if (customTextEnabled) {
      customOptions.forEach((opt, idx) => {
        if (opt.label.trim()) batch.push({ id: `cust_lbl_${idx}`, text: opt.label.trim() });
        if (opt.note.trim()) batch.push({ id: `cust_note_${idx}`, text: opt.note.trim() });
      });
    }
    variantRows.forEach((v, idx) => {
      if (v.label.trim()) batch.push({ id: `var_${idx}`, text: v.label.trim() });
    });

    if (batch.length === 0) return;
    setTranslating(true);
    try {
      const res = await translateBatchWithAI(batch, geminiApiKey);
      if (res.name) {
        setNameTh(res.name.th || nameTh);
        setNameEn(res.name.en || nameEn);
      }
      if (res.desc) {
        setDescriptionTh(res.desc.th || descriptionTh);
        setDescriptionEn(res.desc.en || descriptionEn);
      }
      if (res.promo_label) {
        setPromoLabelTh(res.promo_label.th || promoLabelTh);
        setPromoLabelEn(res.promo_label.en || promoLabelEn);
      }
      if (customTextEnabled) {
        setCustomOptions((prev) =>
          prev.map((opt, idx) => {
            const rl = res[`cust_lbl_${idx}`];
            const rn = res[`cust_note_${idx}`];
            return {
              ...opt,
              label_th: rl?.th || opt.label_th,
              label_en: rl?.en || opt.label_en,
              note_th: rn?.th || opt.note_th,
              note_en: rn?.en || opt.note_en,
            };
          })
        );
      }
      setVariantRows((prev) =>
        prev.map((row, idx) => {
          const r = res[`var_${idx}`];
          if (!r) return row;
          return {
            ...row,
            label_th: r.th || row.label_th,
            label_en: r.en || row.label_en,
          };
        })
      );
      setShowTranslations(true);
    } finally {
      setTranslating(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedVariants: StoreProductVariantOption[] = variantRows
      .map((r) => {
        const label = r.label.trim();
        if (!label) return null;
        const pTrim = r.priceText.trim();
        const pNum = pTrim !== '' ? Number(pTrim) : null;
        const sTrim = r.stockText.trim();
        const sNum = sTrim !== '' ? Number(sTrim) : null;
        return {
          label,
          price: pNum !== null && !Number.isNaN(pNum) && pNum >= 0 ? pNum : null,
          ...(sNum !== null && !Number.isNaN(sNum) && sNum >= 0 ? { stock: Math.floor(sNum) } : {}),
          ...(r.imageUrl.trim() ? { image_url: r.imageUrl.trim() } : {}),
          ...(r.label_th.trim() ? { label_th: r.label_th.trim() } : {}),
          ...(r.label_en.trim() ? { label_en: r.label_en.trim() } : {}),
        };
      })
      .filter(Boolean) as StoreProductVariantOption[];

    const cleanedCustomOptions: StoreProductCustomOption[] = customTextEnabled
      ? (customOptions
          .map((opt, idx) => {
            const label = opt.label.trim();
            if (!label) return null;
            return {
              id: opt.id || `cust_${idx + 1}`,
              label,
              ...(opt.label_th.trim() ? { label_th: opt.label_th.trim() } : {}),
              ...(opt.label_en.trim() ? { label_en: opt.label_en.trim() } : {}),
              fee: Math.max(0, Number(opt.feeText) || 0),
              ...(opt.note.trim() ? { note: opt.note.trim() } : {}),
              ...(opt.note_th.trim() ? { note_th: opt.note_th.trim() } : {}),
              ...(opt.note_en.trim() ? { note_en: opt.note_en.trim() } : {}),
              requires_input: Boolean(opt.requiresInput),
              required: Boolean(opt.required),
              max_length: Math.max(10, Math.floor(Number(opt.maxLengthText) || 80)),
            };
          })
          .filter(Boolean) as StoreProductCustomOption[])
      : [];

    const firstCustom = cleanedCustomOptions[0];
    const galleryUrls = galleryText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    const parsedPromoPrice =
      promoPrice.trim() !== '' && Number(promoPrice) > 0 ? Number(promoPrice) : null;

    const finalTotalStock = hasVariantStockActive
      ? computedVariantStockSum
      : Math.max(0, Math.floor(Number(stock) || 0));

    const saved: StoreProduct = {
      id: product?.id || `prod_${Date.now().toString().slice(-6)}`,
      name: name.trim(),
      name_th: nameTh.trim() || undefined,
      name_en: nameEn.trim() || undefined,
      category_id: categoryId,
      sku: sku.trim() || `FSH-${Date.now().toString().slice(-4)}`,
      price: Math.max(0, Number(price) || 0),
      cost_price: costPrice.trim() !== '' ? Math.max(0, Number(costPrice) || 0) : null,
      compare_at_price: compareAtPrice.trim() ? Math.max(0, Number(compareAtPrice) || 0) : null,
      stock: finalTotalStock,
      image_url: imageUrl.trim(),
      gallery_urls: galleryUrls,
      video_url: videoUrl.trim() || undefined,
      variants: cleanedVariants,
      custom_text_enabled: cleanedCustomOptions.length > 0,
      custom_text_label: firstCustom?.label || undefined,
      custom_text_label_th: firstCustom?.label_th || undefined,
      custom_text_label_en: firstCustom?.label_en || undefined,
      custom_text_required: Boolean(firstCustom?.required),
      custom_text_max_length: firstCustom?.max_length || 60,
      custom_text_fee: firstCustom?.fee || 0,
      custom_options: cleanedCustomOptions,
      description: description.trim(),
      description_th: descriptionTh.trim() || undefined,
      description_en: descriptionEn.trim() || undefined,
      sort_order: Math.max(1, Math.floor(Number(sortOrder) || 1)),
      promo_enabled: promoEnabled,
      promo_price: promoEnabled ? parsedPromoPrice : null,
      promo_starts_at: promoEnabled ? fromDatetimeLocalValue(promoStartsAt) : undefined,
      promo_ends_at: promoEnabled ? fromDatetimeLocalValue(promoEndsAt) : undefined,
      promo_show_countdown: promoEnabled ? promoShowCountdown : false,
      promo_label: promoLabel.trim() || undefined,
      promo_label_th: promoLabelTh.trim() || undefined,
      promo_label_en: promoLabelEn.trim() || undefined,
      is_featured: isFeatured,
      show_on_home: showOnHome,
      free_shipping: freeShipping,
      animate_image: animateImage,
      is_active: isActive,
      created_at: product?.created_at || new Date().toISOString(),
    };
    onSave(saved);
  };

  return (
    <div
      className="fixed inset-0 z-[95] flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden my-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4 bg-slate-50">
          <h2 className="text-base font-extrabold text-slate-900">
            {isEdit ? 'تعديل بيانات المنتج' : 'إضافة منتج جديد للمتجر'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-200 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4 max-h-[82dvh] overflow-y-auto">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="md:col-span-2">
              <label className="mb-1 block text-xs font-bold text-slate-700">اسم المنتج *</label>
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="مثال: طقم أقلام قصب جاوي (5 مقاسات)"
                className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-sm focus:border-emerald-700 focus:bg-white focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">ترتيب العرض</label>
              <input
                type="number"
                min="1"
                value={sortOrder}
                onChange={(e) => setSortOrder(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-sm tabular-nums focus:border-emerald-700 focus:bg-white focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-bold text-slate-700">القسم *</label>
            <select
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-sm focus:border-emerald-700 focus:bg-white focus:outline-none"
            >
              {isOrphanCategory && (
                <option value={categoryId}>⚠️ قسم محذوف ({categoryId}) — يُنصح بتغييره</option>
              )}
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            {isOrphanCategory && (
              <p className="mt-1 inline-flex items-center gap-1 text-[11px] font-bold text-amber-700">
                <AlertTriangle className="w-3.5 h-3.5" />
                <span>القسم المربوط سابقاً غير موجود في الأقسام الحالية؛ اختر قسماً نشطاً ليظهر المنتج تحته.</span>
              </p>
            )}
          </div>

          <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">السعر ({currency}) *</label>
              <input
                required
                type="number"
                min="0"
                step="0.01"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-sm tabular-nums focus:border-emerald-700 focus:bg-white focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">
                سعر التكلفة ({currency})
              </label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={costPrice}
                onChange={(e) => setCostPrice(e.target.value)}
                placeholder="اختياري للربح"
                className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-sm tabular-nums focus:border-emerald-700 focus:bg-white focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">سعر قبل الخصم</label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={compareAtPrice}
                onChange={(e) => setCompareAtPrice(e.target.value)}
                placeholder="اختياري"
                className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-sm tabular-nums focus:border-emerald-700 focus:bg-white focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">
                الكمية بالمخزون *
              </label>
              <input
                required
                type="number"
                min="0"
                readOnly={hasVariantStockActive}
                value={displayedMainStock}
                onChange={(e) => setStock(e.target.value)}
                className={`w-full rounded-xl border px-3 py-2 text-sm tabular-nums focus:outline-none ${
                  hasVariantStockActive
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-950 font-extrabold cursor-not-allowed'
                    : 'border-slate-300 bg-slate-50 focus:border-emerald-700 focus:bg-white'
                }`}
              />
              {hasVariantStockActive && (
                <p className="mt-1 text-[10px] font-extrabold text-emerald-800">
                  مجموع كميات الخيارات تلقائياً ({computedVariantStockSum})
                </p>
              )}
            </div>
            <div className="col-span-2 md:col-span-1">
              <label className="mb-1 block text-xs font-bold text-slate-700">رمز SKU / الباركود</label>
              <input
                value={sku}
                onChange={(e) => setSku(e.target.value)}
                placeholder="تلقائي"
                dir="ltr"
                className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-sm font-mono focus:border-emerald-700 focus:bg-white focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-start">
            <div className="md:col-span-2 space-y-1.5">
              <label className="block text-xs font-bold text-slate-700">رابط الصورة الرئيسية *</label>
              <input
                required
                dir="ltr"
                value={imageUrl}
                onChange={(e) => setImageUrl(e.target.value)}
                placeholder="https://drive.google.com/file/d/.../view?usp=sharing أو رابط مباشر"
                className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2 text-xs font-mono focus:border-emerald-700 focus:bg-white focus:outline-none"
              />
              {extractDriveFileId(imageUrl) ? (
                <p className="text-[11px] font-bold text-emerald-700">
                  تم التعرف على رابط Google Drive وسيُحوّل للعرض المباشر تلقائياً.
                </p>
              ) : (
                <p className="text-[11px] text-slate-500">
                  يقبل روابط الصور المباشرة أو Google Drive (مشاركة: أي شخص لديه الرابط).
                </p>
              )}
              <div className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] text-slate-600 font-semibold">
                المقاس المثالي: <span className="font-mono font-bold text-slate-800">800×600</span> أو{' '}
                <span className="font-mono font-bold text-slate-800">800×800</span> px (حجم 100–250 KB) — تظهر كاملة بدون قص أو تمطيط.
              </div>
              <label className="inline-flex items-center gap-2 text-xs font-extrabold text-indigo-900 cursor-pointer pt-0.5">
                <input
                  type="checkbox"
                  checked={animateImage}
                  onChange={(e) => setAnimateImage(e.target.checked)}
                  className="h-4 w-4 rounded accent-indigo-600"
                />
                <span>صورة متحركة (GIF / WebP) — الحفاظ على الحركة وتخزين سريع</span>
              </label>
            </div>
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
              <StoreImage
                src={imageUrl}
                alt={name || 'معاينة الصورة'}
                aspectClass="aspect-[4/3]"
                fitMode="contain"
                preserveAnimation={animateImage}
              />
            </div>
          </div>

          {/* Timed Promotional Discount Section */}
          <div className="rounded-xl border border-rose-200 bg-rose-50/40 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="inline-flex items-center gap-2 text-xs font-extrabold text-rose-950 cursor-pointer">
                <input
                  type="checkbox"
                  checked={promoEnabled}
                  onChange={(e) => setPromoEnabled(e.target.checked)}
                  className="h-4 w-4 rounded accent-rose-600"
                />
                <Clock className="w-4 h-4 text-rose-700" />
                <span>تفعيل عرض وتخفيض مؤقت (يعود للسعر الأصلي تلقائياً عند الانتهاء)</span>
              </label>
            </div>

            {promoEnabled && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    سعر العرض المؤقت ({currency}) *
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={promoPrice}
                    onChange={(e) => setPromoPrice(e.target.value)}
                    placeholder={`أقل من ${price || '0'}`}
                    className="w-full rounded-xl border border-rose-200 bg-white px-3 py-2 text-xs tabular-nums focus:border-rose-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    نص شارة العرض (اختياري)
                  </label>
                  <input
                    value={promoLabel}
                    onChange={(e) => setPromoLabel(e.target.value)}
                    placeholder="عرض خاص لفترة محدودة"
                    className="w-full rounded-xl border border-rose-200 bg-white px-3 py-2 text-xs focus:border-rose-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    بداية العرض (اختياري — فوري إذا تُرك فارغاً)
                  </label>
                  <input
                    type="datetime-local"
                    dir="ltr"
                    value={promoStartsAt}
                    onChange={(e) => setPromoStartsAt(e.target.value)}
                    className="w-full rounded-xl border border-rose-200 bg-white px-3 py-2 text-xs focus:border-rose-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    انتهاء العرض *
                  </label>
                  <input
                    type="datetime-local"
                    dir="ltr"
                    value={promoEndsAt}
                    onChange={(e) => setPromoEndsAt(e.target.value)}
                    className="w-full rounded-xl border border-rose-200 bg-white px-3 py-2 text-xs focus:border-rose-500 focus:outline-none"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={promoShowCountdown}
                      onChange={(e) => setPromoShowCountdown(e.target.checked)}
                      className="h-4 w-4 rounded accent-rose-600"
                    />
                    <span>إظهار العداد التنازلي الحي لانتهاء العرض على البطاقة ونافذة المنتج</span>
                  </label>
                </div>
              </div>
            )}
          </div>

          {/* Per-Variant Custom Pricing + Stock + Image Builder */}
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-extrabold text-slate-900">
                  الخيارات والمقاسات (مع السعر والكمية والصورة لكل خيار)
                </p>
                <p className="text-[11px] text-slate-500">
                  أضف الخيارات (مثل: كبير، صغير) وحدد كمية كل خيار ليُجمع المخزون الكلي تلقائياً.
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  setVariantRows((prev) => [
                    ...prev,
                    {
                      label: '',
                      label_th: '',
                      label_en: '',
                      priceText: '',
                      stockText: hasVariantStockActive ? '0' : '',
                      imageUrl: '',
                    },
                  ])
                }
                className="inline-flex items-center gap-1 rounded-lg border border-emerald-700 bg-white px-3 py-1.5 text-xs font-bold text-emerald-800 hover:bg-emerald-800 hover:text-white transition-colors cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>إضافة خيار</span>
              </button>
            </div>

            {variantRows.length > 0 && (
              <div className="space-y-2.5">
                {variantRows.map((row, idx) => (
                  <div
                    key={idx}
                    className="rounded-xl border border-slate-200 bg-white p-2.5 space-y-2"
                  >
                    <div className="grid grid-cols-12 gap-2 items-center">
                      <div className="col-span-12 sm:col-span-5">
                        <input
                          value={row.label}
                          onChange={(e) =>
                            setVariantRows((prev) =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, label: e.target.value } : item
                              )
                            )
                          }
                          placeholder="اسم الخيار (مثال: كبير / صغير)"
                          className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs focus:border-emerald-700 focus:bg-white focus:outline-none"
                        />
                      </div>
                      <div className="col-span-6 sm:col-span-3">
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={row.priceText}
                          onChange={(e) =>
                            setVariantRows((prev) =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, priceText: e.target.value } : item
                              )
                            )
                          }
                          placeholder={`السعر (${price || 'الأساسي'} ${currency})`}
                          className="w-full rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs tabular-nums focus:border-emerald-700 focus:bg-white focus:outline-none"
                        />
                      </div>
                      <div className="col-span-5 sm:col-span-3">
                        <input
                          type="number"
                          min="0"
                          step="1"
                          value={row.stockText}
                          onChange={(e) =>
                            setVariantRows((prev) =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, stockText: e.target.value } : item
                              )
                            )
                          }
                          placeholder="كمية المخزون"
                          title="كمية المخزون المتوفرة لهذا الخيار"
                          className="w-full rounded-lg border border-emerald-300 bg-emerald-50/40 px-2.5 py-1.5 text-xs font-bold tabular-nums focus:border-emerald-700 focus:bg-white focus:outline-none"
                        />
                      </div>
                      <div className="col-span-1 flex justify-end">
                        <button
                          type="button"
                          onClick={() => setVariantRows((prev) => prev.filter((_, i) => i !== idx))}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-700 cursor-pointer"
                          title="حذف الخيار"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <input
                        dir="ltr"
                        value={row.imageUrl}
                        onChange={(e) =>
                          setVariantRows((prev) =>
                            prev.map((item, i) =>
                              i === idx ? { ...item, imageUrl: e.target.value } : item
                            )
                          )
                        }
                        placeholder="اختياري: رابط صورة خاصة بهذا الخيار (Drive أو رابط مباشر)"
                        className="flex-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] font-mono focus:border-emerald-700 focus:bg-white focus:outline-none"
                      />
                      {row.imageUrl.trim() && (
                        <div className="w-9 h-9 rounded-lg border border-slate-200 overflow-hidden bg-white shrink-0">
                          <StoreImage
                            src={row.imageUrl}
                            alt={row.label || 'خيار'}
                            aspectClass="w-full h-full"
                            fitMode="contain"
                          />
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">
                روابط صور إضافية (اختياري، مفصولة بفاصلة)
              </label>
              <input
                dir="ltr"
                value={galleryText}
                onChange={(e) => setGalleryText(e.target.value)}
                placeholder="https://..., https://..."
                className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2 text-xs focus:border-emerald-700 focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 inline-flex items-center gap-1.5 text-xs font-bold text-slate-700">
                <Video className="w-3.5 h-3.5 text-emerald-700" />
                <span>رابط فيديو توضيحي للمنتج (اختياري)</span>
              </label>
              <input
                dir="ltr"
                value={videoUrl}
                onChange={(e) => setVideoUrl(e.target.value)}
                placeholder="YouTube / Google Drive / Vimeo / MP4"
                className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2 text-xs font-mono focus:border-emerald-700 focus:bg-white focus:outline-none"
              />
            </div>
          </div>

          {/* Flexible Multi-Option Custom Personalization */}
          <div className="rounded-xl border border-teal-200 bg-teal-50/40 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="inline-flex items-center gap-2 text-xs font-extrabold text-teal-950 cursor-pointer">
                <input
                  type="checkbox"
                  checked={customTextEnabled}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setCustomTextEnabled(checked);
                    if (checked && customOptions.length === 0) {
                      setCustomOptions([
                        {
                          id: `cust_${Date.now().toString().slice(-4)}`,
                          label: '',
                          label_th: '',
                          label_en: '',
                          feeText: '0',
                          note: '',
                          note_th: '',
                          note_en: '',
                          requiresInput: true,
                          required: false,
                          maxLengthText: '80',
                        },
                      ]);
                    }
                  }}
                  className="h-4 w-4 rounded accent-teal-700"
                />
                <PenLine className="w-4 h-4 text-teal-700" />
                <span>تفعيل التخصيص حسب الطلب (إضافات بأسعار وملاحظات متعددة)</span>
              </label>

              {customTextEnabled && (
                <button
                  type="button"
                  onClick={() =>
                    setCustomOptions((prev) => [
                      ...prev,
                      {
                        id: `cust_${Date.now().toString().slice(-4)}_${prev.length + 1}`,
                        label: '',
                        label_th: '',
                        label_en: '',
                        feeText: '0',
                        note: '',
                        note_th: '',
                        note_en: '',
                        requiresInput: false,
                        required: false,
                        maxLengthText: '80',
                      },
                    ])
                  }
                  className="inline-flex items-center gap-1 rounded-lg border border-teal-700 bg-white px-3 py-1.5 text-xs font-bold text-teal-800 hover:bg-teal-700 hover:text-white transition-colors cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>إضافة تخصيص</span>
                </button>
              )}
            </div>

            {customTextEnabled && (
              <div className="space-y-2.5 pt-1">
                {customOptions.map((opt, idx) => (
                  <div
                    key={opt.id || idx}
                    className="rounded-xl border border-teal-200 bg-white p-3 space-y-2.5"
                  >
                    <div className="grid grid-cols-12 gap-2 items-center">
                      <div className="col-span-12 sm:col-span-5">
                        <label className="mb-1 block text-[11px] font-bold text-slate-600">
                          نص التخصيص *
                        </label>
                        <input
                          value={opt.label}
                          onChange={(e) =>
                            setCustomOptions((prev) =>
                              prev.map((it, i) =>
                                i === idx ? { ...it, label: e.target.value } : it
                              )
                            )
                          }
                          placeholder="مثال: إضافة زخرفة / كتابة اسم"
                          className="w-full rounded-lg border border-teal-200 bg-slate-50 px-2.5 py-1.5 text-xs focus:border-teal-600 focus:bg-white focus:outline-none"
                        />
                      </div>
                      <div className="col-span-5 sm:col-span-3">
                        <label className="mb-1 block text-[11px] font-bold text-slate-600">
                          السعر ({currency})
                        </label>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={opt.feeText}
                          onChange={(e) =>
                            setCustomOptions((prev) =>
                              prev.map((it, i) =>
                                i === idx ? { ...it, feeText: e.target.value } : it
                              )
                            )
                          }
                          placeholder="0 = مجاني"
                          className="w-full rounded-lg border border-teal-200 bg-slate-50 px-2.5 py-1.5 text-xs tabular-nums focus:border-teal-600 focus:bg-white focus:outline-none"
                        />
                      </div>
                      <div className="col-span-6 sm:col-span-3">
                        <label className="mb-1 block text-[11px] font-bold text-slate-600">
                          حقل ملاحظة / توجيه
                        </label>
                        <input
                          value={opt.note}
                          onChange={(e) =>
                            setCustomOptions((prev) =>
                              prev.map((it, i) =>
                                i === idx ? { ...it, note: e.target.value } : it
                              )
                            )
                          }
                          placeholder="مثال: هنا يكتب اسمه"
                          className="w-full rounded-lg border border-teal-200 bg-slate-50 px-2.5 py-1.5 text-xs focus:border-teal-600 focus:bg-white focus:outline-none"
                        />
                      </div>
                      <div className="col-span-1 flex justify-end pt-5">
                        <button
                          type="button"
                          onClick={() =>
                            setCustomOptions((prev) => prev.filter((_, i) => i !== idx))
                          }
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-700 cursor-pointer"
                          title="حذف التخصيص"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-4 pt-1 border-t border-slate-100">
                      <label className="inline-flex items-center gap-1.5 text-[11px] font-bold text-slate-800 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={opt.requiresInput}
                          onChange={(e) =>
                            setCustomOptions((prev) =>
                              prev.map((it, i) =>
                                i === idx ? { ...it, requiresInput: e.target.checked } : it
                              )
                            )
                          }
                          className="h-3.5 w-3.5 rounded accent-teal-700"
                        />
                        <span>يسمح بكتابة نص/ملاحظة من العميل</span>
                      </label>
                      <label className="inline-flex items-center gap-1.5 text-[11px] font-bold text-rose-900 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={opt.required}
                          onChange={(e) =>
                            setCustomOptions((prev) =>
                              prev.map((it, i) =>
                                i === idx ? { ...it, required: e.target.checked } : it
                              )
                            )
                          }
                          className="h-3.5 w-3.5 rounded accent-rose-600"
                        />
                        <span>خيار إجباري</span>
                      </label>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div>
            <label className="mb-1 block text-xs font-bold text-slate-700">وصف المنتج</label>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="اكتب مواصفات المنتج ومميزاته..."
              className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2 text-sm focus:border-emerald-700 focus:bg-white focus:outline-none"
            />
          </div>

          {/* Inline AR / TH / EN Translations + AI Auto-Translate */}
          <div className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setShowTranslations((v) => !v)}
                className="inline-flex items-center gap-2 text-xs font-extrabold text-indigo-950 cursor-pointer"
              >
                <Languages className="w-4 h-4 text-indigo-700" />
                <span>الترجمة المدمجة للمنتج (التايلاندية والإنجليزية)</span>
                {showTranslations ? (
                  <ChevronUp className="w-4 h-4" />
                ) : (
                  <ChevronDown className="w-4 h-4" />
                )}
              </button>

              <button
                type="button"
                disabled={translating || !name.trim()}
                onClick={handleAutoTranslateProduct}
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 px-3 py-1.5 text-xs font-extrabold text-white cursor-pointer disabled:opacity-50"
              >
                {translating ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" />
                )}
                <span>ترجمة تلقائية بالذكاء الاصطناعي</span>
              </button>
            </div>

            {showTranslations && (
              <div className="space-y-3 pt-1">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  <div>
                    <label className="text-[11px] font-bold text-slate-600 block mb-1">
                      اسم المنتج (التايلاندية - TH)
                    </label>
                    <input
                      dir="ltr"
                      value={nameTh}
                      onChange={(e) => setNameTh(e.target.value)}
                      placeholder="ชื่อสินค้าภาษาไทย..."
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-slate-600 block mb-1">
                      اسم المنتج (الإنجليزية - EN)
                    </label>
                    <input
                      dir="ltr"
                      value={nameEn}
                      onChange={(e) => setNameEn(e.target.value)}
                      placeholder="Product name in English..."
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  <div>
                    <label className="text-[11px] font-bold text-slate-600 block mb-1">
                      وصف المنتج (التايلاندية - TH)
                    </label>
                    <textarea
                      rows={2}
                      dir="ltr"
                      value={descriptionTh}
                      onChange={(e) => setDescriptionTh(e.target.value)}
                      placeholder="รายละเอียดสินค้า..."
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-slate-600 block mb-1">
                      وصف المنتج (الإنجليزية - EN)
                    </label>
                    <textarea
                      rows={2}
                      dir="ltr"
                      value={descriptionEn}
                      onChange={(e) => setDescriptionEn(e.target.value)}
                      placeholder="Product description..."
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                    />
                  </div>
                </div>

                {promoLabel.trim() && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                    <div>
                      <label className="text-[11px] font-bold text-slate-600 block mb-1">
                        شارة العرض (TH)
                      </label>
                      <input
                        dir="ltr"
                        value={promoLabelTh}
                        onChange={(e) => setPromoLabelTh(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-bold text-slate-600 block mb-1">
                        شارة العرض (EN)
                      </label>
                      <input
                        dir="ltr"
                        value={promoLabelEn}
                        onChange={(e) => setPromoLabelEn(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                      />
                    </div>
                  </div>
                )}

                {customTextEnabled && customOptions.length > 0 && (
                  <div className="space-y-2 pt-1 border-t border-indigo-200/70">
                    <p className="text-[11px] font-extrabold text-indigo-900">ترجمة خيارات التخصيص:</p>
                    {customOptions.map((opt, idx) => (
                      <div key={opt.id || idx} className="space-y-1.5 rounded-lg bg-white/70 p-2 border border-indigo-100">
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 items-center">
                          <span className="text-xs font-bold text-slate-700 truncate">
                            {opt.label || `تخصيص #${idx + 1}`}
                          </span>
                          <input
                            dir="ltr"
                            value={opt.label_th}
                            onChange={(e) =>
                              setCustomOptions((prev) =>
                                prev.map((it, i) =>
                                  i === idx ? { ...it, label_th: e.target.value } : it
                                )
                              )
                            }
                            placeholder="Label TH..."
                            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs"
                          />
                          <input
                            dir="ltr"
                            value={opt.label_en}
                            onChange={(e) =>
                              setCustomOptions((prev) =>
                                prev.map((it, i) =>
                                  i === idx ? { ...it, label_en: e.target.value } : it
                                )
                              )
                            }
                            placeholder="Label EN..."
                            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs"
                          />
                        </div>
                        {opt.note.trim() && (
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 items-center">
                            <span className="text-[11px] text-slate-500 truncate">
                              ملاحظة: {opt.note}
                            </span>
                            <input
                              dir="ltr"
                              value={opt.note_th}
                              onChange={(e) =>
                                setCustomOptions((prev) =>
                                  prev.map((it, i) =>
                                    i === idx ? { ...it, note_th: e.target.value } : it
                                  )
                                )
                              }
                              placeholder="Note TH..."
                              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs"
                            />
                            <input
                              dir="ltr"
                              value={opt.note_en}
                              onChange={(e) =>
                                setCustomOptions((prev) =>
                                  prev.map((it, i) =>
                                    i === idx ? { ...it, note_en: e.target.value } : it
                                  )
                                )
                              }
                              placeholder="Note EN..."
                              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs"
                            />
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {variantRows.length > 0 && (
                  <div className="space-y-1.5 pt-1 border-t border-indigo-200/70">
                    <p className="text-[11px] font-extrabold text-indigo-900">ترجمة الخيارات:</p>
                    {variantRows.map((row, idx) => (
                      <div key={idx} className="grid grid-cols-1 sm:grid-cols-3 gap-2 items-center">
                        <span className="text-xs font-bold text-slate-700 truncate">
                          {row.label || `#${idx + 1}`}
                        </span>
                        <input
                          dir="ltr"
                          value={row.label_th}
                          onChange={(e) =>
                            setVariantRows((prev) =>
                              prev.map((it, i) =>
                                i === idx ? { ...it, label_th: e.target.value } : it
                              )
                            )
                          }
                          placeholder="TH..."
                          className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs"
                        />
                        <input
                          dir="ltr"
                          value={row.label_en}
                          onChange={(e) =>
                            setVariantRows((prev) =>
                              prev.map((it, i) =>
                                i === idx ? { ...it, label_en: e.target.value } : it
                              )
                            )
                          }
                          placeholder="EN..."
                          className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs"
                        />
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-6 pt-1">
            <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
                className="h-4 w-4 rounded accent-emerald-700"
              />
              <span>متاح للبيع في المتجر</span>
            </label>
            <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={isFeatured}
                onChange={(e) => setIsFeatured(e.target.checked)}
                className="h-4 w-4 rounded accent-amber-600"
              />
              <span>منتج مميز</span>
            </label>
            <label className="inline-flex items-center gap-2 text-xs font-bold text-emerald-900 cursor-pointer">
              <input
                type="checkbox"
                checked={showOnHome}
                onChange={(e) => setShowOnHome(e.target.checked)}
                className="h-4 w-4 rounded accent-emerald-700"
              />
              <span>عرض في الصفحة العامة</span>
            </label>
            <label className="inline-flex items-center gap-2 text-xs font-extrabold text-teal-900 cursor-pointer">
              <input
                type="checkbox"
                checked={freeShipping}
                onChange={(e) => setFreeShipping(e.target.checked)}
                className="h-4 w-4 rounded accent-teal-700"
              />
              <span>السعر شامل التوصيل (توصيل مجاني لهذا المنتج)</span>
            </label>
          </div>

          <div className="flex items-center justify-end gap-2.5 border-t border-slate-200 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              إلغاء
            </button>
            <button
              type="submit"
              className="rounded-xl bg-emerald-800 px-6 py-2.5 text-xs font-extrabold text-white hover:bg-emerald-900 cursor-pointer"
            >
              {isEdit ? 'حفظ التعديلات' : 'إضافة المنتج'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
