import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BadgePercent,
  Calculator,
  Download,
  Loader2,
  Plus,
  Receipt,
  Trash2,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import type { StoreExpense, StoreOrder, StorePublicData } from '../../bridge/types';
import {
  addStoreExpenseInSheets,
  deleteStoreExpenseInSheets,
} from '../../utils/storeSheets';
import { normalizeDigits } from '../../bridge/portalApi';
import { triggerBlobDownload } from '../../utils/storePrintHelpers';

interface StoreAccountingTabProps {
  storeData: StorePublicData;
  onUpdateStoreData: (next: StorePublicData) => void;
  webhookUrl: string;
  adminName?: string;
  onNotifyBanner?: (res: { success: boolean; text: string }) => void;
}

type PeriodPreset = 'today' | 'week' | 'month' | 'all' | 'custom';
type SourceFilter = 'all' | 'online' | 'pos';

const EXPENSE_CATEGORIES = [
  'شحن وتوصيل',
  'تغليف ومستلزمات',
  'تسويق وإعلانات',
  'شراء بضائع ومخزون',
  'رواتب ومكافآت',
  'إيجار ومرافق',
  'مصاريف إدارية أخرى',
];

function formatLocalYmd(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function getOrderYmd(createdAt: string): string {
  const d = new Date(createdAt);
  if (!Number.isNaN(d.getTime())) return formatLocalYmd(d);
  const m = String(createdAt || '').match(/^(\d{4}-\d{2}-\d{2})/);
  return m ? m[1] : '';
}

function escapeCsvCell(raw: unknown): string {
  const s = String(raw ?? '').replace(/\r?\n/g, ' ');
  const safe = /^[=+\-@]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}

export const StoreAccountingTab: React.FC<StoreAccountingTabProps> = ({
  storeData,
  onUpdateStoreData,
  webhookUrl,
  adminName,
  onNotifyBanner,
}) => {
  const currency = storeData.settings.currency || '฿';
  const todayStr = formatLocalYmd(new Date());

  const [period, setPeriod] = useState<PeriodPreset>('month');
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>('all');
  const [customFrom, setCustomFrom] = useState(() => {
    const d = new Date();
    d.setDate(1);
    return formatLocalYmd(d);
  });
  const [customTo, setCustomTo] = useState(() => formatLocalYmd(new Date()));

  // Add Expense form state
  const [expDate, setExpDate] = useState(todayStr);
  const [expCategory, setExpCategory] = useState(EXPENSE_CATEGORIES[0]);
  const [expDesc, setExpDesc] = useState('');
  const [expAmount, setExpAmount] = useState('');
  const [savingExp, setSavingExp] = useState(false);
  const [confirmDeleteExpId, setConfirmDeleteExpId] = useState<string | null>(null);

  const dateRange = useMemo<{ from: string; to: string }>(() => {
    const now = new Date();
    if (period === 'today') {
      const ymd = formatLocalYmd(now);
      return { from: ymd, to: ymd };
    }
    if (period === 'week') {
      const start = new Date(now);
      start.setDate(now.getDate() - 6);
      return { from: formatLocalYmd(start), to: formatLocalYmd(now) };
    }
    if (period === 'month') {
      const start = new Date(now.getFullYear(), now.getMonth(), 1);
      return { from: formatLocalYmd(start), to: formatLocalYmd(now) };
    }
    if (period === 'custom') {
      return {
        from: customFrom || '0000-01-01',
        to: customTo || '9999-12-31',
      };
    }
    return { from: '', to: '' };
  }, [period, customFrom, customTo]);

  const isYmdInRange = (ymd: string): boolean => {
    if (!dateRange.from && !dateRange.to) return true;
    if (!ymd) return false;
    if (dateRange.from && ymd < dateRange.from) return false;
    if (dateRange.to && ymd > dateRange.to) return false;
    return true;
  };

  const productCostMap = useMemo(() => {
    const map = new Map<string, number>();
    storeData.products.forEach((p) => {
      if (p.cost_price !== null && p.cost_price !== undefined && Number(p.cost_price) >= 0) {
        map.set(p.id, Number(p.cost_price));
      }
    });
    return map;
  }, [storeData.products]);

  const filteredOrders = useMemo<StoreOrder[]>(() => {
    return storeData.orders.filter((o) => {
      if (o.status === 'cancelled') return false;
      const src: 'online' | 'pos' = o.order_source === 'pos' ? 'pos' : 'online';
      if (sourceFilter !== 'all' && src !== sourceFilter) return false;
      return isYmdInRange(getOrderYmd(o.created_at));
    });
  }, [storeData.orders, sourceFilter, dateRange]);

  const filteredExpenses = useMemo<StoreExpense[]>(() => {
    return (storeData.expenses || []).filter((e) => {
      const ymd = (e.date || '').trim() || getOrderYmd(e.created_at);
      return isYmdInRange(ymd);
    });
  }, [storeData.expenses, dateRange]);

  const metrics = useMemo(() => {
    let grossCollectedSales = 0;
    let shippingCollected = 0;
    let couponDiscounts = 0;
    let subscriberDiscounts = 0;
    let adminDiscounts = 0;
    let cogsTotal = 0;
    let missingCostItemsCount = 0;

    const orderRows = filteredOrders.map((o) => {
      const total = Math.max(0, Number(o.total) || 0);
      const delivery = Math.max(0, Number(o.delivery_fee) || 0);
      const coupDisc = Math.max(0, Number(o.discount_amount) || 0);
      const subDisc = Math.max(0, Number(o.subscriber_discount) || 0);
      const admDisc = Math.max(0, Number(o.admin_discount) || 0);

      grossCollectedSales += total;
      shippingCollected += delivery;
      couponDiscounts += coupDisc;
      subscriberDiscounts += subDisc;
      adminDiscounts += admDisc;

      let orderCogs = 0;
      o.items.forEach((it) => {
        const unitCost =
          it.cost_price !== null && it.cost_price !== undefined && Number(it.cost_price) >= 0
            ? Number(it.cost_price)
            : productCostMap.get(it.product_id);
        if (unitCost === undefined) {
          missingCostItemsCount += it.qty;
        } else {
          orderCogs += unitCost * it.qty;
        }
      });
      cogsTotal += orderCogs;

      return {
        order: o,
        total,
        delivery,
        netProducts: Math.max(0, total - delivery),
        orderCogs,
        totalDisc: coupDisc + subDisc + admDisc,
        admDisc,
        estimatedMargin: total - orderCogs,
      };
    });

    const netProductSales = Math.max(0, grossCollectedSales - shippingCollected);
    const totalDiscountsGranted = couponDiscounts + subscriberDiscounts + adminDiscounts;
    const totalExpenses = filteredExpenses.reduce(
      (sum, e) => sum + Math.max(0, Number(e.amount) || 0),
      0
    );
    const grossProductMargin = netProductSales - cogsTotal;
    const netProfit = grossCollectedSales - cogsTotal - totalExpenses;

    return {
      grossCollectedSales,
      shippingCollected,
      netProductSales,
      couponDiscounts,
      subscriberDiscounts,
      adminDiscounts,
      totalDiscountsGranted,
      cogsTotal,
      missingCostItemsCount,
      totalExpenses,
      grossProductMargin,
      netProfit,
      orderRows,
    };
  }, [filteredOrders, filteredExpenses, productCostMap]);

  const handleAddExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanAmount = Math.max(0, Number(normalizeDigits(expAmount)) || 0);
    if (cleanAmount <= 0 || !expDesc.trim()) return;

    setSavingExp(true);
    try {
      const res = await addStoreExpenseInSheets(webhookUrl, {
        date: expDate || todayStr,
        category: expCategory.trim() || 'مصروفات تشغيلية',
        description: expDesc.trim(),
        amount: cleanAmount,
        recorded_by: adminName || 'الإدارة',
      });
      if (res.expense) {
        onUpdateStoreData({
          ...storeData,
          expenses: [res.expense, ...(storeData.expenses || []).filter((x) => x.id !== res.expense!.id)],
        });
      }
      setExpDesc('');
      setExpAmount('');
      onNotifyBanner?.({ success: res.success, text: res.message });
    } finally {
      setSavingExp(false);
    }
  };

  const handleDeleteExpense = async (id: string) => {
    const nextStore: StorePublicData = {
      ...storeData,
      expenses: (storeData.expenses || []).filter((e) => e.id !== id),
    };
    onUpdateStoreData(nextStore);
    setConfirmDeleteExpId(null);
    const res = await deleteStoreExpenseInSheets(webhookUrl, id);
    onNotifyBanner?.({ success: res.success, text: res.message });
  };

  const handleExportCsv = () => {
    const headers = [
      'النوع',
      'التاريخ',
      'الرقم المرجعي',
      'البيان / العميل',
      'المصدر / التصنيف',
      'المبلغ المحصل',
      'التكلفة / المصروف',
      'خصم كوبون',
      'خصم مشترك',
      'خصم إداري',
      'سبب الخصم الإداري',
      'رسوم التوصيل',
    ];
    const lines: string[] = [headers.map(escapeCsvCell).join(',')];

    metrics.orderRows.forEach((row) => {
      const o = row.order;
      lines.push(
        [
          'مبيعات',
          getOrderYmd(o.created_at),
          o.id,
          o.customer_name,
          o.order_source === 'pos' ? `POS (${o.cashier_name || 'الكاشير'})` : 'المتجر الإلكتروني',
          row.total,
          row.orderCogs,
          o.discount_amount || 0,
          o.subscriber_discount || 0,
          o.admin_discount || 0,
          o.admin_discount_reason || '',
          row.delivery,
        ]
          .map(escapeCsvCell)
          .join(',')
      );
    });

    filteredExpenses.forEach((exp) => {
      lines.push(
        [
          'مصروف',
          exp.date,
          exp.id,
          exp.description,
          exp.category,
          0,
          exp.amount,
          0,
          0,
          0,
          '',
          0,
        ]
          .map(escapeCsvCell)
          .join(',')
      );
    });

    const csvContent = `\uFEFF${lines.join('\r\n')}`;
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    triggerBlobDownload(blob, `store-accounting-${todayStr}.csv`);
  };

  return (
    <div className="space-y-5">
      {/* Period & Source Filter Bar */}
      <div className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'today', label: 'اليوم' },
              { id: 'week', label: 'آخر 7 أيام' },
              { id: 'month', label: 'هذا الشهر' },
              { id: 'all', label: 'كل الفترات' },
              { id: 'custom', label: 'فترة مخصصة' },
            ] as const
          ).map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setPeriod(p.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-extrabold cursor-pointer ${
                period === p.id
                  ? 'bg-emerald-800 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl border border-slate-200">
            {(
              [
                { id: 'all', label: 'الكل' },
                { id: 'online', label: 'المتجر الإلكتروني' },
                { id: 'pos', label: 'كاشير POS' },
              ] as const
            ).map((sf) => (
              <button
                key={sf.id}
                type="button"
                onClick={() => setSourceFilter(sf.id)}
                className={`px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                  sourceFilter === sf.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {sf.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleExportCsv}
            className="px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-emerald-700" />
            <span>تصدير CSV</span>
          </button>
        </div>

        {period === 'custom' && (
          <div className="w-full pt-2 border-t border-slate-100 flex flex-wrap items-center gap-3 text-xs">
            <label className="inline-flex items-center gap-1.5 font-bold text-slate-700">
              <span>من:</span>
              <input
                type="date"
                dir="ltr"
                value={customFrom}
                onChange={(e) => setCustomFrom(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-slate-50"
              />
            </label>
            <label className="inline-flex items-center gap-1.5 font-bold text-slate-700">
              <span>إلى:</span>
              <input
                type="date"
                dir="ltr"
                value={customTo}
                onChange={(e) => setCustomTo(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-slate-50"
              />
            </label>
          </div>
        )}
      </div>

      {/* 5 Summary KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
        <div className="bg-white rounded-2xl p-4 border border-slate-200 space-y-1">
          <div className="flex items-center justify-between text-xs font-bold text-slate-500">
            <span>المدخلات (المبيعات المحصلة)</span>
            <TrendingUp className="w-4 h-4 text-emerald-700" />
          </div>
          <p className="text-xl font-extrabold text-slate-900 tabular-nums">
            {metrics.grossCollectedSales} {currency}
          </p>
          <p className="text-[11px] text-slate-500 tabular-nums">
            صافي المنتجات: {metrics.netProductSales} · التوصيل: {metrics.shippingCollected}
          </p>
        </div>

        <div className="bg-white rounded-2xl p-4 border border-slate-200 space-y-1">
          <div className="flex items-center justify-between text-xs font-bold text-slate-500">
            <span>تكلفة البضاعة المباعة</span>
            <Receipt className="w-4 h-4 text-slate-600" />
          </div>
          <p className="text-xl font-extrabold text-slate-900 tabular-nums">
            {metrics.cogsTotal} {currency}
          </p>
          <p className="text-[11px] text-slate-500">
            {metrics.missingCostItemsCount > 0
              ? `يوجد ${metrics.missingCostItemsCount} قطعة بدون سعر تكلفة مسجل`
              : 'مكتمل لجميع القطع المباعة'}
          </p>
        </div>

        <div className="bg-white rounded-2xl p-4 border border-slate-200 space-y-1">
          <div className="flex items-center justify-between text-xs font-bold text-slate-500">
            <span>الخصومات الممنوحة</span>
            <BadgePercent className="w-4 h-4 text-amber-600" />
          </div>
          <p className="text-xl font-extrabold text-amber-800 tabular-nums">
            {metrics.totalDiscountsGranted} {currency}
          </p>
          <p className="text-[11px] text-slate-500 tabular-nums">
            كوبون: {metrics.couponDiscounts} · مشتركين: {metrics.subscriberDiscounts} · إداري:{' '}
            {metrics.adminDiscounts}
          </p>
        </div>

        <div className="bg-white rounded-2xl p-4 border border-slate-200 space-y-1">
          <div className="flex items-center justify-between text-xs font-bold text-slate-500">
            <span>المصروفات التشغيلية</span>
            <TrendingDown className="w-4 h-4 text-rose-600" />
          </div>
          <p className="text-xl font-extrabold text-rose-800 tabular-nums">
            {metrics.totalExpenses} {currency}
          </p>
          <p className="text-[11px] text-slate-500 tabular-nums">
            عدد البنود المسجلة: {filteredExpenses.length}
          </p>
        </div>

        <div
          className={`rounded-2xl p-4 border space-y-1 ${
            metrics.netProfit >= 0
              ? 'bg-emerald-50 border-emerald-200'
              : 'bg-rose-50 border-rose-200'
          }`}
        >
          <div className="flex items-center justify-between text-xs font-extrabold text-slate-700">
            <span>صافي الربح التقديري</span>
            <Calculator className="w-4 h-4 text-emerald-800" />
          </div>
          <p
            className={`text-xl font-extrabold tabular-nums ${
              metrics.netProfit >= 0 ? 'text-emerald-900' : 'text-rose-800'
            }`}
          >
            {metrics.netProfit} {currency}
          </p>
          <p className="text-[11px] text-slate-600 tabular-nums">
            ربح المنتجات الصافي: {metrics.grossProductMargin} {currency}
          </p>
        </div>
      </div>

      {metrics.missingCostItemsCount > 0 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs font-bold text-amber-900 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 text-amber-700" />
          <span>
            تذكير: أدخل «سعر التكلفة» داخل نموذج كل منتج لحساب صافي الأرباح بدقة لكل الطلبات الجديدة.
          </span>
        </div>
      )}

      {/* Main Split: Orders Ledger + Expenses Ledger */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Orders Revenue & Discounts Breakdown */}
        <div className="lg:col-span-7 bg-white rounded-2xl p-5 border border-slate-200 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-sm font-extrabold text-slate-900">
              تفاصيل المدخلات والخصومات ({metrics.orderRows.length} فاتورة)
            </h4>
          </div>

          {metrics.orderRows.length === 0 ? (
            <p className="text-xs text-slate-500 py-8 text-center">
              لا توجد فواتير مسجلة ضمن الفترة والمصدر المختارين.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-right">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-2 pl-2 font-bold">الفاتورة</th>
                    <th className="py-2 px-2 font-bold">العميل والمصدر</th>
                    <th className="py-2 px-2 font-bold">المحصل</th>
                    <th className="py-2 px-2 font-bold">التكلفة</th>
                    <th className="py-2 pr-2 font-bold">الخصومات</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {metrics.orderRows.map((row) => {
                    const o = row.order;
                    return (
                      <tr key={o.id} className="hover:bg-slate-50/70">
                        <td className="py-2.5 pl-2 align-top">
                          <div className="font-mono font-extrabold text-slate-900">{o.id}</div>
                          <div className="text-[10px] text-slate-500">
                            {getOrderYmd(o.created_at)}
                          </div>
                        </td>
                        <td className="py-2.5 px-2 align-top">
                          <div className="font-bold text-slate-800">{o.customer_name}</div>
                          <div className="text-[10px] text-slate-500">
                            {o.order_source === 'pos'
                              ? `كاشير POS · ${o.cashier_name || 'موظف'}`
                              : 'المتجر الإلكتروني'}
                          </div>
                        </td>
                        <td className="py-2.5 px-2 align-top font-extrabold text-emerald-900 tabular-nums whitespace-nowrap">
                          {row.total} {currency}
                          {row.delivery > 0 && (
                            <span className="block text-[10px] font-normal text-slate-500">
                              شحن: {row.delivery}
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-2 align-top font-bold text-slate-700 tabular-nums whitespace-nowrap">
                          {row.orderCogs} {currency}
                        </td>
                        <td className="py-2.5 pr-2 align-top tabular-nums">
                          {row.totalDisc === 0 ? (
                            <span className="text-slate-400">0</span>
                          ) : (
                            <div className="space-y-0.5">
                              <span className="font-extrabold text-amber-800">
                                -{row.totalDisc} {currency}
                              </span>
                              {row.admDisc > 0 && (
                                <div className="text-[10px] text-amber-700">
                                  إداري: -{row.admDisc}
                                  {o.admin_discount_reason ? ` (${o.admin_discount_reason})` : ''}
                                </div>
                              )}
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Operational Expenses Ledger (متجر_المصروفات) */}
        <div className="lg:col-span-5 bg-white rounded-2xl p-5 border border-slate-200 space-y-4">
          <div>
            <h4 className="text-sm font-extrabold text-slate-900">
              المخرجات والمصروفات التشغيلية (متجر_المصروفات)
            </h4>
            <p className="text-[11px] text-slate-500 mt-0.5">
              سجّل مصروفات التوصيل أو الإعلانات أو المشتريات لاحتساب صافي الربح الفعلي.
            </p>
          </div>

          <form onSubmit={handleAddExpense} className="space-y-2.5 rounded-xl bg-slate-50 p-3.5 border border-slate-200">
            <div className="grid grid-cols-2 gap-2">
              <input
                type="date"
                dir="ltr"
                required
                value={expDate}
                onChange={(e) => setExpDate(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs"
              />
              <select
                value={expCategory}
                onChange={(e) => setExpCategory(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold"
              >
                {EXPENSE_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
            <input
              required
              value={expDesc}
              onChange={(e) => setExpDesc(e.target.value)}
              placeholder="وصف المصروف (مثال: كراتين تغليف / إعلان إنستغرام)"
              className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs"
            />
            <div className="flex items-center gap-2">
              <input
                required
                type="number"
                min="0.01"
                step="0.01"
                dir="ltr"
                value={expAmount}
                onChange={(e) => setExpAmount(e.target.value)}
                placeholder={`المبلغ (${currency})`}
                className="flex-1 px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs tabular-nums"
              />
              <button
                type="submit"
                disabled={savingExp}
                className="px-4 py-2 rounded-xl bg-emerald-800 hover:bg-emerald-900 disabled:opacity-60 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
              >
                {savingExp ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Plus className="w-3.5 h-3.5" />
                )}
                <span>تسجيل مصروف</span>
              </button>
            </div>
          </form>

          {filteredExpenses.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center">
              لا توجد مصروفات مسجلة في هذه الفترة.
            </p>
          ) : (
            <div className="space-y-2 max-h-[380px] overflow-y-auto">
              {filteredExpenses.map((exp) => (
                <div
                  key={exp.id}
                  className="p-3 rounded-xl border border-slate-200 bg-slate-50/70 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-extrabold text-slate-900 truncate">{exp.description}</div>
                    <div className="text-[11px] text-slate-500">
                      {exp.date} · {exp.category}
                      {exp.recorded_by ? ` · ${exp.recorded_by}` : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="font-extrabold text-rose-800 tabular-nums">
                      -{exp.amount} {currency}
                    </span>
                    {confirmDeleteExpId === exp.id ? (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => void handleDeleteExpense(exp.id)}
                          className="px-2 py-1 rounded bg-rose-600 text-white text-[10px] font-bold cursor-pointer"
                        >
                          حذف
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteExpId(null)}
                          className="px-2 py-1 rounded bg-slate-200 text-slate-700 text-[10px] font-bold cursor-pointer"
                        >
                          إلغاء
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteExpId(exp.id)}
                        className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-400 hover:text-rose-700 cursor-pointer"
                        title="حذف المصروف"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
