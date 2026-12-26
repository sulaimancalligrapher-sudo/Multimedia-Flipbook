import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Bluetooth,
  Check,
  Copy,
  ExternalLink,
  FileText,
  Image as ImageIcon,
  Loader2,
  Printer,
  Receipt,
  Send,
  Share2,
  Usb,
  X,
} from 'lucide-react';
import type { StoreCityZone, StoreOrder, StoreSettings } from '../../bridge/types';
import {
  buildA4PdfBlobFromCanvases,
  drawCode128OnCanvas,
  getCode128SvgRects,
  shareBlobFileIfSupported,
  triggerScopedPrint,
} from '../../utils/storePrintHelpers';
import { DEFAULT_WEBHOOK_URL } from '../../bridge/portalApi';
import { getSavedPortalBotUsername } from '../../utils/portalSheets';
import {
  blobToBase64Raw,
  findStoreCityZone,
  sendStoreInvoiceToTelegram,
} from '../../utils/storeSheets';

interface StoreReceiptExportModalProps {
  order: StoreOrder;
  settings: StoreSettings;
  cities?: StoreCityZone[];
  webhookUrl?: string;
  botUsername?: string;
  allowThermalPrint?: boolean;
  onClose: () => void;
}

type PreviewLayoutMode = 'a4' | 'thermal80' | 'thermal58';

function getPaymentMethodArabic(order: StoreOrder): string {
  if (order.payment_method === 'cash') return 'نقداً (كاش)';
  if (order.payment_method === 'bank_transfer') {
    return order.bank_reference
      ? `تحويل بنكي (مرجع: ${order.bank_reference})`
      : 'تحويل بنكي';
  }
  if (order.payment_method === 'cod') return 'الدفع عند الاستلام';
  return 'تواصل مباشر مع الإدارة';
}

function getOrderStatusArabic(status: StoreOrder['status']): string {
  if (status === 'confirmed') return 'تم التأكيد';
  if (status === 'shipped') return 'جاري التوصيل';
  if (status === 'delivered') return 'تم التسليم / مكتمل';
  if (status === 'cancelled') return 'ملغي';
  return 'قيد المراجعة';
}

function drawWrappedTextRtl(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number
): number {
  const words = String(text || '').split(/\s+/);
  let line = '';
  let curY = y;
  for (let i = 0; i < words.length; i++) {
    const testLine = line ? `${line} ${words[i]}` : words[i];
    if (ctx.measureText(testLine).width > maxWidth && line) {
      ctx.fillText(line, x, curY);
      line = words[i];
      curY += lineHeight;
    } else {
      line = testLine;
    }
  }
  if (line) {
    ctx.fillText(line, x, curY);
    curY += lineHeight;
  }
  return curY;
}

async function renderA4InvoiceCanvases(
  order: StoreOrder,
  settings: StoreSettings,
  cities: StoreCityZone[]
): Promise<HTMLCanvasElement[]> {
  if (typeof document !== 'undefined' && (document as any).fonts?.ready) {
    try {
      await (document as any).fonts.ready;
    } catch {}
  }

  const W = 1240;
  const H = 1754;
  const pad = 76;
  const currency = settings.currency || '฿';
  const cityZone = findStoreCityZone(cities, order.customer_city);
  const cityLabel = cityZone?.name || order.customer_city || (order.order_source === 'pos' ? 'استلام مباشر' : '—');
  const fontFamily = "'Cairo', system-ui, -apple-system, sans-serif";

  const pages: HTMLCanvasElement[] = [];
  const items = order.items || [];
  const firstPageCap = 12;
  const nextPageCap = 20;
  const chunks: typeof items[] = [];
  if (items.length <= firstPageCap) {
    chunks.push(items);
  } else {
    chunks.push(items.slice(0, firstPageCap));
    let idx = firstPageCap;
    while (idx < items.length) {
      chunks.push(items.slice(idx, idx + nextPageCap));
      idx += nextPageCap;
    }
  }

  const drawHeader = (ctx: CanvasRenderingContext2D, pageNum: number, totalPages: number) => {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, W, H);

    // Top emerald accent rule
    ctx.fillStyle = '#065f46';
    ctx.fillRect(0, 0, W, 18);

    ctx.save();
    (ctx as any).direction = 'rtl';
    ctx.textAlign = 'right';
    ctx.fillStyle = '#0f172a';
    ctx.font = `800 38px ${fontFamily}`;
    ctx.fillText(settings.store_name || 'المتجر الإلكتروني', W - pad, 95);

    ctx.fillStyle = '#475569';
    ctx.font = `600 20px ${fontFamily}`;
    const subLine =
      order.order_source === 'pos'
        ? 'فاتورة مبيعات (نقطة البيع / الكاشير)'
        : 'فاتورة طلب إلكتروني';
    ctx.fillText(subLine, W - pad, 132);

    // Left block: Invoice ID & Date
    ctx.textAlign = 'left';
    ctx.fillStyle = '#065f46';
    ctx.font = `800 32px ${fontFamily}`;
    ctx.fillText(`#${order.id}`, pad, 92);
    ctx.fillStyle = '#475569';
    ctx.font = `600 18px ${fontFamily}`;
    const dateStr = new Date(order.created_at).toLocaleString('en-GB', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
    ctx.fillText(dateStr, pad, 126);
    if (totalPages > 1) {
      ctx.fillText(`صفحة ${pageNum} / ${totalPages}`, pad, 152);
    }

    // Hairline divider
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(pad, 165);
    ctx.lineTo(W - pad, 165);
    ctx.stroke();
    ctx.restore();
  };

  for (let pIdx = 0; pIdx < chunks.length; pIdx++) {
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d')!;
    drawHeader(ctx, pIdx + 1, chunks.length);

    let y = 195;

    if (pIdx === 0) {
      // Customer & Payment Info Box
      ctx.fillStyle = '#f8fafc';
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 1.5;
      ctx.fillRect(pad, y, W - pad * 2, 168);
      ctx.strokeRect(pad, y, W - pad * 2, 168);

      ctx.save();
      (ctx as any).direction = 'rtl';
      ctx.textAlign = 'right';
      const rightColX = W - pad - 24;
      const leftColX = W / 2 - 24;

      ctx.fillStyle = '#0f172a';
      ctx.font = `700 20px ${fontFamily}`;
      ctx.fillText(`العميل: ${order.customer_name || 'عميل مباشر'}`, rightColX, y + 40);
      ctx.fillStyle = '#334155';
      ctx.font = `600 18px ${fontFamily}`;
      ctx.fillText(`الجوال: ${order.customer_phone || '—'}`, rightColX, y + 74);
      ctx.fillText(`المنطقة: ${cityLabel}`, rightColX, y + 108);
      if (order.customer_address) {
        ctx.fillText(
          `العنوان: ${order.customer_address.slice(0, 48)}`,
          rightColX,
          y + 142
        );
      }

      // Second column (payment, status, cashier/subscriber)
      ctx.fillStyle = '#0f172a';
      ctx.font = `700 19px ${fontFamily}`;
      ctx.fillText(`الدفع: ${getPaymentMethodArabic(order)}`, leftColX, y + 40);
      ctx.fillStyle = '#334155';
      ctx.font = `600 18px ${fontFamily}`;
      ctx.fillText(`الحالة: ${getOrderStatusArabic(order.status)}`, leftColX, y + 74);
      if (order.subscriber_id) {
        ctx.fillText(`رقم المشترك: #${order.subscriber_id}`, leftColX, y + 108);
      } else if (order.cashier_name) {
        ctx.fillText(`الكاشير: ${order.cashier_name}`, leftColX, y + 108);
      }
      if (order.subscriber_id && order.cashier_name) {
        ctx.fillText(`الكاشير: ${order.cashier_name}`, leftColX, y + 142);
      }
      ctx.restore();

      y += 196;
    }

    // Table Header
    const colWidths = [440, 170, 120, 170, W - pad * 2 - 900]; // Item, SKU, Qty, Unit, Total
    const tableW = W - pad * 2;
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(pad, y, tableW, 50);

    ctx.save();
    (ctx as any).direction = 'rtl';
    ctx.fillStyle = '#ffffff';
    ctx.font = `700 19px ${fontFamily}`;
    ctx.textAlign = 'right';
    ctx.fillText('المنتج', W - pad - 18, y + 32);
    ctx.textAlign = 'center';
    ctx.fillText('SKU', W - pad - colWidths[0] - colWidths[1] / 2, y + 32);
    ctx.fillText('الكمية', W - pad - colWidths[0] - colWidths[1] - colWidths[2] / 2, y + 32);
    ctx.fillText(
      'السعر',
      W - pad - colWidths[0] - colWidths[1] - colWidths[2] - colWidths[3] / 2,
      y + 32
    );
    ctx.textAlign = 'left';
    ctx.fillText('الإجمالي', pad + 18, y + 32);
    ctx.restore();

    y += 50;

    // Rows
    const pageItems = chunks[pIdx];
    for (let i = 0; i < pageItems.length; i++) {
      const it = pageItems[i];
      const hasExtra = Boolean(it.variant || it.custom_text);
      const rowH = hasExtra ? 68 : 54;
      ctx.fillStyle = i % 2 === 0 ? '#ffffff' : '#f8fafc';
      ctx.fillRect(pad, y, tableW, rowH);
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 1;
      ctx.strokeRect(pad, y, tableW, rowH);

      ctx.save();
      (ctx as any).direction = 'rtl';
      ctx.fillStyle = '#0f172a';
      ctx.font = `700 19px ${fontFamily}`;
      ctx.textAlign = 'right';
      ctx.fillText(String(it.name || '').slice(0, 36), W - pad - 18, y + (hasExtra ? 28 : 34));
      if (hasExtra) {
        ctx.fillStyle = '#475569';
        ctx.font = `600 15px ${fontFamily}`;
        const meta = [it.variant, it.custom_text ? `نص: ${it.custom_text}` : '']
          .filter(Boolean)
          .join(' · ');
        ctx.fillText(meta.slice(0, 48), W - pad - 18, y + 52);
      }

      ctx.fillStyle = '#475569';
      ctx.font = `600 16px monospace`;
      ctx.textAlign = 'center';
      ctx.fillText(
        String(it.sku || '—').slice(0, 14),
        W - pad - colWidths[0] - colWidths[1] / 2,
        y + 34
      );
      ctx.fillStyle = '#0f172a';
      ctx.font = `700 19px ${fontFamily}`;
      ctx.fillText(
        String(it.qty),
        W - pad - colWidths[0] - colWidths[1] - colWidths[2] / 2,
        y + 34
      );
      ctx.fillText(
        `${it.unit_price}`,
        W - pad - colWidths[0] - colWidths[1] - colWidths[2] - colWidths[3] / 2,
        y + 34
      );
      ctx.textAlign = 'left';
      ctx.font = `800 19px ${fontFamily}`;
      ctx.fillText(`${it.line_total} ${currency}`, pad + 18, y + 34);
      ctx.restore();

      y += rowH;
    }

    // Totals summary on final page
    if (pIdx === chunks.length - 1) {
      y += 26;
      const summaryW = 470;
      const summaryX = pad;
      const summaryRows: Array<{ label: string; value: string; accent?: string; bold?: boolean }> = [
        { label: 'المجموع الفرعي:', value: `${order.subtotal} ${currency}` },
        {
          label: 'التوصيل:',
          value: order.delivery_fee === 0 ? 'مجاني' : `${order.delivery_fee} ${currency}`,
        },
      ];
      if ((order.discount_amount || 0) > 0) {
        summaryRows.push({
          label: `خصم كوبون (${order.coupon_code}):`,
          value: `-${order.discount_amount} ${currency}`,
          accent: '#047857',
        });
      }
      if ((order.subscriber_discount || 0) > 0) {
        summaryRows.push({
          label: 'خصم المشتركين:',
          value: `-${order.subscriber_discount} ${currency}`,
          accent: '#047857',
        });
      }
      if ((order.admin_discount || 0) > 0) {
        summaryRows.push({
          label: order.admin_discount_reason
            ? `خصم إداري (${order.admin_discount_reason}):`
            : 'خصم إداري خاص:',
          value: `-${order.admin_discount} ${currency}`,
          accent: '#b45309',
        });
      }
      summaryRows.push({
        label: 'الإجمالي المستحق:',
        value: `${order.total} ${currency}`,
        accent: '#065f46',
        bold: true,
      });
      if (order.amount_paid !== undefined && order.amount_paid > 0) {
        summaryRows.push({
          label: 'المبلغ المدفوع:',
          value: `${order.amount_paid} ${currency}`,
        });
        summaryRows.push({
          label: 'الباقي للعميل:',
          value: `${order.change_given ?? Math.max(0, order.amount_paid - order.total)} ${currency}`,
        });
      }

      const boxH = summaryRows.length * 38 + 24;
      ctx.fillStyle = '#f8fafc';
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1.5;
      ctx.fillRect(summaryX, y, summaryW, boxH);
      ctx.strokeRect(summaryX, y, summaryW, boxH);

      ctx.save();
      (ctx as any).direction = 'rtl';
      let sy = y + 36;
      for (const r of summaryRows) {
        if (r.bold) {
          ctx.strokeStyle = '#cbd5e1';
          ctx.beginPath();
          ctx.moveTo(summaryX + 16, sy - 24);
          ctx.lineTo(summaryX + summaryW - 16, sy - 24);
          ctx.stroke();
        }
        ctx.fillStyle = r.accent || '#0f172a';
        ctx.font = `${r.bold ? '800 22px' : '600 18px'} ${fontFamily}`;
        ctx.textAlign = 'right';
        ctx.fillText(r.label, summaryX + summaryW - 20, sy);
        ctx.textAlign = 'left';
        ctx.fillText(r.value, summaryX + 20, sy);
        sy += 38;
      }
      ctx.restore();

      // Notes on right side of summary if present
      if (order.notes) {
        ctx.save();
        (ctx as any).direction = 'rtl';
        ctx.textAlign = 'right';
        ctx.fillStyle = '#334155';
        ctx.font = `700 18px ${fontFamily}`;
        ctx.fillText('ملاحظات:', W - pad, y + 30);
        ctx.font = `500 17px ${fontFamily}`;
        drawWrappedTextRtl(ctx, order.notes, W - pad, y + 60, W - pad * 2 - summaryW - 40, 26);
        ctx.restore();
      }
    }

    // Footer barcode & thank you message
    const footerY = H - 150;
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(pad, footerY);
    ctx.lineTo(W - pad, footerY);
    ctx.stroke();

    drawCode128OnCanvas(ctx, order.id, pad, footerY + 20, 290, 62);
    ctx.fillStyle = '#475569';
    ctx.font = `600 15px monospace`;
    ctx.textAlign = 'center';
    ctx.fillText(order.id, pad + 145, footerY + 102);

    ctx.save();
    (ctx as any).direction = 'rtl';
    ctx.textAlign = 'right';
    ctx.fillStyle = '#065f46';
    ctx.font = `700 20px ${fontFamily}`;
    ctx.fillText('شكراً لتعاملكم معنا', W - pad, footerY + 52);
    if (settings.whatsapp || settings.telegram_username) {
      ctx.fillStyle = '#64748b';
      ctx.font = `600 16px ${fontFamily}`;
      ctx.fillText(
        [
          settings.whatsapp ? `WhatsApp: ${settings.whatsapp}` : '',
          settings.telegram_username ? `Telegram: @${settings.telegram_username.replace(/^@/, '')}` : '',
        ]
          .filter(Boolean)
          .join('  ·  '),
        W - pad,
        footerY + 84
      );
    }
    ctx.restore();

    pages.push(canvas);
  }

  return pages;
}

function binarizeThermalCanvas(canvas: HTMLCanvasElement): HTMLCanvasElement {
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;
  const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const d = imgData.data;
  for (let i = 0; i < d.length; i += 4) {
    const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    const v = lum < 175 ? 0 : 255;
    d[i] = v;
    d[i + 1] = v;
    d[i + 2] = v;
    d[i + 3] = 255;
  }
  ctx.putImageData(imgData, 0, 0);
  return canvas;
}

async function renderThermalReceiptCanvas(
  order: StoreOrder,
  settings: StoreSettings,
  widthPx: 576 | 384
): Promise<HTMLCanvasElement> {
  if (typeof document !== 'undefined' && (document as any).fonts?.ready) {
    try {
      await (document as any).fonts.ready;
    } catch {}
  }

  const currency = settings.currency || '฿';
  const fontFamily = "'Cairo', system-ui, -apple-system, sans-serif";
  const items = order.items || [];
  const is58 = widthPx === 384;
  // Bold large sizing specifically calibrated for 203-DPI thermal printers (PeriPage 58mm / 80mm)
  const k = is58 ? 1 : 1.32;
  const pad = Math.round(14 * k);
  const contentW = widthPx - pad * 2;

  const titleSz = Math.round(29 * k);
  const idSz = Math.round(24 * k);
  const metaSz = Math.round(20 * k);
  const itemTitleSz = Math.round(22 * k);
  const itemMetaSz = Math.round(21 * k);
  const totalSz = Math.round(26 * k);
  const rowLineH = Math.round(28 * k);

  // Generous max height, trimmed precisely at bottom
  const estimatedH = Math.round((780 + items.length * 130 + (order.notes ? 120 : 0)) * k);
  const canvas = document.createElement('canvas');
  canvas.width = widthPx;
  canvas.height = Math.max(900, estimatedH);
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  let y = Math.round(36 * k);
  const centerX = widthPx / 2;

  ctx.save();
  (ctx as any).direction = 'rtl';
  ctx.fillStyle = '#000000';
  ctx.textAlign = 'center';
  ctx.font = `800 ${titleSz}px ${fontFamily}`;
  y = drawWrappedTextRtl(ctx, settings.store_name || 'المتجر', centerX, y, contentW, Math.round(34 * k));
  y += Math.round(4 * k);

  ctx.font = `800 ${idSz}px ${fontFamily}`;
  ctx.fillText(`فاتورة #${order.id}`, centerX, y);
  y += Math.round(28 * k);

  ctx.font = `700 ${Math.round(18 * k)}px ${fontFamily}`;
  ctx.fillText(
    new Date(order.created_at).toLocaleString('en-GB', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }),
    centerX,
    y
  );
  y += Math.round(24 * k);

  const drawSolidRule = (dashed = false) => {
    ctx.save();
    ctx.strokeStyle = '#000000';
    ctx.setLineDash(dashed ? [8, 5] : []);
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(pad, y);
    ctx.lineTo(widthPx - pad, y);
    ctx.stroke();
    ctx.restore();
    y += Math.round(28 * k);
  };

  drawSolidRule(true);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#000000';
  ctx.font = `800 ${metaSz}px ${fontFamily}`;
  y = drawWrappedTextRtl(
    ctx,
    `العميل: ${order.customer_name || 'عميل مباشر'}`,
    widthPx - pad,
    y,
    contentW,
    rowLineH
  );
  if (order.customer_phone) {
    ctx.font = `700 ${metaSz}px ${fontFamily}`;
    ctx.fillText(`الجوال: ${order.customer_phone}`, widthPx - pad, y);
    y += rowLineH;
  }
  if (order.cashier_name) {
    ctx.font = `700 ${metaSz}px ${fontFamily}`;
    ctx.fillText(`الكاشير: ${order.cashier_name}`, widthPx - pad, y);
    y += rowLineH;
  }

  drawSolidRule(true);

  for (const it of items) {
    ctx.textAlign = 'right';
    ctx.fillStyle = '#000000';
    ctx.font = `800 ${itemTitleSz}px ${fontFamily}`;
    const itemTitle = `${it.name}${it.variant ? ` (${it.variant})` : ''}`;
    y = drawWrappedTextRtl(ctx, itemTitle, widthPx - pad, y, contentW, Math.round(28 * k));
    if (it.custom_text) {
      ctx.font = `700 ${Math.round(18 * k)}px ${fontFamily}`;
      y = drawWrappedTextRtl(
        ctx,
        `ملاحظة الصنف: ${it.custom_text}`,
        widthPx - pad,
        y,
        contentW,
        Math.round(24 * k)
      );
    }

    ctx.font = `700 ${itemMetaSz}px ${fontFamily}`;
    ctx.textAlign = 'right';
    ctx.fillText(`${it.qty} × ${it.unit_price} ${currency}`, widthPx - pad, y);
    ctx.textAlign = 'left';
    ctx.font = `800 ${itemMetaSz}px ${fontFamily}`;
    ctx.fillText(`${it.line_total} ${currency}`, pad, y);
    y += Math.round(34 * k);
  }

  drawSolidRule(true);

  const rowLine = (lbl: string, val: string, bold = false) => {
    ctx.textAlign = 'right';
    ctx.fillStyle = '#000000';
    ctx.font = `${bold ? '800' : '700'} ${bold ? totalSz : metaSz}px ${fontFamily}`;
    ctx.fillText(lbl, widthPx - pad, y);
    ctx.textAlign = 'left';
    ctx.fillText(val, pad, y);
    y += Math.round((bold ? 36 : 29) * k);
  };

  rowLine('المجموع الفرعي:', `${order.subtotal} ${currency}`);
  if (order.delivery_fee > 0) rowLine('التوصيل:', `${order.delivery_fee} ${currency}`);
  if (order.discount_amount > 0) rowLine(`كوبون (${order.coupon_code}):`, `-${order.discount_amount} ${currency}`);
  if ((order.subscriber_discount || 0) > 0) rowLine('خصم المشتركين:', `-${order.subscriber_discount} ${currency}`);
  if ((order.admin_discount || 0) > 0) rowLine('خصم إداري:', `-${order.admin_discount} ${currency}`);

  y += Math.round(4 * k);
  drawSolidRule(false);
  rowLine('الإجمالي:', `${order.total} ${currency}`, true);
  rowLine('الدفع:', getPaymentMethodArabic(order));
  if (order.amount_paid !== undefined && order.amount_paid > 0) {
    rowLine('المدفوع:', `${order.amount_paid} ${currency}`);
    rowLine('الباقي:', `${order.change_given ?? Math.max(0, order.amount_paid - order.total)} ${currency}`);
  }

  y += Math.round(14 * k);
  const barW = Math.round(widthPx * 0.78);
  drawCode128OnCanvas(ctx, order.id, Math.round((widthPx - barW) / 2), y, barW, Math.round(74 * k));
  y += Math.round(98 * k);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#000000';
  ctx.font = `800 ${Math.round(19 * k)}px monospace`;
  ctx.fillText(order.id, centerX, y);
  y += Math.round(28 * k);
  ctx.font = `800 ${Math.round(20 * k)}px ${fontFamily}`;
  ctx.fillText('شكراً لتعاملكم معنا', centerX, y);
  ctx.restore();

  const trimmedH = Math.min(canvas.height, y + Math.round(40 * k));
  const out = document.createElement('canvas');
  out.width = widthPx;
  out.height = trimmedH;
  const octx = out.getContext('2d')!;
  octx.fillStyle = '#ffffff';
  octx.fillRect(0, 0, widthPx, trimmedH);
  octx.drawImage(canvas, 0, 0, widthPx, trimmedH, 0, 0, widthPx, trimmedH);
  return binarizeThermalCanvas(out);
}

export const StoreReceiptExportModal: React.FC<StoreReceiptExportModalProps> = ({
  order,
  settings,
  cities = [],
  webhookUrl,
  botUsername,
  allowThermalPrint = false,
  onClose,
}) => {
  const [previewMode, setPreviewMode] = useState<PreviewLayoutMode>(
    allowThermalPrint && order.order_source === 'pos' ? 'thermal58' : 'a4'
  );
  const [exportingKind, setExportingKind] = useState<
    'pdf' | 'png' | 'peripage' | 'ble' | 'usb' | 'telegram' | null
  >(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [thermalError, setThermalError] = useState<string | null>(null);
  const [tgLinkHelper, setTgLinkHelper] = useState<{
    message: string;
    botUsername: string;
  } | null>(null);
  const [manualTgChatId, setManualTgChatId] = useState('');
  const [copiedBotLink, setCopiedBotLink] = useState(false);
  const [printMode, setPrintMode] = useState<PreviewLayoutMode>('a4');

  const currency = settings.currency || '฿';
  const cityZone = findStoreCityZone(cities, order.customer_city);
  const displayCity =
    cityZone?.name || order.customer_city || (order.order_source === 'pos' ? 'استلام مباشر' : '—');
  const code128Svg = useMemo(() => getCode128SvgRects(order.id), [order.id]);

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

  const handleDownloadPdf = async () => {
    setExportingKind('pdf');
    setFeedback(null);
    try {
      const canvases = await renderA4InvoiceCanvases(order, settings, cities);
      const pdfBlob = buildA4PdfBlobFromCanvases(canvases);
      const outcome = await shareBlobFileIfSupported(
        pdfBlob,
        `invoice-${order.id}-A4.pdf`,
        `فاتورة ${order.id}`
      );
      setFeedback(
        outcome === 'shared'
          ? 'تم فتح قائمة المشاركة مع ملف PDF (A4).'
          : 'تم حفظ ملف الفاتورة PDF بمقاس A4 بنجاح.'
      );
    } finally {
      setExportingKind(null);
    }
  };

  const handleDownloadPng = async () => {
    setExportingKind('png');
    setFeedback(null);
    try {
      const canvas =
        previewMode === 'a4'
          ? (await renderA4InvoiceCanvases(order, settings, cities))[0]
          : await renderThermalReceiptCanvas(order, settings, previewMode === 'thermal58' ? 384 : 576);
      const blob = await new Promise<Blob>((resolve, reject) =>
        canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG export failed'))), 'image/png')
      );
      const outcome = await shareBlobFileIfSupported(
        blob,
        `receipt-${order.id}-${previewMode}.png`,
        `إيصال ${order.id}`
      );
      setFeedback(
        outcome === 'shared'
          ? 'تمت مشاركة صورة الإيصال.'
          : 'تم حفظ صورة الإيصال بنجاح (مناسبة للمشاركة والطابعات الحرارية).'
      );
    } finally {
      setExportingKind(null);
    }
  };

  const handleExportPeriPage58mm = async () => {
    setExportingKind('peripage');
    setFeedback(null);
    try {
      const canvas = await renderThermalReceiptCanvas(order, settings, 384);
      const blob = await new Promise<Blob>((resolve, reject) =>
        canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG export failed'))), 'image/png')
      );
      const outcome = await shareBlobFileIfSupported(
        blob,
        `peripage-58mm-${order.id}.png`,
        `إيصال ${order.id}`
      );
      setFeedback(
        outcome === 'shared'
          ? 'اختر تطبيق PeriPage من قائمة المشاركة للطباعة الفورية بخط واضح وعريض.'
          : 'تم حفظ صورة PeriPage بمقاس 58mm وخط مكبّر وأسود قاتم — افتحها من تطبيق PeriPage للطباعة.'
      );
    } finally {
      setExportingKind(null);
    }
  };

  const handleDirectBleEscPos = async () => {
    setExportingKind('ble');
    setFeedback(null);
    setThermalError(null);
    try {
      const widthPx = previewMode === 'thermal80' ? 576 : 384;
      const canvas = await renderThermalReceiptCanvas(order, settings, widthPx);
      throw new Error('الطباعة الحرارية معطلة.');
      setFeedback(`تمت الطباعة مباشرة عبر بلوتوث (${''}) بنجاح.`);
    } catch (err) {
      setThermalError(
        err instanceof Error
          ? err.message
          : 'تعذر الاتصال بالطابعة عبر بلوتوث — تأكد من تشغيل الطابعة واقترابها أو استخدام زر USB / النظام.'
      );
    } finally {
      setExportingKind(null);
    }
  };

  const handleDirectUsbEscPos = async () => {
    setExportingKind('usb');
    setFeedback(null);
    setThermalError(null);
    try {
      const widthPx = previewMode === 'thermal80' ? 576 : 384;
      const canvas = await renderThermalReceiptCanvas(order, settings, widthPx);
      throw new Error('الطباعة الحرارية معطلة.');
      setFeedback(`تم إرسال الإيصال مباشرة إلى (${''}) بنجاح.`);
    } catch (err) {
      setThermalError(
        err instanceof Error
          ? err.message
          : 'تعذر الاتصال المباشر عبر USB — يمكنك استخدام زر «طباعة نظام» إذا كان تعريف الطابعة مثبتاً على ويندوز.'
      );
    } finally {
      setExportingKind(null);
    }
  };

  const handleSendTelegramInvoice = async (overrideChatId?: string) => {
    setExportingKind('telegram');
    setFeedback(null);
    setThermalError(null);
    try {
      const canvases = await renderA4InvoiceCanvases(order, settings, cities);
      const pdfBlob = buildA4PdfBlobFromCanvases(canvases);
      const pdfBase64 = await blobToBase64Raw(pdfBlob);
      const res = await sendStoreInvoiceToTelegram(webhookUrl || DEFAULT_WEBHOOK_URL, {
        order,
        currency,
        storeName: settings.store_name,
        subscriberId: order.subscriber_id,
        customerName: order.customer_name,
        telegramUsername:
          order.telegram_username || order.contact_channels?.telegram || '',
        chatId: overrideChatId !== undefined ? overrideChatId : manualTgChatId,
        pdfBase64,
      });

      if (res.success) {
        setTgLinkHelper(null);
        setFeedback(res.message || 'تم إرسال الفاتورة (PDF) عبر تيليجرام للعميل بنجاح.');
      } else if (res.needsBotLink) {
        const resolvedBot = (
          res.botUsername ||
          botUsername ||
          getSavedPortalBotUsername() ||
          ''
        )
          .replace(/^@/, '')
          .trim();
        setTgLinkHelper({
          message: res.message,
          botUsername: resolvedBot,
        });
      } else {
        setThermalError(res.message || 'تعذر إرسال الفاتورة عبر تيليجرام.');
      }
    } catch (err) {
      setThermalError(
        err instanceof Error ? err.message : 'تعذر تحضير وإرسال الفاتورة إلى تيليجرام.'
      );
    } finally {
      setExportingKind(null);
    }
  };

  const handleScopedPrint = (mode: PreviewLayoutMode) => {
    setThermalError(null);
    setPrintMode(mode);
    document.body.classList.add('store-printing-active');
    const rule =
      mode === 'a4'
        ? '@page { size: A4 portrait; margin: 10mm; }'
        : mode === 'thermal58'
        ? '@page { size: 58mm auto; margin: 2mm; }'
        : '@page { size: 80mm auto; margin: 2mm; }';
    window.setTimeout(() => {
      triggerScopedPrint(rule);
    }, 60);
  };

  return (
    <>
      <div
        className="fixed inset-0 z-[110] flex items-center justify-center bg-slate-950/65 backdrop-blur-xs p-3 sm:p-5 overflow-y-auto"
        onClick={onClose}
      >
        <div
          dir="rtl"
          className="w-full max-w-3xl rounded-3xl border border-slate-200 bg-white shadow-2xl overflow-hidden my-auto flex flex-col max-h-[92dvh]"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-slate-200 bg-slate-50">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-emerald-800 text-white flex items-center justify-center shrink-0">
                <Receipt className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h3 className="text-sm sm:text-base font-extrabold text-slate-900 truncate">
                  تصدير وطباعة الفاتورة ({order.id})
                </h3>
                <p className="text-[11px] text-slate-500">
                  {allowThermalPrint
                    ? 'حفظ ملف PDF (A4) · حفظ كصورة · تصدير مكبّر وعالي التباين لطابعة PeriPage 58mm / 80mm'
                    : 'حفظ وطباعة الفاتورة بصيغة PDF (A4) أو صورة جاهزة للمشاركة'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] min-w-[44px] rounded-xl text-slate-500 hover:bg-slate-200 flex items-center justify-center cursor-pointer"
              aria-label="إغلاق"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Preview Format Tabs */}
          <div className="px-5 pt-4 flex flex-wrap items-center justify-between gap-2">
            {allowThermalPrint ? (
              <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 border border-slate-200">
                {(
                  [
                    { id: 'a4', label: 'معاينة A4' },
                    { id: 'thermal58', label: 'حرارية 58mm (PeriPage)' },
                    { id: 'thermal80', label: 'حرارية 80mm' },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setPreviewMode(m.id)}
                    className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-extrabold whitespace-nowrap cursor-pointer transition-colors ${
                      previewMode === m.id
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            ) : (
              <div className="text-xs font-extrabold text-slate-700">معاينة الفاتورة (A4)</div>
            )}
            {feedback && (
              <span className="text-xs font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 px-3 py-1.5 rounded-lg">
                {feedback}
              </span>
            )}
            {thermalError && (
              <span className="text-xs font-bold text-rose-800 bg-rose-50 border border-rose-200 px-3 py-1.5 rounded-lg">
                {thermalError}
              </span>
            )}
          </div>

          {/* Scrollable Invoice Preview */}
          <div className="flex-1 overflow-y-auto p-5 bg-slate-100/80">
            {previewMode === 'a4' ? (
              <div className="mx-auto max-w-2xl bg-white border border-slate-200 shadow-sm p-6 sm:p-8 space-y-5 text-slate-900">
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4">
                  <div>
                    <h4 className="text-xl font-extrabold text-slate-900">
                      {settings.store_name || 'المتجر الإلكتروني'}
                    </h4>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {order.order_source === 'pos'
                        ? 'فاتورة نقطة البيع (الكاشير السريع)'
                        : 'فاتورة طلب متجر إلكتروني'}
                    </p>
                  </div>
                  <div className="text-left">
                    <div className="font-mono text-lg font-extrabold text-emerald-800">
                      #{order.id}
                    </div>
                    <div className="text-xs text-slate-500 tabular-nums">
                      {new Date(order.created_at).toLocaleString('en-GB')}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs">
                  <div className="space-y-1">
                    <div className="font-extrabold text-slate-900">
                      العميل: {order.customer_name || 'عميل مباشر'}
                    </div>
                    <div className="text-slate-600 tabular-nums">
                      الجوال: <span dir="ltr">{order.customer_phone || '—'}</span>
                    </div>
                    <div className="text-slate-600">المنطقة: {displayCity}</div>
                    {order.customer_address && (
                      <div className="text-slate-600">العنوان: {order.customer_address}</div>
                    )}
                  </div>
                  <div className="space-y-1">
                    <div className="font-extrabold text-slate-900">
                      الدفع: {getPaymentMethodArabic(order)}
                    </div>
                    <div className="text-slate-600">الحالة: {getOrderStatusArabic(order.status)}</div>
                    {order.subscriber_id && (
                      <div className="text-emerald-800 font-bold">
                        رقم المشترك: #{order.subscriber_id}
                      </div>
                    )}
                    {order.cashier_name && (
                      <div className="text-slate-600">البائع / الكاشير: {order.cashier_name}</div>
                    )}
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="bg-slate-900 text-white">
                        <th className="py-2.5 px-3 text-right font-bold">المنتج</th>
                        <th className="py-2.5 px-2 text-center font-bold">SKU</th>
                        <th className="py-2.5 px-2 text-center font-bold">الكمية</th>
                        <th className="py-2.5 px-2 text-center font-bold">السعر</th>
                        <th className="py-2.5 px-3 text-left font-bold">الإجمالي</th>
                      </tr>
                    </thead>
                    <tbody>
                      {order.items.map((it, idx) => (
                        <tr
                          key={`${it.product_id}-${idx}`}
                          className="border-b border-slate-200 odd:bg-white even:bg-slate-50/70"
                        >
                          <td className="py-2.5 px-3 font-bold text-slate-900">
                            <div>{it.name}</div>
                            {(it.variant || it.custom_text) && (
                              <div className="text-[11px] font-normal text-slate-500">
                                {[it.variant, it.custom_text ? `نص: ${it.custom_text}` : '']
                                  .filter(Boolean)
                                  .join(' · ')}
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 px-2 text-center font-mono text-slate-500">
                            {it.sku || '—'}
                          </td>
                          <td className="py-2.5 px-2 text-center tabular-nums font-bold">
                            {it.qty}
                          </td>
                          <td className="py-2.5 px-2 text-center tabular-nums">
                            {it.unit_price} {currency}
                          </td>
                          <td className="py-2.5 px-3 text-left tabular-nums font-extrabold">
                            {it.line_total} {currency}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="flex flex-col sm:flex-row items-stretch sm:items-end justify-between gap-4 pt-2">
                  <div className="flex flex-col items-center sm:items-start">
                    <svg
                      viewBox={`0 0 ${code128Svg.viewBoxWidth} 44`}
                      className="h-11 w-44"
                      shapeRendering="crispEdges"
                    >
                      <rect x="0" y="0" width={code128Svg.viewBoxWidth} height="44" fill="#ffffff" />
                      {code128Svg.rects.map((r, i) => (
                        <rect key={i} x={r.x} y="2" width={r.w} height="40" fill="#0f172a" />
                      ))}
                    </svg>
                    <span className="font-mono text-[11px] text-slate-500 mt-1">{order.id}</span>
                  </div>

                  <div className="w-full sm:w-72 rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-1.5 text-xs">
                    <div className="flex justify-between">
                      <span className="text-slate-600">المجموع الفرعي:</span>
                      <span className="tabular-nums font-bold">
                        {order.subtotal} {currency}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-600">التوصيل:</span>
                      <span className="tabular-nums font-bold">
                        {order.delivery_fee === 0 ? 'مجاني' : `${order.delivery_fee} ${currency}`}
                      </span>
                    </div>
                    {order.discount_amount > 0 && (
                      <div className="flex justify-between text-emerald-700 font-bold">
                        <span>كوبون ({order.coupon_code}):</span>
                        <span className="tabular-nums">
                          -{order.discount_amount} {currency}
                        </span>
                      </div>
                    )}
                    {(order.subscriber_discount || 0) > 0 && (
                      <div className="flex justify-between text-emerald-700 font-bold">
                        <span>خصم المشتركين:</span>
                        <span className="tabular-nums">
                          -{order.subscriber_discount} {currency}
                        </span>
                      </div>
                    )}
                    {(order.admin_discount || 0) > 0 && (
                      <div className="flex justify-between text-amber-800 font-bold">
                        <span>
                          خصم إداري
                          {order.admin_discount_reason ? ` (${order.admin_discount_reason})` : ''}:
                        </span>
                        <span className="tabular-nums">
                          -{order.admin_discount} {currency}
                        </span>
                      </div>
                    )}
                    <div className="flex justify-between border-t border-slate-200 pt-2 text-sm font-extrabold text-emerald-900">
                      <span>الإجمالي النهائي:</span>
                      <span className="tabular-nums">
                        {order.total} {currency}
                      </span>
                    </div>
                    {order.amount_paid !== undefined && order.amount_paid > 0 && (
                      <>
                        <div className="flex justify-between text-slate-600 pt-1">
                          <span>المدفوع:</span>
                          <span className="tabular-nums font-bold">
                            {order.amount_paid} {currency}
                          </span>
                        </div>
                        <div className="flex justify-between text-slate-800 font-bold">
                          <span>الباقي للعميل:</span>
                          <span className="tabular-nums">
                            {order.change_given ?? Math.max(0, order.amount_paid - order.total)}{' '}
                            {currency}
                          </span>
                        </div>
                      </>
                    )}
                  </div>
                </div>
              </div>
            ) : (
              /* Thermal 58mm / 80mm Strip Preview */
              <div
                className={`mx-auto bg-white border border-slate-300 shadow-sm p-4 space-y-3 text-slate-900 font-cairo ${
                  previewMode === 'thermal58' ? 'max-w-[260px] text-[11px]' : 'max-w-[330px] text-xs'
                }`}
              >
                <div className="text-center border-b border-dashed border-slate-300 pb-2.5 space-y-0.5">
                  <div className="text-sm font-extrabold">{settings.store_name || 'المتجر'}</div>
                  <div className="font-mono font-bold">#{order.id}</div>
                  <div className="text-[10px] text-slate-500 tabular-nums">
                    {new Date(order.created_at).toLocaleString('en-GB')}
                  </div>
                </div>
                <div className="border-b border-dashed border-slate-300 pb-2 space-y-0.5">
                  <div className="font-bold">العميل: {order.customer_name || 'عميل مباشر'}</div>
                  {order.customer_phone && (
                    <div className="tabular-nums">الجوال: {order.customer_phone}</div>
                  )}
                  {order.cashier_name && <div>الكاشير: {order.cashier_name}</div>}
                </div>
                <div className="border-b border-dashed border-slate-300 pb-2 space-y-1.5">
                  {order.items.map((it, idx) => (
                    <div key={idx}>
                      <div className="font-bold">
                        {it.name} {it.variant ? `(${it.variant})` : ''}
                      </div>
                      <div className="flex justify-between text-slate-600 tabular-nums">
                        <span>
                          {it.qty} × {it.unit_price}
                        </span>
                        <span className="font-bold text-slate-900">
                          {it.line_total} {currency}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
                <div className="space-y-1 tabular-nums">
                  <div className="flex justify-between">
                    <span>المجموع:</span>
                    <span>
                      {order.subtotal} {currency}
                    </span>
                  </div>
                  {order.delivery_fee > 0 && (
                    <div className="flex justify-between">
                      <span>التوصيل:</span>
                      <span>
                        {order.delivery_fee} {currency}
                      </span>
                    </div>
                  )}
                  {order.discount_amount > 0 && (
                    <div className="flex justify-between">
                      <span>كوبون:</span>
                      <span>
                        -{order.discount_amount} {currency}
                      </span>
                    </div>
                  )}
                  {(order.subscriber_discount || 0) > 0 && (
                    <div className="flex justify-between">
                      <span>خصم مشترك:</span>
                      <span>
                        -{order.subscriber_discount} {currency}
                      </span>
                    </div>
                  )}
                  {(order.admin_discount || 0) > 0 && (
                    <div className="flex justify-between">
                      <span>خصم إداري:</span>
                      <span>
                        -{order.admin_discount} {currency}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between font-extrabold text-sm border-t border-dashed border-slate-300 pt-1.5">
                    <span>الإجمالي:</span>
                    <span>
                      {order.total} {currency}
                    </span>
                  </div>
                  <div className="text-[10px] text-slate-600 pt-0.5">
                    الدفع: {getPaymentMethodArabic(order)}
                  </div>
                  {order.amount_paid !== undefined && order.amount_paid > 0 && (
                    <div className="flex justify-between text-[11px] font-bold">
                      <span>
                        المدفوع: {order.amount_paid} {currency}
                      </span>
                      <span>
                        الباقي: {order.change_given ?? Math.max(0, order.amount_paid - order.total)}{' '}
                        {currency}
                      </span>
                    </div>
                  )}
                </div>
                <div className="pt-2 flex flex-col items-center">
                  <svg
                    viewBox={`0 0 ${code128Svg.viewBoxWidth} 40`}
                    className="h-9 w-full max-w-[180px]"
                    shapeRendering="crispEdges"
                  >
                    <rect x="0" y="0" width={code128Svg.viewBoxWidth} height="40" fill="#ffffff" />
                    {code128Svg.rects.map((r, i) => (
                      <rect key={i} x={r.x} y="2" width={r.w} height="36" fill="#0f172a" />
                    ))}
                  </svg>
                  <div className="text-[10px] text-slate-500 mt-1">شكراً لتعاملكم معنا</div>
                </div>
              </div>
            )}
          </div>

          {/* Export Action Footer */}
          <div className="p-4 border-t border-slate-200 bg-white space-y-2.5">
            {allowThermalPrint && (
              <div className="flex flex-wrap items-center gap-2 pb-2.5 border-b border-slate-100">
                <button
                  type="button"
                  disabled={exportingKind !== null}
                  onClick={handleDirectBleEscPos}
                  className="min-h-[42px] px-3.5 py-2 rounded-xl bg-teal-800 hover:bg-teal-900 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                  title="طباعة فورية بالرسم النقطي (ESC/POS) لطابعات البلوتوث الحرارية 58mm/80mm على أندرويد وويندوز"
                >
                  {exportingKind === 'ble' ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Bluetooth className="w-4 h-4" />
                  )}
                  <span>
                    طباعة مباشرة بلوتوث ({previewMode === 'thermal80' ? '80mm' : '58mm'})
                  </span>
                </button>

                <button
                  type="button"
                  disabled={exportingKind !== null}
                  onClick={handleDirectUsbEscPos}
                  className="min-h-[42px] px-3.5 py-2 rounded-xl bg-sky-800 hover:bg-sky-900 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                  title="طباعة مباشرة عبر كابل USB (WebUSB / Serial) لطابعات ESC/POS الحرارية"
                >
                  {exportingKind === 'usb' ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Usb className="w-4 h-4" />
                  )}
                  <span>
                    طباعة USB مباشرة ESC/POS ({previewMode === 'thermal80' ? '80mm' : '58mm'})
                  </span>
                </button>

                <button
                  type="button"
                  disabled={exportingKind !== null}
                  onClick={handleExportPeriPage58mm}
                  className="min-h-[42px] px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                  title="تصدير إيصال 58mm بخط مكبّر وأسود قاتم وإرساله مباشرة لتطبيق PeriPage"
                >
                  {exportingKind === 'peripage' ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Share2 className="w-4 h-4 text-emerald-400" />
                  )}
                  <span>صورة PeriPage (58mm)</span>
                </button>
              </div>
            )}

            {tgLinkHelper && (
              <div className="rounded-2xl border border-sky-200 bg-sky-50/90 p-3.5 space-y-2.5 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <p className="font-bold text-sky-950 leading-relaxed">{tgLinkHelper.message}</p>
                  <button
                    type="button"
                    onClick={() => setTgLinkHelper(null)}
                    className="p-1 rounded-lg text-sky-700 hover:bg-sky-100 cursor-pointer shrink-0"
                    aria-label="إغلاق التنبيه"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                {tgLinkHelper.botUsername && (
                  <div className="flex flex-wrap items-center gap-2">
                    <a
                      href={`https://t.me/${tgLinkHelper.botUsername}?start=${encodeURIComponent(
                        order.subscriber_id || order.id
                      )}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[36px] px-3 rounded-xl bg-sky-700 hover:bg-sky-800 text-white text-xs font-extrabold inline-flex items-center gap-1.5"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>فتح البوت للربط (@{tgLinkHelper.botUsername})</span>
                    </a>
                    <button
                      type="button"
                      onClick={() => {
                        const botLink = `https://t.me/${tgLinkHelper.botUsername}?start=${encodeURIComponent(
                          order.subscriber_id || order.id
                        )}`;
                        navigator.clipboard?.writeText(botLink).then(() => {
                          setCopiedBotLink(true);
                          window.setTimeout(() => setCopiedBotLink(false), 2000);
                        }).catch(() => {});
                      }}
                      className="min-h-[36px] px-3 rounded-xl border border-sky-300 bg-white hover:bg-sky-100 text-sky-900 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      {copiedBotLink ? (
                        <Check className="w-3.5 h-3.5 text-emerald-700" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>{copiedBotLink ? 'تم نسخ رابط البوت' : 'نسخ رابط البوت للعميل'}</span>
                    </button>
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  <input
                    dir="ltr"
                    value={manualTgChatId}
                    onChange={(e) => setManualTgChatId(e.target.value)}
                    placeholder="أو أدخل Chat ID لتيليجرام يدوياً..."
                    className="flex-1 min-w-[180px] min-h-[38px] px-3 rounded-xl border border-sky-300 bg-white text-xs font-mono"
                  />
                  <button
                    type="button"
                    disabled={exportingKind !== null || !manualTgChatId.trim()}
                    onClick={() => void handleSendTelegramInvoice(manualTgChatId)}
                    className="min-h-[38px] px-3.5 rounded-xl bg-sky-800 hover:bg-sky-900 disabled:opacity-50 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>إرسال الآن</span>
                  </button>
                  <button
                    type="button"
                    disabled={exportingKind !== null}
                    onClick={() => void handleDownloadPdf()}
                    className="min-h-[38px] px-3 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Share2 className="w-3.5 h-3.5 text-sky-700" />
                    <span>مشاركة PDF يدوياً</span>
                  </button>
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={exportingKind !== null}
                  onClick={() => void handleSendTelegramInvoice()}
                  className="min-h-[42px] px-4 py-2 rounded-xl bg-sky-700 hover:bg-sky-800 text-white text-xs font-extrabold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
                  title="إرسال الفاتورة بصيغة PDF عبر بوت تيليجرام للعميل"
                >
                  {exportingKind === 'telegram' ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Send className="w-4 h-4" />
                  )}
                  <span>إرسال الفاتورة إلى تيليجرام</span>
                </button>

                <button
                  type="button"
                  disabled={exportingKind !== null}
                  onClick={handleDownloadPdf}
                  className="min-h-[42px] px-4 py-2 rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-extrabold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
                >
                  {exportingKind === 'pdf' ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <FileText className="w-4 h-4" />
                  )}
                  <span>حفظ / إرسال PDF (A4)</span>
                </button>

                <button
                  type="button"
                  disabled={exportingKind !== null}
                  onClick={handleDownloadPng}
                  className="min-h-[42px] px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  {exportingKind === 'png' ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <ImageIcon className="w-4 h-4" />
                  )}
                  <span>حفظ كصورة (PNG)</span>
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleScopedPrint('a4')}
                  className="min-h-[42px] px-3.5 py-2 rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-900 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-4 h-4" />
                  <span>طباعة A4</span>
                </button>

                {allowThermalPrint && (
                  <button
                    type="button"
                    onClick={() =>
                      handleScopedPrint(previewMode === 'thermal80' ? 'thermal80' : 'thermal58')
                    }
                    className="min-h-[42px] px-3.5 py-2 rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-900 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Printer className="w-4 h-4" />
                    <span>
                      طباعة النظام ({previewMode === 'thermal80' ? '80mm' : '58mm'})
                    </span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Dedicated Hidden Print Portal */}
      {typeof document !== 'undefined' &&
        createPortal(
          <div id="store-print-portal" dir="rtl" className="font-cairo text-slate-900 bg-white">
            {printMode === 'a4' ? (
              <div className="p-4 space-y-5 max-w-[780px] mx-auto">
                <div className="flex items-start justify-between border-b-2 border-emerald-800 pb-3">
                  <div>
                    <h1 className="text-xl font-extrabold">{settings.store_name || 'المتجر'}</h1>
                    <p className="text-xs text-slate-600">
                      {order.order_source === 'pos' ? 'فاتورة نقطة البيع (POS)' : 'فاتورة طلب'}
                    </p>
                  </div>
                  <div className="text-left">
                    <div className="font-mono text-base font-extrabold">#{order.id}</div>
                    <div className="text-xs text-slate-600">
                      {new Date(order.created_at).toLocaleString('en-GB')}
                    </div>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3 text-xs border border-slate-300 rounded-lg p-3">
                  <div className="space-y-1">
                    <div>العميل: {order.customer_name || 'عميل مباشر'}</div>
                    <div>الجوال: {order.customer_phone || '—'}</div>
                    <div>المنطقة: {displayCity}</div>
                    {order.customer_address && <div>العنوان: {order.customer_address}</div>}
                  </div>
                  <div className="space-y-1">
                    <div>الدفع: {getPaymentMethodArabic(order)}</div>
                    <div>الحالة: {getOrderStatusArabic(order.status)}</div>
                    {order.subscriber_id && <div>رقم المشترك: #{order.subscriber_id}</div>}
                    {order.cashier_name && <div>الكاشير: {order.cashier_name}</div>}
                  </div>
                </div>
                <table className="w-full text-xs border-collapse border border-slate-300">
                  <thead>
                    <tr className="bg-slate-100">
                      <th className="border border-slate-300 p-2 text-right">المنتج</th>
                      <th className="border border-slate-300 p-2 text-center">SKU</th>
                      <th className="border border-slate-300 p-2 text-center">الكمية</th>
                      <th className="border border-slate-300 p-2 text-center">السعر</th>
                      <th className="border border-slate-300 p-2 text-left">الإجمالي</th>
                    </tr>
                  </thead>
                  <tbody>
                    {order.items.map((it, idx) => (
                      <tr key={idx}>
                        <td className="border border-slate-300 p-2">
                          {it.name} {it.variant ? `(${it.variant})` : ''}
                        </td>
                        <td className="border border-slate-300 p-2 text-center font-mono">
                          {it.sku || '—'}
                        </td>
                        <td className="border border-slate-300 p-2 text-center tabular-nums">
                          {it.qty}
                        </td>
                        <td className="border border-slate-300 p-2 text-center tabular-nums">
                          {it.unit_price} {currency}
                        </td>
                        <td className="border border-slate-300 p-2 text-left tabular-nums font-bold">
                          {it.line_total} {currency}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <div className="flex justify-between items-end pt-2">
                  <div>
                    <svg
                      viewBox={`0 0 ${code128Svg.viewBoxWidth} 40`}
                      className="h-10 w-40"
                      shapeRendering="crispEdges"
                    >
                      {code128Svg.rects.map((r, i) => (
                        <rect key={i} x={r.x} y="2" width={r.w} height="36" fill="#000" />
                      ))}
                    </svg>
                    <div className="font-mono text-[10px]">{order.id}</div>
                  </div>
                  <div className="w-64 border border-slate-300 rounded-lg p-3 text-xs space-y-1 tabular-nums">
                    <div className="flex justify-between">
                      <span>المجموع الفرعي:</span>
                      <span>
                        {order.subtotal} {currency}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span>التوصيل:</span>
                      <span>
                        {order.delivery_fee === 0 ? 'مجاني' : `${order.delivery_fee} ${currency}`}
                      </span>
                    </div>
                    {order.discount_amount > 0 && (
                      <div className="flex justify-between">
                        <span>كوبون ({order.coupon_code}):</span>
                        <span>
                          -{order.discount_amount} {currency}
                        </span>
                      </div>
                    )}
                    {(order.subscriber_discount || 0) > 0 && (
                      <div className="flex justify-between">
                        <span>خصم المشتركين:</span>
                        <span>
                          -{order.subscriber_discount} {currency}
                        </span>
                      </div>
                    )}
                    {(order.admin_discount || 0) > 0 && (
                      <div className="flex justify-between">
                        <span>خصم إداري:</span>
                        <span>
                          -{order.admin_discount} {currency}
                        </span>
                      </div>
                    )}
                    <div className="flex justify-between font-extrabold text-sm border-t border-slate-300 pt-1">
                      <span>الإجمالي:</span>
                      <span>
                        {order.total} {currency}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <div
                style={{ width: printMode === 'thermal58' ? '54mm' : '74mm' }}
                className="mx-auto p-1 text-[11px] space-y-2"
              >
                <div className="text-center border-b border-dashed border-black pb-1.5">
                  <div className="font-extrabold text-sm">{settings.store_name || 'المتجر'}</div>
                  <div className="font-mono font-bold">#{order.id}</div>
                  <div className="text-[10px]">
                    {new Date(order.created_at).toLocaleString('en-GB')}
                  </div>
                </div>
                <div className="border-b border-dashed border-black pb-1.5 space-y-0.5 text-[10px]">
                  <div>العميل: {order.customer_name || 'عميل مباشر'}</div>
                  {order.customer_phone && <div>الجوال: {order.customer_phone}</div>}
                  {order.cashier_name && <div>الكاشير: {order.cashier_name}</div>}
                </div>
                <div className="border-b border-dashed border-black pb-1.5 space-y-1">
                  {order.items.map((it, idx) => (
                    <div key={idx}>
                      <div className="font-bold">
                        {it.name} {it.variant ? `(${it.variant})` : ''}
                      </div>
                      <div className="flex justify-between tabular-nums">
                        <span>
                          {it.qty} × {it.unit_price}
                        </span>
                        <span>
                          {it.line_total} {currency}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
                <div className="space-y-0.5 tabular-nums">
                  <div className="flex justify-between">
                    <span>المجموع:</span>
                    <span>
                      {order.subtotal} {currency}
                    </span>
                  </div>
                  {order.discount_amount > 0 && (
                    <div className="flex justify-between">
                      <span>كوبون:</span>
                      <span>
                        -{order.discount_amount} {currency}
                      </span>
                    </div>
                  )}
                  {(order.subscriber_discount || 0) > 0 && (
                    <div className="flex justify-between">
                      <span>خصم مشترك:</span>
                      <span>
                        -{order.subscriber_discount} {currency}
                      </span>
                    </div>
                  )}
                  {(order.admin_discount || 0) > 0 && (
                    <div className="flex justify-between">
                      <span>خصم إداري:</span>
                      <span>
                        -{order.admin_discount} {currency}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between font-extrabold text-xs border-t border-dashed border-black pt-1">
                    <span>الإجمالي:</span>
                    <span>
                      {order.total} {currency}
                    </span>
                  </div>
                </div>
                <div className="pt-1 flex flex-col items-center">
                  <svg
                    viewBox={`0 0 ${code128Svg.viewBoxWidth} 36`}
                    className="h-8 w-full max-w-[140px]"
                    shapeRendering="crispEdges"
                  >
                    {code128Svg.rects.map((r, i) => (
                      <rect key={i} x={r.x} y="2" width={r.w} height="32" fill="#000" />
                    ))}
                  </svg>
                  <div className="text-[10px]">شكراً لتعاملكم معنا</div>
                </div>
              </div>
            )}
          </div>,
          document.body
        )}
    </>
  );
};
