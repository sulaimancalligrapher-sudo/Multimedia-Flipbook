import React, { useState } from 'react';
import { FileText, PackageSearch, RefreshCw } from 'lucide-react';
import type { StoreCityZone, StoreOrder, StoreOrderStatus, StoreSettings } from '../../bridge/types';
import { findStoreCityZone, trackStoreOrderInSheets } from '../../utils/storeSheets';
import type { SupportedLang } from '../../bridge/translations';
import { getLocalizedStoreCityName, getStoreUiText } from '../../utils/storeI18n';
import { StoreReceiptExportModal } from './StoreReceiptExportModal';

const STATUS_STYLE: Record<StoreOrderStatus, { key: string; color: string }> = {
  pending: { key: 'status_pending', color: 'text-amber-800 bg-amber-50 border-amber-200' },
  confirmed: { key: 'status_confirmed', color: 'text-sky-800 bg-sky-50 border-sky-200' },
  shipped: { key: 'status_shipped', color: 'text-indigo-800 bg-indigo-50 border-indigo-200' },
  delivered: { key: 'status_delivered', color: 'text-emerald-800 bg-emerald-50 border-emerald-200' },
  cancelled: { key: 'status_cancelled', color: 'text-rose-800 bg-rose-50 border-rose-200' },
};

interface OrdersTrackingViewProps {
  savedOrders: StoreOrder[];
  settings: StoreSettings;
  cities?: StoreCityZone[];
  webhookUrl: string;
  lang?: SupportedLang;
  onUpdateSavedOrder: (order: StoreOrder) => void;
}

export const OrdersTrackingView: React.FC<OrdersTrackingViewProps> = ({
  savedOrders,
  settings,
  cities = [],
  webhookUrl,
  lang = 'ar',
  onUpdateSavedOrder,
}) => {
  const tUi = (key: string) => getStoreUiText(settings, key, lang);
  const [orderIdInput, setOrderIdInput] = useState('');
  const [phoneInput, setPhoneInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [trackedOrder, setTrackedOrder] = useState<StoreOrder | null>(null);
  const [receiptOrder, setReceiptOrder] = useState<StoreOrder | null>(null);

  const localeTag = lang === 'th' ? 'th-TH' : lang === 'en' ? 'en-US' : 'ar-SA';

  const handleLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setLoading(true);
    try {
      const res = await trackStoreOrderInSheets(webhookUrl, orderIdInput.trim(), phoneInput.trim());
      if (res.success && res.order) {
        setTrackedOrder(res.order);
        onUpdateSavedOrder(res.order);
      } else {
        setTrackedOrder(null);
        setErrorMsg(
          res.error ||
            (lang === 'th'
              ? 'ไม่พบคำสั่งซื้อที่ตรงกับข้อมูล'
              : lang === 'en'
              ? 'Order not found'
              : 'تعذر العثور على الطلب')
        );
      }
    } finally {
      setLoading(false);
    }
  };

  const refreshSaved = async (order: StoreOrder) => {
    setLoading(true);
    setErrorMsg('');
    try {
      const res = await trackStoreOrderInSheets(webhookUrl, order.id, order.customer_phone);
      if (res.success && res.order) {
        onUpdateSavedOrder(res.order);
        setTrackedOrder(res.order);
      } else {
        setErrorMsg(
          res.error ||
            (lang === 'th'
              ? 'ไม่สามารถอัปเดตสถานะได้'
              : lang === 'en'
              ? 'Failed to refresh order status'
              : 'تعذر تحديث حالة الطلب')
        );
      }
    } finally {
      setLoading(false);
    }
  };

  const renderOrderCard = (order: StoreOrder, allowRefresh = false) => {
    const st = STATUS_STYLE[order.status] || STATUS_STYLE.pending;
    const cityZone = findStoreCityZone(cities, order.customer_city);
    const displayCity = cityZone ? getLocalizedStoreCityName(cityZone, lang) : order.customer_city;
    return (
      <div key={order.id} className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
          <div>
            <span className="font-mono text-base font-extrabold text-slate-900">{order.id}</span>
            <p className="text-xs text-slate-500 mt-0.5">
              {new Date(order.created_at).toLocaleString(localeTag)} · {displayCity}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span className={`rounded-lg border px-2.5 py-1 text-xs font-extrabold ${st.color}`}>
              {tUi(st.key)}
            </span>
            {allowRefresh && (
              <button
                type="button"
                onClick={() => refreshSaved(order)}
                className="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:text-slate-900 cursor-pointer"
                title={tUi('track_order_btn')}
              >
                <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
              </button>
            )}
          </div>
        </div>

        <div className="space-y-1.5 text-sm">
          {order.items.map((item, idx) => (
            <div key={`${item.product_id}-${idx}`} className="space-y-0.5">
              <div className="flex justify-between text-slate-700">
                <span>
                  {item.name} {item.variant ? `(${item.variant})` : ''} × {item.qty}
                </span>
                <span className="tabular-nums font-bold text-slate-900">
                  {item.line_total} {settings.currency}
                </span>
              </div>
              {item.custom_text && (
                <p className="text-xs font-bold text-teal-800">
                  {item.custom_text}
                </p>
              )}
            </div>
          ))}
        </div>

        <div className="border-t border-slate-100 pt-2.5 space-y-1 text-xs">
          <div className="flex justify-between text-slate-600">
            <span>{tUi('subtotal_label')}</span>
            <span className="tabular-nums font-bold text-slate-900">
              {order.subtotal} {settings.currency}
            </span>
          </div>
          <div className="flex justify-between text-slate-600">
            <span>{tUi('delivery_fee_label')}</span>
            <span className="tabular-nums font-bold text-slate-900">
              {order.delivery_fee === 0
                ? tUi('free_label')
                : `${order.delivery_fee} ${settings.currency}`}
            </span>
          </div>
          {order.discount_amount > 0 && (
            <div className="flex justify-between text-emerald-700 font-bold">
              <span>
                {tUi('coupon_discount_label')} ({order.coupon_code})
              </span>
              <span className="tabular-nums">
                -{order.discount_amount} {settings.currency}
              </span>
            </div>
          )}
          {(order.subscriber_discount || 0) > 0 && (
            <div className="flex justify-between text-emerald-700 font-bold">
              <span>
                {tUi('subscriber_discount_applied_label')}{' '}
                {order.subscriber_id ? `(#${order.subscriber_id})` : ''}
              </span>
              <span className="tabular-nums">
                -{order.subscriber_discount} {settings.currency}
              </span>
            </div>
          )}
          {(order.admin_discount || 0) > 0 && (
            <div className="flex justify-between text-amber-800 font-bold">
              <span>
                {lang === 'th'
                  ? 'ส่วนลดพิเศษจากผู้ดูแล'
                  : lang === 'en'
                  ? 'Admin Custom Discount'
                  : 'خصم إداري خاص'}
                {order.admin_discount_reason ? ` (${order.admin_discount_reason})` : ''}
              </span>
              <span className="tabular-nums">
                -{order.admin_discount} {settings.currency}
              </span>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-sm">
          <span className="text-xs text-slate-500">
            {order.payment_method === 'cash'
              ? lang === 'th'
                ? 'เงินสด (POS)'
                : lang === 'en'
                ? 'Cash (POS)'
                : 'نقداً (كاش)'
              : order.payment_method === 'bank_transfer'
              ? tUi('bank_transfer_title')
              : order.payment_method === 'cod'
              ? tUi('cod_label')
              : tUi('direct_contact_payment_label')}
          </span>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => setReceiptOrder(order)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-100 px-3 py-1.5 text-xs font-extrabold text-slate-800 cursor-pointer transition-colors"
            >
              <FileText className="h-3.5 w-3.5 text-emerald-800" />
              <span>
                {lang === 'th'
                  ? 'ใบเสร็จ (PDF / รูปภาพ)'
                  : lang === 'en'
                  ? 'Invoice (PDF / Image)'
                  : 'الفاتورة (PDF / صورة)'}
              </span>
            </button>
            <span className="font-extrabold text-emerald-900 tabular-nums">
              {tUi('total_label')} {order.total} {settings.currency}
            </span>
          </div>
        </div>
      </div>
    );
  };

  return (
    <section className="mx-auto max-w-4xl px-4 py-10 space-y-8">
      <div className="space-y-2">
        <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 font-amiri">
          {tUi('orders_title')}
        </h1>
        <p className="text-sm text-slate-600">{tUi('orders_subtitle')}</p>
      </div>

      <form
        onSubmit={handleLookup}
        className="rounded-2xl border border-slate-200 bg-white p-6 grid grid-cols-1 md:grid-cols-3 gap-4 items-end shadow-xs"
      >
        <div>
          <label className="mb-1.5 block text-xs font-bold text-slate-700">{tUi('order_id_label')}</label>
          <input
            required
            dir="ltr"
            value={orderIdInput}
            onChange={(e) => setOrderIdInput(e.target.value)}
            placeholder="ORD-1001"
            className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-sm font-mono text-slate-900 focus:border-emerald-700 focus:bg-white focus:outline-none"
          />
        </div>
        <div>
          <label className="mb-1.5 block text-xs font-bold text-slate-700">
            {tUi('order_phone_label')}
          </label>
          <input
            required
            dir="ltr"
            value={phoneInput}
            onChange={(e) => setPhoneInput(e.target.value)}
            placeholder="05xxxxxxxx"
            className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-sm tabular-nums text-slate-900 focus:border-emerald-700 focus:bg-white focus:outline-none"
          />
        </div>
        <button
          type="submit"
          disabled={loading}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-800 px-5 py-2.5 text-sm font-extrabold text-white hover:bg-emerald-900 disabled:opacity-60 cursor-pointer"
        >
          <PackageSearch className="h-4 w-4" />
          <span>{loading ? tUi('searching_btn') : tUi('track_order_btn')}</span>
        </button>
      </form>

      {errorMsg && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-bold text-rose-800">
          {errorMsg}
        </div>
      )}

      {trackedOrder && (
        <div className="space-y-3">
          <h2 className="text-base font-extrabold text-slate-900">{tUi('search_result_title')}</h2>
          {renderOrderCard(trackedOrder)}
        </div>
      )}

      <div className="space-y-4">
        <h2 className="text-lg font-extrabold text-slate-900">{tUi('saved_orders_title')}</h2>
        {savedOrders.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
            {tUi('no_saved_orders')}
          </div>
        ) : (
          <div className="space-y-4">{savedOrders.map((o) => renderOrderCard(o, true))}</div>
        )}
      </div>

      {receiptOrder && (
        <StoreReceiptExportModal
          order={receiptOrder}
          settings={settings}
          cities={cities}
          webhookUrl={webhookUrl}
          allowThermalPrint={false}
          onClose={() => setReceiptOrder(null)}
        />
      )}
    </section>
  );
};
