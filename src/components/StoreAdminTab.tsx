import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ExternalLink,
  FolderKanban,
  Languages,
  Loader2,
  Package,
  Plus,
  RefreshCw,
  Save,
  Settings,
  ShoppingBag,
  Trash2,
  Truck,
  Upload,
  X,
} from 'lucide-react';
import type {
  StoreBanner,
  StoreCategory,
  StoreCity,
  StoreCoupon,
  StoreDataPayload,
  StoreOrderStatus,
  StoreProduct,
} from '../types/store';
import { EMPTY_STORE_DATA } from '../types/store';
import { translateCertText, uploadImageFileToDrive } from '../utils/pdfCertificatesEngine';
import {
  deleteAdminStoreOrder,
  fetchAdminStoreData,
  getLocalStoreData,
  saveAdminStoreData,
  saveLocalStoreData,
  updateAdminStoreOrderStatus,
} from '../utils/storeClient';
import { STORE_ORDER_STATUS_LABELS, formatStorePrice } from '../utils/storeI18n';

interface StoreAdminTabProps {
  adminToken: string;
  onSessionExpired: (message?: string) => void;
  onOpenStorefront: () => void;
}

type StoreSubTab = 'orders' | 'products' | 'catalog' | 'shipping' | 'settings';

export default function StoreAdminTab({
  adminToken,
  onSessionExpired,
  onOpenStorefront,
}: StoreAdminTabProps) {
  const [subTab, setSubTab] = useState<StoreSubTab>('orders');
  const [data, setData] = useState<StoreDataPayload>(() => getLocalStoreData());
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [supported, setSupported] = useState(true);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err' | 'warn'; text: string } | null>(null);
  const [uploadingKey, setUploadingKey] = useState<string | null>(null);
  const [translatingKey, setTranslatingKey] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<string>('all');

  const updateData = useCallback((updater: (prev: StoreDataPayload) => StoreDataPayload) => {
    setData((prev) => {
      const next = updater(prev);
      saveLocalStoreData(next);
      return next;
    });
  }, []);

  const loadFromSheets = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchAdminStoreData(adminToken);
      if (res.status === 401) {
        onSessionExpired(res.error);
        return;
      }
      if (!res.success) {
        setSupported(Boolean(res.supported));
        return;
      }
      setSupported(true);
      setData(res.data);
    } finally {
      setLoading(false);
    }
  }, [adminToken, onSessionExpired]);

  useEffect(() => {
    void loadFromSheets();
  }, [loadFromSheets]);

  const handleSave = async () => {
    setSaving(true);
    try {
      const res = await saveAdminStoreData(adminToken, data);
      if (res.status === 401) {
        onSessionExpired(res.error);
        return;
      }
      if (!res.success) {
        setSupported(false);
        setNotice({
          type: 'warn',
          text: 'تم الحفظ محلياً فقط. لتفعيل أوراق متجر_* في Google Sheets، انسخ كود Apps Script المحدّث من تبويب الإعدادات وانشر إصداراً جديداً.',
        });
        return;
      }
      setSupported(true);
      setNotice({ type: 'ok', text: res.message || 'تم حفظ ومزامنة بيانات المتجر في أوراق متجر_* بنجاح.' });
    } finally {
      setSaving(false);
    }
  };

  const handleUpload = async (file: File, key: string, onDone: (url: string) => void) => {
    setUploadingKey(key);
    try {
      const url = await uploadImageFileToDrive(adminToken, file);
      onDone(url);
      setNotice({ type: 'ok', text: 'تم رفع الصورة إلى Google Drive وربطها بنجاح.' });
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'تعذر رفع الصورة.' });
    } finally {
      setUploadingKey(null);
    }
  };

  const handleTranslatePair = async (
    key: string,
    arText: string,
    onDone: (th: string, en: string) => void
  ) => {
    if (!arText.trim()) return;
    setTranslatingKey(key);
    try {
      const [th, en] = await Promise.all([
        translateCertText(adminToken, arText, 'th'),
        translateCertText(adminToken, arText, 'en'),
      ]);
      onDone(th, en);
      setNotice({ type: 'ok', text: 'تمت الترجمة التلقائية للتايلاندية والإنجليزية.' });
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'تعذر تنفيذ الترجمة.' });
    } finally {
      setTranslatingKey(null);
    }
  };

  const orders = data.orders || [];
  const filteredOrders = orders.filter((o) => (statusFilter === 'all' ? true : o.status === statusFilter));
  const currency = data.settings.currency_symbol || 'THB';

  return (
    <div dir="rtl" className="space-y-4">
      <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
              <ShoppingBag className="w-5 h-5 text-emerald-700" />
              <span>إدارة متجر أدوات الكتابة والبرامج (3 لغات)</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              مربوط بأوراق <code className="bg-slate-100 px-1 rounded">متجر_*</code> في Google Sheets (بدون كاشير أو محاسبة) ويقرأ البرامج مباشرة من الصفحة العامة.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onOpenStorefront}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-300 text-amber-900 text-xs font-bold cursor-pointer"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              فتح واجهة المتجر
            </button>
            <button
              type="button"
              onClick={() => void loadFromSheets()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white hover:bg-slate-50 border border-slate-300 text-xs font-bold cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              تحديث
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSave()}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              حفظ ومزامنة للشيت
            </button>
          </div>
        </div>

        {!supported && (
          <div className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
            <span>
              كود Apps Script المنشور لا يدعم أوراق <strong>متجر_*</strong> بعد. انسخ الكود المحدّث من تبويب <strong>«الإعدادات والربط»</strong> وانشر إصداراً جديداً لتفعيل المزامنة السحابية للطلبات والمنتجات.
            </span>
          </div>
        )}

        {notice && (
          <div
            className={`rounded-xl border px-3 py-2 text-xs font-bold flex items-center justify-between gap-2 ${
              notice.type === 'ok'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : notice.type === 'warn'
                ? 'bg-amber-50 border-amber-200 text-amber-900'
                : 'bg-rose-50 border-rose-200 text-rose-900'
            }`}
          >
            <span>{notice.text}</span>
            <button type="button" onClick={() => setNotice(null)} className="cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
          {(
            [
              { id: 'orders', label: `الطلبات (${orders.length})`, icon: Package },
              { id: 'products', label: `المنتجات (${data.products.length})`, icon: ShoppingBag },
              { id: 'catalog', label: 'الأقسام والبانرات', icon: FolderKanban },
              { id: 'shipping', label: 'الشحن والكوبونات', icon: Truck },
              { id: 'settings', label: 'إعدادات المتجر', icon: Settings },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setSubTab(t.id)}
                className={`py-2 px-3 rounded-xl text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                  subTab === t.id
                    ? 'bg-emerald-700 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* ORDERS */}
      {subTab === 'orders' && (
        <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="border border-slate-300 rounded-xl px-3 py-1.5 font-bold bg-slate-50"
            >
              <option value="all">كل الحالات</option>
              {(Object.keys(STORE_ORDER_STATUS_LABELS) as StoreOrderStatus[]).map((st) => (
                <option key={st} value={st}>
                  {STORE_ORDER_STATUS_LABELS[st].ar}
                </option>
              ))}
            </select>
          </div>
          {filteredOrders.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">لا توجد طلبات مسجّلة حالياً.</div>
          ) : (
            <div className="space-y-3">
              {filteredOrders.map((ord) => (
                <div key={ord.id} className="rounded-xl border border-slate-200 p-4 space-y-2 text-xs bg-slate-50/60">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-black text-slate-900">{ord.id}</span>
                      <span className="text-slate-500">{ord.customer_name} ({ord.customer_phone})</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-extrabold text-emerald-800">{formatStorePrice(ord.total, currency)}</span>
                      <select
                        value={ord.status}
                        onChange={async (e) => {
                          const nextStatus = e.target.value as StoreOrderStatus;
                          const res = await updateAdminStoreOrderStatus(adminToken, ord.id, nextStatus);
                          if (res.status === 401) {
                            onSessionExpired(res.error);
                            return;
                          }
                          if (res.success) {
                            updateData((p) => ({
                              ...p,
                              orders: (p.orders || []).map((x) =>
                                x.id === ord.id ? { ...x, status: nextStatus } : x
                              ),
                            }));
                            setNotice({ type: 'ok', text: `تم تحديث حالة الطلب ${ord.id}.` });
                          } else {
                            setNotice({ type: 'err', text: res.error || 'تعذر تحديث الحالة.' });
                          }
                        }}
                        className="border border-slate-300 rounded-lg px-2 py-1 font-bold bg-white"
                      >
                        {(Object.keys(STORE_ORDER_STATUS_LABELS) as StoreOrderStatus[]).map((st) => (
                          <option key={st} value={st}>
                            {STORE_ORDER_STATUS_LABELS[st].ar}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={async () => {
                          const res = await deleteAdminStoreOrder(adminToken, ord.id);
                          if (res.success) {
                            updateData((p) => ({
                              ...p,
                              orders: (p.orders || []).filter((x) => x.id !== ord.id),
                            }));
                          }
                        }}
                        className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  <div className="text-slate-600">
                    {ord.customer_city} — {ord.customer_address}
                    {ord.telegram_username && ` | تيليغرام: ${ord.telegram_username}`}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {ord.items.map((it, idx) => (
                      <span key={idx} className="px-2 py-0.5 rounded bg-white border border-slate-200 font-bold">
                        {it.name} × {it.quantity}
                      </span>
                    ))}
                    {ord.receipt_url && (
                      <a
                        href={ord.receipt_url}
                        target="_blank"
                        rel="noreferrer"
                        className="px-2 py-0.5 rounded bg-amber-100 text-amber-900 font-bold underline"
                      >
                        عرض إيصال التحويل
                      </a>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* PRODUCTS */}
      {subTab === 'products' && (
        <div className="space-y-3">
          <div className="flex justify-between items-center">
            <h3 className="text-sm font-extrabold text-slate-900">أدوات الكتابة والمنتجات</h3>
            <button
              type="button"
              onClick={() =>
                updateData((p) => ({
                  ...p,
                  products: [
                    {
                      id: `prod_${Date.now()}`,
                      category_id: p.categories[0]?.id || '',
                      name: 'منتج جديد',
                      name_th: '',
                      name_en: '',
                      description: '',
                      description_th: '',
                      description_en: '',
                      price: 0,
                      compare_at_price: 0,
                      stock: 10,
                      image_url: '',
                      gallery_urls: [],
                      is_featured: false,
                      show_on_home: true,
                      is_active: true,
                      sort_order: p.products.length,
                      created_at: new Date().toISOString(),
                    } satisfies StoreProduct,
                    ...p.products,
                  ],
                }))
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-bold cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> إضافة منتج
            </button>
          </div>
          {data.products.map((prod) => (
            <div key={prod.id} className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-bold">
                  <input
                    type="checkbox"
                    checked={prod.is_active}
                    onChange={(e) =>
                      updateData((p) => ({
                        ...p,
                        products: p.products.map((x) =>
                          x.id === prod.id ? { ...x, is_active: e.target.checked } : x
                        ),
                      }))
                    }
                    className="accent-emerald-600"
                  />
                  <span>مفعّل</span>
                  <label className="flex items-center gap-1 ms-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={prod.is_featured}
                      onChange={(e) =>
                        updateData((p) => ({
                          ...p,
                          products: p.products.map((x) =>
                            x.id === prod.id ? { ...x, is_featured: e.target.checked } : x
                          ),
                        }))
                      }
                      className="accent-amber-500"
                    />
                    مميز
                  </label>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={translatingKey === prod.id}
                    onClick={() =>
                      void handleTranslatePair(prod.id, prod.name, (th, en) =>
                        updateData((p) => ({
                          ...p,
                          products: p.products.map((x) =>
                            x.id === prod.id ? { ...x, name_th: th, name_en: en } : x
                          ),
                        }))
                      )
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-sky-50 border border-sky-200 text-sky-800 font-bold cursor-pointer"
                  >
                    {translatingKey === prod.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <Languages className="w-3 h-3" />}
                    ترجمة الاسم
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      updateData((p) => ({ ...p, products: p.products.filter((x) => x.id !== prod.id) }))
                    }
                    className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                <input
                  type="text"
                  value={prod.name}
                  onChange={(e) =>
                    updateData((p) => ({
                      ...p,
                      products: p.products.map((x) => (x.id === prod.id ? { ...x, name: e.target.value } : x)),
                    }))
                  }
                  placeholder="الاسم بالعربية"
                  className="border border-slate-300 rounded-xl px-2.5 py-1.5 font-bold"
                />
                <input
                  type="text"
                  value={prod.name_th || ''}
                  onChange={(e) =>
                    updateData((p) => ({
                      ...p,
                      products: p.products.map((x) => (x.id === prod.id ? { ...x, name_th: e.target.value } : x)),
                    }))
                  }
                  placeholder="ชื่อภาษาไทย (TH)"
                  className="border border-slate-300 rounded-xl px-2.5 py-1.5"
                />
                <input
                  type="text"
                  value={prod.name_en || ''}
                  onChange={(e) =>
                    updateData((p) => ({
                      ...p,
                      products: p.products.map((x) => (x.id === prod.id ? { ...x, name_en: e.target.value } : x)),
                    }))
                  }
                  placeholder="English Name (EN)"
                  className="border border-slate-300 rounded-xl px-2.5 py-1.5"
                />
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                <select
                  value={prod.category_id}
                  onChange={(e) =>
                    updateData((p) => ({
                      ...p,
                      products: p.products.map((x) =>
                        x.id === prod.id ? { ...x, category_id: e.target.value } : x
                      ),
                    }))
                  }
                  className="border border-slate-300 rounded-xl px-2 py-1.5 bg-slate-50 font-bold"
                >
                  <option value="">بدون قسم</option>
                  {data.categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  min={0}
                  value={prod.price}
                  onChange={(e) =>
                    updateData((p) => ({
                      ...p,
                      products: p.products.map((x) =>
                        x.id === prod.id ? { ...x, price: Number(e.target.value) || 0 } : x
                      ),
                    }))
                  }
                  placeholder="السعر"
                  className="border border-slate-300 rounded-xl px-2.5 py-1.5 font-bold"
                />
                <input
                  type="number"
                  min={0}
                  value={prod.stock}
                  onChange={(e) =>
                    updateData((p) => ({
                      ...p,
                      products: p.products.map((x) =>
                        x.id === prod.id ? { ...x, stock: Number(e.target.value) || 0 } : x
                      ),
                    }))
                  }
                  placeholder="المخزون"
                  className="border border-slate-300 rounded-xl px-2.5 py-1.5"
                />
                <div className="col-span-2 flex gap-1.5">
                  <input
                    type="url"
                    value={prod.image_url}
                    onChange={(e) =>
                      updateData((p) => ({
                        ...p,
                        products: p.products.map((x) =>
                          x.id === prod.id ? { ...x, image_url: e.target.value } : x
                        ),
                      }))
                    }
                    placeholder="رابط الصورة..."
                    className="flex-1 min-w-0 border border-slate-300 rounded-xl px-2.5 py-1.5"
                  />
                  <label className="px-2.5 py-1.5 rounded-xl bg-slate-100 border border-slate-300 cursor-pointer inline-flex items-center font-bold">
                    {uploadingKey === prod.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f)
                          void handleUpload(f, prod.id, (url) =>
                            updateData((p) => ({
                              ...p,
                              products: p.products.map((x) =>
                                x.id === prod.id ? { ...x, image_url: url } : x
                              ),
                            }))
                          );
                      }}
                    />
                  </label>
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                <textarea
                  rows={2}
                  value={prod.description || ''}
                  onChange={(e) =>
                    updateData((p) => ({
                      ...p,
                      products: p.products.map((x) =>
                        x.id === prod.id ? { ...x, description: e.target.value } : x
                      ),
                    }))
                  }
                  placeholder="وصف المنتج (عربي)"
                  className="border border-slate-300 rounded-xl px-2.5 py-1.5"
                />
                <textarea
                  rows={2}
                  value={prod.description_th || ''}
                  onChange={(e) =>
                    updateData((p) => ({
                      ...p,
                      products: p.products.map((x) =>
                        x.id === prod.id ? { ...x, description_th: e.target.value } : x
                      ),
                    }))
                  }
                  placeholder="รายละเอียดสินค้า (TH)"
                  className="border border-slate-300 rounded-xl px-2.5 py-1.5"
                />
                <div className="flex flex-col gap-1">
                  <textarea
                    rows={2}
                    value={prod.description_en || ''}
                    onChange={(e) =>
                      updateData((p) => ({
                        ...p,
                        products: p.products.map((x) =>
                          x.id === prod.id ? { ...x, description_en: e.target.value } : x
                        ),
                      }))
                    }
                    placeholder="Description (EN)"
                    className="border border-slate-300 rounded-xl px-2.5 py-1.5"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      void handleTranslatePair(`desc_${prod.id}`, prod.description || '', (th, en) =>
                        updateData((p) => ({
                          ...p,
                          products: p.products.map((x) =>
                            x.id === prod.id ? { ...x, description_th: th, description_en: en } : x
                          ),
                        }))
                      )
                    }
                    className="self-end text-[11px] font-bold text-sky-700 hover:underline cursor-pointer"
                  >
                    ترجمة الوصف تلقائياً
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* CATEGORIES & BANNERS */}
      {subTab === 'catalog' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
          <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-extrabold">الأقسام (متجر_الأقسام)</h3>
              <button
                type="button"
                onClick={() =>
                  updateData((p) => ({
                    ...p,
                    categories: [
                      ...p.categories,
                      {
                        id: `cat_${Date.now()}`,
                        name: 'قسم جديد',
                        name_th: '',
                        name_en: '',
                        slug: `cat-${Date.now()}`,
                        sort_order: p.categories.length,
                        is_active: true,
                      } satisfies StoreCategory,
                    ],
                  }))
                }
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 text-white font-bold cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> قسم
              </button>
            </div>
            {data.categories.map((cat) => (
              <div key={cat.id} className="rounded-xl border border-slate-200 p-2.5 space-y-1.5">
                <div className="grid grid-cols-3 gap-1.5">
                  <input
                    value={cat.name}
                    onChange={(e) =>
                      updateData((p) => ({
                        ...p,
                        categories: p.categories.map((x) => (x.id === cat.id ? { ...x, name: e.target.value } : x)),
                      }))
                    }
                    placeholder="عربي"
                    className="border border-slate-300 rounded-lg px-2 py-1 font-bold"
                  />
                  <input
                    value={cat.name_th || ''}
                    onChange={(e) =>
                      updateData((p) => ({
                        ...p,
                        categories: p.categories.map((x) => (x.id === cat.id ? { ...x, name_th: e.target.value } : x)),
                      }))
                    }
                    placeholder="TH"
                    className="border border-slate-300 rounded-lg px-2 py-1"
                  />
                  <input
                    value={cat.name_en || ''}
                    onChange={(e) =>
                      updateData((p) => ({
                        ...p,
                        categories: p.categories.map((x) => (x.id === cat.id ? { ...x, name_en: e.target.value } : x)),
                      }))
                    }
                    placeholder="EN"
                    className="border border-slate-300 rounded-lg px-2 py-1"
                  />
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      void handleTranslatePair(cat.id, cat.name, (th, en) =>
                        updateData((p) => ({
                          ...p,
                          categories: p.categories.map((x) =>
                            x.id === cat.id ? { ...x, name_th: th, name_en: en } : x
                          ),
                        }))
                      )
                    }
                    className="text-sky-700 font-bold cursor-pointer"
                  >
                    ترجمة
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      updateData((p) => ({ ...p, categories: p.categories.filter((x) => x.id !== cat.id) }))
                    }
                    className="text-rose-600 font-bold cursor-pointer"
                  >
                    حذف
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-extrabold">البانرات (متجر_البانرات)</h3>
              <button
                type="button"
                onClick={() =>
                  updateData((p) => ({
                    ...p,
                    banners: [
                      ...p.banners,
                      {
                        id: `ban_${Date.now()}`,
                        title: 'أدوات الخط العربي المختارة',
                        title_th: '',
                        title_en: '',
                        subtitle: '',
                        image_url: '',
                        sort_order: p.banners.length,
                        is_active: true,
                      } satisfies StoreBanner,
                    ],
                  }))
                }
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 text-white font-bold cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> بانر
              </button>
            </div>
            {data.banners.map((ban) => (
              <div key={ban.id} className="rounded-xl border border-slate-200 p-2.5 space-y-1.5">
                <input
                  value={ban.title}
                  onChange={(e) =>
                    updateData((p) => ({
                      ...p,
                      banners: p.banners.map((x) => (x.id === ban.id ? { ...x, title: e.target.value } : x)),
                    }))
                  }
                  placeholder="عنوان البانر"
                  className="w-full border border-slate-300 rounded-lg px-2 py-1 font-bold"
                />
                <div className="flex gap-1.5">
                  <input
                    value={ban.image_url}
                    onChange={(e) =>
                      updateData((p) => ({
                        ...p,
                        banners: p.banners.map((x) => (x.id === ban.id ? { ...x, image_url: e.target.value } : x)),
                      }))
                    }
                    placeholder="رابط صورة البانر..."
                    className="flex-1 min-w-0 border border-slate-300 rounded-lg px-2 py-1"
                  />
                  <label className="px-2 py-1 rounded-lg bg-slate-100 border border-slate-300 cursor-pointer font-bold">
                    رفع
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f)
                          void handleUpload(f, ban.id, (url) =>
                            updateData((p) => ({
                              ...p,
                              banners: p.banners.map((x) =>
                                x.id === ban.id ? { ...x, image_url: url } : x
                              ),
                            }))
                          );
                      }}
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      updateData((p) => ({ ...p, banners: p.banners.filter((x) => x.id !== ban.id) }))
                    }
                    className="p-1 text-rose-600 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* SHIPPING & COUPONS */}
      {subTab === 'shipping' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
          <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-extrabold">المدن والشحن (متجر_المدن_والشحن)</h3>
              <button
                type="button"
                onClick={() =>
                  updateData((p) => ({
                    ...p,
                    cities: [
                      ...p.cities,
                      {
                        id: `city_${Date.now()}`,
                        name: 'مدينة جديدة',
                        delivery_fee: 50,
                        free_shipping_min: 0,
                        is_active: true,
                      } satisfies StoreCity,
                    ],
                  }))
                }
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 text-white font-bold cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> مدينة
              </button>
            </div>
            {data.cities.map((c) => (
              <div key={c.id} className="flex flex-wrap items-center gap-1.5 rounded-xl border border-slate-200 p-2">
                <input
                  value={c.name}
                  onChange={(e) =>
                    updateData((p) => ({
                      ...p,
                      cities: p.cities.map((x) => (x.id === c.id ? { ...x, name: e.target.value } : x)),
                    }))
                  }
                  placeholder="المدينة"
                  className="flex-1 min-w-[100px] border border-slate-300 rounded-lg px-2 py-1 font-bold"
                />
                <input
                  type="number"
                  value={c.delivery_fee}
                  onChange={(e) =>
                    updateData((p) => ({
                      ...p,
                      cities: p.cities.map((x) =>
                        x.id === c.id ? { ...x, delivery_fee: Number(e.target.value) || 0 } : x
                      ),
                    }))
                  }
                  placeholder="الشحن"
                  className="w-20 border border-slate-300 rounded-lg px-2 py-1"
                />
                <input
                  type="number"
                  value={c.free_shipping_min}
                  onChange={(e) =>
                    updateData((p) => ({
                      ...p,
                      cities: p.cities.map((x) =>
                        x.id === c.id ? { ...x, free_shipping_min: Number(e.target.value) || 0 } : x
                      ),
                    }))
                  }
                  placeholder="مجاني فوق"
                  className="w-24 border border-slate-300 rounded-lg px-2 py-1"
                />
                <button
                  type="button"
                  onClick={() => updateData((p) => ({ ...p, cities: p.cities.filter((x) => x.id !== c.id) }))}
                  className="p-1 text-rose-600 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-extrabold">كوبونات الخصم (متجر_الكوبونات)</h3>
              <button
                type="button"
                onClick={() =>
                  updateData((p) => ({
                    ...p,
                    coupons: [
                      ...p.coupons,
                      {
                        id: `coup_${Date.now()}`,
                        code: 'SAVE10',
                        discount_type: 'percent',
                        discount_value: 10,
                        min_order: 0,
                        max_uses: 0,
                        used_count: 0,
                        is_active: true,
                        free_shipping: false,
                      } satisfies StoreCoupon,
                    ],
                  }))
                }
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-500 text-slate-950 font-bold cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> كوبون
              </button>
            </div>
            {data.coupons.map((cp) => (
              <div key={cp.id} className="flex flex-wrap items-center gap-1.5 rounded-xl border border-slate-200 p-2">
                <input
                  value={cp.code}
                  onChange={(e) =>
                    updateData((p) => ({
                      ...p,
                      coupons: p.coupons.map((x) =>
                        x.id === cp.id ? { ...x, code: e.target.value.toUpperCase() } : x
                      ),
                    }))
                  }
                  className="w-24 border border-slate-300 rounded-lg px-2 py-1 font-mono font-bold uppercase"
                />
                <select
                  value={cp.discount_type}
                  onChange={(e) =>
                    updateData((p) => ({
                      ...p,
                      coupons: p.coupons.map((x) =>
                        x.id === cp.id
                          ? { ...x, discount_type: e.target.value === 'fixed' ? 'fixed' : 'percent' }
                          : x
                      ),
                    }))
                  }
                  className="border border-slate-300 rounded-lg px-1.5 py-1 bg-white"
                >
                  <option value="percent">%</option>
                  <option value="fixed">ثابت</option>
                </select>
                <input
                  type="number"
                  value={cp.discount_value}
                  onChange={(e) =>
                    updateData((p) => ({
                      ...p,
                      coupons: p.coupons.map((x) =>
                        x.id === cp.id ? { ...x, discount_value: Number(e.target.value) || 0 } : x
                      ),
                    }))
                  }
                  className="w-16 border border-slate-300 rounded-lg px-2 py-1"
                />
                <label className="flex items-center gap-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={cp.free_shipping}
                    onChange={(e) =>
                      updateData((p) => ({
                        ...p,
                        coupons: p.coupons.map((x) =>
                          x.id === cp.id ? { ...x, free_shipping: e.target.checked } : x
                        ),
                      }))
                    }
                    className="accent-emerald-600"
                  />
                  شحن مجاني
                </label>
                <button
                  type="button"
                  onClick={() => updateData((p) => ({ ...p, coupons: p.coupons.filter((x) => x.id !== cp.id) }))}
                  className="p-1 text-rose-600 cursor-pointer ms-auto"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* SETTINGS */}
      {subTab === 'settings' && (
        <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 text-xs">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label className="block font-bold mb-1">اسم المتجر (عربي)</label>
              <input
                value={data.settings.store_name}
                onChange={(e) =>
                  updateData((p) => ({ ...p, settings: { ...p.settings, store_name: e.target.value } }))
                }
                className="w-full border border-slate-300 rounded-xl px-3 py-2 font-bold"
              />
            </div>
            <div>
              <label className="block font-bold mb-1">ชื่อร้าน (TH)</label>
              <input
                value={data.settings.store_name_th || ''}
                onChange={(e) =>
                  updateData((p) => ({ ...p, settings: { ...p.settings, store_name_th: e.target.value } }))
                }
                className="w-full border border-slate-300 rounded-xl px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-bold mb-1">Store Name (EN)</label>
              <input
                value={data.settings.store_name_en || ''}
                onChange={(e) =>
                  updateData((p) => ({ ...p, settings: { ...p.settings, store_name_en: e.target.value } }))
                }
                className="w-full border border-slate-300 rounded-xl px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-bold mb-1">العملة</label>
              <input
                value={data.settings.currency_symbol}
                onChange={(e) =>
                  updateData((p) => ({ ...p, settings: { ...p.settings, currency_symbol: e.target.value } }))
                }
                className="w-full border border-slate-300 rounded-xl px-3 py-2 font-mono font-bold"
              />
            </div>
            <div>
              <label className="block font-bold mb-1">اسم البنك</label>
              <input
                value={data.settings.bank_name || ''}
                onChange={(e) =>
                  updateData((p) => ({ ...p, settings: { ...p.settings, bank_name: e.target.value } }))
                }
                className="w-full border border-slate-300 rounded-xl px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-bold mb-1">رقم الحساب البنكي</label>
              <input
                value={data.settings.bank_account_number || ''}
                onChange={(e) =>
                  updateData((p) => ({
                    ...p,
                    settings: { ...p.settings, bank_account_number: e.target.value },
                  }))
                }
                className="w-full border border-slate-300 rounded-xl px-3 py-2 font-mono"
              />
            </div>
          </div>
          <div className="flex flex-wrap gap-4 pt-2 border-t border-slate-100 font-bold">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={data.settings.notify_telegram_on_order}
                onChange={(e) =>
                  updateData((p) => ({
                    ...p,
                    settings: { ...p.settings, notify_telegram_on_order: e.target.checked },
                  }))
                }
                className="accent-emerald-600"
              />
              إرسال إشعار تيليغرام للمدير عند وصول طلب جديد
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={data.settings.allow_cod}
                onChange={(e) =>
                  updateData((p) => ({ ...p, settings: { ...p.settings, allow_cod: e.target.checked } }))
                }
                className="accent-emerald-600"
              />
              تفعيل الدفع عند الاستلام
            </label>
            <button
              type="button"
              onClick={() => {
                setData(EMPTY_STORE_DATA);
                saveLocalStoreData(EMPTY_STORE_DATA);
              }}
              className="ms-auto text-rose-600 hover:underline cursor-pointer"
            >
              تفريغ المسودة المحلية
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
