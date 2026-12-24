import { useEffect, useState } from 'react';
import { DEFAULT_WEBHOOK_URL } from '../portal/bridge/portalApi';
import type {
  PortalContentItem,
  PortalPublicData,
  RegistrationQuestion,
} from '../portal/bridge/types';
import type { SupportedLang } from '../portal/bridge/translations';
import {
  fetchPortalDataFromSheets,
  fetchRegistrationQuestionsFromSheets,
  getLocalPortalData,
  getLocalRegistrationQuestions,
  saveLocalPortalData,
} from '../portal/utils/portalSheets';
import { PublicPortalView } from '../portal/components/PublicPortalView';
import { PortalRegistrationModal } from '../portal/components/PortalRegistrationModal';
import { ProgramRequestModal } from '../portal/components/ProgramRequestModal';
import { UnifiedAccessModal } from '../portal/components/UnifiedAccessModal';

const PORTAL_LANG_STORAGE_KEY = 'flipbook_portal_lang';

function readInitialPortalLang(initialLang?: SupportedLang | null): SupportedLang {
  if (initialLang === 'ar' || initialLang === 'en' || initialLang === 'th') {
    return initialLang;
  }
  try {
    const saved = localStorage.getItem(PORTAL_LANG_STORAGE_KEY);
    if (saved === 'ar' || saved === 'en' || saved === 'th') return saved;
  } catch {
    // ignore storage errors
  }
  return 'ar';
}

interface PortalPublicPageProps {
  onOpenStudentLogin: () => void;
  onInstantEnterStudent?: (student: { id: string; name: string }) => void;
  onBackToHome?: () => void;
  highlightedProgramSlug?: string;
  initialShareMode?: 'access' | 'register' | null;
  initialLang?: SupportedLang | null;
}

export default function PortalPublicPage({
  onOpenStudentLogin,
  onInstantEnterStudent,
  onBackToHome,
  highlightedProgramSlug,
  initialShareMode = null,
  initialLang = null,
}: PortalPublicPageProps) {
  const [lang, setLang] = useState<SupportedLang>(() => readInitialPortalLang(initialLang));
  const [portalData, setPortalData] = useState<PortalPublicData>(() => getLocalPortalData());
  const [questions, setQuestions] = useState<RegistrationQuestion[]>(() =>
    getLocalRegistrationQuestions()
  );
  const [unifiedAccessOpen, setUnifiedAccessOpen] = useState(initialShareMode === 'access');
  const [regOpen, setRegOpen] = useState(initialShareMode === 'register');
  const [regProgramTitle, setRegProgramTitle] = useState<string | undefined>(undefined);
  const [programRequestItem, setProgramRequestItem] = useState<PortalContentItem | null>(null);

  useEffect(() => {
    if (initialLang === 'ar' || initialLang === 'en' || initialLang === 'th') {
      setLang(initialLang);
    }
  }, [initialLang]);

  useEffect(() => {
    if (initialShareMode === 'access') {
      setRegOpen(false);
      setUnifiedAccessOpen(true);
    } else if (initialShareMode === 'register') {
      setUnifiedAccessOpen(false);
      setRegOpen(true);
    }
  }, [initialShareMode]);

  useEffect(() => {
    try {
      localStorage.setItem(PORTAL_LANG_STORAGE_KEY, lang);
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
    fetchPortalDataFromSheets(DEFAULT_WEBHOOK_URL)
      .then((res) => {
        if (!cancelled && res.data) {
          setPortalData(res.data);
          saveLocalPortalData(res.data);
        }
      })
      .catch(() => {});
    fetchRegistrationQuestionsFromSheets(DEFAULT_WEBHOOK_URL)
      .then((res) => {
        if (!cancelled && Array.isArray(res.questions) && res.questions.length > 0) {
          setQuestions(res.questions);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const handleOpenAccess = () => {
    if (onBackToHome) {
      onBackToHome();
    } else {
      setUnifiedAccessOpen(true);
    }
  };

  return (
    <>
      <PublicPortalView
        portalData={portalData}
        webhookUrl={DEFAULT_WEBHOOK_URL}
        onUpdatePortalData={(next) => {
          setPortalData(next);
          saveLocalPortalData(next);
        }}
        currentLang={lang}
        onSelectLang={setLang}
        onOpenUnifiedAccess={handleOpenAccess}
        onOpenStudentLogin={onBackToHome || onOpenStudentLogin}
        onOpenRegistration={(title) => {
          setRegProgramTitle(title);
          setRegOpen(true);
        }}
        onOpenProgramRequest={(item) => setProgramRequestItem(item)}
        highlightedProgramSlug={highlightedProgramSlug}
      />

      {onBackToHome && (
        <button
          type="button"
          onClick={onBackToHome}
          className="fixed bottom-4 left-4 z-[85] px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold shadow-lg border border-emerald-400 cursor-pointer"
        >
          العودة إلى صفحتي الرئيسية والمكتبة
        </button>
      )}

      <UnifiedAccessModal
        isOpen={unifiedAccessOpen}
        onClose={() => setUnifiedAccessOpen(false)}
        portalSettings={portalData.settings}
        currentLang={lang}
        onSelectRegister={() => {
          setRegProgramTitle(undefined);
          setRegOpen(true);
        }}
        onSelectLogin={onOpenStudentLogin}
      />

      {regOpen && (
        <PortalRegistrationModal
          isOpen={regOpen}
          onClose={() => setRegOpen(false)}
          webhookUrl={DEFAULT_WEBHOOK_URL}
          questions={questions}
          portalSettings={portalData.settings}
          preselectedProgramLabel={regProgramTitle}
          currentLang={lang}
          onSelectLang={setLang}
          onInstantEnterStudentPage={(student) => {
            setRegOpen(false);
            if (onInstantEnterStudent && student?.id && student?.name) {
              onInstantEnterStudent({ id: student.id, name: student.name });
            } else {
              onOpenStudentLogin();
            }
          }}
          onOpenExistingLogin={() => {
            setRegOpen(false);
            onOpenStudentLogin();
          }}
        />
      )}

      {programRequestItem && (
        <ProgramRequestModal
          isOpen={Boolean(programRequestItem)}
          onClose={() => setProgramRequestItem(null)}
          programItem={programRequestItem}
          webhookUrl={DEFAULT_WEBHOOK_URL}
          currentLang={lang}
          onSwitchToRegister={(_prefill, title) => {
            setRegProgramTitle(title || programRequestItem.title);
            setProgramRequestItem(null);
            setRegOpen(true);
          }}
        />
      )}
    </>
  );
}
