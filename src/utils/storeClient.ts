import {
  DEFAULT_STORE_SETTINGS,
  EMPTY_STORE_DATA,
  type StoreDataPayload,
  type StoreOrder,
  type StoreOrderStatus,
} from '../types/store';

const STORAGE_KEY_STORE = 'flipbook_store_data_v1';

export function getLocalStoreData(): StoreDataPayload {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY_STORE);
    if (!raw) return EMPTY_STORE_DATA;
    const parsed = JSON.parse(raw) as Partial<StoreDataPayload>;
    return {
      settings: { ...DEFAULT_STORE_SETTINGS, ...(parsed.settings || {}) },
      categories: Array.isArray(parsed.categories) ? parsed.categories : [],
      banners: Array.isArray(parsed.banners) ? parsed.banners : [],
      products: Array.isArray(parsed.products) ? parsed.products : [],
      cities: Array.isArray(parsed.cities) ? parsed.cities : [],
      coupons: Array.isArray(parsed.coupons) ? parsed.coupons : [],
      orders: Array.isArray(parsed.orders) ? parsed.orders : [],
    };
  } catch {
    return EMPTY_STORE_DATA;
  }
}

export function saveLocalStoreData(data: StoreDataPayload): void {
  try {
    window.localStorage.setItem(STORAGE_KEY_STORE, JSON.stringify(data));
  } catch {
    // Ignore storage quota errors
  }
}

export async function fetchPublicStoreData(): Promise<{
  success: boolean;
  supported?: boolean;
  data: StoreDataPayload;
  error?: string;
}> {
  try {
    const res = await fetch('/api/store?action=get_store_data');
    const json = (await res.json()) as Partial<StoreDataPayload> & {
      success?: boolean;
      supported?: boolean;
      error?: string;
    };
    if (!res.ok || json.success === false) {
      return { success: false, supported: Boolean(json.supported), data: getLocalStoreData(), error: json.error };
    }
    const merged: StoreDataPayload = {
      settings: { ...DEFAULT_STORE_SETTINGS, ...(json.settings || {}) },
      categories: Array.isArray(json.categories) ? json.categories : [],
      banners: Array.isArray(json.banners) ? json.banners : [],
      products: Array.isArray(json.products) ? json.products : [],
      cities: Array.isArray(json.cities) ? json.cities : [],
      coupons: Array.isArray(json.coupons) ? json.coupons : [],
      orders: [],
    };
    saveLocalStoreData(merged);
    return { success: true, supported: true, data: merged };
  } catch (err) {
    return {
      success: false,
      supported: false,
      data: getLocalStoreData(),
      error: err instanceof Error ? err.message : 'تعذر تحميل المتجر',
    };
  }
}

export async function fetchAdminStoreData(adminToken: string): Promise<{
  success: boolean;
  supported?: boolean;
  status?: number;
  data: StoreDataPayload;
  error?: string;
}> {
  const res = await fetch('/api/store?action=get_store_admin_data', {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  const json = (await res.json()) as Partial<StoreDataPayload> & {
    success?: boolean;
    supported?: boolean;
    error?: string;
  };
  if (!res.ok || json.success === false) {
    return {
      success: false,
      supported: Boolean(json.supported),
      status: res.status,
      data: getLocalStoreData(),
      error: json.error || `HTTP ${res.status}`,
    };
  }
  const merged: StoreDataPayload = {
    settings: { ...DEFAULT_STORE_SETTINGS, ...(json.settings || {}) },
    categories: Array.isArray(json.categories) ? json.categories : [],
    banners: Array.isArray(json.banners) ? json.banners : [],
    products: Array.isArray(json.products) ? json.products : [],
    cities: Array.isArray(json.cities) ? json.cities : [],
    coupons: Array.isArray(json.coupons) ? json.coupons : [],
    orders: Array.isArray(json.orders) ? json.orders : [],
  };
  saveLocalStoreData(merged);
  return { success: true, supported: true, data: merged };
}

export async function saveAdminStoreData(
  adminToken: string,
  storeData: StoreDataPayload
): Promise<{ success: boolean; status?: number; message?: string; error?: string }> {
  saveLocalStoreData(storeData);
  const res = await fetch('/api/store', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
    },
    body: JSON.stringify({
      action: 'save_store_data',
      storeData: {
        settings: storeData.settings,
        categories: storeData.categories,
        banners: storeData.banners,
        products: storeData.products,
        cities: storeData.cities,
        coupons: storeData.coupons,
      },
    }),
  });
  const json = (await res.json()) as { success?: boolean; message?: string; error?: string };
  if (!res.ok || json.success === false) {
    return { success: false, status: res.status, error: json.error || `HTTP ${res.status}` };
  }
  return { success: true, message: json.message };
}

export async function submitStoreOrder(
  order: Omit<StoreOrder, 'id' | 'created_at' | 'status'>
): Promise<{ success: boolean; orderId?: string; createdAt?: string; error?: string }> {
  const res = await fetch('/api/store', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'create_store_order', order }),
  });
  const json = (await res.json()) as { success?: boolean; orderId?: string; createdAt?: string; error?: string };
  if (!res.ok || json.success === false) {
    return { success: false, error: json.error || `HTTP ${res.status}` };
  }
  return { success: true, orderId: json.orderId, createdAt: json.createdAt };
}

export async function trackStoreOrder(
  orderId: string,
  phone?: string
): Promise<{ success: boolean; order?: StoreOrder; error?: string }> {
  const res = await fetch('/api/store', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'track_store_order', orderId, phone }),
  });
  const json = (await res.json()) as { success?: boolean; order?: StoreOrder; error?: string };
  if (!res.ok || json.success === false || !json.order) {
    return { success: false, error: json.error || 'لم يتم العثور على الطلب.' };
  }
  return { success: true, order: json.order };
}

export async function updateAdminStoreOrderStatus(
  adminToken: string,
  orderId: string,
  status: StoreOrderStatus
): Promise<{ success: boolean; status?: number; message?: string; error?: string }> {
  const res = await fetch('/api/store', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
    },
    body: JSON.stringify({ action: 'update_store_order_status', orderId, status }),
  });
  const json = (await res.json()) as { success?: boolean; message?: string; error?: string };
  if (!res.ok || json.success === false) {
    return { success: false, status: res.status, error: json.error || `HTTP ${res.status}` };
  }
  return { success: true, message: json.message };
}

export async function deleteAdminStoreOrder(
  adminToken: string,
  orderId: string
): Promise<{ success: boolean; status?: number; error?: string }> {
  const res = await fetch('/api/store', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
    },
    body: JSON.stringify({ action: 'delete_store_order', orderId }),
  });
  const json = (await res.json()) as { success?: boolean; error?: string };
  if (!res.ok || json.success === false) {
    return { success: false, status: res.status, error: json.error || `HTTP ${res.status}` };
  }
  return { success: true };
}

export async function uploadReceiptImagePublic(file: File): Promise<string> {
  const base64Data = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const s = String(reader.result || '');
      resolve(s.includes(',') ? s.slice(s.indexOf(',') + 1) : s);
    };
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.readAsDataURL(file);
  });
  const res = await fetch('/api/portal', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      action: 'upload_portal_file',
      fileName: file.name || `receipt_${Date.now()}.jpg`,
      mimeType: file.type || 'image/jpeg',
      base64Data,
      subFolderName: 'إيصالات_المتجر',
    }),
  });
  const json = (await res.json()) as { success?: boolean; directUrl?: string; url?: string; error?: string };
  if (!res.ok || json.success === false || (!json.directUrl && !json.url)) {
    throw new Error(json.error || 'تعذر رفع الإيصال');
  }
  return json.directUrl || json.url || '';
}
