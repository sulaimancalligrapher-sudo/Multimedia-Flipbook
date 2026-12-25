import {
  BOOK_META_BLOCK_ID,
  fetchHomeContentFromSheets,
  saveHomeContentToSheets,
} from '../portal/bridge/homeContent';
import { setPortalAuthContext } from '../portal/bridge/portalApi';
import type { HomeContentBlock } from '../portal/bridge/types';
import type { BookSummary, ReadingDirection } from '../types/flipbook';
import type { ExerciseLang } from './exerciseTranslations';

export type BookLangFilter = 'all' | 'ar' | 'en' | 'th';

export interface BookEditionMeta {
  pdfUrl?: string;
  title?: string;
  subtitle?: string;
  coverUrl?: string;
  direction?: ReadingDirection;
}

export interface BookMetaEntry {
  category?: string;
  primaryLang?: BookLangFilter;
  isPublicTrial?: boolean;
  editions?: {
    en?: BookEditionMeta;
    th?: BookEditionMeta;
  };
}

export type BookMetaMap = Record<string, BookMetaEntry>;

export const DEFAULT_BOOK_CATEGORIES: string[] = [
  'تأسيس',
  'خط النسخ',
  'خط الرقعة',
  'القراءة والكتابة',
  'واجبات وتدريبات',
  'عام',
];

const STORAGE_KEY = 'flipbook_book_meta_v1';

function normalizeEdition(raw: unknown): BookEditionMeta | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const o = raw as Record<string, unknown>;
  const pdfUrl = String(o.pdfUrl || '').trim();
  const title = String(o.title || '').trim();
  const subtitle = String(o.subtitle || '').trim();
  const coverUrl = String(o.coverUrl || '').trim();
  const dir: ReadingDirection | undefined =
    o.direction === 'ltr' ? 'ltr' : o.direction === 'rtl' ? 'rtl' : undefined;
  if (!pdfUrl && !title && !subtitle && !coverUrl && !dir) return undefined;
  return { pdfUrl, title, subtitle, coverUrl, direction: dir };
}

export function normalizeBookMetaMap(raw?: unknown): BookMetaMap {
  if (!raw || typeof raw !== 'object') return {};
  const out: BookMetaMap = {};
  for (const [bookId, val] of Object.entries(raw as Record<string, unknown>)) {
    if (!bookId || !val || typeof val !== 'object') continue;
    const o = val as Record<string, unknown>;
    const langRaw = String(o.primaryLang || 'all').trim().toLowerCase();
    const primaryLang: BookLangFilter =
      langRaw === 'ar' || langRaw === 'en' || langRaw === 'th' ? langRaw : 'all';
    const edRaw = o.editions && typeof o.editions === 'object' ? (o.editions as Record<string, unknown>) : {};
    const en = normalizeEdition(edRaw.en);
    const th = normalizeEdition(edRaw.th);
    out[bookId] = {
      category: String(o.category || '').trim(),
      primaryLang,
      isPublicTrial: Boolean(o.isPublicTrial),
      editions: en || th ? { en, th } : undefined,
    };
  }
  return out;
}

export function getBookMetaLocal(): BookMetaMap {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    return normalizeBookMetaMap(JSON.parse(raw));
  } catch {
    return {};
  }
}

export function saveBookMetaLocal(map: BookMetaMap): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(normalizeBookMetaMap(map)));
  } catch {
    // ignore quota errors
  }
}

export async function fetchBookMetaFromSheets(): Promise<BookMetaMap> {
  try {
    const res = await fetchHomeContentFromSheets();
    if (Array.isArray(res.blocks)) {
      const block = res.blocks.find((b) => b.id === BOOK_META_BLOCK_ID);
      if (block?.body) {
        const parsed = normalizeBookMetaMap(JSON.parse(block.body));
        saveBookMetaLocal(parsed);
        return parsed;
      }
    }
  } catch {
    // fall back to local cache
  }
  return getBookMetaLocal();
}

export async function saveBookMetaToSheets(
  adminToken: string,
  map: BookMetaMap
): Promise<{ success: boolean; error?: string }> {
  const clean = normalizeBookMetaMap(map);
  saveBookMetaLocal(clean);
  setPortalAuthContext({ adminToken });

  let existingBlocks: HomeContentBlock[] = [];
  try {
    const res = await fetchHomeContentFromSheets();
    if (Array.isArray(res.blocks)) {
      existingBlocks = res.blocks;
    }
  } catch {
    existingBlocks = [];
  }

  const others = existingBlocks.filter((b) => b.id !== BOOK_META_BLOCK_ID);
  const metaBlock: HomeContentBlock = {
    id: BOOK_META_BLOCK_ID,
    type: 'announcement',
    title: '__system_book_meta__',
    body: JSON.stringify(clean),
    enabled: false,
    sortOrder: 10020,
  };

  const saved = await saveHomeContentToSheets('/api/portal', [...others, metaBlock]);
  if (!saved.success) {
    return { success: false, error: saved.message || 'تعذر حفظ بيانات المكتبة والنسخ اللغوية' };
  }
  return { success: true };
}

export function getBookAvailableLangs(
  book: BookSummary,
  metaMap: BookMetaMap
): Array<'ar' | 'en' | 'th'> {
  const meta = metaMap[book.id];
  const primary = meta?.primaryLang || 'all';
  if (primary === 'en' || primary === 'th' || primary === 'ar') {
    const list: Array<'ar' | 'en' | 'th'> = [primary];
    if (meta?.editions?.en?.pdfUrl?.trim() && !list.includes('en')) list.push('en');
    if (meta?.editions?.th?.pdfUrl?.trim() && !list.includes('th')) list.push('th');
    return list;
  }
  const langs: Array<'ar' | 'en' | 'th'> = ['ar'];
  if (meta?.editions?.en?.pdfUrl?.trim()) langs.push('en');
  if (meta?.editions?.th?.pdfUrl?.trim()) langs.push('th');
  return langs;
}

export function isBookVisibleForLang(
  book: BookSummary,
  metaMap: BookMetaMap,
  lang: ExerciseLang
): boolean {
  const meta = metaMap[book.id];
  const primary = meta?.primaryLang || 'all';
  if (primary === 'all') return true;
  if (primary === lang) return true;
  if (lang === 'en' && meta?.editions?.en?.pdfUrl?.trim()) return true;
  if (lang === 'th' && meta?.editions?.th?.pdfUrl?.trim()) return true;
  return false;
}

export function resolveLocalizedBook<
  T extends {
    id: string;
    title: string;
    subtitle?: string;
    coverUrl?: string;
    pdfUrl?: string;
    direction?: ReadingDirection;
  },
>(book: T, metaMap: BookMetaMap, lang: ExerciseLang): T {
  const meta = metaMap[book.id];
  if (!meta || lang === 'ar') return book;
  const ed = meta.editions?.[lang];
  if (!ed) return book;
  return {
    ...book,
    title: ed.title?.trim() || book.title,
    subtitle: ed.subtitle?.trim() || book.subtitle,
    coverUrl: ed.coverUrl?.trim() || book.coverUrl,
    pdfUrl: ed.pdfUrl?.trim() || book.pdfUrl,
    direction: ed.direction || (ed.pdfUrl?.trim() ? 'ltr' : book.direction),
  };
}
