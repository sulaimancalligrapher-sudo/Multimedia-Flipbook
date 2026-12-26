import { useEffect, useState } from 'react';
import { DEFAULT_WEBHOOK_URL } from '../portal/bridge/portalApi';
import type { PortalPublicData, StorePublicData, StudentRegistrant } from '../portal/bridge/types';
import type { SupportedLang } from '../portal/bridge/translations';
import {
  fetchPortalDataFromSheets,
  getLocalPortalData,
  saveLocalPortalData,
} from '../portal/utils/portalSheets';
import {
  fetchStoreDataFromSheets,
  getLocalStoreData,
  saveLocalStoreData,
} from '../portal/utils/storeSheets';
import { StorePortalShell } from '../portal/components/store/StorePortalShell';

const PORTAL_LANG_STORAGE_KEY = 'flipbook_portal_lang';

function readInitialLang(initialLang?: SupportedLang): SupportedLang {
  if (initialLang === 'ar' || initialLang === 'en' || initialLang === 'th') {
    return initialLang;
  }
  try {
    const saved = window.localStorage.getItem(PORTAL_LANG_STORAGE_KEY);
    if (saved === 'ar' || saved === 'en' || saved === 'th') return saved;
  } catch {
    // ignore
  }
  return 'ar';
}

interface StorefrontPageProps {
  onNavigatePortal: () => void;
  onNavigateLibrary: () => void;
  initialLang?: SupportedLang;
  activeStudent?: StudentRegistrant | null;
  onLogoutStudent?: () => void;
}

export default function StorefrontPage({
  onNavigatePortal,
  onNavigateLibrary,
  initialLang,
  activeStudent,
  onLogoutStudent,
}: StorefrontPageProps) {
  const [lang, setLang] = useState<SupportedLang>(() => readInitialLang(initialLang));
  const [storeData, setStoreData] = useState<StorePublicData>(() => getLocalStoreData());
  const [portalData, setPortalData] = useState<PortalPublicData>(() => getLocalPortalData());

  const initialParams = new URLSearchParams(
    typeof window !== 'undefined' ? window.location.search : ''
  );
  const initialProductParam = initialParams.get('product');
  const initialOrdersMode = initialParams.get('view') === 'orders';

  useEffect(() => {
    try {
      window.localStorage.setItem(PORTAL_LANG_STORAGE_KEY, lang);
    } catch {
      // ignore
    }
    const prevLang = document.documentElement.lang;
    const prevDir = document.documentElement.dir;
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
    return () => {
      document.documentElement.lang = prevLang || 'ar';
      document.documentElement.dir = prevDir || 'rtl';
    };
  }, [lang]);

  useEffect(() => {
    let cancelled = false;
    fetchStoreDataFromSheets(DEFAULT_WEBHOOK_URL, false)
      .then((res) => {
        if (!cancelled && res.data) {
          setStoreData(res.data);
          saveLocalStoreData(res.data);
        }
      })
      .catch(() => {});
    fetchPortalDataFromSheets(DEFAULT_WEBHOOK_URL)
      .then((res) => {
        if (!cancelled && res.data) {
          setPortalData(res.data);
          saveLocalPortalData(res.data);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <StorePortalShell
      storeData={storeData}
      onUpdateStoreData={(next) => {
        setStoreData(next);
        saveLocalStoreData(next);
      }}
      portalData={portalData}
      onUpdatePortalData={(next) => {
        setPortalData(next);
        saveLocalPortalData(next);
      }}
      initialView={initialOrdersMode ? 'orders' : 'store'}
      initialProductId={initialProductParam}
      webhookUrl={DEFAULT_WEBHOOK_URL}
      lang={lang}
      onSelectLang={setLang}
      onBackToPortal={onNavigatePortal}
      onOpenStage1Registration={() => onNavigatePortal()}
      onOpenStudentLogin={onNavigateLibrary}
      activeStudent={activeStudent}
      onLogoutStudent={onLogoutStudent}
    />
  );
}
