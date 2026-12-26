import React, { useMemo, useState } from 'react';
import {
  FolderTree,
  GraduationCap,
  Image as ImageIcon,
  Languages,
  Loader2,
  MapPin,
  Package,
  RotateCcw,
  Save,
  Search,
  Settings as SettingsIcon,
  Sparkles,
  Type,
} from 'lucide-react';
import type {
  PortalContentItem,
  PortalPublicData,
  StoreProductVariantOption,
  StorePublicData,
} from '../../bridge/types';
import { translateBatchWithAI, translateSingleWithAI } from '../../bridge/translations';
import { parseProductVariants } from '../../utils/storeSheets';
import {
  DEFAULT_STORE_UI_TEXTS,
  STORE_UI_TEXT_METADATA,
  StoreUiTextEntry,
  parseStoreUiTranslations,
} from '../../utils/storeI18n';

export type StoreTrFilter =
  | 'all'
  | 'missing'
  | 'settings'
  | 'categories'
  | 'products'
  | 'banners'
  | 'cities'
  | 'programs'
  | 'ui';

interface StoreTranslationsTabProps {
  storeData: StorePublicData;
  onUpdateStoreData: (next: StorePublicData) => void;
  portalData: PortalPublicData;
  onUpdatePortalData: (next: PortalPublicData) => void;
  portalPrograms: PortalContentItem[];
  geminiApiKey?: string;
  busy: boolean;
  onSaveAllTranslations: (nextStore: StorePublicData, nextPortal: PortalPublicData) => Promise<void>;
}

export function countMissingStoreTranslations(
  storeData: StorePublicData,
  portalPrograms: PortalContentItem[]
): number {
  let count = 0;
  const s = storeData.settings;
  if (s.store_name?.trim() && (!s.store_name_th?.trim() || !s.store_name_en?.trim())) count++;
  if (s.announcement_text?.trim() && (!s.announcement_text_th?.trim() || !s.announcement_text_en?.trim())) count++;
  if (s.privacy_policy_text?.trim() && (!s.privacy_policy_text_th?.trim() || !s.privacy_policy_text_en?.trim())) count++;

  storeData.categories.forEach((c) => {
    if (c.name?.trim() && (!c.name_th?.trim() || !c.name_en?.trim())) count++;
  });

  storeData.banners.forEach((b) => {
    if (b.title?.trim() && (!b.title_th?.trim() || !b.title_en?.trim())) count++;
    if (b.subtitle?.trim() && (!b.subtitle_th?.trim() || !b.subtitle_en?.trim())) count++;
  });

  storeData.cities.forEach((ct) => {
    if (ct.name?.trim() && (!ct.name_th?.trim() || !ct.name_en?.trim())) count++;
    if (ct.estimated_days?.trim() && (!ct.estimated_days_th?.trim() || !ct.estimated_days_en?.trim())) count++;
  });

  storeData.products.forEach((p) => {
    if (p.name?.trim() && (!p.name_th?.trim() || !p.name_en?.trim())) count++;
    if (p.description?.trim() && (!p.description_th?.trim() || !p.description_en?.trim())) count++;
    if (p.custom_text_label?.trim() && (!p.custom_text_label_th?.trim() || !p.custom_text_label_en?.trim())) count++;
    parseProductVariants(p.variants).forEach((v) => {
      if (v.label?.trim() && (!v.label_th?.trim() || !v.label_en?.trim())) count++;
    });
  });

  portalPrograms.forEach((prog) => {
    if (prog.title?.trim() && (!prog.titleTh?.trim() || !prog.titleEn?.trim())) count++;
    if (prog.badgeText?.trim() && (!prog.badgeTextTh?.trim() || !prog.badgeTextEn?.trim())) count++;
    if (prog.description?.trim() && (!prog.descriptionTh?.trim() || !prog.descriptionEn?.trim())) count++;
    if (prog.linkLabel?.trim() && (!prog.linkLabelTh?.trim() || !prog.linkLabelEn?.trim())) count++;
    if (prog.duration?.trim() && (!prog.durationTh?.trim() || !prog.durationEn?.trim())) count++;
    if (prog.startDate?.trim() && (!prog.startDateTh?.trim() || !prog.startDateEn?.trim())) count++;
    if ((prog.syllabus || []).some(Boolean)) {
      const len = (prog.syllabus || []).filter(Boolean).length;
      if ((prog.syllabusTh || []).filter(Boolean).length < len || (prog.syllabusEn || []).filter(Boolean).length < len) {
        count++;
      }
    }
  });

  const uiDict = parseStoreUiTranslations(s.ui_translations_json);
  STORE_UI_TEXT_METADATA.forEach((m) => {
    const e = uiDict[m.key];
    if (e?.ar?.trim() && (!e.th?.trim() || !e.en?.trim())) count++;
  });

  return count;
}

export const StoreTranslationsTab: React.FC<StoreTranslationsTabProps> = ({
  storeData,
  onUpdateStoreData,
  portalData,
  onUpdatePortalData,
  portalPrograms,
  geminiApiKey,
  busy,
  onSaveAllTranslations,
}) => {
  const [filter, setFilter] = useState<StoreTrFilter>('all');
  const [search, setSearch] = useState('');
  const [translatingKey, setTranslatingKey] = useState<string | null>(null);
  const [batchBusy, setBatchBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const uiDict = useMemo(
    () => parseStoreUiTranslations(storeData.settings.ui_translations_json),
    [storeData.settings.ui_translations_json]
  );

  const missingCount = useMemo(
    () => countMissingStoreTranslations(storeData, portalPrograms),
    [storeData, portalPrograms]
  );

  const q = search.trim().toLowerCase();
  const matchesQuery = (...vals: (string | undefined | null)[]) => {
    if (!q) return true;
    return vals.some((v) => String(v || '').toLowerCase().includes(q));
  };

  // --- Update helpers ---
  const updateSettingField = (
    field:
      | 'store_name'
      | 'store_name_th'
      | 'store_name_en'
      | 'announcement_text'
      | 'announcement_text_th'
      | 'announcement_text_en'
      | 'privacy_policy_text'
      | 'privacy_policy_text_th'
      | 'privacy_policy_text_en',
    val: string
  ) => {
    onUpdateStoreData({
      ...storeData,
      settings: { ...storeData.settings, [field]: val },
    });
  };

  const updateCategoryField = (
    catId: string,
    field: 'name' | 'name_th' | 'name_en',
    val: string
  ) => {
    onUpdateStoreData({
      ...storeData,
      categories: storeData.categories.map((c) => (c.id === catId ? { ...c, [field]: val } : c)),
    });
  };

  const updateBannerField = (
    bannerId: string,
    field: 'title' | 'title_th' | 'title_en' | 'subtitle' | 'subtitle_th' | 'subtitle_en',
    val: string
  ) => {
    onUpdateStoreData({
      ...storeData,
      banners: storeData.banners.map((b) => (b.id === bannerId ? { ...b, [field]: val } : b)),
    });
  };

  const updateCityField = (
    cityId: string,
    field:
      | 'name'
      | 'name_th'
      | 'name_en'
      | 'estimated_days'
      | 'estimated_days_th'
      | 'estimated_days_en',
    val: string
  ) => {
    onUpdateStoreData({
      ...storeData,
      cities: storeData.cities.map((ct) => (ct.id === cityId ? { ...ct, [field]: val } : ct)),
    });
  };

  const updateProductField = (
    prodId: string,
    field:
      | 'name'
      | 'name_th'
      | 'name_en'
      | 'description'
      | 'description_th'
      | 'description_en'
      | 'custom_text_label'
      | 'custom_text_label_th'
      | 'custom_text_label_en',
    val: string
  ) => {
    onUpdateStoreData({
      ...storeData,
      products: storeData.products.map((p) => (p.id === prodId ? { ...p, [field]: val } : p)),
    });
  };

  const updateVariantField = (
    prodId: string,
    vIdx: number,
    field: 'label' | 'label_th' | 'label_en',
    val: string
  ) => {
    onUpdateStoreData({
      ...storeData,
      products: storeData.products.map((p) => {
        if (p.id !== prodId) return p;
        const parsed = parseProductVariants(p.variants);
        const nextVariants: StoreProductVariantOption[] = parsed.map((v, idx) =>
          idx === vIdx ? { ...v, [field]: val } : v
        );
        return { ...p, variants: nextVariants };
      }),
    });
  };

  const updateProgramField = (
    progId: string,
    field: keyof PortalContentItem,
    val: string | string[]
  ) => {
    onUpdatePortalData({
      ...portalData,
      items: portalData.items.map((it) => (it.id === progId ? { ...it, [field]: val } : it)),
    });
  };

  const updateUiEntry = (key: string, langKey: 'ar' | 'th' | 'en', val: string) => {
    const nextDict: Record<string, StoreUiTextEntry> = {
      ...uiDict,
      [key]: {
        ar: uiDict[key]?.ar || '',
        th: uiDict[key]?.th || '',
        en: uiDict[key]?.en || '',
        [langKey]: val,
      },
    };
    onUpdateStoreData({
      ...storeData,
      settings: {
        ...storeData.settings,
        ui_translations_json: JSON.stringify(nextDict),
      },
    });
  };

  // --- Single AI translation handlers ---
  const runSingleAI = async (
    key: string,
    text: string,
    onDone: (res: { th: string; en: string }) => void
  ) => {
    if (!text.trim()) return;
    setTranslatingKey(key);
    try {
      const res = await translateSingleWithAI(text, geminiApiKey);
      onDone(res);
    } finally {
      setTranslatingKey(null);
    }
  };

  // --- Batch AI translation ---
  const handleBatchTranslateMissing = async () => {
    const queue: { id: string; text: string }[] = [];
    const s = storeData.settings;
    if (s.store_name?.trim() && (!s.store_name_th?.trim() || !s.store_name_en?.trim())) {
      queue.push({ id: 'set::store_name', text: s.store_name.trim() });
    }
    if (s.announcement_text?.trim() && (!s.announcement_text_th?.trim() || !s.announcement_text_en?.trim())) {
      queue.push({ id: 'set::announcement_text', text: s.announcement_text.trim() });
    }
    if (s.privacy_policy_text?.trim() && (!s.privacy_policy_text_th?.trim() || !s.privacy_policy_text_en?.trim())) {
      queue.push({ id: 'set::privacy_policy_text', text: s.privacy_policy_text.trim() });
    }

    storeData.categories.forEach((c) => {
      if (c.name?.trim() && (!c.name_th?.trim() || !c.name_en?.trim())) {
        queue.push({ id: `cat::${c.id}`, text: c.name.trim() });
      }
    });

    storeData.banners.forEach((b) => {
      if (b.title?.trim() && (!b.title_th?.trim() || !b.title_en?.trim())) {
        queue.push({ id: `ban::${b.id}::title`, text: b.title.trim() });
      }
      if (b.subtitle?.trim() && (!b.subtitle_th?.trim() || !b.subtitle_en?.trim())) {
        queue.push({ id: `ban::${b.id}::subtitle`, text: b.subtitle.trim() });
      }
    });

    storeData.cities.forEach((ct) => {
      if (ct.name?.trim() && (!ct.name_th?.trim() || !ct.name_en?.trim())) {
        queue.push({ id: `city::${ct.id}::name`, text: ct.name.trim() });
      }
      if (ct.estimated_days?.trim() && (!ct.estimated_days_th?.trim() || !ct.estimated_days_en?.trim())) {
        queue.push({ id: `city::${ct.id}::days`, text: ct.estimated_days.trim() });
      }
    });

    storeData.products.forEach((p) => {
      if (p.name?.trim() && (!p.name_th?.trim() || !p.name_en?.trim())) {
        queue.push({ id: `prod::${p.id}::name`, text: p.name.trim() });
      }
      if (p.description?.trim() && (!p.description_th?.trim() || !p.description_en?.trim())) {
        queue.push({ id: `prod::${p.id}::desc`, text: p.description.trim() });
      }
      if (p.custom_text_label?.trim() && (!p.custom_text_label_th?.trim() || !p.custom_text_label_en?.trim())) {
        queue.push({ id: `prod::${p.id}::custom`, text: p.custom_text_label.trim() });
      }
      parseProductVariants(p.variants).forEach((v, vIdx) => {
        if (v.label?.trim() && (!v.label_th?.trim() || !v.label_en?.trim())) {
          queue.push({ id: `var::${p.id}::${vIdx}`, text: v.label.trim() });
        }
      });
    });

    portalPrograms.forEach((prog) => {
      if (prog.title?.trim() && (!prog.titleTh?.trim() || !prog.titleEn?.trim())) {
        queue.push({ id: `prog::${prog.id}::title`, text: prog.title.trim() });
      }
      if (prog.badgeText?.trim() && (!prog.badgeTextTh?.trim() || !prog.badgeTextEn?.trim())) {
        queue.push({ id: `prog::${prog.id}::badge`, text: prog.badgeText.trim() });
      }
      if (prog.description?.trim() && (!prog.descriptionTh?.trim() || !prog.descriptionEn?.trim())) {
        queue.push({ id: `prog::${prog.id}::desc`, text: prog.description.trim() });
      }
      if (prog.linkLabel?.trim() && (!prog.linkLabelTh?.trim() || !prog.linkLabelEn?.trim())) {
        queue.push({ id: `prog::${prog.id}::btn`, text: prog.linkLabel.trim() });
      }
      if (prog.duration?.trim() && (!prog.durationTh?.trim() || !prog.durationEn?.trim())) {
        queue.push({ id: `prog::${prog.id}::dur`, text: prog.duration.trim() });
      }
      if (prog.startDate?.trim() && (!prog.startDateTh?.trim() || !prog.startDateEn?.trim())) {
        queue.push({ id: `prog::${prog.id}::start`, text: prog.startDate.trim() });
      }
      (prog.syllabus || []).forEach((line, lIdx) => {
        if (!line?.trim()) return;
        const thOk = prog.syllabusTh?.[lIdx]?.trim();
        const enOk = prog.syllabusEn?.[lIdx]?.trim();
        if (!thOk || !enOk) {
          queue.push({ id: `syl::${prog.id}::${lIdx}`, text: line.trim() });
        }
      });
    });

    STORE_UI_TEXT_METADATA.forEach((m) => {
      const e = uiDict[m.key];
      if (e?.ar?.trim() && (!e.th?.trim() || !e.en?.trim())) {
        queue.push({ id: `ui::${m.key}`, text: e.ar.trim() });
      }
    });

    if (queue.length === 0) {
      setStatusMsg('جميع النصوص في المتجر والبرامج مترجمة بالفعل!');
      return;
    }

    setBatchBusy(true);
    setStatusMsg(null);
    try {
      const results: Record<string, { th: string; en: string }> = {};
      for (let i = 0; i < queue.length; i += 20) {
        const chunk = queue.slice(i, i + 20);
        const partial = await translateBatchWithAI(chunk, geminiApiKey);
        Object.assign(results, partial);
      }

      const nextUiDict: Record<string, StoreUiTextEntry> = { ...uiDict };
      STORE_UI_TEXT_METADATA.forEach((m) => {
        const r = results[`ui::${m.key}`];
        if (r && nextUiDict[m.key]) {
          nextUiDict[m.key] = {
            ar: nextUiDict[m.key].ar,
            th: nextUiDict[m.key].th?.trim() || r.th || '',
            en: nextUiDict[m.key].en?.trim() || r.en || '',
          };
        }
      });

      const nextStore: StorePublicData = {
        ...storeData,
        settings: {
          ...s,
          store_name_th: s.store_name_th?.trim() || results['set::store_name']?.th || '',
          store_name_en: s.store_name_en?.trim() || results['set::store_name']?.en || '',
          announcement_text_th:
            s.announcement_text_th?.trim() || results['set::announcement_text']?.th || '',
          announcement_text_en:
            s.announcement_text_en?.trim() || results['set::announcement_text']?.en || '',
          privacy_policy_text_th:
            s.privacy_policy_text_th?.trim() || results['set::privacy_policy_text']?.th || '',
          privacy_policy_text_en:
            s.privacy_policy_text_en?.trim() || results['set::privacy_policy_text']?.en || '',
          ui_translations_json: JSON.stringify(nextUiDict),
        },
        categories: storeData.categories.map((c) => {
          const r = results[`cat::${c.id}`];
          if (!r) return c;
          return {
            ...c,
            name_th: c.name_th?.trim() || r.th || '',
            name_en: c.name_en?.trim() || r.en || '',
          };
        }),
        banners: storeData.banners.map((b) => {
          const rt = results[`ban::${b.id}::title`];
          const rs = results[`ban::${b.id}::subtitle`];
          return {
            ...b,
            title_th: b.title_th?.trim() || rt?.th || '',
            title_en: b.title_en?.trim() || rt?.en || '',
            subtitle_th: b.subtitle_th?.trim() || rs?.th || '',
            subtitle_en: b.subtitle_en?.trim() || rs?.en || '',
          };
        }),
        cities: storeData.cities.map((ct) => {
          const rn = results[`city::${ct.id}::name`];
          const rd = results[`city::${ct.id}::days`];
          return {
            ...ct,
            name_th: ct.name_th?.trim() || rn?.th || '',
            name_en: ct.name_en?.trim() || rn?.en || '',
            estimated_days_th: ct.estimated_days_th?.trim() || rd?.th || '',
            estimated_days_en: ct.estimated_days_en?.trim() || rd?.en || '',
          };
        }),
        products: storeData.products.map((p) => {
          const rn = results[`prod::${p.id}::name`];
          const rd = results[`prod::${p.id}::desc`];
          const rc = results[`prod::${p.id}::custom`];
          const parsedVars = parseProductVariants(p.variants).map((v, vIdx) => {
            const rv = results[`var::${p.id}::${vIdx}`];
            if (!rv) return v;
            return {
              ...v,
              label_th: v.label_th?.trim() || rv.th || '',
              label_en: v.label_en?.trim() || rv.en || '',
            };
          });
          return {
            ...p,
            name_th: p.name_th?.trim() || rn?.th || '',
            name_en: p.name_en?.trim() || rn?.en || '',
            description_th: p.description_th?.trim() || rd?.th || '',
            description_en: p.description_en?.trim() || rd?.en || '',
            custom_text_label_th: p.custom_text_label_th?.trim() || rc?.th || '',
            custom_text_label_en: p.custom_text_label_en?.trim() || rc?.en || '',
            variants: parsedVars,
          };
        }),
      };

      const nextPortal: PortalPublicData = {
        ...portalData,
        items: portalData.items.map((it) => {
          if (it.section !== 'programs') return it;
          const sylLines = it.syllabus || [];
          const nextSylTh = sylLines.map((line, lIdx) => {
            const existing = it.syllabusTh?.[lIdx]?.trim();
            if (existing) return existing;
            return results[`syl::${it.id}::${lIdx}`]?.th || '';
          });
          const nextSylEn = sylLines.map((line, lIdx) => {
            const existing = it.syllabusEn?.[lIdx]?.trim();
            if (existing) return existing;
            return results[`syl::${it.id}::${lIdx}`]?.en || '';
          });
          return {
            ...it,
            titleTh: it.titleTh?.trim() || results[`prog::${it.id}::title`]?.th || '',
            titleEn: it.titleEn?.trim() || results[`prog::${it.id}::title`]?.en || '',
            badgeTextTh: it.badgeTextTh?.trim() || results[`prog::${it.id}::badge`]?.th || '',
            badgeTextEn: it.badgeTextEn?.trim() || results[`prog::${it.id}::badge`]?.en || '',
            descriptionTh: it.descriptionTh?.trim() || results[`prog::${it.id}::desc`]?.th || '',
            descriptionEn: it.descriptionEn?.trim() || results[`prog::${it.id}::desc`]?.en || '',
            linkLabelTh: it.linkLabelTh?.trim() || results[`prog::${it.id}::btn`]?.th || '',
            linkLabelEn: it.linkLabelEn?.trim() || results[`prog::${it.id}::btn`]?.en || '',
            durationTh: it.durationTh?.trim() || results[`prog::${it.id}::dur`]?.th || '',
            durationEn: it.durationEn?.trim() || results[`prog::${it.id}::dur`]?.en || '',
            startDateTh: it.startDateTh?.trim() || results[`prog::${it.id}::start`]?.th || '',
            startDateEn: it.startDateEn?.trim() || results[`prog::${it.id}::start`]?.en || '',
            syllabusTh: nextSylTh,
            syllabusEn: nextSylEn,
          };
        }),
      };

      onUpdateStoreData(nextStore);
      onUpdatePortalData(nextPortal);
      setStatusMsg(
        `تمت ترجمة ${Object.keys(results).length} حقلاً بنجاح! اضغط «حفظ ومزامنة جميع الترجمات للشيت» لاعتمادها.`
      );
    } finally {
      setBatchBusy(false);
    }
  };

  const renderTriRow = (
    rowKey: string,
    label: string,
    arVal: string,
    thVal: string,
    enVal: string,
    onChangeAr: (v: string) => void,
    onChangeTh: (v: string) => void,
    onChangeEn: (v: string) => void,
    onApplyAi: (res: { th: string; en: string }) => void,
    multiline = false
  ) => {
    const isRowBusy = translatingKey === rowKey;
    return (
      <div
        key={rowKey}
        className="p-3 rounded-xl bg-slate-50/80 border border-slate-200/80 space-y-2"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-extrabold text-slate-700">{label}</span>
          <button
            type="button"
            disabled={!arVal.trim() || isRowBusy}
            onClick={() => runSingleAI(rowKey, arVal, onApplyAi)}
            className="px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
          >
            {isRowBusy ? <Loader2 className="w-3 h-3 animate-spin" /> : <Sparkles className="w-3 h-3" />}
            <span>ترجمة تلقائية</span>
          </button>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
          <div>
            <label className="text-[10px] font-bold text-slate-500 block mb-1">العربية (AR)</label>
            {multiline ? (
              <textarea
                rows={2}
                value={arVal}
                onChange={(e) => onChangeAr(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
              />
            ) : (
              <input
                type="text"
                value={arVal}
                onChange={(e) => onChangeAr(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-bold"
              />
            )}
          </div>
          <div>
            <label className="text-[10px] font-bold text-slate-500 block mb-1">التايلاندية (ไทย)</label>
            {multiline ? (
              <textarea
                rows={2}
                dir="ltr"
                value={thVal}
                onChange={(e) => onChangeTh(e.target.value)}
                placeholder="คำแปลภาษาไทย..."
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
              />
            ) : (
              <input
                type="text"
                dir="ltr"
                value={thVal}
                onChange={(e) => onChangeTh(e.target.value)}
                placeholder="คำแปลภาษาไทย..."
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
              />
            )}
          </div>
          <div>
            <label className="text-[10px] font-bold text-slate-500 block mb-1">الإنجليزية (EN)</label>
            {multiline ? (
              <textarea
                rows={2}
                dir="ltr"
                value={enVal}
                onChange={(e) => onChangeEn(e.target.value)}
                placeholder="English translation..."
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
              />
            ) : (
              <input
                type="text"
                dir="ltr"
                value={enVal}
                onChange={(e) => onChangeEn(e.target.value)}
                placeholder="English translation..."
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
              />
            )}
          </div>
        </div>
      </div>
    );
  };

  const uiGroups = useMemo(() => {
    const map = new Map<string, typeof STORE_UI_TEXT_METADATA>();
    STORE_UI_TEXT_METADATA.forEach((m) => {
      const list = map.get(m.group) || [];
      list.push(m);
      map.set(m.group, list);
    });
    return Array.from(map.entries());
  }, []);

  const showSection = (id: StoreTrFilter) =>
    filter === 'all' || filter === 'missing' || filter === id;

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="bg-white rounded-2xl p-5 border border-slate-200 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="ابحث في نصوص المتجر أو المنتجات أو البرامج أو الواجهة..."
              className="w-full pr-9 pl-3 py-2 rounded-xl border border-slate-300 bg-slate-50 text-xs font-semibold focus:bg-white focus:border-emerald-700 focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={batchBusy || missingCount === 0}
              onClick={handleBatchTranslateMissing}
              className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {batchBusy ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Sparkles className="w-4 h-4" />
              )}
              <span>
                {batchBusy
                  ? 'جاري الترجمة بالذكاء الاصطناعي...'
                  : `ترجمة الناقص بالذكاء الاصطناعي (${missingCount})`}
              </span>
            </button>
            <button
              type="button"
              onClick={() => {
                onUpdateStoreData({
                  ...storeData,
                  settings: {
                    ...storeData.settings,
                    ui_translations_json: JSON.stringify(DEFAULT_STORE_UI_TEXTS),
                  },
                });
                setStatusMsg('تمت استعادة النصوص الثابتة الافتراضية لواجهة المتجر.');
              }}
              className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>ضبط النصوص الثابتة</span>
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => onSaveAllTranslations(storeData, portalData)}
              className="px-4 py-2 rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              <span>حفظ ومزامنة جميع الترجمات للشيت</span>
            </button>
          </div>
        </div>

        {statusMsg && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-bold text-emerald-900">
            {statusMsg}
          </div>
        )}

        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { id: 'all', label: 'الكل' },
              { id: 'missing', label: `ناقص ترجمة (${missingCount})` },
              { id: 'settings', label: 'الإعدادات والإعلان' },
              { id: 'categories', label: `الفئات (${storeData.categories.length})` },
              { id: 'products', label: `المنتجات والخيارات (${storeData.products.length})` },
              { id: 'banners', label: `البانرات (${storeData.banners.length})` },
              { id: 'cities', label: `مناطق التوصيل (${storeData.cities.length})` },
              { id: 'programs', label: `البرامج (${portalPrograms.length})` },
              { id: 'ui', label: `النصوص الثابتة (${STORE_UI_TEXT_METADATA.length})` },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilter(f.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-extrabold cursor-pointer transition-colors ${
                filter === f.id
                  ? 'bg-emerald-800 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* 1. Settings */}
      {showSection('settings') && (() => {
        const s = storeData.settings;
        const rows = [
          {
            key: 'store_name',
            label: 'اسم المتجر',
            ar: s.store_name || '',
            th: s.store_name_th || '',
            en: s.store_name_en || '',
            thKey: 'store_name_th' as const,
            enKey: 'store_name_en' as const,
            arKey: 'store_name' as const,
          },
          {
            key: 'announcement_text',
            label: 'شريط الإعلان أعلى المتجر',
            ar: s.announcement_text || '',
            th: s.announcement_text_th || '',
            en: s.announcement_text_en || '',
            thKey: 'announcement_text_th' as const,
            enKey: 'announcement_text_en' as const,
            arKey: 'announcement_text' as const,
          },
          ...(s.privacy_policy_text?.trim() || s.privacy_policy_text_th?.trim() || s.privacy_policy_text_en?.trim()
            ? [
                {
                  key: 'privacy_policy_text',
                  label: 'ملاحظات إضافية لسياسة الخصوصية',
                  ar: s.privacy_policy_text || '',
                  th: s.privacy_policy_text_th || '',
                  en: s.privacy_policy_text_en || '',
                  thKey: 'privacy_policy_text_th' as const,
                  enKey: 'privacy_policy_text_en' as const,
                  arKey: 'privacy_policy_text' as const,
                },
              ]
            : []),
        ].filter((r) => {
          if (filter === 'missing' && (!r.ar.trim() || (r.th.trim() && r.en.trim()))) return false;
          return matchesQuery(r.label, r.ar, r.th, r.en);
        });
        if (rows.length === 0) return null;
        return (
          <div className="bg-white rounded-2xl p-5 border border-slate-200 space-y-3">
            <h4 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
              <SettingsIcon className="w-4 h-4 text-emerald-700" />
              <span>إعدادات المتجر والشريط الإعلاني</span>
            </h4>
            <div className="space-y-3">
              {rows.map((r) =>
                renderTriRow(
                  `set_${r.key}`,
                  r.label,
                  r.ar,
                  r.th,
                  r.en,
                  (v) => updateSettingField(r.arKey, v),
                  (v) => updateSettingField(r.thKey, v),
                  (v) => updateSettingField(r.enKey, v),
                  (res) =>
                    onUpdateStoreData({
                      ...storeData,
                      settings: {
                        ...storeData.settings,
                        [r.thKey]: res.th || r.th,
                        [r.enKey]: res.en || r.en,
                      },
                    })
                )
              )}
            </div>
          </div>
        );
      })()}

      {/* 2. Categories */}
      {showSection('categories') && (() => {
        const list = storeData.categories.filter((c) => {
          if (filter === 'missing' && (!c.name?.trim() || (c.name_th?.trim() && c.name_en?.trim()))) {
            return false;
          }
          return matchesQuery(c.name, c.name_th, c.name_en);
        });
        if (list.length === 0) return null;
        return (
          <div className="bg-white rounded-2xl p-5 border border-slate-200 space-y-3">
            <h4 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
              <FolderTree className="w-4 h-4 text-emerald-700" />
              <span>الأقسام والفئات</span>
            </h4>
            <div className="space-y-3">
              {list.map((c) =>
                renderTriRow(
                  `cat_${c.id}`,
                  `قسم: ${c.name}`,
                  c.name || '',
                  c.name_th || '',
                  c.name_en || '',
                  (v) => updateCategoryField(c.id, 'name', v),
                  (v) => updateCategoryField(c.id, 'name_th', v),
                  (v) => updateCategoryField(c.id, 'name_en', v),
                  (res) =>
                    onUpdateStoreData({
                      ...storeData,
                      categories: storeData.categories.map((x) =>
                        x.id === c.id
                          ? { ...x, name_th: res.th || x.name_th || '', name_en: res.en || x.name_en || '' }
                          : x
                      ),
                    })
                )
              )}
            </div>
          </div>
        );
      })()}

      {/* 3. Banners */}
      {showSection('banners') && (() => {
        const list = storeData.banners.filter((b) => {
          const miss =
            (b.title?.trim() && (!b.title_th?.trim() || !b.title_en?.trim())) ||
            (b.subtitle?.trim() && (!b.subtitle_th?.trim() || !b.subtitle_en?.trim()));
          if (filter === 'missing' && !miss) return false;
          return matchesQuery(b.title, b.title_th, b.title_en, b.subtitle, b.subtitle_th, b.subtitle_en);
        });
        if (list.length === 0) return null;
        return (
          <div className="bg-white rounded-2xl p-5 border border-slate-200 space-y-3">
            <h4 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
              <ImageIcon className="w-4 h-4 text-emerald-700" />
              <span>البانرات الترويجية</span>
            </h4>
            <div className="space-y-3">
              {list.map((b, bIdx) => (
                <div key={b.id} className="space-y-2.5 p-3 rounded-2xl border border-slate-200 bg-white">
                  <div className="text-xs font-extrabold text-slate-800">بانر #{bIdx + 1}: {b.title}</div>
                  {renderTriRow(
                    `ban_t_${b.id}`,
                    'عنوان البانر',
                    b.title || '',
                    b.title_th || '',
                    b.title_en || '',
                    (v) => updateBannerField(b.id, 'title', v),
                    (v) => updateBannerField(b.id, 'title_th', v),
                    (v) => updateBannerField(b.id, 'title_en', v),
                    (res) =>
                      onUpdateStoreData({
                        ...storeData,
                        banners: storeData.banners.map((x) =>
                          x.id === b.id
                            ? { ...x, title_th: res.th || x.title_th || '', title_en: res.en || x.title_en || '' }
                            : x
                        ),
                      })
                  )}
                  {renderTriRow(
                    `ban_s_${b.id}`,
                    'النص الفرعي للبانر',
                    b.subtitle || '',
                    b.subtitle_th || '',
                    b.subtitle_en || '',
                    (v) => updateBannerField(b.id, 'subtitle', v),
                    (v) => updateBannerField(b.id, 'subtitle_th', v),
                    (v) => updateBannerField(b.id, 'subtitle_en', v),
                    (res) =>
                      onUpdateStoreData({
                        ...storeData,
                        banners: storeData.banners.map((x) =>
                          x.id === b.id
                            ? { ...x, subtitle_th: res.th || x.subtitle_th || '', subtitle_en: res.en || x.subtitle_en || '' }
                            : x
                        ),
                      }),
                    true
                  )}
                </div>
              ))}
            </div>
          </div>
        );
      })()}

      {/* 4. Products & Variants */}
      {showSection('products') && (() => {
        const list = storeData.products.filter((p) => {
          const parsedVars = parseProductVariants(p.variants);
          const miss =
            (p.name?.trim() && (!p.name_th?.trim() || !p.name_en?.trim())) ||
            (p.description?.trim() && (!p.description_th?.trim() || !p.description_en?.trim())) ||
            parsedVars.some((v) => v.label?.trim() && (!v.label_th?.trim() || !v.label_en?.trim()));
          if (filter === 'missing' && !miss) return false;
          return matchesQuery(
            p.name, p.name_th, p.name_en,
            p.description, p.description_th, p.description_en,
            p.sku,
            ...parsedVars.flatMap((v) => [v.label, v.label_th, v.label_en])
          );
        });
        if (list.length === 0) return null;
        return (
          <div className="bg-white rounded-2xl p-5 border border-slate-200 space-y-4">
            <h4 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
              <Package className="w-4 h-4 text-emerald-700" />
              <span>المنتجات وخياراتها ({list.length})</span>
            </h4>
            <div className="space-y-4">
              {list.map((p) => {
                const parsedVars = parseProductVariants(p.variants);
                return (
                  <div key={p.id} className="p-4 rounded-2xl border border-slate-200 bg-slate-50/40 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200">
                      <span className="text-sm font-extrabold text-slate-900">{p.name}</span>
                      <span className="text-[11px] font-mono text-slate-500">{p.sku}</span>
                    </div>
                    {renderTriRow(
                      `prod_name_${p.id}`,
                      'اسم المنتج',
                      p.name || '',
                      p.name_th || '',
                      p.name_en || '',
                      (v) => updateProductField(p.id, 'name', v),
                      (v) => updateProductField(p.id, 'name_th', v),
                      (v) => updateProductField(p.id, 'name_en', v),
                      (res) =>
                        onUpdateStoreData({
                          ...storeData,
                          products: storeData.products.map((x) =>
                            x.id === p.id
                              ? { ...x, name_th: res.th || x.name_th || '', name_en: res.en || x.name_en || '' }
                              : x
                          ),
                        })
                    )}
                    {(p.description?.trim() || p.description_th?.trim() || p.description_en?.trim()) &&
                      renderTriRow(
                        `prod_desc_${p.id}`,
                        'وصف المنتج',
                        p.description || '',
                        p.description_th || '',
                        p.description_en || '',
                        (v) => updateProductField(p.id, 'description', v),
                        (v) => updateProductField(p.id, 'description_th', v),
                        (v) => updateProductField(p.id, 'description_en', v),
                        (res) =>
                          onUpdateStoreData({
                            ...storeData,
                            products: storeData.products.map((x) =>
                              x.id === p.id
                                ? {
                                    ...x,
                                    description_th: res.th || x.description_th || '',
                                    description_en: res.en || x.description_en || '',
                                  }
                                : x
                            ),
                          }),
                        true
                      )}
                    {(p.custom_text_label?.trim() || p.custom_text_label_th?.trim() || p.custom_text_label_en?.trim()) &&
                      renderTriRow(
                        `prod_custom_${p.id}`,
                        'عنوان حقل النص المخصص (كتابة اسم / عبارة)',
                        p.custom_text_label || '',
                        p.custom_text_label_th || '',
                        p.custom_text_label_en || '',
                        (v) => updateProductField(p.id, 'custom_text_label', v),
                        (v) => updateProductField(p.id, 'custom_text_label_th', v),
                        (v) => updateProductField(p.id, 'custom_text_label_en', v),
                        (res) =>
                          onUpdateStoreData({
                            ...storeData,
                            products: storeData.products.map((x) =>
                              x.id === p.id
                                ? {
                                    ...x,
                                    custom_text_label_th: res.th || x.custom_text_label_th || '',
                                    custom_text_label_en: res.en || x.custom_text_label_en || '',
                                  }
                                : x
                            ),
                          })
                      )}
                    {parsedVars.length > 0 && (
                      <div className="space-y-2 pt-1">
                        <div className="text-[11px] font-extrabold text-indigo-900">
                          خيارات ومقاسات المنتج ({parsedVars.length})
                        </div>
                        {parsedVars.map((v, vIdx) =>
                          renderTriRow(
                            `var_${p.id}_${vIdx}`,
                            `خيار #${vIdx + 1}: ${v.label}`,
                            v.label || '',
                            v.label_th || '',
                            v.label_en || '',
                            (val) => updateVariantField(p.id, vIdx, 'label', val),
                            (val) => updateVariantField(p.id, vIdx, 'label_th', val),
                            (val) => updateVariantField(p.id, vIdx, 'label_en', val),
                            (res) =>
                              onUpdateStoreData({
                                ...storeData,
                                products: storeData.products.map((x) => {
                                  if (x.id !== p.id) return x;
                                  const nextV = parseProductVariants(x.variants).map((item, idx) =>
                                    idx === vIdx
                                      ? {
                                          ...item,
                                          label_th: res.th || item.label_th || '',
                                          label_en: res.en || item.label_en || '',
                                        }
                                      : item
                                  );
                                  return { ...x, variants: nextV };
                                }),
                              })
                          )
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        );
      })()}

      {/* 5. Cities */}
      {showSection('cities') && (() => {
        const list = storeData.cities.filter((ct) => {
          const miss =
            (ct.name?.trim() && (!ct.name_th?.trim() || !ct.name_en?.trim())) ||
            (ct.estimated_days?.trim() && (!ct.estimated_days_th?.trim() || !ct.estimated_days_en?.trim()));
          if (filter === 'missing' && !miss) return false;
          return matchesQuery(
            ct.name, ct.name_th, ct.name_en,
            ct.estimated_days, ct.estimated_days_th, ct.estimated_days_en
          );
        });
        if (list.length === 0) return null;
        return (
          <div className="bg-white rounded-2xl p-5 border border-slate-200 space-y-3">
            <h4 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
              <MapPin className="w-4 h-4 text-emerald-700" />
              <span>المدن ومناطق التوصيل</span>
            </h4>
            <div className="space-y-3">
              {list.map((ct) => (
                <div key={ct.id} className="space-y-2 p-3 rounded-2xl border border-slate-200">
                  {renderTriRow(
                    `city_n_${ct.id}`,
                    `اسم المدينة: ${ct.name}`,
                    ct.name || '',
                    ct.name_th || '',
                    ct.name_en || '',
                    (v) => updateCityField(ct.id, 'name', v),
                    (v) => updateCityField(ct.id, 'name_th', v),
                    (v) => updateCityField(ct.id, 'name_en', v),
                    (res) =>
                      onUpdateStoreData({
                        ...storeData,
                        cities: storeData.cities.map((x) =>
                          x.id === ct.id
                            ? { ...x, name_th: res.th || x.name_th || '', name_en: res.en || x.name_en || '' }
                            : x
                        ),
                      })
                  )}
                  {renderTriRow(
                    `city_d_${ct.id}`,
                    `مدة التوصيل: ${ct.name}`,
                    ct.estimated_days || '',
                    ct.estimated_days_th || '',
                    ct.estimated_days_en || '',
                    (v) => updateCityField(ct.id, 'estimated_days', v),
                    (v) => updateCityField(ct.id, 'estimated_days_th', v),
                    (v) => updateCityField(ct.id, 'estimated_days_en', v),
                    (res) =>
                      onUpdateStoreData({
                        ...storeData,
                        cities: storeData.cities.map((x) =>
                          x.id === ct.id
                            ? {
                                ...x,
                                estimated_days_th: res.th || x.estimated_days_th || '',
                                estimated_days_en: res.en || x.estimated_days_en || '',
                              }
                            : x
                        ),
                      })
                  )}
                </div>
              ))}
            </div>
          </div>
        );
      })()}

      {/* 6. Training Programs */}
      {showSection('programs') && (() => {
        const list = portalPrograms.filter((prog) => {
          const len = (prog.syllabus || []).filter(Boolean).length;
          const miss =
            (prog.title?.trim() && (!prog.titleTh?.trim() || !prog.titleEn?.trim())) ||
            (prog.badgeText?.trim() && (!prog.badgeTextTh?.trim() || !prog.badgeTextEn?.trim())) ||
            (prog.description?.trim() && (!prog.descriptionTh?.trim() || !prog.descriptionEn?.trim())) ||
            (prog.linkLabel?.trim() && (!prog.linkLabelTh?.trim() || !prog.linkLabelEn?.trim())) ||
            (prog.duration?.trim() && (!prog.durationTh?.trim() || !prog.durationEn?.trim())) ||
            (prog.startDate?.trim() && (!prog.startDateTh?.trim() || !prog.startDateEn?.trim())) ||
            (len > 0 && ((prog.syllabusTh || []).filter(Boolean).length < len || (prog.syllabusEn || []).filter(Boolean).length < len));
          if (filter === 'missing' && !miss) return false;
          return matchesQuery(
            prog.title, prog.titleTh, prog.titleEn,
            prog.badgeText, prog.badgeTextTh, prog.badgeTextEn,
            prog.description, prog.descriptionTh, prog.descriptionEn,
            prog.duration, prog.durationTh, prog.durationEn,
            prog.startDate, prog.startDateTh, prog.startDateEn,
            ...(prog.syllabus || []),
            ...(prog.syllabusTh || []),
            ...(prog.syllabusEn || [])
          );
        });
        if (list.length === 0) return null;
        return (
          <div className="bg-white rounded-2xl p-5 border border-slate-200 space-y-4">
            <h4 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
              <GraduationCap className="w-4 h-4 text-emerald-700" />
              <span>البرامج التدريبية ({list.length})</span>
            </h4>
            <div className="space-y-4">
              {list.map((prog) => (
                <div key={prog.id} className="p-4 rounded-2xl border border-slate-200 bg-slate-50/40 space-y-3">
                  <div className="text-sm font-extrabold text-slate-900 pb-2 border-b border-slate-200">
                    {prog.title || 'برنامج تدريبي'}
                  </div>
                  {renderTriRow(
                    `prog_t_${prog.id}`,
                    'عنوان البرنامج',
                    prog.title || '',
                    prog.titleTh || '',
                    prog.titleEn || '',
                    (v) => updateProgramField(prog.id, 'title', v),
                    (v) => updateProgramField(prog.id, 'titleTh', v),
                    (v) => updateProgramField(prog.id, 'titleEn', v),
                    (res) =>
                      onUpdatePortalData({
                        ...portalData,
                        items: portalData.items.map((x) =>
                          x.id === prog.id
                            ? { ...x, titleTh: res.th || x.titleTh || '', titleEn: res.en || x.titleEn || '' }
                            : x
                        ),
                      })
                  )}
                  {(prog.badgeText?.trim() || prog.badgeTextTh?.trim() || prog.badgeTextEn?.trim()) &&
                    renderTriRow(
                      `prog_b_${prog.id}`,
                      'الشارة / العنوان الفرعي',
                      prog.badgeText || '',
                      prog.badgeTextTh || '',
                      prog.badgeTextEn || '',
                      (v) => updateProgramField(prog.id, 'badgeText', v),
                      (v) => updateProgramField(prog.id, 'badgeTextTh', v),
                      (v) => updateProgramField(prog.id, 'badgeTextEn', v),
                      (res) =>
                        onUpdatePortalData({
                          ...portalData,
                          items: portalData.items.map((x) =>
                            x.id === prog.id
                              ? { ...x, badgeTextTh: res.th || x.badgeTextTh || '', badgeTextEn: res.en || x.badgeTextEn || '' }
                              : x
                          ),
                        })
                    )}
                  {(prog.description?.trim() || prog.descriptionTh?.trim() || prog.descriptionEn?.trim()) &&
                    renderTriRow(
                      `prog_d_${prog.id}`,
                      'وصف البرنامج',
                      prog.description || '',
                      prog.descriptionTh || '',
                      prog.descriptionEn || '',
                      (v) => updateProgramField(prog.id, 'description', v),
                      (v) => updateProgramField(prog.id, 'descriptionTh', v),
                      (v) => updateProgramField(prog.id, 'descriptionEn', v),
                      (res) =>
                        onUpdatePortalData({
                          ...portalData,
                          items: portalData.items.map((x) =>
                            x.id === prog.id
                              ? {
                                  ...x,
                                  descriptionTh: res.th || x.descriptionTh || '',
                                  descriptionEn: res.en || x.descriptionEn || '',
                                }
                              : x
                          ),
                        }),
                      true
                    )}
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                    {(prog.duration?.trim() || prog.durationTh?.trim() || prog.durationEn?.trim()) &&
                      renderTriRow(
                        `prog_dur_${prog.id}`,
                        'مدة البرنامج',
                        prog.duration || '',
                        prog.durationTh || '',
                        prog.durationEn || '',
                        (v) => updateProgramField(prog.id, 'duration', v),
                        (v) => updateProgramField(prog.id, 'durationTh', v),
                        (v) => updateProgramField(prog.id, 'durationEn', v),
                        (res) =>
                          onUpdatePortalData({
                            ...portalData,
                            items: portalData.items.map((x) =>
                              x.id === prog.id
                                ? { ...x, durationTh: res.th || x.durationTh || '', durationEn: res.en || x.durationEn || '' }
                                : x
                            ),
                          })
                      )}
                    {(prog.startDate?.trim() || prog.startDateTh?.trim() || prog.startDateEn?.trim()) &&
                      renderTriRow(
                        `prog_st_${prog.id}`,
                        'تاريخ البدء',
                        prog.startDate || '',
                        prog.startDateTh || '',
                        prog.startDateEn || '',
                        (v) => updateProgramField(prog.id, 'startDate', v),
                        (v) => updateProgramField(prog.id, 'startDateTh', v),
                        (v) => updateProgramField(prog.id, 'startDateEn', v),
                        (res) =>
                          onUpdatePortalData({
                            ...portalData,
                            items: portalData.items.map((x) =>
                              x.id === prog.id
                                ? { ...x, startDateTh: res.th || x.startDateTh || '', startDateEn: res.en || x.startDateEn || '' }
                                : x
                            ),
                          })
                      )}
                  </div>
                  {(prog.syllabus || []).filter(Boolean).length > 0 &&
                    renderTriRow(
                      `prog_syl_${prog.id}`,
                      'محاور البرنامج (كل محور في سطر)',
                      (prog.syllabus || []).join('\n'),
                      (prog.syllabusTh || []).join('\n'),
                      (prog.syllabusEn || []).join('\n'),
                      (v) => updateProgramField(prog.id, 'syllabus', v.split('\n').filter(Boolean)),
                      (v) => updateProgramField(prog.id, 'syllabusTh', v.split('\n')),
                      (v) => updateProgramField(prog.id, 'syllabusEn', v.split('\n')),
                      async (res) => {
                        onUpdatePortalData({
                          ...portalData,
                          items: portalData.items.map((x) =>
                            x.id === prog.id
                              ? {
                                  ...x,
                                  syllabusTh: res.th.split('\n').map((l) => l.trim()).filter(Boolean),
                                  syllabusEn: res.en.split('\n').map((l) => l.trim()).filter(Boolean),
                                }
                              : x
                          ),
                        });
                      },
                      true
                    )}
                </div>
              ))}
            </div>
          </div>
        );
      })()}

      {/* 7. Static Storefront UI Texts */}
      {showSection('ui') && (
        <div className="bg-white rounded-2xl p-5 border border-slate-200 space-y-4">
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100">
            <h4 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
              <Type className="w-4 h-4 text-emerald-700" />
              <span>النصوص الثابتة لواجهة المتجر ({STORE_UI_TEXT_METADATA.length})</span>
            </h4>
            <span className="text-[11px] font-bold text-slate-500">
              أزرار وعناوين الكتالوج والسلة وتتبع الطلبات ونوافذ البرامج
            </span>
          </div>

          <div className="space-y-5">
            {uiGroups.map(([groupName, metas]) => {
              const visibleMetas = metas.filter((m) => {
                const e = uiDict[m.key] || { ar: '', th: '', en: '' };
                if (filter === 'missing' && e.ar.trim() && e.th.trim() && e.en.trim()) {
                  return false;
                }
                return matchesQuery(groupName, m.key, e.ar, e.th, e.en);
              });
              if (visibleMetas.length === 0) return null;
              return (
                <div key={groupName} className="space-y-2.5">
                  <div className="text-xs font-extrabold text-emerald-900 bg-emerald-50 border border-emerald-200 px-3 py-1.5 rounded-xl inline-flex items-center gap-1.5">
                    <Languages className="w-3.5 h-3.5" />
                    <span>{groupName}</span>
                  </div>
                  <div className="space-y-2.5">
                    {visibleMetas.map((m) => {
                      const entry = uiDict[m.key] || { ar: '', th: '', en: '' };
                      return renderTriRow(
                        `ui_${m.key}`,
                        entry.ar || m.key,
                        entry.ar,
                        entry.th,
                        entry.en,
                        (v) => updateUiEntry(m.key, 'ar', v),
                        (v) => updateUiEntry(m.key, 'th', v),
                        (v) => updateUiEntry(m.key, 'en', v),
                        (res) => {
                          const nextDict: Record<string, StoreUiTextEntry> = {
                            ...uiDict,
                            [m.key]: {
                              ar: entry.ar,
                              th: res.th || entry.th,
                              en: res.en || entry.en,
                            },
                          };
                          onUpdateStoreData({
                            ...storeData,
                            settings: {
                              ...storeData.settings,
                              ui_translations_json: JSON.stringify(nextDict),
                            },
                          });
                        },
                        Boolean(m.multiline)
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
