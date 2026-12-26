// Google Apps Script addon for the clean Online Store (exact spoke-2 متجر_* sheets, NO POS/barcode/accounting/expenses).

export const APPS_SCRIPT_STORE_CONSTANTS = `
const STORE_SETTINGS_SHEET = 'متجر_الإعدادات';
const STORE_CATEGORIES_SHEET = 'متجر_الأقسام';
const STORE_BANNERS_SHEET = 'متجر_البانرات';
const STORE_PRODUCTS_SHEET = 'متجر_المنتجات';
const STORE_CITIES_SHEET = 'متجر_المدن_والشحن';
const STORE_COUPONS_SHEET = 'متجر_الكوبونات';
const STORE_ORDERS_SHEET = 'متجر_الطلبات';
const STORE_ORDER_ITEMS_SHEET = 'متجر_تفاصيل_الطلبات';
`;

export const APPS_SCRIPT_STORE_HELPERS = `
function ensureStoreSheetGS(ss, name, headers, bgHex) {
  let sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
    sheet.appendRow(headers);
    sheet.getRange(1, 1, 1, headers.length).setBackground(bgHex || '#065f46').setFontColor('#ffffff').setFontWeight('bold');
    sheet.setFrozenRows(1);
    sheet.setRightToLeft(true);
  } else if (sheet.getLastRow() === 0) {
    sheet.appendRow(headers);
    sheet.getRange(1, 1, 1, headers.length).setBackground(bgHex || '#065f46').setFontColor('#ffffff').setFontWeight('bold');
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function storeBoolGS(v, defVal) {
  if (v === true || v === false) return v;
  const s = String(v === undefined || v === null ? '' : v).trim().toLowerCase();
  if (!s) return Boolean(defVal);
  return s === 'true' || s === '1' || s === 'yes' || s === 'نعم';
}

function storeSheetToObjectsGS(sheet) {
  if (!sheet || sheet.getLastRow() < 2) return [];
  const lastC = sheet.getLastColumn();
  if (lastC < 1) return [];
  const headers = sheet.getRange(1, 1, 1, lastC).getValues()[0];
  const rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, lastC).getValues();
  const out = [];
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const obj = {};
    let hasAny = false;
    for (let c = 0; c < headers.length; c++) {
      const h = String(headers[c] || '').trim();
      if (!h) continue;
      obj[h] = row[c];
      if (row[c] !== '' && row[c] !== null && row[c] !== undefined) hasAny = true;
    }
    if (hasAny) out.push(obj);
  }
  return out;
}

function readStoreDataGS(ss, includeAdminOrders) {
  const settingsObj = {};
  const stSheet = ss.getSheetByName(STORE_SETTINGS_SHEET);
  if (stSheet && stSheet.getLastRow() >= 2) {
    const stRows = stSheet.getRange(2, 1, stSheet.getLastRow() - 1, Math.max(2, stSheet.getLastColumn())).getValues();
    for (let si = 0; si < stRows.length; si++) {
      const sk = String(stRows[si][0] || '').trim();
      const sv = stRows[si][1];
      if (!sk) continue;
      if (sk === 'notify_telegram_on_order' || sk === 'show_in_public_portal' || sk === 'allow_cod') {
        settingsObj[sk] = storeBoolGS(sv, sk !== 'allow_cod');
      } else if (sk === 'default_delivery_fee' || sk === 'free_shipping_global_min') {
        settingsObj[sk] = Number(sv) || 0;
      } else {
        settingsObj[sk] = String(sv === undefined || sv === null ? '' : sv);
      }
    }
  }

  const categories = storeSheetToObjectsGS(ss.getSheetByName(STORE_CATEGORIES_SHEET)).map(function(r) {
    return {
      id: String(r.id || '').trim(),
      name: String(r.name || '').trim(),
      name_th: String(r.name_th || '').trim(),
      name_en: String(r.name_en || '').trim(),
      slug: String(r.slug || '').trim(),
      image_url: String(r.image_url || '').trim(),
      sort_order: Number(r.sort_order) || 0,
      is_active: storeBoolGS(r.is_active, true)
    };
  }).filter(function(x) { return x.id && x.name; });

  const banners = storeSheetToObjectsGS(ss.getSheetByName(STORE_BANNERS_SHEET)).map(function(r) {
    return {
      id: String(r.id || '').trim(),
      title: String(r.title || '').trim(),
      title_th: String(r.title_th || '').trim(),
      title_en: String(r.title_en || '').trim(),
      subtitle: String(r.subtitle || '').trim(),
      subtitle_th: String(r.subtitle_th || '').trim(),
      subtitle_en: String(r.subtitle_en || '').trim(),
      image_url: String(r.image_url || '').trim(),
      link_url: String(r.link_url || '').trim(),
      sort_order: Number(r.sort_order) || 0,
      is_active: storeBoolGS(r.is_active, true)
    };
  }).filter(function(x) { return x.id; });

  const products = storeSheetToObjectsGS(ss.getSheetByName(STORE_PRODUCTS_SHEET)).map(function(r) {
    let gal = [];
    try {
      const parsed = JSON.parse(String(r.gallery_urls || '[]'));
      if (Array.isArray(parsed)) gal = parsed;
    } catch (e) {}
    return {
      id: String(r.id || '').trim(),
      category_id: String(r.category_id || '').trim(),
      name: String(r.name || '').trim(),
      name_th: String(r.name_th || '').trim(),
      name_en: String(r.name_en || '').trim(),
      sku: String(r.sku || '').trim(),
      description: String(r.description || '').trim(),
      description_th: String(r.description_th || '').trim(),
      description_en: String(r.description_en || '').trim(),
      price: Number(r.price) || 0,
      compare_at_price: Number(r.compare_at_price) || 0,
      stock: Number(r.stock) || 0,
      image_url: String(r.image_url || '').trim(),
      gallery_urls: gal,
      is_featured: storeBoolGS(r.is_featured, false),
      show_on_home: storeBoolGS(r.show_on_home, true),
      is_active: storeBoolGS(r.is_active, true),
      sort_order: Number(r.sort_order) || 0,
      created_at: String(r.created_at || '').trim()
    };
  }).filter(function(x) { return x.id && x.name; });

  const cities = storeSheetToObjectsGS(ss.getSheetByName(STORE_CITIES_SHEET)).map(function(r) {
    return {
      id: String(r.id || '').trim(),
      name: String(r.name || '').trim(),
      name_th: String(r.name_th || '').trim(),
      name_en: String(r.name_en || '').trim(),
      delivery_fee: Number(r.delivery_fee) || 0,
      estimated_days: String(r.estimated_days || '').trim(),
      estimated_days_th: String(r.estimated_days_th || '').trim(),
      estimated_days_en: String(r.estimated_days_en || '').trim(),
      free_shipping_min: Number(r.free_shipping_min) || 0,
      is_active: storeBoolGS(r.is_active, true)
    };
  }).filter(function(x) { return x.id && x.name; });

  const coupons = storeSheetToObjectsGS(ss.getSheetByName(STORE_COUPONS_SHEET)).map(function(r) {
    return {
      id: String(r.id || '').trim(),
      code: String(r.code || '').trim().toUpperCase(),
      discount_type: String(r.discount_type || 'percent').trim() === 'fixed' ? 'fixed' : 'percent',
      discount_value: Number(r.discount_value) || 0,
      min_order: Number(r.min_order) || 0,
      max_uses: Number(r.max_uses) || 0,
      used_count: Number(r.used_count) || 0,
      expires_at: String(r.expires_at || '').trim(),
      is_active: storeBoolGS(r.is_active, true),
      free_shipping: storeBoolGS(r.free_shipping, false)
    };
  }).filter(function(x) { return x.id && x.code; });

  const orders = [];
  if (includeAdminOrders) {
    storeSheetToObjectsGS(ss.getSheetByName(STORE_ORDERS_SHEET)).forEach(function(r) {
      let items = [];
      try {
        const parsed = JSON.parse(String(r.items_json || '[]'));
        if (Array.isArray(parsed)) items = parsed;
      } catch (e) {}
      orders.push({
        id: String(r.id || '').trim(),
        created_at: String(r.created_at || '').trim(),
        customer_name: String(r.customer_name || '').trim(),
        customer_phone: String(r.customer_phone || '').trim(),
        customer_city: String(r.customer_city || '').trim(),
        customer_address: String(r.customer_address || '').trim(),
        telegram_username: String(r.telegram_username || '').trim(),
        payment_method: String(r.payment_method || 'bank_transfer').trim() === 'cod' ? 'cod' : 'bank_transfer',
        bank_reference: String(r.bank_reference || '').trim(),
        receipt_url: String(r.receipt_url || '').trim(),
        coupon_code: String(r.coupon_code || '').trim(),
        discount_amount: Number(r.discount_amount) || 0,
        items: items,
        subtotal: Number(r.subtotal) || 0,
        delivery_fee: Number(r.delivery_fee) || 0,
        total: Number(r.total) || 0,
        status: String(r.status || 'pending_review').trim(),
        notes: String(r.notes || '').trim()
      });
    });
    orders.reverse();
  }

  return { settings: settingsObj, categories: categories, banners: banners, products: products, cities: cities, coupons: coupons, orders: orders };
}

function writeStoreDataGS(ss, storeData) {
  if (!storeData) return;
  if (storeData.settings && typeof storeData.settings === 'object') {
    const stSheet = ensureStoreSheetGS(ss, STORE_SETTINGS_SHEET, ['key', 'value'], '#065f46');
    if (stSheet.getLastRow() > 1) stSheet.getRange(2, 1, stSheet.getLastRow() - 1, Math.max(2, stSheet.getLastColumn())).clearContent();
    const keys = Object.keys(storeData.settings);
    if (keys.length > 0) {
      const stRows = keys.map(function(k) { return [k, storeData.settings[k]]; });
      stSheet.getRange(2, 1, stRows.length, 2).setValues(stRows);
    }
  }
  if (Array.isArray(storeData.categories)) {
    const catHeaders = ['id', 'name', 'slug', 'image_url', 'sort_order', 'is_active', 'name_th', 'name_en'];
    const catSheet = ensureStoreSheetGS(ss, STORE_CATEGORIES_SHEET, catHeaders, '#0f766e');
    if (catSheet.getLastRow() > 1) catSheet.getRange(2, 1, catSheet.getLastRow() - 1, Math.max(catHeaders.length, catSheet.getLastColumn())).clearContent();
    if (storeData.categories.length > 0) {
      const rows = storeData.categories.map(function(c) {
        return [c.id || '', c.name || '', c.slug || '', c.image_url || '', Number(c.sort_order) || 0, c.is_active !== false, c.name_th || '', c.name_en || ''];
      });
      catSheet.getRange(2, 1, rows.length, catHeaders.length).setValues(rows);
    }
  }
  if (Array.isArray(storeData.banners)) {
    const banHeaders = ['id', 'title', 'subtitle', 'image_url', 'link_url', 'sort_order', 'is_active', 'title_th', 'title_en', 'subtitle_th', 'subtitle_en'];
    const banSheet = ensureStoreSheetGS(ss, STORE_BANNERS_SHEET, banHeaders, '#0f766e');
    if (banSheet.getLastRow() > 1) banSheet.getRange(2, 1, banSheet.getLastRow() - 1, Math.max(banHeaders.length, banSheet.getLastColumn())).clearContent();
    if (storeData.banners.length > 0) {
      const rows = storeData.banners.map(function(b) {
        return [b.id || '', b.title || '', b.subtitle || '', b.image_url || '', b.link_url || '', Number(b.sort_order) || 0, b.is_active !== false, b.title_th || '', b.title_en || '', b.subtitle_th || '', b.subtitle_en || ''];
      });
      banSheet.getRange(2, 1, rows.length, banHeaders.length).setValues(rows);
    }
  }
  if (Array.isArray(storeData.products)) {
    const prodHeaders = ['id', 'category_id', 'name', 'sku', 'description', 'price', 'compare_at_price', 'stock', 'image_url', 'gallery_urls', 'is_featured', 'show_on_home', 'is_active', 'created_at', 'name_th', 'name_en', 'description_th', 'description_en', 'sort_order'];
    const prodSheet = ensureStoreSheetGS(ss, STORE_PRODUCTS_SHEET, prodHeaders, '#115e59');
    if (prodSheet.getLastRow() > 1) prodSheet.getRange(2, 1, prodSheet.getLastRow() - 1, Math.max(prodHeaders.length, prodSheet.getLastColumn())).clearContent();
    if (storeData.products.length > 0) {
      const rows = storeData.products.map(function(p) {
        return [p.id || '', p.category_id || '', p.name || '', p.sku || '', p.description || '', Number(p.price) || 0, Number(p.compare_at_price) || 0, Number(p.stock) || 0, p.image_url || '', JSON.stringify(p.gallery_urls || []), Boolean(p.is_featured), p.show_on_home !== false, p.is_active !== false, p.created_at || new Date().toISOString(), p.name_th || '', p.name_en || '', p.description_th || '', p.description_en || '', Number(p.sort_order) || 0];
      });
      prodSheet.getRange(2, 1, rows.length, prodHeaders.length).setValues(rows);
    }
  }
  if (Array.isArray(storeData.cities)) {
    const cityHeaders = ['id', 'name', 'delivery_fee', 'estimated_days', 'free_shipping_min', 'is_active', 'name_th', 'name_en', 'estimated_days_th', 'estimated_days_en'];
    const citySheet = ensureStoreSheetGS(ss, STORE_CITIES_SHEET, cityHeaders, '#1e3a8a');
    if (citySheet.getLastRow() > 1) citySheet.getRange(2, 1, citySheet.getLastRow() - 1, Math.max(cityHeaders.length, citySheet.getLastColumn())).clearContent();
    if (storeData.cities.length > 0) {
      const rows = storeData.cities.map(function(c) {
        return [c.id || '', c.name || '', Number(c.delivery_fee) || 0, c.estimated_days || '', Number(c.free_shipping_min) || 0, c.is_active !== false, c.name_th || '', c.name_en || '', c.estimated_days_th || '', c.estimated_days_en || ''];
      });
      citySheet.getRange(2, 1, rows.length, cityHeaders.length).setValues(rows);
    }
  }
  if (Array.isArray(storeData.coupons)) {
    const coupHeaders = ['id', 'code', 'discount_type', 'discount_value', 'min_order', 'max_uses', 'used_count', 'expires_at', 'is_active', 'free_shipping'];
    const coupSheet = ensureStoreSheetGS(ss, STORE_COUPONS_SHEET, coupHeaders, '#92400e');
    if (coupSheet.getLastRow() > 1) coupSheet.getRange(2, 1, coupSheet.getLastRow() - 1, Math.max(coupHeaders.length, coupSheet.getLastColumn())).clearContent();
    if (storeData.coupons.length > 0) {
      const rows = storeData.coupons.map(function(cp) {
        return [cp.id || '', String(cp.code || '').toUpperCase(), cp.discount_type || 'percent', Number(cp.discount_value) || 0, Number(cp.min_order) || 0, Number(cp.max_uses) || 0, Number(cp.used_count) || 0, cp.expires_at || '', cp.is_active !== false, Boolean(cp.free_shipping)];
      });
      coupSheet.getRange(2, 1, rows.length, coupHeaders.length).setValues(rows);
    }
  }
}

function getStoreOrdersSheetExactGS(ss) {
  const ordHeaders = ['id', 'created_at', 'customer_name', 'customer_phone', 'customer_city', 'customer_address', 'telegram_username', 'payment_method', 'bank_reference', 'receipt_url', 'coupon_code', 'discount_amount', 'items_json', 'subtotal', 'delivery_fee', 'total', 'status', 'notes'];
  return ensureStoreSheetGS(ss, STORE_ORDERS_SHEET, ordHeaders, '#7c2d12');
}

function getStoreOrderItemsSheetExactGS(ss) {
  const itemHeaders = ['order_id', 'created_at', 'product_id', 'name', 'sku', 'unit_price', 'quantity', 'line_total'];
  return ensureStoreSheetGS(ss, STORE_ORDER_ITEMS_SHEET, itemHeaders, '#9a3412');
}
`;

export const APPS_SCRIPT_STORE_INIT = `
      ensureStoreSheetGS(ss, STORE_SETTINGS_SHEET, ['key', 'value'], '#065f46');
      ensureStoreSheetGS(ss, STORE_CATEGORIES_SHEET, ['id', 'name', 'slug', 'image_url', 'sort_order', 'is_active', 'name_th', 'name_en'], '#0f766e');
      ensureStoreSheetGS(ss, STORE_BANNERS_SHEET, ['id', 'title', 'subtitle', 'image_url', 'link_url', 'sort_order', 'is_active', 'title_th', 'title_en', 'subtitle_th', 'subtitle_en'], '#0f766e');
      ensureStoreSheetGS(ss, STORE_PRODUCTS_SHEET, ['id', 'category_id', 'name', 'sku', 'description', 'price', 'compare_at_price', 'stock', 'image_url', 'gallery_urls', 'is_featured', 'show_on_home', 'is_active', 'created_at', 'name_th', 'name_en', 'description_th', 'description_en', 'sort_order'], '#115e59');
      ensureStoreSheetGS(ss, STORE_CITIES_SHEET, ['id', 'name', 'delivery_fee', 'estimated_days', 'free_shipping_min', 'is_active', 'name_th', 'name_en', 'estimated_days_th', 'estimated_days_en'], '#1e3a8a');
      ensureStoreSheetGS(ss, STORE_COUPONS_SHEET, ['id', 'code', 'discount_type', 'discount_value', 'min_order', 'max_uses', 'used_count', 'expires_at', 'is_active', 'free_shipping'], '#92400e');
      getStoreOrdersSheetExactGS(ss);
      getStoreOrderItemsSheetExactGS(ss);
`;

export const APPS_SCRIPT_STORE_GET_HANDLERS = `
    // ---- Online Store (أوراق متجر_*) ----
    if (action === 'get_store_data') {
      const incOrders = String(params.includeOrders || '') === '1';
      return jsonResponse(Object.assign({ success: true, supported: true }, readStoreDataGS(ss, incOrders)));
    }
`;

export const APPS_SCRIPT_STORE_POST_HANDLERS = `
    // ---- Online Store (أوراق متجر_*) ----
    if (action === 'get_store_data') {
      return jsonResponse(Object.assign({ success: true, supported: true }, readStoreDataGS(ss, Boolean(body.includeOrders))));
    }

    if (action === 'save_store_data') {
      writeStoreDataGS(ss, body.storeData || body);
      return jsonResponse({ success: true, supported: true, message: 'تم حفظ ومزامنة كامل بيانات المتجر في أوراق متجر_* بنجاح!' });
    }

    if (action === 'create_store_order') {
      const ord = body.order || {};
      const orderId = String(ord.id || ('ORD-' + Math.floor(100000 + Math.random() * 900000))).trim();
      const createdAt = String(ord.created_at || new Date().toISOString());
      const items = Array.isArray(ord.items) ? ord.items : [];
      const oSheet = getStoreOrdersSheetExactGS(ss);
      oSheet.appendRow([
        orderId, createdAt, String(ord.customer_name || ''), String(ord.customer_phone || ''),
        String(ord.customer_city || ''), String(ord.customer_address || ''), String(ord.telegram_username || ''),
        String(ord.payment_method || 'bank_transfer'), String(ord.bank_reference || ''), String(ord.receipt_url || ''),
        String(ord.coupon_code || ''), Number(ord.discount_amount) || 0, JSON.stringify(items),
        Number(ord.subtotal) || 0, Number(ord.delivery_fee) || 0, Number(ord.total) || 0,
        String(ord.status || 'pending_review'), String(ord.notes || '')
      ]);
      const itSheet = getStoreOrderItemsSheetExactGS(ss);
      items.forEach(function(it) {
        itSheet.appendRow([orderId, createdAt, String(it.product_id || ''), String(it.name || ''), String(it.sku || ''), Number(it.unit_price) || 0, Number(it.quantity) || 1, Number(it.line_total) || 0]);
      });
      try {
        const tgCfg = readTelegramConfigGS(ss);
        const stData = readStoreDataGS(ss, false);
        const shouldNotify = stData.settings && stData.settings.notify_telegram_on_order !== false;
        if (shouldNotify && tgCfg.botToken && tgCfg.adminChatId) {
          const msg = '🛒 <b>طلب جديد في المتجر</b>\\n'
            + 'رقم الطلب: <code>' + orderId + '</code>\\n'
            + 'العميل: ' + String(ord.customer_name || '') + ' (' + String(ord.customer_phone || '') + ')\\n'
            + 'المدينة: ' + String(ord.customer_city || '') + '\\n'
            + 'الإجمالي: <b>' + (Number(ord.total) || 0) + ' ' + String((stData.settings && stData.settings.currency_symbol) || '') + '</b>\\n'
            + 'عدد الأصناف: ' + items.length;
          sendTelegramApiMessageGS(tgCfg.botToken, tgCfg.adminChatId, msg);
        }
      } catch (tgErr) {}
      return jsonResponse({ success: true, orderId: orderId, createdAt: createdAt });
    }

    if (action === 'track_store_order') {
      const qId = String(body.orderId || '').trim().toUpperCase();
      const qPhone = String(body.phone || '').replace(/\\D/g, '');
      const orders = readStoreDataGS(ss, true).orders || [];
      let found = null;
      for (let i = 0; i < orders.length; i++) {
        const o = orders[i];
        const phoneMatch = !qPhone || String(o.customer_phone || '').replace(/\\D/g, '').endsWith(qPhone.slice(-6));
        if (String(o.id || '').toUpperCase() === qId && phoneMatch) {
          found = o;
          break;
        }
      }
      if (!found) return jsonResponse({ success: false, error: 'لم يتم العثور على الطلب.' });
      return jsonResponse({ success: true, order: found });
    }

    if (action === 'update_store_order_status') {
      const targetId = String(body.orderId || '').trim();
      const nextStatus = String(body.status || 'pending_review').trim();
      const oSheet = getStoreOrdersSheetExactGS(ss);
      const lastR = oSheet.getLastRow();
      if (lastR > 1) {
        const ids = oSheet.getRange(2, 1, lastR - 1, 1).getValues();
        for (let i = 0; i < ids.length; i++) {
          if (String(ids[i][0] || '').trim() === targetId) {
            oSheet.getRange(i + 2, 17).setValue(nextStatus);
            return jsonResponse({ success: true, message: 'تم تحديث حالة الطلب في ورقة متجر_الطلبات.' });
          }
        }
      }
      return jsonResponse({ success: false, error: 'الطلب غير موجود.' });
    }

    if (action === 'delete_store_order') {
      const targetId = String(body.orderId || '').trim();
      const oSheet = getStoreOrdersSheetExactGS(ss);
      const lastR = oSheet.getLastRow();
      if (lastR > 1) {
        const ids = oSheet.getRange(2, 1, lastR - 1, 1).getValues();
        for (let i = ids.length - 1; i >= 0; i--) {
          if (String(ids[i][0] || '').trim() === targetId) {
            oSheet.deleteRow(i + 2);
            return jsonResponse({ success: true, message: 'تم حذف الطلب من ورقة متجر_الطلبات.' });
          }
        }
      }
      return jsonResponse({ success: false, error: 'الطلب غير موجود.' });
    }
`;
