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

interface PortalPublicPageProps {
  onOpenStudentLogin: () => void;
  onInstantEnterStudent?: (student: { id: string; name: string }) => void;
  onBackToHome?: () => void;
  highlightedProgramSlug?: string;
}

export default function PortalPublicPage({
  onOpenStudentLogin,
  onInstantEnterStudent,
  onBackToHome,
  highlightedProgramSlug,
}: PortalPublicPageProps) {
  const [lang, setLang] = useState<SupportedLang>('ar');
  const [portalData, setPortalData] = useState<PortalPublicData>(() => getLocalPortalData());
  const [questions, setQuestions] = useState<RegistrationQuestion[]>(() =>
    getLocalRegistrationQuestions()
  );
  const [unifiedAccessOpen, setUnifiedAccessOpen] = useState(false);
  const [regOpen, setRegOpen] = useState(false);
  const [regProgramTitle, setRegProgramTitle] = useState<string | undefined>(undefined);
  const [programRequestItem, setProgramRequestItem] = useState<PortalContentItem | null>(null);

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
